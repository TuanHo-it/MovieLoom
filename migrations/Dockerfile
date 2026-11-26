FROM python:3.11-slim

WORKDIR /app/migrations

RUN pip install --no-cache-dir pymysql cryptography

COPY . /app/migrations/

ENV PYTHONUNBUFFERED=1

CMD ["python", "scripts/docker_bootstrap_db.py"]
