#!/bin/bash

set -e

# ─────────────────────────────────────────
# Alpha System Backend Deploy Script
# ─────────────────────────────────────────

PROJECT_NAME="alpha-backend"
HEALTH_URL="http://localhost:8000/health"
MAX_RETRIES=10
RETRY_INTERVAL=3

echo "🚀 [$PROJECT_NAME] 배포 시작..."

# .env 파일 확인
if [ ! -f ".env" ]; then
    echo "⚠️  .env 파일이 없습니다. .env.example을 복사합니다."
    cp .env.example .env
    echo "✅ .env 생성 완료 — 실제 값으로 수정하세요!"
fi

# 기존 컨테이너 중지
echo "🛑 기존 컨테이너 중지 중..."
docker-compose down --remove-orphans 2>/dev/null || true

# 이미지 빌드
echo "🔨 Docker 이미지 빌드 중..."
docker-compose build --no-cache

# 컨테이너 실행
echo "▶️  컨테이너 실행 중..."
docker-compose up -d

# 헬스체크
echo "🏥 헬스체크 대기 중..."
for i in $(seq 1 $MAX_RETRIES); do
    if curl -sf "$HEALTH_URL" > /dev/null 2>&1; then
        echo "✅ 서버 정상 작동 확인! ($HEALTH_URL)"
        break
    fi

    if [ "$i" -eq "$MAX_RETRIES" ]; then
        echo "❌ 헬스체크 실패 — 로그 확인:"
        docker-compose logs --tail=50
        exit 1
    fi

    echo "⏳ 시도 $i/$MAX_RETRIES — ${RETRY_INTERVAL}초 후 재시도..."
    sleep $RETRY_INTERVAL
done

echo ""
echo "─────────────────────────────────────────"
echo "🎉 [$PROJECT_NAME] 배포 완료!"
echo "   API: http://localhost:8000"
echo "   Docs: http://localhost:8000/docs"
echo "─────────────────────────────────────────"
