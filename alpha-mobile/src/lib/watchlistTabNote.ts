// 폰 「정보 → 관심종목」 탭 — 못 읽은 목록을 '없다' 고 단언하지 않게 (2026-09-04, 조각 ㊳⁶)
//
// ★왜 이 파일이 생겼나(소스로 잰 것 — 추측 0건)★
// `app/(tabs)/info.tsx:156` 이 `loadWatchlist()`(실패를 `[]` 로 삼키는 종전 시그니처)를
// 썼다. 그래서 저장소 읽기가 깨지면(안드로이드 SQLite 손상·용량부족, 저장값이 깨져
// `JSON.parse` 가 던지는 경우) 이 탭이
//   · 「관심종목이 없습니다」 라고 **단언하고**
//   · 「종목 상세에서 관심종목으로 추가하면 여기에 표시됩니다」 라며
//     **이미 담아 둔 고객에게 틀린 안내**를 했다.
// 잰 적 없는 것을 없다고 말한 것이다(§178). 조각 ㊳‴(조건검색 칩)·㊳⁗(시세 별표)와
// 같은 병의 마지막 자리다.
//
// ★새 어휘를 최소로 둔다★ 관측 문장은 `watchlistScopeNote` 의 `WATCH_OBSERVED` 한 벌
// 그대로, 사유 추출도 `rawErrorText` 한 벌 그대로다. 여기서 새로 짓는 글자는 이 탭에서
// 고객이 할 일 한 줄뿐이다.
//
// ★`quoteFailNote` 의 기본 문구는 쓰지 않는다★ 「백엔드 연결을 확인해 주세요」인데
// 이 실패는 **폰 안 저장소**라 거짓말이 된다(㊳‴ 와 같은 판단).

import { rawErrorText } from './quoteFailNote';
import { WATCH_OBSERVED, type WatchLoadState } from './watchlistScopeNote';

export type { WatchLoadState };

/** 못 읽었을 때의 빈 상태 제목. ★'없습니다' 라고 말하지 않는다★ */
export const WATCH_TAB_FAIL_TITLE = '관심종목을 읽지 못했습니다';

/**
 * 고객이 할 일. ★'담아 둔 종목은 그대로 있습니다' 라고 말하지 않는다★
 * 저장소가 깨진 갈래에서는 그것을 확인한 적이 없다(§178). 이 탭이 화면에 들어올
 * 때마다 다시 읽는다는 것(`useFocusEffect`)만이 우리가 아는 사실이다.
 */
const ACTION = '아래로 당기거나 화면에 다시 들어오면 다시 읽습니다.';

/** 사유를 한 마디도 못 얻었을 때의 설명. */
export const WATCH_TAB_FAIL_NOTE = `${WATCH_OBSERVED} ${ACTION}`;

/** 빈 상태 설명 — 관측 사실 → 사유 → 할 일. 사유는 해석하지 않고 그대로 전한다. */
export function watchTabFailNote(err: unknown): string {
  const raw = rawErrorText(err);
  if (!raw) return WATCH_TAB_FAIL_NOTE;
  return `${WATCH_OBSERVED}
사유: ${raw}
${ACTION}`;
}

/**
 * 「관심종목이 없습니다 / 추가하면 여기에 표시됩니다」 를 말해도 되나.
 * 읽어 본 뒤에만 참이다 — 못 읽었으면 이미 담아 둔 고객에게 틀린 말이 된다.
 */
export function canClaimEmptyWatchTab(state: WatchLoadState): boolean {
  return state === 'known';
}
