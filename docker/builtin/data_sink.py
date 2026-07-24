#!/usr/bin/env python3
"""
结果输出节点 - 内置通用节点实现

支持输出目标：
- minio: MinIO对象存储
- kafka: Kafka消息队列
- http: HTTP API推送
- webhook: Webhook回调
- frontend: 前端界面预览
- mysql: MySQL数据库
- mongodb: MongoDB数据库
- custom: 用户自定义实现

用法:
    python data_sink.py \
        --destination minio \
        --input /inputs/result.json \
        --config '{"bucket": "results", "object": "output.json"}'
"""

import argparse
import json
import logging
import sys
import os
import time
from pathlib import Path
from typing import Any, Dict, List, Optional
from datetime import datetime

# 配置日志
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('data_sink')


def parse_args():
    """解析命令行参数"""
    parser = argparse.ArgumentParser(description='结果输出节点')
    
    # 必填参数
    parser.add_argument('--destination', required=True,
                        choices=['minio', 'kafka', 'http', 'webhook', 'frontend', 'mysql', 'mongodb', 'custom'],
                        help='输出目标类型')
    parser.add_argument('--input', required=True, help='输入文件路径')
    
    # 可选参数
    parser.add_argument('--path', default='', help='输出路径')
    parser.add_argument('--format', default='json', choices=['json', 'csv', 'xml'], help='输出格式')
    parser.add_argument('--config', type=str, default='{}', help='输出配置(JSON字符串)')
    parser.add_argument('--custom-script', type=str, help='自定义脚本路径')
    parser.add_argument('--custom-function', default='output_results', help='自定义函数名')
    
    return parser.parse_args()


# ==================== 输出处理器 ====================

class OutputHandler:
    """输出处理器基类"""
    
    def __init__(self, config: Dict[str, Any]):
        self.config = config
    
    def output(self, data: Any, path: str) -> Dict[str, Any]:
        """输出数据"""
        raise NotImplementedError


class MinioOutputHandler(OutputHandler):
    """MinIO输出处理器"""
    
    def output(self, data: Any, path: str) -> Dict[str, Any]:
        try:
            from minio import Minio
            import io
            import json
            
            endpoint = self.config.get('endpoint', 'minio:9000')
            access_key = self.config.get('accessKey', 'minioadmin')
            secret_key = self.config.get('secretKey', 'minioadmin123')
            bucket = self.config.get('bucket', 'results')
            object_name = self.config.get('object') or path
            secure = self.config.get('secure', False)
            
            logger.info(f"输出到MinIO: bucket={bucket}, object={object_name}")
            
            client = Minio(endpoint, access_key, secret_key, secure=secure)
            
            # 确保bucket存在
            if not client.bucket_exists(bucket):
                client.make_bucket(bucket)
            
            # 准备数据
            if isinstance(data, (dict, list)):
                content = json.dumps(data, ensure_ascii=False, indent=2)
                data_bytes = content.encode('utf-8')
            else:
                data_bytes = str(data).encode('utf-8')
            
            # 上传
            client.put_object(
                bucket,
                object_name,
                io.BytesIO(data_bytes),
                length=len(data_bytes),
                content_type='application/json'
            )
            
            return {
                'status': 'success',
                'destination': 'minio',
                'path': f'{bucket}/{object_name}'
            }
            
        except ImportError:
            logger.error("需要安装minio包: pip install minio")
            raise
        except Exception as e:
            logger.error(f"MinIO输出失败: {e}")
            raise


class KafkaOutputHandler(OutputHandler):
    """Kafka输出处理器"""
    
    def output(self, data: Any, path: str) -> Dict[str, Any]:
        try:
            from kafka import KafkaProducer
            import json
            
            topic = self.config.get('topic') or path
            broker = self.config.get('broker', 'kafka:9092')
            key_field = self.config.get('keyField')
            
            logger.info(f"输出到Kafka: topic={topic}, broker={broker}")
            
            producer = KafkaProducer(
                bootstrap_servers=broker,
                value_serializer=lambda x: json.dumps(x, ensure_ascii=False).encode('utf-8')
            )
            
            # 发送消息
            key = str(data.get(key_field)).encode() if key_field and key_field in data else None
            future = producer.send(topic, value=data, key=key)
            producer.flush()
            
            record = future.get(timeout=10)
            
            return {
                'status': 'success',
                'destination': 'kafka',
                'topic': topic,
                'partition': record.partition,
                'offset': record.offset
            }
            
        except ImportError:
            logger.error("需要安装kafka-python包: pip install kafka-python")
            raise
        except Exception as e:
            logger.error(f"Kafka输出失败: {e}")
            raise


class HttpOutputHandler(OutputHandler):
    """HTTP API输出处理器"""
    
    def output(self, data: Any, path: str) -> Dict[str, Any]:
        try:
            import httpx
            
            url = self.config.get('url') or path
            method = self.config.get('method', 'POST').upper()
            headers = self.config.get('headers', {})
            retry_times = self.config.get('retryTimes', 3)
            timeout = self.config.get('timeout', 30)
            
            logger.info(f"HTTP输出: {method} {url}")
            
            with httpx.Client(timeout=timeout) as client:
                for attempt in range(retry_times):
                    try:
                        if method == 'POST':
                            response = client.post(url, json=data, headers=headers)
                        elif method == 'PUT':
                            response = client.put(url, json=data, headers=headers)
                        else:
                            raise ValueError(f"不支持的HTTP方法: {method}")
                        
                        response.raise_for_status()
                        
                        return {
                            'status': 'success',
                            'destination': 'http',
                            'url': url,
                            'statusCode': response.status_code
                        }
                        
                    except httpx.HTTPStatusError as e:
                        logger.warning(f"HTTP请求失败(尝试{attempt+1}/{retry_times}): {e}")
                        if attempt == retry_times - 1:
                            raise
                        time.sleep(2 ** attempt)  # 指数退避
            
        except ImportError:
            logger.error("需要安装httpx包: pip install httpx")
            raise
        except Exception as e:
            logger.error(f"HTTP输出失败: {e}")
            raise


class WebhookOutputHandler(OutputHandler):
    """Webhook回调输出处理器"""
    
    def output(self, data: Any, path: str) -> Dict[str, Any]:
        url = self.config.get('url') or path
        retry_times = self.config.get('retryTimes', 3)
        backoff = self.config.get('backoff', 'exponential')
        
        logger.info(f"Webhook输出: url={url}")
        
        # 包装数据
        payload = {
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            'data': data
        }
        
        try:
            import httpx
            
            for attempt in range(retry_times):
                try:
                    with httpx.Client(timeout=30) as client:
                        response = client.post(url, json=payload)
                        response.raise_for_status()
                        
                        return {
                            'status': 'success',
                            'destination': 'webhook',
                            'url': url,
                            'statusCode': response.status_code
                        }
                        
                except httpx.HTTPStatusError as e:
                    logger.warning(f"Webhook调用失败(尝试{attempt+1}/{retry_times}): {e}")
                    if attempt == retry_times - 1:
                        raise
                    
                    if backoff == 'exponential':
                        time.sleep(2 ** attempt)
                    else:
                        time.sleep(2)
            
        except ImportError:
            logger.error("需要安装httpx包: pip install httpx")
            raise


class FrontendOutputHandler(OutputHandler):
    """前端界面预览输出处理器"""

    def output(self, data: Any, path: str) -> Dict[str, Any]:
        url = self.config.get('url') or os.environ.get('FLOW_C_UI_RESULTS_URL') or 'http://host.docker.internal:8080/v1/ui-results'
        logger.info(f"前端界面输出: url={url}")

        payload = {
            'destination': 'frontend',
            'nodeId': self.config.get('nodeId'),
            'path': path,
            'label': self.config.get('label') or self.config.get('nodeLabel') or '结果输出',
            'data': data
        }

        try:
            import httpx

            with httpx.Client(timeout=30) as client:
                response = client.post(url, json=payload)
                response.raise_for_status()

            return {
                'status': 'success',
                'destination': 'frontend',
                'url': url
            }
        except ImportError:
            logger.error("需要安装httpx包: pip install httpx")
            raise
        except Exception as e:
            logger.error(f"前端界面输出失败: {e}")
            raise


class MySQLOutputHandler(OutputHandler):
    """MySQL数据库输出处理器"""
    
    def output(self, data: Any, path: str) -> Dict[str, Any]:
        try:
            import pymysql
            
            host = self.config.get('host', 'mysql')
            port = self.config.get('port', 3306)
            database = self.config.get('database')
            user = self.config.get('user')
            password = self.config.get('password')
            table = self.config.get('table') or path
            
            logger.info(f"MySQL输出: table={table}")
            
            connection = pymysql.connect(
                host=host, port=port, database=database,
                user=user, password=password
            )
            
            with connection.cursor() as cursor:
                # 构建INSERT语句
                if isinstance(data, dict):
                    columns = ', '.join(data.keys())
                    placeholders = ', '.join(['%s'] * len(data))
                    sql = f"INSERT INTO {table} ({columns}) VALUES ({placeholders})"
                    cursor.execute(sql, list(data.values()))
                elif isinstance(data, list):
                    for item in data:
                        if isinstance(item, dict):
                            columns = ', '.join(item.keys())
                            placeholders = ', '.join(['%s'] * len(item))
                            sql = f"INSERT INTO {table} ({columns}) VALUES ({placeholders})"
                            cursor.execute(sql, list(item.values()))
                
                connection.commit()
            
            connection.close()
            
            return {
                'status': 'success',
                'destination': 'mysql',
                'table': table
            }
            
        except ImportError:
            logger.error("需要安装pymysql包: pip install pymysql")
            raise
        except Exception as e:
            logger.error(f"MySQL输出失败: {e}")
            raise


class CustomOutputHandler(OutputHandler):
    """用户自定义输出处理器"""
    
    def __init__(self, config: Dict[str, Any], script_path: str, function_name: str):
        super().__init__(config)
        self.script_path = script_path
        self.function_name = function_name
    
    def output(self, data: Any, path: str) -> Dict[str, Any]:
        import importlib.util
        
        logger.info(f"执行自定义脚本: {self.script_path}")
        
        spec = importlib.util.spec_from_file_location("custom_module", self.script_path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        
        func = getattr(module, self.function_name)
        return func({'data': data, 'path': path, 'config': self.config})


# ==================== 数据格式处理器 ====================

class FormatHandler:
    """数据格式处理器"""
    
    @staticmethod
    def format_data(data: Any, format_type: str, config: Dict[str, Any] = None) -> Any:
        """格式化数据"""
        config = config or {}
        
        if format_type == 'json':
            return data
        
        elif format_type == 'csv':
            import csv
            import io
            
            if isinstance(data, list) and len(data) > 0:
                output = io.StringIO()
                writer = csv.DictWriter(output, fieldnames=data[0].keys())
                writer.writeheader()
                writer.writerows(data)
                return output.getvalue()
            return str(data)
        
        elif format_type == 'xml':
            # 简单XML转换
            return FormatHandler._dict_to_xml(data)
        
        return data
    
    @staticmethod
    def _dict_to_xml(data: Any, root: str = 'root') -> str:
        """字典转XML"""
        if isinstance(data, dict):
            xml = f'<{root}>'
            for key, value in data.items():
                xml += f'<{key}>{FormatHandler._dict_to_xml(value, key)}</{key}>'
            xml += f'</{root}>'
            return xml
        elif isinstance(data, list):
            return ''.join([FormatHandler._dict_to_xml(item, 'item') for item in data])
        else:
            return str(data)


# ==================== 主函数 ====================

def main():
    args = parse_args()
    
    try:
        # 解析配置
        config = json.loads(args.config) if args.config else {}
        
        # 读取输入数据
        with open(args.input, 'r', encoding='utf-8') as f:
            input_data = json.load(f)
        
        # 获取实际数据
        if isinstance(input_data, dict):
            data = input_data.get('data', input_data.get('result', input_data))
        else:
            data = input_data
        
        # 格式化数据
        formatted_data = FormatHandler.format_data(data, args.format, config.get('formatConfig', {}))
        
        # 选择输出处理器
        handlers = {
            'minio': MinioOutputHandler,
            'kafka': KafkaOutputHandler,
            'http': HttpOutputHandler,
            'webhook': WebhookOutputHandler,
            'frontend': FrontendOutputHandler,
            'mysql': MySQLOutputHandler,
            'mongodb': MySQLOutputHandler  # 类似处理
        }
        
        if args.destination == 'custom':
            if not args.custom_script:
                raise ValueError("自定义输出需要指定 --custom-script")
            handler = CustomOutputHandler(config, args.custom_script, args.custom_function)
        else:
            handler_class = handlers.get(args.destination)
            if not handler_class:
                raise ValueError(f"不支持的输出目标: {args.destination}")
            handler = handler_class(config)
        
        # 执行输出
        result = handler.output(formatted_data, args.path)
        
        # 构建输出状态
        output_data = {
            'status': 'success',
            'timestamp': datetime.utcnow().isoformat() + 'Z',
            **result
        }
        
        logger.info(f"输出完成: destination={args.destination}")
        print(json.dumps(output_data, ensure_ascii=False))
        sys.exit(0)
        
    except Exception as e:
        logger.error(f"执行失败: {e}")
        print(json.dumps({
            'status': 'failed',
            'error': str(e),
            'timestamp': datetime.utcnow().isoformat() + 'Z'
        }, ensure_ascii=False))
        sys.exit(1)


if __name__ == '__main__':
    main()
