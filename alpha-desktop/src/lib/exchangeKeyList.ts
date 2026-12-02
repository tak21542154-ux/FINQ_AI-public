// 코인 거래소 API 키 목록 — 서버 응답 해석과 빈 상태 판정을 화면에서 뗀 순수 모듈.
//
// ★왜 있나(실측)★ `GET /api/crypto/exchange-key`(`alpha-backend/app/api/routes/crypto.py:242`)는
// **배열이 아니라** `{"ok":true,"keys":[…]}` 를 준다. 그런데 PC 어댑터는
// `apiFetch<ExchangeKeyEntry[]>` 로 받아 그대로 `useState` 에 넣고 `registered.length > 0` 로
// 그릴지를 정했다 — 객체에는 `length` 가 없어 **언제나 false** 였다. 터지지 않아 조용했고,
// 그래서 「등록된 거래소」 블록과 그 안의 [삭제] 는 한 번도 뜨지 않는다.
// 필드도 어긋나 있었다: 화면은 `has_key`·`updated_at` 을 읽는데 서버는
// `access_key_hint`·`created_at` 을 준다.
//
// ★§178★ '못 읽었다' 와 '읽었고 없다' 를 같은 화면으로 내지 않는다. 모달의 `refresh()` 는
// `catch {}` 로 실패를 삼켜서, 조회가 거절당한 고객에게도 등록 목록이 통째로 사라진
// 화면(=등록된 것이 없다)이 보였다. 키를 이미 걸어 둔 고객이 그걸 '지워졌다' 로 읽고
// 같은 키를 다시 등록한다.

export interface ExchangeKeyEntry {
  /** 거래소 id — 서버가 저장한 값 그대로(upbit·bithumb·coinone). */
  exchange: string
  /** 앞 6자 + `***`. 서버는 평문을 절대 돌려주지 않는다. */
  access_key_hint?: string | null
  /** 등록 시각(ISO). 서버가 `created_at` 을 못 채우면 null 이다. */
  created_at?: string | null
  /**
   * ★서버가 이 행의 키를 **풀지 못했다**★ (`api/routes/crypto.py:443`)
   * 키는 DB 에 있지만 서버가 읽을 수 없어, 이 거래소의 잔고·보유·주문이 전부 409 로 막힌다
   * (`app/services/credential_error_text.py` · `CREDENTIAL_UNREADABLE_STATUS`).
   * 칸이 없는 **옛 서버**는 `undefined` → 모르는 것을 «못 읽는다» 로 세지 않는다(§178).
   */
  unreadable?: boolean
  /** 그 행에 적을 고객용 사유 한 문장(서버가 지은 것). 없으면 null. */
  reason?: string | null
}

/**
 * 서버 응답을 목록으로 푼다.
 * · `{ ok, keys: [...] }` — 현재 서버(`crypto.py:252`).
 * · 배열 그대로 — 옛 응답을 쓰는 서버가 남아 있어도 화면이 죽지 않게 받아 준다.
 * · 그 밖의 모양 — **빈 목록**. 모르는 모양을 항목으로 지어내지 않는다(§178).
 */
export function parseExchangeKeyList(raw: unknown): ExchangeKeyEntry[] {
  const arr = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { keys?: unknown }).keys)
      ? ((raw as { keys: unknown[] }).keys)
      : null
  if (!arr) return []

  const out: ExchangeKeyEntry[] = []
  for (const it of arr) {
    if (!it || typeof it !== 'object') continue
    const ex = (it as { exchange?: unknown }).exchange
    // 거래소를 모르면 [삭제] 가 어디로 갈지도 모른다 — 그리지 않는다.
    if (typeof ex !== 'string' || !ex.trim()) continue
    const hint = (it as { access_key_hint?: unknown }).access_key_hint
    const created = (it as { created_at?: unknown }).created_at
    const unread = (it as { unreadable?: unknown }).unreadable
    const why = (it as { reason?: unknown }).reason
    out.push({
      exchange: ex.trim(),
      access_key_hint: typeof hint === 'string' && hint ? hint : null,
      created_at: typeof created === 'string' && created ? created : null,
      // ★`=== true` 로만 센다★ 이 칸은 「이 거래소는 지금 아무 것도 못 한다」를
      //   뜻한다. `'false'`·`1`·`{}` 같은 참값을 켜진 것으로 세면 **멀쩡한 키에
      //   ⚠ 를 세워** 고객이 쓸 수 있는 키를 지우게 만든다 — 틀리는 방향을 고른다.
      unreadable: unread === true,
      reason: typeof why === 'string' && why.trim() ? why.trim() : null,
    })
  }
  return out
}

export type ExchangeKeyListView =
  /** 목록을 못 읽었다 — 사유를 말하고 '없다' 고 말하지 않는다. */
  | { kind: 'unread'; message: string }
  /** 읽었고 등록된 것이 없다. */
  | { kind: 'empty'; message: string }
  | { kind: 'ready'; entries: ExchangeKeyEntry[] }

/**
 * 목록 블록의 상태를 정한다.
 *
 * ★플래그보다 데이터가 우선★ 항목이 하나라도 있으면 `loaded` 가 false 여도 `ready` 다 —
 * 실제로 걸려 있는 키를 숨겨 [삭제] 를 못 누르게 만드는 쪽으로 틀리지 않는다.
 * (`balanceSummaryState.ts` 가 잔고에 쓰는 것과 같은 규칙이다.)
 */
export function exchangeKeyListView(input: {
  loaded: boolean
  entries: ExchangeKeyEntry[]
  authed: boolean
  /**
   * 조회가 **실패한 회**에 화면이 뽑아 둔 고객용 사유(`apiErrorText` 가 지은 한 문장).
   * 아직 실패하지 않았으면 null — 그 회는 «조회 중» 이지 «못 읽었다» 가 아니다.
   * ★여기서 문장을 짓지 않는다★ 사유의 어휘는 `lib/apiErrorText.ts` 한 벌이다.
   */
  reason?: string | null
}): ExchangeKeyListView {
  if (input.entries.length > 0) return { kind: 'ready', entries: input.entries }
  if (!input.authed) {
    return { kind: 'unread', message: '로그인한 뒤에 등록된 거래소를 확인할 수 있습니다.' }
  }
  if (!input.loaded) {
    const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
    // ★사유를 알면 그것을 말한다★ 종전에는 갈래와 무관하게 「네트워크 상태를
    //   확인해주세요」 한 마디였다. 이 라우트는 로그인이 필요해서
    //   (`app/api/routes/crypto.py:370` 의 `Depends(get_current_user)`) 세션이 끝난
    //   회·서버가 500 을 낸 회가 **전부** 그 말로 합류했고, 그때 고객은 서버가
    //   답을 했는데도 제 공유기를 붙잡는다(§178 — 모르는 원인을 단정하지 않는다).
    if (reason) {
      return { kind: 'unread', message: `등록된 거래소를 아직 불러오지 못했습니다 — ${reason}` }
    }
    // 사유가 아직 없는 회는 **실패한 적이 없는 회**다 — 첫 조회가 도는 중이다.
    // 그것을 「불러오지 못했습니다」라고 적으면 모달을 연 순간 늘 실패로 읽힌다.
    return { kind: 'unread', message: '등록된 거래소를 불러오는 중입니다…' }
  }
  return { kind: 'empty', message: '아직 등록한 거래소가 없습니다.' }
}

/** `dR8kQ1***` 같은 앞자리 힌트. 없으면 null — `***` 만 찍어 있는 척하지 않는다. */
export function exchangeKeyHintText(entry: ExchangeKeyEntry): string | null {
  const h = entry.access_key_hint
  return typeof h === 'string' && h.trim() ? h.trim() : null
}

/** 등록일 — `2026-09-02` 까지만. 파싱 못 하면 null(서버 문자열을 그대로 뱉지 않는다). */
export function exchangeKeyDateText(entry: ExchangeKeyEntry): string | null {
  const c = entry.created_at
  if (typeof c !== 'string' || !c.trim()) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(c.trim())
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null
}

/**
 * 안 풀린 행에 적을 ⚠ 한 줄 — 멀쩡한 행에는 **null**(0픽셀).
 *
 * ★사유를 화면에서 짓지 않는다★ 문장은 서버 한 벌
 * (`app/services/credential_error_text.py::credential_unreadable_message`)이고, 거기에
 * 거래소 이름과 «삭제하고 다시 등록» 이 이미 들어 있다. 다만 옛 서버가 `unreadable`
 * 만 주고 `reason` 을 비워 보낼 수 있어, 그때는 **까닭을 단정하지 않는** 최소 한 줄만
 * 적는다(§178 — 「키가 바뀌었습니다」 같은 추측은 한 글자도 쓰지 않는다).
 */
export function exchangeKeyUnreadableText(entry: ExchangeKeyEntry): string | null {
  if (entry.unreadable !== true) return null
  const r = entry.reason
  if (typeof r === 'string' && r.trim()) return r.trim()
  return '서버가 이 키를 읽지 못했습니다. 삭제하고 다시 등록해 주세요.'
}
