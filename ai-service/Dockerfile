FROM python:3.11-slim

WORKDIR /app

# Install system dependencies needed for FAISS-CPU and OpenMP runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libgomp1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies: cài PyTorch CPU-only trước để tránh kéo 5.5GB CUDA packages từ PyPI
COPY requirements.txt .
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r requirements.txt

# Copy application source code
COPY . .

# Ensure directory for embeddings exists
RUN mkdir -p /app/embeddings

ENV PYTHONUNBUFFERED=1
ENV EMBEDDINGS_DIR=/app/embeddings

EXPOSE 8000 8001

# Default command: chạy AI Core RecSys engine trên port 8000
# Đối với Collaborative Filtering service, override CMD:
# uvicorn collaborative_service:app --host 0.0.0.0 --port 8001
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

