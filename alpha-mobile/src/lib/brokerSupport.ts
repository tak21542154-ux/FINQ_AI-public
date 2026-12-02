/**
 * brokerSupport — 폰 「인스턴스 추가」의 증권사 칸이 **백엔드에 실제로 붙을 수 있는
 * 것만** 고르게 한다 (순수)
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2 — 폰이 보내는 id 전수 대조)★ 추측 0건.
 * `client.ts` 의 `BROKERS` 21개를 백엔드 표와 하나씩 맞춰 봤다. 20개는 맞고
 * **`nxt` 하나가 어긋난다.**
 *
 *   · `UnifiedRegistry.asset_class_for('nxt')` → **'unknown'**
 *   · `UnifiedRegistry.STOCK_BROKERS`          → 0건
 *   · `UnifiedRegistry.BRIDGE_OCX_BROKERS`     → 0건 (HTS/OCX 경로도 없다)
 *   · `broker_registry.BROKER_MAP`             → 0건 (어댑터 클래스 자체가 없다)
 *   · `broker_factory.get_broker('nxt')`       → `ValueError: 지원하지 않는 증권사`
 *
 * 실제로 불러 봤다 — `get_adapter(broker_type='nxt', asset_class='stock')` 는
 * 모의/실전 × OpenAPI/OCX **네 조합 모두 `None`** 이다.
 *
 * ★그런데 `nxt` 는 「아직 연동 안 된 증권사」가 아니다★ 백엔드에서 NXT 는
 * **거래소(venue)** 다 — `app/core/venues.py` 의 `VENUES['nxt']`(대체거래소 ATS,
 * 08:00~20:00)이고, 인스턴스가 아니라 **주문**에 붙는 값이다
 * (`models.py:520` 의 `venue: 'krx' | 'nxt' | 'auto'`). 증권사는 오히려 NXT 의
 * **회원사**로 따로 있다(`NXT_MEMBER_BROKERS`). 즉 화면이 거래소를 증권사 칸에
 * 섞어 놓은 것이고, 고르면 계좌만 만들어지고(`POST /api/instances` 는 DB 한 줄을
 * 쓸 뿐 증권사에 붙지 않는다) 인스턴스는 영영 시작되지 않는다.
 *
 * 없는 것을 만들 수는 없으니 **화면이 사실을 말하게** 한다(§178): 고를 수 없게 막고,
 * NXT 를 실제로 쓰는 자리(예약매매 등록의 「거래소」 칸)를 알려 준다.
 *
 * ★이 목록을 늘리지 마라★ 여기 적히는 것은 "붙을 수 없다"고 **소스에서 확인한 것**
 * 뿐이다. 백엔드에 경로가 생기면 이 목록에서 **빼야** 한다.
 * (PC 쪽 같은 판정은 `alpha-desktop/src/lib/brokerSupport.ts` — 거기는 유안타·KB 다.
 *  폰 목록에는 그 둘이 애초에 없어서 여기 적지 않는다.)
 */

import { BROKERS } from '../api/client';

export interface BrokerSupport {
  /** 고를 수 있는가 */
  selectable: boolean;
  /**
   * 왜 못 쓰는가 — 안내 문구를 고르는 데 쓴다 (못 고를 때만).
   * `no_adapter_us` 는 **해외주식**이라 [시작] 을 눌렀을 때 벌어지는 일이 다르다
   * (백엔드가 그 갈래만 예외를 올려 «시작 실패» 로 되돌린다 — `deadInstanceNotice` 참고).
   */
  kind?: 'venue' | 'no_adapter' | 'no_adapter_us' | 'ocx_kiwoom_only';
  /** 카드에 붙는 짧은 꼬리표 (못 고를 때만) */
  badge?: string;
  /** 왜 못 쓰는지 — 고객 말로 (못 고를 때만) */
  text?: string;
}

const SUPPORTED: BrokerSupport = { selectable: true };

/** 증권사가 아니라 **거래소**인데 증권사 칸에 섞여 있던 id (2026-09-06 실측) */
const VENUE_NOT_BROKER: Record<string, BrokerSupport> = {
  nxt: {
    selectable: false,
    kind: 'venue',
    badge: '거래소',
    // ★이름을 문장 안에 다시 적지 않는다★ 이 `text` 는 이름 뒤에 붙는 자리가 셋이다 —
    //   `deadInstanceNotice` 의 「<이름> 는 …」, `instance-add` 의 Alert 제목
    //   「<이름> 는 고르실 수 없습니다」, `unselectableNote` 의 label 「<이름> 는 증권사가
    //   아닙니다」. 안에서 이름을 되풀이하면 「넥스트레이드 (NXT) 는 넥스트레이드(NXT)는…」
    //   이 된다(실제로 그렇게 나가고 있었다). PC 와 같은 규약으로 이름을 뺀다.
    // ★「여기서 고르면」이라고 하지 않는다★ 이 문장은 고르는 화면 말고 **이미 만들어진
    //   계좌를 판정하는 목록**에서도 그대로 쓰인다. 거기엔 고를 자리가 없다.
    text:
      '증권사가 아니라 대체거래소(ATS)입니다 — 계좌를 여는 곳이 아니라 주문이 ' +
      '체결되는 곳입니다. 이 이름으로는 연결할 증권사가 없어 계좌만 ' +
      '만들어지고 인스턴스가 시작되지 않습니다. 키움·한국투자처럼 실제로 계좌가 ' +
      '있는 증권사로 등록해 주세요. NXT 로 주문을 보내는 것은 예약매매를 등록할 때 ' +
      '「거래소」 칸에서 KRX·NXT·자동 중에 고르시면 됩니다.',
  },
};

/**
 * 백엔드에 **어댑터 클래스 자체가 없는** 증권사 id (2026-09-06 실측, 이 회차에 다시 셌다)
 *
 * ★왜 폰 목록에 없는 id 가 여기 적혀 있나★ 폰 「인스턴스 추가」의 증권사 칸에는
 * 이 둘이 없다. 그런데 **인스턴스 목록에는 뜬다** — 계좌는 PC 에서도 만들 수 있고
 * (`alpha-desktop` 의 `BROKERS` 에는 유안타·KB 가 있었다), 목록은 같은 백엔드
 * `GET /api/instances` 한 벌이다. 즉 폰은 **자기가 못 만드는 계좌를 그리게 된다.**
 * 만드는 것을 막는 판정(위 `VENUE_NOT_BROKER`)과 **이미 있는 것을 판정하는 일**은
 * 대상이 다르다.
 *
 * 백엔드를 다시 셌다 — 유안타(`yuanta`)·KB(`kb`) 는 네 표 어디에도 0건이다:
 *   · `app/adapters/broker_registry.BROKER_MAP`          → 0건
 *   · `app/services/broker_factory._BROKER_MAP`(폴백)    → 0건
 *   · `app/adapters/unified_registry.STOCK_BROKERS`      → 0건
 *   · `app/adapters/unified_registry.BRIDGE_OCX_BROKERS` → 0건
 * → `create_adapter('yuanta')` 는 `ValueError: 지원하지 않는 증권사` 다.
 *
 * ★이 목록을 늘리지 마라★ 소스에서 확인한 것만 적는다. 어댑터가 생기면 **뺀다.**
 */
const NO_ADAPTER: Record<string, BrokerSupport> = {
  yuanta: {
    selectable: false,
    kind: 'no_adapter',
    badge: '미연동',
    text:
      '아직 연동되지 않았습니다 — 계좌를 등록해도 인스턴스가 시작되지 않고, ' +
      '시세·잔고 조회와 주문이 한 건도 되지 않습니다. ' +
      '앱키(OpenAPI)와 HTS 로그인(OCX) 두 방식 모두 해당됩니다.',
  },
  kb: {
    selectable: false,
    kind: 'no_adapter',
    badge: '미연동',
    text:
      '아직 연동되지 않았습니다 — 계좌를 등록해도 인스턴스가 시작되지 않고, ' +
      '시세·잔고 조회와 주문이 한 건도 되지 않습니다. ' +
      '앱키(OpenAPI)와 HTS 로그인(OCX) 두 방식 모두 해당됩니다.',
  },
};

/**
 * 백엔드 표에는 이름이 있는데 **어댑터 파일이 0건**인 **해외주식** 증권사 id
 * (2026-09-10 실측 · BACKLOG ㋐-3′ᵃ¹ᵖ)
 *
 * ★왜 위 `NO_ADAPTER`(유안타·KB)와 갈라 적는가★ 사유가 같아 보이지만 문구가 같으면
 * 거짓말이 된다 — 그 문장은 「앱키(OpenAPI)와 HTS 로그인(OCX) 두 방식 모두」라고
 * 적는데, **해외주식에는 OCX 경로 자체가 없다**(`BRIDGE_OCX_BROKERS` 는 국내주식
 * 전용). 없는 방식을 두고 「그것도 안 됩니다」라고 하면 §178 위반이다.
 * (PC 는 조각 `8efef58b0` 에서 같은 이유로 갈라 적었다. 폰만 남아 있었다.)
 *
 * ★실측 — 추측 0건, 백엔드 소스로 셌다★
 *   · `UnifiedRegistry.US_STOCK_NO_ADAPTER = {"tdameritrade","ibkr","schwab"}`
 *     (`unified_registry.py:111`) — `app/adapters/` 에 세 증권사의 어댑터 파일은 0건.
 *   · `create_adapter()` · `get_adapter_async()` 가 그 셋을 **`None` 으로 거절**한다
 *     (`unified_registry.py:317,499`) — 예전엔 Alpaca 로 떨어져 고객의 IBKR 앱키가
 *     Alpaca 로 나갔다(조각 `0df0573f6` 가 닫았다).
 *   · 새로 만드는 것은 `POST /api/instances` 가 400 으로 막는다(`instances.py:175`).
 *
 * ★그런데도 이 목록이 필요하다★ 폰 `BROKERS` 에 이 셋은 **0건**이라 「인스턴스 추가」
 * 화면은 한 픽셀도 안 바뀐다. 이것은 「목록에서 뺀다」가 아니라 **이미 만들어져 있는
 * 계좌를 볼 때 사실을 말하게 한다**는 뜻이다 — 계좌 목록은 PC·폰이 같은
 * `GET /api/instances` 한 벌이고, 400 게이트 **이전에** 만들어진 행은 그대로 남아
 * 있다(운영 DB 미측 — BACKLOG ㋐-3″). 그 행을 폰은 여태 초록 「실행중」으로 셌다.
 *
 * ★이 목록을 늘리지 마라★ 어댑터가 생기면 백엔드 `US_STOCK_NO_ADAPTER` 에서 빠지므로
 * 여기서도 **빼야** 한다.
 */

/**
 * 해외주식으로 **고를 수 있는** 증권사 이름을 고객 말로 이어 붙인 한 줄.
 *
 * ★손으로 적지 않는다(`ᵈʳᵛ-n²` 규약 — PC `alpha-desktop/src/types/index.ts`
 * 의 `US_STOCK_BROKER_NAMES` 와 같은 패턴)★ 아래 `US_STOCK_NO_ADAPTER_TEXT` 와
 * `deadInstanceNotice` 의 `whatToDo` 둘 다 이 이름을 문자열로 손수 적고 있었다
 * (2026-10-27 실측 — Q-151). 데스크톱은 같은 문제를 이미 이 패턴으로 고쳤다.
 *
 * ★지어내지 않는다(§178)★ 값은 전부 위 `BROKERS` 가 실제로 그리는 이름과 순서다.
 */
export const US_STOCK_BROKER_NAMES: string =
  BROKERS.filter((b) => b.assetClass === 'us_stock').map((b) => b.name).join(' 또는 ')

const US_STOCK_NO_ADAPTER_TEXT =
  '아직 연동되지 않은 해외 증권사입니다 — 핀큐AI 가 이 증권사에 연결할 길이 아직 없어, ' +
  '계좌가 남아 있어도 시세·잔고 조회와 주문이 한 건도 되지 않습니다. ' +
  `해외주식은 ${US_STOCK_BROKER_NAMES} 으로 연결하실 수 있습니다.`;

const US_STOCK_NO_ADAPTER: Record<string, BrokerSupport> = {
  ibkr: { selectable: false, kind: 'no_adapter_us', badge: '미연동', text: US_STOCK_NO_ADAPTER_TEXT },
  schwab: { selectable: false, kind: 'no_adapter_us', badge: '미연동', text: US_STOCK_NO_ADAPTER_TEXT },
  tdameritrade: { selectable: false, kind: 'no_adapter_us', badge: '미연동', text: US_STOCK_NO_ADAPTER_TEXT },
};

/**
 * 남은 방식이 **HTS 로그인(OCX)** 하나뿐인데, 그 경로가 **키움 전용**인 국내주식
 * 증권사 (2026-09-10 실측 · BACKLOG ㋐-4′ᵇ)
 *
 * ★왜 위 `NO_ADAPTER`(유안타·KB)와 갈라 적는가★ 사유가 다르다. 유안타·KB 는 어댑터
 * 파일이 **0건**이고, 이 둘은 어댑터가 **있다**
 * (`broker_registry.BROKER_MAP['samsung'|'mirae']` · `STOCK_BROKERS` 에도 있다).
 * 「어댑터가 없어서」라고 적으면 사실이 아니다(§178).
 *
 * ★실측 — 추측 0건, 백엔드 소스로 셌다★
 *   · 앱키(OpenAPI) 쪽은 **이미 막았다** — 어댑터가 치는 주소
 *     (`samsung_broker.py:7` `https://openapi.samsungpop.com` ·
 *      `mirae_broker.py:7` `https://openapi.miraeasset.com`)가 이름 조회 실패다
 *     (폰은 조각 `e71fbe0b3` 에서 `loginMethodHost.ts` 로 그 방식을 뺐다).
 *   · 그래서 **남은 길은 OCX 하나**였다. 이 회차가 그 길을 처음으로 쟀다:
 *     - `unified_registry.py:180,266,411` — `ct=="ocx" && bt in BRIDGE_OCX_BROKERS`
 *       이면 **`KiwoomBridgeBroker` 한 벌**을 만든다.
 *     - `KiwoomBridgeBroker.__init__` 에 **`broker_type` 인자가 없다** — 그 파일 전체에
 *       `samsung`·`mirae`·`broker_type` **0건**. 어느 증권사를 골랐는지가 **전달되지
 *       않는다.**
 *     - 붙는 곳은 고객 PC `localhost:5000` 한 곳이고, 그 브릿지가 여는 OCX 는
 *       **`KHOPENAPI.KHOpenAPICtrl.1`**(`broker_bridge/bridge_server.py:259`) —
 *       **키움 OpenAPI+ 컨트롤 한 벌**이다. 삼성 POP·미래에셋 HTS 를 여는 코드는 0건.
 *   → 두 방식이 **모두** 벽이므로 고르지 못하게 막는다.
 *
 * ★2026-09-10 재실측 — 위 문단의 전제가 둘에 대해 «거짓»이었다(BACKLOG ㋐-2ᵃ¹)★
 * 여기 원래 「한투·이베스트·대신·NH·토스·DB 에는 앱키라는 살아 있는 길이 따로
 * 있다」고 적혀 있었다. **그 전제를 아무도 재 본 적이 없었고, 대신증권·NH투자증권은
 * 거짓이었다.** 실제로 이름 조회를 했다:
 *   · `openapi.ds.co.kr`(`daishin_broker.py:7`)  → **이름 조회 실패**
 *   · `openapi.nhqv.com`(`nh_broker.py:7`)       → **이름 조회 실패**
 * 우리 망 문제가 아니다 — 부모 도메인은 살아 있고(`ds.co.kr` 121.125.65.190 ·
 * `nhqv.com` 183.98.225.151), 실제로 쓰는 `openapi.kiwoom.com`·
 * `openapi.koreainvestment.com`·`openapi.db-fi.com`·`openapi.ls-sec.co.kr` 은 전부
 * 정상 조회됐다. **`openapi.*` 서브도메인만 없다** — 삼성·미래에셋과 똑같은 벽이다.
 * 남은 길은 OCX 하나인데 `BRIDGE_OCX_BROKERS` 에 있어 그 경로도 키움 컨트롤 한 벌
 * → 두 방식이 모두 벽이다. 백엔드는 이 실측대로 `STOCK_NO_ENDPOINT` 에 넣어
 * **새로 만드는 것을 막는다**(조각 `4b9239644`). 이 표는 그 짝이다 — 폰 `BROKERS` 에
 * 대신·NH 는 0건이라 **새로 고를 수는 없었지만**, 계좌 목록은 PC·폰이 같은
 * `GET /api/instances` 한 벌이라 **이미 만들어져 있는** 그 계좌를 폰이 그대로
 * 그리고 있었다. 이제 사실을 말한다.
 *
 * ★별칭까지 전부 적는다★ 백엔드는 broker_type 을 정규화하지 않고 받은 그대로
 * 저장한다(`instances.py` · `instance_manager.create_instance`). 별칭으로 들어온
 * 행이 판정을 그냥 지나가지 않도록 `STOCK_NO_ENDPOINT` 여덟 개를 **그대로 옮긴다**
 * (`unified_registry.py:153`) — 두 표가 어긋나면 백엔드는 막는데 화면은 초록이다.
 *
 * ★이 목록을 늘리지 마라★ `BRIDGE_OCX_BROKERS` 에는 한투·이베스트·토스·DB 도 있고
 * 그 OCX 경로도 똑같이 키움 컨트롤 한 벌이지만, 그 넷은 앱키 호스트가 **실재하는
 * 것을 같은 실측으로 확인했다.** 여기 적는 것은 「두 방식이 **모두** 벽인 것」,
 * 그것도 **호스트를 직접 조회해 본 것**뿐이다. 토스는 호스트가 살아 있고 어댑터가
 * 헤더·경로를 틀리는 것이라 사유가 다르다(BACKLOG ㋐-2ᵃ³).
 * (PC 쪽 같은 판정은 `alpha-desktop/src/lib/brokerSupport.ts:OCX_KIWOOM_ONLY_BROKER_IDS`
 *  — 두 벌이 어긋나면 PC 와 폰이 다른 말을 한다. 여덟 개를 같이 맞춰 두었다.)
 */
const OCX_KIWOOM_ONLY_TEXT =
  '아직 연동되지 않았습니다 — 앱키(OpenAPI) 는 증권사 접속 주소가 실재하지 않아 ' +
  '막혀 있고, 남은 HTS 로그인(OCX) 은 키움 OpenAPI+ 에만 붙습니다(어느 증권사를 ' +
  '고르셨는지가 그 경로에는 전달되지 않습니다). 계좌를 등록해도 이 증권사에는 ' +
  '시세·잔고 조회와 주문이 한 건도 닿지 않고, PC 에 키움 프로그램이 함께 떠 ' +
  '있으면 주문이 키움 계좌로 나갈 수 있습니다.';

const OCX_KIWOOM_ONLY_IDS: readonly string[] = [
  'samsung', 'samsungpop',
  'mirae', 'miraeasset',
  'daishin', 'cybos',
  'nh', 'nhqv',
];

const OCX_KIWOOM_ONLY: Record<string, BrokerSupport> = Object.fromEntries(
  OCX_KIWOOM_ONLY_IDS.map((id) => [
    id,
    { selectable: false, kind: 'ocx_kiwoom_only', badge: '미연동', text: OCX_KIWOOM_ONLY_TEXT } as BrokerSupport,
  ]),
);

/**
 * 증권사 하나의 지원 여부.
 * 모르는 id 는 **막지 않는다** — 근거 없이 못 쓴다고 말하지 않는다(§178).
 */
export function brokerSupport(brokerId: string | null | undefined): BrokerSupport {
  const id = (brokerId ?? '').trim().toLowerCase();
  return (
    VENUE_NOT_BROKER[id] ??
    US_STOCK_NO_ADAPTER[id] ??
    NO_ADAPTER[id] ??
    OCX_KIWOOM_ONLY[id] ??
    SUPPORTED
  );
}

/** 지금 화면에 그려진 것 중 고를 수 없는 것들 (안내 문단용) */
export function unselectableIn(
  brokers: ReadonlyArray<{ id: string; name: string }>,
): Array<{ id: string; name: string }> {
  return brokers
    .filter((b) => !brokerSupport(b.id).selectable)
    .map((b) => ({ id: b.id, name: b.name }));
}

/**
 * 이 자산군에서 **기본으로 골라 둘** 증권사. 못 고르는 것을 기본값으로 세우면
 * 고객이 아무것도 안 건드리고 [등록] 을 눌렀을 때 죽은 인스턴스가 만들어진다.
 * 고를 수 있는 것이 하나도 없으면 `null` — 없는 것을 지어내지 않는다.
 */
export function firstSelectable<T extends { id: string }>(
  brokers: ReadonlyArray<T>,
): T | null {
  return brokers.find((b) => brokerSupport(b.id).selectable) ?? null;
}

/**
 * 못 고르는 항목 안내 문단. 하나도 없으면 **아무 말도 하지 않는다**(null).
 * 목록에서 빼 버리면 고객은 "내가 아는 그것이 왜 없지" 를 묻게 되므로, 남겨 두고
 * 왜 못 고르는지·어디서 쓰는지를 적는다.
 */
export function unselectableNote(
  brokers: ReadonlyArray<{ id: string; name: string }>,
): { icon: string; label: string; text: string } | null {
  const blocked = unselectableIn(brokers);
  if (blocked.length === 0) return null;
  // ★막는 이유가 두 종류다★ 거래소를 증권사 칸에 섞어 둔 것(`venue`)과, 증권사는
  // 맞는데 백엔드에 어댑터가 없는 것(`no_adapter`)은 다른 사실이다. 하나의 문장으로
  // 뭉뚱그리면 둘 중 하나에 대해 거짓말이 된다 — 종류별로 나눠 적는다(§178).
  // ★2026-09-10 추가★ 사유가 셋이 됐다. 「어댑터가 없다」와 「어댑터는 있는데 닿는
  // 곳이 없다(삼성·미래에셋)」를 한 문장에 넣으면 한쪽이 거짓이 된다.
  const venue = blocked.filter((b) => brokerSupport(b.id).kind === 'venue');
  const ocxOnly = blocked.filter((b) => brokerSupport(b.id).kind === 'ocx_kiwoom_only');
  const noAdapter = blocked.filter((b) => {
    const k = brokerSupport(b.id).kind;
    return k !== 'venue' && k !== 'ocx_kiwoom_only';
  });
  const parts: string[] = [];
  if (venue.length > 0) parts.push(`${venue.map((b) => b.name).join(' · ')} 는 증권사가 아닙니다`);
  if (noAdapter.length > 0) parts.push(`${noAdapter.map((b) => b.name).join(' · ')} 는 아직 연동되지 않았습니다`);
  if (ocxOnly.length > 0) {
    parts.push(`${ocxOnly.map((b) => b.name).join(' · ')} 는 붙을 수 있는 접속 방식이 없습니다`);
  }
  // ★같은 문장을 두 번 적지 않는다★ 삼성·미래에셋은 글자까지 같은 사유라, 그대로
  // 이으면 고객이 같은 문단을 두 번 읽는다.
  const seen = new Set<string>();
  const text: string[] = [];
  for (const b of blocked) {
    const t = brokerSupport(b.id).text;
    if (t && !seen.has(t)) { seen.add(t); text.push(t); }
  }
  return {
    icon: venue.length > 0 ? '🏛' : '🚧',
    label: parts.join(' · '),
    text: text.join(' '),
  };
}

/**
 * 자산군 칸에 적을 「여기서 고를 수 있는 증권사」 한 줄.
 *
 * ★손으로 적지 않는다(PC 가 먼저 고친 그 규약 — `alpha-desktop/src/types/index.ts`
 * 의 `US_STOCK_BROKER_NAMES`)★ 「인스턴스 추가」 첫 화면의 자산군 칸 다섯은 여태
 * 증권사 이름을 **문자열로 손수 적었다.** 그래서 `BROKERS` 와 어긋나 있었다 —
 * 2026-09-25 실측(소스로 셌다 · 추측 0건):
 *   · 「국내주식 — 키움·한투·LS·미래에셋」 … **미래에셋증권은 다음 화면이 막는다**
 *     (`OCX_KIWOOM_ONLY` — 「미연동」 배지). 칸이 일러 준 증권사를 고르러 들어가면
 *     고를 수 없다. 반대로 실제로 고를 수 있는 **DB증권·모의투자**는 안 적혀 있었다.
 *   · 「해외주식 — Alpaca (미국 NASDAQ/NYSE)」 … 이 자산군은 **한국투자 해외주식**도
 *     고를 수 있고, `firstSelectable` 이 기본값으로 세우는 것이 바로 그쪽이다.
 *     한투 계좌로 미국 주식을 하려는 고객은 이 칸을 읽고 「안 된다」고 판단했다.
 *   · 「코인 현물 — Binance·Coinbase·Kraken」 … 실제로는 여섯이다(바이비트 현물·
 *     OKX 현물·KuCoin 이 빠졌고, 이름도 목록은 「바이낸스 현물」이다).
 *   · 「코인 선물 — 바이낸스·바이비트·OKX」 … 탭비트가 빠졌다.
 *
 * ★지어내지 않는다(§178)★ 값은 전부 `BROKERS` 가 바로 다음 화면에 그리는 이름이고,
 * **고를 수 있는 것만** 센다(`brokerSupport().selectable`). 증권사가 늘거나 어댑터가
 * 생겨 막힌 것이 풀리면 이 줄이 **따라서** 바뀐다.
 *
 * @param max 다 적으면 칸을 넘치므로 앞 몇 개만 적고 나머지는 **수로** 말한다.
 *   줄이면서 「그것뿐」이라고 말하지 않기 위한 것이다.
 */
export function selectableBrokerSummary(
  brokers: ReadonlyArray<{ id: string; name: string }>,
  max: number = 2,
): string {
  const names = brokers
    .filter((b) => brokerSupport(b.id).selectable)
    .map((b) => b.name.trim())
    .filter((n) => n.length > 0);
  if (names.length === 0) return '';
  if (names.length <= max) return names.join('·');
  return `${names.slice(0, max).join('·')} 외 ${names.length - max}곳`;
}
