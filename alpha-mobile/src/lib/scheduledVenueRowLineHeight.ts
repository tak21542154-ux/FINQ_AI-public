/**
 * ★예약매매 카드의 「거래소 · 평일 몇 시까지 접수」 줄의 줄 높이★
 *
 * 이 줄은 **내 전략이 몇 시까지 주문을 내는가**를 적는 자리다
 * (`lib/scheduledVenue` `scheduledVenueText` · `scheduledVenueLine`) — 진행중
 * (`active`) **국내주식** 카드에만 선다 ::
 *   · 「거래소 한국거래소(KRX) · 평일 09:00~15:30 접수 · 증시 휴장일 제외」(46자)
 *   · 「거래소 넥스트레이드(NXT) · 평일 08:00~20:00 접수 · 증시 휴장일 제외」(47자)
 *   · 「거래소 자동 라우팅(SOR) · 평일 08:00~20:00 접수 · 증시 휴장일 제외」(47자 ·
 *     `venue` 가 빈 값·`null` 인 회도 엔진과 같은 규칙으로 여기로 온다)
 * ★2026-10-09 에 꼬리말 ⟪· 증시 휴장일 제외⟫(11자)이 붙어 **다시 쟀다**★ 그 꼬리말이
 * 없으면 이 줄은 휴장일에 거짓이 된다(`lib/scheduledVenue` 머리주석) — 종전 수가
 * 그대로 남아 있으면 다음 회차가 낡은 수를 믿는다.
 * **폰에는 전략 상세 화면이 없다** — 상태바가 15:30 부터 「장 마감」이라 적는 동안
 * `nxt`·`auto` 전략은 20:00 까지 주문을 낸다(`app/core/venues.py`). 그 사실을 폰에서
 * 읽을 수 있는 자리는 이 한 줄뿐이다(PC 는 `ScheduledStrategyPanel:1043`).
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — **fs 11 / lh 16**(비 1.4545)이라
 * 145% 환산비가 **1.003** 이다. 잘리지는 않지만(1 위다) 한글(Noto Sans KR)의 자연
 * 줄상자 1.3 보다 훨씬 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다. 배율로는 **112%
 * 어름부터** 1.3 아래로 내려간다(16 / (11 × 1.12) = 1.299).
 *
 * ★안쪽 폭을 소스로 계산했다 — 312px★ 360dp 기기에서 360 − `itemCard`
 * marginHorizontal(`Spacing.lg` = 12)×2 − `itemCard` paddingHorizontal 12×2 다.
 * 이 `<Text>` 를 감싼 `<View>` 에는 스타일이 **없고**(`scheduled.tsx:1092`), 그 위는
 * `itemCard` 하나뿐이다 — 그 사이의 `itemHeader`·`deadRowBox` 따위는 전부 이 줄보다
 * 앞에서 닫힌다. JSX 조상을 훑어 확인했다.
 *
 * ★그 줄이 실제로 두 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다★
 * 판정·표기 함수를 **실제로 불러** 받은 네 글귀를 `.ai-team/measure-wrap-lines.py`
 * 로 쟀다(312px · fs 11) ::
 *   · 한국거래소(KRX) 46자 — 100% 1줄 → **115%부터 2줄**(307 → 368px)
 *   · 넥스트레이드(NXT) 47자 — **100% 부터 이미 2줄**(319px · 312 를 7px 넘는다)
 *   · 자동 라우팅(SOR) 47자 — 100% 1줄 → **115%부터 2줄**(309 → 373px)
 *   · 표에 없는 값(예 「거래소 bogus」 9자)은 145% 에서도 1줄 — 이 회만 고칠 것이 0개다.
 * 즉 **실제로 서는 세 값 전부** 두 줄이 되고(종전 145% → 이제 100~115%), 그 줄 사이가
 * 붙는다. ★세 줄이 되는 회는 0개다★ 145% 에서도 word·char 둘 다 2줄이다 —
 * 이 `<Text>` 에는 `height`·`maxHeight`·`numberOfLines` 가 0개라 잘리지 않는다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`scheduledVenueRowLineHeight.test.ts`).
 */
export const SCHEDULED_VENUE_ROW_LINE_HEIGHT = 16;

export default SCHEDULED_VENUE_ROW_LINE_HEIGHT;
