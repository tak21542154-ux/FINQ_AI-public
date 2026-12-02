/**
 * ★「조건식이 잡는 종목을 대신 사 주지 않는다」 고지 한 자리의 줄 높이★
 *
 * 예약매매 등록 폼(`app/scheduled-new.tsx`)이 **조건검색식 진입**을 고른 고객에게
 * [지금 확인] 버튼 바로 위에 세우는 상자다(`finqScopeBox` 안의 `finqScopeText` ·
 * 글은 `lib/finqConditionSymbolCheck` 의 `finqConditionSymbolScopeNote()` 가 짓는다).
 *
 * ★이 한 자리가 왜 값이 큰가★ 화면 주석이 이 상자를 「㊱ 고객이 가장 자주 오해하는
 * 지점」이라 부른다. 고객은 조건검색식을 걸면 **그 식이 잡아 오는 종목들을** 사 주는
 * 줄 알지만, 엔진(`_finq_condition_met` · `_s9_symbol_candles`)은 위에 적은 **종목
 * 하나의 일봉만** 받아 그 종목이 조건에 맞는지만 본다. 이 말을 놓친 고객은 종목을
 * 하나만 적어 두고 「조건에 걸린 종목들이 알아서 들어오겠지」 하고 기다리다,
 * 영영 안 들어오는 전략을 돈 내고 걸어 둔다. PC 화면은 이 말을 아예 안 한다 —
 * 폰에만 있는 자리라 **여기서 안 읽히면 어디서도 못 읽는다.**
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — **fs 11 / lh 16**(비 1.4545)이라
 * 145% 환산비가 **1.003** 이다. 글자가 줄상자를 넘지는 않지만 한글(Noto Sans KR)의
 * 자연 줄상자 1.3 보다 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다. 배율로 보면
 * **112% 어름부터** 1.3 아래로 내려간다(16 / (11 × 1.1189) = 1.30 ·
 * 110% 는 1.322 로 아직 넉넉하다 — 시험이 양쪽을 다 못 박는다).
 *
 * ★한 줄뿐인 자리가 아니다 — 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 상자 안쪽 **314px**(360dp − `container` paddingHorizontal 14×2 − `finqScopeBox`
 * 테두리 1×2 − paddingHorizontal 8×2). `finqScopeText` 은 `finqScopeBox` 바로
 * 아래에 놓여 그 사이에 다른 가로 여백이 없다. 판정 함수가 실제로 내는 문장
 * (77자 · 고정 고지라 이 한 벌뿐이다)을 그대로 넣어 쟀다 ::
 *   · 100% — 글자폭 612px · **2줄**
 *   · 115% — 743px · **3줄**
 *   · 130% — 800px · **3줄**
 *   · 145% — 932px · **4줄**
 * 배율 1 에서 이미 2줄이고 145% 에서 4줄이다 — 붙는 자리가 세 군데 생긴다.
 *
 * ★`SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS` 에 묶지 않았다★ 비는 같지만(fs 11 / lh 16)
 * 그 셋은 **서버 대조 결과**를 말하는 줄이고(맨몸 줄 332px · ⚠ 상자 314px · 색이
 * `textMuted`·`success`·`error`), 이 자리는 서버에 묻지 않는 **고정 고지**다
 * (`surface` 배경 · `border` 테두리 · `textSecondary`). 근거가 다른 값을 한 이름에
 * 묶으면 한쪽 근거로 다른 쪽이 조용히 끌려간다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`scheduledFinqScopeLineHeight.test.ts`).
 */
export const SCHEDULED_FINQ_SCOPE_LINE_HEIGHT = 16;

export default SCHEDULED_FINQ_SCOPE_LINE_HEIGHT;
