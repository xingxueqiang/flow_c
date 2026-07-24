#!/usr/bin/env python3
"""
预警分析服务 - 预警评估入口脚本
基于特征文档、轨迹上下文、同行人分析进行综合预警评估

用法:
    python yj_warning_assess.py \
        --feature-doc /inputs/feature-doc.json \
        --trajectory-context /inputs/trajectory.json \
        --companion-analysis /inputs/companion.json \
        --endpoint http://llm-service:8000/v1/chat/completions \
        --model Qwen/Qwen3-VL-30B-A3B-Instruct \
        --output /outputs/warning-result.json
"""

import argparse
import json
import logging
import os
import sys
from pathlib import Path
from datetime import datetime

import httpx

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger('yj_warning_assess')

# 预警评估提示模板
WARNING_PROMPT_TEMPLATE = """
你是一个专业的安全监控分析助手。请分析监控人员的轨迹信息和现场数据，判断是否存在潜在异常行为。

输入数据：
1. 场景分析结果：{scene_analysis}
2. OCR分析结果：{ocr_analysis}
3. 人物分析结果：{person_analysis}
4. 轨迹历史：{trajectory_summary}
5. 同行人信息：{companion_summary}

请根据以上信息，判断风险等级并给出分析报告。

输出格式（JSON格式）：
{
    "risk_level": "low"或"medium"或"high",
    "summary": "综合分析结果描述",
    "evidence": ["证据1", "证据2", "..."],
    "recommendations": ["建议1", "建议2", "..."],
    "confidence": 0.0到1.0之间的数值
}

风险等级定义：
- low: 正常行为，无异常迹象
- medium: 存在轻微异常，需要关注
- high: 存在明显异常，需要立即处理
"""


def parse_args():
    parser = argparse.ArgumentParser(description='预警评估')
    parser.add_argument('--feature-doc', required=True, help='特征文档')
    parser.add_argument('--trajectory-context', required=True, help='轨迹上下文')
    parser.add_argument('--companion-analysis', required=True, help='同行人分析')
    parser.add_argument('--endpoint', required=True, help='LLM API端点')
    parser.add_argument('--model', required=True, help='模型名称')
    parser.add_argument('--output', required=True, help='输出文件路径')
    parser.add_argument('--threshold', choices=['low', 'medium', 'high'],
                        default='medium', help='预警触发阈值')
    parser.add_argument('--timeout', type=float, default=60.0, help='超时时间（秒）')
    parser.add_argument('--api-key', default=None, help='API Key')
    return parser.parse_args()


def read_json(path: str) -> dict:
    """读取JSON文件"""
    p = Path(path)
    if not p.exists():
        logger.warning(f"文件不存在: {path}, 使用默认值")
        return {}
    
    with open(p, 'r', encoding='utf-8') as f:
        return json.load(f)


def format_for_prompt(data: dict, max_length: int = 200) -> str:
    """格式化数据用于提示"""
    text = json.dumps(data, ensure_ascii=False)
    if len(text) > max_length:
        return text[:max_length] + "..."
    return text


def call_llm_for_assessment(endpoint: str, model: str, feature_doc: dict,
                             trajectory: dict, companion: dict,
                             timeout: float, api_key: str = None) -> dict:
    """调用LLM进行预警评估"""
    
    # 构建提示
    prompt = WARNING_PROMPT_TEMPLATE.format(
        scene_analysis=format_for_prompt(feature_doc.get('scene_analysis', {})),
        ocr_analysis=format_for_prompt(feature_doc.get('ocr_analysis', {})),
        person_analysis=format_for_prompt(feature_doc.get('person_analysis', {})),
        trajectory_summary=format_for_prompt(trajectory),
        companion_summary=format_for_prompt(companion)
    )
    
    request_body = {
        "model": model,
        "messages": [
            {"role": "system", "content": "你是一个专业的安全监控分析助手。"},
            {"role": "user", "content": prompt}
        ],
        "max_tokens": 2048,
        "temperature": 0.1
    }
    
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    
    logger.info(f"调用LLM进行预警评估: {endpoint}")
    
    try:
        with httpx.Client(timeout=timeout) as client:
            response = client.post(endpoint, json=request_body, headers=headers)
            response.raise_for_status()
            result = response.json()
        
        # 解析响应
        message_content = result['choices'][0]['message']['content']
        
        # 解析JSON
        try:
            import re
            json_match = re.search(r'\{[\s\S]*\}', message_content)
            if json_match:
                assessment = json.loads(json_match.group())
            else:
                assessment = {"risk_level": "unknown", "raw_text": message_content}
        except json.JSONDecodeError:
            assessment = {"risk_level": "unknown", "raw_text": message_content}
        
        logger.info(f"预警评估完成: risk_level={assessment.get('risk_level')}")
        return assessment
        
    except Exception as e:
        logger.error(f"LLM调用失败: {e}")
        return {
            "risk_level": "unknown",
            "error": str(e)
        }


def build_analysis_record(feature_doc: dict, trajectory: dict,
                           companion: dict, assessment: dict,
                           threshold: str) -> dict:
    """构建完整分析记录"""
    
    # 判断是否应该触发预警
    risk_level = assessment.get('risk_level', 'unknown')
    should_alert = False
    
    if risk_level == 'high':
        should_alert = True
    elif risk_level == 'medium' and threshold in ['medium', 'low']:
        should_alert = True
    elif risk_level == 'low' and threshold == 'low':
        should_alert = True
    
    record = {
        "request_id": os.environ.get('REQUEST_ID', 'unknown'),
        "person_id": os.environ.get('PERSON_ID', 'unknown'),
        "timestamp": datetime.utcnow().isoformat() + 'Z',
        
        # 分析结果
        "assessment": assessment,
        "feature_document": feature_doc,
        "trajectory_context": trajectory,
        "companion_analysis": companion,
        
        # 预警决策
        "alert_decision": {
            "should_alert": should_alert,
            "threshold": threshold,
            "risk_level": risk_level,
            "confidence": assessment.get('confidence', 0.0)
        },
        
        # 元数据
        "metadata": {
            "workflow_id": os.environ.get('ARGO_WORKFLOW_ID'),
            "node_id": os.environ.get('ARGO_NODE_ID')
        }
    }
    
    return record


def write_output(output_path: str, result: dict, risk_level_path: str = None):
    """写入输出"""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    
    # 写入风险等级（用于条件判断）
    if risk_level_path:
        rp = Path(risk_level_path)
        rp.parent.mkdir(parents=True, exist_ok=True)
        with open(rp, 'w') as f:
            f.write(result.get('assessment', {}).get('risk_level', 'unknown'))
    
    logger.info(f"写入输出文件: {output_path}")


def main():
    args = parse_args()
    
    try:
        # 读取输入
        feature_doc = read_json(args.feature_doc)
        trajectory = read_json(args.trajectory_context)
        companion = read_json(args.companion_analysis)
        
        # 获取API Key
        api_key = args.api_key or os.environ.get('LLM_API_KEY')
        
        # 调用LLM评估
        assessment = call_llm_for_assessment(
            endpoint=args.endpoint,
            model=args.model,
            feature_doc=feature_doc,
            trajectory=trajectory,
            companion=companion,
            timeout=args.timeout,
            api_key=api_key
        )
        
        # 构建分析记录
        record = build_analysis_record(
            feature_doc=feature_doc,
            trajectory=trajectory,
            companion=companion,
            assessment=assessment,
            threshold=args.threshold
        )
        
        # 写入输出
        write_output(
            output_path=args.output,
            result=record,
            risk_level_path='/outputs/risk-level.txt'
        )
        
        logger.info(f"预警评估完成: risk_level={assessment.get('risk_level')}")
        sys.exit(0)
        
    except Exception as e:
        logger.error(f"预警评估失败: {e}")
        error_record = {
            "error": str(e),
            "status": "failed",
            "assessment": {"risk_level": "unknown"}
        }
        write_output(args.output, error_record, '/outputs/risk-level.txt')
        sys.exit(1)


if __name__ == '__main__':
    main()