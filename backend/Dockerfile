FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    SHELFZERO_DB_PATH=/data/shelfzero.db \
    SHELFZERO_AUTH_SECRET_PATH=/data/auth_secret.json \
    SHELFZERO_ML_ROOT=/app/ml_research \
    SHELFZERO_WHISPER_MODEL=base

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# CPU-only PyTorch first: the default build adds several GB of graphics-card files.
RUN pip install torch==2.16.0 --index-url https://download.pytorch.org/whl/cpu

# Fixed versions, so a rebuild months from now gives the same app.
COPY backend/requirements.lock.txt /app/backend/requirements.lock.txt
RUN pip install -r /app/backend/requirements.lock.txt

# Fetch the English speech model now, so the first person to speak does not wait for it.
RUN python -c "import whisper; whisper.load_model('base')"

# Backend source, real data pack, and the ML files that are in Git.
# asr-r7-v2/model.safetensors is not in Git: mount it, or set SHELFZERO_ASR_URL.
COPY backend/ /app/backend/
COPY ShelfZero_Real_Data_Pack/ /app/ShelfZero_Real_Data_Pack/
COPY ml_research/artifacts/ /app/ml_research/artifacts/
COPY ml_research/speech/voice_parser.py /app/ml_research/speech/voice_parser.py

RUN mkdir -p /data

WORKDIR /app/backend

EXPOSE 8000

# ";" on purpose: if the Marathi/Hindi model cannot be fetched, the rest of the app still starts.
# One worker only: the app keeps live state in memory and in SQLite.
CMD ["sh", "-c", "python scripts/fetch_models.py; exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
