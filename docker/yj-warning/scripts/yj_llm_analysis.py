#!/usr/bin/env python3
"""
预警分析服务 - LLM分析入口脚本
用于场景分析、OCR分析、小图分析

用法:
    python yj_llm_analysis.py \
        --endpoint http://llm-service:8000/v1/chat/completions \
        --model Qwen/Qwen3-VL-30B-A3B-Instruct \
        --prompt-type scene \
        --input /inputs/image.json \
        --output /outputs/result.json
"""

import argparse
import json
import logging
import os
import sys
from pathlib import Path

import httpx

# 配置日志
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('yj_llm_analysis')

# LLM提示模板
PROMPT_TEMPLATES = {
    'scene': """
你是一个专业的视频监控场景分析助手。请分析以下图片内容，按要求输出结果。

输入：包含人脸大图的图片（base64编码）

输出要求（严格遵守JSON格式）：
{
    "scene_context": "场景描述（不超过20字）",
    "posture_or_condition": "姿态或状态描述（不超过20字）",
    "carried_objects": "随身物品描述（不超过20字）",
    "companion_context": true或false
}
""",
    'ocr': """
你是一个专业的OCR文字识别助手。请识别以下图片中的所有文字内容。

输出格式（JSON格式）：
{
    "raw_detections": ["文字1", "文字2"],
    "watermark_text": ["水印文字1"],
    "scene_text": ["场景文字1", "场景文字2"]
}
""",
    'small-image': """
你是一个专业的视频监控人物分析助手。请分析以下人脸小图。

输出格式（JSON格式）：
{
    "face_occlusion": "遮挡描述",
    "facial_expression": "表情描述",
    "emotion": "情绪状态"
}
"""
}


def parse_args():
    parser = argparse.ArgumentParser(description='LLM分析服务')
    parser.add_argument('--endpoint', required=True, help='LLM API端点')
    parser.add_argument('--model', required=True, help='模型名称')
    parser.add_argument('--prompt-type', choices=['scene', 'ocr', 'small-image'],
                        required=True, help='提示类型')
    parser.add_argument('--input', required=True, help='输入文件路径')
    parser.add_argument('--output', required=True, help='输出文件路径')
    parser.add_argument('--timeout', type=float, default=30.0, help='超时时间（秒）')
    parser.add_argument('--api-key', default=None, help='API Key（可选）')
    parser.add_argument('--max-tokens', type=int, default=1024, help='最大token数')
    return parser.parse_args()


def read_input(input_path: str) -> dict:
    """读取输入数据"""
    path = Path(input_path)
    if not path.exists():
        raise FileNotFoundError(f"输入文件不存在: {input_path}")
    
    with open(path, 'r', encoding='utf-8') as f:
        data = json.load(f)
    
    logger.info(f"读取输入文件: {input_path}")
    return data


def call_llm(endpoint: str, model: str, prompt_type: str, input_data: dict,
             timeout: float, api_key: str = None, max_tokens: int = 1024) -> dict:
    """调用LLM API"""
    prompt = PROMPT_TEMPLATES[prompt_type]
    
    # 构建请求体
    # 支持base64图片数据
    content = []
    
    # 添加文本提示
    content.append({"type": "text", "text": prompt})
    
    # 如果有图片数据，添加图片
    if 'base64_data' in input_data:
        content.append({
            "type": "image_url",
            "image_url": {
                "url": f"data:image/jpeg;base64,{input_data['base64_data']}"
            }
        })
    elif 'image_path' in input_data:
        # 读取图片并转base64
        import base64
        with open(input_data['image_path'], 'rb') as f:
            image_data = base64.b64encode(f.read()).decode('utf-8')
        content.append({
            "type": "image_url",
            "image_url": {
                "url": f"data:image/jpeg;base64,{image_data}"
            }
        })
    
    request_body = {
        "model": model,
        "messages": [
            {"role": "user", "content": content}
        ],
        "max_tokens": max_tokens,
        "temperature": 0.1  # 低温度确保稳定输出
    }
    
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    
    logger.info(f"调用LLM: {endpoint}, model={model}")
    
    try:
        with httpx.Client(timeout=timeout) as client:
            response = client.post(endpoint, json=request_body, headers=headers)
            response.raise_for_status()
            result = response.json()
        
        # 解析响应
        message_content = result['choices'][0]['message']['content']
        
        # 尝试解析JSON
        try:
            analysis_result = json.loads(message_content)
        except json.JSONDecodeError:
            # 如果不是纯JSON，尝试提取JSON部分
            import re
            json_match = re.search(r'\{[\s\S]*\}', message_content)
            if json_match:
                analysis_result = json.loads(json_match.group())
            else:
                analysis_result = {"raw_text": message_content}
        
        logger.info(f"LLM分析完成: {prompt_type}")
        return analysis_result
        
    except httpx.HTTPError as e:
        logger.error(f"LLM调用失败: {e}")
        raise


def write_output(output_path: str, result: dict):
    """写入输出数据"""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    
    logger.info(f"写入输出文件: {output_path}")


def main():
    args = parse_args()
    
    try:
        # 读取输入
        input_data = read_input(args.input)
        
        # 获取API Key（从环境变量或参数）
        api_key = args.api_key or os.environ.get('LLM_API_KEY')
        
        # 调用LLM
        result = call_llm(
            endpoint=args.endpoint,
            model=args.model,
            prompt_type=args.prompt_type,
            input_data=input_data,
            timeout=args.timeout,
            api_key=api_key,
            max_tokens=args.max_tokens
        )
        
        # 添加元数据
        result['metadata'] = {
            'model': args.model,
            'prompt_type': args.prompt_type,
            'timestamp': os.environ.get('ARGO_WORKFLOW_NODE_ID', 'local')
        }
        
        # 写入输出
        write_output(args.output, result)
        
        logger.info("处理完成")
        sys.exit(0)
        
    except Exception as e:
        logger.error(f"处理失败: {e}")
        # 写入错误信息
        error_output = {
            'error': str(e),
            'status': 'failed'
        }
        write_output(args.output, error_output)
        sys.exit(1)


if __name__ == '__main__':
    main()