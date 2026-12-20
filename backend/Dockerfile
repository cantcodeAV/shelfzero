FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    SHELFZERO_DB_PATH=/data/shelfzero.db \
    SHELFZERO_ML_ROOT=/app/ml_research

RUN apt-get update \
    && apt-get install -y --no-install-recommends git ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install CPU-only PyTorch first to avoid downloading multi-GB CUDA wheels
RUN pip install --upgrade pip \
    && pip install torch --index-url https://download.pytorch.org/whl/cpu

# Install backend dependencies (without re-pulling CUDA torch)
COPY backend/requirements.txt /app/backend/requirements.txt
RUN grep -viE '^torch([<>=!~ ]|$)' /app/backend/requirements.txt > /tmp/requirements-nocuda.txt \
    && pip install -r /tmp/requirements-nocuda.txt \
    && rm /tmp/requirements-nocuda.txt

# Copy backend source, real data pack, and tracked ML artifacts / parser
COPY backend/ /app/backend/
COPY ShelfZero_Real_Data_Pack/ /app/ShelfZero_Real_Data_Pack/
COPY ml_research/artifacts/ /app/ml_research/artifacts/
COPY ml_research/speech/voice_parser.py /app/ml_research/speech/voice_parser.py

RUN mkdir -p /data

WORKDIR /app/backend

EXPOSE 8000

# Single worker is required while SQLite is used for operational workflow state.
CMD ["sh", "-c", "python scripts/fetch_models.py && exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
