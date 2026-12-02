# 알파시스템 모바일 앱

> Expo SDK 52 + React Native 0.76 + Expo Router 4 + TypeScript 기반 모바일 클라이언트

## 빠른 설치 (사용자)

**Android APK 직접 설치**:
```
https://expo.dev/artifacts/eas/rsKtCghirArFhhiMrJvyZ6.apk
```
1. 안드로이드 폰 크롬으로 접속 → 다운로드
2. 설치 (출처 알 수 없는 앱 권한 허용)
3. 시작 화면에 **"알파시스템 (Preview)"**

**iOS**: 현재 미지원 (Apple Developer $99/년 필요). 6월 EAS 한도 리셋 후 진행 예정.

## 화면 구성

### 5 메인 탭
| 탭 | 파일 | 기능 |
|---|---|---|
| 홈 | `app/(tabs)/index.tsx` | 계좌 선택, 실행 알약, 코스피/코스닥, 자산 2×4 그리드 |
| 시스템 | `app/(tabs)/system.tsx` | 환경설정 5섹션 + 확장 카드 3개 |
| 계좌 | `app/(tabs)/account.tsx` | 잔고/체결/미체결/수익현황 4 서브탭 + 12개월 막대 차트 |
| 정보 | `app/(tabs)/info.tsx` | 관심종목/검색종목 + 8 필터 칩 + 30+ 종목 |
| 시세 | `app/(tabs)/market.tsx` | 종목 검색/즐겨찾기 + 호가/차트/이슈/메모 4 서브탭 |

### Modal 화면
| 파일 | 진입 경로 | 기능 |
|---|---|---|
| `app/order.tsx` | 시세 → 주문 | 매수/매도/정정취소 3탭 + 주문 확인 모달 |
| `app/scheduled-new.tsx` | 시스템 → 예약매매 → + | 한국 시스템트레이딩 합법 등록 |
| `app/instance-add.tsx` | 시스템 → 인스턴스 → + | 자산군별 거래소 13개 등록 |
| `app/signup.tsx` | 로그인 → 회원가입 | 이름/이메일/비밀번호/약관 |
| `app/notifications.tsx` | TopHeader 메시지 | 체결/목표/손절 알림 |

### 확장 카드 (시스템 탭 하단)
- **📅 예약매매** — `app/(tabs)/scheduled.tsx`
- **🌐 인스턴스** — `app/(tabs)/instances.tsx`
- **🚀 SNIPER** — `app/(tabs)/sniper.tsx`

## 컬러 팔레트 (ALPHA-LABEL 통일)

```js
// constants/colors.ts
primary:       '#FF231F'   // α 로고, 활성 탭, 매수
loss:          '#3691FF'   // 매도 (KRX 표준)
warn:          '#FFD60A'
success:       '#4CD964'
beige:         '#a89478'   // 보조 버튼
background:    '#1a1a2e'   // 메인 배경
surface:       '#2a2a4a'   // 카드
inputBg:       '#1f1f2e'   // 입력 박스
```

## 실행 방법

### 개발
```bash
cd alpha-mobile
npm install
npx expo start
# → QR 코드를 Expo Go 앱으로 스캔
```

### TypeScript 검증
```bash
./node_modules/.bin/tsc --noEmit
```

### EAS Build (Android APK)
```bash
export EXPO_TOKEN=...
APP_ENV=preview npx eas-cli build --platform android --profile preview --non-interactive
```

## 저장 영속화

- **환경설정** (시스템 탭) → `AsyncStorage` 키 `alpha_system_settings_v1`
- **관심종목** (별표) → `AsyncStorage` 키 `alpha_watchlist_v1`
- **인증 토큰** → `expo-secure-store`

## Mock Fallback

백엔드 미가동 시 자동으로 mock 데이터 사용 → 빈 화면 ✗:
- 인스턴스 4개 (키움/한투/업비트/바이낸스)
- 보유 종목 3개 (삼성전자/SK하이닉스/NAVER)
- 예약 매매 3건 (진입대기/진행중/청산완료)
- SNIPER 추적 종목 8개

## 빌드 이력 (2026-05)

13회 점진적 EAS Build (7 → 19):
- 빌드 7: 첫 성공
- 빌드 19: 최종 권장 (실시간 시세 시뮬 + 인스턴스 폼 빨간 라벨)
- 빌드 20 대기 코드: FlashText, 알림 화면, 회원가입, 푸시 알림, EAS Update (OTA), 호가 시뮬, 30+ 종목, OrderConfirmModal

6월 1일 EAS 한도 리셋 시 빌드 20 자동 적용.

## 한국 시스템트레이딩 합법 모델

자세한 내용은 루트 [README.md](../README.md) 또는 [`ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md`](../ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md) 참조.

## 라이센스

© 2026 Alpha System. All rights reserved.
