#!/usr/bin/env python3
"""
LLM大模型服务调用脚本
支持OpenAI兼容协议的多种大模型服务

支持的服务提供商:
- OpenAI: https://api.openai.com/v1
- 硅基流动 (SiliconFlow): https://api.siliconflow.cn/v1
- DeepSeek: https://api.deepseek.com/v1
- 智谱AI (ZhiPu): https://open.bigmodel.cn/api/paas/v4
- 自建服务: ip:port

用法:
    # 使用硅基流动
    python llm_inference.py \
        --provider siliconflow \
        --api-key $SILICONFLOW_API_KEY \
        --model Qwen/Qwen2.5-7B-Instruct \
        --prompt "你好" \
        --output result.json
    
    # 使用自建服务
    python llm_inference.py \
        --provider custom \
        --base-url http://192.168.1.100:8000/v1 \
        --model my-model \
        --prompt "你好" \
        --output result.json
    
    # 多模态（图片输入）
    python llm_inference.py \
        --provider siliconflow \
        --api-key $SILICONFLOW_API_KEY \
        --model Qwen/Qwen2-VL-7B-Instruct \
        --prompt "描述这张图片" \
        --image /inputs/photo.jpg \
        --output result.json
"""

import argparse
import base64
import json
import logging
import os
import sys
import time
from pathlib import Path
from typing import Any, Optional

import httpx

# 配置日志
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('llm_inference')

# 预设服务配置
PROVIDER_CONFIGS = {
    'openai': {
        'base_url': 'https://api.openai.com/v1',
        'default_model': 'gpt-4o-mini',
        'models': ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo']
    },
    'siliconflow': {
        'base_url': 'https://api.siliconflow.cn/v1',
        'default_model': 'Qwen/Qwen2.5-7B-Instruct',
        'models': [
            'Qwen/Qwen2.5-7B-Instruct',
            'Qwen/Qwen2.5-72B-Instruct',
            'Qwen/Qwen2-VL-7B-Instruct',
            'deepseek-ai/DeepSeek-V2.5',
            'THUDM/glm-4-9b-chat',
            'meta-llama/Meta-Llama-3.1-8B-Instruct'
        ]
    },
    'deepseek': {
        'base_url': 'https://api.deepseek.com/v1',
        'default_model': 'deepseek-chat',
        'models': ['deepseek-chat', 'deepseek-coder', 'deepseek-reasoner']
    },
    'zhipu': {
        'base_url': 'https://open.bigmodel.cn/api/paas/v4',
        'default_model': 'glm-4-flash',
        'models': ['glm-4', 'glm-4-flash', 'glm-4-plus', 'glm-4v']
    }
}


def parse_args():
    parser = argparse.ArgumentParser(
        description='LLM大模型服务调用',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__
    )
    
    # 服务提供商
    parser.add_argument(
        '--provider',
        choices=['openai', 'siliconflow', 'deepseek', 'zhipu', 'local', 'custom'],
        default='siliconflow',
        help='服务提供商类型'
    )
    
    # API配置
    parser.add_argument('--base-url', help='自定义API基础URL')
    parser.add_argument('--api-key', help='API密钥（或通过环境变量设置）')
    parser.add_argument('--api-key-env', default='LLM_API_KEY', help='API密钥环境变量名')
    
    # 直连服务配置
    parser.add_argument('--host', default='localhost', help='直连服务地址')
    parser.add_argument('--port', type=int, default=8000, help='直连服务端口')
    parser.add_argument('--protocol', choices=['http', 'https'], default='http', help='协议类型')
    
    # 模型配置
    parser.add_argument('--model', required=True, help='模型名称')
    parser.add_argument('--temperature', type=float, default=0.7, help='温度参数')
    parser.add_argument('--max-tokens', type=int, default=2048, help='最大输出token数')
    parser.add_argument('--top-p', type=float, default=1.0, help='Top-p参数')
    parser.add_argument('--frequency-penalty', type=float, default=0, help='频率惩罚')
    parser.add_argument('--presence-penalty', type=float, default=0, help='存在惩罚')
    
    # 输入输出
    parser.add_argument('--prompt', required=True, help='输入提示文本')
    parser.add_argument('--system-prompt', help='系统提示文本')
    parser.add_argument('--input', help='输入JSON文件路径（包含prompt等）')
    parser.add_argument('--output', required=True, help='输出文件路径')
    
    # 多模态
    parser.add_argument('--image', help='图片路径（多模态模型）')
    parser.add_argument('--image-base64', help='图片base64数据')
    parser.add_argument('--image-detail', choices=['low', 'high', 'auto'], default='auto', help='图片细节级别')
    
    # 请求配置
    parser.add_argument('--timeout', type=float, default=60.0, help='超时时间（秒）')
    parser.add_argument('--retry-times', type=int, default=3, help='重试次数')
    parser.add_argument('--retry-delay', type=float, default=1.0, help='重试间隔（秒）')
    
    # 流式输出
    parser.add_argument('--stream', action='store_true', help='流式输出')
    
    return parser.parse_args()


def get_api_key(args) -> str:
    """获取API密钥"""
    # 优先使用命令行参数
    if args.api_key:
        return args.api_key
    
    # 其次从环境变量获取
    api_key = os.environ.get(args.api_key_env)
    
    # 根据提供商尝试特定环境变量
    if not api_key:
        provider_env_map = {
            'openai': 'OPENAI_API_KEY',
            'siliconflow': 'SILICONFLOW_API_KEY',
            'deepseek': 'DEEPSEEK_API_KEY',
            'zhipu': 'ZHIPU_API_KEY'
        }
        env_name = provider_env_map.get(args.provider)
        if env_name:
            api_key = os.environ.get(env_name)
    
    return api_key


def get_base_url(args) -> str:
    """获取API基础URL"""
    if args.base_url:
        return args.base_url
    
    if args.provider == 'local':
        return f'{args.protocol}://{args.host}:{args.port}/v1'
    
    if args.provider == 'custom':
        # custom必须提供base_url
        raise ValueError('自定义服务必须提供 --base-url 参数')
    
    # 使用预设配置
    config = PROVIDER_CONFIGS.get(args.provider)
    if config:
        return config['base_url']
    
    raise ValueError(f'未知的服务提供商: {args.provider}')


def encode_image(image_path: str) -> str:
    """将图片编码为base64"""
    with open(image_path, 'rb') as f:
        return base64.b64encode(f.read()).decode('utf-8')


def build_messages(args) -> list[dict]:
    """构建消息列表"""
    messages = []
    
    # 系统提示
    if args.system_prompt:
        messages.append({'role': 'system', 'content': args.system_prompt})
    
    # 用户消息
    content = []
    
    # 文本内容
    content.append({'type': 'text', 'text': args.prompt})
    
    # 图片内容（多模态）
    if args.image or args.image_base64:
        image_base64 = args.image_base64 or encode_image(args.image)
        content.append({
            'type': 'image_url',
            'image_url': {
                'url': f'data:image/jpeg;base64,{image_base64}',
                'detail': args.image_detail
            }
        })
    
    messages.append({'role': 'user', 'content': content})
    
    return messages


def call_llm(
    base_url: str,
    api_key: Optional[str],
    model: str,
    messages: list[dict],
    temperature: float,
    max_tokens: int,
    top_p: float,
    frequency_penalty: float,
    presence_penalty: float,
    timeout: float,
    retry_times: int,
    retry_delay: float,
    stream: bool = False
) -> dict:
    """调用LLM API"""
    
    endpoint = f'{base_url}/chat/completions'
    
    request_body = {
        'model': model,
        'messages': messages,
        'temperature': temperature,
        'max_tokens': max_tokens,
        'top_p': top_p,
        'frequency_penalty': frequency_penalty,
        'presence_penalty': presence_penalty,
        'stream': stream
    }
    
    headers = {'Content-Type': 'application/json'}
    if api_key:
        headers['Authorization'] = f'Bearer {api_key}'
    
    logger.info(f'调用LLM: {endpoint}')
    logger.info(f'模型: {model}')
    
    last_error = None
    for attempt in range(retry_times):
        try:
            with httpx.Client(timeout=timeout) as client:
                response = client.post(endpoint, json=request_body, headers=headers)
                response.raise_for_status()
                result = response.json()
                
                logger.info(f'LLM调用成功')
                return {
                    'response': result['choices'][0]['message']['content'],
                    'usage': result.get('usage', {}),
                    'model': model,
                    'provider': endpoint.split('/')[2],
                    'finish_reason': result['choices'][0].get('finish_reason'),
                    'raw_response': result
                }
                
        except httpx.HTTPStatusError as e:
            last_error = e
            logger.warning(f'HTTP错误 (尝试 {attempt + 1}/{retry_times}): {e.response.status_code}')
            
            # 解析错误响应
            try:
                error_detail = e.response.json()
                logger.error(f'错误详情: {error_detail}')
            except:
                logger.error(f'错误响应: {e.response.text}')
            
            if attempt < retry_times - 1:
                time.sleep(retry_delay * (attempt + 1))  # 指数退避
                
        except httpx.RequestError as e:
            last_error = e
            logger.warning(f'网络错误 (尝试 {attempt + 1}/{retry_times}): {e}')
            
            if attempt < retry_times - 1:
                time.sleep(retry_delay * (attempt + 1))
    
    raise Exception(f'LLM调用失败: {last_error}')


def write_output(output_path: str, result: dict):
    """写入输出"""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    
    logger.info(f'输出写入: {output_path}')


def main():
    args = parse_args()
    
    try:
        # 获取配置
        base_url = get_base_url(args)
        api_key = get_api_key(args)
        
        # 从输入文件读取（如果提供）
        if args.input:
            with open(args.input, 'r', encoding='utf-8') as f:
                input_data = json.load(f)
            if 'prompt' in input_data and not args.prompt:
                args.prompt = input_data['prompt']
            if 'system_prompt' in input_data and not args.system_prompt:
                args.system_prompt = input_data['system_prompt']
            if 'image_base64' in input_data and not args.image_base64:
                args.image_base64 = input_data['image_base64']
        
        # 构建消息
        messages = build_messages(args)
        
        # 调用LLM
        result = call_llm(
            base_url=base_url,
            api_key=api_key,
            model=args.model,
            messages=messages,
            temperature=args.temperature,
            max_tokens=args.max_tokens,
            top_p=args.top_p,
            frequency_penalty=args.frequency_penalty,
            presence_penalty=args.presence_penalty,
            timeout=args.timeout,
            retry_times=args.retry_times,
            retry_delay=args.retry_delay,
            stream=args.stream
        )
        
        # 添加元数据
        result['metadata'] = {
            'provider': args.provider,
            'base_url': base_url,
            'timestamp': time.strftime('%Y-%m-%d %H:%M:%S'),
            'workflow_node': os.environ.get('ARGO_WORKFLOW_NODE_ID', 'local')
        }
        
        # 写入输出
        write_output(args.output, result)
        
        logger.info('处理完成')
        sys.exit(0)
        
    except Exception as e:
        logger.error(f'处理失败: {e}')
        error_output = {
            'error': str(e),
            'status': 'failed'
        }
        write_output(args.output, error_output)
        sys.exit(1)


if __name__ == '__main__':
    main()