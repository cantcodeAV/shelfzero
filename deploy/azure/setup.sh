#!/usr/bin/env bash
# Sets up or updates the ShelfZero server. Safe to run again.
#   bash deploy/azure/setup.sh shelfzero-pict.centralindia.cloudapp.azure.com
set -euo pipefail
cd "$(dirname "$0")"
repo=$(cd ../.. && pwd)

if [ -n "${1:-}" ]; then echo "SITE_ADDRESS=$1" > .env; fi
[ -f .env ] || { echo "Give the server's address: bash deploy/azure/setup.sh <name>.centralindia.cloudapp.azure.com"; exit 1; }
[ -f "$repo/backend/.env" ] || { echo "backend/.env is missing. Copy it first (STEPS.md, step 3)."; exit 1; }
sed -i 's/\r$//' "$repo/backend/.env"   # Windows line endings would become part of the keys
chmod 600 "$repo/backend/.env"

model="$repo/ml_research/artifacts/speech/asr-r7-v2"
if [ -f "$model/model.safetensors" ]; then
  want=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['model_safetensors_sha256'])" "$model/metadata.json")
  echo "$want  $model/model.safetensors" | sha256sum -c --quiet || { echo "The voice model is damaged. Copy it again."; exit 1; }
  echo "Voice model: OK"
else
  echo "Voice model not found: Marathi and Hindi speakers will be asked to type."
fi

if ! command -v docker >/dev/null; then
  sudo apt-get update -q
  sudo apt-get install -y -q docker.io docker-compose-v2 docker-buildx
fi
if [ ! -f /swapfile ]; then   # spare room on disk, so a busy moment does not stop the app
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile >/dev/null
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  sudo swapon /swapfile
fi
sudo install -d -m 700 /var/lib/shelfzero

echo "30 20 * * * root bash $repo/deploy/azure/backup.sh" | sudo tee /etc/cron.d/shelfzero-backup >/dev/null   # 2 am in India

sudo docker compose up -d --build
sudo docker image prune -f >/dev/null

echo "Waiting for the backend..."
for _ in $(seq 60); do
  if sudo docker compose exec -T api python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/api/health')" 2>/dev/null; then
    . ./.env; echo "Ready: https://$SITE_ADDRESS/api/health"; exit 0
  fi
  sleep 3
done
echo "It did not start. Last messages:"; sudo docker compose logs --tail 40 api; exit 1
