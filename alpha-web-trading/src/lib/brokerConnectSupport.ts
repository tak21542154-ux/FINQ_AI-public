/**
 * brokerConnectSupport.ts — 웹 「증권사 API 연결」 화면이 ⟪붙을 수 없는 증권사⟫ 를
 * 붙을 수 있는 것처럼 세워 두지 않게 한다.
 *
 * ★왜 있는가(§178 · 2026-10-17 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★백엔드는 넷을 ⟪닿을 곳이 없다⟫ 고 못박아 두었다★
 *     `app/adapters/unified_registry.py:153`
 *     `STOCK_NO_ENDPOINT = {"samsung","samsungpop","mirae","miraeasset",
 *     "daishin","cybos","nh","nhqv"}` — 그 표에 걸리면
 *     `create_adapter()`·`get_adapter_async()` 가 ★`None` 을 돌려준다★
 *     (`:321`·`:477`). 앱키(OpenAPI) 쪽 주소가 이름 조회조차 안 되고
 *     (`openapi.samsungpop.com`·`openapi.miraeasset.com`·`openapi.ds.co.kr`·
 *     `openapi.nhqv.com` — 2026-09-10 실측), 남은 HTS 로그인(OCX) 은
 *     `KiwoomBridgeBroker` 한 벌이라 ⟪키움 OpenAPI+ 컨트롤⟫ 에만 붙는다.
 *  ⑵ ★PC 앱은 그 사실을 ⟪고르기 전에⟫ 적고 있었다★
 *     `alpha-desktop/src/lib/brokerSupport.ts` 의 `OCX_KIWOOM_ONLY_BROKER_IDS`·
 *     `OCX_KIWOOM_ONLY.text` 가 그 넷을 가려 카드에 「미연동」 을 적는다.
 *  ⑶ ★그런데 웹 화면은 ⟪0글자⟫ 였다★ `components/BrokerSetup.tsx` 의 `BROKERS` 열은
 *     `nh`·`samsung`·`mirae`·`daishin` 을 ★여느 증권사와 0픽셀 다르지 않게★ 세우고,
 *     그 넷의 앱키 발급 주소(`https://openapi.samsungpop.com/` 따위)를 ⟪받으러 갈 곳⟫
 *     으로 적어 두었다 — 고객은 거기서 앱키를 받으려 하고, 받은 뒤에 저장하고,
 *     그러고도 ★시세·잔고·주문이 한 건도 되지 않는다★.
 *
 * ★이 파일은 ⟪막는⟫ 파일이 아니다★ 고객이 고를 수 있던 증권사를 ⟪없애는⟫ 것은
 *  소유자 판단이다 — 열은 한 줄도 줄지 않는다. 이 파일이 하는 일은
 *  ⟪붙지 않는다는 사실을 누르기 전에 적는 것⟫ 하나다.
 *
 * ★낱말을 새로 짓지 않았다★ 문장은 PC 한 벌(`OCX_KIWOOM_ONLY.text`)의 ★그대로★ 고,
 *  머리에 이름을 붙이는 꼴(`「<증권사 이름> 는 」`)도 PC `deadInstanceNotice` 의 그것이다.
 *  시험이 PC·백엔드 두 소스를 읽어 견준다 ⇒ 어느 한쪽이 바뀌는 날 ★빨강★ 이다.
 */

/**
 * 앱키 주소가 실재하지 않고, 남은 OCX 경로가 ⟪키움 컨트롤 한 벌⟫ 인 국내주식 증권사 id.
 *
 * ★백엔드 `STOCK_NO_ENDPOINT`(`unified_registry.py:153`) 여덟 개를 그대로 옮긴다★
 *  별칭까지 적는 까닭은 백엔드가 `broker_type` 을 정규화하지 않고 받은 그대로
 *  저장하기 때문이다(PC `brokerSupport.ts` 가 같은 까닭으로 같은 여덟을 적어 두었다).
 *
 * ★이 목록을 늘리지 마라★ 여기 적히는 것은 ⟪백엔드 표에서 확인한 것⟫ 뿐이다.
 *  어댑터가 붙는 날 백엔드 표에서 빠지므로 여기서도 ★빼야★ 한다(시험이 먼저 깨진다).
 */
export const OCX_KIWOOM_ONLY_BROKER_IDS: readonly string[] = [
  'samsung', 'samsungpop',
  'mirae', 'miraeasset',
  'daishin', 'cybos',
  'nh', 'nhqv',
] as const;

/** 카드/줄에 붙는 짧은 꼬리표. ★PC `OCX_KIWOOM_ONLY.badge` 와 글자가 같다★ */
export const BROKER_UNSUPPORTED_BADGE = '미연동';

/**
 * 왜 붙지 않는지 — 고객 말로.
 * ★PC `alpha-desktop/src/lib/brokerSupport.ts` 의 `OCX_KIWOOM_ONLY.text` 와
 *  ⟪글자까지 같다⟫★(시험이 그 파일을 읽어 잠근다).
 * ★문장에 증권사 이름을 적지 않는다★ 넷의 사정이 글자까지 같아 한 벌을 함께 쓰고,
 *  이름은 `brokerConnectSupport` 가 문장 앞에 붙인다.
 */
/**
 * 백엔드 표 ⟪어디에도 이름이 없는⟫ 국내주식 증권사 id — 어댑터 클래스 자체가 0건이다.
 *
 * ★위 `OCX_KIWOOM_ONLY_BROKER_IDS` 와 ⟪사유가 다르다⟫★ 그쪽은 어댑터가 **있는데**
 *  닿을 주소가 없는 넷이고(`broker_registry.BROKER_MAP['samsung'|'mirae']` 는 실재한다),
 *  이쪽은 어댑터 자체가 없다. 같은 문장을 쓰면 한쪽이 거짓이 된다(§178 — PC·폰이
 *  같은 까닭으로 두 벌을 갈라 두었다).
 *
 * ★실측 — 추측 0건, 백엔드 소스로 셌다(2026-10-17)★
 *   · `app/adapters/broker_registry.py`  → `yuanta`·`kb` ★0건★
 *   · `app/services/broker_factory.py`   → ★0건★
 *   · `app/adapters/unified_registry.py` → ★0건★(`STOCK_BROKERS`·`BRIDGE_OCX_BROKERS`·
 *     `US_STOCK_BROKERS` 어디에도 없다) ⇒ `create_adapter('yuanta')` 는 `ValueError` 다.
 *   · 백엔드는 그 사실을 ⟪이미 안다⟫ — `adapter_missing()` 이 True 를 돌려줘 어드민은
 *     「매매 안 됨」 으로 적고, 만드는 자리도 2026-09-13 부터 막는다
 *     (`api/routes/instances.py:355`).
 *
 * ★그런데도 이 목록이 필요하다★ 웹 `BrokerSetup` 열에 이 둘은 ★0건★ 이라 고르는
 *  화면은 한 픽셀도 안 바뀐다. 이것은 ⟪이미 만들어져 있는 계좌를 볼 때 사실을 말하게
 *  한다⟫ 는 뜻이다 — 계좌 목록은 웹·PC·폰이 같은 `GET /api/instances` 한 벌이고,
 *  그 생성 게이트 ⟪이전⟫ 에 만들어진 행은 그대로 남아 있다. 게다가 백엔드가 같은
 *  자리에 적어 둔 대로 ★배포된 데스크톱(1.0.34)에는 유안타·KB 가 고를 수 있는 채로
 *  떠 있다★(`instances.py:365`).
 *
 * ★이 목록을 늘리지 마라★ 어댑터가 생기면 백엔드 세 파일에 이름이 서므로 여기서도
 *  ★빼야★ 한다(계약시험이 먼저 깨진다).
 */
export const NO_ADAPTER_BROKER_IDS: readonly string[] = ['yuanta', 'kb'] as const;

/**
 * 어댑터가 아예 없는 증권사의 사유 — 고객 말로.
 * ★PC `alpha-desktop/src/lib/brokerSupport.ts` 의 `NO_ADAPTER.text` 와
 *  ⟪글자까지 같다⟫★ (폰 `alpha-mobile/src/lib/brokerSupport.ts` 도 같은 글자다 —
 *  시험이 두 소스를 읽어 잠근다).
 */
export const NO_ADAPTER_NOTE =
  '아직 연동되지 않았습니다 — 계좌를 등록해도 인스턴스가 시작되지 않고, '
  + '시세·잔고 조회와 주문이 한 건도 되지 않습니다. '
  + '앱키(OpenAPI)와 HTS 로그인(OCX) 두 방식 모두 해당됩니다.';

/**
 * 백엔드 표에는 이름이 ⟪있는데⟫ 어댑터 파일이 0건인 **해외주식** 증권사 id.
 *
 * ★위 두 목록과 ⟪또⟫ 갈라 적는다★ 셋 다 「안 닿는다」 는 같지만 ⟪왜⟫ 가 다르다 ::
 *   · `OCX_KIWOOM_ONLY_BROKER_IDS` — 어댑터가 ⟪있고⟫ 앱키 주소가 죽었다
 *   · `NO_ADAPTER_BROKER_IDS`      — 어댑터 파일이 ⟪0건⟫ 인 **국내주식**
 *   · 이 목록                       — 어댑터 파일이 ⟪0건⟫ 인 **해외주식**
 * ★`NO_ADAPTER_NOTE` 를 여기 쓰면 §178 위반이다★ 그 문장은 「앱키(OpenAPI)와 HTS
 *  로그인(OCX) 두 방식 모두 해당됩니다」 라고 적는데 ★해외주식에는 OCX 경로 자체가
 *  없다★(`BRIDGE_OCX_BROKERS` 는 국내주식 전용) — 없는 방식을 두고 「그것도 안
 *  됩니다」 라고 말하는 셈이다. PC·폰이 같은 까닭으로 두 벌을 갈라 두었다.
 *
 * ★실측 — 추측 0건, 백엔드 소스로 셌다(2026-10-17)★
 *   · `UnifiedRegistry.US_STOCK_NO_ADAPTER = {"tdameritrade","ibkr","schwab"}`
 *     (`unified_registry.py:111`) — `app/adapters/` 에 세 증권사의 어댑터 파일은 0건.
 *   · `create_adapter()`·`get_adapter_async()` 가 그 셋을 ★`None` 으로 거절★ 한다
 *     (`:383`·`:574`). 예전엔 Alpaca 로 떨어져 ★고객의 IBKR 앱키가 Alpaca 로
 *     나갔다★(조각 `0df0573f6` 가 닫았다).
 *   · 새로 만드는 것은 `POST /api/instances` 가 400 으로 막는다(`instances.py:280`).
 *
 * ★그런데도 이 목록이 필요하다★ 웹 `BrokerSetup` 의 `BROKERS` 열에 이 셋은 ★0건★
 *  이라 ⟪고르는 화면⟫ 은 한 픽셀도 안 바뀐다. 이것은 「목록에서 뺀다」 가 아니라
 *  ⟪이미 만들어져 있는 계좌를 볼 때 사실을 말하게 한다⟫ 는 뜻이다 — 계좌 목록은
 *  웹·PC·폰이 같은 `GET /api/instances` 한 벌이고, 400 게이트 ⟪이전⟫ 에 만들어진
 *  `TradingInstance` 행은 그대로 남아 있다. 그 행을 웹은 여태 초록 「실행중」 으로 셌다.
 *
 * ★이 목록을 늘리지 마라★ 어댑터가 생기면 백엔드 `US_STOCK_NO_ADAPTER` 에서 빠지므로
 *  여기서도 ★빼야★ 한다(계약시험이 먼저 깨진다).
 */
export const US_STOCK_NO_ADAPTER_BROKER_IDS: readonly string[] =
  ['ibkr', 'schwab', 'tdameritrade'] as const;

/**
 * 어댑터가 아예 없는 ⟪해외주식⟫ 증권사의 사유 — 고객 말로.
 *
 * ★폰 `alpha-mobile/src/lib/brokerSupport.ts` 의 `US_STOCK_NO_ADAPTER_TEXT` 에서
 *  ⟪앞 두 문장을 글자까지 그대로⟫ 가져왔다★(시험이 그 소스를 읽어 잠근다).
 *
 * ★뒷토막 한 문장을 ⟪떼었다⟫ — 지어내지 않으려고 뗀 것이다(§178)★
 *  PC·폰·백엔드 세 벌은 문장 끝에 「해외주식은 ⟨증권사 이름⟩ 으로 연결하실 수
 *  있습니다」 를 붙인다. 그 이름들은 ⟪그 앱의 증권사 목록에 실제로 서 있는 줄⟫ 을
 *  가리킨다 — PC 는 아예 목록에서 뽑아 잇고(`types.US_STOCK_BROKER_NAMES`),
 *  폰은 제 목록의 라벨(`「Alpaca (미국)」`)을 그대로 적는다.
 *  ★웹에는 그 줄이 0건이다★ `BrokerSetup` 의 `BROKERS` 열에 `assetClass`
 *  개념도, 해외주식 증권사도 없다(2026-10-17 에 셌다). 그러니 웹에서 그 문장을
 *  적으면 ⟪이 앱에 없는 곳으로 고객을 보내는 것⟫ 이다 — 손으로 이름을 베끼는 것은
 *  PC 가 `ᵈʳᵛ-n²` 규약으로 금지한 바로 그 짓이다.
 *  ⇒ ★없는 길을 지어내지 않고, 사실만 적고 멈춘다★ 웹에 해외주식 증권사 줄이
 *    서는 날 이 문장에 그 뒷토막을 ⟪목록에서 뽑아⟫ 붙일 것.
 */
export const US_STOCK_NO_ADAPTER_NOTE =
  '아직 연동되지 않은 해외 증권사입니다 — 핀큐AI 가 이 증권사에 연결할 길이 아직 없어, '
  + '계좌가 남아 있어도 시세·잔고 조회와 주문이 한 건도 되지 않습니다.';

/**
 * 증권사가 아니라 ★거래소(ATS)★ 인데 증권사 칸에 들어와 있는 id.
 *
 * ★위 세 목록과 ⟪사유가 또 다르다⟫ — 같은 문장을 쓰면 §178 위반이다★ 그 셋은 다
 *  「아직 연동 안 된 ⟪증권사⟫」 라서 「연동되면 열립니다」 가 참이다. `nxt` 는
 *  ★애초에 증권사가 아니다★ — 연동될 일이 없다. 「연동되면 열립니다」 라고 적으면
 *  ★영영 오지 않을 것을 기다리게 한다★. 바로 위 `US_STOCK_NO_ADAPTER_NOTE` 도
 *  「연동되지 않은 ⟪해외⟫ 증권사」 라고 적으므로 여기 쓸 수 없다.
 *
 * ★실측 — 추측 0건, 백엔드 소스로 셌다(2026-10-17)★
 *   · `app/core/venues.py` 의 `VENUES['nxt']` — 넥스트레이드는 ⟪대체거래소⟫ 다
 *     (`VenueId = Literal["krx","nxt","auto"]` · `:156`·`:169`). 주문이 ⟪체결되는⟫
 *     곳이고, 계좌를 여는 곳이 아니다.
 *   · 어댑터 표 넷(`broker_registry.BROKER_MAP` · `broker_factory._BROKER_MAP` ·
 *     `STOCK_BROKERS` · `BRIDGE_OCX_BROKERS`) 어디에도 `nxt` 는 ★0건★ 이다 ⇒
 *     `create_adapter('nxt')` 는 `ValueError` 고, 시작은 `rt.broker is None` 게이트가
 *     잡아 DB 를 `stopped` 로 되돌린다(PC `deadInstanceNotice` 가 끝까지 따라가 적어
 *     둔 그 자리 — `venue` 갈래다).
 *   · ★새로 만드는 것은 백엔드가 이미 막는다 — 그것도 ⟪갈라서⟫ 막는다★
 *     `POST /api/instances` 가 `adapter_missing()` 으로 걸러 낸 뒤
 *     `_bt_stock in VENUES` 인 회에만 ⟪거래소⟫ 문장으로 400 을 낸다
 *     (`api/routes/instances.py:385`). 그 게이트 ⟪이전⟫ 에 만들어진
 *     `TradingInstance` 행은 그대로 남아 있고, 계좌 목록은 웹·PC·폰이 같은
 *     `GET /api/instances` 한 벌이다.
 *   · ★PC·폰은 적고 있었다★ `VENUE_NOT_BROKER_IDS`(PC) · `VENUE_NOT_BROKER`(폰) —
 *     ★웹만 0글자★ 였다(웹 `src/` 104파일에 `nxt` 는 설정창의 「NXT 연장거래」 토글
 *     하나뿐이고, 계좌를 판정하는 자리는 0건이다).
 *
 * ★이 목록을 늘리지 마라★ 여기 적히는 것은 백엔드 `VENUES` 에서 확인한 것뿐이다.
 */
export const VENUE_NOT_BROKER_IDS: readonly string[] = ['nxt'] as const;

/**
 * 거래소 줄의 짧은 꼬리표. ★「미연동」 이 아니다★
 *  ★PC `brokerSupport.ts` 의 `VENUE_NOT_BROKER.badge` · 폰 `VENUE_NOT_BROKER.nxt.badge`
 *  와 ⟪글자까지 같다⟫★(시험이 두 소스를 읽어 잠근다). 「미연동」 을 달면 ⟪연동을
 *  기다리면 되는 것⟫ 으로 읽힌다 — 이 줄은 기다릴 것이 없다.
 */
export const VENUE_NOT_BROKER_BADGE = '거래소';

/**
 * 거래소가 증권사 칸에 들어와 있는 계좌의 사유 — 고객 말로.
 *
 * ★폰 `alpha-mobile/src/lib/brokerSupport.ts` 의 `VENUE_NOT_BROKER.nxt.text` 에서
 *  ⟪앞 세 문장을 글자까지 그대로⟫ 가져왔다★(시험이 그 소스를 읽어 견준다).
 *  ★첫 문장은 PC·폰이 글자까지 같다★(`증권사가 아니라 대체거래소(ATS)입니다 — 계좌를
 *  여는 곳이 아니라 주문이 체결되는 곳입니다.`) — 백엔드 400 도 같은 사실을 적는다.
 *
 * ★PC 를 안 따른 까닭★ PC 둘째 문장은 「이 이름으로는 ★백엔드★ 에 붙을 증권사가
 *  없어」 라고 적는데 `백엔드` 는 ⟪고객 말⟫ 이 아니다. 폰은 같은 사실을 「이 이름으로는
 *  연결할 증권사가 없어」 로 적는다 — 앞 조각(`ᵈʳᵛ-ʷᵉᵇᵘˢⁿᵒᵃᵈᵖ`)이 같은 갈림에서 고른
 *  그 쪽이다.
 *
 * ★뒷토막 한 문장을 ⟪떼었다⟫ — 지어내지 않으려고 뗀 것이다(§178)★
 *  PC·폰 두 벌은 끝에 「NXT 로 주문을 내는 것은 ⟨예약매매 등록의 「주문 접수」/「거래소」
 *  칸⟩ 에서 고르시면 됩니다」 를 붙인다. 그 문장은 ⟪그 앱에 실제로 서 있는 칸⟫ 을
 *  가리킨다 — PC 는 두 자리(`StrategyForm.tsx` 의 「주문 접수」 칸 ·
 *  `ScheduledStrategyPanel.tsx` 의 「거래소」 줄)를 갖고 있고 폰도 등록 화면에 그 칸이
 *  있다. ★웹에는 그 칸이 0건이다★ — 웹 `src/` 전체에서 전략의 `venue` 를 고르거나
 *  바꾸는 자리는 ★0곳★ 이다(2026-10-17 에 셌다 · 설정창의 「NXT 연장거래」 토글은
 *  ⟪전략의 주문 접수 거래소⟫ 를 고르는 칸이 아니다). 그러니 웹에서 그 문장을 적으면
 *  ⟪이 앱에 없는 칸⟫ 으로 고객을 보내는 것이다 — 손으로 화면 이름을 베끼는 것은
 *  PC 가 `ᵈʳᵛ-n²` 규약으로 금지한 바로 그 짓이다.
 *  ⇒ ★없는 길을 지어내지 않고, 사실과 ⟪할 수 있는 일⟫ 까지만 적고 멈춘다★
 *    (백엔드 400 도 그 뒷토막 없이 「증권사로 등록해 주세요」 에서 멈춘다.)
 *    웹에 그 칸이 서는 날 이 문장에 뒷토막을 붙일 것.
 */
export const VENUE_NOT_BROKER_NOTE =
  '증권사가 아니라 대체거래소(ATS)입니다 — 계좌를 여는 곳이 아니라 주문이 '
  + '체결되는 곳입니다. 이 이름으로는 연결할 증권사가 없어 계좌만 '
  + '만들어지고 인스턴스가 시작되지 않습니다. 키움·한국투자처럼 실제로 계좌가 '
  + '있는 증권사로 등록해 주세요.';

/**
 * 거래소 줄의 [시작] 에 다는 사유.
 * ★PC `alpha-desktop/src/lib/deadInstanceNotice.ts` 의 `buttonTitle` ⟪`venue` 갈래⟫ 와
 *  ⟪글자까지 같다⟫★(시험이 그 파일을 읽어 잠근다).
 * ★아래 `BROKER_UNSUPPORTED_START_TITLE` 을 여기 쓰면 §178 위반이다★ 그 글자는
 *  「이 증권사는 아직 ⟪연동되지 않아⟫」 라고 적는데 `nxt` 는 ★증권사가 아니다★ —
 *  연동을 기다리면 열리는 것으로 읽힌다(PC 가 같은 까닭으로 갈라 두었다).
 */
export const VENUE_NOT_BROKER_START_TITLE =
  '이 계좌는 증권사가 아니라 거래소로 만들어져 시작할 수 없습니다 — '
  + '눌러도 매매가 시작되지 않습니다.';

export const OCX_KIWOOM_ONLY_NOTE =
  '아직 연동되지 않았습니다 — 앱키(OpenAPI) 는 증권사 접속 주소가 실재하지 않아 '
  + '막혀 있고, 남은 HTS 로그인(OCX) 은 키움 OpenAPI+ 에만 붙습니다(어느 증권사를 '
  + '고르셨는지가 그 경로에는 전달되지 않습니다). 계좌를 등록해도 이 증권사에는 '
  + '시세·잔고 조회와 주문이 한 건도 닿지 않고, PC 에 키움 프로그램이 함께 떠 '
  + '있으면 주문이 키움 계좌로 나갈 수 있습니다.';

export interface BrokerConnectSupport {
  /** 이 증권사에 붙을 길이 있는가 */
  connectable: boolean;
  /** 못 붙을 때만 글자가 있다(붙는 회는 `''` — ★0픽셀★ 이다) */
  badge: string;
  /** 못 붙을 때만 글자가 있다(붙는 회는 `''`) */
  note: string;
}

const CONNECTABLE: BrokerConnectSupport = { connectable: true, badge: '', note: '' };

/**
 * 증권사 하나가 ⟪붙을 수 있는가⟫ 와, 못 붙는 회에 적을 글자.
 *
 * ★모르는 id 는 막지 않는다★ 근거 없이 「안 된다」 고 말하지 않는다(§178).
 * ★이름을 못 받은 회는 이름을 지어내지 않는다★ 머리말 없이 사유만 적는다.
 */
export function brokerConnectSupport(
  brokerId: string | null | undefined,
  brokerName?: string | null,
): BrokerConnectSupport {
  const id = (brokerId ?? '').trim().toLowerCase();
  if (!id) return CONNECTABLE;
  const reason = unconnectableReason(id);
  if (reason === null) return CONNECTABLE;
  const who = (brokerName ?? '').trim();
  return {
    connectable: false,
    badge: reason.badge,
    note: who ? `${who} 는 ${reason.note}` : reason.note,
  };
}

interface UnconnectableReason {
  badge: string;
  note: string;
  startTitle: string;
}

/**
 * 못 붙는 id 하나의 ⟪사유 한 벌⟫. 붙는 id 는 `null` 이다.
 *
 * ★사유를 뭉뚱그리지 않는다(§178)★ 넷은 ⟪왜 안 닿는가⟫ 가 전부 다르다 — 한 문장으로
 *  묶으면 셋이 거짓이 된다 ::
 *    · `venue`(`nxt`)          — ★애초에 증권사가 아니다★ 연동될 일이 없다
 *    · `ocx_kiwoom_only`       — 어댑터는 ⟪있고⟫ 앱키 주소가 죽었다
 *    · `us_stock_no_adapter`   — 어댑터 파일이 ⟪0건⟫ 인 **해외주식**(OCX 경로 자체가 없다)
 *    · `no_adapter`            — 어댑터 파일이 ⟪0건⟫ 인 **국내주식**
 *
 * ★거래소를 ⟪맨 앞⟫ 에 둔다★ `nxt` 는 아래 세 목록에 0건이라 지금은 순서가 결과를
 *  바꾸지 않지만, 「연동 안 된 증권사」 문장이 거래소에 걸리는 일은 ★한 번도 없어야★
 *  한다(PC·폰 두 벌도 거래소를 맨 앞에서 가린다).
 *
 * ★모르는 id 는 막지 않는다★ 근거 없이 「안 된다」 고 말하지 않는다(§178).
 */
function unconnectableReason(id: string): UnconnectableReason | null {
  if (VENUE_NOT_BROKER_IDS.includes(id)) {
    return {
      badge: VENUE_NOT_BROKER_BADGE,
      note: VENUE_NOT_BROKER_NOTE,
      startTitle: VENUE_NOT_BROKER_START_TITLE,
    };
  }
  if (OCX_KIWOOM_ONLY_BROKER_IDS.includes(id)) {
    return {
      badge: BROKER_UNSUPPORTED_BADGE,
      note: OCX_KIWOOM_ONLY_NOTE,
      startTitle: BROKER_UNSUPPORTED_START_TITLE,
    };
  }
  if (US_STOCK_NO_ADAPTER_BROKER_IDS.includes(id)) {
    return {
      badge: BROKER_UNSUPPORTED_BADGE,
      note: US_STOCK_NO_ADAPTER_NOTE,
      startTitle: BROKER_UNSUPPORTED_START_TITLE,
    };
  }
  if (NO_ADAPTER_BROKER_IDS.includes(id)) {
    return {
      badge: BROKER_UNSUPPORTED_BADGE,
      note: NO_ADAPTER_NOTE,
      startTitle: BROKER_UNSUPPORTED_START_TITLE,
    };
  }
  return null;
}

/**
 * [시작] 단추에 다는 사유.
 * ★PC `alpha-desktop/src/lib/deadInstanceNotice.ts` 의 `buttonTitle`(그 넷이 걸리는
 *  `ocx_kiwoom_only` 갈래)와 ⟪글자까지 같다⟫★(시험이 그 파일을 읽어 잠근다).
 */
export const BROKER_UNSUPPORTED_START_TITLE =
  '이 증권사는 아직 연동되지 않아 시작할 수 없습니다 — 눌러도 매매가 시작되지 않습니다.';

export interface InstanceStartLock {
  /** 이 줄의 단추를 잠글 것인가 */
  locked: boolean;
  /** 잠근 회에만 글자가 있다(안 잠근 회는 `''` — 단추에 `title` 이 0개다) */
  title: string;
}

const NOT_LOCKED: InstanceStartLock = { locked: false, title: '' };

/**
 * 계좌 목록 줄의 ★[시작]·[정지] 겸용 토글★ 을 잠글 것인가.
 *
 * ★왜 ⟪겸용⟫ 을 따로 재는가(§178 · 2026-10-17)★ PC 는 [▶ 시작] 이 제 단추라
 *  통째로 잠그면 그만이지만, 웹 좌측 목록의 그 단추는 ⟪지금 상태의 반대⟫ 를 하는
 *  한 개다(`toggleStatus` 가 `inst.status === "running"` 이면 `stop` 을 부른다).
 *  통째로 잠그면 ★이미 초록으로 켜져 있는 계좌를 고객이 멈출 수 없다★ — 그 계좌는
 *  broker 가 `None` 이라도 백엔드에 task 가 떠 있고 DB 가 `running` 이다.
 *  그래서 ⟪[정지] 로 쓰이는 회⟫ 는 잠그지 않는다.
 *
 * ★새 판정을 짓지 않는다★ 갈림은 화면의 `toggleStatus` 가 쓰는 그 문
 *  (`status === 'running'`) 과 `brokerConnectSupport` 한 벌, ★둘뿐★ 이다.
 */
export function instanceStartLock(args: {
  brokerId?: string | null;
  status?: string | null;
}): InstanceStartLock {
  // ⟪[정지] 로 쓰이는 회⟫ — 멈출 길을 막지 않는다.
  if ((args.status ?? '').trim() === 'running') return NOT_LOCKED;
  const id = (args.brokerId ?? '').trim().toLowerCase();
  if (!id) return NOT_LOCKED;
  const reason = unconnectableReason(id);
  if (reason === null) return NOT_LOCKED;
  // ★거래소 줄에는 ⟪다른 글자⟫ 가 선다★ 「아직 연동되지 않아」 는 `nxt` 에 거짓이다
  //   (증권사가 아니므로 연동될 일이 없다) — 사유 한 벌이 제 글자를 들고 온다.
  return { locked: true, title: reason.startTitle };
}
