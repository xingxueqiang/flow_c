#!/usr/bin/env python3
"""
预警分析服务 - 结果持久化入口脚本
保存分析结果到文件系统和MinIO

用法:
    python yj_result_persist.py \
        --analysis-record /inputs/analysis-record.json \
        --storage-root /data/yj-warning \
        --minio-bucket yj-warning-results \
        --output /outputs/persist-result.json
"""

import argparse
import json
import logging
import os
import sys
from pathlib import Path
from datetime import datetime
import hashlib

import httpx

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('yj_result_persist')


def parse_args():
    parser = argparse.ArgumentParser(description='结果持久化')
    parser.add_argument('--analysis-record', required=True, help='分析记录文件')
    parser.add_argument('--storage-root', default='/data/yj-warning', help='存储根目录')
    parser.add_argument('--minio-bucket', default='yj-warning-results', help='MinIO存储桶')
    parser.add_argument('--minio-endpoint', default='http://minio:9000', help='MinIO端点')
    parser.add_argument('--output', required=True, help='输出文件路径')
    parser.add_argument('--upload-minio', type=bool, default=True, help='是否上传MinIO')
    return parser.parse_args()


def read_json(path: str) -> dict:
    """读取JSON文件"""
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"文件不存在: {path}")
    
    with open(p, 'r', encoding='utf-8') as f:
        return json.load(f)


def generate_storage_path(record: dict, storage_root: str) -> Path:
    """
    生成存储路径
    
    格式: /data/yj-warning/{person_id}/{date}/{request_id}.json
    """
    person_id = record.get('person_id', 'unknown')
    request_id = record.get('request_id', 'unknown')
    
    # 按日期分目录
    date_str = datetime.utcnow().strftime('%Y-%m-%d')
    
    path = Path(storage_root) / person_id / date_str / f"{request_id}.json"
    
    return path


def save_to_local(record: dict, storage_path: Path) -> dict:
    """保存到本地文件系统"""
    storage_path.parent.mkdir(parents=True, exist_ok=True)
    
    with open(storage_path, 'w', encoding='utf-8') as f:
        json.dump(record, f, ensure_ascii=False, indent=2)
    
    logger.info(f"保存到本地: {storage_path}")
    
    return {
        "path": str(storage_path),
        "size_bytes": storage_path.stat().st_size,
        "timestamp": datetime.utcnow().isoformat() + 'Z'
    }


def upload_to_minio(record: dict, bucket: str, endpoint: str,
                     object_name: str) -> dict:
    """
    上传到MinIO
    
    返回上传结果信息
    """
    access_key = os.environ.get('MINIO_ACCESS_KEY', 'minioadmin')
    secret_key = os.environ.get('MINIO_SECRET_KEY', 'minioadmin123')
    
    # MinIO上传URL
    upload_url = f"{endpoint}/{bucket}/{object_name}"
    
    # 准备数据
    data = json.dumps(record, ensure_ascii=False, indent=2).encode('utf-8')
    
    logger.info(f"上传到MinIO: {upload_url}")
    
    try:
        # 使用PUT请求上传
        with httpx.Client(timeout=30.0) as client:
            # 先创建bucket（如果不存在）
            # 注意：实际部署需要配置MinIO权限
            
            response = client.put(
                upload_url,
                content=data,
                headers={
                    "Content-Type": "application/json",
                    "Content-Length": str(len(data))
                },
                auth=(access_key, secret_key)
            )
            
            if response.status_code in [200, 204]:
                logger.info(f"MinIO上传成功: {object_name}")
                return {
                    "bucket": bucket,
                    "object_name": object_name,
                    "endpoint": endpoint,
                    "size_bytes": len(data),
                    "status": "success"
                }
            else:
                logger.warning(f"MinIO上传失败: {response.status_code}")
                return {
                    "bucket": bucket,
                    "object_name": object_name,
                    "status": "failed",
                    "error": f"HTTP {response.status_code}"
                }
                
    except Exception as e:
        logger.error(f"MinIO上传异常: {e}")
        return {
            "bucket": bucket,
            "object_name": object_name,
            "status": "failed",
            "error": str(e)
        }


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
        # 读取分析记录
        record = read_json(args.analysis_record)
        
        # 生成本地存储路径
        storage_path = generate_storage_path(record, args.storage_root)
        
        # 保存到本地
        local_result = save_to_local(record, storage_path)
        
        # 上传到MinIO
        minio_result = None
        if args.upload_minio:
            object_name = f"{record.get('person_id', 'unknown')}/{datetime.utcnow().strftime('%Y-%m-%d')}/{record.get('request_id', 'unknown')}.json"
            minio_result = upload_to_minio(
                record=record,
                bucket=args.minio_bucket,
                endpoint=args.minio_endpoint,
                object_name=object_name
            )
        
        # 构建结果
        result = {
            "status": "success",
            "record_id": record.get('request_id'),
            "person_id": record.get('person_id'),
            "storage": {
                "local": local_result,
                "minio": minio_result
            },
            "timestamp": datetime.utcnow().isoformat() + 'Z',
            "metadata": {
                "workflow_id": os.environ.get('ARGO_WORKFLOW_ID'),
                "node_id": os.environ.get('ARGO_NODE_ID')
            }
        }
        
        # 写入输出
        write_output(args.output, result)
        
        logger.info("结果持久化完成")
        sys.exit(0)
        
    except Exception as e:
        logger.error(f"结果持久化失败: {e}")
        error_result = {
            "status": "failed",
            "error": str(e),
            "timestamp": datetime.utcnow().isoformat() + 'Z'
        }
        write_output(args.output, error_result)
        sys.exit(1)


if __name__ == '__main__':
    main()