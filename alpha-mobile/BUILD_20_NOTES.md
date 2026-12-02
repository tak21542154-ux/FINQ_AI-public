# 알파시스템 모바일 빌드 20 노트 (대기 중)

> **상태**: 코드 준비 완료 · EAS 월 빌드 한도 도달 → **2026-06-01 한도 리셋 후 빌드 가능**
> **이전 빌드**: 19 (2026-05-12 만료 예정) — [APK 링크 — 만료 후 무효](https://expo.dev/artifacts/eas/rsKtCghirArFhhiMrJvyZ6.apk)

---

## 빌드 20 신규 화면 (v9.1 + v9.2 + v9.3 + v9.4)

| 화면 | 파일 | 진입 |
|------|------|------|
| 📰 시장 브리핑 | `app/briefing.tsx` | 홈 배너 |
| 🔬 AI 매매 연구실 | `app/ai-research.tsx` | 홈 배너 |
| ⚡ AI 자동화 | `app/ai-workflows.tsx` | 홈 배너 |
| 📈 실전 모의투자 | `app/paper-trading.tsx` | 홈 배너 |
| 📊 모의투자 상세 통계 | `app/paper-stats.tsx` | paper-trading 헤더 |
| 🏛 거래소 정보 (KRX+NXT) | `app/venues.tsx` | 홈 배너 |
| 📋 실주문 감사 로그 | `app/my-audit.tsx` | 홈 배너 |
| 🎯 라이브 매매 신호 | `app/live-signals.tsx` | 홈 배너 |
| 🔔 알림 (개선) | `app/notifications.tsx` | 헤더 종 |
| ⚙️ Settings 푸시 카테고리 토글 | `app/settings.tsx` (추가) | 메뉴 |

**홈 탭 진입 배너** ([app/(tabs)/index.tsx](app/(tabs)/index.tsx)): 4개 추가 (briefing / ai-research / ai-workflows / paper-trading)

**Stack.Screen 등록** ([app/_layout.tsx](app/_layout.tsx)): 4개 추가

**client.ts 신규 API**:
- `getLatestBriefing()` / `getTodayBriefings()`
- `getAutoresearchBest(asset_class)` / `getAutoresearchExperiments(limit, asset_class)` / `getAutoresearchSignals(asset_class)`
- `listWorkflows()` / `listEnabledWorkflows()` / `enableWorkflow()` / `disableWorkflow()` / `runWorkflow()` / `getWorkflowLogs()`
- `getPaperSummary(asset_class)` / `getPaperTrades(asset_class, limit)`

## 빌드 19 이전 누적 대기분 (재확인)

| 항목 | 파일 | 비고 |
|------|------|------|
| 회원가입 화면 | `app/signup.tsx` | 약관 + 휴대폰 인증 + 빨간 섹션 라벨 |
| 푸시 자동 등록 | `src/hooks/usePushSetup.ts` | 앱 시작 시 토큰 발급 + 백엔드 등록 |
| 알림 화면 | `app/notifications.tsx` | 인앱 알림 리스트 |
| 주문 확인 모달 | `src/ui/OrderConfirmModal.tsx` | 수수료 0.015% + 매도 거래세 0.23% 미리보기 |
| 종목 검색 최근 검색 | `src/ui/StockSearchModal.tsx` | AsyncStorage `alpha_recent_searches_v1` |
| FlashText | `src/ui/FlashText.tsx` | 가격 변동 시 점멸 |
| EAS Update (OTA) | `app.config.ts` | 빌드 한도 우회용 — 다음 빌드부터 OTA 패치 가능 |

## EAS 빌드 명령 (한도 리셋 후 실행)

```bash
cd /home/kai4989/.openclaw/workspace/alpha_system/alpha-mobile
eas login   # Expo 계정 필요
eas build --platform android --profile preview
```

`eas.json` preview 프로파일에 환경변수 등록 확인:
```json
{
  "preview": {
    "env": {
      "EXPO_PUBLIC_API_URL": "https://openclaw-workspace-production-e49e.up.railway.app"
    }
  }
}
```

⚠ Railway 무료 trial 만료 상태 — 백엔드 미가동 시 모바일 앱은 **Mock fallback** 으로 풍부한 데모 데이터 표시 (모든 신규 화면이 fallback 준비됨).

## 화면별 데모 데이터 (백엔드 미가동 시 보일 내용)

- **시장 브리핑**: 12종 시드 + Top 10 심층 + 슬롯 탭
- **AI 매매 연구실**: exp102 챔피언 + 3개 과거 실험 (exp102/exp86/exp72)
- **AI 자동화**: 5개 워크플로우 토글 (실 토글은 인증 필요)
- **실전 모의투자**: 가상 1015.8만원 + 2개 포지션 + 3건 거래

## QA 체크리스트

- [ ] 4개 신규 배너가 홈 탭 하단에 정렬되어 보이는가
- [ ] 각 배너 탭 → 해당 모달 화면 띄워지는가
- [ ] 백엔드 미연결 상태에서 4개 화면 모두 데모 데이터 표시되는가
- [ ] 백엔드 연결 시 실 데이터로 자동 전환되는가
- [ ] Pull-to-refresh 동작 확인
- [ ] 면책 문구 모든 화면 하단 표시
- [ ] 다크모드 컬러 일관성
- [ ] Paper Trading 에서 자산 추이 차트 (SVG line)가 그려지는가

## EAS Update (OTA) 활성화 — 빌드 20 부터 매번 재빌드 없이 즉시 패치

`app.config.ts` + `eas.json` 에 채널 구성 완료. 빌드 20 APK 가 설치된 후:

```bash
# JS/JSX 만 변경된 경우 — APK 재빌드 ✗
./scripts/ota-publish.sh preview "버그 수정 + 새 종목 추가"

# 그러면 채널 'preview' 구독 중인 모든 APK 가 다음 실행 시 자동 다운로드
```

**OTA 가능 변경**: TypeScript/JavaScript, JSX, 스타일, 텍스트, 이미지 (assets/)
**OTA 불가 변경**: 네이티브 모듈 추가/제거, app.config.ts 의 plugins, android/ios 권한
→ 위 경우엔 새 APK 빌드 필요
