#!/bin/bash
# 预警分析服务镜像构建脚本

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IMAGE_REGISTRY="${IMAGE_REGISTRY:-localhost:5000}"

echo "=== 预警分析服务镜像构建 ==="
echo "镜像仓库: $IMAGE_REGISTRY"
echo ""

# 构建所有镜像
images=(
    "yj-scene-analysis:Dockerfile.scene-analysis"
    "yj-ocr-analysis:Dockerfile.scene-analysis"
    "yj-small-image-analysis:Dockerfile.scene-analysis"
    "yj-feature-builder:Dockerfile.feature-builder"
    "yj-trajectory-analysis:Dockerfile.trajectory"
    "yj-companion-analysis:Dockerfile.companion"
    "yj-warning-assess:Dockerfile.warning-assess"
    "yj-result-persist:Dockerfile.result-persist"
    "yj-alert-output:Dockerfile.alert-output"
)

for image_def in "${images[@]}"; do
    name="${image_def%%:*}"
    dockerfile="${image_def##*:}"
    
    echo "构建 ${name}:v1..."
    docker build -t "${IMAGE_REGISTRY}/${name}:v1" -f "${SCRIPT_DIR}/${dockerfile}" "${SCRIPT_DIR}"
    
    echo "推送 ${name}:v1..."
    docker push "${IMAGE_REGISTRY}/${name}:v1"
    
    echo ""
done

echo "=== 构建完成 ==="
echo ""
echo "镜像列表:"
for image_def in "${images[@]}"; do
    name="${image_def%%:*}"
    echo "  - ${IMAGE_REGISTRY}/${name}:v1"
done