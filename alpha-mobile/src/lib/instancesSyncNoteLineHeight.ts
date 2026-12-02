/**
 * ★인스턴스 탭 «카드 밖» 안내 띠 — 「이 숫자가 무엇으로 이루어졌나」 한 줄의 줄 높이★
 *
 * 이 자리는 `app/(tabs)/instances.tsx` 의 `syncNoteText` 이고, 상자는 `syncNoteBox` 다.
 * 카드(`instCard`) **밖** · KPI 타일 바로 아래에 서서, 화면 맨 위 「총 평가금액」과
 * 「자산군 배분」이 **무엇으로 계산된 수인지**를 말한다. 한 이름을 **세 자리**가 쓴다 ::
 * `sharedPaperNote` · `freshness.note` · `aggregateNote`.
 *
 * ★이 줄이 흐려지면 고객이 무엇을 못 하나★
 * · `sharedPaperNote`(`lib/sharedPaperAccount.sharedPaperAccountTotalNote`) — 「코인
 *   모의투자는 계좌가 하나뿐이라 인스턴스 N개를 합계에서 뺐습니다 …」. 이 줄이 안 읽히면
 *   타일의 「N개 포트폴리오」가 목록 줄 수와 어긋나 보여 **집계가 빠진 것으로** 읽힌다.
 * · `freshness.note`(`lib/syncFreshness` 의 `SYNC_NEVER_NOTE`·`syncStaleNote`) — 「위
 *   숫자는 받은 값이 아닙니다」·「N분 전에 받은 값입니다 …」. 화면 맨 위 총자산이
 *   **지금 값이 아니라는** 말을 탭 전체를 두고 하는 유일한 자리다.
 * · `aggregateNote`(`lib/syncFreshness.aggregateSyncNote`) — 「위 합계(총 평가금액·오늘
 *   손익)와 아래 자산군 배분에는 갱신이 끊긴 계좌 N개의 값, 아직 한 번도 받지 못한 계좌
 *   M개의 0이 들어 있습니다 …」. 낡은 값을 합계에서 **빼지 않고 그대로 두는 대신**
 *   무엇이 섞였는지 적기로 한 그 줄이라(그 함수 머리주석), 읽히지 않으면 §178 이 깨진다.
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리는 **fs 11(`FontSize.xs`) / lh 17**
 * (비 1.5455)이라 145% 환산비가 **1.066** 으로 떨어진다 — 글자는 15.95 로 커지는데 줄
 * 높이는 17 그대로다. 한글(Noto Sans KR)의 자연 줄상자는 글자의 1.3 배가 넘으므로
 * 줄이 붙는다.
 *
 * ★이 파일의 이웃 넷과 비가 다르다 — 그래서 이름을 따로 둔다★ 같은 화면의
 * `instancesSummaryLineHeight`·`instancesCardNoticeLineHeight`·
 * `instancesOpenOrdersLineHeight`·`instancesCardStateLineHeight` 는 전부 **lh 16**
 * (비 1.4545 · 환산 1.003)이다. 이 자리만 17 이라 고치기 전 환산비도, 고친 뒤 값도
 * 다르다 — 한 이름으로 묶으면 한쪽이 틀린 수를 쓰게 된다.
 *
 * ★폭을 소스로 셌다(2026-09-28 · 추측 0건)★ `syncNoteBox` 는 카드 밖이고 테두리가
 * **왼쪽만 3**(나머지는 `hairlineWidth`)이며 앞에 아이콘이 선다 ::
 *     360dp − `marginHorizontal`(`Spacing.lg` 12)×2 = 336
 *           − `borderLeftWidth` 3 − 오른쪽 `hairlineWidth`(≈0.5) = 332.5
 *           − `padding`(`Spacing.md` 8)×2 = 316.5
 *           − `Ionicons` size 15 − `gap`(`Spacing.sm` 6) = **약 295px**
 * 같은 화면의 카드 안 자리들(294px·295px·273px)과 수가 가깝지만 **다른 상자**다 —
 * 카드 밖이라 카드 테두리·강조 띠(`instAccent` 3)를 안 뺀다.
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 글귀를 지어내지 않았다 — 위 세 함수를 **실제로 불러** 나온 문장 그대로 넣어 쟀다.
 * 폭 295px · fs 11 · 안드로이드 기준(`char`) ::
 *   · `sharedPaperAccountTotalNote(2)`(64자) — 100% **2줄** · 115% 3 · 130% 3 → 145% **3줄**
 *   · `SYNC_NEVER_NOTE`(68자)           — 100% **2줄** · 115% 3 · 130% 3 → 145% **3줄**
 *   · `syncStaleNote(12분)`(50자)        — 100% **2줄** · 115% 2 · 130% 2 → 145% **2줄**(word 3)
 *   · `aggregateSyncNote` 두 갈래(97자)  — 100% **3줄** · 115% 4 · 130% 4 → 145% **4줄**
 * 한 줄뿐이라 고칠 결함이 0개인 자리가 아니다 — 배율 1 에서 이미 두~세 줄이다.
 *
 * ★세 자리를 한 이름으로 묶었다 — 이웃과 달리 가를 근거가 없다★ 상자가 `syncNoteBox`
 * 하나이고(폭·테두리·여백이 같다), 아이콘 크기도 15 로 같으며, 셋 다 「이 숫자가
 * 무엇인가」를 말하는 같은 층이다. 이 파일의 다른 묶음들이 갈린 이유는 **폭이 갈려서**
 * 였다 — 여기엔 그 근거가 없다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`instancesSyncNoteLineHeight.test.ts`).
 */
export const INSTANCES_SYNC_NOTE_LINE_HEIGHTS = {
  syncNoteText: 17,
} as const;

export default INSTANCES_SYNC_NOTE_LINE_HEIGHTS;
