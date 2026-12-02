/**
 * paperMode(폰) — 「모의투자 모드」를 켰을 때 자산군마다 **실제로 무엇에 붙는지**.
 *
 * ★2026-09-06 실측으로 만든 파일(추측 0건 · 백엔드 소스로 셌다)★
 * PC 는 이미 같은 규칙을 쓴다(`alpha-desktop/src/lib/paperMode.ts` · 조각 2 `edc153d37`).
 * 폰 「인스턴스 추가」 화면만 그대로 남아 있어 세 가지가 어긋나 있었다.
 *
 *   ⑴ 토글 설명이 자산군을 가리지 않고 한 줄이었다 —
 *      「실계좌 대신 가상자금 1,000만원으로 안전하게 테스트」.
 *      1,000만원은 `MockBroker.DEFAULT_SEED_CASH` / `PaperCryptoBroker`
 *      (`DEFAULT_CRYPTO_SEED_CASH`)에만 있는 값이다. 증권사 모의투자 서버·
 *      알파카 페이퍼·거래소 테스트넷의 잔고는 **거기서 정해진다** — 우리가 아니다.
 *   ⑵ 코인 KR 모의는 `PaperCryptoBroker` 라 **키를 아예 안 쓰는데**
 *      화면이 App Key 를 필수로 막아, 없는 키를 지어내지 않으면 등록을 못 했다.
 *   ⑶ 반대로 모의가 시크릿을 **실제로 쓰는** 자산군(국내주식 OpenAPI·해외주식·
 *      코인 현물·코인 선물)에서는 `!isMock && !apiSecret` 이라 시크릿을 비워도
 *      통과했다 — 그러면 백엔드가 조용히 로컬 목으로 떨어진다.
 *
 * 백엔드 라우팅(`UnifiedRegistry.get_adapter_async`)으로 센 표:
 *
 *   stock  + broker_type 'mock' → MockBroker (모의/실전 무관 · 내장 가상체결)
 *   stock  + ocx      → KiwoomBridgeBroker(is_mock=True) 가 내부 MockBroker 로 위임.
 *                       브리지(localhost:5000)·HTS 에 붙지 않는다.
 *   stock  + openapi  → 증권사 **모의투자 도메인**(openapivts…:29443 · VTTC TR).
 *                       → 모의투자 전용 앱키/시크릿이 있어야 붙는다.
 *   us_stock(alpaca)  → AlpacaBroker.base = paper-api.alpaca.markets.
 *                       키가 없으면 "API 키 누락 — mock 모드" 로 조용히 로컬 목.
 *   us_stock(kis_us)  → KisOverseasBroker(is_mock=True) · VTTS TR = KIS 모의투자.
 *   crypto            → PaperCryptoBroker(업비트 실시세 기반 가상체결). **키를 안 쓴다.**
 *   spot / futures    → (Spot)CCXTAdapter(is_mock=True) 가 거래소 testnet 시도,
 *                       미지원 거래소면 인메모리 가상체결로 강등.
 *
 * §178 — 여기 적는 문구는 되는 것과 안 되는 것을 갈라 적는다. 금액은 우리가
 * 아는 자리(내장 가상체결)에서만 말하고, 남이 정하는 잔고는 지어내지 않는다.
 */
import type { AssetClass } from '../api/client';

export type PaperKind =
  | 'builtin'          // 핀큐AI 안에서 가상체결 — 증권사/거래소에 붙지 않는다
  | 'broker-demo'      // 증권사 모의투자 서버(모의 전용 키 필요)
  | 'exchange-testnet'; // 거래소 테스트넷(테스트넷 키 필요)

export interface PaperModeInfo {
  kind: PaperKind;
  /** 모의 인스턴스가 이 키를 실제로 쓰는가 */
  needsKey: boolean;
  needsSecret: boolean;
  /** 토글 아래 한 줄 — 무엇에 붙는지 */
  text: string;
  /** 키 입력칸 위 경고 — 실계좌 키를 넣으면 안 되는 경우에만 */
  keyWarning?: string;
}

/** 내장 가상체결은 우리 코드라 씨드머니를 안다(MockBroker/PaperCryptoBroker = 1,000만원). */
const CRYPTO_SEED_AMOUNT = '1,000만원';
/**
 * ★«시작합니다» 라고 말해도 되는 자리★ 주식 내장 모의(`MockBroker`)는 어댑터 캐시가
 * `_mock_cache_key(user_id, broker_type, account_no, instance_id)` 로 **인스턴스마다**
 * 갈리고 DB 를 타지 않는다 — 새 인스턴스는 정말로 1,000만원에서 시작한다.
 * 코인(`PaperCryptoBroker`)은 그렇지 않다(아래 `crypto` 갈래 주석).
 */
const SEED_TEXT = `가상자금 ${CRYPTO_SEED_AMOUNT}으로 시작합니다.`;

/**
 * 모의투자 모드일 때의 실제 동작.
 *
 * @param assetClass 인스턴스 자산군
 * @param connectionType 국내주식 연결 방식('ocx' 는 HTS/브리지). 다른 자산군은 무시된다.
 * @param brokerId 증권사·거래소 id (해외주식은 alpaca 와 kis_us 가 서로 다르다)
 */
export function paperModeInfo(
  assetClass: AssetClass | '' | undefined,
  connectionType: 'openapi' | 'ocx' | '' | undefined,
  brokerId?: string,
): PaperModeInfo | null {
  if (!assetClass) return null;
  const bt = (brokerId || '').toLowerCase();

  // 국내주식 '모의투자' 브로커 — 백엔드가 broker_type 만 보고 MockBroker 를 준다.
  if (assetClass === 'stock' && bt === 'mock') {
    return {
      kind: 'builtin',
      needsKey: false,
      needsSecret: false,
      text:
        `핀큐AI 안에서 가상으로 체결됩니다 — 증권사에 주문이 나가지 않습니다. ${SEED_TEXT} ` +
        '연결 키는 쓰지 않으므로 입력하지 않으셔도 됩니다.',
    };
  }

  // 국내주식 HTS(OCX) — 모의를 켜면 브리지·HTS 에 붙지 않고 내장 가상체결로 간다.
  if (assetClass === 'stock' && connectionType === 'ocx') {
    return {
      kind: 'builtin',
      needsKey: false,
      needsSecret: false,
      text:
        `핀큐AI 안에서 가상으로 체결됩니다 — 영웅문/HTS 와 브리지에는 붙지 않습니다. ${SEED_TEXT} ` +
        '증권사 모의투자로 돌리시려면 HTS 로그인 창에서 모의투자를 고르고 이 토글은 꺼 주세요.',
    };
  }

  // 국내주식 OpenAPI — 증권사 모의투자 도메인. 모의 전용 앱키가 따로 있다.
  if (assetClass === 'stock') {
    return {
      kind: 'broker-demo',
      needsKey: true,
      needsSecret: true,
      text:
        '증권사 모의투자 서버에 붙습니다 — 실전 앱키가 아니라 증권사에서 따로 발급받은 ' +
        '모의투자 전용 앱키/시크릿이 필요합니다. 잔고는 증권사 모의투자 계좌를 그대로 따릅니다.',
      keyWarning:
        '모의투자 전용 앱키를 넣어 주세요. 실전 앱키를 넣으면 시세가 0원으로 뜨고 주문이 거부됩니다.',
    };
  }

  // 해외주식 — 알파카는 페이퍼 계정 키, 한국투자(kis_us)는 모의투자 앱키.
  if (assetClass === 'us_stock') {
    const isKis = bt === 'kis_us';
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
    };
  }

  // 코인 국내(업비트·빗썸·코인원) — 실시세 기반 가상체결. 키를 쓰지 않는다.
  // ★씨드머니를 «시작합니다» 라고 말하지 않는다★ 이 계좌만 **계정당 하나**다
  // (2026-09-20 백엔드 소스로 셌다): `unified_registry._paper_crypto_broker(user_id)`
  // → `PaperCryptoBroker(user_id=…)` → `_load_from_db()` → `load_account(db, user_id,
  // 'crypto')` 한 행. 주식 모의는 `_mock_cache_key(..., instance_id)` 로 인스턴스마다
  // 갈리고 DB 를 안 타므로 «1,000만원으로 시작» 이 참이지만, 코인은 **두 번째 인스턴스에
  // 새 1,000만원이 생기지 않는다** — 쓰던 잔고에서 이어진다(PC `sharedPaperAccount.ts`
  // 가 같은 사실 때문에 합계에서 한 번만 센다).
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
    };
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
    };
  }

  return null;
}

/** 백엔드가 broker_type 만 보고 내장 가상체결로 보내는 조합(토글과 무관하다). */
export function isAlwaysPaperBroker(
  assetClass: AssetClass | '' | undefined,
  brokerId?: string,
): boolean {
  return assetClass === 'stock' && (brokerId || '').toLowerCase() === 'mock';
}

export interface PaperFieldPlan {
  /** 지금 이 조합이 실제로 모의로 도는가(null 이면 실계좌로 나간다) */
  paper: PaperModeInfo | null;
  /** 이 등록에 App Key 를 실제로 쓰는가 */
  needsKey: boolean;
  needsSecret: boolean;
  /** 모의투자 토글 아래 한 줄(빈 문자열이면 아무 말도 하지 않는다) */
  toggleText: string;
}

/**
 * 화면이 물어보는 것 한 벌 — 키/시크릿이 실제로 필요한지와 토글 아래 문구.
 *
 * ★넓혀 말하지 않는다★ 실계좌 경로의 판정은 종전 그대로다(국내주식 OCX 만 키 면제).
 * 모의일 때만 `paperModeInfo` 의 실측 규칙으로 바뀐다.
 */
export function paperFieldPlan(
  assetClass: AssetClass | '' | undefined,
  connectionType: 'openapi' | 'ocx' | '' | undefined,
  brokerId: string | undefined,
  isMock: boolean,
): PaperFieldPlan {
  const info = paperModeInfo(assetClass, connectionType, brokerId);
  const alwaysPaper = isAlwaysPaperBroker(assetClass, brokerId);
  const paper = isMock || alwaysPaper ? info : null;

  // 실계좌 경로 — 종전 판정 그대로(국내주식 OCX 는 HTS 가 로그인하므로 키가 없다).
  const ocxLogin = assetClass === 'stock' && connectionType === 'ocx';

  let toggleText = '';
  if (paper) {
    toggleText = isMock
      ? `🧪 ${paper.text}`
      : `🧪 이 증권사는 모의투자 토글과 무관하게 ${paper.text}`;
  } else if (info) {
    toggleText = `켜면 ${info.text}`;
  }

  return {
    paper,
    needsKey: paper ? paper.needsKey : !ocxLogin,
    needsSecret: paper ? paper.needsSecret : !ocxLogin,
    toggleText,
  };
}
