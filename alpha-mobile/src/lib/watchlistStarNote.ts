// 폰 시세 화면 별표 — '못 읽었다' 를 '안 담겼다' 로 그리지 않게 (2026-09-04, 조각 ㊳⁗)
//
// ★왜 이 파일이 생겼나(소스로 잰 것 — 추측 0건)★
// `app/(tabs)/market.tsx:414` 는 `isInWatchlist(code).then(setStarred)` 로 별표를 그렸는데,
// 밑단 `src/store/watchlist.ts` 이 읽기 실패를 `[]` 로 삼켜 **담아 둔 종목의 별표가
// 꺼진 것처럼** 보였다. 더 나쁜 것은 그 다음 동작이다 — 그 상태에서 별표를 누르면
// `toggleWatchlist` 가 읽지 못한 목록 위에 `[stock]` 을 써서 **담아 둔 관심종목 전체가
// 사라졌다.** 잰 적 없는 것을 말했고(§178), 말한 대로 지웠다.
//
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다. `quoteFailNote` 의 기본 문구
// (「백엔드 연결을 확인해 주세요」)는 쓰지 않는다 — 이 실패는 **폰 안 저장소**라
// 거짓말이 된다. 사유 문자열을 꺼내는 한 벌만 그 파일에서 가져온다(조각 ㊳‴ 와 동일).

import { rawErrorText } from './quoteFailNote';

/** 이 종목이 관심종목에 담겨 있나. `null` 은 **모른다**(꺼짐이 아니다). */
export type StarState = boolean | null;

/** 별표 아이콘 이름(Ionicons). 모를 때는 채움도 빈 별도 아닌 제3의 모양을 쓴다. */
export function starIconName(state: StarState): 'star' | 'star-outline' | 'star-half-outline' {
  if (state === null) return 'star-half-outline';
  return state ? 'star' : 'star-outline';
}

/** 관측한 사실 — 어느 갈래에서도 참이다. 원인을 단정하지 않는다. */
const READ_OBSERVED = '이 폰에 저장된 관심종목 목록을 읽지 못했습니다.';
const SAVE_OBSERVED = '관심종목을 이 폰에 저장하지 못했습니다.';

/**
 * 읽기가 깨졌을 때 고객이 알아야 할 것.
 * ★'별표는 그대로 있습니다' 라고 말하지 않는다★ 저장소가 깨진 갈래에서 그것을
 * 확인한 적이 없다(§178). 우리가 아는 사실은 **덮어쓰지 않았다는 것**뿐이다.
 */
const READ_ACTION =
  '지금 이 종목이 담겨 있는지 알 수 없어, 담아 둔 목록을 덮어쓰지 않도록 별표를 바꾸지 않았습니다. 화면에 다시 들어오면 다시 읽습니다.';

/** 저장이 깨졌을 때. 읽기는 됐으므로 종전 상태는 **확인한 사실**이다. */
const SAVE_ACTION = '별표는 종전 그대로입니다. 폰 저장 공간을 확인한 뒤 다시 눌러 주세요.';

/** 사유를 한 마디도 못 얻었을 때의 문구. */
export const STAR_READ_FAIL_NOTE = `${READ_OBSERVED} ${READ_ACTION}`;
export const STAR_SAVE_FAIL_NOTE = `${SAVE_OBSERVED} ${SAVE_ACTION}`;

/**
 * 별표 아래에 적을 안내문. 관측 사실 → 사유 → 할 일.
 * 아무 말도 안 할 자리(성공·아직 읽는 중)면 `null`.
 */
export function starFailNote(failedAt: 'load' | 'save' | null, err: unknown): string | null {
  if (failedAt === null) return null;
  const observed = failedAt === 'load' ? READ_OBSERVED : SAVE_OBSERVED;
  const action = failedAt === 'load' ? READ_ACTION : SAVE_ACTION;
  const raw = rawErrorText(err);
  if (!raw) return `${observed} ${action}`;
  return `${observed}
사유: ${raw}
${action}`;
}
