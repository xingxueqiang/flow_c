# 内置通用节点基础镜像
# 包含数据读入、特征提取、模型推理、结果输出四个节点的完整实现
# 使用uv进行Python依赖管理

FROM python:3.10-slim

LABEL maintainer="flow-c"
LABEL description="Built-in nodes: data-fetch, feature-extract, model-inference, data-sink"
LABEL version="1.0.0"

# 设置工作目录
WORKDIR /app

# 安装系统依赖和uv
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && curl -LsSf https://astral.sh/uv/install.sh | sh

# 将uv添加到PATH
ENV PATH="/root/.local/bin:$PATH"

# 配置uv使用国内镜像源
ENV UV_INDEX_URL="https://mirrors.aliyun.com/pypi/simple/"
ENV UV_EXTRA_INDEX_URL="https://pypi.tuna.tsinghua.edu.cn/simple/"

# 复制项目配置
COPY pyproject.toml .

# 使用uv安装依赖（核心依赖）
RUN uv pip install --system --no-cache \
    httpx \
    numpy \
    Pillow \
    pandas \
    pyarrow

# 复制节点脚本
COPY data_fetch.py .
COPY feature_extract.py .
COPY model_inference.py .
COPY data_sink.py .

# 创建输入输出目录
RUN mkdir -p /inputs /outputs /data /models /custom

# 设置环境变量
ENV PYTHONUNBUFFERED=1
ENV NODE_TYPE=builtin

# 默认入口点（可通过参数指定具体节点）
ENTRYPOINT ["python"]
CMD ["data_fetch.py", "--help"]

# 使用说明:
# 数据读入: docker run builtin-node data_fetch.py --source minio --path bucket/data.json
# 特征提取: docker run builtin-node feature_extract.py --type image --input /inputs/data.json
# 模型推理: docker run builtin-node model_inference.py --type sklearn --model knn
# 结果输出: docker run builtin-node data_sink.py --destination kafka --input /inputs/result.json
#
# 安装可选依赖:
#   uv pip install --system minio boto3        # 对象存储
#   uv pip install --system kafka-python       # Kafka
#   uv pip install --system pymysql            # MySQL
#   uv pip install --system onnxruntime        # ONNX推理