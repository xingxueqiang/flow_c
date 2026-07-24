#!/usr/bin/env python3
"""
预警分析服务 - 特征文档构建入口脚本
合并并行分析结果，构建特征文档

用法:
    python yj_feature_builder.py \
        --scene-input /inputs/scene.json \
        --ocr-input /inputs/ocr.json \
        --small-image-input /inputs/small-image.json \
        --output /outputs/feature-document.json
"""

import argparse
import json
import logging
import sys
from pathlib import Path
from datetime import datetime

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('yj_feature_builder')


def parse_args():
    parser = argparse.ArgumentParser(description='特征文档构建')
    parser.add_argument('--scene-input', required=True, help='场景分析结果')
    parser.add_argument('--ocr-input', required=True, help='OCR分析结果')
    parser.add_argument('--small-image-input', required=True, help='小图分析结果')
    parser.add_argument('--output', required=True, help='输出文件路径')
    parser.add_argument('--schema-version', default='yj_feature_v3', help='Schema版本')
    parser.add_argument('--face-result', default=None, help='人脸提取结果（可选）')
    return parser.parse_args()


def read_json(path: str) -> dict:
    """读取JSON文件"""
    p = Path(path)
    if not p.exists():
        logger.warning(f"文件不存在: {path}")
        return {}
    
    with open(p, 'r', encoding='utf-8') as f:
        return json.load(f)


def build_feature_document(scene_result: dict, ocr_result: dict,
                           small_image_result: dict, face_result: dict = None,
                           schema_version: str = 'yj_feature_v3') -> dict:
    """
    构建特征文档
    
    特征文档格式（YjFeatureDocument）:
    {
        "schema_version": "yj_feature_v3",
        "scene_analysis": {...},
        "ocr_analysis": {...},
        "person_analysis": {...},
        "face_analysis": {...},
        "timestamp": "...",
        "metadata": {...}
    }
    """
    document = {
        "schema_version": schema_version,
        "timestamp": datetime.utcnow().isoformat() + 'Z',
        
        # 场景分析结果
        "scene_analysis": {
            "scene_context": scene_result.get('scene_context', ''),
            "posture_or_condition": scene_result.get('posture_or_condition', ''),
            "carried_objects": scene_result.get('carried_objects', ''),
            "companion_context": scene_result.get('companion_context', False)
        },
        
        # OCR分析结果
        "ocr_analysis": {
            "raw_detections": ocr_result.get('raw_detections', []),
            "watermark_text": ocr_result.get('watermark_text', []),
            "scene_text": ocr_result.get('scene_text', [])
        },
        
        # 人物分析结果（小图）
        "person_analysis": {
            "face_occlusion": small_image_result.get('face_occlusion', ''),
            "facial_expression": small_image_result.get('facial_expression', ''),
            "emotion": small_image_result.get('emotion', '')
        },
        
        # 人脸特征（如果有）
        "face_analysis": face_result if face_result else {},
        
        # 元数据
        "metadata": {
            "node_id": None,  # 由Argo填充
            "workflow_id": None,
            "processing_time_ms": 0
        }
    }
    
    logger.info(f"特征文档构建完成, schema={schema_version}")
    return document


def write_output(output_path: str, document: dict):
    """写入输出"""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(document, f, ensure_ascii=False, indent=2)
    
    logger.info(f"写入输出文件: {output_path}")


def main():
    args = parse_args()
    
    try:
        # 读取所有输入
        scene_result = read_json(args.scene_input)
        ocr_result = read_json(args.ocr_input)
        small_image_result = read_json(args.small_image_input)
        
        face_result = None
        if args.face_result:
            face_result = read_json(args.face_result)
        
        # 检查是否有错误
        errors = []
        if scene_result.get('error'):
            errors.append(f"scene: {scene_result['error']}")
        if ocr_result.get('error'):
            errors.append(f"ocr: {ocr_result['error']}")
        if small_image_result.get('error'):
            errors.append(f"small-image: {small_image_result['error']}")
        
        if errors:
            logger.warning(f"部分分析失败: {errors}")
        
        # 构建特征文档
        document = build_feature_document(
            scene_result=scene_result,
            ocr_result=ocr_result,
            small_image_result=small_image_result,
            face_result=face_result,
            schema_version=args.schema_version
        )
        
        # 记录错误
        if errors:
            document['warnings'] = errors
        
        # 写入输出
        write_output(args.output, document)
        
        logger.info("特征文档构建完成")
        sys.exit(0)
        
    except Exception as e:
        logger.error(f"构建失败: {e}")
        error_doc = {
            "error": str(e),
            "status": "failed",
            "schema_version": args.schema_version
        }
        write_output(args.output, error_doc)
        sys.exit(1)


if __name__ == '__main__':
    main()