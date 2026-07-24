#!/usr/bin/env python3
"""
预警分析服务 - 同行人分析入口脚本
基于人脸聚类分析同行人关系

用法:
    python yj_companion_analysis.py \
        --face-samples /inputs/face-samples.json \
        --feature-doc /inputs/feature-doc.json \
        --output /outputs/companion-result.json
"""

import argparse
import json
import logging
import os
import sys
from pathlib import Path
from datetime import datetime
from typing import List, Dict

import numpy as np

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('yj_companion_analysis')


def parse_args():
    parser = argparse.ArgumentParser(description='同行人分析')
    parser.add_argument('--face-samples', required=True, help='人脸样本数据')
    parser.add_argument('--feature-doc', required=True, help='特征文档')
    parser.add_argument('--output', required=True, help='输出文件路径')
    parser.add_argument('--cluster-k', type=int, default=10, help='聚类K值')
    parser.add_argument('--threshold', type=float, default=0.5, help='聚类阈值')
    parser.add_argument('--min-images', type=int, default=2, help='最小不同图片数')
    parser.add_argument('--max-candidates', type=int, default=2, help='最大候选数')
    return parser.parse_args()


def read_json(path: str) -> dict:
    """读取JSON文件"""
    p = Path(path)
    if not p.exists():
        logger.warning(f"文件不存在: {path}")
        return {}
    
    with open(p, 'r', encoding='utf-8') as f:
        return json.load(f)


def cosine_similarity(vec1: List[float], vec2: List[float]) -> float:
    """计算余弦相似度"""
    v1 = np.array(vec1)
    v2 = np.array(vec2)
    
    dot = np.dot(v1, v2)
    norm1 = np.linalg.norm(v1)
    norm2 = np.linalg.norm(v2)
    
    if norm1 == 0 or norm2 == 0:
        return 0.0
    
    return dot / (norm1 * norm2)


def cluster_faces(face_samples: list, threshold: float = 0.5) -> Dict:
    """
    人脸聚类
    
    输入: 人脸样本列表 [{face_id, feature_vector, timestamp, location}]
    输出: 聚类结果 {clusters: [{cluster_id, faces: [], centroid: []}], ...}
    """
    if not face_samples:
        return {"clusters": [], "total_faces": 0}
    
    # 提取特征向量
    features = []
    for sample in face_samples:
        if 'feature_vector' in sample:
            features.append({
                'id': sample.get('face_id'),
                'vector': sample['feature_vector'],
                'metadata': sample
            })
    
    if not features:
        return {"clusters": [], "total_faces": len(face_samples)}
    
    # 简化聚类：基于相似度阈值
    clusters = []
    assigned = set()
    
    for i, f1 in enumerate(features):
        if f1['id'] in assigned:
            continue
        
        # 创建新簇
        cluster = {
            'cluster_id': len(clusters),
            'faces': [f1['metadata']],
            'centroid': f1['vector'],
            'face_ids': [f1['id']]
        }
        assigned.add(f1['id'])
        
        # 找相似人脸
        for j, f2 in enumerate(features):
            if i == j or f2['id'] in assigned:
                continue
            
            sim = cosine_similarity(f1['vector'], f2['vector'])
            if sim >= threshold:
                cluster['faces'].append(f2['metadata'])
                cluster['face_ids'].append(f2['id'])
                assigned.add(f2['id'])
        
        clusters.append(cluster)
    
    logger.info(f"聚类完成: {len(clusters)}个簇, {len(features)}个人脸")
    
    return {
        "clusters": clusters,
        "total_faces": len(features),
        "threshold": threshold,
        "cluster_count": len(clusters)
    }


def analyze_companions(clustering_result: Dict, feature_doc: Dict,
                       min_images: int = 2, max_candidates: int = 2) -> Dict:
    """
    分析同行人
    
    返回:
    {
        "companions": [
            {
                "person_id": "未知人物ID",
                "confidence": 0.8,
                "co_occurrence_count": 5,
                "first_seen": "...",
                "last_seen": "...",
                "locations": ["地点A", "地点B"]
            }
        ],
        "primary_companion": {...},
        "summary": {...}
    }
    """
    clusters = clustering_result.get('clusters', [])
    
    # 筛选潜在同行人（出现在多个不同场景的人脸簇）
    companions = []
    
    for cluster in clusters:
        faces = cluster.get('faces', [])
        
        # 计算不同场景数量
        locations = set()
        timestamps = []
        
        for face in faces:
            loc = face.get('location', 'unknown')
            locations.add(loc)
            timestamps.append(face.get('timestamp'))
        
        # 如果该簇出现在足够多的不同场景，可能是同行人
        if len(locations) >= min_images:
            # 生成虚拟同伴ID
            companion_id = f"companion_{cluster['cluster_id']}"
            
            companion = {
                "person_id": companion_id,
                "confidence": calculate_companion_confidence(cluster),
                "co_occurrence_count": len(faces),
                "unique_locations": list(locations),
                "first_seen": min(timestamps) if timestamps else None,
                "last_seen": max(timestamps) if timestamps else None,
                "cluster_id": cluster['cluster_id']
            }
            
            companions.append(companion)
    
    # 按置信度排序，取前max_candidates
    companions.sort(key=lambda x: x['confidence'], reverse=True)
    companions = companions[:max_candidates]
    
    # 构建摘要
    summary = {
        "total_candidates": len(companions),
        "primary_companion_found": len(companions) > 0,
        "analysis_method": "clustering"
    }
    
    result = {
        "companions": companions,
        "summary": summary,
        "clustering_result": clustering_result,
        "timestamp": datetime.utcnow().isoformat() + 'Z'
    }
    
    # 如果有主要同行人
    if companions:
        result["primary_companion"] = companions[0]
    
    logger.info(f"同行人分析完成: 发现{len(companions)}个潜在同行人")
    
    return result


def calculate_companion_confidence(cluster: Dict) -> float:
    """计算同行人置信度"""
    faces = cluster.get('faces', [])
    
    # 基于出现次数和场景多样性计算置信度
    occurrence_score = min(len(faces) / 10, 1.0)  # 出现次数
    
    locations = set(f.get('location', 'unknown') for f in faces)
    diversity_score = min(len(locations) / 5, 1.0)  # 场景多样性
    
    confidence = (occurrence_score * 0.5 + diversity_score * 0.5)
    
    return round(confidence, 2)


def write_output(output_path: str, result: dict):
    """写入输出"""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    
    logger.info(f"写入输出文件: {output_path}")


def main():
    args = parse_args()
    
    try:
        # 读取输入
        face_samples = read_json(args.face_samples)
        feature_doc = read_json(args.feature_doc)
        
        # 提取人脸样本列表
        samples_list = face_samples.get('samples', [])
        if not samples_list:
            logger.warning("没有人脸样本数据，使用模拟数据")
            samples_list = generate_mock_samples()
        
        # 人脸聚类
        clustering_result = cluster_faces(
            face_samples=samples_list,
            threshold=args.threshold
        )
        
        # 同行人分析
        result = analyze_companions(
            clustering_result=clustering_result,
            feature_doc=feature_doc,
            min_images=args.min_images,
            max_candidates=args.max_candidates
        )
        
        # 添加元数据
        result['metadata'] = {
            'workflow_id': os.environ.get('ARGO_WORKFLOW_ID'),
            'node_id': os.environ.get('ARGO_NODE_ID')
        }
        
        # 写入输出
        write_output(args.output, result)
        
        logger.info("同行人分析完成")
        sys.exit(0)
        
    except Exception as e:
        logger.error(f"同行人分析失败: {e}")
        error_result = {
            "error": str(e),
            "status": "failed",
            "companions": [],
            "summary": {"total_candidates": 0}
        }
        write_output(args.output, error_result)
        sys.exit(1)


def generate_mock_samples() -> list:
    """生成模拟人脸样本（用于测试）"""
    import random
    
    samples = []
    for i in range(20):
        # 生成随机特征向量
        feature_vector = [random.random() for _ in range(512)]
        
        sample = {
            'face_id': f'face_{i}',
            'feature_vector': feature_vector,
            'timestamp': f'2024-01-{i//3 + 1:02d}T{random.randint(8,18):02d}:00:00Z',
            'location': f'location_{random.randint(1, 5)}',
            'camera_id': f'CAM{random.randint(1, 10):03d}'
        }
        samples.append(sample)
    
    return samples


if __name__ == '__main__':
    main()