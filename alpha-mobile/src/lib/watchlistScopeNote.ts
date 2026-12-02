// 폰 조건검색 — '내 관심종목' 칩이 못 읽은 것을 '0' 이라 말하지 않게 (2026-09-04, 조각 ㊳‴)
//
// ★왜 이 파일이 생겼나(소스로 잰 것 — 추측 0건)★
// 같은 화면의 `loadHoldings()` 는 이미 옳다 — `Promise.allSettled` 로 두 원본의 실패를
// 따로 붙들어 화면이 사유를 적는다. 그런데 바로 옆 `loadWatch()`(`condition-search.tsx:332`)
// 는 실패 갈래가 통째로 없었고, 밑단 `src/store/watchlist.ts` 이 `catch { return [] }` 로
// 예외를 **삼켜** 화면은 실패했다는 사실조차 손에 쥐지 못했다.
//
// 그래서 저장소 읽기가 깨지면(안드로이드 SQLite 손상·용량부족, 또는 저장값이 깨져
// `JSON.parse` 가 던지는 경우) 별표를 담아 둔 고객에게 화면이
//   · 「내 관심종목 **0**」 이라 **단언하고**
//   · 그 칩을 **비활성으로 잠그고**
//   · 「시세 화면에서 별표를 담거나…」 라고 **이미 담아 둔 사람에게 틀린 말**을 했다.
// 잰 적 없는 것을 0으로 말한 것이다(§178).
//
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다. 다만 `quoteFailNote` 를 그대로
// 쓰지는 않는다 — 그 기본 문구는 「백엔드 연결을 확인해 주세요」인데 이 실패는
// **폰 안 저장소**라 거짓말이 된다. 사유 문자열을 꺼내는 한 벌만 그 파일에서 가져온다.

import { rawErrorText } from './quoteFailNote';

/** 관심종목 목록을 어디까지 아는가. `known` 일 때만 개수를 수로 말해도 된다. */
export type WatchLoadState = 'loading' | 'known' | 'failed';

/**
 * 관측한 사실 — 어느 갈래에서도 참이다. 원인을 단정하지 않는다.
 *
 * ★한 벌만 둔다★ 관심종목 탭(`watchlistTabNote.ts`)도 같은 실패를 말한다.
 * 같은 사실을 두 문장으로 쓰면 고객이 다른 일이 난 줄로 읽는다.
 */
export const WATCH_OBSERVED = '이 폰에 저장된 관심종목 목록을 읽지 못했습니다.';

const OBSERVED = WATCH_OBSERVED;

/**
 * 고객이 할 일. ★'별표는 그대로 있습니다' 라고 말하지 않는다★ 저장소가 깨진
 * 갈래에서는 그것을 확인한 적이 없다(§178). 화면에 다시 들어오면 다시 읽는다는
 * 것만이 우리가 아는 사실이다(`useFocusEffect` 가 매번 다시 읽는다).
 */
const ACTION = "지금은 '내 관심종목'으로 대상을 좁힐 수 없습니다. 화면에 다시 들어오면 다시 읽습니다.";

/** 사유를 한 마디도 못 얻었을 때의 문구. */
export const WATCH_LOAD_FAIL_NOTE = `${OBSERVED} ${ACTION}`;

/** 칩 아래에 적을 '관심종목을 못 읽었다' 안내문. 관측 사실 → 사유 → 할 일. */
export function watchLoadFailNote(err: unknown): string {
  const raw = rawErrorText(err);
  if (!raw) return WATCH_LOAD_FAIL_NOTE;
  return `${OBSERVED}
사유: ${raw}
${ACTION}`;
}

/**
 * 칩에 적을 글자. **읽어 본 뒤에만 수를 말한다.**
 * 아직 읽는 중이거나 못 읽었으면 수를 빼는 쪽이 옳다 — 0 은 '담아 둔 게 없다'는
 * 주장인데, 그 두 갈래에서는 그것을 잰 적이 없다.
 */
export function watchScopeChipLabel(state: WatchLoadState, count: number): string {
  return state === 'known' ? `내 관심종목 ${count}` : '내 관심종목';
}

/**
 * 칩 아래 줄. 아무 말도 안 할 자리면 `null`.
 *
 * ★`loading` 에는 줄을 붙이지 않는다★ 저장소 읽기는 폰 안에서 밀리초 단위로 끝나
 * (네트워크가 아니다) 안내가 깜빡이기만 한다. 칩이 이미 수를 말하지 않으므로
 * 그 구간에도 **틀린 말은 없다**.
 */
export function watchScopeNote(state: WatchLoadState, failNote: string): string | null {
  if (state !== 'failed') return null;
  return failNote || WATCH_LOAD_FAIL_NOTE;
}

/**
 * 「별표를 담거나 매수하면 …」 안내를 해도 되나.
 * 못 읽은 채로 그 말을 하면 **이미 담아 둔 고객에게 틀린 말**이 된다.
 */
export function canClaimNoWatchlist(state: WatchLoadState): boolean {
  return state === 'known';
}
