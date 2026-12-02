// 폰 「매매일지」 — 화면을 나갔다 와도 읽던 자리를 지킨다 (2026-09-14, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ³ᵃ²ᵃ¹)
//
// ★왜 생겼나(실측)★ 목록은 `TradeLogsScreen` 안의 `useState` 에만 있었다. 화면을 벗어나면
// 컴포넌트가 통째로 unmount 되어 그 상태가 사라지므로, [더 보기] 로 300건까지 펼쳐 놓고
// 탭을 한 번 오갔다 오면 **다시 100건부터**였다. 200건을 또 눌러 펼쳐야 했다.
//
// ★열쇠에 필터를 같이 넣는다★ 목록은 «기간(days) · 구분(event) · 종목(search)» 에 딸린
// 것이다(2026-09-28 부터 «자산군» 까지 넷이다). 그것들을 빼고 저장하면 7일치를 펼쳐 놓고
// 30일로 들어왔을 때 **남의 목록을 그 기간 것인 양** 보여 준다(§178 위반).
// 그래서 저장할 때 days·event·search·assetClass 를 함께 들고,
// 되살릴 때 필터도 같이 되돌린다 — 고객이 떠난 그 자리로 돌아간다.
//
// ★한 벌만 든다★ 저사양 기기를 위해 필터별로 쌓지 않고 «마지막에 실제로 보고 있던 목록»
// 하나만 든다. 고객이 돌아오는 자리는 떠난 자리 하나뿐이다.
//
// ★§178 — 되살린 목록은 «받아 둔 것»이다★ 되살리자마자 화면이 1페이지를 다시 받아 합친다.
// 그 갱신이 막히면 화면이 「아래는 이전에 받아 둔 목록입니다」를 사유와 함께 적는다.
// 오래된 것을 새것인 양 그리지 않으려고, 여기서도 나이가 `TRADE_LOG_CACHE_TTL_MS` 를
// 넘은 것은 아예 안 돌려준다(그 경우 종전처럼 처음부터 불러온다).
//
// ★계정이 바뀌면 버린다★ 이건 그 사람의 매매 기록이다. 로그인·로그아웃에서
// `clearTradeLogCache()` 를 부른다(`store/auth.ts`) — 다음 사람에게 보이면 안 된다.

/** 되살릴 수 있는 최대 나이. 이보다 오래된 것은 없는 셈 친다. */
export const TRADE_LOG_CACHE_TTL_MS = 10 * 60 * 1000;

export interface TradeLogCacheEntry<T> {
  /** 그 목록이 «어느 기간» 것인가 */
  days: number;
  /** 그 목록이 «어느 구분» 것인가. `''` = 전체 */
  event: string;
  /** 그 목록이 «어느 종목 검색어» 로 좁힌 것인가. `''` = 안 좁힘 */
  search?: string;
  /**
   * 그 목록이 «어느 자산군» 것인가. `''` = 전체.
   * ★열쇠에 함께 넣는 이유는 days·event·search 와 같다★ 「코인 현물」로 좁혀 둔 목록을
   * 자산군 칩이 [전체] 인 화면에 되살리면 전체 기록인 양 보여 준다(§178 위반).
   */
  assetClass?: string;
  /** [더 보기] 로 펼친 뒷페이지까지 전부 */
  items: T[];
  /** 서버가 준 기간 내 전체 건수. 못 받았으면 null — 지어내지 않는다 */
  total: number | null;
  /** 마지막으로 받은 페이지의 줄 수 — 「여기가 끝인가」 판정이 이어지게 한다 */
  lastPageCount: number | null;
}

interface StoredEntry extends TradeLogCacheEntry<{ id: number }> {
  savedAt: number;
}

let stored: StoredEntry | null = null;

/**
 * 지금 보고 있는 목록을 들어 둔다.
 *
 * 빈 목록은 들지 않는다 — 되살려 봐야 「기록이 없습니다」를 한 박자 먼저 그릴 뿐이고,
 * 그 사이 실제로 기록이 생겼다면 없다고 거짓말하는 꼴이 된다.
 */
export function saveTradeLogView<T extends { id: number }>(
  entry: TradeLogCacheEntry<T>,
  now: number = Date.now(),
): void {
  if (entry.items.length === 0) {
    stored = null;
    return;
  }
  stored = {
    days: entry.days,
    event: entry.event,
    search: entry.search ?? '',
    assetClass: entry.assetClass ?? '',
    items: [...entry.items],
    total: entry.total,
    lastPageCount: entry.lastPageCount,
    savedAt: now,
  };
}

/**
 * 떠난 자리를 되살린다. 든 게 없거나 너무 오래됐으면 `null` —
 * 호출부는 종전처럼 처음부터 불러온다.
 */
export function restoreTradeLogView<T extends { id: number }>(
  now: number = Date.now(),
): TradeLogCacheEntry<T> | null {
  if (!stored) return null;
  if (now - stored.savedAt > TRADE_LOG_CACHE_TTL_MS) {
    stored = null;
    return null;
  }
  return {
    days: stored.days,
    event: stored.event,
    search: stored.search ?? '',
    assetClass: stored.assetClass ?? '',
    items: [...stored.items] as T[],
    total: stored.total,
    lastPageCount: stored.lastPageCount,
  };
}

/** 들고 있던 것을 버린다. 계정이 바뀔 때 반드시 부른다. */
export function clearTradeLogCache(): void {
  stored = null;
}
