// 관심종목 영속 store (AsyncStorage)
// 시세 화면 별표 토글 → 정보 → 관심종목 탭 표시

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { SelectedStock } from './selected';

const KEY = 'alpha_watchlist_v1';

/**
 * 관심종목 읽기 결과. **'못 읽었다' 와 '담아 둔 게 없다' 는 다른 사실이다.**
 *
 * ★왜 생겼나(조각 ㊳‴)★ 여기는 실패를 `catch { return [] }` 로 삼켜, 부르는 쪽이
 * 실패했다는 사실조차 손에 쥐지 못했다. 조건검색 화면은 그 `[]` 를 그대로 믿고
 * 「내 관심종목 **0**」 이라 단언하며 칩을 잠갔다 — 별표를 담아 둔 고객에게
 * 잰 적 없는 수를 말한 것이다(§178).
 *
 * 실제로 던지는 자리: AsyncStorage 읽기 실패(안드로이드 SQLite 손상·용량부족),
 * 저장값이 깨져 `JSON.parse` 가 던지는 경우.
 */
export interface WatchlistLoad {
  /** 저장소를 실제로 읽었나. `false` 면 `items` 는 **아무 주장도 아니다**. */
  ok: boolean;
  items: SelectedStock[];
  /** 실패 사유 — 받은 값 그대로. 성공이면 `null`(지어내지 않는다). */
  error: unknown;
}

/** 읽기 성공 여부까지 돌려주는 원본. 수를 화면에 적는 쪽은 이것을 쓴다. */
export async function loadWatchlistResult(): Promise<WatchlistLoad> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return { ok: true, items: raw ? JSON.parse(raw) : [], error: null };
  } catch (e) {
    return { ok: false, items: [], error: e };
  }
}

/**
 * 종전 그대로의 시그니처 — 실패를 구분할 필요가 없는 쪽(별표 토글 등)이 계속 쓴다.
 * 동작도 종전과 같다(실패하면 빈 목록).
 */
export async function loadWatchlist(): Promise<SelectedStock[]> {
  return (await loadWatchlistResult()).items;
}

/** 저장 성공 여부까지 돌려주는 원본. 저장됐다고 화면에 말하는 쪽은 이것을 쓴다. */
export async function saveWatchlistResult(
  list: SelectedStock[],
): Promise<{ ok: boolean; error: unknown }> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(list));
    return { ok: true, error: null };
  } catch (e) {
    return { ok: false, error: e };
  }
}

/** 종전 그대로의 시그니처 — 실패를 구분할 필요가 없는 쪽이 계속 쓴다. */
export async function saveWatchlist(list: SelectedStock[]): Promise<void> {
  await saveWatchlistResult(list);
}

/**
 * 별표 토글 결과.
 *
 * ★왜 생겼나(조각 ㊳⁗ — 소스로 잰 것, 추측 0건)★ 종전 `toggleWatchlist` 는
 * `loadWatchlist()`(실패를 `[]` 로 삼키는 쪽)를 거쳤다. 그래서 저장소 읽기가 깨진
 * 상태에서 별표를 **한 번 누르면** `idx=-1` → `next=[stock]` → `saveWatchlist([stock])`,
 * 즉 **담아 둔 관심종목 전체가 그 한 종목으로 덮여 사라졌다.** 읽지 못한 목록 위에
 * 쓰는 것은 지우는 것과 같다.
 */
export interface WatchlistToggle {
  /** 요청한 대로 목록이 바뀌고 저장됐나. */
  ok: boolean;
  /** 우리가 아는 목록. `failedAt === 'load'` 면 **아무 주장도 아니다**. */
  items: SelectedStock[];
  /** 이 종목이 지금 담겨 있나. 모르면 `null`(지어내지 않는다). */
  starred: boolean | null;
  /** 어디서 걸렸나. 성공이면 `null`. */
  failedAt: 'load' | 'save' | null;
  /** 실패 사유 — 받은 값 그대로. */
  error: unknown;
}

/**
 * 별표를 토글한다. ★읽기가 깨졌으면 저장하지 않는다★ 그 갈래에서 우리가 손에 쥔
 * 목록은 빈 목록이 아니라 **모르는 목록**이고, 그 위에 쓰면 고객 데이터를 지운다.
 */
export async function toggleWatchlistResult(stock: SelectedStock): Promise<WatchlistToggle> {
  const cur = await loadWatchlistResult();
  if (!cur.ok) {
    // 읽지 못한 목록 위에 쓰지 않는다 — 여기서 저장하면 전체가 덮인다.
    return { ok: false, items: [], starred: null, failedAt: 'load', error: cur.error };
  }
  const idx = cur.items.findIndex((s) => s.code === stock.code);
  const next = idx >= 0 ? cur.items.filter((s) => s.code !== stock.code) : [stock, ...cur.items];
  const saved = await saveWatchlistResult(next);
  if (!saved.ok) {
    // 저장이 실패했으면 담긴 상태는 **바뀌지 않았다**. 바뀐 척하지 않는다.
    return { ok: false, items: cur.items, starred: idx >= 0, failedAt: 'save', error: saved.error };
  }
  return { ok: true, items: next, starred: idx < 0, failedAt: null, error: null };
}

/** 종전 그대로의 시그니처. 읽기가 깨진 갈래에서 **더 이상 목록을 덮지 않는다**. */
export async function toggleWatchlist(stock: SelectedStock): Promise<SelectedStock[]> {
  return (await toggleWatchlistResult(stock)).items;
}

/** 담겨 있는지 — 못 읽었으면 `null`. '모른다' 를 '안 담겼다' 로 바꾸지 않는다. */
export async function isInWatchlistResult(
  code: string,
): Promise<{ starred: boolean | null; error: unknown }> {
  const res = await loadWatchlistResult();
  if (!res.ok) return { starred: null, error: res.error };
  return { starred: res.items.some((s) => s.code === code), error: null };
}

export async function isInWatchlist(code: string): Promise<boolean> {
  const list = await loadWatchlist();
  return list.some((s) => s.code === code);
}
