/**
 * brokerBrand — 증권사/거래소 구분용 브랜드 배지(#12)
 *
 * 실제 로고 PNG(상표권·파일 필요) 대신, 각 증권사/거래소를 색상 배지 + 짧은 라벨로
 * 구분한다(예: 키움=노랑, 한국투자=파랑). 회장님이 로고 PNG 를 주시면 이 배지를
 * 이미지로 교체 가능. 미지정 브로커는 자산군 아이콘으로 폴백(호출측 처리).
 *
 * ★라벨은 브로커마다 달라야 한다(2026-09-02 조각 ㋑)★
 * 한 브랜드가 여러 시장에 계좌를 여는 경우가 있다 — `korea`(국내주식)·`kis_us`(해외주식)·
 * `kis`(선물옵션)는 전부 한국투자, `binance`(선물)·`binance_spot`(현물)은 전부 바이낸스다.
 * 이들이 같은 라벨·같은 색이면 인스턴스 탭에서 **어느 계좌인지 구별할 수 없고**, 자동
 * 생성 이름까지 같아(`InstanceAddModal.tsx` — `kis_us`·`kis` 둘 다 `한국투자 실계좌`)
 * 고객이 엉뚱한 계좌를 골라 주문을 넣는다. 그래서 브랜드 뒤에 **시장**을 붙인다.
 * 배지는 저장된 이름과 달리 `brokerType` 에서 매번 계산되므로 이미 만들어 둔 계좌에도
 * 소급 적용된다. 새 브로커를 넣을 때 라벨이 겹치지 않는지는 `brokerBrand.test.ts` 가 막는다.
 *
 * ★`BROKERS` 전부에 배지가 있다(2026-09-02 조각 ㋒)★
 * 예전엔 23개 중 5개(`tapbit`·`bybit_spot`·`coinbase`·`kraken`·`kucoin`)가 비어 있어
 * 호출측의 자산군 아이콘으로 폴백했다. 그런데 `bybit_spot` 은 ㋑ 가 고친 것과 **같은 병**
 * 이었다 — 자동 생성 이름(`InstanceAddModal.tsx:54`)이 `bybit`(선물)와 글자까지 같은
 * `바이비트 실계좌` 인데 선물만 배지가 있었다. 나머지 넷도 `spot`/`futures` 아이콘 하나를
 * 나눠 써서 `coinbase`·`kraken`·`kucoin` 이 탭에서 전부 `◎` 로 보였다.
 * 그래서 `bybit` 는 바이낸스와 같은 꼴로 `BY선물`·`BY현물` 로 갈랐고, 짝이 없는 셋은
 * 시장을 안 붙였다(`ALP`·`LS`·`KB` 처럼 줄임말 — 전문은 `title` 이 띄운다).
 * 아이콘 폴백은 지우지 않았다 — 서버가 `BROKERS` 에 없는 `brokerType` 을 돌려줄 수 있다.
 */
import { BROKERS } from '../types'

export interface BrokerBrand {
  short: string   // 배지에 넣을 짧은 라벨
  cls: string     // tailwind 배경/글자 색
}

// broker id(types/index.ts BROKERS.id, useAppStore brokerType) → 브랜드.
export const BROKER_BRAND: Record<string, BrokerBrand> = {
  // 국내주식
  kiwoom: { short: '키움', cls: 'bg-yellow-400 text-black' },
  korea: { short: 'KIS국내', cls: 'bg-blue-600 text-white' },
  mirae: { short: '미래', cls: 'bg-blue-800 text-white' },
  samsung: { short: '삼성', cls: 'bg-sky-600 text-white' },
  kb: { short: 'KB', cls: 'bg-yellow-600 text-white' },
  ebest: { short: 'LS', cls: 'bg-red-600 text-white' },
  db: { short: 'DB', cls: 'bg-green-700 text-white' },
  yuanta: { short: '유안타', cls: 'bg-rose-600 text-white' },
  // 해외주식
  kis_us: { short: 'KIS해외', cls: 'bg-cyan-700 text-white' },
  alpaca: { short: 'ALP', cls: 'bg-amber-500 text-black' },
  // 코인(KRW)
  upbit: { short: '업비트', cls: 'bg-blue-500 text-white' },
  bithumb: { short: '빗썸', cls: 'bg-orange-500 text-white' },
  coinone: { short: '코인원', cls: 'bg-indigo-800 text-white' },
  // 코인(글로벌/선물)
  binance: { short: 'BN선물', cls: 'bg-yellow-400 text-black' },
  binance_spot: { short: 'BN현물', cls: 'bg-amber-600 text-white' },
  bybit: { short: 'BY선물', cls: 'bg-amber-400 text-black' },
  bybit_spot: { short: 'BY현물', cls: 'bg-orange-700 text-white' },
  okx: { short: 'OKX선물', cls: 'bg-slate-200 text-black' },
  okx_spot: { short: 'OKX현물', cls: 'bg-slate-500 text-white' },
  tapbit: { short: '탭비트', cls: 'bg-teal-600 text-white' },
  // 코인(글로벌/현물 전용 — 같은 브랜드의 선물 계좌가 없어 시장을 안 붙인다)
  coinbase: { short: 'CB', cls: 'bg-blue-700 text-white' },
  kraken: { short: 'KRK', cls: 'bg-purple-700 text-white' },
  kucoin: { short: 'KUC', cls: 'bg-emerald-600 text-white' },
  // 선물옵션(KIS)
  kis: { short: 'KIS선옵', cls: 'bg-violet-700 text-white' },
  // 프로그램 내장 모의투자 — 증권사가 아니라 핀큐AI 안의 가상체결(`BROKER_MAP['mock']`).
  mock: { short: '모의', cls: 'bg-zinc-500 text-white' },
}

/**
 * ★고를 수는 없지만 계좌가 실제로 있는 브로커 (2026-09-10 실측)★
 *
 * `BROKERS`(types/index.ts)는 **고객이 「연동」 화면에서 고르는 목록**이다. 그런데
 * 계좌 목록(`GET /api/instances`)에는 거기 없는 `broker_type` 이 들어온다 — 게이트가
 * 생기기 전에 만들어 둔 계좌·백엔드 별칭이 그렇다. 이름표가 없으면 `brokerLabel` 이
 * 내부 id 를 그대로 돌려주고, 그것이 `useInstanceHydrate` 의 `brokerName` 폴백과
 * 주문 계좌 한 줄(`orderAccountLine`)을 타고 **화면에 «daishin»·«ibkr» 로 그대로 나간다.**
 *
 * ★`mock` 은 2026-09-10 에 여기서 빠져 `BROKERS` 로 옮겨졌다 (BACKLOG ㋐-2ᵃ¹ᵃ‴¹ᵐ¹)★
 * 종전엔 「`BROKERS` 에 넣으면 `paperModeInfo('stock','openapi')` 가 있지도 않은
 * 모의투자 전용 앱키를 요구한다」는 이유로 이름표만 줬다. 그 이유를 없앴다 —
 * `paperMode.isAlwaysPaperBroker` 가 `mock` 을 먼저 갈라 키를 면제하고,
 * `brokerCatalog.loginMethodIsMoot` 가 연결 방식을 아예 묻지 않는다.
 *
 * ★이 표를 늘리지 마라★ 여기 적히는 것은 「고르는 목록에는 없는데 계좌로는 존재한다」를
 * 소스에서 확인한 id 뿐이다. 고를 수 있게 되면 `BROKERS` 로 옮기고 여기서 뺀다.
 */
export const BUILTIN_BROKER_NAMES: Record<string, string> = {
  // ★고를 수 없게 «막아 둔» 것도 계좌로는 존재한다 (2026-09-10 · BACKLOG ㋐-2ᵃ¹ᵃ‴)★
  //   아래 id 들은 `BROKERS`(고르는 목록)에 일부러 넣지 않은 것이지만, 게이트가
  //   생기기 전에 만들어 둔 계좌·별칭으로 `GET /api/instances` 에 실제로 들어온다.
  //   이름표가 없으면 `brokerLabel` 이 내부 id 를 그대로 돌려주고, 그것이
  //   `useInstanceHydrate` 의 `brokerName` 폴백과 주문 계좌 한 줄
  //   (`orderAccountLine`)을 타고 **화면에 «daishin»·«ibkr» 로 그대로 나갔다.**
  //   ★지어내지 않았다★ 백엔드가 이미 쓰는 표기를 그대로 옮겼다
  //   (`public_candles.py:488` `_BROKER_LABEL` · `:500` `BROKER_NAMES`).
  // 증권사가 아니라 **거래소**인데 증권사 자리에 들어온 id (brokerSupport VENUE_NOT_BROKER_IDS)
  nxt: '넥스트레이드 (NXT)',
  // 해외주식 어댑터 0건 (BACKLOG ㋐-3′ᵃ¹)
  ibkr: '인터랙티브 브로커스',
  schwab: 'Charles Schwab',
  tdameritrade: 'TD Ameritrade',
  // 두 방식이 모두 벽인 국내주식 + 그 별칭 (brokerSupport OCX_KIWOOM_ONLY_BROKER_IDS 여덟 중
  // `samsung`·`mirae` 는 `BROKERS` 에 이미 이름이 있어 여기 없다 — 위 「겹치지 않는다」 규칙).
  daishin: '대신증권',
  cybos: '대신증권',
  nh: 'NH투자증권',
  nhqv: 'NH투자증권',
  samsungpop: '삼성증권',
  miraeasset: '미래에셋증권',
}

/**
 * ★NXT(넥스트레이드) 회원 목록에만 서는 아홉 곳 (2026-09-23 · BACKLOG ᵈʳᵛ-o¹ᵈ)★
 *
 * 위 `BUILTIN_BROKER_NAMES` 는 「고르는 목록에는 없는데 **계좌로는 존재한다**」 인 id 만
 * 적는 표라(그 머리말의 규칙) 여기 아홉은 거기 넣지 않는다 — 이들은 계좌로 들어오지
 * 않고, 서버가 준 **NXT 회원 목록**(`GET /api/venues` 의 `nxt_member_brokers`)에만
 * 이름으로 선다. 이름표가 없으면 PC 경고문의 회원 목록에 내부 id(「shinhan」·「hana」…)가
 * 그대로 나간다.
 *
 * ★지어내지 않았다(§178)★ 폰 `alpha-mobile/src/lib/brokerLabel.ts` 의
 * `EXTRA_BROKER_NAMES` 가 적는 아홉을 **그대로** 옮겼다. 그쪽은 이 저장소 안의 두 표
 * (`_homepage_cafe24/trial.php` 신청 폼의 `<option>` · `images/brokers/brokers.manifest.json`)
 * 를 대조해 완전히 일치하는 것만 옮긴 값이다.
 *
 * ★`BROKERS`(고르는 목록)에는 안 넣는다★ 이름을 주는 것이지 계좌를 만들게 하는 것이
 * 아니다. 이 아홉은 어댑터가 0건이라 백엔드가 계좌 생성을 거절한다.
 */
export const NXT_MEMBER_BROKER_NAMES: Record<string, string> = {
  shinhan: '신한투자증권',
  hana: '하나증권',
  ibk: 'IBK투자증권',
  hyundai: '현대차증권',
  kyobo: '교보증권',
  hi: '하이투자증권',
  meritz: '메리츠증권',
  sk: 'SK증권',
  daol: '다올투자증권',
}

export function brokerBrand(brokerType: string): BrokerBrand | null {
  return BROKER_BRAND[brokerType] ?? null
}

/**
 * brokerLabel — 배지 hover 에 띄울 **사람이 읽는** 브로커 이름.
 *
 * 배지 `title` 이 `inst.brokerType`(`kis_us`·`binance_spot` 같은 내부 id)이라
 * hover 해도 무슨 계좌인지 알 수 없었다. `BROKERS` 에 이미 한글 이름이 있으므로
 * 그것을 쓴다(지어내지 않는다). 목록에 없는 id 는 id 를 그대로 돌려준다 —
 * 아는 척하는 이름을 만들지 않기 위해서다.
 */
export function brokerLabel(brokerType: string): string {
  const found = BROKERS.find((b) => b.id === brokerType)?.name
  if (found) return found
  // 고를 수는 없어도 계좌로는 존재하는 것 — 이름을 알고 있으면 적는다(지어내지 않는다).
  const key = (brokerType ?? '').toLowerCase()
  // NXT 회원 목록에만 서는 아홉 곳도 같은 규칙으로 이름을 준다(BACKLOG ᵈʳᵛ-o¹ᵈ).
  return BUILTIN_BROKER_NAMES[key] ?? NXT_MEMBER_BROKER_NAMES[key] ?? brokerType
}
