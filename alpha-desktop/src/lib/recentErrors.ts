/**
 * recentErrors — 고객에게 떴다가 사라진 오류를 **다시 볼 수 있게** 담아 두는 자리
 * (2026-09-10, 조각 ⓑ-2)
 *
 * ★지어낸 문제가 아니다★ 앞 회차(`3bb187bb1`)가 붙인 전역 오류 토스트는 몇 초 뒤
 * 사라진다. 그 토스트가 하는 말이 「같은 일이 되풀이되면 **「고객 게시판」에 남겨
 * 주세요**」인데, 정작 게시판(`SupportBoardPanel`, 커밋 `394866d18`)에 가서 글을
 * 쓰려면 방금 본 문장이 이미 없다. 오류 경계 화면에는 [오류 내용 복사]가 있지만
 * (`AppErrorBoundary`) 토스트 쪽에는 **아무 기록도 남지 않았다**(실측: 이 파일이
 * 생기기 전 `recentErrors` grep 0건).
 *
 * ★이 파일이 하는 일★ 담는 규칙과 「무엇을 적을지」만 정한다. 순수하다 — 시계는
 * 밖에서 넣고, 화면은 모른다.
 *
 * ★§178 — 없는 것을 말하지 않는다★
 * · **서버로 보내지 않는다.** 이 앱에는 오류를 보내는 코드가 없다(`/api/track`
 *   호출부 0건, 실측). 그러므로 화면도 「접수됐다」고 말하면 안 된다 — 여기 있는
 *   것은 **이 PC 에서** 뜬 것뿐이다.
 * · [앱 새로고침]·앱 종료로는 이제 **안 사라진다**(조각 ⓑ-2‴, `recentErrorsStore`).
 *   담아 두는 곳은 이 PC 뿐이고 7일이 지나면 버린다 — 그 사실을 화면이 그대로 적는다.
 * · **되풀이를 지어서 세지 않는다.** 토스트가 문지기(`createNoticeGate`)에 막혀
 *   안 떴어도 실제로 일어난 일이므로 횟수는 올린다 — 대신 「몇 번 떴는가」가 아니라
 *   「몇 번 일어났는가」라고 적는다.
 * · 길이 제한에 걸려 뺀 것이 있으면 **뺐다고 적는다**(조용히 자르지 않는다).
 */

import { createLocalRecentErrorStore } from './recentErrorsStore'
import { CRASH_STATUS_ONLY_REASON, CRASH_TITLE } from './appCrashNotice'
import { GLOBAL_ERROR_TITLE } from './globalErrorNotice'
import { SUPPORT_BOARD_NAME } from './supportBoardView'
import { kstStampLabel } from './scheduledFailAt'

/**
 * 담아 둔 줄의 문장을 **지금 버전이 쓰는 글자**로 올린다 (조각 ⓐ-1ᵃ¹′ᵃ²′ᵃ).
 *
 * ★지어낸 문제가 아니다★ 담긴 줄의 문장을 이번 것으로 맞추는 일(`adopt`)은 그 오류가
 * **또 났을 때만** 일어난다. 그래서 앱을 올린 뒤 **다시 안 나는** 오류는 「이 PC 에
 * 담아 둔 오류」에 **옛 글자 그대로** 7일간 남았다. 바로 앞 회차(조각 ⓐ-1ᵃ¹″)가 사유
 * `(500)` 을 `서버에서 오류가 돌아왔습니다 (500)` 으로 고쳤으므로, 그 전에 담긴 줄은
 * 지금도 목록에서 **`(500)` 이라는 숫자 하나**로 읽힌다.
 *
 * ★오로지 우리가 적은 그 한 꼴만 올린다★ 앞이 우리 제목 둘(`CRASH_TITLE`·
 * `GLOBAL_ERROR_TITLE`) 중 하나이고 사유가 **정확히 `(세 자리 숫자)`** 일 때만이다.
 * 서버가 준 사유는 한 글자도 안 건드린다 — 괄호가 들어 있어도(`한도 초과 (일일 100건)`)
 * 전체가 그 꼴이 아니므로 안 걸린다. 열쇠도 안 건드린다(담는 규칙은 그대로다).
 *
 * ★§178 — 없는 것을 지어내지 않는다★ 숫자는 그대로 남긴다. 더하는 것은 그 숫자가
 * 무엇이었는지 한 마디뿐이고, 그것은 지금 버전이 같은 오류에 실제로 적는 글자와 같다.
 */
export function upgradeStoredErrorText(text: string): string {
  if (typeof text !== 'string') return text
  for (const title of [CRASH_TITLE, GLOBAL_ERROR_TITLE]) {
    const head = `${title} — `
    if (!text.startsWith(head)) continue
    const only = /^\((\d{3})\)$/.exec(text.slice(head.length))
    return only ? `${head}${CRASH_STATUS_ONLY_REASON} (${only[1]})` : text
  }
  return text
}

/** 한 사유당 한 줄. 같은 사유가 다시 나면 줄을 늘리지 않고 횟수·마지막 시각만 올린다. */
export type RecentError = {
  /**
   * 이 줄을 처음 담을 때 쓴 열쇠(`globalErrorNotice` 의 key).
   * ★같은 줄인지는 이제 열쇠가 아니라 `text` 로 가른다★ 열쇠는 갈리는데 고객이
   * 읽는 문장은 같은 일이 있어서다(조각 ⓐ-1ᵃ¹′ᵃ) — 이미 담긴 줄의 열쇠는 바꾸지
   * 않으므로 저장소에 있던 7일치가 딴 줄이 되지 않는다.
   */
  key: string
  /** 고객이 읽는 문장. 토스트에 떴던 것과 같은 글자다. */
  text: string
  /** 처음 일어난 때(ms). */
  firstAtMs: number
  /** 마지막으로 일어난 때(ms). */
  lastAtMs: number
  /** 실제로 일어난 횟수(토스트가 안 뜬 것도 센다). */
  count: number
}

/**
 * 하루 종일 켜 두는 앱이라 한정한다. 넘치면 **오래된 것부터** 버린다.
 * ★세는 단위는 「고객이 읽는 문장」이다★ 스무 칸은 **서로 다른 오류 스무 가지**다.
 */
export const RECENT_ERRORS_LIMIT = 20

export type RecentErrorLog = {
  /** 오류 하나를 담는다. 열쇠가 같거나 **문장이 같으면** 횟수를 올린다. */
  record: (key: string, text: string, nowMs: number) => void
  /** **최근 것이 먼저**. 길이에 걸려 잘릴 때 최근 것을 지키려고 이 순서다. */
  list: () => RecentError[]
  clear: () => void
}

/**
 * 담아 둘 곳. 안 주면 **이 실행에서만** 산다(예전 그대로).
 *
 * ★한 번만 불러온다★ 저장소를 읽는 것은 첫 `record`/`list` 때 한 번뿐이다. 그 뒤로는
 * 메모리가 진실이고 저장소는 따라 적기만 한다 — 매번 읽으면 다른 창이 적은 것과
 * 섞여 화면이 스스로 바뀐다.
 */
export type RecentErrorLogOptions = {
  /** `recentErrorsStore` 가 만드는 것. 오래된 것부터 주고, 오래된 것부터 받는다. */
  store?: { load: (nowMs: number) => RecentError[]; save: (items: RecentError[]) => void }
  /** 불러올 때 쓸 시계. 기본은 `Date.now`. */
  now?: () => number
}

export function createRecentErrorLog(
  limit = RECENT_ERRORS_LIMIT,
  opts: RecentErrorLogOptions = {},
): RecentErrorLog {
  const byKey = new Map<string, RecentError>()
  /**
   * 고객이 읽는 문장 → 그 문장을 담고 있는 줄의 열쇠 (조각 ⓐ-1ᵃ¹′ᵃ).
   *
   * ★왜 있는가★ 열쇠는 갈리는데 문장은 같은 일이 실제로 일어난다(멈춘 화면의
   * `crash:<이름>: <메시지>` 는 다듬기 전 원문이고 `apiErrorText` 는 다듬으며
   * 정보를 버린다). 이 표가 없으면 **같은 문장이 한도 20칸 중 두 칸 이상을 먹어**
   * 고객이 어제 겪은 **다른** 오류가 먼저 밀려났다.
   */
  const byText = new Map<string, string>()
  const store = opts.store
  const now = opts.now ?? (() => Date.now())
  let hydrated = !store

  /** 새 줄을 놓는다. 문장 표도 함께 맞춘다(가리키던 열쇠가 없어졌으면 덮는다). */
  const place = (it: RecentError) => {
    byKey.set(it.key, it)
    byText.set(it.text, it.key)
  }

  /** 열쇠가 다르더라도 **고객이 읽는 문장이 같으면 같은 줄**이다. */
  const found = (key: string, text: string): RecentError | undefined => {
    const byOwnKey = byKey.get(key)
    if (byOwnKey) return byOwnKey
    const alias = byText.get(text)
    return alias === undefined ? undefined : byKey.get(alias)
  }

  /**
   * 담긴 줄의 문장을 **고객이 방금 화면에서 읽은 글자**로 바꾼다 (조각 ⓐ-1ᵃ¹′ᵃ²′).
   *
   * ★왜 바꾸나★ 담을 때 줄을 묶는 열쇠는 멈춘 화면 쪽이 `crash:<이름>: <메시지>` 로
   * **다듬기 전 원문**이라 앱을 올려도 그대로인데, `text` 는 다듬은 문장이라 **다듬는
   * 규칙이 바뀌면 갈린다.** 종전에는 횟수·마지막 시각만 올리고 문장은 안 건드려서,
   * 같은 오류가 또 나도 목록에는 **옛 버전의 문장**이 7일간 남았다 — 고객이 방금
   * 배너에서 읽은 글자와 「이 PC 에 담아 둔 오류」의 글자가 서로 달랐고, 그대로
   * 게시판에 붙으면 운영자도 지금 버전에 없는 문구를 받았다.
   *
   * ★그 문장을 이미 다른 줄이 갖고 있으면 거둬들인다★ 문장 표는 문장 하나에 줄
   * 하나만 가리키므로, 덮기만 하면 나머지 한 줄이 어느 표에도 안 걸린 채 한도 20칸
   * 중 한 칸만 먹는다(폰 `merge()` 가 같은 자리에서 같은 일을 한다 — 조각 ⓐ-1ᵃ¹′ᵃ²).
   * 살아남는 열쇠는 **이번 실행이 실제로 담는 열쇠**다.
   *
   * ★§178 — 지어내지 않는다★ 더하는 것은 거둬들인 줄에 실제로 적혀 있던 횟수뿐이고,
   * 처음은 가장 오래된 값·마지막은 가장 나중 값이다. **거둬들일 줄이 없으면 종전과
   * 한 글자도 다르지 않다.**
   */
  const adopt = (prev: RecentError, text: string) => {
    if (prev.text === text) return
    const takenKey = byText.get(text)
    const taken =
      takenKey === undefined || takenKey === prev.key ? undefined : byKey.get(takenKey)
    if (byText.get(prev.text) === prev.key) byText.delete(prev.text)
    prev.text = text
    if (taken) {
      prev.count += taken.count
      if (taken.firstAtMs < prev.firstAtMs) prev.firstAtMs = taken.firstAtMs
      if (taken.lastAtMs > prev.lastAtMs) prev.lastAtMs = taken.lastAtMs
      byKey.delete(taken.key)
    }
    byText.set(text, prev.key)
  }

  /**
   * 넘치면 **오래된 것부터** 버린다(Map 은 넣은 순서를 지킨다).
   * ★세는 단위는 「문장」이다★ `byKey` 의 줄은 문장마다 하나이므로 한도 20은
   * 이제 **서로 다른 오류 스무 가지**를 뜻한다.
   */
  const trim = () => {
    while (byKey.size > limit) {
      const oldest = byKey.keys().next()
      if (oldest.done) break
      const gone = byKey.get(oldest.value)
      byKey.delete(oldest.value)
      if (gone && byText.get(gone.text) === gone.key) byText.delete(gone.text)
    }
  }

  /**
   * 이미 세어 둔 줄 하나를 들인다(저장소에서 읽어 온 것). 같은 문장이 이미 있으면
   * **횟수를 더하고** 처음/마지막 시각을 넓힌 뒤 **최근 자리로** 옮긴다.
   *
   * ★§178 — 지어내지 않는다★ 없던 되풀이를 만들지 않는다. 더하는 것은 저장소에
   * 실제로 적혀 있던 횟수뿐이고, 모인 줄의 `firstAtMs` 는 **가장 오래된 값**이다.
   */
  const absorb = (it: RecentError) => {
    const prev = found(it.key, it.text)
    if (!prev) {
      place({ ...it })
      return
    }
    prev.count += it.count
    if (it.firstAtMs < prev.firstAtMs) prev.firstAtMs = it.firstAtMs
    if (it.lastAtMs > prev.lastAtMs) prev.lastAtMs = it.lastAtMs
    byKey.delete(prev.key)
    byKey.set(prev.key, prev)
  }

  /** 첫 쓰임에서 딱 한 번 저장소를 읽는다. 못 읽어도 빈 채로 그냥 산다. */
  const hydrate = () => {
    if (hydrated) return
    hydrated = true
    if (!store) return
    let loaded: RecentError[] = []
    try {
      loaded = store.load(now())
    } catch {
      loaded = []
    }
    // 불러오기는 **담기 전에** 끝나므로(record/list 첫머리) 여기서 덮을 것은 없다.
    // 이미 담겨 있던 7일치에 갈린 줄이 있으면 **여기서 한 줄로 모인다** — 담는 열쇠를
    // 바꾸지 않고도 한도 20칸이 문장 스무 가지를 뜻하게 된다(조각 ⓐ-1ᵃ¹′ᵃ).
    for (const it of loaded) {
      // 담긴 문장이 옛 버전 글자면 **지금 글자로 올려서** 들인다(조각 ⓐ-1ᵃ¹′ᵃ²′ᵃ).
      // 올린 문장이 이미 다른 줄에 있으면 `absorb` 가 한 줄로 모은다.
      const text = upgradeStoredErrorText(it.text)
      absorb(text === it.text ? it : { ...it, text })
    }
    trim()
  }

  const persist = () => {
    if (!store) return
    try {
      store.save([...byKey.values()])
    } catch {
      // 담아 두기는 부수적이다. 실패해도 이번 실행의 기록은 메모리에 그대로 있다.
    }
  }

  return {
    record(key, text, nowMs) {
      hydrate()
      // 열쇠가 갈려도 **문장이 같으면 그 줄**이다 — 담긴 줄의 열쇠는 그대로 둔다
      // (이미 담아 둔 7일치가 딴 줄이 되지 않게).
      const prev = found(key, text)
      if (prev) {
        prev.count += 1
        prev.lastAtMs = nowMs
        // 문장은 **이번에 고객이 본 글자**로 맞춘다 — 열쇠로 찾았을 때만 갈릴 수 있다
        // (문장으로 찾았으면 이미 같은 글자다). 조각 ⓐ-1ᵃ¹′ᵃ²′.
        adopt(prev, text)
        // 최근 것이 앞에 서도록 자리를 다시 잡는다(Map 은 넣은 순서를 지킨다).
        byKey.delete(prev.key)
        byKey.set(prev.key, prev)
        persist()
        return
      }
      place({ key, text, firstAtMs: nowMs, lastAtMs: nowMs, count: 1 })
      trim()
      persist()
    },
    list() {
      hydrate()
      return [...byKey.values()].reverse()
    },
    clear() {
      // 지웠다가 저장소에서 되살아나면 고객은 「안 지워졌다」고 본다.
      hydrated = true
      byKey.clear()
      byText.clear()
      persist()
    },
  }
}

/**
 * 앱 전체가 함께 쓰는 하나. 듣는 자리(`installGlobalErrorNotice`)와 오류 경계
 * (`AppErrorBoundary`)가 채운다. **이 PC 에 담아 둔다** — [앱 새로고침]·앱 종료로
 * 사라지지 않는다(보관 규칙은 `recentErrorsStore` 에 적혀 있다).
 */
export const recentErrors: RecentErrorLog = createRecentErrorLog(RECENT_ERRORS_LIMIT, {
  store: createLocalRecentErrorStore(),
})

/**
 * ★목록이 같은 문장을 여러 줄로 보여 주고 있었다 (조각 ⓐ-1ᵃ¹′)★
 *
 * ★실측 — 추측 0건, 담는 자리의 열쇠 규칙을 셌다★ 담을 때 줄을 묶는 열쇠는 두
 * 갈래에서 온다:
 *  · 배너(`globalErrorNotice:87`) — `key` 가 **다듬은 사유 그대로**다. 문장 하나에
 *    줄 하나라 여기서는 갈리지 않는다.
 *  · 멈춘 화면(`crashLogEntry:204`) — `key` 는 `crash:<이름>: <메시지>` 로 **다듬기
 *    전 원문**인데 `text` 는 다듬은 문장이다. `apiErrorText` 의 갈래 넷 중 셋이
 *    정보를 버리므로(①네트워크 실패 모음 ②경로·상태코드 버림 ③경로 버림 —
 *    `appCrashNotice.ts:212` 에 센 것이 적혀 있다) **서로 다른 열쇠가 같은 문장이
 *    되는 일이 실제로 일어난다.**
 *
 * 그래서 고객이 「고객 게시판」 글쓰기의 [본문에 붙이기] 를 누르거나 설정의
 * 「이 PC 에 담아 둔 오류」를 열면 **똑같은 문장이 두 줄**로 나오고, 되풀이가
 * 아니라 각각 한 번씩인 것처럼 보였다(횟수 1 이면 `line()` 이 아무 말도 안 한다).
 * 멈춘 화면은 이미 문장으로 모아 세므로(`crashRepeatCount`, `23d3fc272`) 거기서
 * 읽은 「2번째」와 목록의 숫자가 **서로 어긋났다.**
 *
 * ★담는 규칙은 0줄 건드린다★ 열쇠를 바꾸면 이 PC 에 이미 담긴 7일치
 * (`recentErrorsStore`)가 통째로 딴 줄이 되고 폰과도 갈린다. 고칠 자리는 **보여
 * 주는 쪽**이다 — 화면이 「이 오류」라고 부르는 것은 고객이 읽는 그 문장이다.
 *
 * ★§178 — 지어내지 않는다★
 * · 주어진 순서를 지킨다. 목록은 **최근 것이 먼저**라, 모인 줄은 그 문장을 가장
 *   최근에 본 자리에 선다.
 * · 횟수가 숫자가 아닌 줄은 **1로 세지 않는다** — 없던 되풀이를 만들지 않는다.
 *   모아도 쓸 수 있는 값이 하나도 없으면 원래 값을 **그대로 둔다**(0 이라고 우기지
 *   않는다).
 * · 시각도 숫자가 아니면 버리지 않고 **읽을 수 있는 쪽을 남긴다**.
 * · 줄이 하나뿐이면 **종전과 같은 값**이다.
 *
 * ★`key` 의 뜻이 달라진다★ 모인 줄의 `key` 는 그 문장을 가장 최근에 담은 줄의
 * 열쇠다 — 담긴 줄 하나를 가리키는 값이 아니므로 이 결과로 저장소를 고치면 안 된다.
 * 보여 주기·세기 전용이다(`clear()` 는 담긴 줄 전부를 지운다 — 그대로다).
 */
export function mergeRecentErrorsByText(
  items: readonly RecentError[] | null | undefined,
): RecentError[] {
  if (!items) return []
  /** 쓸 수 있는 횟수만 센다. 아니면 0 — 모르는 값을 1로 세지 않는다. */
  const times = (n: unknown): number =>
    typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
  const at = new Map<string, RecentError>()
  const out: RecentError[] = []
  for (const it of items) {
    if (!it) continue
    const kept = at.get(it.text)
    if (!kept) {
      const copy = { ...it }
      at.set(it.text, copy)
      out.push(copy)
      continue
    }
    const sum = times(kept.count) + times(it.count)
    // 둘 다 못 읽을 값이면 원래 값을 그대로 둔다(0 이라고 적지 않는다).
    if (sum > 0) kept.count = sum
    if (Number.isFinite(it.firstAtMs)) {
      kept.firstAtMs = Number.isFinite(kept.firstAtMs)
        ? Math.min(kept.firstAtMs, it.firstAtMs)
        : it.firstAtMs
    }
    if (Number.isFinite(it.lastAtMs)) {
      kept.lastAtMs = Number.isFinite(kept.lastAtMs)
        ? Math.max(kept.lastAtMs, it.lastAtMs)
        : it.lastAtMs
    }
  }
  return out
}

/**
 * 「최근 오류 n건」 한 줄. 담긴 것이 없으면 `null` — 화면은 그 줄을 **안 그린다**.
 *
 * ★건수와 횟수를 가른다★ 서로 다른 사유가 몇 가지인지와, 그것이 모두 몇 번
 * 일어났는지는 다른 값이다. 같은 사유가 되풀이됐을 때만 뒤쪽을 덧붙인다.
 */
export function recentErrorSummary(items: RecentError[]): string | null {
  if (items.length === 0) return null
  const times = items.reduce((sum, it) => sum + it.count, 0)
  if (times > items.length) return `최근 오류 ${items.length}건 · 모두 ${times}번 일어났습니다`
  return `최근 오류 ${items.length}건`
}

export type RecentErrorBlock = {
  /** 본문에 붙일 원문. 담을 게 없으면 빈 문자열. */
  text: string
  /** 길이 제한 때문에 뺀 건수. */
  omitted: number
}

/**
 * 한 줄 앞에 붙는 시각. **KST 로 못 박고, KST 라고 적는다**(조각 `ᵈʳᵛ-h⁴ᵐ⁶²¹ᵃ¹¹ᴾ²`).
 *
 * ★왜 기기 시각이 아닌가★ 이 글자는 두 곳에 머문다 — 설정 화면의 「최근에 뜬 오류」
 * 목록과, `recentErrorBlock` 이 만들어 **고객센터 오류신고 글 본문에 실어 보내는**
 * 덩어리다. 뒤쪽은 **운영자가 KST 로 읽는다.** 종전에는 `toLocaleString('ko-KR', …)`
 * 이라 고객 PC 의 시간대로 찍혔고 **어느 시간대인지 한 글자도 없었다** — 고객 PC 가
 * KST 가 아니면 둘이 같은 오류를 서로 다른 시각으로 놓고 이야기하면서, 어긋난 줄도
 * 모른다. 오류가 난 때는 우리 서버·거래소 쪽의 사실이라 KST 가 맞다.
 *
 * ★규칙을 여기서 새로 짓지 않는다★ 글자 꼴은 `lib/scheduledFailAt.ts` 한 벌을 그대로
 * 부른다(`kstStampLabel`). 사본을 만들면 한쪽이 낡는다.
 */
function stamp(ms: number): string {
  return kstStampLabel(ms)
}

/** 「몇 번 일어났는가」는 실제로 되풀이됐을 때만 적는다(1번이면 아무 말 안 한다). */
function line(it: RecentError, fmt: (ms: number) => string): string {
  const at = fmt(it.lastAtMs)
  const head = at ? `- [${at}] ` : '- '
  if (it.count <= 1) return `${head}${it.text}`
  const first = fmt(it.firstAtMs)
  const span = first && first !== at ? `, 처음 ${first}` : ''
  return `${head}${it.text} (${it.count}번 일어남${span})`
}

/** 줄바꿈 하나. 파일에 직접 적으면 편집 도중 깨지기 쉬워 상수로 둔다. */
const NL = '\n'

export const RECENT_ERRORS_HEADING = '--- 이 PC 에서 최근에 뜬 오류 ---'

/**
 * 본문에 붙일 덩어리를 만든다. `maxChars` 안에 **온전한 줄만** 담고, 못 담은 건수는
 * 마지막에 사실대로 적는다(중간에서 잘라 놓고 아무 말 안 하지 않는다).
 */
export function recentErrorBlock(
  items: RecentError[],
  maxChars = 2_000,
  fmt: (ms: number) => string = stamp,
): RecentErrorBlock {
  if (items.length === 0) return { text: '', omitted: 0 }

  const lines = items.map((it) => line(it, fmt))

  // 1차 — 「뺐다」는 줄 없이 담아 본다. 다 담기면 그 줄은 애초에 필요 없다.
  const first = fit(lines, maxChars, 0)
  if (first.omitted === 0) {
    return { text: [RECENT_ERRORS_HEADING, ...first.kept].join(NL), omitted: 0 }
  }

  // 2차 — 뺀 것이 생겼으니 그 사실을 적을 자리를 **먼저 떼어 두고** 다시 담는다.
  //       (자리를 안 떼면 그 한 줄 때문에 `maxChars` 를 넘긴다.)
  const noteRoom = omittedNote(items.length).length + 1
  const second = fit(lines, maxChars, noteRoom)
  if (second.kept.length === 0) return { text: '', omitted: items.length }
  return {
    text: [RECENT_ERRORS_HEADING, ...second.kept, omittedNote(second.omitted)].join(NL),
    omitted: second.omitted,
  }
}

/** 앞(=최근)에서부터 온전한 줄만 담는다. 한 줄이 안 들어가도 뒤의 짧은 줄은 담는다. */
function fit(lines: string[], maxChars: number, reserved: number): { kept: string[]; omitted: number } {
  const kept: string[] = []
  let used = RECENT_ERRORS_HEADING.length + reserved
  let omitted = 0
  for (const l of lines) {
    if (used + l.length + 1 > maxChars) { omitted += 1; continue }
    kept.push(l)
    used += l.length + 1
  }
  return { kept, omitted }
}

function omittedNote(n: number): string {
  return `(길이 제한으로 오래된 ${n}건은 빠졌습니다)`
}

/**
 * 이미 쓰던 글 뒤에 덩어리를 잇는다. 고객이 적어 둔 글은 **한 글자도 안 지운다**.
 * 붙일 것이 없으면 원문 그대로 돌려준다.
 */
export function appendRecentErrorBlock(content: string, block: string): string {
  if (!block) return content
  const base = content.replace(/\s+$/, '')
  return base ? `${base}\n\n${block}\n` : `${block}\n`
}

/**
 * 「지우기」를 누르면 되묻는 한 줄. 담긴 것이 없으면 `null` — 지울 것이 없으면
 * 손잡이 자체를 안 그린다.
 *
 * ★되돌릴 수 없다는 것을 숨기지 않는다(§178)★ 이 기록은 **서버에 없다**(보내는
 * 코드가 이 앱에 0건). 그러므로 여기서 지우면 운영자도 고객도 다시 볼 길이 없다.
 * 「휴지통으로 갑니다」 같은 말을 지어내지 않는다.
 */
export function recentErrorClearConfirm(items: RecentError[]): string | null {
  if (items.length === 0) return null
  return `오류 ${items.length}건을 이 PC 에서 지웁니다. 서버에 없는 기록이라 지우면 다시 볼 수 없습니다.`
}

/**
 * 지운 뒤에 남길 한 줄. 지운 것이 없으면 `null`.
 *
 * ★이미 본문에 붙인 것까지 지웠다고 하지 않는다★ `clear()` 가 비우는 것은 담아 둔
 * 곳뿐이고, 고객이 본문에 붙여 둔 글자는 그대로 있다. 그대로 접수하면 운영자에게
 * 간다 — 그 사실을 적어 두지 않으면 「지웠으니 안 갈 것」이라 읽는다.
 */
export function recentErrorClearedNote(cleared: number, attached: boolean): string | null {
  if (cleared <= 0) return null
  const head = `이 PC 에 담아 둔 오류 ${cleared}건을 지웠습니다.`
  if (!attached) return head
  return `${head} 본문에 이미 붙인 내용은 그대로 있습니다 — 함께 접수하지 않으려면 본문에서 지워 주세요.`
}

/**
 * 어디에 있는 기록인지 그대로 적는다 — 서버에 있는 것이 아니다.
 *
 * ★같은 글자를 게시판 글쓰기 칸도 말한다★ `SupportBoardPanel` 이 본문 옆에 적는
 * 문장과 한 벌이다(거기는 JSX 안에 그대로 박혀 있다). 설정에서 여는 자리에도 같은
 * 사실을 적어야 해서 상수로 뽑았다 — 기기마다·화면마다 다르게 설명하지 않는다.
 * 폰(`alpha-mobile/src/lib/recentErrors.ts`)의 같은 이름 상수와 갈리는 것은
 * 기기를 가리키는 말(이 PC / 이 폰) 하나뿐이다.
 */
export const RECENT_ERRORS_WHERE =
  '이 PC 에서 알림으로 떴던 오류입니다. 서버로 보내진 적이 없어 붙이지 않으면 운영자는 볼 수 없습니다. 이 PC 에만 7일간 남습니다.'

/**
 * 설정 모달 줄의 오른쪽에 적을 값 (조각 ⓑ-3ᵖᶜ).
 *
 * ★여기서는 담긴 것이 없어도 적는다★ 게시판 글쓰기 칸의 「최근 오류」는 **붙일 것이
 * 있을 때만** 그리는 자리라 없으면 안 그리는 것이 맞다. 그런데 설정은 「내 PC 에
 * 무엇이 담겨 있나」를 **보러 오는** 자리다 — 여기서 줄을 안 그리면 고객은 「없다」와
 * 「이 앱은 그런 것을 안 보여 준다」를 구별할 수 없다. 「없음」도 답이다.
 *
 * ★폰과 한 벌★ `alpha-mobile/src/lib/recentErrors.ts` 의 같은 이름 함수와 같은
 * 값을 돌려준다.
 */
export function recentErrorStoredValue(items: RecentError[]): string {
  if (items.length === 0) return '없음'
  return `${items.length}건`
}

/**
 * 담긴 것이 없을 때 하는 말. 「없다」로 끝내지 않고 **무엇이 담기게 되는지**까지
 * 적는다 — 설정에 이 줄이 왜 있는지 알 수 없으면 없는 것과 같다.
 * ★§178★ 서버로 보내지 않는다는 사실을 여기서도 그대로 적는다.
 */
export const RECENT_ERRORS_NONE =
  '이 PC 에 담아 둔 오류 기록이 없습니다. 오류 알림이 뜨면 이 PC 에만 7일간 담아 둡니다 — 서버로 보내지 않습니다.'

/**
 * 설정에서 열어 볼 본문. **몇 건인지가 아니라 무엇이 담겨 있는지**를 보여 준다.
 *
 * ★왜 건수만으로는 모자란가★ 이 조각이 고치는 것은 「글을 쓸 생각이 없는 고객이
 * 제 PC 에 무엇이 담겨 있는지 볼 길이 없다」는 것이다. 「3건」만 적으면 그 셋이
 * 무엇인지는 여전히 게시판 글쓰기로 들어가야만 볼 수 있다.
 *
 * ★잘랐으면 잘랐다고 적는다★ 줄을 고르는 일은 `recentErrorBlock` 이 이미 그렇게
 * 한다 — 그대로 쓴다(같은 규칙을 두 번 적지 않는다).
 */
export function recentErrorSettingsBody(
  items: RecentError[],
  maxChars = 1_200,
  fmt?: (ms: number) => string,
): string {
  if (items.length === 0) return RECENT_ERRORS_NONE
  const block = fmt ? recentErrorBlock(items, maxChars, fmt) : recentErrorBlock(items, maxChars)
  // 한 줄도 못 담을 만큼 길면 **담긴 것이 없다고 하지 않는다** — 있는데 여기 못 적는
  // 것뿐이므로 그대로 적고, 온전히 볼 수 있는 자리를 가리킨다.
  if (!block.text) {
    return `오류 ${items.length}건이 담겨 있습니다. 한 건도 여기에 다 적을 수 없을 만큼 길어, 「${SUPPORT_BOARD_NAME}」 글쓰기에서 [본문에 붙이기] 로 확인해 주세요.\n\n${RECENT_ERRORS_WHERE}`
  }
  return `${block.text}\n\n${RECENT_ERRORS_WHERE}`
}
