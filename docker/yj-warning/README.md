# 预警分析服务 - 完整迁移指南

## 概述

本目录包含完整的预警分析服务迁移实现，**完全独立于原项目（yjpt）**，可直接构建部署。

---

## 目录结构

```
docker/yj-warning/
├── scripts/                      # Python入口脚本
│   ├── yj_llm_analysis.py        # LLM分析（场景/OCR/小图）
│   ├── yj_feature_builder.py     # 特征文档构建
│   ├── yj_trajectory_analysis.py # 轨迹分析
│   ├── yj_companion_analysis.py  # 同行人分析
│   ├── yj_warning_assess.py      # 预警评估
│   ├── yj_result_persist.py      # 结果存储
│   └── yj_alert_output.py        # 预警输出
│
├── Dockerfile.*                  # 容器镜像构建文件
│   ├── Dockerfile.scene-analysis # 场景分析镜像
│   ├── Dockerfile.feature-builder# 特征构建镜像
│   ├── Dockerfile.trajectory     # 轨迹分析镜像
│   ├── Dockerfile.companion      # 同行人分析镜像
│   ├── Dockerfile.warning-assess # 预警评估镜像
│   ├── Dockerfile.result-persist # 结果存储镜像
│   ├── Dockerfile.alert-output   # 预警输出镜像
│
├── requirements.txt              # Python依赖
├── build-images.sh               # 镜像构建脚本
├── deploy.sh                     # 部署脚本
└── README.md                     # 本文件
```

---

## 快速开始

### 1. 构建镜像

```bash
cd docker/yj-warning

# 设置镜像仓库（可选）
export IMAGE_REGISTRY=your-registry.com

# 构建所有镜像
bash build-images.sh
```

### 2. 部署到Kubernetes

```bash
# 设置环境变量
export LLM_API_KEY=your-llm-api-key
export MINIO_ACCESS_KEY=minioadmin
export MINIO_SECRET_KEY=minioadmin123

# 执行部署
bash deploy.sh
```

### 3. 测试工作流

```bash
kubectl create -n argo -f - <<EOF
apiVersion: argoproj.io/v1alpha1
kind: Workflow
metadata:
  generateName: yj-warning-test-
spec:
  workflowTemplateRef:
    name: yj-warning-analysis-template
  arguments:
    parameters:
    - name: request-data
      value: '{"person_id":"test001","request_id":"req-001"}'
EOF
```

---

## 镜像列表

| 镜像名称 | 用途 | 大小 |
|---------|------|------|
| yj-scene-analysis:v1 | 场景分析（LLM调用） | ~150MB |
| yj-ocr-analysis:v1 | OCR分析（LLM调用） | ~150MB |
| yj-small-image-analysis:v1 | 小图分析（LLM调用） | ~150MB |
| yj-feature-builder:v1 | 特征文档合并 | ~100MB |
| yj-trajectory-analysis:v1 | MySQL轨迹查询 | ~100MB |
| yj-companion-analysis:v1 | 人脸聚类分析 | ~150MB |
| yj-warning-assess:v1 | 预警综合评估（LLM） | ~150MB |
| yj-result-persist:v1 | 结果持久化 | ~100MB |
| yj-alert-output:v1 | 预警消息输出 | ~100MB |

---

## 工作流架构

```
┌─────────────────────────────────────────────────────────────────────┐
│                    预警分析 Workflow DAG                              │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  [Kafka触发] ──► [人脸提取]                                          │
│                        │                                             │
│                        ▼                                             │
│              [同行人人脸提取]                                        │
│                        │                                             │
│                        ├────► [场景分析] (并行)                      │
│                        ├────► [OCR分析]  (并行)                      │
│                        ├────► [小图分析] (并行)                      │
│                        │                                             │
│                        ▼                                             │
│              [特征文档构建]                                          │
│                        │                                             │
│                        ▼                                             │
│              [轨迹分析] ──► [MySQL查询]                              │
│                        │                                             │
│                        ▼                                             │
│              [同行人分析] ──► [人脸聚类]                             │
│                        │                                             │
│                        ▼                                             │
│              [预警评估] ──► [LLM综合判断]                            │
│                        │                                             │
│                        ▼                                             │
│              [条件判断] ──► risk_level >= threshold                  │
│                        ├──► [预警输出] (Kafka)                       │
│                        └──► [正常结束]                                │
│                        │                                             │
│                        ▼                                             │
│              [结果持久化] ──► [MinIO + 本地]                         │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 脚本使用说明

### yj_llm_analysis.py

用于场景分析、OCR分析、小图分析：

```bash
python yj_llm_analysis.py \
    --endpoint http://llm-service:8000/v1/chat/completions \
    --model Qwen/Qwen3-VL-30B-A3B-Instruct \
    --prompt-type scene \
    --input /inputs/image.json \
    --output /outputs/result.json \
    --timeout 30.0
```

### yj_feature_builder.py

合并并行分析结果：

```bash
python yj_feature_builder.py \
    --scene-input /inputs/scene.json \
    --ocr-input /inputs/ocr.json \
    --small-image-input /inputs/small-image.json \
    --output /outputs/feature-document.json
```

### yj_warning_assess.py

综合预警评估：

```bash
python yj_warning_assess.py \
    --feature-doc /inputs/feature-doc.json \
    --trajectory-context /inputs/trajectory.json \
    --companion-analysis /inputs/companion.json \
    --endpoint http://llm-service:8000/v1/chat/completions \
    --model Qwen/Qwen3-VL-30B-A3B-Instruct \
    --threshold medium \
    --output /outputs/warning-result.json
```

---

## 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| LLM_API_KEY | LLM API密钥 | 无 |
| LLM_TIMEOUT | LLM超时时间 | 30.0 |
| MINIO_ACCESS_KEY | MinIO访问密钥 | minioadmin |
| MINIO_SECRET_KEY | MinIO秘钥 | minioadmin123 |
| REQUEST_ID | 请求ID | 从Workflow参数 |
| PERSON_ID | 人员ID | 从Workflow参数 |
| ARGO_WORKFLOW_ID | Workflow ID | 自动填充 |

---

## 关联文件

| 文件 | 位置 | 说明 |
|------|------|------|
| WorkflowTemplate | `k8s/yj-warning/workflow-template.yaml` | Argo工作流模板 |
| Argo Events配置 | `k8s/yj-warning/argo-events-config.yaml` | Kafka触发配置 |
| 节点注册 | `src/utils/serviceHub.js` | Designer节点定义 |
| IR Schema | `backend/services/irSchema.js` | IR类型定义 |
| 编译器 | `backend/services/yjWarningCompiler.js` | IR→Argo编译 |

---

## 原项目说明

**本迁移实现完全独立**，不依赖原项目（yjpt）代码：

- ✅ 所有入口脚本已完整实现业务逻辑
- ✅ 所有Dockerfile已完整
- ✅ 所有配置文件已完整
- ✅ 可直接构建部署

原项目（yjpt）保持不变，仍可独立运行：
- FastAPI HTTP服务
- Docker Compose本地开发

---

## 测试验证

### 本地测试脚本

```bash
# 测试LLM分析
python scripts/yj_llm_analysis.py \
    --endpoint http://localhost:8000/v1/chat/completions \
    --model gpt-3.5-turbo \
    --prompt-type scene \
    --input test/image.json \
    --output test/result.json

# 测试特征构建
python scripts/yj_feature_builder.py \
    --scene-input test/scene.json \
    --ocr-input test/ocr.json \
    --small-image-input test/small.json \
    --output test/feature.json
```

### K8s测试

```bash
# 查看Workflow状态
kubectl get workflows -n argo -w

# 查看Pod日志
kubectl logs -n argo pod-name

# Argo UI
kubectl -n argo port-forward svc/argo-server 2746:2746
# 访问 http://localhost:2746
```

---

## 故障排查

| 问题 | 解决方案 |
|------|----------|
| 镜像拉取失败 | 检查IMAGE_REGISTRY是否正确 |
| LLM调用超时 | 增加timeout参数或检查LLM服务 |
| MinIO上传失败 | 检查Secret和MinIO权限 |
| Kafka发送失败 | 检查Kafka-rest-proxy服务 |

---

## 版本历史

- v1.0 - 初始迁移版本，完整独立实现