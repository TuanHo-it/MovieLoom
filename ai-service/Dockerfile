FROM python:3.11-slim

WORKDIR /app

# Install system dependencies needed for FAISS-CPU and OpenMP runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libgomp1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip \
    python -m pip install --timeout 180 --retries 10 torch --index-url https://download.pytorch.org/whl/cpu \
    && python -m pip install --timeout 180 --retries 10 -r requirements.txt

# Pre-cache HuggingFace multilingual embedding model into image layer for fast, offline-safe Azure startup
ENV HF_HOME=/app/hf_cache
RUN mkdir -p /app/hf_cache && \
    python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')"

# Copy application source code
COPY . .

# Ensure directory for embeddings exists
RUN mkdir -p /app/embeddings

ENV PYTHONUNBUFFERED=1
ENV EMBEDDINGS_DIR=/app/embeddings

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
    CMD curl -f http://localhost:8000/api/v1/health || exit 1

# Default command: chạy AI Core Service trên port 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

