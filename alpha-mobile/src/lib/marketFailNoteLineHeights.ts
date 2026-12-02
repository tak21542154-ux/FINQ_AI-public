/**
 * ★시세 화면이 «왜 이것을 못 보여주는지» 적는 두 자리의 줄 높이★
 *
 * 이 두 줄은 `app/(tabs)/market.tsx` 의 `issueFailNote` 와 `starFailNote` 다.
 * 둘 다 **사유를 적는 유일한 자리**다 ::
 *   · `issueFailNote` — 뉴스·공시 섹션이 막혔을 때 그 섹션 자리에 서는 줄.
 *     이 줄이 없던 때에는 실패한 쪽 배열이 `[]` 가 되어 섹션이 아예 안 그려졌고,
 *     고객은 「공시가 없다」고 읽었다 — 실제로는 물어보지도 못한 것이다
 *     (`lib/issueFailNote` 머리주석 · §178).
 *   · `starFailNote` — 이 폰에 저장된 관심종목 목록을 못 읽었을 때 별표 아래 서는 줄.
 *     별표를 «꺼짐» 으로 그리지 않기 위해 있는 줄이고, 「담아 둔 목록을 덮어쓰지
 *     않았다」는 사실을 말하는 곳도 여기뿐이다(`lib/watchlistStarNote` 머리주석).
 * 두 줄이 붙어 흐려지면 고객은 **막혔다는 사실도, 무엇을 해야 하는지도** 못 읽는다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). `.ai-team/measure-lineheight-ratio.py` 로 셌다 ::
 *   · `issueFailNote` — fs 12 / lh 18 (비 **1.5000**)
 *   · `starFailNote`  — fs 12 / lh 18 (비 **1.5000**)
 * 밑수가 하나라 **둘이 같은 배율에서 한꺼번에** 한글 줄상자(1.3) 아래로 떨어진다 ::
 *   115% 1.3043(간신히 넘는다) · **130% 1.1538** · 145% **1.0345**.
 *
 * ★두 줄이 실제로 여러 줄이 되는가도 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 비만 낮고 한 줄뿐인 자리(로고·별표 모양)는 고칠 결함이 0개다. 폭을 조상까지 세어
 * 잡았다 — 이웃 화면의 수를 베끼지 않았다 ::
 *   · `issueFailNote` **296px** — 360 − `IssueSubtab` ScrollView 의
 *     `contentContainerStyle` 패딩 `Spacing.xl`(16)×2 − `Card` 기본 패딩
 *     `Spacing.xl`(16)×2. 바깥 래퍼는 `<View style={{ flex: 1 }}>` 라 0 을 깎는다.
 *     (`Card` 테두리는 `StyleSheet.hairlineWidth` 라 1px 아래다 — 줄 수를 못 바꾼다.)
 *   · `starFailNote` **336px** — 360 − 제 스타일의 `paddingHorizontal`
 *     `Spacing.lg`(12)×2. 조상 `container` 는 가로 패딩이 0 이다.
 * 잰 줄 수(word·char 가 같았다 · 145% 별표 읽기실패만 word 5 · char 4 로 갈려
 * **적은 쪽**을 적었다) ::
 *   · `issueFailNote` 296/12 — 사유 뒤에 `요청: {라벨} {경로}` 줄이 `\n` 으로 늘
 *     붙으므로 **어느 회든 최소 2줄**이다(`quoteFailNote:144`).
 *     「인증이 만료되었습니다. 다시 로그인해 주세요. / 요청: 뉴스 …」 네 배율 다 2줄 ·
 *     「서버가 응답하지 않습니다. … / 요청: 공시 …」 100%·115% 2줄 → **130% 3줄** · 145% 3
 *   · `starFailNote` 336/12 — 읽기 실패 전문(105자) 100% **3줄** → 115% 4 ·
 *     **130% 4줄** · 145% 4 · 저장 실패 전문(63자) 100%·115% 2줄 → **130% 3줄** · 145% 3
 *
 * ★모르는 것을 말하지 않는다(§178)★
 * · 백엔드가 준 사유 원문(`rawErrorText`)이 붙는 회는 길이가 회마다 달라 **줄 수를
 *   안 적었다** — 위 수는 저장소에 정본이 있는 문장만이다. 원문이 붙으면 줄이
 *   늘어날 뿐이라 이 고침이 더 필요해진다.
 * · 같은 스타일을 쓰는 「수집된 뉴스가 아직 없습니다.」 는 네 배율 다 **1줄**이라
 *   그 자리에는 고칠 결함이 0개다 — 그래도 같은 줄이므로 함께 키운다(줄이 하나면
 *   줄 높이를 키워도 잘릴 것이 없다).
 * · 이 화면에 `numberOfLines` 로 두 줄에 묶인 `issueTitle`(비 1.46)·`memoPlaceholder`
 *   (비 1.54) 는 **이 조각이 0줄 건드리지 않았다** — 이 두 자리는 사유가 아니다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`marketFailNoteLineHeights.test.ts`).
 */
export const MARKET_FAIL_NOTE_LINE_HEIGHTS = {
  /** 뉴스·공시 섹션이 막혔을 때 그 자리에 적는 사유(폭 296px). */
  issueFailNote: 18,
  /** 관심종목 목록을 못 읽었을 때 별표 아래 적는 사유(폭 336px). */
  starFailNote: 18,
} as const;

export default MARKET_FAIL_NOTE_LINE_HEIGHTS;
