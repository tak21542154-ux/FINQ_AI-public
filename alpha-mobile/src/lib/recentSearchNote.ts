// 폰 종목 검색 모달 '최근 검색' — 못 읽은 것을 '검색한 적 없음' 으로 그리지 않게
// (2026-09-04, 조각 ㊳¹³ᶠ 의 마지막 한 곳)
//
// ★왜 이 파일이 생겼나(소스로 잰 것 — 추측 0건)★
// `src/ui/StockSearchModal.tsx:39` 의 `catch { return [] }` 가 저장소 읽기 실패를
// **빈 목록으로 위장**했고, `:156` 의 게이트 `{!query.trim() && recent.length > 0 && …}`
// 때문에 「🕐 최근 검색」 구역이 **통째로 사라졌다**. 고객이 보는 화면은 '한 번도
// 검색한 적 없는 새 고객' 과 한 픽셀도 다르지 않다 — 잰 적 없는 것을 말한 것이다(§178).
//
// ★더 나쁜 것★ `saveRecentSearch` 가 그 `[]` 를 받아 `[고른 종목]` 하나로 덮어썼다.
// 못 읽은 목록을 지운 것이다 — `watchlistStarNote.ts` 가 별표에서 이미 닫은 것과
// **같은 파괴**다(그 파일: "말한 대로 지웠다"). 그래서 읽기 실패는 이제 던지고,
// 저장 쪽은 그 예외를 받아 **아무것도 쓰지 않는다.**
//
// ★사유를 해석하지 않는다★ 받은 말을 그대로 전한다. 다만 `quoteFailNote` 를 그대로
// 쓰지는 않는다 — 그 기본 문구는 「백엔드 연결을 확인해 주세요」인데 이 실패는
// **폰 안 저장소**라 거짓말이 된다. 사유 문자열을 꺼내는 한 벌만 그 파일에서 가져온다
// (조각 ㊳‴·㊳⁗ 와 동일한 처방 — 라우트가 없는 자리다).

import { rawErrorText } from './quoteFailNote';

/** 최근 검색 목록을 어디까지 아는가. `known` 일 때만 '없다' 고 말해도 된다. */
export type RecentLoadState = 'loading' | 'known' | 'failed';

/** 관측한 사실 — 어느 갈래에서도 참이다. 원인을 단정하지 않는다. */
export const RECENT_OBSERVED = '이 폰에 저장된 최근 검색 기록을 읽지 못했습니다.';

/**
 * 고객이 할 일. ★'기록은 그대로 있습니다' 라고 말하지 않는다★ 읽지 못한 갈래에서
 * 그것을 확인한 적이 없다(§178). 우리가 아는 사실은 **덮어쓰지 않았다는 것**뿐이다.
 * 검색 자체는 막히지 않는다는 것도 함께 알린다 — 이 구역이 비어도 종목은 고를 수 있다.
 */
const ACTION =
  '담아 둔 기록을 덮어쓰지 않도록 이번에 고른 종목도 저장하지 않았습니다. 검색과 선택은 그대로 됩니다.';

/** 사유를 한 마디도 못 얻었을 때의 문구. */
export const RECENT_LOAD_FAIL_NOTE = `${RECENT_OBSERVED} ${ACTION}`;

/** 「🕐 최근 검색」 자리에 적을 안내문. 관측 사실 → 사유 → 할 일. */
export function recentLoadFailNote(err: unknown): string {
  const raw = rawErrorText(err);
  if (!raw) return RECENT_LOAD_FAIL_NOTE;
  return `${RECENT_OBSERVED}
사유: ${raw}
${ACTION}`;
}

/** 화면이 「🕐 최근 검색」 자리에 무엇을 그릴지. */
export type RecentSectionView =
  | { kind: 'hidden' }
  | { kind: 'chips' }
  | { kind: 'note'; note: string };

/**
 * ★성공한 고객의 화면은 한 픽셀도 안 바뀐다★ 종전 게이트
 * `!query.trim() && recent.length > 0` 과 `known`·`loading` 갈래에서 결과가 같다.
 * 달라지는 것은 `failed` 하나뿐이다 — 종전에는 그것도 `hidden` 이었다.
 *
 * 검색어를 친 뒤에는 실패해도 숨긴다. 그 화면의 주인공은 검색 결과이고,
 * 최근 검색은 애초에 안 보이는 자리다.
 */
export function recentSectionView(opts: {
  hasQuery: boolean;
  state: RecentLoadState;
  count: number;
  err?: unknown;
}): RecentSectionView {
  if (opts.hasQuery) return { kind: 'hidden' };
  if (opts.state === 'failed') return { kind: 'note', note: recentLoadFailNote(opts.err) };
  return opts.count > 0 ? { kind: 'chips' } : { kind: 'hidden' };
}
