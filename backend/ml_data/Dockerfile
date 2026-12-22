# Standalone synthetic-only development preview; not an authenticated production service.
# Build from repository root: docker build -f backend/ml_data/Dockerfile -t gridsense-ml:demo .
FROM python:3.12-slim
WORKDIR /app
COPY backend/ml_data/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt && useradd --create-home --uid 10001 grid
COPY backend/ml_data /app/backend/ml_data
USER grid
ENV OPENBLAS_NUM_THREADS=1 PYTHONUNBUFFERED=1
EXPOSE 8001
CMD ["uvicorn","backend.ml_data.api:app","--host","0.0.0.0","--port","8001"]
