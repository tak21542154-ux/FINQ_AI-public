/**
 * ★인스턴스 탭 «카드 밖» 주의 띠 둘 — 알림에서 들어온 갈래 · [시작] 전 고지의 줄 높이★
 *
 * 이 자리는 `app/(tabs)/instances.tsx` 의 `linkNoteText` 이고, 상자는 `linkNote` 다.
 * 카드(`instCard`) **밖**이고 **두 자리**가 한 이름을 쓴다 ::
 *   · `:653` — 알림에서 연 갈래(`lib/instanceDeepLink.instanceDeepLinkNote`). 앞에
 *     `Ionicons` 종 아이콘이 선다.
 *   · `:804` — 목록 바로 위 [시작] 전 고지(`lib/engineWindowNotice` · 문장은 백엔드
 *     `scheduler.market_closed_pre_start_note` 한 벌이다). **아이콘이 없다.**
 *
 * ★이 줄이 흐려지면 고객이 무엇을 못 하나★
 * · [시작] 전 고지는 **누르기 «전»에** 읽혀야 값이 있는 유일한 줄이다. 저녁·주말에
 *   켜면 실행이 몇 초 뒤 스스로 끝나고, **그 한 번에 그 계좌의 예약매매 전략이 함께
 *   일시정지되며 자동으로 재개되지 않는다**(`engineWindowNotice` 머리주석). 읽지 못한
 *   고객은 다음 개장 아침을 꺼진 채로 맞는다 — 실손해가 나는 자리다.
 * · 알림 갈래는 「알림에서 연 인스턴스 #N 을(를) 목록에서 찾지 못했습니다」와 「알림
 *   시점에 자동으로 시작되지 못한 인스턴스는 모두 N개였습니다」를 말한다. 안 읽히면
 *   못 찾은 것이 **없어진 것으로** 읽힌다(§178).
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 이 자리는 **fs 11 / lh 16**(비 1.4545)이라 145%
 * 환산비가 **1.003** 으로 떨어진다 — 글자는 15.95 로 커지는데 줄 높이는 16 그대로다.
 * 한글(Noto Sans KR)의 자연 줄상자는 글자의 1.3 배가 넘으므로 줄이 붙는다.
 *
 * ★이웃 `instancesSyncNoteLineHeight`(lh 17)와 값이 다르다 — 이름을 따로 둔다★
 * 같은 화면의 카드 밖 띠지만 `syncNoteBox` 는 lh 17(비 1.5455 · 환산 1.066)이고
 * `borderLeftWidth: 3` 이 따로 있다. 이쪽은 **테두리가 0** 이고 lh 16 이다 — 한 이름으로
 * 묶으면 한쪽이 틀린 수를 쓰게 된다.
 *
 * ★폭을 소스로 셌다(2026-09-28 · 추측 0건) — 두 자리가 20px 갈린다★ `linkNote` 는
 * 테두리가 없고 `marginHorizontal`(`Spacing.lg` 12) · `paddingHorizontal`
 * (`Spacing.md` 8) · `gap`(`Spacing.sm` 6) 이다 ::
 *     360dp − 12×2 = 336 − 8×2 = **320px**            ← `:804`(아이콘 없음 · 자식이
 *                                                        하나라 `gap` 도 안 먹는다)
 *     320 − `Ionicons` size 14 − `gap` 6 = **300px**  ← `:653`(종 아이콘이 선다)
 * 한 이름으로 묶었으므로 **두 폭 다** 줄 수를 쟀다(아래).
 *
 * ★그 문장이 실제로 여러 줄이 되는가를 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 글귀를 지어내지 않았다 — 두 함수를 **실제로 불러** 나온 문장 그대로 넣어 쟀다
 * (백엔드 쪽은 `.venv` 로 `market_closed_pre_start_note()` 를 호출해 받았다).
 * 안드로이드 기준(`char`) ::
 *   폭 **300px** · `:653` ::
 *   · `instanceDeepLinkNote` 못 찾은 갈래(56자) — 100% **2줄** · 115% 2 · 130% 2 → 145% **3줄**
 *   · 같은 함수 「모두 N개였습니다」 갈래(56자) — 100% **2줄** · 115% 2 · 130% 2 → 145% **3줄**
 *   폭 **320px** · `:804`(마크 `⚠` 를 붙여 실제로 그려지는 문장으로 쟀다) ::
 *   · `after_close`(장 마감 뒤 · 295자) — 100% **7줄** · 115% 9 · 130% 10 → 145% **11줄**
 *   · `special_pre_open`(수능 · 452자) — 100% **11줄** · 115% 13 · 130% 14 → 145% **16줄**
 * ★이 화면에서 가장 긴 자리다★ 한 줄뿐이라 고칠 것이 0개인 자리가 아니다 — 배율 1 에
 * 이미 7~11줄이고, 145% 에서는 열여섯 줄이 서로 붙는다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`instancesLinkNoteLineHeight.test.ts`).
 */
export const INSTANCES_LINK_NOTE_LINE_HEIGHTS = {
  linkNoteText: 16,
} as const;

export default INSTANCES_LINK_NOTE_LINE_HEIGHTS;
