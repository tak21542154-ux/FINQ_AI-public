/**
 * ★예약매매 「진행중」 탭의 「지금 무엇이 되고 있나」 세 줄의 줄 높이★
 *
 * 앞 조각(`scheduledRowNoticeLineHeight`)이 고친 셋은 **못 하고 있는 일**을 말한다
 * (⏸ 매수정지 · ⚠ 주문 미전송 · ⛔ 붙을 수 없는 계좌). 이 셋은 그 반대편이다 —
 * 화면이 «지금 이렇게 돌고 있다» 고 말하는 줄이고, 그래서 **경고 상자가 안 씌워져
 * 있다**. 색도 흐리고 테두리도 없으니 붙어 읽히면 고객은 그냥 안 읽는다 ::
 *   · `waitBanner` — 「감시중 n건 · 다음 장 시작 후 진입 조건이 충족되면 자동으로
 *     매수됩니다」. 조건을 걸어 두고 **아무 일도 안 일어나는 동안** 화면이 그 까닭을
 *     말하는 유일한 자리다. 이것을 못 읽으면 고객은 «안 도는 것» 으로 오해한다.
 *   · `sumNote` — 「외 n건 — 계약 수·잔고 비율로 등록해 금액 합계에 넣지 않았습니다」.
 *     바로 위 [총 투입] 칸이 **왜 내가 넣은 것보다 작은가**에 답하는 한 줄이다.
 *     못 읽으면 고객은 그 합계를 제 투입액으로 믿는다.
 *   · `nxtOk` — 「○○증권 는 넥스트레이드 회원 목록에 있습니다 — 08:00~20:00 접수.」
 *     [NXT] 를 **직접 고른** 줄에만 선다. 15:30 이후에도 주문이 나간다는 확인이다.
 *
 * ★이 자리를 앞 조각이 「따로 잰다」 고 적어 두었다★ `scheduledRowNoticeLineHeight`
 * 머리주석 마지막 줄이 `nxtOkText` 를 그 축(「못 하고 있는 일」)이 아니라며 남겼다.
 * 같은 삼항의 `warn` 갈래(`noLiveOrderText`)만 배율을 타고 `ok` 갈래는 안 탔다 —
 * 큰글씨 고객 화면에서 **한 줄 건너 줄 높이가 갈려 있었다**.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 세 자리를
 * `.ai-team/measure-lineheight-ratio.py` 로 셌다 — 셋 다 **fs 11 / lh 16**(비 1.4545)
 * 이라 145% 환산비가 **1.003** 이다. 잘리지는 않지만 한글(Noto Sans KR)의 자연
 * 줄상자 1.3 보다 좁아 윗줄 받침과 아랫줄 첫 획이 붙는다. 배율로 보면 **112% 어름
 * 부터** 1.3 아래로 내려간다(16 / (11 × 1.1189) = 1.30).
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 360dp 기기 · 안드로이드 · Noto Sans KR. 안쪽 폭이 **셋 다 다르다 — 섞지 않았다** ::
 *   ⓐ `waitBanner` **286px** — 360 − `waitBanner` marginHorizontal 12×2 − 테두리 1×2
 *      − paddingHorizontal 12×2 − 아이콘 16 − gap 8. `waitText` 는 `flex: 1` 이다.
 *      「감시중 3건 · …자동으로 매수됩니다.」(42자) — 100%부터 145%까지 **내내 2줄**.
 *   ⓑ `sumNote` **295px** — 360 − `Card` marginHorizontal(Spacing.xl) 16×2 −
 *      hairline 테두리 − `Card` padding(Spacing.xl) 16×2. 가운데 정렬이다.
 *      「외 3건 — …넣지 않았습니다」(38자) — **100% 1줄 · 115%부터 2줄**.
 *   ⓒ `nxtOk` **312px** — `itemCard` 직속(360 − margin 12×2 − padding 12×2 · 상자 없음).
 *      「한국투자증권 는 …08:00~20:00 접수.」(45자) — 100%부터 **2줄**(가장 짧은
 *      이름표 「키움증권」 43자만 100% 1줄 · 115%부터 2줄).
 *   즉 세 자리 다 **145% 에서 두 줄이고 붙는 자리가 생긴다** — 한 줄뿐인 자리가 없다.
 *   (같은 파일의 `extremeName` 은 `numberOfLines={1}` 이라 고칠 결함이 0개다 — 뺐다.)
 *
 * ★세 값을 한 이름에 안 묶었다★ 지금은 셋 다 16 이지만 폭도 근거도 다르다 — 한
 * 자리의 글자 크기가 달라져도 나머지 둘이 조용히 끌려가지 않게 자리마다 따로 든다
 * (`SCHEDULED_ROW_NOTICE_LINE_HEIGHTS` 가 먼저 쓴 꼴 그대로다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`scheduledRunningNoteLineHeight.test.ts`).
 */
export const SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS = {
  waitBanner: 16,
  sumNote: 16,
  nxtOk: 16,
} as const;

export default SCHEDULED_RUNNING_NOTE_LINE_HEIGHTS;
