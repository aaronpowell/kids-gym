#!/usr/bin/env sh
# Smoke test: start the container image and check it serves the UI and API.
# Usage: scripts/smoke-test.sh [image]   (default: kids-gym:test)
set -eu

IMAGE="${1:-kids-gym:test}"
NAME="kids-gym-smoke-$$"
PORT="${SMOKE_PORT:-18089}"

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker run -d --name "$NAME" -p "$PORT:8080" -e KIDS="Kid A:11,Kid B:8" -e PARENT_PIN=4321 "$IMAGE" >/dev/null

i=0
until curl -fsS "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -ge 30 ]; then echo "container did not become healthy"; docker logs "$NAME"; exit 1; fi
  sleep 1
done

curl -fsS "http://127.0.0.1:$PORT/" | grep -q '<main id="app"' || { echo "UI not served"; exit 1; }
curl -fsS "http://127.0.0.1:$PORT/js/app.js" >/dev/null || { echo "JS not served"; exit 1; }
curl -fsS "http://127.0.0.1:$PORT/api/kids" | grep -q 'Kid A' || { echo "kids not seeded"; exit 1; }
curl -fsS "http://127.0.0.1:$PORT/api/plans" | grep -q 'kettlebell-skills' || { echo "plans not seeded"; exit 1; }
status=$(curl -s -X POST -w '\n%{http_code}' "http://127.0.0.1:$PORT/api/parent/login" | tail -n 1)
[ "$status" = 401 ] || { echo "parent routes not protected ($status)"; exit 1; }
docker exec "$NAME" sh -c 'test -f "$DATA_DIR/kids-gym.sqlite"' || { echo "database not written to the data volume"; exit 1; }

echo "smoke test passed"
