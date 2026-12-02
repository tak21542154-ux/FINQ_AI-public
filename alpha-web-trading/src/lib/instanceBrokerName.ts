/**
 * instanceBrokerName.ts — 웹 ★좌측 계좌 목록★ 의 줄에 ⟪그 계좌의 증권사 이름⟫ 을
 * 적는 한 벌. ★영문 내부 id 를 고객 화면에 그대로 내보내지 않는다(§178)★
 *
 * ★왜 있는가 — 2026-10-17 에 소스로 셌다(추측 0건)★
 *  ⑴ 백엔드 `GET /api/instances`(`_to_response`)는 `broker_label` 칸을 ★0건★ 싣는다
 *     (`api/routes/instances.py` 의 어느 생성 자리에도 그 칸이 없다) ⇒ 화면은 ★언제나★
 *     폴백 표로 떨어진다. 그 표가 종전 ★13줄★ 이었다.
 *  ⑵ 그래서 그 13줄에 없는 `broker_type` 으로 만들어진 계좌는 뱃지에 ⟪영문 소문자 id⟫
 *     가 그대로 찍혔다 — 「daishin」·「nh」·「mirae」·「binance_spot」·「nxt」 꼴이다.
 *  ⑶ ★같은 값이 ⟪사유 상자의 머리말⟫ 로도 쓰인다★ 계좌 목록은 이 이름을
 *     `brokerConnectSupport(id, name)` 에 넘기고, 그 한 벌은 「<이름> 는 …」 으로
 *     문장 머리를 세운다 ⇒ 이름이 없으면 사유가 「nxt 는 …」 으로 섰다.
 *     (웹에서는 ⟪뱃지⟫ 와 ⟪사유 머리말⟫ 이 ★같은 한 값⟫ 이다 — PC 처럼 두 표로
 *      갈려 있지 않다. 그래서 이름을 한 자리에서 고치면 둘이 함께 선다.)
 *
 * ★이름을 ⟪지어내지 않았다⟫ — 출처가 셋이고 전부 이 저장소 안이다(시험이 읽어 견준다)★
 *  · 종전 웹 13줄 → `WEB_SHORT_BROKER_NAMES` (★0글자 바꾸지 않았다★ — 지금 서 있는
 *    줄은 한 픽셀도 달라지지 않는다)
 *  · 백엔드 공개 표시 이름표 → `BACKEND_BROKER_NAMES`
 *    (`app/api/routes/public_candles.py` 의 `_BROKER_LABEL` — 「표시 이름은 여기서
 *     붙인다」 고 그 표 머리말이 적어 둔 그 표다)
 *  · 백엔드 거래소 표 → `VENUE_BROKER_NAMES` (`app/core/venues.py` `VENUES['nxt'].name`)
 *
 * ★PC 표(`alpha-desktop/src/lib/brokerBrand.ts`)를 ⟪손으로 베끼지 않았다⟫★
 *  그 표는 PC `BROKERS` 열(=PC 에서 고를 수 있는 목록)과 맞춰 산 ⟪짧은 뱃지 코드⟫ 라
 *  (`'KIS국내'`·`'BN선물'`) 이 화면의 ⟪사유 머리말⟫ 에 그대로 쓸 글자가 아니다.
 *  백엔드 표는 ⟪고객에게 보이는 이름⟫ 으로 쓰라고 서 있는 표다.
 */

/**
 * 종전 웹 13줄 — ★한 글자도 바꾸지 않았다★
 *
 * ★왜 ⟪백엔드 이름⟫ 으로 덮지 않는가★ 그러면 지금 서 있는 모든 줄의 뱃지가 넓어진다
 *  (「키움」→「키움증권」). 좌측 열은 ★220px 고정★ 이고(`App.tsx:264`) 그 줄은
 *  뱃지 셋이 한 줄에 선다 ⇒ ⟪이미 되는 것⟫ 을 넓히는 것은 이 조각의 일이 아니다.
 *  ★`nhana` 는 백엔드·PC 두 표에 0건인 id 다★ — 지우는 것도 이 조각의 일이 아니라
 *  (지금 그 id 로 만들어진 계좌가 몇 건인지 ⟪아직 0회⟫ 셌다) 그대로 둔다.
 */
export const WEB_SHORT_BROKER_NAMES: Record<string, string> = {
  kiwoom: '키움',
  hantu: '한투',
  mock: '모의',
  db: 'DB금투',
  nhana: 'NH',
  samsung: '삼성',
  ebest: 'LS(이베스트)',
  miraeasset: '미래에셋',
  toss: '토스',
  alpaca: 'Alpaca',
  upbit: '업비트',
  bithumb: '빗썸',
  coinone: '코인원',
};

/**
 * 백엔드 공개 표시 이름표(`public_candles.py` `_BROKER_LABEL`)에서 ★위 표에 없는 id★
 * 를 그대로 옮긴 것. ⟪별칭까지⟫ 적는 까닭은 백엔드가 `broker_type` 을 정규화하지
 * 않고 받은 그대로 저장하기 때문이다(`cybos`=대신 · `nhqv`=NH · `samsungpop`=삼성).
 *
 * ★이름이 ⟪긴⟫ 넷은 아래 `BACKEND_LONG_BROKER_NAMES` 로 갈라 두었다★
 *  같은 백엔드 표에서 왔지만 ⟪220px 열에서 뱃지가 두 줄로 접히는⟫ 이름이라
 *  ⟪재고 나서⟫ 선 것임을 자리로 남긴다(그 표 머리말에 실측값이 있다).
 *
 * ★이 표를 손으로 늘리지 마라★ 백엔드 표에 서는 날 여기에도 서야 하고, 백엔드 표에서
 *  빠지는 날 여기서도 빠져야 한다 — 계약시험이 두 표를 글자까지 견준다.
 */
export const BACKEND_BROKER_NAMES: Record<string, string> = {
  // 국내주식 — 한국투자(별칭 셋)
  kis: '한국투자증권',
  koreainvestment: '한국투자증권',
  korea: '한국투자증권',
  // 국내주식 — LS(별칭 둘 · 웹의 `ebest` 와 ⟪다른 id⟫ 다)
  ls: 'LS증권',
  lssec: 'LS증권',
  // 국내주식 — 백엔드가 ⟪닿을 곳이 없다⟫ 고 못박아 둔 넷과 그 별칭
  //   (`unified_registry.STOCK_NO_ENDPOINT` — 이름을 주는 것이지 붙게 하는 것이
  //    아니다. 그 줄의 「미연동」 꼬리표·사유 상자는 `brokerConnectSupport` 가 낸다.)
  daishin: '대신증권',
  cybos: '대신증권',
  nh: 'NH투자증권',
  nhqv: 'NH투자증권',
  samsungpop: '삼성증권',
  mirae: '미래에셋증권',
  // 글로벌 코인 — 현물
  binance_spot: '바이낸스(현물)',
  bybit_spot: '바이빗(현물)',
  okx_spot: 'OKX(현물)',
  coinbase: '코인베이스',
  kraken: '크라켄',
  kucoin: '쿠코인',
  // 글로벌 코인 — 선물
  binance: '바이낸스',
  binance_futures: '바이낸스',
  bybit: '바이빗',
  okx: 'OKX',
  tapbit: '탭비트',
};

/**
 * 백엔드 공개 표시 이름표의 ⟪긴 이름⟫ 넷 — ★픽셀을 재고 세웠다(§178)★
 *
 * ★왜 갈라 적는가★ 글자 출처는 위 표와 ⟪같은 한 표⟫(`public_candles.py`
 *  `_BROKER_LABEL`)다. 다만 이 넷은 지금 서 있는 가장 긴 이름(`LS(이베스트)` 8자)보다
 *  길어(10·14·13·12자) 220px 열(`App.tsx:264`)에서 ⟪뱃지가 두 줄로 접힌다⟫ —
 *  앞 조각이 「★재지 않고 넣지 말 것★」 으로 빼 두었던 자리이고, 재고 나서 선 것임을
 *  이 자리로 남긴다(한 표에 섞으면 그 사실이 사라진다).
 *
 * ★실측 — 하네스 `_measure_webbrkwide.cjs`(Electron 오프스크린 + 빌드된 실제 CSS) ·
 *  수치는 `_webbrkwide_measured.json` 이다. 추측 0건★
 *  · ⟪기준선이 재현된다⟫ 지금 가장 긴 줄(`LS(이베스트)` + 「미연동」 + 「국내주식」)은
 *    머리줄 높이 ★18px★ · 넘침 0 · [중지] 토글이 열 안쪽 13px 에 선다.
 *  · ⟪넷 다 ⟪잘리지 않는다⟫★ `nameClipped` 0건 · `hdrOverflow` 0건 ·
 *    `lastBadgeClipped` 0건 · 토글이 밀려난 회 0건(`togRight` 가 넷 다 −13px 로 같다).
 *  · ⟪접힌다 — 그래서 줄이 13px 높아진다⟫ `ibkr`(인터랙티브 브로커스)·`schwab`
 *    (Charles Schwab)는 뱃지 안에서 두 줄이 되어 머리줄이 18→★31px★ 이고,
 *    `tdameritrade`·`kis_us` 는 ★18px 그대로★ 다(「모의」 뱃지가 함께 서면 31px).
 *  · ⟪`whitespace-nowrap` 으로 막는 길은 ⟪더 나쁘다⟫★ 재어 보니 묶음이 남은 폭
 *    (195 − 토글폭)으로 ⟪줄어들어⟫ 접힐 곳만 뒤 뱃지(「해외주식」)로 옮겨가고,
 *    「모의」 까지 선 회는 머리줄이 ★40px★ 까지 간다 ⇒ 마크업을 0줄 바꾸지 않았다
 *    (★새 CSS 0줄 · 새 색 0개★).
 *  ⇒ ★종전 13줄은 여전히 0픽셀이다★ 이 넷으로 만들어진 계좌 줄만 달라지고, 그 줄은
 *    오늘 「ibkr」·「schwab」 같은 ⟪영문 id⟫ 가 찍히는 바로 그 줄이다.
 *
 * ★이 표를 손으로 늘리지 마라★ 긴 이름을 또 넣으려면 ⟪하네스를 다시 돌려라⟫ —
 *  계약시험이 이 표의 키를 ⟪재어 둔 넷⟫ 으로 못박는다.
 */
export const BACKEND_LONG_BROKER_NAMES: Record<string, string> = {
  ibkr: '인터랙티브 브로커스',
  schwab: 'Charles Schwab',
  tdameritrade: 'TD Ameritrade',
  kis_us: '한국투자증권(해외주식)',
};

/**
 * ★증권사가 아니라 거래소(ATS)★ 인데 증권사 칸에 들어와 있는 id 의 이름.
 * 출처는 백엔드 거래소 표 하나다 — `app/core/venues.py` `VENUES['nxt'].name`.
 *
 * ★이름을 주는 것이 ⟪연동을 기다리게 하는 것⟫ 이 되지 않게★ 그 줄의 꼬리표는
 *  「미연동」 이 아니라 「거래소」 이고(`VENUE_NOT_BROKER_BADGE`), 사유 상자는
 *  「증권사가 아니라 대체거래소(ATS)입니다 …」 다 — 이 조각은 그 문장의 ⟪머리말⟫ 을
 *  「nxt 는」 에서 「넥스트레이드 는」 으로 바꾸는 것뿐이다.
 */
export const VENUE_BROKER_NAMES: Record<string, string> = {
  nxt: '넥스트레이드',
};

/**
 * ★이름이 아직 0건인 id — ⟪세어서 적어 둔다⟫(§178)★
 *  · `yuanta`·`kb` — ★이 저장소의 어느 ⟪이름표⟫ 에도 0건★ 이다. 백엔드는 주석에만
 *    「유안타증권·KB증권」 이라 적고(`api/routes/instances.py:358`) PC 는 ⟪짧은 뱃지
 *    코드⟫ 만 갖는다(`brokerBrand.ts` `'유안타'`·`'KB'`) — 둘 다 ⟪표시 이름표⟫ 가
 *    아니라서 그대로 옮기지 않았다.
 * 이 목록은 ⟪지금 영문 id 가 찍히는 자리⟫ 를 못박아 두는 것이다 — 이름이 서는 날
 * 여기서 빠져야 하고, 계약시험이 그것을 센다.
 */
export const UNNAMED_BROKER_IDS: readonly string[] = [
  'yuanta', 'kb',
] as const;

/**
 * 그 계좌 줄에 적을 증권사 이름.
 *
 * ★순서가 뜻을 갖는다★
 *  ⑴ 서버가 `broker_label` 을 주면 ★그것이 이긴다★ — 화면이 서버 이름을 덮지 않는다
 *     (오늘은 0건이지만 그 칸이 서는 날 화면이 거짓말을 하지 않게 한다).
 *  ⑵ 종전 웹 13줄 → ⑶ 백엔드 표 → ⑶′ 백엔드 표의 ⟪긴 이름⟫ 넷 → ⑷ 거래소 표.
 *  ⑸ ★모르는 id 는 ⟪받은 값 그대로⟫ 다★ 이름을 지어내지 않는다(§178) — 그 자리에
 *     영문 id 가 서는 것은 ⟪이름표가 없다⟫ 는 사실 그대로다.
 */
export function instanceBrokerName(
  brokerType: string | null | undefined,
  serverLabel?: string | null,
): string {
  const fromServer = (serverLabel ?? '').trim();
  if (fromServer !== '') return fromServer;
  const id = (brokerType ?? '').trim();
  if (id === '') return '';
  const key = id.toLowerCase();
  return WEB_SHORT_BROKER_NAMES[key]
    ?? BACKEND_BROKER_NAMES[key]
    ?? BACKEND_LONG_BROKER_NAMES[key]
    ?? VENUE_BROKER_NAMES[key]
    ?? id;
}
