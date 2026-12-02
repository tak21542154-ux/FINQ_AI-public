#!/usr/bin/env bash
# v9.2 AI 통합 브랜치를 GitHub 으로 푸시 (현재 PAT 만료 → 사용자 신규 PAT 필요)
#
# 사용법:
#   1. https://github.com/settings/tokens 에서 새 fine-grained PAT 발급
#      (repo:contents read/write 권한 필수)
#   2. 다음 명령 실행:
#      GITHUB_PAT=ghp_xxxx ./scripts/push-v92.sh
#
# 또는 SSH 사용:
#   git remote set-url origin git@github.com:tak21542154-ux/openclaw-workspace.git
#   git push -u origin feat/v9.2-ai-integration

set -euo pipefail

cd "$(dirname "$0")/.."   # repo root

BRANCH="feat/v9.2-ai-integration"
COMMIT="4e126bdc"

# 브랜치 존재 확인
if ! git show-ref --verify --quiet "refs/heads/$BRANCH"; then
  echo "❌ 브랜치 '$BRANCH' 가 없습니다."
  echo "   다음으로 생성: git checkout -b $BRANCH $COMMIT"
  exit 1
fi

if [ -z "${GITHUB_PAT:-}" ]; then
  echo "ℹ  GITHUB_PAT 환경변수가 없어 현재 remote 설정으로 시도합니다."
  git push -u origin "$BRANCH"
  exit 0
fi

USER_NAME=$(git remote get-url origin | sed -E 's|https://([^:]+):.*@.*|\1|')
NEW_URL="https://${USER_NAME}:${GITHUB_PAT}@github.com/tak21542154-ux/openclaw-workspace.git"
git remote set-url origin "$NEW_URL"
git push -u origin "$BRANCH"
echo "✅ 푸시 완료: $BRANCH (커밋 $COMMIT)"
