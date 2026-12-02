export type AppScreen = 'login' | 'main'

export type LoginStep = 1 | 2 | 3

export interface LoginState {
  username: string
  password: string
  saveId: boolean
  autoLogin: boolean
}

export interface BrokerConfig {
  broker: string
  apiKey: string
  apiSecret: string
  isConnected: boolean
}

export interface Stock {
  code: string
  name: string
  price: number
  change: number
  changeRate: number
  volume: number
}

export interface OrderBook {
  askPrices: { price: number; volume: number }[]
  bidPrices: { price: number; volume: number }[]
}

export interface Candle {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface Position {
  code: string
  name: string
  quantity: number
  avgPrice: number
  currentPrice: number
  profit: number
  profitRate: number
  /** 평가금액(원). 브리지가 실어 보내면 그대로, 없으면 수량×현재가. */
  evalAmount?: number
  /**
   * 매매가능수량(주). 「보유수량」에서 미체결 매도 등으로 묶인 주수를 뺀 값이다.
   * ★`undefined` 는 0 이 아니다★ 브리지가 이 칸을 못 읽었거나(구버전 exe·미지원 계좌)
   * 아예 안 실어 보냈다는 뜻이고, 그때는 화면이 종전대로 `quantity` 를 기준으로 쓴다.
   * 0 을 채워 넣으면 「팔 게 없다」로 둔갑한다(§178).
   */
  sellableQty?: number
}

export interface Order {
  id: string
  code: string
  name: string
  type: 'buy' | 'sell'
  quantity: number
  price: number
  status: 'pending' | 'filled' | 'cancelled'
  time: string
  /**
   * 아래 셋은 **미체결 줄에만 뜻이 있다**(`lib/pendingOrderRow`).
   * 위 `quantity`·`price` 는 폴링 경로에서 키움 `체결량`·`체결가` 라
   * 아직 안 붙은 주문에서는 둘 다 0 이다 — 그걸 주문 수량·가격처럼 쓰면 안 된다.
   * ★모르면 `undefined` 다★ 0 으로 채우지 않는다(§178).
   */
  /** 남은(미체결) 수량. */
  unfilledQty?: number
  /** 주문 낼 때의 지정가. 시장가면 0. */
  orderPrice?: number
  /** 이 주문에서 이미 체결된 수량. */
  filledQty?: number
}

export interface StrategyConfig {
  targetLine: number
  holdLine: number
  splitCount: number
  stopLoss: number
  counterAttack: boolean
  stages: StageConfig[]
}

export interface StageConfig {
  stage: number
  buyRate: number
  quantity: number
  price: number
  enabled: boolean
}

// ── 멀티 인스턴스 타입 ────────────────────────────────────────────────────────
export type InstanceStatus = 'running' | 'paused' | 'stopped' | 'error'
// 2026-07: 국내 선물옵션(KIS) 자산군 추가 — kr_futures(선물)/kr_options(옵션).
// ⚠️ 증거금·승수·만기·양방향(매도 신규 숏)이 주식과 다르며, 실주문은 미검증(스캐폴딩).
export type AssetClass =
  | 'stock' | 'us_stock' | 'crypto' | 'spot' | 'futures'
  | 'kr_futures' | 'kr_options'

export interface TradingInstance {
  id: string
  backendId?: number        // v9: 백엔드 DB primary key — instance_sync WS 매칭용
  name: string
  brokerType: string        // 'kiwoom' | 'korea' | 'upbit' | 'binance' | etc
  brokerName: string        // 표시용 이름 ("키움증권 실계좌")
  assetClass?: AssetClass   // v9: 'stock' | 'crypto' | 'futures' — 미설정시 stock
  // 국내주식 계좌가 «어떻게» 붙어 있는가 — 앱키(REST)인가, 고객 PC 의 HTS 컨트롤인가.
  // 서버가 목록에 늘 실어 주는 값이다(`routes/instances.py` `_to_response`).
  // ★증권사 이름으로 대신 짐작하지 않는다★ 같은 증권사가 두 방식을 다 내주고
  // (`loginMethodsForBroker` — 국내주식은 `['openapi','ocx']`), 서버는 이 값으로
  // 갈라 답한다. 이름으로 짐작하면 한국투자 HTS 계좌·키움 앱키 계좌에서 화면과
  // 서버가 서로 다른 것을 믿는다.
  // ★없을 수 있다★ 백엔드를 아직 못 받은 로컬 계좌·구버전 응답. 그때는 «모른다» 로
  // 두고 짐작을 쓰는 쪽(`stockOpenOrdersAskable`)이 종전 판정으로 물러난다.
  connectionType?: 'openapi' | 'ocx'
  accountNo: string
  isMock: boolean
  status: InstanceStatus
  totalAsset: number        // 총 평가금액
  todayProfit: number       // 오늘 수익
  todayProfitRate: number   // 오늘 수익률 %
  runningStrategies: number // 실행 중인 전략 수
  // 백엔드 instance_sync 로 오늘 손익(todayProfit/Rate)을 실제로 한 번이라도 받았는가.
  // 생성 경로들은 0 으로 시작하고 스토어 persist 도 이 값을 담지 않으므로, 이 플래그가
  // 없으면 '아직 못 받은 0' 과 '받아 보니 0' 이 화면에서 구분되지 않는다(§178).
  pnlSynced?: boolean
  // 백엔드 instance_sync 로 평가금액(totalAsset)을 실제로 한 번이라도 받았는가.
  // `pnlSynced` 와 같은 사정이다 — 생성 경로들이 전부 0 으로 시작하므로 이 플래그가
  // 없으면 '아직 못 받은 0' 과 '받아 보니 0' 이 화면에서 구분되지 않는다(§178).
  // 백엔드는 브로커 런타임이 없거나 잔고 조회가 터지면 스냅샷을 아예 보내지 않고
  // (`instance_sync_engine._sync_one` → `return None`), 보낼 때는 `asset` 이 항상
  // 실수다 — 그래서 '한 건이라도 받았는가' 가 프런트에서 정확히 판정된다.
  assetSynced?: boolean
  // 코인 인스턴스의 거래소 잔고 조회(`GET /api/instances/{id}/crypto-balance`)에 한 번이라도
  // 성공했는가 — **빈 계좌 포함**. 코인은 `instance_sync` 스냅샷이 평가금액을 안 실어
  // (`useInstanceHydrate` 의 #20 주석) `assetSynced` 가 영영 안 켜진다. 그래서 「읽어 보니
  // 0원」이 「아직 못 받음」과 같은 모양이 됐다 — 통합 대시보드는 자기 폴링 결과로 이미
  // 가르고 있었지만(`isCoinConnected`) 탭줄 「전체」는 근거가 없어 못 갈랐다(§178).
  // 백엔드는 실패하면 `total_eval_krw` 를 `null` 로 눕히고 `reason` 을 채우므로
  // (`instances.py` 의 `_empty`), '읽었는가' 가 프런트에서 정확히 판정된다.
  coinConnected?: boolean
  // 그 조회가 **왜** 값을 못 줬는가 — 서버가 200 으로 돌려준 사유 원문
  // (`CryptoBalanceResp.reason`: `no_keys` / `mock_adapter` / `error: …`). 성공이면 `null`.
  // ★`coinConnected` 하나로는 갈리지 않아서 넣는다★ 모의 계좌는 서버가 «일부러»
  //   안 물어본 갈래라(`_empty("mock_adapter")`) `coinConnected` 가 실패와 똑같이
  //   `false` 다. 그 둘을 못 가르면 탭줄 「전체」가 멀쩡한 모의 계좌를 두고
  //   「지금 값이 아닙니다」라고 하게 된다(없는 장애를 만드는 것 — §178).
  // ★호출 자체가 던진 회차는 `null` 이다★ 그때는 사유를 서버에서 못 받았으므로
  //   지어내지 않는다. 덜 말할지언정 없는 사실을 주장하지 않는다.
  coinBalanceReason?: string | null
  // `totalAsset` 이 **멎은 모의투자 계좌의 영속 스냅샷**에서 온 회에만 채워지는 시각
  // (`config['mock_state']['snapshots'][-1].ts` — `lib/mockPersistedAsset.ts`).
  // ★없으면 «지금 값» 이다★ 서버 동기화 루프는 멎은 계좌를 안 돌아 그 줄의 평가금액이
  // 영영 안 왔다(§178 — 있는 값을 없다고 말한 것). 이제 마지막으로 «잰» 값을 세우되,
  // 언제 잰 값인지 모르는 숫자를 세우지 않으려고 금액과 이 시각을 **한 벌로만** 담는다.
  mockAssetAsOf?: string
  createdAt: string
  // 서버가 '가동중' 을 '중지' 로 말없이 정정했을 때만 채워지는 한 줄(`stop_notice`).
  // 고객이 직접 시작/중지를 누르면 지운다 — 안 지우면 방금 켠 인스턴스가 계속 그 말을 한다.
  stopNotice?: string
}

export interface UnifiedDashboard {
  totalAsset: number
  todayProfit: number
  todayProfitRate: number
  runningInstances: number
  totalStrategies: number
}

// ── 인스턴스 추가 폼 ───────────────────────────────────────────────────────────
export interface InstanceAddForm {
  name: string
  brokerType: string
  accountNo: string
  apiKey: string
  apiSecret: string
  isMock: boolean
}

export const BROKERS: Array<{ id: string; name: string; apiUrl: string; assetClass: AssetClass }> = [
  // ── 국내주식 ─────────────────────────────────────────────────────────────────
  { id: 'ebest', name: 'LS증권 (이베스트)', apiUrl: 'https://openapi.ls-sec.co.kr', assetClass: 'stock' },
  // DB증권 — 2024년에 「DB금융투자」에서 사명이 바뀌었다(BACKLOG ㋐-2ᵃ¹ᵃᵛ¹ᵃ⁴).
  // 저장되는 id 는 `db` 그대로라 이미 만든 계좌는 그대로 돌아가고, **이름만** 백엔드
  // `_BROKER_LABEL`(`public_candles.py:498`)·넥스트레이드 공시·고객이 직접 고르는
  // 신청 폼(`_homepage_cafe24/trial.php`)과 같아진다 — 종전엔 이 앱만 옛 사명이었다.
  { id: 'db', name: 'DB증권', apiUrl: 'https://openapi.db.co.kr', assetClass: 'stock' },
  { id: 'yuanta', name: '유안타증권', apiUrl: 'https://openapi.yuanta.co.kr', assetClass: 'stock' },
  { id: 'kiwoom', name: '키움증권', apiUrl: 'https://openapi.kiwoom.com', assetClass: 'stock' },
  { id: 'korea', name: '한국투자증권', apiUrl: 'https://openapi.ls-sec.co.kr', assetClass: 'stock' },
  { id: 'mirae', name: '미래에셋증권', apiUrl: 'https://openapi.miraeasset.co.kr', assetClass: 'stock' },
  { id: 'samsung', name: '삼성증권', apiUrl: 'https://openapi.samsungpop.com', assetClass: 'stock' },
  { id: 'kb', name: 'KB증권', apiUrl: 'https://openapi.kbsec.com', assetClass: 'stock' },
  // 모의투자 — 증권사가 아니라 **핀큐AI 안의 가상체결**(백엔드 `BROKER_MAP['mock'] = MockBroker`).
  //   백엔드는 `broker_type == 'mock'` 을 `connection_type` 을 읽기 전에 갈라내므로
  //   앱키·시크릿·연결방식을 아예 쓰지 않는다(`unified_registry.py`).
  //   ★고르는 목록에 넣은 이유 (2026-09-10 · BACKLOG ㋐-2ᵃ¹ᵃ‴¹ᵐ¹)★ 종전엔 온보딩
  //   (`Step2Broker` → `mockOnboardInstance`) 한 자리에서만 만들 수 있어, 실계좌를 먼저
  //   연결한 고객에게는 연습할 길이 0건이었다. 폰(`alpha-mobile/src/api/client.ts`)은
  //   이미 고르게 한다 — 이름도 폰과 같은 것을 쓴다(지어내지 않음).
  //   `apiUrl` 은 붙는 주소가 없으므로 빈 문자열이다(이 필드를 읽는 코드는 0건).
  { id: 'mock', name: '모의투자', apiUrl: '', assetClass: 'stock' },
  // ── 코인 (현물) ──────────────────────────────────────────────────────────────
  { id: 'upbit', name: '업비트 (Upbit)', apiUrl: 'https://api.upbit.com', assetClass: 'crypto' },
  { id: 'bithumb', name: '빗썸 (Bithumb)', apiUrl: 'https://api.bithumb.com', assetClass: 'crypto' },
  { id: 'coinone', name: '코인원 (Coinone)', apiUrl: 'https://api.coinone.co.kr', assetClass: 'crypto' },
  // ── 코인 (선물 / CCXT) ───────────────────────────────────────────────────────
  { id: 'binance', name: '바이낸스 (Binance)', apiUrl: 'https://api.binance.com', assetClass: 'futures' },
  { id: 'bybit', name: '바이비트 (Bybit)', apiUrl: 'https://api.bybit.com', assetClass: 'futures' },
  { id: 'okx', name: 'OKX', apiUrl: 'https://www.okx.com', assetClass: 'futures' },
  { id: 'tapbit', name: '탭비트 (Tapbit)', apiUrl: 'https://www.tapbit.com', assetClass: 'futures' },
  // ── 해외주식 (v10.2 — 2026-05-14) ─────────────────────────────────────────────
  // kis_us — 백엔드 검증 완료 어댑터, 미국주식 추천 브로커 (그룹 맨 앞 유지)
  { id: 'kis_us', name: '한국투자 해외주식(KIS)', apiUrl: 'https://openapi.koreainvestment.com:9443', assetClass: 'us_stock' },
  { id: 'alpaca', name: 'Alpaca (미국)', apiUrl: 'https://paper-api.alpaca.markets', assetClass: 'us_stock' },
  // ── 코인 현물 (v10.2 — 글로벌) ────────────────────────────────────────────────
  { id: 'binance_spot', name: '바이낸스 현물', apiUrl: 'https://api.binance.com', assetClass: 'spot' },
  { id: 'bybit_spot', name: '바이비트 현물', apiUrl: 'https://api.bybit.com', assetClass: 'spot' },
  { id: 'okx_spot', name: 'OKX 현물', apiUrl: 'https://www.okx.com', assetClass: 'spot' },
  { id: 'coinbase', name: 'Coinbase', apiUrl: 'https://api.coinbase.com', assetClass: 'spot' },
  { id: 'kraken', name: 'Kraken', apiUrl: 'https://api.kraken.com', assetClass: 'spot' },
  { id: 'kucoin', name: 'KuCoin', apiUrl: 'https://api.kucoin.com', assetClass: 'spot' },
  // ── 국내 선물옵션 (2026-07 — KOSPI200 등, KIS Open API) ────────────────────────
  // ⚠️ 실주문 미검증 스캐폴딩 — 실키(선물옵션 계좌)·장중 검증 후 활성화.
  //   broker id 는 백엔드 DERIVATIVES_BROKERS(kis) 와 일치. 선물/옵션 동일 KIS 계좌.
  { id: 'kis', name: '한국투자 선물옵션(KIS)', apiUrl: 'https://openapi.koreainvestment.com:9443', assetClass: 'kr_futures' },
]

/**
 * 해외주식으로 **고를 수 있는** 증권사 이름을 고객 말로 이어 붙인 한 줄.
 *
 * ★손으로 적지 않는다(`ᵈʳᵛ-n²` 규약)★ 「해외주식은 … 으로 연결하실 수 있습니다」
 * 라고 일러 주는 자리가 둘인데(`brokerSupport.US_NO_ADAPTER` ·
 * `deadInstanceNotice` 의 `whatToDo`), 여태 둘 다 이름을 **문자열로 손수 적었다**.
 * 그래서 목록의 이름과 어긋나 있었다 — 2026-09-23 실측(`git grep` 으로 셌다):
 * 두 문장은 「Alpaca」라고 적는데 `BROKERS` 의 그 줄은 **「Alpaca (미국)」** 이다.
 * 고객은 안내가 일러 준 글자를 목록에서 그대로 찾는다.
 *
 * ★지어내지 않는다(§178)★ 값은 전부 위 `BROKERS` 가 이미 화면에 그리는 이름이다.
 * 해외주식 어댑터가 늘거나 이름이 바뀌면 이 줄이 **따라서** 바뀐다.
 */
export const US_STOCK_BROKER_NAMES: string =
  BROKERS.filter((b) => b.assetClass === 'us_stock').map((b) => b.name).join(' 또는 ')

export function brokerAssetClass(brokerType: string): AssetClass {
  const b = BROKERS.find((x) => x.id === brokerType)
  return b?.assetClass ?? 'stock'
}

// ── 코인 인스턴스 판별 헬퍼 (2026-07 코인 레이아웃) ──────────────────────────────
// 코인(현물 crypto/spot · 선물 futures)이면 true. OrderBook·FinancePanel 과 동일 기준.
// 여러 화면(TradingScreen·StatusBar·AIRecommendations)에서 같은 판별을 쓰도록 공용화.
export function isCoinAssetClass(ac: AssetClass | undefined): boolean {
  return ac === 'crypto' || ac === 'spot' || ac === 'futures'
}

// 활성 인스턴스의 자산군 도출 — 명시 assetClass 우선, 없으면 브로커에서 추론.
// 인스턴스가 없으면 undefined (주식 기본 취급).
export function activeAssetClassOf(
  inst: { assetClass?: AssetClass; brokerType: string } | undefined,
): AssetClass | undefined {
  if (!inst) return undefined
  return inst.assetClass ?? brokerAssetClass(inst.brokerType)
}
