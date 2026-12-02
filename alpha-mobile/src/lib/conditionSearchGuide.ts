// 조건식을 **어디서 만드는지** — 화면과 분리한 이름 한 벌.
//
// ★종전에는 폰 탭줄에 없는 자리를 가리켰다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ⁸)★
// 예약 매매 목록(`app/(tabs)/scheduled.tsx`)에서 조건검색식이 지워진 전략을
// 되살리려는데 고를 조건식이 하나도 없으면 「저장된 조건식이 없습니다 —
// **조건검색 화면**에서 먼저 만들어 주세요.」 라고 적었다.
// ★이번 꼴은 앞의 넷과 다르다 — 이름은 실재한다★ 「조건검색」 이라는 글자는
// `app/(tabs)/info.tsx` 의 줄과 `app/condition-search.tsx` 의 머리글로 그려진다.
// 없는 것은 **«어디»** 다: 그 화면은 탭이 아니라 「정보」 탭 **안의 줄**로 들어가는데
// (폰 하단 탭은 「홈 · 시스템 · 계좌 · 정보 · 시세」), 안내가 그 한 걸음을 안 적는다.
// 고객은 탭줄에서 「조건검색」 을 찾다 못 찾는다 — `ᵈʳᵛ-o¹ᵇ⁵`(「계좌 탭」)와 같은
// 부류이고, 앞선 조각들이 세운 꼴(`INSTANCE_LIST_WHERE` = 「탭」 › 「화면」)을 그대로 쓴다.
//
// ★«가서 찾아라» 가 아니라 «여기서 눌러라» 로 맺는다(`ᵈʳᵛ-o¹ᵇ⁶`·`ᵇ⁷` 의 그 갈래)★
// 고객은 이미 되살리려는 전략 카드를 보고 있다. 그 자리에서 곧장 조건검색으로
// 보내면 탭을 뒤질 이유가 없고, 돌아오면 이 화면이 조건식 목록을 다시 읽는다
// (`useFocusEpoch` — 이미 있던 길이다). 나중에 다시 찾아올 자리 이름
// (`CONDITION_SEARCH_WHERE`)도 한 벌로 뽑아 같이 적는다.

/** 하단 탭 「정보」 에 **그려지는 글자**(`app/(tabs)/_layout.tsx` 의 `title`). */
export const INFO_TAB_LABEL = '정보';

/**
 * 조건검색 화면이 **그리는 이름** — 화면 머리글(`app/condition-search.tsx` 의
 * `Stack.Screen` `title`)과 「정보」 탭의 진입 줄(`app/(tabs)/info.tsx`).
 * 두 자리가 이 상수를 가져다 그리므로 이름을 고치면 안내도 같이 따라온다.
 */
export const CONDITION_SEARCH_SCREEN_TITLE = '조건검색';

/** 그 화면의 경로. 화면과 안내가 **같은 한 벌**을 쓰게 여기서만 적는다. */
export const CONDITION_SEARCH_ROUTE = '/condition-search';

/**
 * 나중에 **다시 찾아올 자리** — 「정보」 탭 안의 그 줄.
 * ★탭 한 걸음을 빼먹지 않는다★ 조건검색은 탭이 아니라 그 탭 안의 칸이다.
 */
export const CONDITION_SEARCH_WHERE =
  `「${INFO_TAB_LABEL}」 탭 › 「${CONDITION_SEARCH_SCREEN_TITLE}」`;

/** 이 화면에서 곧장 보내는 버튼에 그릴 글자. */
export const CONDITION_SEARCH_ACTION_LABEL = `${CONDITION_SEARCH_SCREEN_TITLE} 열기`;

/** 누를 자리가 있는 회에만 채운다 — 없으면 화면은 글만 그린다. */
export type ConditionSearchAction = { label: string; route: string };

export type RetargetCondsHint = {
  text: string;
  action: ConditionSearchAction | null;
};

/**
 * 「다시 지정할 조건검색식」 칸이 비었을 때 그 아래에 적을 말.
 *
 * @param condsCount 읽어 온 내 조건식 수. `null` 은 **아직 안 읽었다**(«없다» 가 아니다).
 * @param condsError 목록 조회가 실패한 사유(성공이면 빈 문자열).
 * @returns 할 말이 없으면 `null` — 화면은 아무것도 안 그린다.
 *
 * ★못 읽은 회를 «조건식이 없다» 로 단정하지 않는다(§178)★ 조회가 실패하면
 * 사유를 그대로 적고 «만들러 가라» 고 **안** 한다 — 이미 만들어 둔 고객에게
 * 거짓말이 되고, 같은 조건식을 또 만들게 한다.
 */
export function retargetCondsHint(
  condsCount: number | null,
  condsError: string,
): RetargetCondsHint | null {
  if (condsCount === null) return null;
  if (condsError) {
    return { text: `조건식 목록을 읽지 못했습니다 — ${condsError}`, action: null };
  }
  if (condsCount > 0) return null;
  return {
    text:
      `저장된 조건식이 없습니다 — 아래 [${CONDITION_SEARCH_ACTION_LABEL}] 를 누르면 `
      + `조건식을 만들 수 있습니다(적어 둔 전략은 그대로 있습니다). `
      + `나중에는 ${CONDITION_SEARCH_WHERE} 에서도 들어갈 수 있습니다.`,
    action: { label: CONDITION_SEARCH_ACTION_LABEL, route: CONDITION_SEARCH_ROUTE },
  };
}
