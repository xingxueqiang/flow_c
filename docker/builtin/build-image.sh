#!/bin/bash
# 构建内置通用节点镜像

IMAGE_NAME="flow-c/builtin-node"
IMAGE_TAG="v1.0.0"

echo "构建内置节点镜像: ${IMAGE_NAME}:${IMAGE_TAG}"

docker build \
    -t ${IMAGE_NAME}:${IMAGE_TAG} \
    -t ${IMAGE_NAME}:latest \
    -f Dockerfile \
    .

echo "镜像构建完成"
echo ""
echo "镜像标签:"
echo "  - ${IMAGE_NAME}:${IMAGE_TAG}"
echo "  - ${IMAGE_NAME}:latest"
echo ""
echo "使用示例:"
echo "  数据读入:"
echo "    docker run ${IMAGE_NAME} data_fetch.py --source minio --path bucket/data.json --config '{...}'"
echo ""
echo "  特征提取:"
echo "    docker run ${IMAGE_NAME} feature_extract.py --type image --method cnn --input /inputs/data.json"
echo ""
echo "  模型推理:"
echo "    docker run ${IMAGE_NAME} model_inference.py --type triton --model my-model --input /inputs/features.json"
echo ""
echo "  结果输出:"
echo "    docker run ${IMAGE_NAME} data_sink.py --destination http --input /inputs/result.json --config '{\"url\": \"http://api/result\"}'"