/**
 * ★예약매매 등록 폼(`app/scheduled-new.tsx`)의 「이 종목으로 되기는 하는가」 세 자리의 줄 높이★
 *
 * 이 셋은 고객이 **[등록] 을 누르기 전에** 그 종목이 실제로 있는지·이 조건식이 그
 * 종목을 판정할 수 있는지를 읽는 자리다. 등록이 거절할 것을 같은 사유로 미리 말하고,
 * 「등록해도 매번 진입이 보류되어 영영 매수되지 않는다」처럼 **돈이 안 나가는 이유**를
 * 말하는 자리이기도 하다 ::
 *   · `symCheckUnknown` — 종목 대조를 **못 한** 갈래. 통과도 거절도 아니다.
 *     `scheduledSymbolCheckFailNote` 가 세 줄(`\n`)을 이어 낸다 ::
 *     「종목을 대조하지 못했습니다 — 통과도, 거절도 아닙니다. …」(머리) +
 *     `strategySubmitFailNote` 의 사유 + 「요청: 종목 대조 /api/…/check-symbol」.
 *   · `symCheckOk` — 통과·정상 갈래. 「✓ 종목 대조 통과」와, 조건검색식 진입에서
 *     `finqConditionSymbolVerdict` 의 `matched`·`not_matched` 문장이 여기 선다.
 *   · `symCheckBadText` — 막는 갈래(`symCheckBad` ⚠ 상자 안). 서버가 준 대조 사유
 *     (`symCheck.reason`) · 넥스트레이드 회원 경고(`nxtVenueNote` 의 `warn`) ·
 *     「판정하지 못했습니다: …」(`finqSymError`) · `unsupported`·`no_data` 판정이 선다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 세 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — 셋 다 **fs 11 / lh 16**(비 1.4545)이라
 * 145% 환산비가 **1.003** 이다. 잘리지는 않지만 한글(Noto Sans KR)의 자연 줄상자 1.3
 * 보다 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다. 배율로 보면 **112% 어름부터**
 * 1.3 아래로 내려간다(16 / (11 × 1.1189) = 1.30 · 110% 는 1.322 로 아직 넉넉하다).
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 판정 함수·상수가 내는 문장을 그대로 넣어 쟀다(글귀를 지어내지 않았다). 상자 폭이
 * 달라 따로 쟀다 — 맨몸 줄 안쪽 **332px**(360dp − `container` paddingHorizontal 14×2),
 * ⚠ 상자 안쪽 **314px**(같은 계산에 `symCheckBad` 테두리 1×2 · paddingHorizontal 8×2 더 뺀 것).
 * 안드로이드 기준(`word`/`char` 둘 다 찍었고 아래는 `char` 쪽이다) ::
 *   · 대조 실패 머리(68자) — 100·115% 2줄 · **130%부터 3줄**. 그 아래 사유·요청 줄이
 *     더 붙으므로 이 자리는 **네 배율 모두 4줄 이상**이다.
 *   · 「지금 005930 은(는) 이 조건식을 충족하지 않습니다. …」(63자) — 100~130% 2줄 ·
 *     **145% 3줄**
 *   · 「005930 은(는) 조건검색이 판정할 수 없는 종목입니다 — … 영영 매수되지 않습니다.」
 *     (91자) — 100~130% 3줄 · **145% 4줄**
 *   · 넥스트레이드 회원 경고(97자) — 100~130% 3줄 · **145% 4줄**
 *   · 「판정하지 못했습니다: 요청이 실패했습니다. …」(40자) — 네 배율 다 2줄
 *
 * ★한 줄뿐인 꼴도 있다 — 그 회에는 잃는 것이 0개다★ `symCheckOk` 의 「✓ 종목 대조 통과」
 * 는 뒤에 「— 005930 로 등록됩니다」가 붙어도 네 배율 다 1줄이다(145% 284px < 332px).
 * 그 회에는 줄 높이만 커지고 글자는 그대로다 — 대신 **같은 자리**가 조건검색식 진입에서
 * 두세 줄이 되므로 고칠 결함이 0개인 자리는 아니다.
 *
 * ★`symCheckMuted` 는 여기 없다★ 그 스타일에는 `lineHeight` 가 **아예 없어**
 * (`app/scheduled-new.tsx`) RN 이 글꼴의 자연 줄상자를 쓴다 — 배율과 함께 커지므로
 * 고칠 결함이 0개다. 없던 문제를 만들지 않는다.
 *
 * ★`finqScopeText` 는 여기 없다★ 비는 같지만(fs 11 / lh 16) **다른 상자**
 * (`finqScopeBox` — `surface` 배경·`border` 테두리)에서 **다른 사실**(조건식이 잡는
 * 종목을 사 주는 게 아니라는 고지)을 말한다. 근거가 다른 값을 한 이름에 묶으면
 * 한쪽이 바뀔 때 다른 쪽이 조용히 끌려간다.
 *
 * ★세 값을 하나로 합치지 않았다★ 지금은 셋 다 16 이지만 폭도(332px vs 314px) 글자
 * 색도 다르다(`textMuted` · `success` · `error`) — 한 자리의 글자 크기가 달라져도 다른
 * 쪽이 같이 끌려가지 않게 자리마다 따로 들고 간다
 * (`SCHEDULED_CONSENT_LINE_HEIGHTS` 가 먼저 쓴 수 그대로다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`scheduledSymbolCheckLineHeight.test.ts`).
 */
export const SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS = {
  symCheckUnknown: 16,
  symCheckOk: 16,
  symCheckBadText: 16,
} as const;

export default SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS;
