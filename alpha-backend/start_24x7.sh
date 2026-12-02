#!/bin/bash
# alpha-backend 24/7 watchdog launcher
set -e
cd "$(dirname "$0")"

# 이미 가동 중이면 종료
if pgrep -f "alpha-backend/watchdog.py" > /dev/null; then
    echo "[backend-start] watchdog 이미 가동 중 (PID: $(pgrep -f 'alpha-backend/watchdog.py'))"
    exit 0
fi

# .env 환경변수 로드
if [ -f .env ]; then
    set -a
    source .env
    set +a
fi

nohup python3 watchdog.py > /dev/null 2>&1 &
echo "[backend-start] watchdog 가동 PID=$!"
