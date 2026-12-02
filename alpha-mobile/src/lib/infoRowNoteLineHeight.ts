/**
 * ★「정보」 탭 종목 줄의 사유 문장 줄 높이 — 한 화면 한 벌★
 *
 * 이 줄은 고객이 **숫자가 왜 없는지 · 그 숫자가 무엇인지**를 읽는 자리다
 * (`app/(tabs)/info.tsx` 의 `rowNote` · 관심종목/등락상위 목록) ::
 *   · `r.note` — 값을 못 받은 줄의 사유(「시세를 불러오지 못했습니다」·「실시세를 받지
 *     못했습니다」·「이 자산군은 시세 갱신을 지원하지 않습니다」·「종목코드를 읽을 수
 *     없습니다」). 이 줄이 §178 을 지키는 자리다 — 빈칸만 두지 않고 **왜 비었는지**를
 *     적는다. 잘리면 고객은 「-」만 보고 그것을 시세 0 으로 읽는다.
 *   · `r.sourceNote` — 숫자가 **있는** 줄에서 그 숫자가 무엇인지(「USD · 장마감
 *     최근가(Yahoo Finance)」·「USDT · Binance 실시세 · 거래대금 24h USDT」). 이 목록은
 *     자산군이 **섞여** 원화 줄 사이에 달러·USDT 줄이 선다 — 단위가 이 줄에만 있다.
 *     잘리면 고객이 달러 값을 원으로 읽는다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 비를 `.ai-team/measure-lineheight-ratio.py` 로 셌다 ::
 *   · `rowNote` — fs 11 / lh 15(비 1.36) → 145% 에 **0.940** — 줄 높이가 글자보다 작아진다.
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 셌다(§178)★
 * 소스가 이미 `numberOfLines={2}` 로 **두 줄임을 전제**하고 있고(비만 낮고 한 줄뿐인
 * 로고·별표와 다르다), 글꼴 실측도 같은 말을 한다
 * (`.ai-team/measure-wrap-lines.py` · Noto Sans KR · 360dp 기기에서 이 칸 안쪽 122px
 *  = (360 − 좌우 12×2) × flex 2/5.5) ::
 *   · 「이 자산군은 시세 갱신을 지원하지 않습니다」 — 100% 2줄 · 115%부터 3줄
 *   · 「시세를 불러오지 못했습니다」 — 네 배율 다 2줄
 *   · 「실시세를 받지 못했습니다」 — 100% 1줄 · 115%부터 2줄
 *   · 「USD · 장마감 최근가(Yahoo Finance)」 — 100% 2줄 · 115%부터 3줄
 *   · 「USDT · Binance 실시세 · 거래대금 24h USDT」 — 100% 2줄 · 115%부터 3줄
 * 즉 **다섯 문장 모두** 여러 줄이 되는 회가 있다.
 *
 * ★두 자리가 같은 값을 쓴다★ `note` 와 `sourceNote` 는 같은 칸 같은 스타일(`rowNote`)이고
 * 둘 중 하나만 선다(`{!r.note && !!r.sourceNote && …}`) — 그래서 값도 하나다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`infoRowNoteLineHeight.test.ts`). `INSTANCE_ADD_LINE_HEIGHTS` 가 먼저 쓴 수 그대로다.
 */
export const INFO_ROW_NOTE_LINE_HEIGHTS = {
  rowNote: 15,
} as const;

export default INFO_ROW_NOTE_LINE_HEIGHTS;
