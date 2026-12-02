// 데스크톱 관심종목 — 저장소 한 곳.
// ============================================================================
// 종전에는 이 키를 PortfolioPanel 만 알고 있었다. 조건검색이 "내 관심종목만
// 훑기"를 하려면 같은 목록을 읽어야 하므로 여기로 뺐다(사본을 만들면 두 화면이
// 서로 다른 목록을 보게 된다).
// localStorage 의 `storage` 이벤트는 **다른 탭에서만** 뜬다 — 같은 창의 다른
// 패널에 알리려면 직접 쏴야 해서 `alpha:watchlist-changed` 를 함께 쓴다.
export const WATCHLIST_KEY = 'alpha_watchlist'
export const WATCHLIST_EVENT = 'alpha:watchlist-changed'

/** 기본 관심종목 — 처음 켠 고객 화면이 비지 않게 하는 씨앗(NAVER·LG화학·삼성바이오). */
const SEED = ['035420', '051910', '207940']

/**
 * 저장된 관심종목을 읽되, **「못 읽었다」와 「읽었는데 담긴 것이 없다」를 가른다.**
 *
 * ★왜 갈라야 하나★ 그리는 쪽에는 둘 다 빈 목록으로 족하다(관심 탭이 한 번 비어 보일
 * 뿐이다). 그런데 **그 위에 쓰는 쪽**은 다르다 — `PortfolioPanel` 은 이 목록을 상태의
 * 씨앗으로 삼고 `useEffect` 가 그 상태를 곧바로 다시 저장한다. 못 읽은 회에 빈 목록을
 * 씨앗으로 쥐면 **고객이 손도 대지 않았는데 관심종목이 통째로 지워진다**(그 뒤로는
 * 저장소가 멀쩡해져도 돌아오지 않는다).
 *
 * · `ok:false` — `localStorage` 가 **던졌다**(사생활 모드·용량·저장소 손상). 담긴 것이
 *   무엇인지 모르므로 **그 위에 쓰면 안 된다.**
 * · `ok:true` + 빈 목록 — 담긴 값이 **깨졌거나 배열이 아니다.** 지킬 옛 목록이 애초에
 *   없으므로 그 위에 써도 잃는 것이 없다.
 * · `ok:true` + 씨앗 — 아직 한 번도 담은 적이 없다(첫 실행).
 */
export function loadWatchlistResult(): { ok: boolean; codes: string[] } {
  let raw: string | null
  try {
    raw = localStorage.getItem(WATCHLIST_KEY)
  } catch {
    return { ok: false, codes: [] }
  }
  if (!raw) return { ok: true, codes: [...SEED] }
  try {
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return { ok: true, codes: [] }
    // 문자열만 남긴다 — 저장이 깨져 있어도 스캔 요청에 쓰레기를 실어 보내지 않는다.
    return { ok: true, codes: arr.filter((c): c is string => typeof c === 'string' && c.trim().length > 0) }
  } catch {
    return { ok: true, codes: [] }
  }
}

/** 관심종목 목록. 못 읽으면 빈 목록(위 주석의 '그리는 쪽'). 종전과 같은 값을 돌려준다. */
export function loadWatchlist(): string[] {
  return loadWatchlistResult().codes
}

export function saveWatchlist(codes: string[]): void {
  // 저장소가 막힌 회에도 같은 창의 다른 패널은 바뀐 목록을 봐야 한다 —
  // 그래서 저장 실패를 삼키고 신호는 그대로 쏜다(종전에는 여기서 던져
  // `PortfolioPanel` 의 useEffect 가 통째로 멎었다).
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(codes))
  } catch {
    /* 저장 못 해도 이번 회 화면은 계속 쓴다 */
  }
  window.dispatchEvent(new CustomEvent(WATCHLIST_EVENT, { detail: { codes } }))
}

// ── 종목명 기억 ───────────────────────────────────────────────────────────────
// 관심종목 저장소는 **코드만** 담는다. 국내주식은 `data/stocks` 의 CODE_TO_NAME
// 으로 이름을 풀 수 있지만 코인(`KRW-XRP`)은 그 표에 없다 — 담아 두면 목록에
// 코드만 남아 고객이 무엇을 담았는지 알 수 없다.
// 검색으로 담을 때 거래소가 준 이름을 여기 같이 적어 둔다. **지어내지 않는다**:
// 기억에 없으면 코드를 그대로 보여준다(§178).
export const WATCHLIST_NAMES_KEY = 'alpha_watchlist_names'

/** 위 `loadWatchlistResult` 와 같은 가름 — 이름 지도 쪽. */
export function loadWatchlistNamesResult(): { ok: boolean; names: Record<string, string> } {
  let raw: string | null
  try {
    raw = localStorage.getItem(WATCHLIST_NAMES_KEY)
  } catch {
    return { ok: false, names: {} }
  }
  if (!raw) return { ok: true, names: {} }
  try {
    const obj = JSON.parse(raw)
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: true, names: {} }
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string' && v.trim()) out[k] = v
    }
    return { ok: true, names: out }
  } catch {
    return { ok: true, names: {} }
  }
}

export function loadWatchlistNames(): Record<string, string> {
  return loadWatchlistNamesResult().names
}

export function rememberWatchlistName(code: string, name: string): void {
  if (!code || !name || code === name) return
  // ★못 읽은 회에는 «아예 쓰지 않는다»★ 지금 쥔 것은 빈 지도가 아니라 **모르는 지도**라,
  // 그 위에 쓰면 여태 외워 둔 이름이 전부 사라지고 목록에 코드만 남는다.
  // 안 쓰면 잃는 것은 **방금 담은 하나**의 이름뿐이다 — 적게 잃는 쪽을 고른다.
  const cur = loadWatchlistNamesResult()
  if (!cur.ok) return
  if (cur.names[code] === name) return
  try {
    localStorage.setItem(WATCHLIST_NAMES_KEY, JSON.stringify({ ...cur.names, [code]: name }))
  } catch {
    // 저장소가 막혀 있어도 관심종목 추가 자체는 계속돼야 한다 — 이름만 못 외운다.
  }
}

/** 업비트 원화마켓 코드인가(`KRW-BTC`). 화면이 코인 뱃지를 붙이는 판단에 쓴다. */
export function isKrwCoinCode(code: string): boolean {
  return /^KRW-[A-Z0-9]+$/.test((code || '').trim().toUpperCase())
}

/**
 * 관심종목 코드 → 이 코드가 어느 시장 것인가.
 *
 * ★백엔드와 같은 판단이어야 한다★ 조건검색이 관심종목을 훑을 때 서버
 * (`condition_engine.classify_symbol`)가 코드 모양으로 자산군을 정한다.
 * 화면이 다른 기준으로 뱃지를 붙이면 고객은 '해외주식'이라 적힌 종목이
 * 국내주식으로 훑히는 것을 보게 된다. 규칙을 같게 둔다:
 *   `KRW-XXX` → 코인 · 숫자 6자리 → 국내주식 · 영문 1~5자 → 해외주식.
 * 어느 것도 아니면 `unknown` — 지어내지 않고 뱃지를 붙이지 않는다(§178).
 */
export type WatchlistAsset = 'coin' | 'kr_stock' | 'us_stock' | 'unknown'

export function watchlistAssetOf(code: string): WatchlistAsset {
  const c = (code || '').trim().toUpperCase()
  if (/^KRW-[A-Z0-9]{2,20}$/.test(c)) return 'coin'
  if (/^\d{6}$/.test(c)) return 'kr_stock'
  if (/^[A-Z]{1,5}$/.test(c)) return 'us_stock'
  return 'unknown'
}
