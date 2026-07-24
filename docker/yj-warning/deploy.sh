#!/bin/bash
# 预警分析服务部署脚本

set -e

NAMESPACE="${NAMESPACE:-argo}"
IMAGE_REGISTRY="${IMAGE_REGISTRY:-localhost:5000}"

echo "=== 预警分析服务部署 ==="
echo "命名空间: $NAMESPACE"
echo "镜像仓库: $IMAGE_REGISTRY"
echo ""

# 创建命名空间（如果不存在）
kubectl create namespace "$NAMESPACE" --dry-run=client -o yaml | kubectl apply -f -

# 创建Secret
echo "创建 Secrets..."
kubectl create secret generic yj-llm-secret \
    --from-literal=api-key="${LLM_API_KEY:-your-api-key}" \
    -n "$NAMESPACE" --dry-run=client -o yaml | kubectl apply -f -

kubectl create secret generic yj-minio-secret \
    --from-literal=accesskey="${MINIO_ACCESS_KEY:-minioadmin}" \
    --from-literal=secretkey="${MINIO_SECRET_KEY:-minioadmin123}" \
    -n "$NAMESPACE" --dry-run=client -o yaml | kubectl apply -f -

# 部署WorkflowTemplate
echo "部署 WorkflowTemplate..."
kubectl apply -f k8s/yj-warning/workflow-template.yaml -n "$NAMESPACE"

# 部署Argo Events配置
echo "部署 Argo Events 配置..."
kubectl apply -f k8s/yj-warning/argo-events-config.yaml -n argo-events

# 创建Artifact Repository ConfigMap
echo "创建 Artifact Repository ConfigMap..."
kubectl apply -f - <<EOF
apiVersion: v1
kind: ConfigMap
metadata:
  name: yj-artifact-repositories
  namespace: $NAMESPACE
data:
  minio: |
    type: s3
    bucket: yj-warning-artifacts
    endpoint: minio:9000
    insecure: true
    accessKeySecret:
      name: yj-minio-secret
      key: accesskey
    secretKeySecret:
      name: yj-minio-secret
      key: secretkey
EOF

echo ""
echo "=== 部署完成 ==="
echo ""
echo "测试命令:"
echo "  kubectl create -n $NAMESPACE -f k8s/yj-warning/test-workflow.yaml"
echo ""
echo "查看状态:"
echo "  kubectl get workflows -n $NAMESPACE"
echo "  kubectl get workflows -n argo-events"