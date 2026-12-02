/**
 * ★계좌 카드 안 「왜 멈췄나 · 이 수가 지금 값인가」 두 줄의 줄 높이★
 *
 * 이 둘은 `app/(tabs)/instances.tsx` 의 `sysStopText`·`instSyncNoteText` 이고,
 * 카드 **안**(`instBody`)에 서는 마지막 두 자리다. 같은 카드 안의 이웃 다섯
 * (고지 띠 셋 `lib/instancesCardNoticeLineHeight` · 미체결 칸 둘
 * `lib/instancesOpenOrdersLineHeight`)과도, 목록 끝 요약 둘
 * (`lib/instancesSummaryLineHeight`)과도 **폭이 다르다** — 그래서 따로 둔다.
 *
 * ★이 두 줄이 흐려지면 고객이 무엇을 못 하나★
 * · `sysStopText` — 「⚠ 고객님이 멈춘 것이 아닙니다 …」. 배지는 「중지」인데 **고객이
 *   누른 적이 없는** 정지다. 서버가 왜 끊었는지(재시작으로 실행이 사라짐 · 라이선스
 *   만료·계정 정지 · 장 마감)와 **그 사이 예약매매 전략 몇 건이 함께 멈췄는지**,
 *   그리고 「정정 전까지 그 전략이 주문을 냈을 수 있으니 체결 내역을 확인해 주세요」
 *   까지 이 한 자리가 말한다. 읽히지 않으면 고객은 자기가 껐다고 믿고 며칠을 두거나,
 *   **나간 줄 모르는 주문을 확인하지 않는다**(§178).
 * · `instSyncNoteText` — 「… 전에 받은 값입니다」·「아직 받지 못했습니다」·「모의투자
 *   계좌가 …에 마지막으로 잰 평가금액입니다 — 지금 값이 아닙니다」. 바로 위 세 숫자가
 *   **지금 값이 아니라는** 말을 이 카드에서 하는 유일한 자리다. 탭 위쪽 줄은 인스턴스
 *   전체의 `Math.max(lastSyncAt)` 하나로 판정해 셋 중 하나만 끊긴 회를 못 잡는다
 *   (`lib/syncFreshness` 의 `instanceSyncNote` 머리주석).
 *
 * ★RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다★ `fontSize` 만 곱해 그린다
 * (`lib/scaledLineHeight` 머리주석). 둘 다 **fs 11 / lh 16**(비 1.4545)이라
 * 145% 환산비가 **1.003** 으로 떨어진다 — 글자는 15.95 로 커지는데 줄 높이는 16
 * 그대로다. 한글(Noto Sans KR)의 자연 줄상자는 글자의 1.3 배가 넘으므로 줄이 붙는다.
 * (`measure-lineheight-ratio.py` 로 이 파일에 남은 네 자리를 다시 세어 고른 둘이다 —
 * 나머지 둘 `syncNoteText`·`linkNoteText` 는 **카드 밖**이라 폭도 비도 다르다.)
 *
 * ★폭을 소스로 다시 셌다(2026-09-28 · 추측 0건 · 두 자리가 서로 다르다)★
 * · `sysStopText` — 상자 `sysStop` 은 `instBody` 의 바로 아래 자식이고 테두리 1 ::
 *     360dp − `instCard.marginHorizontal`(`Spacing.lg` 12)×2 = 336
 *           − `instCard` 테두리(`hairlineWidth` ≈ 0.5)×2 = 335
 *           − `instAccent.width` 3 = 332
 *           − `instBody.padding`(`Spacing.lg` 12)×2 = 308
 *           − `sysStop.paddingHorizontal`(`Spacing.sm` 6)×2 = 296
 *           − `sysStop.borderWidth` 1×2 = **294**
 *   고른 계좌·알림이 짚은 계좌는 카드 테두리가 1 이라 293 이다.
 *   ★아이콘이 없다★ 이 상자는 `Text` 한 장뿐이고 `⚠` 는 **문장 안**에 있다.
 * · `instSyncNoteText` — 상자 `instSyncNote` 는 테두리가 **없고** 안쪽여백이 더 넓으며,
 *   `flexDirection: 'row'` 로 **아이콘이 앞에 선다** ::
 *     336 − 0.5×2 − 3 − 24 = 308
 *         − `instSyncNote.paddingHorizontal`(`Spacing.md` 8)×2 = 292
 *         − `Ionicons` size 13 − `gap`(`Spacing.sm` 6) = **273**
 *   같은 카드 안인데도 `sysStop` 보다 **21px 좁다** — 그래서 줄 수를 따로 쟀다.
 *
 * ★그 문장이 실제로 여러 줄이 되는가도 글꼴로 셌다(§178 · `.ai-team/measure-wrap-lines.py`)★
 * 글귀를 지어내지 않았다 — 백엔드 `instance_manager.system_stop_notice` 와 폰
 * `lib/syncFreshness`·`lib/mockPersistedAsset` 의 함수를 **실제로 불러** 나온 문장
 * 그대로 넣어 쟀다. 안드로이드 기준(`char`) ::
 *   · `sysStopText`(폭 294px · `⚠ ` 두 글자를 붙여 쟀다)
 *       `market_closed`·전략 2건(300자) — 100% **8줄** · 115% 10 · 130% 10 → 145% **12줄**
 *       `runtime_lost`·전략 2건(234자) — 100% **6줄** · 115% 8 · 130% 8 → 145% **10줄**
 *       모르는 사유(96자) — 100% 3 · 130% 3 → 145% **4줄**
 *   · `instSyncNoteText`(폭 273px)
 *       `SYNC_NEVER_NOTE`(68자) — 100% 3 → 145% **4줄**
 *       `syncStaleNote`(50자) — 100% 2 → 145% **3줄**
 *       `mockPersistedAssetNote`(78자) — 100% 3 → 145% **4줄**
 * 한 줄뿐이라 고칠 결함이 0개인 자리가 아니다 — `sysStopText` 는 **배율 1 에 이미
 * 여섯~여덟 줄**이고 145% 에서 열두 줄까지 간다. 카드에 높이 제한이 없어 카드가
 * 그만큼 길어진다.
 *
 * ★두 값을 하나로 합치지 않았다★ 지금은 둘 다 16 이지만 폭이 21px 갈리고, 글자
 * 색이 갈리고(`warning` / `textMuted`), 문장을 짓는 곳도 다르다(백엔드
 * `instance_stop_notice` / 폰 `instanceSyncNote`·`mockPersistedAssetNote`).
 * 「서버가 내 계좌를 끊었다」와 「이 수가 낡았다」를 눈으로 가르는 것이 이 카드의
 * 일이라 자리마다 따로 든다.
 *
 * ★`instMeta` 는 여기 없다★ 같은 카드의 `instMeta`·`instName` 에는 `lineHeight` 가
 * 아예 없어 **고칠 결함이 0개**다(RN 기본 줄 높이는 배율을 따라간다).
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다
 * (`instancesCardStateLineHeight.test.ts`).
 */
export const INSTANCES_CARD_STATE_LINE_HEIGHTS = {
  sysStopText: 16,
  instSyncNoteText: 16,
} as const;

export default INSTANCES_CARD_STATE_LINE_HEIGHTS;
