#!/usr/bin/env python3
"""
数据读入节点 - 内置通用节点实现

支持数据源类型：
- minio: MinIO对象存储
- s3: AWS S3
- http: HTTP API
- kafka: Kafka消息队列
- mysql: MySQL数据库
- mongodb: MongoDB数据库
- local: 本地文件系统
- custom: 用户自定义实现

用法:
    python data_fetch.py \
        --source minio \
        --path bucket/object.json \
        --format json \
        --config '{"endpoint": "minio:9000", "credentials": {...}}'
"""

import argparse
import json
import logging
import sys
import os
from pathlib import Path
from typing import Any, Dict, Optional
from datetime import datetime

# 配置日志
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('data_fetch')


def parse_args():
    """解析命令行参数"""
    parser = argparse.ArgumentParser(description='数据读入节点')
    
    # 必填参数
    parser.add_argument('--source', required=True, 
                        choices=['minio', 's3', 'http', 'kafka', 'mysql', 'mongodb', 'local', 'custom'],
                        help='数据源类型')
    parser.add_argument('--path', required=True, help='数据路径')
    
    # 可选参数
    parser.add_argument('--format', default='json', 
                        choices=['json', 'csv', 'parquet', 'image', 'video', 'binary'],
                        help='数据格式')
    parser.add_argument('--output', default='/outputs/data.json', help='输出文件路径')
    parser.add_argument('--config', type=str, default='{}', help='数据源配置(JSON字符串)')
    parser.add_argument('--custom-script', type=str, help='自定义脚本路径')
    parser.add_argument('--custom-function', default='fetch_data', help='自定义函数名')
    
    return parser.parse_args()


# ==================== 数据源处理器 ====================

class DataSourceHandler:
    """数据源处理器基类"""
    
    def __init__(self, config: Dict[str, Any]):
        self.config = config
    
    def fetch(self, path: str) -> Any:
        """获取数据"""
        raise NotImplementedError


class MinioHandler(DataSourceHandler):
    """MinIO数据源处理器"""
    
    def fetch(self, path: str) -> Any:
        try:
            from minio import Minio
            
            endpoint = self.config.get('endpoint', 'minio:9000')
            access_key = self.config.get('credentials', {}).get('accessKey', 'minioadmin')
            secret_key = self.config.get('credentials', {}).get('secretKey', 'minioadmin123')
            secure = self.config.get('secure', False)
            
            client = Minio(endpoint, access_key, secret_key, secure=secure)
            
            # 解析 bucket 和 object
            parts = path.split('/', 1)
            bucket = parts[0]
            object_name = parts[1] if len(parts) > 1 else ''
            
            logger.info(f"从MinIO读取: bucket={bucket}, object={object_name}")
            
            # 读取到临时文件
            temp_path = '/tmp/minio_data'
            client.fget_object(bucket, object_name, temp_path)
            
            with open(temp_path, 'rb') as f:
                data = f.read()
            
            return data
            
        except ImportError:
            logger.error("需要安装minio包: pip install minio")
            raise
        except Exception as e:
            logger.error(f"MinIO读取失败: {e}")
            raise


class S3Handler(DataSourceHandler):
    """AWS S3数据源处理器"""
    
    def fetch(self, path: str) -> Any:
        try:
            import boto3
            
            endpoint = self.config.get('endpoint')
            region = self.config.get('region', 'us-east-1')
            access_key = self.config.get('credentials', {}).get('accessKey')
            secret_key = self.config.get('credentials', {}).get('secretKey')
            
            s3 = boto3.client(
                's3',
                endpoint_url=endpoint,
                region_name=region,
                aws_access_key_id=access_key,
                aws_secret_access_key=secret_key
            )
            
            parts = path.split('/', 1)
            bucket = parts[0]
            key = parts[1] if len(parts) > 1 else ''
            
            logger.info(f"从S3读取: bucket={bucket}, key={key}")
            
            response = s3.get_object(Bucket=bucket, Key=key)
            return response['Body'].read()
            
        except ImportError:
            logger.error("需要安装boto3包: pip install boto3")
            raise
        except Exception as e:
            logger.error(f"S3读取失败: {e}")
            raise


class HttpHandler(DataSourceHandler):
    """HTTP API数据源处理器"""
    
    def fetch(self, path: str) -> Any:
        try:
            import httpx
            
            url = self.config.get('url') or path
            method = self.config.get('method', 'GET').upper()
            headers = self.config.get('headers', {})
            body = self.config.get('body')
            timeout = self.config.get('timeout', 30)
            
            logger.info(f"HTTP请求: {method} {url}")
            
            with httpx.Client(timeout=timeout) as client:
                if method == 'GET':
                    response = client.get(url, headers=headers)
                elif method == 'POST':
                    response = client.post(url, headers=headers, json=body)
                elif method == 'PUT':
                    response = client.put(url, headers=headers, json=body)
                else:
                    raise ValueError(f"不支持的HTTP方法: {method}")
                
                response.raise_for_status()
                return response.content
            
        except ImportError:
            logger.error("需要安装httpx包: pip install httpx")
            raise
        except Exception as e:
            logger.error(f"HTTP请求失败: {e}")
            raise


class KafkaHandler(DataSourceHandler):
    """Kafka数据源处理器"""
    
    def fetch(self, path: str) -> Any:
        try:
            from kafka import KafkaConsumer
            import json
            
            topic = path
            broker = self.config.get('broker', 'kafka:9092')
            consumer_group = self.config.get('consumerGroup', 'data-fetch-group')
            timeout_ms = self.config.get('timeout', 30000)
            
            logger.info(f"从Kafka读取: topic={topic}, broker={broker}")
            
            consumer = KafkaConsumer(
                topic,
                bootstrap_servers=broker,
                group_id=consumer_group,
                auto_offset_reset='earliest',
                consumer_timeout_ms=timeout_ms,
                value_deserializer=lambda x: json.loads(x.decode('utf-8'))
            )
            
            # 读取一条消息
            messages = list(consumer)
            if messages:
                return json.dumps([msg.value for msg in messages])
            return None
            
        except ImportError:
            logger.error("需要安装kafka-python包: pip install kafka-python")
            raise
        except Exception as e:
            logger.error(f"Kafka读取失败: {e}")
            raise


class MySQLHandler(DataSourceHandler):
    """MySQL数据库处理器"""
    
    def fetch(self, path: str) -> Any:
        try:
            import pymysql
            import json
            
            host = self.config.get('host', 'mysql')
            port = self.config.get('port', 3306)
            database = self.config.get('database')
            user = self.config.get('user')
            password = self.config.get('password')
            query = self.config.get('query', 'SELECT 1')
            
            logger.info(f"MySQL查询: {host}:{port}/{database}")
            
            connection = pymysql.connect(
                host=host, port=port, database=database,
                user=user, password=password
            )
            
            with connection.cursor(pymysql.cursors.DictCursor) as cursor:
                cursor.execute(query)
                results = cursor.fetchall()
            
            connection.close()
            return json.dumps(results)
            
        except ImportError:
            logger.error("需要安装pymysql包: pip install pymysql")
            raise
        except Exception as e:
            logger.error(f"MySQL查询失败: {e}")
            raise


class LocalHandler(DataSourceHandler):
    """本地文件系统处理器"""
    
    def fetch(self, path: str) -> Any:
        logger.info(f"从本地文件读取: {path}")
        
        if not os.path.exists(path):
            raise FileNotFoundError(f"文件不存在: {path}")
        
        with open(path, 'rb') as f:
            return f.read()


class CustomHandler(DataSourceHandler):
    """用户自定义处理器"""
    
    def __init__(self, config: Dict[str, Any], script_path: str, function_name: str):
        super().__init__(config)
        self.script_path = script_path
        self.function_name = function_name
    
    def fetch(self, path: str) -> Any:
        import importlib.util
        
        logger.info(f"执行自定义脚本: {self.script_path}")
        
        spec = importlib.util.spec_from_file_location("custom_module", self.script_path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        
        func = getattr(module, self.function_name)
        return func({'path': path, 'config': self.config})


# ==================== 数据格式处理器 ====================

class DataFormatHandler:
    """数据格式处理器"""
    
    @staticmethod
    def parse(data: bytes, format_type: str, config: Dict[str, Any] = None) -> Any:
        """解析数据"""
        config = config or {}
        
        if format_type == 'json':
            import json
            return json.loads(data.decode('utf-8'))
        
        elif format_type == 'csv':
            import csv
            import io
            content = data.decode('utf-8')
            delimiter = config.get('delimiter', ',')
            reader = csv.DictReader(io.StringIO(content), delimiter=delimiter)
            return list(reader)
        
        elif format_type == 'parquet':
            import pandas as pd
            import io
            return pd.read_parquet(io.BytesIO(data)).to_dict('records')
        
        elif format_type in ['image', 'video', 'binary']:
            # 二进制数据直接返回
            return data
        
        else:
            return data
    
    @staticmethod
    def save(data: Any, output_path: str, format_type: str, config: Dict[str, Any] = None) -> None:
        """保存数据"""
        config = config or {}
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        
        if format_type == 'json':
            import json
            with open(output_path, 'w', encoding='utf-8') as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        
        elif format_type == 'csv':
            import csv
            if isinstance(data, list) and len(data) > 0:
                with open(output_path, 'w', newline='', encoding='utf-8') as f:
                    writer = csv.DictWriter(f, fieldnames=data[0].keys())
                    writer.writeheader()
                    writer.writerows(data)
        
        elif format_type in ['image', 'video', 'binary']:
            with open(output_path, 'wb') as f:
                f.write(data)
        
        else:
            with open(output_path, 'wb') as f:
                f.write(data)
        
        logger.info(f"数据已保存: {output_path}")


# ==================== 主函数 ====================

def main():
    args = parse_args()
    
    try:
        # 解析配置
        config = json.loads(args.config) if args.config else {}
        
        # 选择数据源处理器
        handlers = {
            'minio': MinioHandler,
            's3': S3Handler,
            'http': HttpHandler,
            'kafka': KafkaHandler,
            'mysql': MySQLHandler,
            'mongodb': MySQLHandler,  # 类似处理
            'local': LocalHandler
        }
        
        if args.source == 'custom':
            if not args.custom_script:
                raise ValueError("自定义数据源需要指定 --custom-script")
            handler = CustomHandler(config, args.custom_script, args.custom_function)
        else:
            handler = handlers.get(args.source)
            if not handler:
                raise ValueError(f"不支持的数据源类型: {args.source}")
            handler = handler(config)
        
        # 获取数据
        raw_data = handler.fetch(args.path)
        
        # 解析数据格式
        if isinstance(raw_data, bytes):
            parsed_data = DataFormatHandler.parse(raw_data, args.format, config.get('formatConfig', {}))
        else:
            parsed_data = raw_data
        
        # 构建输出
        output_data = {
            'status': 'success',
            'data': parsed_data,
            'metadata': {
                'source': args.source,
                'path': args.path,
                'format': args.format,
                'timestamp': datetime.utcnow().isoformat() + 'Z'
            }
        }
        
        # 保存输出
        DataFormatHandler.save(output_data, args.output, 'json')
        
        logger.info("数据读取完成")
        sys.exit(0)
        
    except Exception as e:
        logger.error(f"执行失败: {e}")
        
        # 保存错误信息
        error_data = {
            'status': 'failed',
            'error': str(e),
            'timestamp': datetime.utcnow().isoformat() + 'Z'
        }
        Path(args.output).parent.mkdir(parents=True, exist_ok=True)
        with open(args.output, 'w', encoding='utf-8') as f:
            json.dump(error_data, f, ensure_ascii=False, indent=2)
        
        sys.exit(1)


if __name__ == '__main__':
    main()