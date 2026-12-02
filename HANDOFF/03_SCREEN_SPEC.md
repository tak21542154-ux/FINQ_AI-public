# 03. 화면기획서 + 디자인 시스템 (SCREEN SPEC)

> 대상: 모바일(`alpha-mobile`, Expo Router) · 어드민웹(`alpha-admin-web`, Vite+React Router) · 데스크톱(`alpha-desktop`, Electron+Vite)
> 이 문서만 읽고 각 화면을 파일 단위로 열어 이어서 코딩할 수 있게 **파일경로 · 역할 · 상태(state)/컴포넌트 · API 호출 · 자산군 분기 · 사용 토큰/컴포넌트 · 현재 상태 · 개선지시**를 정리.
> 근거: 아래 각 표의 "파일경로"에 적힌 실제 소스를 읽고 작성함(추측 금지).
> 함께 볼 문서: `00_START_HERE.md`(규칙/실행), `02_WORK_ORDERS.md`(작업지시), `04_TRADING_ENV.md`(자산군×거래소·실주문), `05_ARCHITECTURE.md`(모듈맵), `../DESIGN_SYSTEM.md`(모바일 원본), `../INTEGRATION_CONFIG.md`(URL 계약).

---

## 0. 공통 규칙 (모든 화면 편집 시 강제)

| 규칙 | 내용 | 근거 |
|---|---|---|
| 백엔드 URL은 config 파일에서만 | 모바일 `alpha-mobile/src/lib/config.ts`, 어드민 `alpha-admin-web/src/lib/config.ts`, 데스크톱 `alpha-desktop/src/lib/config.ts`. 컴포넌트에 URL 하드코딩 금지. | 각 `config.ts` 상단 주석 |
| 단일 백엔드 | `https://alpha-system-backend.onrender.com` (WS `wss://…`). 죽은 URL(`…railway.app`, `api.alphasystem.kr`) 사용 금지. 로컬 개발은 `__DEV__`/`import.meta.env.DEV` 시 `localhost:8000`. | `INTEGRATION_CONFIG.md` |
| 색은 토큰만 | 모바일=`constants/colors.ts` 토큰, 어드민=Tailwind(`tailwind.config.js`) 클래스, 데스크톱=Tailwind. 신규 하드코딩 hex 금지. | `../DESIGN_SYSTEM.md` §1 |
| 트레이딩 방향색 고정 | **매수/상승/수익 = 빨강 `#FF231F`(`profit`)**, **매도/하락/손실 = 파랑 `#3691FF`(`loss`)**. 절대 뒤집지 말 것(KRX 표준). | `constants/colors.ts` L21~26 |
| 가짜데이터 표시 | 데모/폴백 데이터는 화면에 반드시 "데모"/"폴백" 배지로 표기(은폐 금지). 예: `app/(tabs)/index.tsx` `demoMode` 배너. | `index.tsx` L99~107 |
| 실주문은 감사로그 | 실주문 경로는 append-only 감사(`my-audit`/`audit-log`). 봇 임의매매 금지 — ScheduledStrategy(사전 동의)만 합법. | `ALPHA_RENEWAL_PROJECT_v9_LEGAL_COMPLIANT.md` |
| 편집 후 검증 | 모바일 `cd alpha-mobile && npx tsc --noEmit`; 어드민/데스크톱 `npm run build`(또는 `tsc -b`). | 각 앱 `package.json` |

---

## 1. 디자인 시스템

### 1.1 모바일 토큰 — `alpha-mobile/constants/colors.ts` (실제 값)

브랜드: **빨강 `#FF231F` / 다크네이비 배경 `#1a1a2e` / 베이지 `#a89478`**. 한국식 매수=빨강·매도=파랑.

#### `Colors` (주요 키, L5~108)
| 그룹 | 키 = 값 |
|---|---|
| 배경 | `background`=`#1a1a2e` · `backgroundDark`=`#0f0f1a` · `surface`=`#2a2a4a` · `surfaceLight`=`#3a3a5a` · `card`=`#0f1929`(탭바) · `inputBg`=`#1f1f2e` |
| 표면확장 | `surfaceElevated`=`#32325a` · `surfaceSunken`=`#16162a` |
| 경계 | `border`=`#3a3a5a` · `borderDark`=`#252540` |
| 액센트(α빨강) | `primary`=`#FF231F` · `primaryDark`=`#c41b19` · `primaryLight`=`#FF453F` |
| 트레이딩 | `profit`/`upper`/`buttonBuy`=`#FF231F` · `loss`/`lower`/`buttonSell`=`#3691FF` · `neutral`=`#9098b1` |
| 텍스트 | `textPrimary`=`#FFFFFF` · `textSecondary`=`#c8c8d8` · `textMuted`=`#8a8aa0` · `textPlaceholder`=`#5a5a70` · `textLabel`=`#9090a8` |
| 상태 | `success`=`#4CD964` · `warning`=`#FFD60A` · `error`=`#FF231F` · `info`=`#3691FF` |
| 보조버튼 | `beige`=`#a89478` · `beigeDark`=`#8c7860` |
| 액션버튼 | `buttonModify`=`#4CD964`(정정) · `buttonCancel`=`#a89478`(취소) · `buttonNeutral`=`#384060` |
| 상태 틴트(pill 배경) | `successBg`/`warningBg`/`errorBg`/`infoBg`/`neutralBg`/`profitBg`/`lossBg` (전부 `rgba(...,0.14)`) |
| 상태 보더 | `successBorder`…`neutralBorder` (`rgba(...,0.30~0.35)`) |
| 오버레이 | `overlayScrim`=`rgba(10,10,20,0.62)` · `overlaySoft` · `pressOverlay` · `pressOverlayDark` |
| 스켈레톤 | `skeletonBase`=`#26264a` · `skeletonHighlight`=`#34345e` |
| 그림자 | `shadow`=`#000000` · `brandGlow`=`rgba(255,35,31,0.45)` |
| 차트 | `chartGreenBar`(양봉)=`#FF231F` · `chartRedBar`(음봉)=`#3691FF` · `ma5`=`#FF9F0A`/`ma20`=`#FFD60A`/`ma60`=`#9067ff` |

#### 파생 토큰
- **`Gradient`** (L113~121): `brand`=`['#FF453F','#FF231F','#c41b19']` · `sell`=`['#5AA8FF','#3691FF','#1f6fd6']` · `surface` · `backdrop` · `profit` · `loss` · `gold`. `expo-linear-gradient` 의 `colors=`에 그대로 전달.
- **`Elevation`** (L126~163): `none`/`sm`/`md`/`lg`/`brand`(빨강 발광). iOS `shadow*`+Android `elevation` 동시. 사용: `style={[styles.card, Elevation.md]}`.
- **`FontSize`** (L166): `xxs`10 · `xs`11 · `sm`12 · `base`13 · `md`14 · `lg`16 · `xl`18 · `xxl`22 · `hero`28.
- **`FontWeight`** (L179): `regular`400 · `medium`500 · `semibold`600 · `bold`700 · `heavy`800.
- **`Spacing`** (L188, 4단위): `xxs`2 · `xs`4 · `sm`6 · `md`8 · `base`10 · `lg`12 · `xl`16 · `xxl`20 · `xxxl`24 · `huge`32.
- **`Radius`** (L202): `xs`4 · `sm`6 · `base`8 · `md`10 · `lg`12 · `xl`16 · `pill`999.

### 1.2 모바일 프리미엄 컴포넌트 7종 — `alpha-mobile/src/ui/`

배럴: `import { Card, StatCard, Badge, PrimaryButton, ConnectionPill, EmptyState, Skeleton } from '@/src/ui';`(`src/ui/index.ts`). 상대경로 default import 도 동작.

| 컴포넌트 | 파일 | 주요 props | 용법·규칙 |
|---|---|---|---|
| **Card** | `src/ui/Card.tsx` | `variant`: `default`\|`elevated`\|`outline`(기본 default) · `padding`: Spacing 키\|`false`(기본 `xl`) · `style` | `default`=surface+sm그림자, `elevated`=surfaceElevated+md그림자, `outline`=투명+보더. `<Card variant="elevated" padding="lg">…</Card>` |
| **StatCard** | `src/ui/StatCard.tsx` | `label` · `value`(str/num) · `unit?` · `delta?`(number: +빨강/−파랑/0보합) · `deltaLabel?`(커스텀) · `accent?`(좌측 빨간 바) | delta 부호로 색·화살표·pill배경 자동. KPI 히어로에 2열 배치. `flex:1, minWidth:120`. |
| **Badge** | `src/ui/Badge.tsx` | `label` · `tone`: `success`\|`warn`\|`loss`\|`info`\|`neutral`\|`brand`(기본 neutral) · `size`: `sm`\|`md` · `dot?` | pill 상태 태그. tone별 fg/bg/border 매핑. `<Badge tone="success" label="체결" dot />` |
| **PrimaryButton** | `src/ui/PrimaryButton.tsx` | `label` · `onPress` · `variant`: `primary`(빨강)\|`sell`(파랑)\|`ghost`(기본 primary) · `size`: `md`\|`lg`(기본 lg) · `disabled`/`loading`/`fullWidth`(기본 true)/`leading` | primary=브랜드발광그림자, loading=스피너+비활성, pressed 자동 딤. 기능(onPress) 로직은 호출부. |
| **ConnectionPill** | `src/ui/ConnectionPill.tsx` | `connected`(boolean) · `labelConnected?`/`labelDisconnected?` · `filled?`(기본 true) | 연결됨=녹색 dot+펄스 애니, 끊김=회색 dot. 상태는 호출부 주입(예: `useRealtimeData().connected`). |
| **EmptyState** | `src/ui/EmptyState.tsx` | `icon?`(Ionicons명) · `title` · `description?` · `actionLabel?`+`onAction?` · `tone`: `neutral`\|`brand` | 빈 목록/미연결 표준. 내부에서 `PrimaryButton` 사용. |
| **Skeleton / SkeletonGroup** | `src/ui/Skeleton.tsx` | Skeleton: `width`/`height`/`radius` · SkeletonGroup: `lines`/`lineHeight`/`gap` | 로딩 시 레이아웃 유지. `<SkeletonGroup lines={3} />` |

> 그 외 재사용 UI(`src/ui/` 내): `TopHeader`(main/subpage variant 헤더), `SectionHeader`, `FormRow`/`DarkInput`/`DropTrigger`/`BeigeBtn`/`StepBtn`(구형 폼 요소), `OrderBookView`, `CandleChart`, `StockSearchModal`, `OrderConfirmModal`, `MonthlyPnlChart`/`EquityCurveChart`/`BarChart`/`AssetTrendChart`, `FlashText`. **신규 폼은 프리미엄 7종 우선, 구형 FormRow/DropTrigger 는 기존 화면(system/order) 유지용.**

### 1.3 어드민웹 디자인 — `alpha-admin-web`

Tailwind 기반. 토큰: `tailwind.config.js`.
- 색: `alpha.red`=`#FF231F` · `alpha.blue`=`#3691FF` · `profit`=`#FF231F` · `loss`=`#3691FF` · `warn`=`#FFD60A` · `accent`(indigo)=`#6366F1`. navy 계열 `navy.950`=`#070B16` … `navy.500`. `alpha.bg`=`#0B0F1A`/`surface`=`#141A2B`/`border`=`#1F2740`.
- 그림자: `shadow-glow-red`/`shadow-glow-blue`/`shadow-card`. 폰트: `Pretendard`(sans)/`JetBrains Mono`(mono). `fontSize.xxs`=0.625rem.
- UI 컴포넌트(`src/components/ui/`): **Card**(+`CardGrid`), **Kpi**(color=default/profit/loss/warn/info, delta), **Button**(variant=primary/secondary/danger/ghost/success, size sm/md/lg, loading), **PageHeader**(icon/title/subtitle/actions), **StatusDot**(online/degraded/offline+pulse), **EmptyState**, **AssetClassBadge**(+`ASSET_CLASSES` 상수 export), **Breadcrumb**, **FormField**, **Skeleton**, **ScrollTop**.
- 레이아웃: `src/components/Layout.tsx` — 좌측 접이식 사이드바(`NAV` 섹션 배열, L19~86) + `Topbar`(현재경로 라벨·실시간 시계·`/api/health` 연결 pill·Telegram·유저메뉴). 사이드바 접힘 상태 `localStorage('alpha_admin_sidebar_collapsed')` 영속.
- ⚠️ `src/components/Sidebar.tsx` 는 **구형 미사용 파일**(12개 정적 메뉴, App 라우트와 불일치). 실제 네비는 `Layout.tsx` 의 `NAV`. → 정리 대상(02_WORK_ORDERS 참고).

### 1.4 데스크톱 디자인 — `alpha-desktop`

Tailwind. `tailwind.config.js`: `alpha`=`#FF231F`(α빨강) · `alpha-dark`=`#c41b19` · `beige`=`#a89478` · `profit`=`#FF231F` · `loss`=`#3691FF` · `warn`=`#FFD60A` · `success`=`#4CD964`. navy `950`=`#0A0E1A`/`800`=`#1a1a2e`(배경)/`700`=`#2a2a4a`(surface)/`600`=`#3a3a5a`(border). 폰트 Pretendard/JetBrains Mono, `fontSize.xxs`.
- 셸: `src/App.tsx` — `TitleBar`(커스텀 프레임) + `InstanceTabBar`(로그인 후) + 로그인/트레이딩 화면 전환 + `InstanceAddModal`/`ToastContainer`/`BootProgress`. 세션만료 시 `alpha:auth-expired` 이벤트로 로그인 복귀.
- 색 클래스 사용 예: `text-profit`/`bg-profit/20`/`border-warn/40` 등 opacity 서픽스 활용.

### 1.5 판매용 UI 원칙 (Non-negotiable, `../DESIGN_SYSTEM.md` §1)
1. **품질** — 여백·정렬·타이포·대비·상태(빈/로딩/에러) 프로급. 허접함 금지.
2. **브랜드 유지** — 빨강 액센트/다크네이비/베이지, 매수=빨강·매도=파랑 절대 불변.
3. **토큰만** — 하드코딩 hex 금지(그라데이션/그림자만 토큰 파생 허용).
4. **기능 불변** — 컴포넌트는 표시(presentation)만. API/상태/네비 로직은 호출부 그대로.

---

## 2. 모바일 화면 인벤토리 (`alpha-mobile/app/`, Expo Router)

라우팅: 파일기반. 루트 스택 `app/_layout.tsx`(login/(tabs)/서브페이지 등록, WS 자동연결·로케일 init·SplashScreen). 탭 `app/(tabs)/_layout.tsx`(5탭+숨김탭). 프로바이더: `InstancesProvider`/`SelectedStockProvider`/`ModeProvider`.

### 2.1 탭 구성 — `app/(tabs)/_layout.tsx`
표시 5탭: **홈**(`index`, home) · **시스템**(`system`, stats-chart) · **계좌**(`account`, wallet) · **정보**(`info`, reader) · **시세**(`market`, trending-up). 탭바색 `tabActive`=빨강. 헤더는 `TopHeader variant="main"`.
숨김탭(`href:null`, 카드로 진입): `instances` · `scheduled` · `sniper` · `crypto-home`.

### 2.2 탭 화면

#### 홈 — `app/(tabs)/index.tsx`
| 항목 | 내용 |
|---|---|
| 역할 | 계좌 요약 대시보드 + 바로가기 허브. 기존 ALPHA-LABEL 홈 정밀 재현. |
| 상태/컴포넌트 | `useInstances()`(activeInstance/totalAsset/totalPnl), `systemOn` 토글, `paper`(PaperSummary), `onboarding`(진행률 카드), `wsConnected`. `IndexRow`/`AssetCell`/`NavBanner` 로컬 컴포넌트. |
| API | `api.getPaperSummary('kospi')`(30s 폴링) · `api.getOnboardingProgress()` · `useRealtimeData()`(WS 연결상태) · `useRealtimePrices(heldSymbols)`(보유종목 라이브). |
| 자산군 분기 | paper summary 는 `'kospi'` 고정(홈은 국내 기준). 인스턴스 자산군은 계좌라벨만. |
| 토큰/컴포넌트 | `Card`/`StatCard`/`Badge`/`ConnectionPill` + Colors/Spacing/Elevation. 큰 빨간 "실행중" 알약(`Elevation.brand`). |
| 현재 상태 | **부분** — 코스피/코스닥은 **데모 지수 하드코딩**(L74~75), demoMode 시 자산도 데모(L102~108). onboarding/paper/live 는 실제 API. |
| 개선지시 | ① 데모 지수를 `api.getIndices()` 실데이터로 교체(배지 유지). ② demoMode 폴백 자산 → 실계좌 미연결 시 `EmptyState`+연결 CTA 로 대체 검토. ③ "실행중" 토글이 실제 엔진 상태와 무연동 — 백엔드 상태와 바인딩(또는 표시전용 명시). |

#### 시스템(환경설정) — `app/(tabs)/system.tsx`
| 항목 | 내용 |
|---|---|
| 역할 | 기존 ALPHA-LABEL 환경설정(매수금 제한/매수전략/회차별 매도전략/시스템트레이딩/기본) + 하단 **전 기능 진입 그리드**(FeatureCard). |
| 상태 | 로컬 폼 state 다수(`totalCap`/`dropPct`/`round`/회차별 `rounds` 등). `loadSystemSettings()`/`saveSystemSettings()`(`src/store/settings.ts`)로 AsyncStorage 영속. |
| API | 없음(로컬 저장만). `onApply`→`saveSystemSettings`. |
| 자산군 분기 | 없음(주식 시스템트레이딩 설정 UI 재현). |
| 토큰/컴포넌트 | 구형 `SectionHeader`/`FormRow`/`DarkInput`/`DropTrigger` + 하단 `FeatureCard`(빨강 아이콘). |
| 현재 상태 | **부분** — 폼은 로컬 저장만(백엔드 미반영). `DropTrigger` 는 표시만이고 실제 드롭다운 선택 미구현(값 고정). 회차별 저장은 현재 activeRound 1개만 반영. |
| 개선지시 | ① `DropTrigger` 에 실제 선택 모달 연결(하락폭/배수/회차/전략모드). ② 이 설정값을 예약매매/실주문 기본값으로 전달하는 경로 설계(현재 고립). ③ FeatureCard 그리드는 라우팅 허브로 유지(양호). |

#### 계좌 — `app/(tabs)/account.tsx`
| 항목 | 내용 |
|---|---|
| 역할 | 잔고/체결/미체결/수익현황 4탭. |
| 상태 | `tab`(balance/executed/pending/profit), `useInstances().activeInstance.holdings`. `MonthlyPnlChart`. |
| API | 현재 화면 내 직접 호출 없음 — `activeInstance.holdings` 우선, 없으면 `FALLBACK_HOLDINGS`/`EXECUTED`/`PENDING`/`PROFIT` **하드코딩 폴백**. (실 API 는 `api.getHoldings/getExecuted/getPending/getProfit` 존재.) |
| 자산군 분기 | 없음(주식 잔고 표시). |
| 토큰/컴포넌트 | `Card`/`Badge`/`EmptyState` + MonthlyPnlChart. |
| 현재 상태 | **부분** — 라이브 holdings 있으면 실데이터, 아니면 데모. 체결/미체결/수익현황은 데모 상수 위주. |
| 개선지시 | ① `api.getExecuted/getPending/getProfit` 연결 + 폴백 시 데모 배지. ② 코인/해외 인스턴스 선택 시 잔고 스키마 대응(현재 주식 컬럼 고정). |

#### 정보(종목 스크리너) — `app/(tabs)/info.tsx`
| 항목 | 내용 |
|---|---|
| 역할 | 관심종목/검색종목 탭 + 필터칩(세력/급등주/골든크로스 등) + 매수강도/PER 필터 + 결과 리스트. 기존 file_71/72 재현. |
| 상태 | `tab`/`activeFilter`/`chkStrength`/`chkPer`/`strengthMin`/`perMax`/`watchRows`. `useSelectedStock()`/`loadWatchlist()`. |
| API | 관심종목 로컬 store. 검색 결과는 `SEARCH_RESULTS` **하드코딩**. (`api.getWatchlist` 존재.) |
| 토큰/컴포넌트 | 커스텀(칩 그리드) + Colors. 종목 선택 시 `setStock`→ 시세 탭 연동. |
| 현재 상태 | **부분(데모)** — 필터/검색 결과 하드코딩. |
| 개선지시 | 백엔드 스크리너 API 설계·연결(필터→쿼리). 관심종목 서버 동기화. |

#### 시세 — `app/(tabs)/market.tsx`
| 항목 | 내용 |
|---|---|
| 역할 | 종목 현재가/변동 + 호가/차트/이슈/메모 4서브탭 + 주문/전략 진입. |
| 상태 | `subTab`, `useSelectedStock`, `useLivePriceSimulator`(1Hz), 관심종목 토글, `StockSearchModal`. |
| API | `api`(주문/전략 진입), 호가/뉴스/공시는 데모 생성기(`generateOrderbook`, `DEMO_NEWS`, `DEMO_DISCLOSURE`). |
| 자산군 분기 | 종목코드 기반(주식 위주). 코인은 별도 `crypto-home`. |
| 토큰/컴포넌트 | `Card`/`Badge` + `OrderBookView`/`CandleChart`(+`generateDemoCandles`)/`FlashText`/`StockSearchModal`. |
| 현재 상태 | **부분** — 호가/차트/뉴스 데모, 라이브가는 시뮬레이터. |
| 개선지시 | `api.getOrderbook`/`getChart` 실연결 + WS 시세. 뉴스/공시 API. 주문 버튼 → `order.tsx` 프리셋 전달 확인. |

#### 예약매매(목록) — `app/(tabs)/scheduled.tsx`
| 항목 | 내용 |
|---|---|
| 역할 | 예약매매 진행중/종료 탭 + 성과 KPI + 리스트(진입/매도 조건·상태). 하단 [+ 새 전략 등록]. |
| 상태 | `items`(ScheduledStrategyDto[]), `tab`(active/closed), `perf`(ScheduledPerformance), `STATUS_LABEL`/`STATUS_COLOR`/`COND_LABEL`. |
| API | 목록 로드(`api.getScheduled` 등)·성과(`api.getScheduledPerformance`). 폴백 `MOCK_SCHEDULED`. `api.cancelScheduled`. |
| 자산군 분기 | 조건 라벨 공통(price_below/above/rsi_below/market). 리스트에 자산군 표기. |
| 토큰/컴포넌트 | `Card`/`StatCard` + 빨간 섹션헤더. |
| 현재 상태 | **완성(실 API + 폴백)**. |
| 개선지시 | 성과 API `/api/strategies/scheduled/performance` 값 정합 확인. 종료 탭 페이징. |

#### 예약매매 신규등록 — `app/scheduled-new.tsx` (846줄, ⭐핵심 폼)
| 항목 | 내용 |
|---|---|
| 역할 | **사용자 사전동의 기반 매수+매도 조건 등록**(합법 시스템트레이딩 진입). 구버전 고급전략 전 항목 이식. |
| 상태 | 종목/진입조건(`entryType`: price_below/above/rsi_below/market, `entryValue`, `entrySizeType` krw/usdt/shares) · 매도(`tpPct`/`slPct`/트레일링/`marketExit`) · **고급**: DCA(`dcaMaxTiers`/`dcaDropPct`/`dcaMultiplier`), 절반매도(`halfSellPct`), 반복매매(`recursive`/`recursiveMax`), 보유선(`holdLinePct`), 종가매도(`sellAtClose`/`closeTime`) · 만료(`expireDays`) · 동의(`consentText`/`consentAccepted`/`signature`) · 거래소 라우팅(`venue` krx/nxt/auto). |
| API | `api.getScheduledConsentText()`(동의문구) · `api.createScheduled(body)` · `api.previewScheduled(body)`(등록전 30일 시뮬, RSI 미지원). 신호→예약 변환 프리셋 `useLocalSearchParams`(preset_symbol 등). |
| 자산군 분기 | `assetClass = selected.asset_class`. stock→`entrySizeType='krw'`+venue 노출+`sellAtClose` 허용; 그 외→`'usdt'`, venue/종가매도 미적용(L118~125, L160·178). |
| 토큰/컴포넌트 | Colors + `Stack`(모달 프레젠테이션, `_layout.tsx`). 커스텀 폼(스위치/체크). |
| 현재 상태 | **완성** — 전 고급전략+동의+미리보기 구현. 백엔드 `scheduled_strategy_engine` 자동평가. |
| 개선지시 | ① 종목 검색 모달 연동(현재 코드 직접입력). ② 사이즈 단위(shares) UI 노출. ③ 미리보기 RSI 지원(백엔드). ④ `consent_signature` 서버 저장·감사 확인(법적). |

#### SNIPER — `app/(tabs)/sniper.tsx`
| 항목 | 내용 |
|---|---|
| 역할 | WILD_SNIPER 코인 시그널 스캐너(시작/중지, KPI, 추적종목, 포지션, 최근거래). **시그널만 — 실주문 X**(법적). |
| 상태 | `snap`(SniperSnapshot), `trades`, `tradeStats`, `busy`. `useInstances().activeInstance`. |
| API | `api.getSniperStatus(id)`/`getSniperTrades(id)`(5s 폴링) · `api.startSniper`/`stopSniper`. |
| 자산군 분기 | `isCrypto = asset_class==='crypto'||'futures'`. 아니면 스냅샷 비움(코인 전용). |
| 현재 상태 | **완성(실 API)** — 코인 인스턴스 없으면 안내. |
| 개선지시 | 비코인 인스턴스 시 `EmptyState`(코인 인스턴스 추가 CTA). |

#### 인스턴스 목록 — `app/(tabs)/instances.tsx`
| 항목 | 내용 |
|---|---|
| 역할 | 전 인스턴스 KPI(총자산/오늘수익/운영중/자산군) + 자산군별 카드 + 인스턴스 리스트(시작/중지/활성) + [+ 추가]. |
| 상태 | `useInstances()`, `ASSET_LABEL`/`ASSET_ICON`/`ASSET_COLOR`/`STATUS_*`. |
| API | `api.getInstancesDashboard()` · `api.startInstance`/`stopInstance` · `brokerAssetClass`. |
| 자산군 분기 | 5종(stock/us_stock/crypto/spot/futures) 라벨·아이콘·색 매핑. |
| 토큰/컴포넌트 | `StatCard`/`Badge`/`EmptyState`/`Skeleton`/`PrimaryButton`. |
| 현재 상태 | **완성**. |
| 개선지시 | 상태 폴링 주기·에러 토스트. |

#### 코인 홈 — `app/(tabs)/crypto-home.tsx`
| 항목 | 내용 |
|---|---|
| 역할 | 코인 티커/전략(grid/dca/breakout)/잔고 요약(코인 모드 홈). |
| API | `api`(코인 티커/전략/잔고). 폴백 `MOCK_TICKERS`. |
| 자산군 분기 | 코인 전용. `STRATEGY_LABELS`/`STRATEGY_COLORS`/`COIN_EMOJI`. |
| 현재 상태 | **부분** — 일부 하드코딩 상수/색(디자인 토큰 미사용 hex 존재 `#9B59B6` 등). |
| 개선지시 | ① 하드코딩 색을 토큰화. ② 실 API 연결·폴백 배지. ③ 숨김탭 진입 경로 명확화. |

### 2.3 서브 스택 화면 (`app/*.tsx`, `_layout.tsx` 등록)

| 화면 | 파일 | 역할 | API/특이 | 상태 |
|---|---|---|---|---|
| 로그인 | `app/login.tsx` | ID/PW+자동로그인+**생체인증**(`biometricService`) | `api.login`, `auth` store | 완성 |
| 회원가입 | `app/signup.tsx` | 이름/이메일/전화/PW+약관(전체/필수/마케팅) | 백엔드 미가동 시 시뮬 | 부분(API 연결 확인 필요) |
| 온보딩 | `app/onboarding.tsx` | 5단계 체크리스트(signup→broker_added→paper_run→ai_used→real_run) + 단계별 CTA 라우팅 | `api.getOnboardingProgress` · `STEP_ROUTES` | 완성 |
| 인스턴스 추가 | `app/instance-add.tsx` (473) | 자산군 탭→브로커→키/계좌 입력→등록. **국내주식만 연결방식 openapi/ocx**, 부팅 자동시작 | `api.createInstance`, `BROKERS`. isMock 토글 | 완성 |
| 주문 | `app/order.tsx` (348) | 매수/매도/정정취소 3탭, 수량/가격 스텝, 시장가 | `api.placeInstanceOrder`/`cancelOrder`, `OrderConfirmModal` | 완성(실주문 경로) |
| 통합 포트폴리오 | `app/portfolio.tsx` (373) | 5자산군 KRW 환산 합산 + 자산군 비중 + 환율 | `api.getPortfolioSummary`/`getFxRate` | 완성 |
| 모의투자 매매 | `app/mock-trading.tsx` (430) | 키움 mock 즉시매매(어드민 Playground 모바일판) | `api.getMockSnapshots` 등 | 완성 |
| 실전 모의투자 | `app/paper-trading.tsx` (374) | 가상 1000만원+챔피언 전략, KOSPI15분/Crypto30분 틱 | `api.getPaperSummary/Trades/EquityHistory` | 완성 |
| 모의투자 통계 | `app/paper-stats.tsx` (424) | 일별 손익/정확도 | `api.getPaperStats/Accuracy` | 완성 |
| 시장 브리핑 | `app/briefing.tsx` (396) | Top30+Top10 심층(06/18시 AI) | `api.getLatestBriefing/getTodayBriefings` | 완성 |
| AI 코파일럿 | `app/copilot.tsx` (321) | 자연어 질문→Claude 응답 채팅 | 코파일럿 API | 완성 |
| AI 매매 연구실 | `app/ai-research.tsx` (261) | 챔피언 전략+실험 이력 | `api.getAutoresearchBest/Experiments/Signals` | 완성 |
| AI 자동화 | `app/ai-workflows.tsx` (239) | 워크플로우 로그/스케줄 | `api.getWorkflowLogs` | 완성 |
| 라이브 신호 | `app/live-signals.tsx` (298) | 챔피언 현재 신호→한탭 예약매매(프리셋 전달) | `getAutoresearchSignals`→`scheduled-new` params | 완성 |
| 거래소 정보 | `app/venues.tsx` (215) | KRX+NXT(넥스트레이드) 상태·수수료 | `api.getVenues/getVenueStatus` | 완성 |
| 실주문 감사 | `app/my-audit.tsx` (266) | 본인 실주문 append-only 로그(법적 증빙) | `api.getMyAuditLog(days,action)` | 완성 |
| 내 라이선스 | `app/my-license.tsx` (290) | 등급/만료/한도/사용량 | `api.getMyLicense` | 완성 |
| 알림 | `app/notifications.tsx` (296) | 실시간 알림 목록 | `api.getNotifications` | 완성 |
| 알림 채널 | `app/alert-channels.tsx` (310) | 텔레그램/디스코드/슬랙 webhook 등록+테스트 | `api.getAlertChannels/updateAlertChannels` | 완성 |
| 타임라인 | `app/timeline.tsx` (514) | 내 활동 타임라인 | `api.getMyTimeline` | 완성 |
| 설정 | `app/settings.tsx` (668) | 알림/생체/언어/서버 등 | 로컬+push preferences | 완성 |

> 참고: 서버 시세/체결 WS 는 `src/services/websocket.ts`(`alphaWs`, `useRealtimeData`), 라이브 시세 훅 `src/hooks/useRealtimePrice.ts`. API 전 메서드는 `src/api/client.ts`(로그인/계좌/시세/전략/인스턴스/예약/스나이퍼/브리핑/페이퍼/거래소/포트폴리오/감사/알림/온보딩/라이선스/타임라인/알림채널).

---

## 3. 어드민웹 화면 인벤토리 (`alpha-admin-web/src/pages/`)

라우팅: `src/App.tsx`(`react-router-dom`, `ProtectedRoute`+`Layout` outlet). 네비 섹션: `Layout.tsx` `NAV`. 데이터: `@tanstack/react-query` 훅(`src/hooks/*`). API 래퍼 `src/lib/api.ts`(`get`/`post`). 인증 `src/stores/authStore.ts`.

### 3.1 라우트 ↔ 페이지 ↔ 상태 (App.tsx 근거)

| 섹션 | 경로 | 페이지 파일 | 역할 | 주요 훅/API | 상태 |
|---|---|---|---|---|---|
| 대시보드 | `/` | `Dashboard.tsx` | KPI+실시간 주문+브로커상태+시스템상태 | `useAdminStats`/`useRealtimeOrders`/`useBrokerStatus`/`useHealth` | 완성(실 API, 없으면 "데이터 없음") |
| 회원 | `/unified-members` | `UnifiedMembers.tsx` | cafe24 4,630명+결제+등급+만료 통합 SPA(검색/필터/카드) | `useCafe24Members` | 완성 |
| 회원 | `/users` | `Users.tsx` | 백엔드 회원 | `useMembers` | 완성 |
| 회원 | `/members` | `MemberList.tsx` | 그누보드 회원 | `useGnuboard`/`useMembers` | 완성 |
| 회원 | `/trial` | `TrialManage.tsx` | 무료체험 | v10 admin | 완성 |
| 회원 | `/license` | `LicenseManage.tsx` | 라이센스 | — | 완성 |
| 회원 | `/expiry` | `ExpiryManage.tsx` | 만료 관리 | — | 완성 |
| 회원 | `/churn-risk` | `ChurnRisk.tsx` | 이탈위험+Funnel | — | 완성 |
| 운영 | `/stocks` | `Stocks.tsx` | 종목 관리 | `useStrategies`/stocks | 완성 |
| 운영 | `/strategies` | `StrategyManage.tsx` | 전략 관리 | `useStrategies` | 완성 |
| 운영 | `/coin` | `CoinStrategyManage.tsx` | 코인 시스템트레이딩(grid/dca/breakout) | `useCoinStrategies`/`useCoinPortfolio`/`useCoinWebSocket` | 완성 |
| 운영 | `/instances` | `InstanceMonitor.tsx` | 운영 인스턴스(v9) | `useAllInstances` | 완성 |
| 운영 | `/sniper` | `SniperMonitor.tsx` | WILD_SNIPER 봇 | `useSniperBots` | 완성 |
| 운영 | `/scheduled` | `ScheduledStrategyMonitor.tsx` | **예약매매 감사**(전 사용자, 동의텍스트+IP+시각, 강제취소) | `useScheduledStrategies`/`useScheduledSummary`/`useForceCancelScheduled` | 완성 |
| 운영 | `/v10/asset-classes` | `AssetClassOverview.tsx` | 자산군 통합(5종) | `useV10Admin` | 완성 |
| 운영 | `/v10/mock-trading` | `MockTradingPlayground.tsx` | 모의투자 매매(키움) | — | 완성 |
| 운영 | `/v10/backtest` | `BacktestPreview.tsx` | 예약매매 미리보기 | — | 완성 |
| 운영 | `/v10/risk` | `RiskMonitor.tsx` | 리스크 모니터 | `useV10Admin` | 완성 |
| 운영 | `/v10/activity` | `UserActivity.tsx` | 사용자 행동 분석 | — | 완성 |
| 운영 | `/v10/audit-actions` | `AdminAuditActions.tsx` | 관리자 감사 | — | 완성 |
| 운영 | `/v11/activation` | `ActivationFunnel.tsx` | 활성화 Funnel | — | 완성 |
| 운영 | `/v13/license-reminders` | `LicenseReminders.tsx` | 만료 알림 | — | 완성 |
| 운영 | `/v14/live-price-health` | `LivePriceHealth.tsx` | 시세 캐시 헬스 | `useLiveData` | 완성 |
| 운영 | `/broker` | `BrokerMonitor.tsx` | 증권사 모니터 | `useBrokerStatus` | 완성 |
| 운영 | `/trade` | `TradeMonitor.tsx` | 실시간 거래 | `useOrders` | 완성 |
| 운영 | `/orders` | `Orders.tsx` | 주문 관리 | `useOrders` | 완성 |
| 운영 | `/trading` | `TradingScreen.tsx` | 트레이딩(호가/차트/주문) | `components/trading/*` | 완성 |
| 분석 | `/profit` | `ProfitStats.tsx` | 수익 통계(총투자/평균률/회원별) | `useProfitSummary`/`useMemberProfits` | 완성 |
| 분석 | `/analytics` | `Analytics.tsx` | 접속 분석 | — | 완성 |
| AI v9.2 | `/autoresearch` | `AutoResearch.tsx` | AI 매매 연구 | — | 완성 |
| AI v9.2 | `/paper-trading` | `PaperTradingMonitor.tsx` | 실전 모의투자 모니터 | — | 완성 |
| AI v9.2 | `/venues` | `VenuesMonitor.tsx` | 거래소(KRX+NXT) | — | 완성 |
| AI v9.2 | `/kis-broker` | `KisBroker.tsx` | **KIS 실거래 게이트**(키 상태/토큰·잔고 실호출/모의 1주 매수) | `get`/`post` `/api/kis/*` | 완성 |
| AI v9.2 | `/broker-sessions` | `BrokerSessions.tsx` | 브로커 세션 모니터 | — | 완성 |
| AI v9.2 | `/live-prices` | `LivePrices.tsx` | 실시간 시세 캐시 | `useLiveData` | 완성 |
| AI v9.2 | `/audit-log` | `AuditLog.tsx` | **실주문 감사 로그**(기간/action/user 필터+시계열+CSV) | `get` `/api/admin/audit`, `CsvDownloadButton` | 완성 |
| CS | `/cs` | `CustomerService.tsx` | 통합 CS | `useCS` | 완성 |
| 관리 | `/notifications` | `NotificationManage.tsx` | 알림 관리 | `useNotifications` | 완성 |
| 관리 | `/notices` | `Notices.tsx` | 공지사항 | — | 완성 |
| 관리 | `/settings` | `Settings.tsx` | 시스템 설정 | — | 완성 |
| 홈페이지 | `/hp/members` | `HomepageMembers.tsx` | 홈페이지 회원 | `useCafe24Members`/`useGnuboard` | 완성 |
| 홈페이지 | `/hp/content` | `HomepageContent.tsx` | 콘텐츠 관리 | — | 완성 |
| 홈페이지 | `/hp/inquiry` | `HomepageInquiry.tsx` | 체험신청 관리 | — | 완성 |
| 홈페이지 | `/hp/stats` | `HomepageStats.tsx` | 홈페이지 통계 | — | 완성 |
| 소셜 | `/social` | `SocialTrading.tsx` | 소셜 트레이딩 | — | 완성 |
| 소셜 | `/chat` | `RealtimeChat.tsx` | 실시간 채팅 | — | 완성 |
| 소셜 | `/ai-recommend` | `AIRecommend.tsx` | AI 추천 | — | 완성 |
| 소셜 | `/ai-news` | `AINewsPage.tsx` | AI 트레이딩 뉴스 | — | 완성 |
| — | `/login` | `Login.tsx` | 관리자 로그인 | `authStore` | 완성 |

### 3.2 어드민 자산군 분기·법적 화면
- 자산군 필터 공통 옵션: `ScheduledStrategyMonitor.tsx` `ASSET_OPTIONS`(stock/us_stock/crypto/spot/futures) · 표시 배지 `AssetClassBadge`. 5종 일관.
- **법적 감사 3화면**: `/scheduled`(동의·IP·시각·강제취소) · `/audit-log`(실주문 append-only+CSV) · `/kis-broker`(실거래 게이트, 실주문은 ScheduledStrategy 동의경로만). 근거 주석: 각 파일 상단.

### 3.3 어드민 개선지시(공통)
1. **미사용 `src/components/Sidebar.tsx` 제거** — 실제 네비는 `Layout.tsx` `NAV`. (혼동 방지)
2. **Card/Kpi/Button/PageHeader 통일 적용** — 일부 페이지가 인라인 style/구형 클래스 혼용(예: `Dashboard.tsx` 로컬 `StatusDot`). `ui/StatusDot`·`ui/Kpi`로 통일.
3. **KPI 색 규칙** — `Kpi color="profit"`=빨강(상승)·`"loss"`=파랑. 뒤집힘 없는지 신규 페이지 검수.
4. **데이터 없음 처리** — Dashboard 는 실 API만 표시(양호). 신규 페이지도 `EmptyState`/"데이터 없음" 강제.
5. **결제/구독 관리 화면 부재** — 출시용 신규 필요(§5.3).

---

## 4. 데스크톱 화면 인벤토리 (`alpha-desktop/src/`)

셸: `src/App.tsx`(TitleBar+InstanceTabBar+로그인/트레이딩 전환+모달/토스트/부팅). 상태 `src/store/useAppStore.ts`(zustand: screen/loginStep/instances/activeInstanceId/모달 플래그) + `useLayoutStore.ts`(mainTab/panels/그리드 영속). 실시간: `useBridgeWS`(키움 OCX 5001)·`useBackendWS`(백엔드 8000)·`useBridgePortfolio`(1s)·`useTickSimulator`(1Hz)·`useAutoTrader`(프론트 엔진)·`usePriceAlerts`(텔레그램)·`useInstanceHydrate`.

### 4.1 로그인 3단계 — `src/screens/LoginScreen.tsx`
| 단계 | 컴포넌트 | 역할 |
|---|---|---|
| 1 계정 로그인 | `components/login/Step1Login.tsx` | 계정 로그인 |
| 2 증권사 연동 | `components/login/Step2Broker.tsx` | 브로커 선택/연동(OCX/OpenAPI) |
| 3 계좌 설정 | `components/login/Step3AccountPwd.tsx` | 계좌 비밀번호 등 → main 진입 |
- 상단 α 로고 + 스텝 인디케이터(현재=빨강, 완료=녹색✓). 배경 빨강 그라데이션 블롭. 상태: `useAppStore.loginStep`. → 상태: 완성.

### 4.2 메인 트레이딩 — `src/screens/TradingScreen.tsx` (6 메인탭)
| 탭 | id | 렌더 컴포넌트 | 역할 | 자산군 분기 | 상태 |
|---|---|---|---|---|---|
| 통합 대시보드 | dashboard | `UnifiedDashboard.tsx` | 4 KPI(총자산/오늘수익/운영중/활성전략)+자산군 도넛(`AssetAllocationChart`)+인스턴스 테이블 | `brokerAssetClass`, 5종 `ASSET_LABEL` | 완성 |
| 실시간 매매 | trading | `RunningStatus`+`StockInfoBar`+`QuickActions`+상단 애드온(`AIRecommendations`/`CoinTicker`)+그리드(`OrderBook`/`ChartPanelRouter`/`OrderPanelRouter`/`FinancePanel`/`PortfolioPanel`)+`StatusBar` | 호가·차트·주문 워크스페이스(drag-resize `ColumnResizer`, 패널 토글 `useLayoutStore.panels`) | **Router로 자산군 분기**(§4.3) | 완성 |
| 예약 매매 | scheduled | `ScheduledStrategyPanel.tsx` | 등록폼+진행중+종료(사전동의 시스템트레이딩) | `ac = assetClass ?? brokerAssetClass`; entryType 4종 | 완성 |
| 전략매매 | strategy | `PortfolioPanel`+`StrategyPanel` | 전략 실행 목록+전략 패널 | — | 완성 |
| SNIPER 시그널 | sniper | `WildSniperPanel.tsx` | 코인 봇 상태/통계/포지션/거래(시그널만) | `isCrypto = ac==='crypto'||'futures'` | 완성 |
| 트레이닝 | training | `screens/TrainingSystem.tsx` | 트레이닝/학습 | — | 완성 |
- 상단 우측 "⚙ 레이아웃"→`LayoutModal`(패널/컬럼 프리셋). 모달: `StrategyModal`/`BacktestModal`/`LayoutModal`/`InstanceAddModal`/`CryptoExchangeModal`/`TelegramModal`.

### 4.3 자산군 라우팅(핵심) — `OrderPanelRouter.tsx` / `ChartPanelRouter.tsx`
우선순위: ① 활성 인스턴스 `assetClass`(없으면 `brokerAssetClass(brokerType)`) ② 종목코드 패턴(6자리→stock, `KRW-`/`/`/`*USDT`→crypto) ③ fallback stock. 매핑: `us_stock`→**주식 패널 재사용**, `spot`→**코인 패널 재사용**, `futures`→코인/선물. (`ChartPanelRouter` L31~40 동일 로직.) → 신규 자산군 UI 추가 시 이 두 Router 를 먼저 수정.

### 4.4 데스크톱 개선지시
1. 실시간 매매 그리드 패널 상태(`panels`)와 `LayoutModal` 프리셋 동기화 검수.
2. `useTickSimulator`(1Hz 데모 틱)와 실 브리지/백엔드 시세 우선순위 명확화(브리지>백엔드>시뮬).
3. OCX 브리지 미연결 시 안내 배너(현재 시뮬로 흐름 유지). 근거 `../OCX_COMMUNICATION_ANALYSIS_v1.md`.
4. 코인 거래소 연결 모달(`CryptoExchangeModal`) 5자산군 커버리지 확인.

---

## 5. 신규 화면 스펙(와이어 수준) — 출시 필수

> 위치·API·완료판정·검증커맨드 포함. 상세 작업은 `02_WORK_ORDERS.md`, 로드맵 `01_ROADMAP_30DAY.md` 참조.

### 5.1 전략 성과 대시보드 (모바일+어드민)
- **파일**: 모바일 신규 `app/strategy-performance.tsx`(또는 `scheduled.tsx` 상단 확장), 어드민 신규 `src/pages/StrategyPerformance.tsx`.
- **와이어**: 상단 히어로 KPI(누적수익률/승률/MDD/거래수) → 전략별 랭킹 테이블(전략명·자산군 배지·수익률·승률·거래수) → 자산군 필터 → 에쿼티 커브(`EquityCurveChart`/`RealtimeChart`) → 기간 토글(7/30/90일).
- **API**: `GET /api/strategies/scheduled/performance`(기존, `api.getScheduledPerformance`), 자산군/기간 파라미터 확장 필요.
- **토큰/컴포넌트**: 모바일 `StatCard`/`Badge`/`Card`+`EquityCurveChart`; 어드민 `Kpi`/`Card`/`AssetClassBadge`.
- **완료판정**: 실 API 값 표시, 자산군 필터 동작, 데이터 없을 때 `EmptyState`, 색규칙(수익=빨강).
- **검증**: 모바일 `npx tsc --noEmit` + 실기기 렌더; 어드민 `npm run build` + `/strategy-performance` 라우트.

### 5.2 분할매매 설정 화면 (모바일)
> 구버전 잔여 전략 이식(분할매수 bsec/bcnt·분할매도 ssec/scnt 시간분할). 현재 `system.tsx` 에 필드만 있고 저장이 로컬 고립.
- **파일**: `app/scheduled-new.tsx` 내 "고급 전략" 섹션에 **분할매수/분할매도 카드 추가**(권장, 동의 흐름 재사용) 또는 신규 `app/split-trade-config.tsx`.
- **와이어**: [분할매수] 토글 → 횟수(bcnt)·간격초(bsec) → [분할매도] 토글 → 횟수(scnt)·간격초(ssec) → 시각화(체결 스케줄 미리보기).
- **API**: `api.createScheduled` body 확장(`split_buy_n`/`split_buy_interval_sec`/`split_sell_n`/`split_sell_interval_sec`). 백엔드 `scheduled_strategy_engine` 실행 로직 추가 필요(WORK_ORDER).
- **자산군 분기**: stock 위주(코인은 거래소 최소주문 고려). `assetClass` 기반 단위/한도.
- **토큰**: `scheduled-new` 기존 스위치/입력 패턴 재사용, Colors 토큰.
- **완료판정**: 등록→백엔드 영속→엔진이 N회 분할 체결. 미리보기 스케줄 정확.
- **검증**: `python e2e_advanced_strategy.py`(분할 케이스 추가), `npx tsc --noEmit`.

### 5.3 결제/구독 화면 (모바일+어드민+홈페이지)
> 출시 blocker. PG=토스페이먼츠/세틀뱅크. 라이선스 등급 = `my-license`/UnifiedMembers 등급(trial/gold/platinum/diamond)과 연동.
- **모바일 파일**: `app/subscribe.tsx`(플랜 카드 3~4종 + 결제 CTA) + `app/my-license.tsx` 확장(현재 구독/갱신 버튼).
- **와이어(모바일)**: 플랜 카드(등급·가격·한도·기능 리스트, 추천 뱃지) → [구독하기] `PrimaryButton variant="primary"` → PG 웹뷰/딥링크 → 완료 → 라이선스 갱신 반영. 상단 현재 등급 `Badge`.
- **어드민 파일**: 신규 `src/pages/BillingManage.tsx`(결제이력/구독상태/환불/수동연장). UnifiedMembers 결제이력과 통합.
- **API(신규 설계)**: `POST /api/billing/checkout`(플랜→PG 세션) · webhook `POST /api/billing/webhook`(승인→라이선스 발급) · `GET /api/billing/subscriptions`(어드민). 결제봇 `payment-bot/` 참고.
- **토큰**: 모바일 `Card variant="elevated"`+`StatCard`+`PrimaryButton`(추천 플랜 `Elevation.brand`); 어드민 `Card`/`Kpi`/`Button variant="success/danger"`.
- **법적**: 자동결제 사전동의·약관·환불정책 명시(가입 약관 흐름 `signup.tsx` 확장).
- **완료판정**: 테스트 결제 승인→webhook→라이선스 등급 상승→앱 기능 언락. 어드민에서 이력 확인.
- **검증**: PG 샌드박스 결제 1건 E2E, 어드민 `/billing` 표시, 라이선스 API 반영.

### 5.4 추가 진입지표 UI (MACD/이동평균 교차/볼린저) — `scheduled-new`
- **파일**: `app/scheduled-new.tsx` `entryType` 확장(현재 price_below/above/rsi_below/market → `macd_cross`/`ma_cross`/`bollinger` 추가). 백엔드 `indicators.py`(rsi/macd/ema 존재)와 정합.
- **와이어**: 진입조건 셀렉터에 지표 옵션 + 파라미터 입력(MACD 기간, MA 단·장기, 볼린저 σ).
- **완료판정**: 등록 body 에 지표 파라미터 전달, 엔진 평가, 미리보기 지원.
- **검증**: `e2e_advanced_strategy.py` 지표 케이스.

---

## 6. 상태 요약 (한눈에)

| 앱 | 완성 | 부분(데모/미연결) | 신규 필요 |
|---|---|---|---|
| 모바일 | 예약매매(목록/등록)·인스턴스·SNIPER·주문·포트폴리오·페이퍼·AI(브리핑/코파일럿/연구/자동화)·감사·라이선스·알림·온보딩·로그인 | 홈(데모지수)·시스템(로컬고립·DropTrigger)·계좌(데모탭)·정보(하드코딩)·시세(데모호가)·crypto-home(하드코딩색) | 전략성과·분할매매·결제/구독·추가지표 |
| 어드민웹 | 대시보드·회원(통합/체험/라이선스/만료/이탈)·운영(전략/코인/인스턴스/스나이퍼/예약/자산군/리스크)·감사(예약/실주문/KIS)·분석(수익/접속)·홈페이지·소셜·CS | (신규 페이지도 EmptyState 강제 필요) | 결제/구독 관리 · Sidebar.tsx 제거 |
| 데스크톱 | 로그인3단계·통합대시보드·실시간매매(자산군 Router)·예약매매·전략매매·SNIPER·트레이닝 | 시세 시뮬레이터/브리지 우선순위·OCX 미연결 배너 | (모바일/어드민 신규와 병행) |

---

## 7. 이 문서로 작업 시작하는 법

1. 오늘 할 화면을 §2/§3/§4 표에서 고르고 "파일경로"를 연다.
2. "현재 상태"가 **부분/데모**면 "개선지시"의 API를 `src/api/client.ts`(모바일)/`src/lib/api.ts`(어드민)/`src/api/backend.ts`(데스크톱)에서 찾아 연결.
3. UI는 §1 토큰·컴포넌트만 사용(신규 hex 금지). 트레이딩 방향색 고정.
4. 신규 화면은 §5 와이어 → `02_WORK_ORDERS.md` 상세 → `04_TRADING_ENV.md`(실주문/자산군) 순으로 확장.
5. 편집 후: 모바일 `cd alpha-mobile && npx tsc --noEmit`, 어드민 `cd alpha-admin-web && npm run build`, 데스크톱 `cd alpha-desktop && npm run build`. 자산군 전체 로직은 `alpha-backend && python e2e_advanced_strategy.py`.
6. 검증 전 renewal→main 머지/배포 금지(라이브 v19 자동배포).
