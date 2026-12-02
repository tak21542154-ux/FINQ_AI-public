/**
 * brokerSupport — 화면 목록의 증권사가 **백엔드에 실제로 붙을 수 있는지** 판정 (순수)
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-1)★ 추측 0건, 백엔드 소스로 셌다.
 * `BrokerPicker` 의 증권사 카드는 `BROKERS`(types/index.ts)를 그대로 그린다. 그런데
 * 그 목록의 **유안타증권(`yuanta`)·KB증권(`kb`)** 은 백엔드의 네 표 어디에도 없다:
 *   - `app/adapters/broker_registry.BROKER_MAP`        → 0건 (어댑터 클래스 자체가 없다)
 *   - `app/services/broker_factory._BROKER_MAP`(폴백)  → 0건
 *   - `app/adapters/unified_registry.STOCK_BROKERS`    → 0건 (자산군 판정도 'unknown')
 *   - `app/adapters/unified_registry.BRIDGE_OCX_BROKERS` → 0건 (HTS/OCX 경로도 없다)
 * → `create_adapter('yuanta')` 는 `ValueError: 지원하지 않는 증권사` 다.
 *   (백엔드 `tests/test_broker_alias_routing.py::TestStillUnsupported` 가 못박는다.)
 *
 * 즉 고객이 이 둘을 고르면 **계좌는 만들어지는데**(`POST /api/instances` 는 DB 한 줄을
 * 쓸 뿐 증권사에 붙지 않는다) **인스턴스가 영영 시작되지 않는다.** 앱키(OpenAPI)든
 * HTS(OCX)든 마찬가지다 — 어느 쪽 경로도 없다.
 *
 * 없는 것을 만들 수는 없으니 **화면이 사실을 말하게** 한다(§178): 미지원 증권사는
 * 카드에 그렇게 적고 선택을 막는다.
 *
 * ★2026-09-06 추가 실측 — `nxt` (직전 회차 `32e5a171d` 가 남긴 「PC 는 아직 안 다룬다」)★
 * 데스크톱 `src/` 전체에 `nxt` 는 **0건**이다(대소문자 무시) — PC 는 그 계좌를 만들
 * 수도 없고, **이미 만들어져 있는 계좌에 대해서도 아무 말을 안 했다.** 그런데 폰
 * `BROKERS` 에는 `{ id: 'nxt' }` 가 있어(`alpha-mobile/src/api/client.ts:1837`) 계좌가
 * 만들어져 있을 수 있고, 인스턴스 목록은 PC·폰이 같은 `GET /api/instances` 한 벌이다.
 * 즉 **폰에서 만든 계좌를 PC 로 보면 여느 계좌와 똑같이 그려지고 [시작] 도 눌렸다.**
 *
 * 백엔드를 다시 셌다 — `nxt` 도 네 표 모두 0건이다(위 유안타·KB 와 같은 벽).
 * ★다만 사유가 다르다★ `nxt` 는 「아직 연동 안 된 증권사」가 아니라 **거래소**다:
 * `app/core/venues.py:114` 의 `VENUES['nxt']`(넥스트레이드 ATS, 08:00~20:00)이고,
 * 인스턴스가 아니라 **주문**에 붙는 값이다(`venue: 'krx' | 'nxt' | 'auto'`).
 * 「연동되면 열립니다」라고 말하면 영영 오지 않을 것을 기다리게 하는 거짓말이다(§178).
 * ★위 「데스크톱 `src/` 에 `nxt` 0건」은 2026-09-06 의 수다 — 지금은 아니다★ 그 뒤
 * PC 도 예약매매의 접수 거래소를 고르고 바꾸게 됐다(`lib/scheduledVenue.ts`).
 * 계좌 쪽은 그대로다 — `nxt` 로 **계좌를 만드는** 길은 여전히 없다.
 *
 * ★이 목록을 늘리지 마라★ 여기 적히는 것은 "붙을 수 없다"고 **소스에서 확인한 것**
 * 뿐이다. 백엔드에 어댑터가 생기면 이 목록에서 **빼야** 한다(백엔드 쪽 테스트가
 * 먼저 깨져 알려 준다).
 */

import { US_STOCK_BROKER_NAMES } from '../types'

/** 백엔드에 어댑터가 아예 없는 **국내주식** 증권사 id (2026-09-06 실측) */
export const UNSUPPORTED_BROKER_IDS: readonly string[] = ['yuanta', 'kb'] as const

/**
 * 백엔드 표에는 이름이 있는데 어댑터 파일이 0건인 **해외주식** 증권사 id
 * (2026-09-10 실측 · BACKLOG ㋐-3′ᵃ¹)
 *
 * ★왜 위 목록과 갈라 적는가★ 사유가 같아 보이지만 문구가 같으면 거짓말이 된다 —
 * 유안타·KB 안내문은 「앱키(OpenAPI)와 HTS 로그인(OCX) 두 방식 모두」라고
 * 적는데, **해외주식에는 OCX 경로 자체가 없다**(`BRIDGE_OCX_BROKERS` 는
 * 국내주식 전용). 없는 방식을 「그것도 안 됩니다」라 적으면 §178 위반이다.
 * 또 `BROKERS`(PC 증권사 목록)에는 이 셋이 애초에 **0건**이라
 * 「목록에서 뺀다」는 뜻이 아니고, 「**이미 만들어져 있는** 계좌를 볼 때
 * 사실을 말하게 한다」는 뜻이다.
 *
 * ★실측 — 추측 0건, 백엔드 소스로 셌다★
 *   - `UnifiedRegistry.US_STOCK_NO_ADAPTER = {"tdameritrade","ibkr","schwab"}`
 *     (`unified_registry.py:111`) — `app/adapters/` 에 세 증권사의 어댑터 파일은 0건.
 *   - `create_adapter()` · `get_adapter_async()` 가 그 셋을 **`None` 으로 거절**한다
 *     (`unified_registry.py:317,499`). 예전엔 Alpaca 로 떨어졌다 — 고객의 IBKR
 *     앱키가 Alpaca 로 나가던 자리다(조각 `0df0573f6` 가 닫았다).
 *   - 새로 만드는 것은 `POST /api/instances` 가 400 으로 막는다(`instances.py:175`).
 *     ★그래도 이 목록이 필요하다★ 그 게이트 **이전에** API 를 직접 쳐서
 *     만들어진 `TradingInstance` 행은 그대로 남아 있고(운영 DB 미측 — BACKLOG ㋐-3″),
 *     목록은 PC·폰이 같은 `GET /api/instances` 한 벌이라 화면이 그것을 그린다.
 *   - 어드민은 이미 같은 판정을 한다(`instance_admin_view.adapter_missing` → 「매매 안 됨」).
 *     **운영자 화면만 사실을 말하고 고객 화면은 초록이었던 것**을 이제 맞춘다.
 *
 * 어댑터가 생기면 백엔드 `US_STOCK_NO_ADAPTER` 에서 빠지므로 여기서도 **빼야** 한다.
 */
export const US_STOCK_NO_ADAPTER_BROKER_IDS: readonly string[] =
  ['ibkr', 'schwab', 'tdameritrade'] as const

/**
 * 남은 방식이 **HTS 로그인(OCX)** 하나뿐인데, 그 경로가 **키움 전용**인 국내주식
 * 증권사 id (2026-09-10 실측 · BACKLOG ㋐-4′ᵇ)
 *
 * ★왜 위 두 목록과 또 갈라 적는가★ 사유가 다르다. 유안타·KB 는 어댑터 파일이
 * **0건**이고, 이 둘은 어댑터가 **있다**(`broker_registry.BROKER_MAP['samsung'|'mirae']`).
 * 「어댑터가 없어서」라고 적으면 사실이 아니다(§178).
 *
 * ★실측 — 추측 0건, 소스로 셌다★
 *   · 앱키(OpenAPI) 쪽은 **이미 막았다** — 어댑터가 치는 주소
 *     (`samsung_broker.py:7` `https://openapi.samsungpop.com` ·
 *      `mirae_broker.py:7` `https://openapi.miraeasset.com`)가 **이름 조회 실패**다
 *     (조각 `3e255404d`·`e71fbe0b3` — PC·폰에서 그 방식을 뺐다).
 *   · 그래서 **남은 길은 OCX 하나**였다. 이 회차가 그 길을 처음으로 쟀다:
 *     - `unified_registry.py:180,266,411` — `ct=="ocx" && bt in BRIDGE_OCX_BROKERS`
 *       이면 **`KiwoomBridgeBroker` 한 벌**을 만든다.
 *     - `KiwoomBridgeBroker.__init__`(`kiwoom_bridge_broker.py`)에 **`broker_type`
 *       인자가 없다** — 파일 전체에 `samsung`·`mirae`·`broker_type` **0건**.
 *       즉 고객이 어느 증권사를 골랐는지가 그 경로에 **전달되지 않는다.**
 *     - 붙는 곳은 고객 PC 의 `localhost:5000` 한 곳이고(`DEFAULT_BRIDGE_URL`),
 *       그 브릿지가 여는 OCX 는 **`KHOPENAPI.KHOpenAPICtrl.1`**
 *       (`broker_bridge/bridge_server.py:259`) — **키움 OpenAPI+ 컨트롤 한 벌**이다.
 *       삼성 POP·미래에셋 HTS 를 여는 코드는 그 파일에 **0건**.
 *   → 이름은 `BRIDGE_OCX_BROKERS` 에 있지만 **그 이름으로 열리는 것은 키움뿐**이다.
 *     두 방식이 모두 벽이므로 고르지 못하게 막는다.
 *
 * ★2026-09-10 재실측 — 위 문단의 전제가 둘에 대해 «거짓»이었다(BACKLOG ㋐-2ᵃ¹)★
 * 여기 원래 「한투·이베스트·대신·NH·토스·DB 에는 앱키라는 살아 있는 길이 따로
 * 있으니 넣지 마라」고 적혀 있었다. **그 전제를 아무도 재 본 적이 없었고,
 * 대신증권·NH투자증권은 거짓이었다.** 실제로 이름 조회를 했다:
 *   · `openapi.ds.co.kr`(`daishin_broker.py:7`)  → **이름 조회 실패**
 *   · `openapi.nhqv.com`(`nh_broker.py:7`)       → **이름 조회 실패**
 * 우리 망 문제가 아니다 — 부모 도메인은 살아 있고(`ds.co.kr` 121.125.65.190 ·
 * `nhqv.com` 183.98.225.151), 실제로 쓰는 `openapi.kiwoom.com`·
 * `openapi.koreainvestment.com`·`openapi.db-fi.com`·`openapi.ls-sec.co.kr` 은 전부
 * 정상 조회됐다. **`openapi.*` 서브도메인만 없다** — 삼성·미래에셋과 똑같은 벽이다.
 * 남은 길은 OCX 하나인데 `BRIDGE_OCX_BROKERS` 에 있어 그 경로도 키움 컨트롤 한 벌
 * → 두 방식이 모두 벽이다. 백엔드는 이 실측대로 `STOCK_NO_ENDPOINT` 에 넣어
 * **새로 만드는 것을 막는다**(조각 `4b9239644`). 이 목록은 그 짝이다 —
 * **이미 만들어져 있는** 대신·NH 계좌를 볼 때 화면이 사실을 말하게 한다.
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
 */
export const OCX_KIWOOM_ONLY_BROKER_IDS: readonly string[] = [
  'samsung', 'samsungpop',
  'mirae', 'miraeasset',
  'daishin', 'cybos',
  'nh', 'nhqv',
] as const

/** 증권사가 아니라 **거래소**인데 증권사 자리에 들어와 있는 id (2026-09-06 실측) */
export const VENUE_NOT_BROKER_IDS: readonly string[] = ['nxt'] as const

export interface BrokerSupport {
  /** 고를 수 있는가 */
  selectable: boolean
  /**
   * 왜 못 쓰는가 — 문구를 고르는 데 쓴다 (못 쓸 때만).
   * `no_adapter_us` 는 **해외주식**이라 [시작] 을 눌렀을 때 벌어지는 일이 다르다
   * (백엔드가 그 갈래만 예외로 올려 «시작 실패» 로 되돌린다 — `deadInstanceNotice` 참고).
   */
  kind?: 'venue' | 'no_adapter' | 'no_adapter_us' | 'ocx_kiwoom_only'
  /** 카드에 붙는 짧은 꼬리표 (미지원일 때만) */
  badge?: string
  /** 왜 못 쓰는지 — 고객 말로 (미지원일 때만) */
  text?: string
}

const SUPPORTED: BrokerSupport = { selectable: true }

const NO_ADAPTER: BrokerSupport = {
  selectable: false,
  kind: 'no_adapter',
  badge: '미연동',
  text: '아직 연동되지 않았습니다 — 계좌를 등록해도 인스턴스가 시작되지 않고, '
      + '시세·잔고 조회와 주문이 한 건도 되지 않습니다. '
      + '앱키(OpenAPI)와 HTS 로그인(OCX) 두 방식 모두 해당됩니다.',
}

/**
 * 해외주식인데 어댑터가 없는 셋(IBKR·Schwab·TD). ★위 `NO_ADAPTER` 를 쓰지 않는다★
 * 그 문장의 「HTS 로그인(OCX)」 은 국내주식에만 있는 경로다 — 해외주식 고객에게
 * 그대로 읽히면 없는 방식을 두고 「그것도 안 됩니다」라고 말하는 셈이라 §178 위반이다.
 * 대신 **지금 실제로 되는 길**을 적는다(백엔드 400 메시지와 같은 말 —
 * `instances.py:178`: Alpaca 또는 한국투자 해외주식).
 */
const US_NO_ADAPTER: BrokerSupport = {
  selectable: false,
  kind: 'no_adapter_us',
  badge: '미연동',
  text: '아직 연동되지 않은 해외 증권사입니다 — 서버에 이 증권사에 붙을 어댑터가 '
      + '없어, 계좌가 남아 있어도 시세·잔고 조회와 주문이 한 건도 되지 않습니다. '
      + `해외주식은 ${US_STOCK_BROKER_NAMES} 으로 연결하실 수 있습니다.`,
}

/**
 * 삼성증권·미래에셋·대신증권·NH투자증권 — 앱키 주소가 없고, 남은 OCX 는 키움 컨트롤 한 벌이다.
 * ★문장에 증권사 이름을 적지 않는다★ 넷의 사정이 글자까지 같으므로 한 벌을 함께 쓴다
 *   (이름은 `deadInstanceNotice` 가 문장 앞에 붙인다).
 * ★위 `NO_ADAPTER` 를 쓰지 않는다★ 그 문장은 「어댑터가 없다」고 말하는데 이 둘은
 * 어댑터가 있다. 있는데 **닿는 곳이 없다** — 다른 사실이라 다른 문장을 쓴다(§178).
 * ★키움 계좌 이야기를 적는다★ 고객 PC 에 키움 브릿지가 떠 있으면 이 계좌의 주문이
 * 그 브릿지(=키움 계좌)로 나갈 수 있다. 막는 이유 중 가장 무거운 것이라 숨기지 않는다.
 */
const OCX_KIWOOM_ONLY: BrokerSupport = {
  selectable: false,
  kind: 'ocx_kiwoom_only',
  badge: '미연동',
  text: '아직 연동되지 않았습니다 — 앱키(OpenAPI) 는 증권사 접속 주소가 실재하지 않아 '
      + '막혀 있고, 남은 HTS 로그인(OCX) 은 키움 OpenAPI+ 에만 붙습니다(어느 증권사를 '
      + '고르셨는지가 그 경로에는 전달되지 않습니다). 계좌를 등록해도 이 증권사에는 '
      + '시세·잔고 조회와 주문이 한 건도 닿지 않고, PC 에 키움 프로그램이 함께 떠 '
      + '있으면 주문이 키움 계좌로 나갈 수 있습니다.',
}

/**
 * ★이름을 앞에 다시 적지 않는다★ 이 문장은 「<증권사 이름> 는 」 뒤에 붙는다
 * (`deadInstanceNotice`). 문장 안에서 이름을 되풀이하면 「NXT 는 NXT 는…」이 된다.
 * ★PC 에 있는 화면을 «없다»고 하지 않는다★ 이 문장은 오래 「그 칸은 폰에만 있고
 * PC 화면에는 아직 없습니다」라고 적고 있었다. 그때는 참이었으나 **지금은 거짓이다** —
 * PC 도 두 자리에서 이 값을 고르고 바꾼다(2026-09-20 · `git grep` 으로 셌다):
 *   · 등록 폼 `components/trading/StrategyForm.tsx:1288` 의 「주문 접수」 칸.
 *     고를 수 있는 값은 `scheduledVenueFormChoices()` 가 정하고, 그 칸은
 *     **회원 여부와 무관하게 언제나** 선다(`scheduledVenue.ts` docstring ⓐⓑⓒ).
 *   · 이미 등록된 전략은 `ScheduledStrategyPanel.tsx:254` 의 「거래소」 줄에서
 *     바꾼다(`retargetScheduledVenue`).
 * ★«회원사일 때만 보인다» 고 적지 않는다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★ 그 조건은
 * 이제 거짓이다 — 칸은 누구에게나 뜨고, 회원 목록에 없으면 **막는 대신 경고**한다
 * (`nxtVenueNote`). 조건을 그대로 두면 이 문장이 「PC 에는 그 칸이 없다」던 옛 거짓말과
 * 같은 꼴이 된다.
 * ★여기서 「넥스트레이드」라고 풀어 쓰지 마라★ 이 문장 앞에 이미 이름이 붙는다 —
 * 「넥스트레이드 (NXT) 는 … 넥스트레이드 회원사일 때」가 된다(`deadInstanceNotice`
 * 시험이 실제로 이것을 잡았다). 문장 안에서는 `NXT` 로만 적는다.
 */
const VENUE_NOT_BROKER: BrokerSupport = {
  selectable: false,
  kind: 'venue',
  badge: '거래소',
  text: '증권사가 아니라 대체거래소(ATS)입니다 — 계좌를 여는 곳이 아니라 주문이 '
      + '체결되는 곳입니다. 이 이름으로는 서버에 붙을 증권사가 없어 계좌만 '
      + '만들어지고 인스턴스가 시작되지 않습니다. 키움·한국투자처럼 실제로 계좌가 '
      + '있는 증권사로 다시 등록해 주세요. NXT 로 주문을 내는 것은 예약매매 등록의 '
      + '「주문 접수」 칸에서 고르시면 됩니다 — 그 계좌의 증권사가 NXT '
      + '회원사가 아니면 15:30 이후 주문이 거절될 수 있다는 경고가 그 칸 아래에 '
      + '함께 뜹니다. 이미 등록하신 전략은 전략 카드의 「거래소」 줄에서 '
      + '바꾸실 수 있습니다.',
}

/**
 * 증권사 하나의 지원 여부.
 * 모르는 id 는 **막지 않는다** — 근거 없이 못 쓴다고 말하지 않는다(§178).
 */
export function brokerSupport(brokerId: string | null | undefined): BrokerSupport {
  const id = (brokerId ?? '').trim().toLowerCase()
  if (!id) return SUPPORTED
  if (VENUE_NOT_BROKER_IDS.includes(id)) return VENUE_NOT_BROKER
  if (US_STOCK_NO_ADAPTER_BROKER_IDS.includes(id)) return US_NO_ADAPTER
  if (UNSUPPORTED_BROKER_IDS.includes(id)) return NO_ADAPTER
  if (OCX_KIWOOM_ONLY_BROKER_IDS.includes(id)) return OCX_KIWOOM_ONLY
  return SUPPORTED
}

/** 지금 화면에 그려진 증권사 중 미지원인 것들 (안내 문단용) */
export function unsupportedBrokersIn(
  brokers: ReadonlyArray<{ id: string; name: string }>,
): Array<{ id: string; name: string }> {
  return brokers.filter((b) => !brokerSupport(b.id).selectable).map((b) => ({ id: b.id, name: b.name }))
}

/**
 * 미지원 증권사 안내 문단. 하나도 없으면 **아무 말도 하지 않는다**(null).
 * 이름을 나열해 두어야 고객이 "내가 쓰는 증권사가 없구나"를 목록에서 바로 안다.
 */
export function unsupportedBrokersNote(
  brokers: ReadonlyArray<{ id: string; name: string }>,
): { icon: string; label: string; text: string } | null {
  const missing = unsupportedBrokersIn(brokers)
  if (missing.length === 0) return null
  // ★막는 이유가 두 종류다★ 증권사인데 어댑터가 없는 것과, 애초에 증권사가 아닌
  // 거래소를 한 문장으로 뭉뚱그리면 둘 중 하나에 대해 거짓말이 된다(§178).
  // ★2026-09-10 추가★ 사유가 셋이 됐다. 「어댑터가 없다」와 「어댑터는 있는데 닿는
  // 곳이 없다(삼성·미래에셋)」를 한 문장에 넣으면 한쪽이 거짓이 된다.
  const venue = missing.filter((b) => brokerSupport(b.id).kind === 'venue')
  const ocxOnly = missing.filter((b) => brokerSupport(b.id).kind === 'ocx_kiwoom_only')
  const noAdapter = missing.filter((b) => {
    const k = brokerSupport(b.id).kind
    return k !== 'venue' && k !== 'ocx_kiwoom_only'
  })
  const label: string[] = []
  if (venue.length > 0) label.push(`${venue.map((b) => b.name).join(' · ')} 는 증권사가 아닙니다`)
  if (noAdapter.length > 0) label.push(`${noAdapter.map((b) => b.name).join(' · ')} 는 아직 연동되지 않았습니다`)
  if (ocxOnly.length > 0) {
    label.push(`${ocxOnly.map((b) => b.name).join(' · ')} 는 붙을 수 있는 접속 방식이 없습니다`)
  }
  const text: string[] = ['선택하실 수 없습니다.']
  if (noAdapter.length > 0) {
    text.push('계좌를 등록해도 인스턴스가 시작되지 않아, '
      + '고르실 수 있는 증권사만 남겨 두었습니다. 연동되면 목록에서 바로 열립니다.')
  }
  for (const b of venue) text.push(brokerSupport(b.id).text ?? '')
  // ★사유가 같으면 문장을 한 번만 적는다★ 삼성·미래에셋은 글자까지 같은 문장이라
  // 둘 다 붙이면 고객이 같은 문단을 두 번 읽는다.
  const seen = new Set<string>()
  for (const b of ocxOnly) {
    const t = brokerSupport(b.id).text ?? ''
    if (t && !seen.has(t)) { seen.add(t); text.push(t) }
  }
  return {
    icon: venue.length > 0 ? '🏛' : '🚧',
    label: label.join(' · '),
    text: text.filter(Boolean).join(' '),
  }
}
