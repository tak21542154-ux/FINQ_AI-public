import { create } from 'zustand'
// 「어느 화면·창에서 막히는지」를 남긴다. ★열 때만 센다 — 닫는 것은 이동이 아니다★
// 값은 `lib/appTrackPath` 가 정한다(고객의 것은 안 나간다). 실패는 안 던진다.
import { trackScreen } from '../lib/appTrack'
import { persist } from 'zustand/middleware'
import type { AppScreen, LoginStep, Stock, OrderBook, Position, Order, StrategyConfig, TradingInstance, UnifiedDashboard } from '../types'
import type { MarketplaceStrategyPayload, PaperMarket } from '../api/backend'
import type { BridgeBalanceTotals, BridgeMarketSession, BridgeServerKind } from '../lib/bridgeBalance'
import type { BalanceUnloadedReason } from '../lib/balanceSummaryState'
import type { ExecutionsUnloadedReason } from '../lib/profitSummaryState'
import { pickAccountStampTarget } from '../lib/bridgeAccountStamp'
import type { CoinHeadPriceMemo } from '../lib/coinHeadFallbackPrice'
import { shouldRestoreMainScreen } from '../lib/sessionRestore'

interface AppStore {
  // Navigation
  screen: AppScreen
  loginStep: LoginStep
  setScreen: (s: AppScreen) => void
  setLoginStep: (s: LoginStep) => void

  /**
   * 오류 화면이 부른 「고객 게시판」을 **로그인 화면이 들고 있는 중**인지
   * (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ).
   *
   * ★왜 스토어까지 왔나★ 쪽지(`lib/supportOpenRequest`)는 누른 시각부터 **3분**인데,
   *   다시 뜬 앱이 로그인 화면이면 매매 화면까지 로그인→가입→증권사 연동→계좌 설정이
   *   남아 있어 그 시계가 먼저 끝난다. 그래서 `LoginScreen` 이 쪽지를 **집어 들고**
   *   있다가 `setScreen('main')` 직전에 다시 놓는다 — 시계는 마지막 한 걸음에만 흐른다.
   *   그 「들고 있다」를 `useState` 로 두면 StrictMode 의 이중 마운트에서 두 번째
   *   effect 가 이미 지워진 쪽지를 집어 **false 로 덮어쓴다**(`main.tsx` 는
   *   `<React.StrictMode>` 다). 세션 만료로 로그인 화면이 다시 떠도 들고 있던 것을
   *   잃지 않아야 하는 것도 같은 이유다.
   * ⚠️ 영속하지 않는다 — `partialize` 는 순서·즐겨찾기만 담는다. 다음 실행에 되살아나면
   *   고객이 안 부른 게시판이 튀어나온다.
   */
  supportBoardPending: boolean
  setSupportBoardPending: (v: boolean) => void

  /**
   * 「오늘의 매매 시작」 창을 **지금** 열어 달라는 요청 횟수 (조각 ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ¹ᐟᐟᵍ″).
   *
   * ★왜 스토어까지 왔나★ 동의 게이트에 막힌 곳(`AIRecommendations` · `StrategyForm`)과
   *   동의를 받는 창(`DailyLaunchModal`)은 형제도 부모자식도 아니다. 막는 쪽은 종전에
   *   「프로그램 시작 시 동의 후 진행하세요」라고만 했는데, `8aa88cbf2` 뒤로 창은 스스로
   *   오되 **최대 60초** 걸린다(가려지면 멈추는 1분 타이머). 그 사이 고객은 창도 없이
   *   거절만 받는다 — 막은 그 자리에서 창을 부를 통로가 필요하다.
   * ★값이 아니라 «횟수» 다★ `true/false` 로 두면 창을 닫은 뒤 되돌려 놓는 일이 남고,
   *   그 되돌림을 빠뜨리면 창이 다시 안 열린다. 늘어나기만 하는 수는 되돌릴 것이 없다
   *   (`consentEpoch`·`useFocusEpoch` 와 같은 꼴).
   * ⚠️ 영속하지 않는다 — `partialize` 는 순서·즐겨찾기만 담는다. 다음 실행에 옛 요청이
   *   되살아나면 이미 동의한 날에도 창이 뜬다.
   */
  dailyConsentAskEpoch: number
  askDailyConsent: () => void

  // Trading state
  isRunning: boolean
  setRunning: (v: boolean) => void

  // Selected stock
  selectedStock: Stock | null
  /**
   * `selectedStock.price` 가 **서버가 그 숫자에 대해 직접 말해 준** 값일 때 그 출처
   * (`StockOrderbook.price_source` — 예: `'fdr_daily'`). 그 밖에는 `null`.
   *
   * ★왜 칸을 따로 두나(백로그 ᵒᵇᵏ-c¹ᶜ²ᵃ¹)★ 이 자리의 숫자는 출처가 하나가 아니다 —
   * 멀티호가 셀을 더블클릭하면 **그 셀이 방금 「마지막 시세 · 일봉 종가」라고 경고한
   * 바로 그 REST `current_price`** 가 그대로 들어오고(`MultiOrderbook.tsx`),
   * 브리지 WS 체결가(`useBridgeWS.handleQuote`)·백엔드 WS 도 같은 자리를 덮는다.
   * 숫자만 봐서는 둘을 가를 수 없어, 넓은 호가창은 서버가 해 준 말을 붙이지 못했다.
   *
   * ★덮으면 반드시 지워진다★ `setSelectedStock` 의 출처 인자는 **기본값이 `null`** 이라
   * 그냥 부르는 쪽(= WS 갈래 전부)은 이 칸을 비운다. 안 그러면 지난 회의 서술이
   * 새 숫자에 붙어 거짓이 된다(§178).
   */
  selectedStockPriceSource: string | null
  /**
   * `priceSource` 는 **넘기는 그 `price` 에 대한** 서버의 서술일 때만 준다.
   * 다른 데서 온 숫자에 붙이면 사실이 아니다(§178).
   */
  setSelectedStock: (s: Stock | null, priceSource?: string | null) => void

  /**
   * 매매화면 머리 바(`StockInfoBar`)가 폴링으로 받아 둔 **코인 현재가**.
   * 종목·통화와 함께 든다(`lib/coinHeadFallbackPrice`).
   *
   * ★왜 `selectedStock.price` 에 안 넣나★ 그 칸을 채우면 `orderPriceSeed` 가
   * 지정가 칸을 **자동으로** 채운다 — 표시를 고치자고 고객이 치지도 않은 숫자를
   * 주문 폼에 미리 박아 넣지 않는다(`lib/coinHeadQuote.ts` 가 정한 결정 그대로).
   * 이 칸은 고객이 **직접 누른** 컨트롤(% · ▲▼)의 기준으로만 쓰인다.
   *
   * ★종목이 바뀌거나 시세를 못 받으면 `null` 로 지운다★ 안 지우면 새 코인 아래에
   * 이전 코인 가격이 기준으로 남는다(§178).
   * ⚠️ 영속하지 않는다 — 다음 실행에 되살아나면 지난 회의 시세가 기준이 된다.
   */
  coinHeadPrice: CoinHeadPriceMemo | null
  setCoinHeadPrice: (m: CoinHeadPriceMemo | null) => void

  // 호가창 클릭 → 전략매매 진입가 프리필 (호가를 찍으면 전략폼 진입가에 반영)
  //   null = 미클릭. 폼이 소비한 뒤에도 값은 남겨두어 재렌더/탭전환에도 프리필 유지.
  strategyEntryPrice: number | null
  setStrategyEntryPrice: (p: number | null) => void

  // Phase C1 — 전략마켓 템플릿 '복제' → 전략폼(StrategyForm) 프리필 통로.
  //   마켓 상세에서 복제 시 payload 를 넣으면 StrategyForm 이 마운트/변경 시 1회
  //   폼 초기값으로 주입하고 소비(null). 등록은 여전히 사용자가 직접 [등록]으로만.
  pendingStrategyTemplate: MarketplaceStrategyPayload | null
  setPendingStrategyTemplate: (t: MarketplaceStrategyPayload | null) => void

  // Phase C3 — 커뮤니티 알림 토스트('내 글에 새 댓글') 클릭 → 해당 글 상세 열기 통로.
  //   InstanceTabBar 가 값을 보고 패널을 열고, CommunityPanel 이 상세를 연 뒤 1회 소비(null).
  pendingCommunityPostId: number | null
  setPendingCommunityPostId: (id: number | null) => void

  // Order book
  orderBook: OrderBook
  setOrderBook: (o: OrderBook) => void

  // Portfolio
  positions: Position[]
  setPositions: (p: Position[]) => void
  // 브리지가 잔고를 **한 번이라도 돌려준 적이 있는지**. `positions: []` 만으로는
  // '미연결' 과 '보유 종목 없음' 이 구분되지 않아 요약에 가짜 0 이 찍힌다(§178).
  positionsLoaded: boolean
  // 잔고를 못 읽었을 때 **그 사정**. `/balance` 는 미실행(요청 실패)·키움 미로그인
  // (`ok:false`)·응답 대기(`ok:true` + 빈 캐시)를 다른 응답으로 구분해 주는데,
  // 예전에는 화면이 셋 다 같은 말을 했다. 사정을 모르면 null.
  balanceUnloadedReason: BalanceUnloadedReason | null
  setBalanceUnloadedReason: (r: BalanceUnloadedReason | null) => void
  // ★체결내역을 못 읽었을 때 **그 사정**(조각 `ᵈʳᵛ-ᵉˣᵉᶜʳˢⁿ`)★ `/executions` 는
  // `/balance` 와 **다른 TR**(opt10076)이라 사정도 따로 온다 — 잔고는 보이는데
  // 체결내역만 안 오는 회가 실제로 있다. 종전에는 그 폴링이 실패를 `catch {}` 로
  // 통째로 버려서, 수익현황·체결·미체결 세 자리가 사정을 모르는 한 마디
  // (「키움 브리지 연결을 확인해주세요」)만 했다. 사정을 모르면 null.
  executionsUnloadedReason: ExecutionsUnloadedReason | null
  setExecutionsUnloadedReason: (r: ExecutionsUnloadedReason | null) => void
  // 마지막으로 **성공해서 잔고를 받은** 시각(ms). 브리지가 끊기면 여기서 멈추고,
  // 화면은 그 시각을 '몇 시 몇 분 기준' 으로 함께 낸다(`dataFreshness`).
  positionsUpdatedAt: number | null
  // 증권사(브리지)가 계산해 준 계좌 합계 — 총매입/총평가/총손익/총수익률.
  // 우리가 보유 목록으로 다시 더하면 수수료·세금이 빠진다. 없으면 null.
  balanceTotals: BridgeBalanceTotals | null
  setBalanceTotals: (t: BridgeBalanceTotals | null) => void
  // 브리지가 **지금 로그인해 있는 키움 계좌번호**(`/balance` 응답의 `account_no`).
  // 키움 인스턴스가 둘 이상일 때 `positions` 가 어느 계좌 것인지 가르는 데만 쓴다.
  // ⚠️ 영속하지 않는다 — `partialize` 는 순서·즐겨찾기만 담는다.
  bridgeAccountNo: string | null
  setBridgeAccountNo: (a: string | null) => void
  orders: Order[]
  /** 체결내역(`/executions`)을 한 번이라도 읽었는지 — `[]` 가 '못 읽음'인지 '없음'인지 가른다. */
  ordersLoaded: boolean
  /** 마지막으로 성공해서 체결내역을 받은 시각(ms). 못 받았으면 null. */
  ordersUpdatedAt: number | null
  /**
   * 증권사가 「다음 페이지가 남았다」고 했는지(`/executions` 응답의 `has_more`).
   * `null` 은 **모른다** — 아직 못 받았거나 구버전 브리지가 이 값을 안 준다.
   * ★`setOrders` 와 따로 둔다★ 실시간 체잔(`useBridgeWS`)도 `setOrders` 를 부르는데
   * 그쪽은 페이지를 모른다. 같이 묶으면 통보 한 건에 이 사실이 지워진다.
   */
  ordersHasMore: boolean | null
  setOrdersHasMore: (v: boolean | null) => void
  setOrders: (o: Order[]) => void
  deposit: number
  /**
   * 예수금을 브리지에서 **한 번이라도 받은 적이 있는가**(조각 ㋿¹⁹⁵ᶠ′³ᵃ).
   * `deposit` 초기값이 `0` 이라, 이 플래그가 없으면 「아직 못 읽었다」와 「정말 0원」이
   * 같은 숫자다 — 주문패널이 그대로 그리면 브리지가 안 붙은 고객에게 「매수가능 0원」이
   * 사실처럼 찍힌다(§178 · `positionsLoaded` 와 같은 이유).
   */
  depositLoaded: boolean
  /**
   * `deposit` 이 어느 칸에서 온 값인지 브리지가 밝힌 이름표(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹).
   * `null` = 브리지가 안 밝혔다(옛 브리지 — 그 자리엔 계좌 총액이 온다). 판정은
   * `lib/depositFieldTrust` 한 벌이 한다.
   */
  depositField: string | null
  /**
   * `deposit` 을 마지막으로 **실제로 받은** 시각(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗″).
   * ★`depositLoaded` 로는 부족하다★ 그 플래그는 한 번 true 가 되면 영영 true 라
   * 「방금 읽은 값」과 「몇 분 전에 읽고 그 뒤 응답에는 칸이 없던 값」이 화면에서
   * 같아 보인다. 값을 지우지 않으면서 **언제 기준인지**를 말하려면 시각이 필요하다
   * (`positionsUpdatedAt` 과 같은 이유·같은 모양).
   */
  depositUpdatedAt: number | null
  setDeposit: (n: number, field?: string | null) => void
  /**
   * 브리지가 밝힌 **장 마감 단락 여부**(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴).
   * 장이 마감되면 브리지는 `opw00001`(예수금)·`opw00018`(잔고) TR 을 **아예 내보내지
   * 않고**(`bridge_server.py:615`) 캐시를 `ok: True` 로 그대로 돌려준다 — 그래서 화면의
   * 예수금은 장중 마지막 값에서 얼어붙는데 `deposit_missing` 조차 뜨지 않는다.
   * ★`null` = 모른다★ 이 표식을 안 싣는 옛 브리지가 고객 PC 에 섞여 돈다(자동 업데이트
   * 없음). `false` 로 채우면 「장중이다」라고 단정하는 것이 된다 — 읽는 쪽은 `true` 일
   * 때만 말한다.
   */
  bridgeMarketClosed: boolean | null
  setBridgeMarketClosed: (v: boolean | null) => void

  /**
   * 브리지가 밝힌 **장 구간**(FID 215 — `'pre_open' | 'open' | 'closed'`).
   *
   * ★위 `bridgeMarketClosed` 로는 「개장 전」을 가릴 수 없다★ 저건 브리지가 실시간성
   * TR 을 단락했는지의 스위치라 장종료·장마감에서만 켜진다. 개장 전에는 TR 이 그대로
   * 나가 `false` 인데, 돌아오는 값은 **직전 정규장이 남긴 것**이다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ).
   * ★`null` = 모른다★ 이 값을 안 싣는 옛 브리지가 고객 PC 에 섞여 돈다.
   */
  bridgeMarketSession: BridgeMarketSession
  setBridgeMarketSession: (v: BridgeMarketSession) => void

  /**
   * 브리지가 밝힌 **서버 종류**(`'mock' | 'real'`) — 지금 키움 모의투자에 로그인해
   * 있는지 실서버인지(조각 ⓐ-3ᵖ³⁸ᵈ).
   *
   * ★왜 스토어에 두나★ 「체결」 표가 그리는 것은 브리지 국내주식 장부 한 벌인데,
   * 그 장부가 어느 서버의 것인지 말할 근거가 앱 어디에도 없었다. 값은 `/balance`
   * 폴링이 실어 온다 — 새 요청 0건.
   * ★`null` = 모른다★ 이 값을 안 싣는 옛 브리지가 고객 PC 에 섞여 돈다(자동 업데이트
   * 없음). 읽는 쪽은 그때 아무 말도 하지 않는다.
   */
  bridgeServerKind: BridgeServerKind
  setBridgeServerKind: (v: BridgeServerKind) => void

  /**
   * 로그인한 키움 아이디에 딸린 **계좌 목록 전부**(브리지 `/health` 의 `accounts`).
   *
   * ★왜 스토어에 두나 — 실측(조각 ᵃ²′²)★ 브리지는 그 목록에서 한 계좌만 골라
   * 로그인하고(`bridge_server.py:334`), `/balance` 가 주는 보유·`bridgeAccountNo`
   * 는 **그 한 계좌의 것**이다. 계좌를 둘 이상 들고 있는 고객은 나머지 계좌 보유가
   * 조건검색 「내 보유종목」에서 조용히 빠지는데, 화면에 그 근거가 0건이었다.
   * ★`null` = 모른다★ `/health` 에 배열이 없거나 브리지에 못 닿은 회다. 읽는 쪽은
   * 그때 아무 말도 하지 않는다 — 「계좌가 하나뿐」과 「못 읽었다」는 다른 말이다.
   */
  bridgeAccounts: string[] | null
  setBridgeAccounts: (v: string[] | null) => void

  // Strategy modal
  showStrategyModal: boolean
  setShowStrategyModal: (v: boolean) => void
  strategyConfig: StrategyConfig

  // 증권사 추가 결제 모달 (메인 '+' → 상품추가 결제화면 → 결제 완료 시 연동창)
  showPaymentModal: boolean
  setShowPaymentModal: (v: boolean) => void

  // 마이페이지 모달 — 타이틀바 [👤 마이페이지] 가 여는 그 창.
  // ★store 로 올린 이유(조각 ᵈʳᵛ-n²)★ 온보딩 체크리스트의 「텔레그램 알림 연동」이
  //   실제로 그 자리를 열 수 있어야 한다. 종전에는 `TitleBar` 안의 지역 상태라
  //   바깥에서 열 길이 없었고, 그 단계의 이동 버튼은 매매 탭으로만 갔다.
  showMyPage: boolean
  setShowMyPage: (v: boolean) => void

  // 「🔑 내 라이선스」 창 — 타이틀바의 만료일 배지가 여는 그 창.
  // ★store 로 올린 이유(조각 ᵈʳᵛ-h⁴ᵐ⁶²ᵉ¹⑴)★ PC 에서 「그래서 어디서 어떻게 사나」를
  //   말하는 자리는 이 창이다(`MyLicenseModal:275` 의 `licensePurchaseGuide`).
  //   그런데 「실전 전환 준비」의 라이선스 줄은 「갱신 후 …」라고만 적고 이 창을
  //   열 길이 없었다 — 종전에는 `TitleBar` 안의 지역 상태라 바깥에서 못 열었다.
  //   위 `showMyPage` 를 올린 것과 같은 까닭이다.
  showMyLicense: boolean
  setShowMyLicense: (v: boolean) => void

  // Backtest modal
  showBacktestModal: boolean
  setShowBacktestModal: (v: boolean) => void

  // Active tabs
  orderTab: 'normal' | 'strategy'
  setOrderTab: (t: 'normal' | 'strategy') => void
  infoTab: 'finance' | 'news' | 'disclosure' | 'memo'
  setInfoTab: (t: 'finance' | 'news' | 'disclosure' | 'memo') => void
  portfolioTab: 'balance' | 'filled' | 'pending' | 'strategy' | 'watchlist' | 'profit' | 'trend'
  setPortfolioTab: (t: 'balance' | 'filled' | 'pending' | 'strategy' | 'watchlist' | 'profit' | 'trend') => void

  /**
   * 모의투자가 지금 보고 있는 자산군(2026-11-02, Phase 2) — `PaperTradingPanel`과
   * `PortfolioPanel`(모의투자 모드)이 **같은 값**을 보게 하려고 스토어로 올렸다.
   * 종전에는 `PaperTradingPanel` 혼자 `useState` 로 들고 있어서, 포트폴리오 패널이
   * 모의투자의 잔고/체결/전략을 보여줄 방법이 없었다(어느 자산군을 조회할지 모른다).
   * ⚠️ 영속하지 않는다 — 재시작하면 인스턴스 자산군을 다시 따라간다
   * (`PaperTradingPanel` 의 `paperMarketFromInstance` 효과, `partialize` 밖).
   */
  paperMarket: PaperMarket
  setPaperMarket: (m: PaperMarket) => void

  // 멀티 인스턴스
  instances: TradingInstance[]
  // 인스턴스 목록을 백엔드에서 **한 번이라도 받아 본 적이 있는지**. `instances: []`
  // 만으로는 '아직 못 읽었다'(미로그인·백엔드 미가동)와 '연결된 계좌가 없다'가
  // 구분되지 않아, 화면이 '가동 0' 을 집계 결과처럼 말한다(§178 — `positionsLoaded` 와 같은 이유).
  instancesLoaded: boolean
  // 계좌 목록을 **읽으려다 실패했을 때** 그 사유(사람이 읽을 한 줄). 성공하면 지운다.
  //   ★`instancesLoaded: false` 하나로는 「아직 안 읽었다」와 「읽다 실패했다」가
  //   구분되지 않는다★ 부팅 직후 몇 초와, 서버를 못 만나 목록이 영영 안 오는 것은
  //   고객에게 전혀 다른 일이다. 전자는 기다리면 되고 후자는 **계좌 상태를 모른 채로**
  //   전략을 켜게 된다(`lib/singleResumeWhileStopped`). 폰은 이미 이 사유를
  //   `instsError` 로 들고 있었는데(`scheduled.tsx`), PC 는 부팅 토스트에만 싣고
  //   흘려 버려서 클릭 시점에 물어볼 데가 없었다(2026-09-17 · BACKLOG ˢʳˢ-c¹).
  instancesLoadError: string | null
  /** 목록 조회가 재시도를 다 쓰고도 실패했을 때 사유를 남긴다(성공 시 자동으로 지워짐). */
  setInstancesLoadError: (reason: string | null) => void
  activeInstanceId: string | null
  showInstanceAddModal: boolean
  unifiedDashboard: UnifiedDashboard | null
  // 사용자 지정 탭 순서(인스턴스 id 배열) — 드래그 정렬 결과를 영속.
  //   실데이터 instances 는 재시작마다 백엔드에서 다시 채워지므로, '순서'만 id 로 보존한다.
  instanceOrder: string[]
  // 즐겨찾기 인스턴스 id 목록 — 렌더 시 맨 왼쪽으로. persist 직렬화를 위해 배열로 저장(Set 아님).
  favoriteInstanceIds: string[]
  /**
   * 계좌 id → 거래소 잔고(`crypto-balance`)를 **성공해서 읽은** 시각(ms).
   *
   * 왜 인스턴스 줄이 아니라 여기 있나(2026-09-12 조각 ᵃ²ᵇ¹ᵇ):
   * `applyCoinBalanceOutcomes` 는 **바뀐 것이 없으면 같은 배열 참조**를 돌려주고, 부르는
   * 쪽은 그때 `setInstances` 를 통째로 건너뛴다 — 30초마다 매매 화면 전체를 다시 그리지
   * 않으려는 장치다(저사양 PC). 시각을 그 줄에 얹으면 값이 안 변한 회차마다 참조가
   * 바뀌어 그 장치가 무력해진다. 그래서 **따로 담고**, 이 시각이 필요한 화면만 구독한다.
   * ⚠️ 영속하지 않는다 — `partialize` 는 순서·즐겨찾기만 담는다. 금액도 재시작하면
   * 0 에서 다시 시작하므로, 지난 실행의 시각이 되살아나면 없는 금액의 나이를 말하게 된다.
   */
  coinBalanceReadAt: Record<string, number>
  /** 이 회차에 읽어 낸 계좌들의 시각을 찍는다. 빈 목록이면 아무것도 하지 않는다. */
  markCoinBalanceRead: (ids: string[], at: number) => void
  /**
   * 계좌 id → 백엔드 스냅샷(WS `instance_sync`)으로 **평가금액을 실제로 받은** 시각(ms).
   *
   * 왜 위 `coinBalanceReadAt` 과 «따로» 담나(2026-09-12 조각 ᵃ²ᵇ¹ᵇ²):
   * 주식 계좌의 금액은 거래소 잔고 갈래(`crypto-balance`)를 **한 번도 타지 않는다** —
   * 백엔드 `instance_sync_engine` 이 밀어 주는 스냅샷으로만 들어온다. 그래서 「언제 읽은
   * 값인가」를 말하려면 도착 시각을 적는 칸이 하나 더 있어야 한다(`assetSynced` 는 한 번
   * 켜지면 영영 true 라 나이를 못 센다).
   * ★한 맵에 섞지 않는다★ 섞으면 코인 계좌가 스냅샷을 받을 때마다 「방금 읽었다」가 되어,
   * 거래소에 다시 묻지 않은 값의 나이를 스냅샷 도착 시각이 덮어 버린다 — 직전 조각이
   * 만든 판정이 그 순간 무력해진다. 갈래가 다르면 나이도 따로 센다.
   * ⚠️ 영속하지 않는다 — 이유는 위 `coinBalanceReadAt` 과 같다.
   */
  instanceSyncAt: Record<string, number>
  /** 스냅샷으로 평가금액을 실제로 받은 계좌 하나의 시각을 찍는다. */
  markInstanceSynced: (id: string, at: number) => void
  setInstances: (instances: TradingInstance[]) => void
  setActiveInstance: (id: string) => void
  addInstance: (inst: TradingInstance) => void
  removeInstance: (id: string) => void
  updateInstanceStatus: (id: string, status: TradingInstance['status']) => void
  setShowInstanceAddModal: (v: boolean) => void
  recomputeDashboard: () => void
  // 드래그 정렬 — fromId 탭을 toId 탭 위치로 이동(사이 삽입). 순서를 instanceOrder 에 영속.
  reorderInstances: (fromId: string, toId: string) => void
  // 즐겨찾기 토글 — on 이면 맨 왼쪽 그룹. favoriteInstanceIds 에 영속.
  toggleFavorite: (id: string) => void
}

// 정직 원칙 — 미연결 상태에서 가짜 시세/잔고를 노출하지 않는다.
// 초기값은 전부 빈 상태(null/빈배열)이며, 실데이터(브릿지 WS·백엔드 WS·포트폴리오 폴링)가
// 도착했을 때만 setter 를 통해 채워진다.
const EMPTY_ORDERBOOK: OrderBook = { askPrices: [], bidPrices: [] }

// 부팅 시 첫 화면 — 토큰이 있고(`alpha_token`) ⑴ 같은 실행에서 이미 로그인해
// 있었거나(새로고침 — `alpha_session_active`, `api/backend.ts:setAuthToken`) ⑵ "자동
// 로그인" 을 켜고 로그인했으면(`alpha_auto_login`, `components/login/Step1Login.tsx`)
// 로그인 화면을 건너뛴다. 저장소가 막힌 PC 는 추측하지 않고 로그인부터 보여준다
// (판단 자체는 `lib/sessionRestore` — 2026-11-02 실사용 버그 수정).
function bootScreen(): AppScreen {
  if (typeof window === 'undefined') return 'login'
  try {
    const restore = shouldRestoreMainScreen({
      hasToken: !!window.localStorage.getItem('alpha_token'),
      sessionActive: window.sessionStorage.getItem('alpha_session_active') === '1',
      autoLogin: window.localStorage.getItem('alpha_auto_login') === '1',
    })
    return restore ? 'main' : 'login'
  } catch {
    return 'login'
  }
}

export const useAppStore = create<AppStore>()(
  persist(
    (set) => ({
  screen: bootScreen(),
  loginStep: 1,
  setScreen: (screen) => { trackScreen(screen); set({ screen }) },
  setLoginStep: (loginStep) => set({ loginStep }),

  supportBoardPending: false,
  setSupportBoardPending: (supportBoardPending) => set({ supportBoardPending }),

  dailyConsentAskEpoch: 0,
  askDailyConsent: () => set((s) => ({ dailyConsentAskEpoch: s.dailyConsentAskEpoch + 1 })),

  isRunning: false,
  setRunning: (isRunning) => set({ isRunning }),

  selectedStock: null,
  selectedStockPriceSource: null,
  setSelectedStock: (selectedStock, priceSource = null) =>
    set((s) => ({
      selectedStock,
      selectedStockPriceSource: priceSource ?? null,
      // 종목이 바뀌면 지난 종목의 호가를 지운다(같은 코드로 다시 부르는 WS 틱 갈래는
      // 그대로 둔다) — 호출부마다 손으로 지우게 하면 빠뜨리는 자리가 생긴다
      // (AIRecommendations·MultiOrderbook·PortfolioPanel·ThemePanel·WChartPanel 다섯 곳이
      // 그랬다 — `StockInfoBar` 만 직접 비웠다).
      orderBook: s.selectedStock?.code !== selectedStock?.code ? EMPTY_ORDERBOOK : s.orderBook,
    })),
  coinHeadPrice: null,
  setCoinHeadPrice: (coinHeadPrice) => set({ coinHeadPrice }),

  strategyEntryPrice: null,
  setStrategyEntryPrice: (strategyEntryPrice) => set({ strategyEntryPrice }),

  pendingStrategyTemplate: null,
  setPendingStrategyTemplate: (pendingStrategyTemplate) => set({ pendingStrategyTemplate }),

  pendingCommunityPostId: null,
  setPendingCommunityPostId: (pendingCommunityPostId) => set({ pendingCommunityPostId }),

  orderBook: EMPTY_ORDERBOOK,
  setOrderBook: (orderBook) => set({ orderBook }),

  positions: [],
  positionsLoaded: false,
  balanceUnloadedReason: null,
  setBalanceUnloadedReason: (balanceUnloadedReason) => set({ balanceUnloadedReason }),
  executionsUnloadedReason: null,
  setExecutionsUnloadedReason: (executionsUnloadedReason) => set({ executionsUnloadedReason }),
  positionsUpdatedAt: null,
  setPositions: (positions) =>
    set({ positions, positionsLoaded: true, positionsUpdatedAt: Date.now() }),
  balanceTotals: null,
  setBalanceTotals: (balanceTotals) => set({ balanceTotals }),
  bridgeAccountNo: null,
  // ★번호를 받는 김에 «계좌번호가 빈 유일한 키움 인스턴스» 에 채워 넣는다★
  //   (2026-09-04 조각 ㋿¹²⁴ — BACKLOG 의 ㋿¹²³′) 데스크톱의 계좌 추가 화면은
  //   계좌번호를 아예 받지 않아(`InstanceAddModal` — 회장님 지시로 입력칸 제거),
  //   고객 화면 여섯 곳이 「등록 계좌: 키움증권 (-)」 로 남았다. 조건검색 등록
  //   확인창까지 그래서, **주문을 등록하기 전에 어느 계좌로 나가는지 확인할 수
  //   없었다.** 판정은 순수 함수로 떼어 뒀고(`pickAccountStampTarget`), 모르면
  //   안 채운다 — 짐작한 계좌번호를 확인 창에 띄우는 것은 비워 두는 것보다 나쁘다.
  //   ★1초 폴링이 리렌더를 만들지 않는다★ 한 번 채우면 조건 ③ 에 걸려 그다음부터
  //   `null` 이라 `instances` 를 새 배열로 갈아치우지 않는다.
  setBridgeAccountNo: (bridgeAccountNo) =>
    set((state) => {
      const target = pickAccountStampTarget(state.instances, bridgeAccountNo)
      if (!target || typeof bridgeAccountNo !== 'string') return { bridgeAccountNo }
      // 원문 그대로 담는다 — 화면에 찍히는 값은 증권사가 준 표기다(하이픈 포함 가능).
      return {
        bridgeAccountNo,
        instances: state.instances.map((i) =>
          i.id === target.id ? { ...i, accountNo: bridgeAccountNo } : i,
        ),
      }
    }),
  orders: [],
  ordersLoaded: false,
  ordersUpdatedAt: null,
  ordersHasMore: null,
  setOrdersHasMore: (ordersHasMore) => set({ ordersHasMore }),
  setOrders: (orders) => set({ orders, ordersLoaded: true, ordersUpdatedAt: Date.now() }),
  deposit: 0,
  depositLoaded: false,
  depositField: null,
  depositUpdatedAt: null,
  // 이름표는 **받은 그대로** 둔다 — 안 왔으면 null 이고, 그 null 이 「옛 브리지」라는 정보다.
  // 시각은 **값이 실제로 온 회에만** 찍힌다 — 칸이 빠진 회는 `useBridgePortfolio` 가
  // 이 세터를 아예 부르지 않으므로 직전 시각이 그대로 남는다(그것이 화면이 말할 기준이다).
  setDeposit: (deposit, depositField = null) =>
    set({ deposit, depositLoaded: true, depositField, depositUpdatedAt: Date.now() }),
  bridgeMarketClosed: null,
  // 받은 그대로 둔다 — `null` 은 「표식 없는 브리지」라는 정보다(§178).
  setBridgeMarketClosed: (bridgeMarketClosed) => set({ bridgeMarketClosed }),
  bridgeMarketSession: null,
  setBridgeMarketSession: (bridgeMarketSession) => set({ bridgeMarketSession }),
  bridgeServerKind: null,
  // 받은 그대로 둔다 — `null` 은 「표식 없는 브리지」라는 정보다(§178).
  setBridgeServerKind: (bridgeServerKind) => set({ bridgeServerKind }),
  bridgeAccounts: null,
  // 받은 그대로 둔다 — `null` 은 「못 읽었다」라는 정보다(§178).
  setBridgeAccounts: (bridgeAccounts) => set({ bridgeAccounts }),

  showStrategyModal: false,
  setShowStrategyModal: (showStrategyModal) => {
    if (showStrategyModal) trackScreen('strategy')
    set({ showStrategyModal })
  },

  showPaymentModal: false,
  setShowPaymentModal: (showPaymentModal) => {
    if (showPaymentModal) trackScreen('payment')
    set({ showPaymentModal })
  },

  // ★추적은 안 붙인다★ `TRACKED_SCREENS` 에 'mypage' 가 없어 붙이면 `other` 로만
  //   쌓인다(어드민 표에 뜻 없는 줄이 는다). 종전 지역 상태도 아무것도 안 보냈다.
  showMyPage: false,
  setShowMyPage: (showMyPage) => set({ showMyPage }),

  // ★추적은 안 붙인다★ 위 `showMyPage` 와 같은 까닭이다(`TRACKED_SCREENS` 에 없다).
  //   종전 지역 상태도 아무것도 안 보냈다 — 동작을 그대로 옮긴 것이다.
  showMyLicense: false,
  setShowMyLicense: (showMyLicense) => set({ showMyLicense }),

  showBacktestModal: false,
  setShowBacktestModal: (showBacktestModal) => {
    if (showBacktestModal) trackScreen('backtest')
    set({ showBacktestModal })
  },
  strategyConfig: {
    targetLine: 5,
    holdLine: 3,
    splitCount: 4,
    stopLoss: -5,
    counterAttack: true,
    stages: [
      { stage: 1, buyRate: -2, quantity: 10, price: 76832, enabled: true },
      { stage: 2, buyRate: -4, quantity: 20, price: 75264, enabled: true },
      { stage: 3, buyRate: -6, quantity: 30, price: 73696, enabled: true },
      { stage: 4, buyRate: -8, quantity: 40, price: 72128, enabled: false },
    ],
  },

  orderTab: 'normal',
  setOrderTab: (orderTab) => set({ orderTab }),
  infoTab: 'finance',
  setInfoTab: (infoTab) => set({ infoTab }),
  portfolioTab: 'balance',
  setPortfolioTab: (portfolioTab) => set({ portfolioTab }),
  paperMarket: 'kr_stock',
  setPaperMarket: (paperMarket) => set({ paperMarket }),

  // ── 멀티 인스턴스 ──────────────────────────────────────────────────────────
  instances: [],
  instancesLoaded: false,
  instancesLoadError: null,
  setInstancesLoadError: (reason) =>
    set({ instancesLoadError: typeof reason === 'string' && reason.trim() ? reason.trim() : null }),
  activeInstanceId: null,
  showInstanceAddModal: false,
  unifiedDashboard: null,
  instanceOrder: [],         // 사용자 지정 순서(id) — persist
  favoriteInstanceIds: [],   // 즐겨찾기(id) — persist

  coinBalanceReadAt: {},

  markCoinBalanceRead: (ids, at) =>
    set((state) => {
      // ★안 바뀐 회차는 참조를 갈지 않는다★ 이 맵도 30초 폴링이 부른다 —
      //   매번 새 객체를 내면 구독하는 화면이 30초마다 다시 그려진다.
      if (ids.length === 0) return {}
      let changed = false
      const next = { ...state.coinBalanceReadAt }
      for (const id of ids) {
        if (next[id] !== at) { next[id] = at; changed = true }
      }
      return changed ? { coinBalanceReadAt: next } : {}
    }),

  instanceSyncAt: {},

  markInstanceSynced: (id, at) =>
    set((state) => {
      // ★안 바뀐 회차는 참조를 갈지 않는다★ 스냅샷은 1~3초마다 온다 — 같은 시각이면
      //   새 객체를 내지 않는다(저사양 PC 에서 이 맵을 구독하는 화면이 매초 다시 그려진다).
      if (state.instanceSyncAt[id] === at) return {}
      return { instanceSyncAt: { ...state.instanceSyncAt, [id]: at } }
    }),

  setInstances: (instances) => {
    const dashboard = _calcDashboard(instances)
    // 신규 인스턴스는 뒤에 추가하되, 사라진 id 는 순서에서 제거해 정합성 유지.
    set((state) => ({
      instances,
      instancesLoaded: true,
      // 목록이 들어왔으면 「못 읽었다」는 더 이상 사실이 아니다 — 남겨 두면 화면이
      // 이미 읽은 계좌를 두고 「확인하지 못했다」고 말한다.
      instancesLoadError: null,
      unifiedDashboard: dashboard,
      // ★2026-08-15 수정 — 인스턴스 탭이 1~3초마다 첫 번째로 튕기던 것★
      //   예전에는 무조건 `instances[0]?.id` 로 덮어썼다. 그런데 이 setter 는
      //   백엔드 WS 의 `instance_sync` 이벤트로 **1~3초마다** 호출된다. 그래서
      //   사용자가 2번째 탭을 골라도 곧바로 1번째로 되돌아가 조작이 불가능했다.
      //   → 지금 고른 인스턴스가 목록에 남아 있으면 **그대로 유지**하고,
      //     사라졌을 때만 첫 번째로 옮긴다.
      activeInstanceId:
        state.activeInstanceId != null
        && instances.some((i) => i.id === state.activeInstanceId)
          ? state.activeInstanceId
          : (instances[0]?.id ?? null),
      instanceOrder: _syncOrder(state.instanceOrder, instances),
    }))
  },

  setActiveInstance: (id) => set({ activeInstanceId: id }),

  addInstance: (inst) =>
    set((state) => {
      const instances = [...state.instances, inst]
      const dashboard = _calcDashboard(instances)
      return {
        instances,
        unifiedDashboard: dashboard,
        activeInstanceId: state.activeInstanceId ?? inst.id,
        instanceOrder: _syncOrder(state.instanceOrder, instances),
      }
    }),

  removeInstance: (id) =>
    set((state) => {
      const instances = state.instances.filter((i) => i.id !== id)
      const dashboard = _calcDashboard(instances)
      const activeInstanceId =
        state.activeInstanceId === id ? (instances[0]?.id ?? null) : state.activeInstanceId
      return {
        instances,
        unifiedDashboard: dashboard,
        activeInstanceId,
        instanceOrder: state.instanceOrder.filter((x) => x !== id),
        favoriteInstanceIds: state.favoriteInstanceIds.filter((x) => x !== id),
      }
    }),

  // ★고객이 직접 시작/중지를 누른 자리에서만 호출된다★ 그래서 '서버가 말없이
  //   정정했다' 는 안내(stopNotice)를 여기서 함께 지운다 — 안 지우면 방금 켠
  //   인스턴스가 계속 "고객님이 멈춘 것이 아닙니다" 를 말한다(폰과 같은 규칙).
  //   서버도 start/stop 에서 `clear_system_stop` 으로 표시를 지우므로, 다음
  //   hydrate 때 되살아나지 않는다.
  updateInstanceStatus: (id, status) =>
    set((state) => {
      const instances = state.instances.map((i) =>
        i.id === id ? { ...i, status, stopNotice: undefined } : i,
      )
      return { instances, unifiedDashboard: _calcDashboard(instances) }
    }),

  setShowInstanceAddModal: (showInstanceAddModal) => {
    if (showInstanceAddModal) trackScreen('instance-add')
    set({ showInstanceAddModal })
  },

  recomputeDashboard: () =>
    set((state) => ({ unifiedDashboard: _calcDashboard(state.instances) })),

  // 드래그 정렬 — fromId 를 toId 앞에 삽입(사이 끼워넣기). 순서 배열만 갱신해 영속.
  reorderInstances: (fromId, toId) =>
    set((state) => {
      if (fromId === toId) return {}
      // 현재 표시 순서(정합성 있는 id 배열)를 기준으로 재배치.
      const order = _syncOrder(state.instanceOrder, state.instances)
      const from = order.indexOf(fromId)
      const to = order.indexOf(toId)
      if (from < 0 || to < 0) return {}
      const next = [...order]
      next.splice(from, 1)                       // 원래 위치에서 제거
      next.splice(next.indexOf(toId), 0, fromId) // toId 앞에 삽입
      return { instanceOrder: next }
    }),

  // 즐겨찾기 토글 — 이미 있으면 해제, 없으면 추가.
  toggleFavorite: (id) =>
    set((state) => ({
      favoriteInstanceIds: state.favoriteInstanceIds.includes(id)
        ? state.favoriteInstanceIds.filter((x) => x !== id)
        : [...state.favoriteInstanceIds, id],
    })),
    }),
    {
      // 순서/즐겨찾기만 영속. ⚠️ 정직 원칙 — 시세·잔고 등 실데이터(instances 내용)는 저장하지 않는다.
      name: 'alpha-app-v1', // localStorage key
      partialize: (s) => ({
        instanceOrder: s.instanceOrder,
        favoriteInstanceIds: s.favoriteInstanceIds,
      }),
    },
  ),
)

// Q-210 — useAccessibilityStore(Q-196)/useEnvSettingsStore(Q-206)/useChartSettingsStore(Q-207)/
// useLayoutStore(Q-208)와 같은 공백: 같은 origin 에 창이 둘 이상 뜨면(싱글 인스턴스 락 없음) 한
// 창에서 인스턴스 탭을 드래그 정렬(reorderInstances)하거나 즐겨찾기를 토글(toggleFavorite)해도
// 다른 창은 재시작 전까지 옛 순서·옛 즐겨찾기를 그대로 보여줬다. `storage` 이벤트는 "이 변경을
// 일으킨 창"에는 안 오고 **다른** 창에만 온다 — 자기 자신을 되읽어 무한루프가 될 걱정은 없다.
// partialize 가 저장하는 2개 필드(instanceOrder·favoriteInstanceIds)만 패치 대상이다 — 시세·잔고
// 등 실데이터 필드는 애초 persist 밖이라 storage 이벤트로 절대 덮이지 않는다.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== 'alpha-app-v1' || !e.newValue) return
    try {
      const parsed = JSON.parse(e.newValue) as {
        state?: Partial<Pick<AppStore, 'instanceOrder' | 'favoriteInstanceIds'>>
      }
      const s = parsed.state
      if (!s) return
      const patch: Partial<AppStore> = {}
      if (s.instanceOrder !== undefined) patch.instanceOrder = s.instanceOrder
      if (s.favoriteInstanceIds !== undefined) patch.favoriteInstanceIds = s.favoriteInstanceIds
      if (Object.keys(patch).length > 0) useAppStore.setState(patch)
    } catch {
      /* 다른 창에서 온 손상된 값 — 이 창의 현재 상태를 유지 */
    }
  })
}

// ── 순서 정합성 헬퍼 ──────────────────────────────────────────────────────────
// 저장된 order(id 배열)를 현재 instances 와 맞춘다:
//   1) 사라진 id 는 버리고, 2) order 에 없는 신규 인스턴스는 뒤에 붙인다.
// → 반환은 '현재 존재하는 인스턴스 id'만 담은, 사용자 순서가 반영된 배열.
function _syncOrder(order: string[], instances: TradingInstance[]): string[] {
  const ids = instances.map((i) => i.id)
  const kept = order.filter((id) => ids.includes(id))          // 살아있는 것만, 순서 유지
  const added = ids.filter((id) => !kept.includes(id))         // 신규는 뒤에
  return [...kept, ...added]
}

// ── 렌더 정렬 헬퍼 ────────────────────────────────────────────────────────────
// 탭 표시 순서: (1) 즐겨찾기 그룹 먼저 — 그 안에서도 사용자 지정 순서 유지, (2) 나머지.
// InstanceTabBar 가 이 함수로 최종 렌더 목록을 만든다.
export function getSortedInstances(
  instances: TradingInstance[],
  favoriteIds: string[],
  order: string[],
): TradingInstance[] {
  const ordered = _syncOrder(order, instances)
  const byId = new Map(instances.map((i) => [i.id, i]))
  const favSet = new Set(favoriteIds)
  const favs: TradingInstance[] = []
  const rest: TradingInstance[] = []
  for (const id of ordered) {
    const inst = byId.get(id)
    if (!inst) continue
    ;(favSet.has(id) ? favs : rest).push(inst)
  }
  return [...favs, ...rest]
}

// ── 통합 대시보드 계산 헬퍼 ───────────────────────────────────────────────────
function _calcDashboard(instances: TradingInstance[]): UnifiedDashboard | null {
  if (instances.length === 0) return null
  return {
    totalAsset: instances.reduce((s, i) => s + i.totalAsset, 0),
    todayProfit: instances.reduce((s, i) => s + i.todayProfit, 0),
    todayProfitRate:
      instances.reduce((s, i) => s + i.totalAsset, 0) > 0
        ? (instances.reduce((s, i) => s + i.todayProfit, 0) /
            instances.reduce((s, i) => s + i.totalAsset - i.todayProfit, 0)) *
          100
        : 0,
    runningInstances: instances.filter((i) => i.status === 'running').length,
    totalStrategies: instances.reduce((s, i) => s + i.runningStrategies, 0),
  }
}
