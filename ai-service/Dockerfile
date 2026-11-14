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

# Copy application source code
COPY . .

# Ensure directory for embeddings exists
RUN mkdir -p /app/embeddings

ENV PYTHONUNBUFFERED=1
ENV EMBEDDINGS_DIR=/app/embeddings

EXPOSE 8000

# Default command: chạy AI Core Service trên port 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]

