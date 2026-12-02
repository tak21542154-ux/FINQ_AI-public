#!/usr/bin/env bash
# OpenAPI 자동 TypeScript SDK 생성 — FastAPI /openapi.json 으로부터 타입 + client 함수 생성.
#
# 사용법:
#   1. 백엔드 가동 (또는 환경변수 BACKEND_URL 로 원격 가리키기)
#   2. ./scripts/gen-sdk.sh
#   3. 모바일/어드민이 alpha-sdk/ 에서 동일 타입 import
#
# 의존성:
#   - npx (Node 18+)
#   - 백엔드 가동 중 (기본 http://localhost:8000)
#
# 생성 결과:
#   alpha-sdk/types.ts        — Pydantic schema → TS interface
#   alpha-sdk/client.ts       — 자동 client (옵션)
#   alpha-sdk/openapi.json    — 원본 스펙 스냅샷

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BACKEND_URL="${BACKEND_URL:-http://localhost:8000}"
OUT_DIR="$ROOT/alpha-sdk"
mkdir -p "$OUT_DIR"

echo "🔍 백엔드 확인: $BACKEND_URL"
if ! curl -s -f "$BACKEND_URL/openapi.json" -o "$OUT_DIR/openapi.json"; then
  echo "❌ $BACKEND_URL/openapi.json 호출 실패"
  echo "   → 백엔드 가동 중이지 확인 (uvicorn main:app --port 8000)"
  exit 1
fi
echo "✅ openapi.json 스냅샷 저장 ($OUT_DIR/openapi.json)"

# openapi-typescript — 가장 단순한 schema 변환기
if ! command -v npx &>/dev/null; then
  echo "❌ npx 미설치. Node 18+ 설치 필요"
  exit 1
fi

echo "🛠 TypeScript 타입 생성 중..."
npx -y openapi-typescript "$OUT_DIR/openapi.json" -o "$OUT_DIR/types.ts" 2>&1 | tail -3

# 메타데이터 (사용자 가이드용)
cat > "$OUT_DIR/README.md" <<EOF
# Alpha System SDK (자동 생성)

> 생성 시각: $(date -u +%Y-%m-%dT%H:%M:%SZ)
> 백엔드: $BACKEND_URL

## 사용 (모바일/어드민)

\`\`\`typescript
import type { paths, components } from '../alpha-sdk/types';

// 엔드포인트 응답 타입 자동 추론
type AutoresearchBest = paths['/api/ai/autoresearch/best']['get']['responses']['200']['content']['application/json'];
type PaperSummary = components['schemas']['PaperSummary'];
\`\`\`

## 재생성

\`\`\`bash
cd FINQ_AI
./scripts/gen-sdk.sh
\`\`\`

## 파일

- \`openapi.json\` — FastAPI 원본 스펙
- \`types.ts\` — TypeScript 인터페이스 (openapi-typescript 생성)
EOF

echo "✅ 완료. $OUT_DIR/ 에 types.ts + openapi.json + README.md 생성됨."
echo "   모바일/어드민에서 import: \"../alpha-sdk/types\""
