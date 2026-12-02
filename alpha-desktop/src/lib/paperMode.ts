/**
 * paperMode — 「모의투자 모드」를 켰을 때 자산군마다 **실제로 무엇에 붙는지**.
 *
 * ★2026-09-06 실측으로 만든 파일(추측 0건 · 백엔드 소스로 셌다)★
 * 인스턴스 추가 화면의 모의투자 토글은 자산군을 가리지 않고 한 줄만 적었다 —
 * 「실계좌 대신 모의투자 환경에서 테스트합니다.」 그런데 백엔드
 * `UnifiedRegistry.get_adapter_async` 는 자산군마다 **전혀 다른 곳**으로 보낸다.
 *
 *   stock  + ocx      → KiwoomBridgeBroker(is_mock=True) 가 내부 MockBroker 로 위임.
 *                       브리지(localhost:5000)·HTS 에 붙지 않는다.
 *   stock  + openapi  → 증권사 **모의투자 도메인**(openapivts…:29443 · VTTC TR).
 *                       → 모의투자 전용 앱키/시크릿이 있어야 붙는다.
 *   us_stock(alpaca)  → AlpacaBroker.base = paper-api.alpaca.markets.
 *                       `connect()` 는 키/시크릿이 없으면 "API 키 누락 — mock 모드" 로
 *                       **조용히 로컬 목으로 떨어진다.**
 *   us_stock(kis_us)  → KisOverseasBroker(is_mock=True) · VTTS TR = KIS 모의투자.
 *   crypto            → PaperCryptoBroker(업비트 실시세 기반 가상체결). **키를 안 쓴다.**
 *   spot / futures    → (Spot)CCXTAdapter(is_mock=True) 가 거래소 testnet 시도,
 *                       미지원 거래소면 인메모리 가상체결로 강등.
 *   kr_futures/options→ 어댑터가 `_LIVE_ORDER_ENABLED=False` 로 주문을 아예 안 보낸다.
 *
 * ★고쳐야 했던 것★ 화면은 `needsSecret = needsKey && !isMock` 이었다 — 즉 모의를
 * 켜면 **Secret 입력칸이 사라졌다.** 위 표에서 모의가 시크릿을 실제로 쓰는 칸이
 * 넷(국내주식 OpenAPI · 해외주식 · 코인 현물 · 코인 선물)인데, 고객은 넣을 자리가
 * 없으니 백엔드가 조용히 로컬 목으로 떨어졌다. 반대로 코인 국내는 키를 아예 안
 * 쓰는데 화면이 App Key 를 **필수로** 요구했다.
 *
 * §178 — 여기 적는 문구는 되는 것과 안 되는 것을 갈라 적는다. "모의투자 환경"
 * 같은 뭉뚱그린 말은 쓰지 않는다.
 */
import type { AssetClass } from '../types'
import type { LoginMethodId } from './brokerCatalog'
import { isLiveOrderBlockedAssetClass } from './liveOrderBlockedNotice'

export type PaperKind =
  | 'builtin'          // 핀큐AI 안에서 가상체결 — 증권사/거래소에 붙지 않는다
  | 'broker-demo'      // 증권사 모의투자 서버(모의 전용 키 필요)
  | 'exchange-testnet' // 거래소 테스트넷(테스트넷 키 필요)
  | 'no-order'         // 모의든 실전이든 주문이 전송되지 않는 자산군

export interface PaperModeInfo {
  kind: PaperKind
  /** 모의 인스턴스가 이 키를 실제로 쓰는가 */
  needsKey: boolean
  needsSecret: boolean
  /** 토글 아래 한 줄 — 무엇에 붙는지 */
  text: string
  /** 키 입력칸 위 경고 — 실계좌 키를 넣으면 안 되는 경우에만 */
  keyWarning?: string
}

/**
 * 코인 모의 계좌의 씨드머니. 백엔드가 쥔 값 그대로다 —
 * `adapters/mock_broker.py:362` `DEFAULT_CRYPTO_SEED_CASH = 10_000_000.0`.
 * 폰도 같은 낱말을 쓴다(`alpha-mobile/src/lib/paperMode.ts` `CRYPTO_SEED_AMOUNT`).
 */
const CRYPTO_SEED_AMOUNT = '1,000만원'

/**
 * ★«시작합니다» 라고 말해도 되는 자리★ 주식 내장 모의(`MockBroker`)는 어댑터 캐시가
 * `_mock_cache_key(user_id, broker_type, account_no, instance_id)` 로 **인스턴스마다**
 * 갈리고(`adapters/unified_registry.py:300`·`:466` — `MockBroker(is_mock=True)` 를
 * 그 키마다 새로 만든다) DB 를 타지 않는다. 씨드머니도 기본값 그대로다
 * (`adapters/mock_broker.py:42` `DEFAULT_SEED_CASH = 10_000_000.0`) — 즉 새 인스턴스는
 * 정말로 1,000만원에서 시작한다. 코인(`PaperCryptoBroker`)은 그렇지 않다(아래 `crypto` 갈래).
 * 폰이 이미 같은 낱말로 말한다(`alpha-mobile/src/lib/paperMode.ts` `SEED_TEXT`).
 */
const SEED_TEXT = `가상자금 ${CRYPTO_SEED_AMOUNT}으로 시작합니다.`

/**
 * 자산군을 모르는 회에 쓰는 기본 문장. ★여기에는 금액을 적지 않는다(§178)★
 * 어느 어댑터로 가는지 모르는 회라 씨드머니도 모른다.
 */
const BUILTIN_TEXT =
  '핀큐AI 안에서 가상으로 체결됩니다 — 증권사·거래소에 주문이 나가지 않습니다. ' +
  '연결 키는 쓰지 않으므로 입력하지 않으셔도 됩니다.'

/** 국내주식 '모의투자' 브로커(`broker_type='mock'`) — 내장 가상체결. 금액을 안다. */
const BUILTIN_STOCK_TEXT =
  '핀큐AI 안에서 가상으로 체결됩니다 — 증권사에 주문이 나가지 않습니다. ' +
  `${SEED_TEXT} 연결 키는 쓰지 않으므로 입력하지 않으셔도 됩니다.`


/**
 * 모의투자 모드일 때의 실제 동작. 자산군/연결방식이 아직 안 골라졌으면 null.
 *
 * @param assetClass 인스턴스 자산군
 * @param loginMethod 선택한 연결 방식(openapi/ocx/apikey)
 * @param brokerId 거래소·증권사 id (해외주식은 alpaca 와 kis_us 가 서로 다르다)
 */
export function paperModeInfo(
  assetClass: AssetClass | '' | undefined,
  loginMethod: LoginMethodId | '' | undefined,
  brokerId?: string,
): PaperModeInfo | null {
  if (!assetClass || !loginMethod) return null

  // 내장 모의투자(`mock`) — 백엔드가 `broker_type` 만 보고 `MockBroker` 로 보낸다.
  // 토글·연결방식·앱키를 아무것도 읽지 않으므로 **가장 먼저** 갈라낸다.
  if (isAlwaysPaperBroker(assetClass, brokerId)) {
    return { kind: 'builtin', needsKey: false, needsSecret: false, text: BUILTIN_STOCK_TEXT }
  }

  // 국내 선물·옵션 — 모의든 실전이든 주문이 전송되지 않는다(브로커 어댑터가 차단).
  // ★판정은 한 벌이다★ 같은 사실을 탭줄·계좌 표도 말한다(`liveOrderBlockedNotice`).
  if (isLiveOrderBlockedAssetClass(assetClass)) {
    return {
      kind: 'no-order',
      needsKey: false,
      needsSecret: false,
      text:
        '국내 선물·옵션은 모의투자에서도 주문이 전송되지 않습니다 — 시세·잔고 조회와 ' +
        '전략 가동까지만 되고 체결내역에는 아무것도 남지 않습니다.',
    }
  }

  // 국내주식 HTS(OCX) — 모의를 켜면 브리지·HTS 에 붙지 않고 내장 가상체결로 간다.
  if (assetClass === 'stock' && loginMethod === 'ocx') {
    return {
      kind: 'builtin',
      needsKey: false,
      needsSecret: false,
      text:
        '핀큐AI 안에서 가상으로 체결됩니다 — 영웅문/HTS 와 브리지에는 붙지 않습니다. ' +
        `${SEED_TEXT} ` +
        '증권사 모의투자로 돌리시려면 HTS 로그인 창에서 모의투자를 고르고 이 토글은 꺼 주세요.',
    }
  }

  // 국내주식 OpenAPI — 증권사 모의투자 도메인. 모의 전용 앱키가 따로 있다.
  if (assetClass === 'stock') {
    return {
      kind: 'broker-demo',
      needsKey: true,
      needsSecret: true,
      text:
        '증권사 모의투자 서버에 붙습니다 — 실전 앱키가 아니라 ' +
        '증권사에서 따로 발급받은 모의투자 전용 앱키/시크릿이 필요합니다. ' +
        '잔고는 증권사 모의투자 계좌를 그대로 따릅니다.',
      keyWarning: '모의투자 전용 앱키를 넣어 주세요. 실전 앱키를 넣으면 시세가 0원으로 뜨고 주문이 거부됩니다.',
    }
  }

  // 해외주식 — 알파카는 페이퍼 계정 키, 한국투자(kis_us)는 모의투자 앱키.
  if (assetClass === 'us_stock') {
    const isKis = (brokerId || '').toLowerCase() === 'kis_us'
    return {
      kind: 'broker-demo',
      needsKey: true,
      needsSecret: true,
      text: isKis
        ? '한국투자 모의투자(해외주식)에 붙습니다 — 모의투자 전용 앱키/시크릿이 필요합니다.'
        : '알파카 페이퍼 트레이딩(paper-api.alpaca.markets)에 붙습니다 — 페이퍼 계정에서 발급한 키/시크릿이 필요합니다.',
      keyWarning: isKis
        ? '모의투자 전용 앱키를 넣어 주세요. 실전 앱키로는 모의 서버에 붙지 않습니다.'
        : '페이퍼 계정 키를 넣어 주세요. 키를 비우면 거래소에 붙지 않고 핀큐AI 안의 가상체결로만 돕니다.',
    }
  }

  // 코인 국내(업비트·빗썸·코인원) — 실시세 기반 가상체결. 키를 쓰지 않는다.
  // ★이 계좌만 «계정당 하나» 다★ 백엔드 소스로 셌다:
  // `unified_registry._paper_crypto_broker(user_id)` → `PaperCryptoBroker(user_id=…)`
  // → `load_account(db, user_id, 'crypto')` **한 행**. 주식 모의는
  // `_mock_cache_key(..., instance_id)` 로 인스턴스마다 갈리지만, 코인은 **둘째
  // 인스턴스에 새 1,000만원이 생기지 않고** 쓰던 잔고에서 이어진다.
  // PC 는 이 사실을 대시보드에서 이미 쓰고 있었다(`sharedPaperAccount.ts` 가 같은
  // 이유로 합계에서 한 번만 센다) — 정작 «계좌를 만드는» 이 화면만 말하지 않았다.
  // 낱말은 폰이 세운 한 벌을 그대로 쓴다(`alpha-mobile/src/lib/paperMode.ts`).
  if (assetClass === 'crypto') {
    return {
      kind: 'builtin',
      needsKey: false,
      needsSecret: false,
      text:
        '핀큐AI 안에서 실시세로 가상 체결됩니다 — 거래소에 주문이 나가지 않습니다. ' +
        `코인 모의 계좌는 계정당 하나라, 인스턴스를 더 만들어도 ${CRYPTO_SEED_AMOUNT} 이 새로 생기지 않고 ` +
        `지금 잔고에서 이어집니다(처음 한 번만 ${CRYPTO_SEED_AMOUNT}). ` +
        '거래소 API 키는 쓰지 않으므로 입력하지 않으셔도 됩니다.',
    }
  }

  // 코인 글로벌 현물/선물 — 거래소 테스트넷.
  if (assetClass === 'spot' || assetClass === 'futures') {
    return {
      kind: 'exchange-testnet',
      needsKey: true,
      needsSecret: true,
      text:
        '거래소 테스트넷에 붙습니다 — 테스트넷에서 발급한 키/시크릿이 필요합니다. ' +
        '테스트넷이 없는 거래소면 핀큐AI 안의 가상체결로 돕니다.',
      keyWarning: '테스트넷 키를 넣어 주세요. 실계좌 키를 넣어도 테스트넷에는 붙지 않습니다.',
    }
  }

  return { kind: 'builtin', needsKey: false, needsSecret: false, text: BUILTIN_TEXT }
}

/**
 * 모의투자 **토글과 무관하게** 늘 가상체결로 도는 브로커 id.
 *
 * ★이 목록을 늘리지 마라★ 백엔드가 `connection_type`·`is_mock` 을 **읽기 전에**
 * `broker_type` 만 보고 갈라내는 것을 소스에서 확인한 id 만 적는다
 * (`unified_registry.py` — `bt == "mock"` → `MockBroker`).
 * (폰 쪽 같은 규약: `alpha-mobile/src/lib/paperMode.ts` `isAlwaysPaperBroker`)
 */
export const ALWAYS_PAPER_BROKER_IDS: readonly string[] = ['mock'] as const

/** 백엔드가 broker_type 만 보고 내장 가상체결로 보내는 조합(토글과 무관하다). */
export function isAlwaysPaperBroker(
  assetClass: AssetClass | '' | undefined,
  brokerId?: string,
): boolean {
  return assetClass === 'stock' && ALWAYS_PAPER_BROKER_IDS.includes((brokerId || '').trim().toLowerCase())
}

/**
 * ★이 등록이 «실제로» 가상체결로 도는가★ — 화면의 모의투자 토글만 보면 틀린다.
 *
 * 토글이 없는 화면이 있다. 첫 로그인의 계좌 연결 2단계(`components/login/
 * Step2Broker.tsx`)에는 토글 자체가 0곳인데, 고객은 거기서 국내주식 「모의투자」
 * (`broker_type='mock'`)를 **고를 수 있다**(`types/index.ts` — 2026-09-10 에
 * `BROKERS` 로 옮겼다). 그 화면이 토글만 보고 `is_mock:false` 로 만들면 백엔드는
 * `broker_type` 만 보고 `MockBroker` 로 보내는데 계좌 표에는 「실계좌」가 뜬다(§178).
 *
 * `InstanceAddModal` 은 같은 판정을 이미 제 손으로 적고 있었다(`effectiveMock`) —
 * 한 벌로 모은다. 폰도 같은 일을 한 벌로 한다
 * (`alpha-mobile/src/lib/paperMode.ts` `paperFieldPlan` 의 `isMock || alwaysPaper`).
 */
export function isEffectivePaperRegistration(
  assetClass: AssetClass | '' | undefined,
  brokerId: string | undefined,
  isMock: boolean,
): boolean {
  return isMock || isAlwaysPaperBroker(assetClass, brokerId)
}
