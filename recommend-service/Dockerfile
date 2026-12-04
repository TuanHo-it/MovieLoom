FROM python:3.11-slim

WORKDIR /app

# Cai dat system dependencies cho FAISS-CPU, OpenMP va curl (health check)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libgomp1 \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Cai dat Python dependencies (nhe, khong PyTorch, khong SentenceTransformer, khong Gemini)
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Sao chep ma nguon Recommendation Service
COPY . .

# Thu muc chua embeddings (mount read-only tu host)
RUN mkdir -p /app/embeddings

ENV PYTHONUNBUFFERED=1
ENV EMBEDDINGS_DIR=/app/embeddings

EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -f http://localhost:8001/api/v1/recommend/health || exit 1

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8001"]
