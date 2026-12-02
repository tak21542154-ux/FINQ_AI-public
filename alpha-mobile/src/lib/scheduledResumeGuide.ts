// 계좌를 멈출 때 **함께 멈춘 예약매매 전략**을 어디서 다시 켜는지 — 화면과 분리한 이름 한 벌.
//
// ★종전에는 화면에 없는 이름을 가리켰다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ)★
// `instancePauseResult` 의 문구는 「… 자동으로 재개되지 않으니 **전략 화면**에서 직접 켜
// 주세요」 였는데, 폰 소스 전체에서 「전략 화면」 이 나오는 자리는 **그 문장(과 그 시험)뿐**
// 이다. 하단 탭 글자는 「홈 · 시스템 · 계좌 · 정보 · 시세」 라 그런 이름이 아예 없고,
// 고객은 그 이름을 찾아 화면을 헤매게 된다.
//
// ★실제로 켜는 자리★ 일시정지된 예약매매 전략을 되살리는 버튼(`전략 재개` ·
// `함께 멈춘 전략 N건 재개`)을 그리는 것은 `app/(tabs)/scheduled.tsx` 하나이고,
// 그 화면이 스스로 그리는 이름이 「예약 매매」다(머리글 · 「시스템」 탭의 카드 제목).
//
// ★PC 와 같은 이름을 가리킨다★ PC 도 이 문장을 한 벌로 쓰는데(`alpha-desktop/src/lib/
// instancePauseResult.ts`) 그쪽 메인 탭줄의 글자도 「예약 매매」다. 두 기기가 똑같이
// 그리는 이름이라 한쪽에서만 맞는 말이 되지 않는다.
//
// ★버튼 이름은 안 적는다★ 그 글자가 폰(`전략 재개`)과 PC(`▶ 재개`)에서 다르다 —
// 한쪽 버튼 이름을 박으면 다른 기기에서 다시 «없는 이름» 이 된다.

/**
 * 예약매매 화면이 **그리는 이름**(`app/(tabs)/scheduled.tsx` 머리글 · 「시스템」 탭 카드 제목).
 * 두 자리가 이 상수를 가져다 그리므로 이름을 고치면 안내도 같이 따라온다.
 */
export const SCHEDULED_SCREEN_TITLE = '예약 매매';

/**
 * 계좌와 함께 멈춘 예약매매 전략이 **셀 수 있을 만큼 있을 때** 덧붙이는 한 줄.
 *
 * 바뀐 것은 «가리키는 자리» 하나뿐이다 — 건수를 말하는 앞 토막도, 「직접 켜 주세요」로
 * 맺는 결도 종전 문장 그대로다.
 *
 * ★탭 한 걸음을 빼먹고 있었다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` PC↔폰 대조에서 났다)★
 * 이 줄은 「예약 매매」 하나만 가리켰는데, **폰에는 그 이름의 탭이 없다** —
 * `app/(tabs)/_layout.tsx` 의 탭은 「홈 · 시스템 · 계좌 · 정보 · 시세」 다섯뿐이고
 * `scheduled` 는 거기서 `href: null` 이라 탭바에 아예 안 뜬다(아래 `SCHEDULED_WHERE`
 * 주석이 이미 센 사실이다). 같은 파일의 다른 안내들은 그때 세운 규약대로 이미
 * `SCHEDULED_WHERE` 를 쓰는데(`scheduledRegNote`·`marketplacePrefill`),
 * **계좌를 멈춘 바로 그 순간에 뜨는 이 줄만** 안 따라왔다 — 돈이 걸린 전략이 멈춘 채로
 * 남는 회에 고객이 켤 자리를 찾다 못 찾는다.
 * ★PC 는 이 줄을 안 바꾼다★ 그쪽 「예약 매매」 는 상단 메인 탭줄에 **실재하는 탭**이다
 * (`alpha-desktop/src/lib/scheduledResumeGuide.ts` 의 `SCHEDULED_MAIN_TAB_LABEL`).
 * 같은 사실이라도 기기마다 실재하는 이름으로 적는다.
 */
export function pausedStrategiesResumeNote(count: number): string {
  return (
    ` 예약매매 전략 ${count}건도 함께 멈췄습니다 — 다시 [시작] 을 눌러도 전략은 자동으로 ` +
    `재개되지 않으니 ${SCHEDULED_WHERE} 에서 직접 켜 주세요.`
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   ★「예약 매매」 는 탭이 아니다 — 그 한 걸음을 적는다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ⁹)★

   위 `SCHEDULED_SCREEN_TITLE` 이 생기고도 **「예약 매매 탭」 이라 적는 자리가 한 곳**
   남아 있었다(`scheduledRegNote.ts` — 조건검색 결과 아래 줄). 폰 하단 탭은
   `app/(tabs)/_layout.tsx` 기준 「홈 · 시스템 · 계좌 · 정보 · 시세」 다섯뿐이고,
   `scheduled` 는 거기서 `href: null` 이라 **탭바에 아예 안 뜬다.** 실제로 들어가는
   길은 「시스템」 탭 안의 카드(`app/(tabs)/system.tsx` 의 `FeatureCard`)다.
   `ᵈʳᵛ-o¹ᵇ⁸`(조건검색)과 같은 꼴이라 그때 세운 규약을 그대로 쓴다 —
   «어디» 에 탭 한 걸음을 적고, «가서 찾아라» 대신 **그 자리에서 누를 것**을 준다.

   ★경로를 새로 짓지 않는다★ `/(tabs)/scheduled` 는 이미 `systemFormScope.ts` 가
   `REAL_STRATEGY_ROUTE` 로 들고 있었다 — 그쪽이 이 상수를 가져다 쓰게 바꿔
   **경로 문자열은 이 파일에만** 있다(두 벌이면 한쪽이 낡는다).
   ──────────────────────────────────────────────────────────────────────────── */

/** 하단 탭 「시스템」 에 **그려지는 글자**(`app/(tabs)/_layout.tsx` 의 `title`). */
export const SYSTEM_TAB_LABEL = '시스템';

/** 예약 매매 화면의 경로. 화면·안내·다른 진입 카드가 **같은 한 벌**을 쓴다. */
export const SCHEDULED_ROUTE = '/(tabs)/scheduled';

/**
 * 나중에 **다시 찾아올 자리** — 「시스템」 탭 안의 그 카드.
 * ★탭 한 걸음을 빼먹지 않는다★ 예약 매매는 탭이 아니라 그 탭 안의 칸이다.
 */
export const SCHEDULED_WHERE =
  `「${SYSTEM_TAB_LABEL}」 탭 › 「${SCHEDULED_SCREEN_TITLE}」`;

/** 보고 있는 화면에서 곧장 보내는 버튼에 그릴 글자. */
export const SCHEDULED_ACTION_LABEL = `${SCHEDULED_SCREEN_TITLE} 열기`;

/** 누를 자리가 있는 회에만 채운다 — 없으면 화면은 글만 그린다. */
export type ScheduledAction = { label: string; route: string };

/** 그 버튼 한 벌. 여러 화면이 이것을 그대로 그린다. */
export const SCHEDULED_OPEN_ACTION: ScheduledAction = {
  label: SCHEDULED_ACTION_LABEL,
  route: SCHEDULED_ROUTE,
};

/* ────────────────────────────────────────────────────────────────────────────
   ★등록 «폼» 의 이름도 한 벌로 둔다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ¹⁰)★
   전략마켓 복제 안내가 「이 설정으로 등록 폼 열기」 뒤에 «어느 화면이 열리는지» 를
   말해야 하는데, 그 머리글은 `app/scheduled-new.tsx` 에만 글자로 박혀 있었다.
   이름이 두 벌이면 한쪽이 낡는다 — 이 파일이 이미 겪은 병이다.
   ──────────────────────────────────────────────────────────────────────────── */

/** 등록 폼(`app/scheduled-new.tsx`)이 **그리는 머리글**. 안내가 이것을 가져다 적는다. */
export const SCHEDULED_FORM_TITLE = `${SCHEDULED_SCREEN_TITLE} 등록`;

/** 그 폼의 경로. 보내는 화면과 안내가 **같은 한 벌**을 쓴다. */
export const SCHEDULED_NEW_ROUTE = '/scheduled-new';

/**
 * 「함께 멈췄습니다」를 말한 회에 **그 자리에서 누를 것** — 없으면 `null`.
 *
 * ★말만 하고 손잡이를 안 주면 고객이 헤맨다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑻`)★
 * 위 `pausedStrategiesResumeNote` 는 「{SCHEDULED_WHERE} 에서 직접 켜 주세요」로 맺는데,
 * 폰에서 그 자리는 **탭바에 안 뜨는 화면**이다(`_layout.tsx` 에서 `href: null` —
 * 위 `SCHEDULED_WHERE` 주석이 이미 센 사실이다). 같은 파일의 `scheduledRegNote` 는
 * 그래서 이미 `SCHEDULED_OPEN_ACTION` 을 함께 준다 — 계좌를 멈춘 그 알림만 안 따라왔다.
 * ★건수를 못 센 회에는 `null` 이다★ 「함께 멈췄습니다」를 말하지 않은 회에 보낼 곳을
 * 만들지 않는다(§178 — 없는 사실로 손잡이를 세우지 않는다).
 */
export function pausedStrategiesResumeAction(count: number): ScheduledAction | null {
  return count > 0 ? SCHEDULED_OPEN_ACTION : null;
}
