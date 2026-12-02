#!/bin/bash
# 가계부 봇 24/7 가동 launcher
# 사용:
#   ./start_24x7.sh
#
# WSL 부팅 시 자동 실행하려면 ~/.bashrc 에 다음 추가:
#   bash ~/.openclaw/workspace/alpha_system/payment-bot/start_24x7.sh > /dev/null 2>&1

set -e
cd "$(dirname "$0")"

# 이미 가동 중이면 종료
if pgrep -f "watchdog.py" > /dev/null; then
    echo "[start] watchdog 이미 가동 중 (PID: $(pgrep -f watchdog.py))"
    exit 0
fi

# 환경변수 로드 (.env)
if [ -f .env ]; then
    set -a
    source .env
    set +a
fi

# Claude 봇 토큰 (alpha-backend .env 에서 가져오기)
ALPHA_ENV="$HOME/.openclaw/workspace/alpha_system/alpha-backend/.env"
if [ -f "$ALPHA_ENV" ]; then
    export TELEGRAM_BOT_TOKEN_CLAUDE=$(grep "^TELEGRAM_BOT_TOKEN_CLAUDE=" "$ALPHA_ENV" | cut -d= -f2-)
    export TELEGRAM_CLAUDE_CHAT_ID=$(grep "^TELEGRAM_CLAUDE_CHAT_ID=" "$ALPHA_ENV" | cut -d= -f2-)
fi

# watchdog 백그라운드 실행
nohup python3 watchdog.py > /dev/null 2>&1 &
echo "[start] watchdog 가동 PID=$!"
