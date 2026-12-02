/**
 * ★「실전과 다른 점」 칸의 줄 높이 — ★재는 글자 **자신**이 폭을 깎는 첫 자리★★
 *
 * ★이 줄이 붙으면 고객이 무엇을 잃나 — 이것은 **컴플라이언스 문장**이다★
 * `itemDetail` 이 말하는 것은 **모의가 실전과 어디서 다른가**다
 * (`app/services/paper_disclosures.py` 의 `detail`). 보기 ::
 *   「휴장일에는 '휴장'으로 표시되고 시장가는 거부됩니다. 지정가는 다음 개장일
 *     예약으로 접수되어 그날까지 살아 있습니다. 다만 달력이 만들어진 뒤 새로
 *     지정되는 임시공휴일은 반영되지 않을 수 있습니다.」
 * 그리는 조각(`src/ui/PaperDisclosures.tsx`)의 머리주석이 ★「차이만 보여준다.
 * ‘그러니 실전에서는 이렇게 하세요’ 를 붙이면 투자자문이 된다」★ 고 못 박아 둔
 * 자리다. 즉 이 칸은 **덧붙일 수 없는** 문장이라 안 읽히면 대신할 곳이 없다 —
 * 고객은 **모의 성적을 실전 성적으로 읽는다**(펀딩비·슬리피지·환전 스프레드가
 * 빠진 성적이다).
 *
 * ★줄 높이는 배율과 같이 안 커진다★ RN 은 `fontSize` 만 시스템 글씨 배율로 곱하고
 * `StyleSheet` 의 `lineHeight` 는 **안 곱한다**(`lib/scaledLineHeight` 머리주석).
 * 이 자리는 fs **11** / lh **16** 이라 밑수가 **1.4545** 다 ::
 *   115% **1.2648** · 130% 1.1189 · 145% **1.0031**.
 * 한글(Noto Sans KR)의 자연 줄상자 1.3 을 **115% 에서 이미** 밑돈다.
 * (`.ai-team/measure-lineheight-ratio.py` 를 이 회차에도 **다시 돌렸다** ::
 *  비를 낸 스타일 130건 · 못 낸 것 1건 · 145% 환산비 1.00 아래 3건 ·
 *  밑수 1.4545 띠 **23곳** — 이 자리가 그 23곳 중 하나였다.)
 *
 * ★★★폭 **320px** — ★재는 글자 자신이 폭을 깎는다(이 시리즈에서 처음이다)★★★
 *   `styles.screen`(ScrollView · `flex`·배경만) → **360**
 *   − `contentContainerStyle={{ padding: Spacing.md }}`(**8**)×2 → 344
 *   − 이 조각 `styles.card` → 344 (★`padding` 이 **없다**★ · `borderRadius`·
 *     `marginBottom`·`overflow` 뿐이고 테두리도 0건 — 카드마다 padding 이 있다고
 *     버릇으로 빼면 **없는 수**가 나온다)
 *   − 이 조각 `styles.body` 의 `paddingHorizontal: Spacing.md`(**8**)×2 → 328
 *   − 이 조각 `styles.item` → 328 (`gap: 2` 뿐)
 *   − ★`styles.itemDetail` **자신**의 `paddingLeft: 8`★ → **320**
 *     ★한쪽 변뿐이라 ×2 하지 않는다★ 앞 회차가 `borderLeftWidth: 3` 에서 남긴
 *     새 사실(「`border`·`padding` 은 **어느 변인지**까지 보라」)이 여기 다시 걸린다.
 *     그리고 앞 자리들은 폭을 깎는 것이 전부 **조상**이었는데 여기는 **재는 글자
 *     자신의 스타일**이 8 을 깎는다 — 조상만 훑으면 328 이라는 틀린 수가 나온다.
 *
 * ★`fontSize` 가 **토큰이 아니라 날수 11** 이다★ `itemDetail: { … fontSize: 11 … }` —
 * `FontSize.xs` 를 고쳐도 이쪽은 **안 움직인다**. 바로 위 `itemTitle` 은
 * `FontSize.xs` 토큰을 쓰는데 값이 같아 **눈으로는 구분이 안 된다**(앞 회차의
 * `closedBody`/`closedTitle` 과 똑같은 함정이다). 시험이 그 구분을 글자 그대로 잰다.
 *
 * ★★«여러 줄이 되는가» 를 **갈래 스물** 전부 따로 쟀다★★ 글귀는 앱이 박아 둔 것이
 * 아니라 **서버 원문**이다(`_BY_MARKET` 자산군 다섯 + `_COMMON` 셋 = **detail 20개**).
 * `.ai-team/measure-wrap-lines.py 320 11 …` 를 스물에 다 돌린 결과 ::
 *   · **100% 에서 이미 두 줄 이상인 갈래가 14개**다. 그 중 가장 긴 둘은
 *     us_stock 휴장일(158자) **100% 4줄 → 145% 6줄** ·
 *     kr_stock 휴장일(110자) **100% 3줄 → 145% 5줄** 이다.
 *     ★즉 115%(비 1.2648)면 그 넷~여섯 줄이 **서로 붙는다**★
 *   · 100% 에 한 줄이지만 **115% 부터 두 줄**이 되는 갈래 2개
 *     (us_stock 「해외 실시간 시세는 …」 35자 · crypto 「업비트 공개 호가로 …」 36자).
 *   · ★네 배율 **전부 한 줄**인 갈래 4개는 고칠 결함이 0건이다(§178)★
 *     「매매 수수료만 반영합니다.」(14자 · crypto·spot) ·
 *     「거래소 공개 호가로 체결합니다.」(17자 · spot·futures).
 *     ★자산군을 코인 현물로 놓고 보면 **아무 배율에서도 안 바뀐다** — 그것을
 *     「안 고쳐졌다」로 읽지 마라. 국내주식·해외주식으로 놓고 봐야 보인다.★
 *   · 130% 에서 word/char 가 갈린 갈래는 **하나**다(51자 「… 그 차이(슬리피지)가 …」 ·
 *     145% 에서 word 3 / char 2). 나머지 열아홉은 두 셈이 같은 수를 냈다.
 *
 * ★같이 안 고친 자리(§178)★ 이 조각의 `title`·`toggle`·`itemTitle`·`error` 는
 * `lineHeight` 가 **0건**이라 배율과 같이 커진다(자연 줄상자) — 띠에 들어 있지 않다.
 * 특히 `itemTitle`(각 항목의 한 줄 제목)은 값을 옮겨 붙이면 100% 고객 화면이
 * 바뀐다. 지금 안 바뀌는 것이 옳다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`paperDisclosuresLineHeight.test.ts`).
 */

/**
 * 「실전과 다른 점」 본문 — 폭 **320px** · fs **날수 11**.
 * (360 − contentContainer `padding: Spacing.md` 8×2 − `card` **0** −
 *  `body` `paddingHorizontal: Spacing.md` 8×2 − `item` **0** −
 *  `itemDetail` 자신의 `paddingLeft` **8×1**)
 *
 * ★한 벌이 한 자리뿐인 이유★ 같은 조각의 다른 칸들은 `lineHeight` 를 아예 안 적어
 * 이 띠가 아니다. 늘리려면 그 자리의 폭·줄 수를 **따로 재고** 적어라.
 */
export const PAPER_DISCLOSURES_LINE_HEIGHTS = {
  itemDetail: 16,
} as const;

export default PAPER_DISCLOSURES_LINE_HEIGHTS;
