/**
 * ★예약매매 카드의 「점검 진단」 두 줄의 줄 높이★
 *
 * 이 두 줄은 **서버가 문장을 만들어 보내고 화면이 그대로 찍는** 자리다
 * (`ScheduledStrategy.last_check_note` · `VARCHAR(200)`). 엔진은 30초마다 평가하지만
 * 대부분 아무 일도 안 하고 끝난다 — 그때 «왜 아직 안 샀나» 에 답하는 **유일한 자리**가
 * 이 줄이다(`scheduled_strategy_engine._record_check` 머리주석) ::
 *   · `checkNote` — 🔍 줄. 「진입 조건 대기 중 — 현재가 70,000.00 / 조건 진입 ≤ 50,000」
 *     처럼 서버 문장 뒤에 「(13:41부터 같은 상태)」와 「· 엔진 정상 12초 전 확인」이
 *     이어 붙는다. 못 읽으면 고객은 **도는 전략을 죽은 줄 알고 껐다 켠다**.
 *   · `exitUnconfirmed` — ⚠ 줄. 「청산 체결 확인 중 — 확정되면 이 실현손익이 바뀔 수
 *     있습니다.」 바로 위 [실현손익] 이 **아직 확정이 아니라는** 단서다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 두 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — 둘 다 **fs 10 / lh 15**(비 1.5)라
 * 145% 환산비가 **1.034** 다. 잘리지는 않지만 한글(Noto Sans KR)의 자연 줄상자 1.3
 * 보다 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다. 배율로는 **116% 어름부터** 1.3 아래로
 * 내려간다(15 / (10 × 1.1538) = 1.30).
 *
 * ★이 자리는 이 화면에서 가장 긴 문장이 서는 곳이다★ 서버 문장이 200자까지 온다.
 * 안쪽 폭을 소스로 따로 계산했다(360dp · `.ai-team/measure-wrap-lines.py`) ::
 *   ⓐ `checkNote` **296px** — 360 − `itemCard` marginHorizontal(Spacing.lg) 12×2
 *      − `itemCard` paddingHorizontal 12×2 − `checkNoteBox` paddingHorizontal 8×2.
 *      「🔍 진입 조건 대기 중 — 현재가 70,000.00 / 조건 진입 ≤ 50,000  (13:41부터
 *      같은 상태)  · 엔진 정상 12초 전 확인」(80자) — **100% 2줄 · 130%부터 3줄**.
 *      가장 짧은 축인 「🔍 시세를 가져오지 못해 이번 점검을 건너뛰었습니다.」(29자)도
 *      **145% 에서 2줄**이다 — 한 줄뿐인 회가 없다.
 *   ⓑ `exitUnconfirmed` **312px** — `itemCard` 직속이다(상자가 안 씌워져 있다).
 *      「⚠ 청산 체결 확인 중 — 확정되면 이 실현손익이 바뀔 수 있습니다.」(38자) —
 *      **100% 1줄 · 115%부터 2줄**.
 *
 * ★두 값을 한 이름에 안 묶었다★ 지금은 둘 다 15 이고 StyleSheet 이름도 하나
 * (`checkNoteText`)지만 **안쪽 폭이 16px 다르고 상자 유무도 다르다** — 한쪽 글자
 * 크기가 달라져도 다른 쪽이 조용히 끌려가지 않게 자리마다 따로 든다
 * (`SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS` 가 먼저 쓴 꼴 그대로다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`scheduledCheckNoteLineHeight.test.ts`).
 */
export const SCHEDULED_CHECK_NOTE_LINE_HEIGHTS = {
  checkNote: 15,
  exitUnconfirmed: 15,
} as const;

export default SCHEDULED_CHECK_NOTE_LINE_HEIGHTS;
