#!/usr/bin/env python3
"""
预警分析服务 - 轨迹分析入口脚本
从MySQL/数据源查询历史轨迹数据

用法:
    python yj_trajectory_analysis.py \
        --person-id P001 \
        --mysql-endpoint http://mysql-rest:8080/query \
        --output /outputs/trajectory-context.json
"""

import argparse
import json
import logging
import os
import sys
from pathlib import Path
from datetime import datetime, timedelta

import httpx

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('yj_trajectory_analysis')


def parse_args():
    parser = argparse.ArgumentParser(description='轨迹分析')
    parser.add_argument('--person-id', required=True, help='人员ID')
    parser.add_argument('--mysql-endpoint', default='http://mysql-rest:8080/query',
                        help='MySQL REST服务端点')
    parser.add_argument('--output', required=True, help='输出文件路径')
    parser.add_argument('--days-limit', type=int, default=30, help='查询天数限制')
    parser.add_argument('--timeout', type=float, default=10.0, help='请求超时时间')
    return parser.parse_args()


def query_trajectory_history(person_id: str, endpoint: str,
                             days_limit: int = 30, timeout: float = 10.0) -> dict:
    """
    查询轨迹历史数据
    
    返回格式:
    {
        "tracks": [
            {
                "event_time": "2024-01-01T10:00:00Z",
                "location": "地点A",
                "camera_id": "CAM001",
                "duration_minutes": 10
            },
            ...
        ],
        "summary": {
            "total_events": 100,
            "unique_locations": 15,
            "total_duration_hours": 5.0,
            "most_frequent_location": "地点A"
        }
    }
    """
    
    # 计算时间范围
    end_time = datetime.utcnow()
    start_time = end_time - timedelta(days=days_limit)
    
    # 构建查询请求
    query_request = {
        "person_id": person_id,
        "start_time": start_time.isoformat() + 'Z',
        "end_time": end_time.isoformat() + 'Z',
        "limit": 100  # 最大返回数量
    }
    
    logger.info(f"查询轨迹历史: person_id={person_id}, days={days_limit}")
    
    try:
        with httpx.Client(timeout=timeout) as client:
            response = client.post(
                f"{endpoint}/trajectory",
                json=query_request,
                headers={"Content-Type": "application/json"}
            )
            response.raise_for_status()
            data = response.json()
        
        tracks = data.get('tracks', [])
        
        # 构建摘要
        summary = build_trajectory_summary(tracks)
        
        logger.info(f"查询完成: 共{len(tracks)}条轨迹记录")
        
        return {
            "tracks": tracks,
            "summary": summary,
            "person_id": person_id,
            "query_time_range": {
                "start": start_time.isoformat() + 'Z',
                "end": end_time.isoformat() + 'Z',
                "days": days_limit
            }
        }
        
    except httpx.HTTPError as e:
        logger.error(f"轨迹查询失败: {e}")
        # 返回空数据而不是报错，允许后续流程继续
        return {
            "tracks": [],
            "summary": {"total_events": 0, "error": str(e)},
            "person_id": person_id,
            "error": str(e)
        }
    except Exception as e:
        logger.error(f"处理失败: {e}")
        return {
            "tracks": [],
            "summary": {"total_events": 0, "error": str(e)},
            "person_id": person_id,
            "error": str(e)
        }


def build_trajectory_summary(tracks: list) -> dict:
    """构建轨迹摘要"""
    if not tracks:
        return {
            "total_events": 0,
            "unique_locations": 0,
            "total_duration_hours": 0.0,
            "most_frequent_location": None
        }
    
    # 统计
    locations = {}
    total_duration = 0
    
    for track in tracks:
        loc = track.get('location', 'unknown')
        locations[loc] = locations.get(loc, 0) + 1
        total_duration += track.get('duration_minutes', 0)
    
    # 最频繁地点
    most_frequent = max(locations.items(), key=lambda x: x[1])[0] if locations else None
    
    return {
        "total_events": len(tracks),
        "unique_locations": len(locations),
        "total_duration_hours": round(total_duration / 60, 2),
        "most_frequent_location": most_frequent,
        "location_distribution": locations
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
        # 查询轨迹历史
        result = query_trajectory_history(
            person_id=args.person_id,
            endpoint=args.mysql_endpoint,
            days_limit=args.days_limit,
            timeout=args.timeout
        )
        
        # 添加元数据
        result['metadata'] = {
            'workflow_id': os.environ.get('ARGO_WORKFLOW_ID'),
            'node_id': os.environ.get('ARGO_NODE_ID'),
            'timestamp': datetime.utcnow().isoformat() + 'Z'
        }
        
        # 写入输出
        write_output(args.output, result)
        
        logger.info("轨迹分析完成")
        sys.exit(0)
        
    except Exception as e:
        logger.error(f"轨迹分析失败: {e}")
        error_result = {
            "error": str(e),
            "status": "failed",
            "person_id": args.person_id
        }
        write_output(args.output, error_result)
        sys.exit(1)


if __name__ == '__main__':
    main()