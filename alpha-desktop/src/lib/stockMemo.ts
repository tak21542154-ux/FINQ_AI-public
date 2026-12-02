// 데스크톱 종목 메모 — 저장소 한 곳.
// ============================================================================
// 메모는 **이 기기에만** 담긴다(서버에 올리지 않는다). 그래서 저장소를 한 번 못 읽은
// 회에 그 위에 덮어쓰면 고객이 적어 둔 메모는 **영영 돌아오지 않는다.**
// `watchlist.ts`·`myCommunityPosts.ts` 와 같은 가름을 쓴다 —
// 「못 읽었다(`ok:false`)」와 「읽었는데 담긴 것이 없다(`ok:true` + 빈 문자열)」.
//
// ★한 키만 못 읽는 회는 없다★ `localStorage.getItem` 은 **담긴 키가 없으면 `null` 을**
// **돌려줄 뿐 던지지 않는다.** 던지는 것은 `localStorage` 라는 저장소 자체에 닿지
// 못할 때뿐이다(사생활 모드·용량·저장소 손상). 즉 `ok:false` 는 늘 **저장소가 통째로**
// **막힌 회**이고, 그 회에는 종목을 바꿔 봐도 똑같이 막혀 있다.
export const MEMO_KEY_PREFIX = 'alpha_memo_'

/** 종목 코드 → 메모 열쇠. 종목이 없으면 빈 문자열(읽지도 쓰지도 않는다). */
export function stockMemoKey(code: string): string {
  const c = (code || '').trim()
  return c ? `${MEMO_KEY_PREFIX}${c}` : ''
}

export type StockMemoRead = { ok: boolean; memo: string }

/**
 * 담아 둔 메모를 읽되, **「못 읽었다」와 「적어 둔 것이 없다」를 가른다.**
 *
 * ★왜 갈라야 하나★ 그리는 쪽은 둘 다 빈 칸이지만 **뜻이 정반대다.** 「적어 둔 것이
 * 없다」는 참말이고, 「못 읽었다」인데 빈 칸을 보이면 화면이 **거짓말을 한다** —
 * 고객은 자기가 적어 둔 메모가 사라진 줄 안다. 게다가 그 빈 칸에 한 글자만 쳐도
 * 종전 코드는 곧바로 `setItem` 으로 **옛 메모를 덮었다.**
 *
 * · `ok:false` — `localStorage` 가 **던졌다.** 담긴 것이 무엇인지 모르므로
 *   그 위에 쓰면 안 되고, 화면도 「없다」고 말해서는 안 된다.
 * · `ok:true` + 빈 문자열 — 이 종목에 적어 둔 메모가 없다(또는 지웠다).
 */
export function loadStockMemoResult(code: string): StockMemoRead {
  const key = stockMemoKey(code)
  if (!key) return { ok: true, memo: '' }
  try {
    return { ok: true, memo: localStorage.getItem(key) ?? '' }
  } catch {
    return { ok: false, memo: '' }
  }
}

/**
 * 메모를 담는다. **읽지 못한 회에는 아예 쓰지 않는다**(`read.ok === false`).
 * 쓴 회에만 `true` 를 돌려준다 — 화면이 「담겼다」고 말할 근거로 쓴다.
 */
export function saveStockMemo(code: string, read: StockMemoRead, memo: string): boolean {
  const key = stockMemoKey(code)
  if (!key || !read.ok) return false
  try {
    localStorage.setItem(key, memo)
    return true
  } catch {
    // 읽기는 됐는데 쓰기만 막힌 회(용량 초과가 대표적이다). 이번 회 화면은 계속 쓴다 —
    // 옛 메모는 그대로 남아 있으므로 잃는 것은 **방금 친 글자**뿐이다.
    return false
  }
}

/**
 * 못 읽은 회에 메모 칸 위에 서는 한 줄.
 *
 * ★원인을 고르지 않는다(§178)★ 인터넷·로그인·서버를 한 글자도 탓하지 않는다 —
 * 던진 것은 이 기기의 저장소이고, 우리는 그 이유를 모른다. 잃은 것(이 기기 몫의
 * 메모를 이번 회에 못 읽었다)과 그 결과(지워지지 않게 수정을 막아 두었다)만 말한다.
 */
export const MEMO_READ_FAIL_NOTE =
  '이 기기에 저장된 메모를 읽어 오지 못했습니다 — 적어 두신 메모가 지워지지 않도록 이 종목 메모는 잠시 수정할 수 없습니다.'
