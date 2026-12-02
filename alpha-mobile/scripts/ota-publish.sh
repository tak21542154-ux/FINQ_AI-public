#!/usr/bin/env bash
# EAS Update (OTA) 발행 — APK 재빌드 없이 즉시 패치 배포
#
# 사용법:
#   cd alpha-mobile
#   ./scripts/ota-publish.sh preview "Build 20 신규 화면 추가"
#   ./scripts/ota-publish.sh production "긴급 버그 수정"
#
# 작동 원리:
#   - app.config.ts 의 updates.url = https://u.expo.dev/{projectId}
#   - eas.json 각 빌드 프로파일에 channel 설정 → APK 가 해당 채널 구독
#   - eas update --channel <name> 호출 시 JS 번들만 새로 업로드 → 모든 설치된 APK 가 다음 실행 시 자동 다운로드
#   - 단, RN 네이티브 코드 변경 시에는 OTA 불가 (그땐 새 APK 재빌드)

set -euo pipefail

CHANNEL="${1:-preview}"
MESSAGE="${2:-OTA update $(date +%Y-%m-%d_%H-%M)}"

if [[ "$CHANNEL" != "development" && "$CHANNEL" != "preview" && "$CHANNEL" != "production" ]]; then
  echo "❌ 잘못된 채널: $CHANNEL (development | preview | production 중 택1)"
  exit 1
fi

if ! command -v eas &> /dev/null; then
  echo "ℹ  eas-cli 미설치. 설치 명령:"
  echo "   npm install -g eas-cli"
  exit 1
fi

echo "🚀 OTA 발행 시작 — 채널: $CHANNEL"
echo "   메시지: $MESSAGE"
echo ""

cd "$(dirname "$0")/.."   # mobile root
eas update --channel "$CHANNEL" --message "$MESSAGE" --non-interactive

echo ""
echo "✅ 발행 완료. 채널 '$CHANNEL' 구독 중인 APK 들이 다음 실행 시 자동 다운로드합니다."
echo "   확인: https://expo.dev/accounts/tonystak/projects/alpha-system/updates"
