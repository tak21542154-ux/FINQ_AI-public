import { describe, it, expect } from 'vitest'
import {
  createRecentErrorLog,
  mergeRecentErrorsByText,
  recentErrorSummary,
  recentErrorBlock,
  appendRecentErrorBlock,
  recentErrorClearConfirm,
  recentErrorClearedNote,
  RECENT_ERRORS_HEADING,
  recentErrorStoredValue,
  recentErrorSettingsBody,
  RECENT_ERRORS_NONE,
  RECENT_ERRORS_WHERE,
  upgradeStoredErrorText,
} from './recentErrors'

/** 시각 표기는 로케일에 흔들리므로 테스트에서는 넣어 준다(규칙만 못박는다). */
const fmt = (ms: number) => `T${ms}`

describe('createRecentErrorLog — 담는 규칙', () => {
  it('같은 사유는 줄을 늘리지 않고 횟수와 마지막 시각만 올린다', () => {
    const log = createRecentErrorLog()
    log.record('k1', '서버에 연결하지 못했습니다', 1_000)
    log.record('k1', '서버에 연결하지 못했습니다', 5_000)
    const [it0] = log.list()
    expect(log.list()).toHaveLength(1)
    expect(it0.count).toBe(2)
    expect(it0.firstAtMs).toBe(1_000)
    expect(it0.lastAtMs).toBe(5_000)
  })

  it('최근 것이 앞에 선다 — 다시 난 오류도 앞으로 온다', () => {
    const log = createRecentErrorLog()
    log.record('a', 'A', 1)
    log.record('b', 'B', 2)
    log.record('a', 'A', 3)
    expect(log.list().map((e) => e.key)).toEqual(['a', 'b'])
  })

  it('한도를 넘으면 오래된 것부터 버린다', () => {
    const log = createRecentErrorLog(2)
    log.record('a', 'A', 1)
    log.record('b', 'B', 2)
    log.record('c', 'C', 3)
    expect(log.list().map((e) => e.key)).toEqual(['c', 'b'])
  })

  // ── 조각 ⓐ-1ᵃ¹′ᵃ — 한도 20칸의 세는 단위가 「열쇠」가 아니라 「고객이 읽는 문장」이다
  it('열쇠가 갈려도 고객이 읽는 문장이 같으면 한 줄이고 횟수가 는다', () => {
    const log = createRecentErrorLog()
    // 멈춘 화면의 열쇠는 다듬기 전 원문이라 같은 문장이 두 갈래로 온다.
    log.record('crash:TypeError: Failed to fetch', '서버에 연결하지 못했습니다', 1_000)
    log.record('crash:Error: Network request failed', '서버에 연결하지 못했습니다', 5_000)
    const list = log.list()
    expect(list).toHaveLength(1)
    expect(list[0].count).toBe(2)
    expect(list[0].firstAtMs).toBe(1_000)
    expect(list[0].lastAtMs).toBe(5_000)
    // 담긴 줄의 열쇠는 **처음 담을 때 것 그대로** — 이미 담아 둔 7일치가 딴 줄이 되지 않는다.
    expect(list[0].key).toBe('crash:TypeError: Failed to fetch')
  })

  it('갈린 줄이 한도를 두 칸 먹지 않는다 — 다른 오류가 먼저 밀려나지 않는다', () => {
    const log = createRecentErrorLog(2)
    log.record('k1', '서버에 연결하지 못했습니다', 1)
    log.record('k2', '서버에 연결하지 못했습니다', 2)
    log.record('b', '어제 겪은 다른 오류', 3)
    expect(log.list().map((e) => e.text)).toEqual(['어제 겪은 다른 오류', '서버에 연결하지 못했습니다'])
  })

  it('문장이 다르면 모으지 않는다', () => {
    const log = createRecentErrorLog()
    log.record('k1', 'A', 1)
    log.record('k2', 'B', 2)
    expect(log.list()).toHaveLength(2)
  })

  it('모인 줄도 최근 자리로 온다', () => {
    const log = createRecentErrorLog()
    log.record('k1', 'A', 1)
    log.record('b', 'B', 2)
    log.record('k2', 'A', 3)
    expect(log.list().map((e) => e.text)).toEqual(['A', 'B'])
  })

  // ── 조각 ⓐ-1ᵃ¹′ᵃ²′ — 앱을 올려 다듬는 규칙이 바뀌면 담긴 줄이 옛 글자로 남았다
  it('★앱을 올려 문장이 바뀌면 목록도 고객이 방금 본 글자를 보여 준다★', () => {
    const log = createRecentErrorLog()
    // 멈춘 화면의 열쇠는 다듬기 전 원문이라 앱을 올려도 그대로인데, `text` 는 새 규칙으로 바뀐다.
    log.record('crash:TypeError: Failed to fetch', '서버에 연결하지 못했습니다', 1_000)
    log.record(
      'crash:TypeError: Failed to fetch',
      '서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요',
      5_000,
    )
    const list = log.list()
    expect(list).toHaveLength(1)
    expect(list[0].text).toBe('서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요')
    // ★§178★ 없던 되풀이를 만들지 않는다 — 거둘 줄이 없으면 종전과 한 글자도 다르지 않다.
    expect(list[0].count).toBe(2)
    expect(list[0].firstAtMs).toBe(1_000)
    expect(list[0].lastAtMs).toBe(5_000)
    expect(list[0].key).toBe('crash:TypeError: Failed to fetch')
  })

  it('★바뀐 문장을 이미 다른 줄이 갖고 있으면 거둬들여 한 줄로 만든다★', () => {
    const log = createRecentErrorLog()
    // 배너는 새 규칙 문장으로 이미 한 줄을 갖고 있고, 멈춘 화면은 옛 규칙 문장으로 담겨 있다.
    log.record('k-new', '서버에 연결하지 못했습니다', 1_000)
    log.record('crash:X', '서버에 연결할 수 없습니다', 2_000)
    // 앱을 올린 뒤 같은 오류가 또 났다 — 열쇠는 그대로인데 문장이 배너 쪽과 같아진다.
    log.record('crash:X', '서버에 연결하지 못했습니다', 3_000)
    const list = log.list()
    expect(list).toHaveLength(1)
    expect(list[0].text).toBe('서버에 연결하지 못했습니다')
    // 더하는 것은 두 줄에 실제로 적혀 있던 횟수와 이번 한 번뿐이다.
    expect(list[0].count).toBe(3)
    expect(list[0].firstAtMs).toBe(1_000)
    expect(list[0].lastAtMs).toBe(3_000)
    // 살아남는 열쇠는 **이번 실행이 실제로 담는 열쇠**다.
    expect(list[0].key).toBe('crash:X')
  })

  it('clear 뒤에 같은 문장을 다시 담으면 지운 횟수가 되살아나지 않는다', () => {
    const log = createRecentErrorLog()
    log.record('k1', 'A', 1)
    log.record('k2', 'A', 2)
    log.clear()
    log.record('k3', 'A', 3)
    const list = log.list()
    expect(list).toHaveLength(1)
    expect(list[0].count).toBe(1)
    expect(list[0].key).toBe('k3')
  })

  it('clear 하면 비고, 빈 목록은 아무 말도 하지 않는다', () => {
    const log = createRecentErrorLog()
    log.record('a', 'A', 1)
    log.clear()
    expect(log.list()).toEqual([])
    expect(recentErrorSummary(log.list())).toBeNull()
  })
})

describe('recentErrorSummary — 건수와 횟수를 가른다', () => {
  it('되풀이가 없으면 건수만 적는다', () => {
    const log = createRecentErrorLog()
    log.record('a', 'A', 1)
    log.record('b', 'B', 2)
    expect(recentErrorSummary(log.list())).toBe('최근 오류 2건')
  })

  it('되풀이가 있으면 몇 번 일어났는지도 적는다', () => {
    const log = createRecentErrorLog()
    log.record('a', 'A', 1)
    log.record('a', 'A', 2)
    log.record('b', 'B', 3)
    expect(recentErrorSummary(log.list())).toBe('최근 오류 2건 · 모두 3번 일어났습니다')
  })
})

describe('recentErrorBlock — 본문에 붙일 원문', () => {
  it('담긴 것이 없으면 빈 문자열이다(빈 머리글을 만들지 않는다)', () => {
    expect(recentErrorBlock([], 2_000, fmt)).toEqual({ text: '', omitted: 0 })
  })

  it('한 번만 난 오류에는 횟수를 적지 않는다', () => {
    const log = createRecentErrorLog()
    log.record('a', '주문을 보내지 못했습니다', 7)
    const { text, omitted } = recentErrorBlock(log.list(), 2_000, fmt)
    expect(omitted).toBe(0)
    expect(text).toBe(`${RECENT_ERRORS_HEADING}\n- [T7] 주문을 보내지 못했습니다`)
  })

  it('되풀이된 오류는 횟수와 처음 시각을 적는다', () => {
    const log = createRecentErrorLog()
    log.record('a', '실패', 1)
    log.record('a', '실패', 9)
    const { text } = recentErrorBlock(log.list(), 2_000, fmt)
    expect(text).toContain('- [T9] 실패 (2번 일어남, 처음 T1)')
  })

  it('길이에 걸려 뺀 것이 있으면 뺐다고 적고, 그래도 한도를 넘지 않는다', () => {
    const log = createRecentErrorLog()
    for (let i = 0; i < 6; i += 1) log.record(`k${i}`, `오류${i}`.padEnd(40, '.'), i)
    const max = 140
    const { text, omitted } = recentErrorBlock(log.list(), max, fmt)
    expect(omitted).toBeGreaterThan(0)
    expect(text).toContain(`(길이 제한으로 오래된 ${omitted}건은 빠졌습니다)`)
    expect(text.length).toBeLessThanOrEqual(max)
  })

  it('잘릴 때 지키는 것은 최근 것이다', () => {
    const log = createRecentErrorLog()
    log.record('old', '옛것'.padEnd(60, '.'), 1)
    log.record('new', '새것'.padEnd(60, '.'), 2)
    const { text } = recentErrorBlock(log.list(), 120, fmt)
    expect(text).toContain('새것')
    expect(text).not.toContain('옛것')
  })

  it('자리가 아예 없으면 아무것도 만들지 않는다(반쯤 잘린 줄을 내놓지 않는다)', () => {
    const log = createRecentErrorLog()
    log.record('a', '아주 긴 오류 문장'.padEnd(200, '.'), 1)
    expect(recentErrorBlock(log.list(), 50, fmt)).toEqual({ text: '', omitted: 1 })
  })
})

describe('appendRecentErrorBlock — 고객이 쓴 글을 지우지 않는다', () => {
  it('쓰던 글 뒤에 잇는다', () => {
    expect(appendRecentErrorBlock('버튼을 눌렀는데 아무 일도 없었습니다', 'BLOCK'))
      .toBe('버튼을 눌렀는데 아무 일도 없었습니다\n\nBLOCK\n')
  })

  it('본문이 비었으면 덩어리만 남는다', () => {
    expect(appendRecentErrorBlock('   \n', 'BLOCK')).toBe('BLOCK\n')
  })

  it('붙일 것이 없으면 본문을 그대로 돌려준다', () => {
    expect(appendRecentErrorBlock('그대로', '')).toBe('그대로')
  })
})

describe('recentErrorClearConfirm — 지우기는 되묻는다', () => {
  const item = (key: string) => ({ key, text: key, firstAtMs: 1, lastAtMs: 1, count: 1 })

  it('지울 것이 없으면 null — 손잡이 자체를 안 그린다', () => {
    expect(recentErrorClearConfirm([])).toBeNull()
  })

  it('건수와 함께, 되돌릴 수 없다는 사실을 적는다', () => {
    const text = recentErrorClearConfirm([item('a'), item('b')])
    expect(text).toContain('2건')
    expect(text).toContain('다시 볼 수 없습니다')
  })

  it('서버에 있는 기록인 척하지 않는다', () => {
    const text = recentErrorClearConfirm([item('a')]) || ''
    expect(text).toContain('서버에 없는 기록')
    expect(text).not.toContain('휴지통')
  })
})

describe('recentErrorClearedNote — 지운 뒤에 남기는 한 줄', () => {
  it('지운 것이 없으면 null', () => {
    expect(recentErrorClearedNote(0, false)).toBeNull()
    expect(recentErrorClearedNote(-1, false)).toBeNull()
  })

  it('몇 건을 어디에서 지웠는지 적는다', () => {
    const text = recentErrorClearedNote(3, false) || ''
    expect(text).toContain('3건')
    expect(text).toContain('이 PC')
  })

  it('본문에 안 붙였으면 본문 이야기를 꺼내지 않는다', () => {
    expect(recentErrorClearedNote(3, false)).not.toContain('본문')
  })

  it('★본문에 이미 붙였으면 그것까지 지웠다고 하지 않는다★', () => {
    const text = recentErrorClearedNote(3, true) || ''
    expect(text).toContain('본문에 이미 붙인 내용은 그대로 있습니다')
    expect(text).toContain('본문에서 지워 주세요')
  })
})

/* ── 조각 ⓑ-3ᵖᶜ — 설정에서 보고 지우는 자리 ─────────────────────────── */

const one = (text: string, ms = 1_000) => ({
  key: text, text, firstAtMs: ms, lastAtMs: ms, count: 1,
})

describe('recentErrorStoredValue — 설정 줄의 오른쪽 값', () => {
  it('★담긴 것이 없어도 값을 낸다 — 설정은 「보러 오는」 자리다★', () => {
    // 여기서 빈 문자열을 내면 「없다」와 「이 앱은 안 보여 준다」를 구별할 수 없다.
    expect(recentErrorStoredValue([])).toBe('없음')
  })

  it('담긴 건수를 적는다', () => {
    expect(recentErrorStoredValue([one('a'), one('b')])).toBe('2건')
  })
})

describe('recentErrorSettingsBody — 설정에서 열어 볼 본문', () => {
  it('담긴 것이 없으면 무엇이 담기게 되는지까지 적는다', () => {
    const body = recentErrorSettingsBody([])
    expect(body).toBe(RECENT_ERRORS_NONE)
    expect(body).toContain('7일간')
    expect(body).toContain('서버로 보내지 않습니다')
  })

  it('건수가 아니라 무엇이 담겼는지를 보여 준다', () => {
    const body = recentErrorSettingsBody([one('통신이 끊겼습니다')], 1_200, () => '')
    expect(body).toContain('통신이 끊겼습니다')
    expect(body).toContain(RECENT_ERRORS_HEADING)
    // 어디에 있는 기록인지도 함께 적는다(서버에 있는 척하지 않는다).
    expect(body).toContain(RECENT_ERRORS_WHERE)
  })

  it('길이에 걸려 뺀 것이 있으면 뺐다고 적는다', () => {
    const items = [one('가'.repeat(60), 1), one('나'.repeat(60), 2), one('다'.repeat(60), 3)]
    // 130자 = 머리글(이 PC 판) + 60자짜리 한 줄 + 「뺐다」 줄만 들어가는 폭.
    const body = recentErrorSettingsBody(items, 130, () => '')
    expect(body).toContain('빠졌습니다')
  })

  it('★한 줄도 못 담을 만큼 길어도 「없다」고 하지 않는다★', () => {
    const body = recentErrorSettingsBody([one('가'.repeat(300))], 40, () => '')
    expect(body).not.toContain(RECENT_ERRORS_NONE)
    expect(body).toContain('1건이 담겨 있습니다')
    // 온전히 볼 수 있는 자리를 가리킨다.
    expect(body).toContain('본문에 붙이기')
  })

  it('이 PC 의 기록이라고 말한다 — 폰 문구를 그대로 옮겨 오지 않았다', () => {
    expect(RECENT_ERRORS_NONE).toContain('이 PC')
    expect(RECENT_ERRORS_NONE).not.toContain('이 폰')
    expect(RECENT_ERRORS_WHERE).toContain('이 PC')
    expect(RECENT_ERRORS_WHERE).not.toContain('이 폰')
  })
})

describe('mergeRecentErrorsByText — 같은 문장은 한 줄로 모아 보여 준다 (조각 ⓐ-1ᵃ¹′)', () => {
  /** 담기는 꼴 그대로 만든다 — 열쇠는 다듬기 전 원문, 문장은 다듬은 것. */
  const row = (key: string, text: string, count: number, firstAtMs: number, lastAtMs = firstAtMs) =>
    ({ key, text, count, firstAtMs, lastAtMs })

  it('★실측 ①★ 담는 자리가 실제로 갈라 놓는 꼴 — 열쇠 둘, 문장 하나', () => {
    // `crashLogEntry` 의 열쇠는 `crash:<이름>: <메시지>` 이고 문장은 `apiErrorText` 가
    // 경로·상태코드를 버린 결과다. 아래 둘은 실제로 같은 문장이 된다.
    const items = [
      row('crash:Error: /api/portfolio → 500: {"detail":"서버 오류"}', '화면을 그리다가 오류가 나서 멈췄습니다 — 서버 오류', 1, 5_000),
      row('crash:Error: /api/instances → 500: {"detail":"서버 오류"}', '화면을 그리다가 오류가 나서 멈췄습니다 — 서버 오류', 1, 1_000),
    ]
    const merged = mergeRecentErrorsByText(items)
    expect(merged).toHaveLength(1)
    expect(merged[0].count).toBe(2)
    expect(merged[0].firstAtMs).toBe(1_000)
    expect(merged[0].lastAtMs).toBe(5_000)
  })

  it('모인 줄은 그 문장을 가장 최근에 본 자리에 선다(최근 것이 먼저인 순서를 지킨다)', () => {
    const items = [row('k3', 'C', 1, 30), row('k1', 'A', 1, 20), row('k2', 'A', 1, 10)]
    expect(mergeRecentErrorsByText(items).map((e) => e.text)).toEqual(['C', 'A'])
  })

  it('원본을 고치지 않는다 — 담긴 줄은 그대로 남는다', () => {
    const items = [row('k1', 'A', 1, 20), row('k2', 'A', 2, 10)]
    mergeRecentErrorsByText(items)
    expect(items[0].count).toBe(1)
    expect(items[1].count).toBe(2)
  })

  it('★§178★ 횟수가 숫자가 아닌 줄을 1로 세지 않는다', () => {
    const bad = { key: 'k2', text: 'A', count: undefined as unknown as number, firstAtMs: 10, lastAtMs: 10 }
    const merged = mergeRecentErrorsByText([row('k1', 'A', 3, 20), bad])
    expect(merged).toHaveLength(1)
    expect(merged[0].count).toBe(3)
  })

  it('★§178★ 쓸 수 있는 횟수가 하나도 없으면 0 이라고 우기지 않고 원래 값을 둔다', () => {
    const bad = (key: string) =>
      ({ key, text: 'A', count: NaN, firstAtMs: 10, lastAtMs: 10 })
    const merged = mergeRecentErrorsByText([bad('k1'), bad('k2')])
    expect(merged).toHaveLength(1)
    expect(Number.isNaN(merged[0].count)).toBe(true)
  })

  it('★§178★ 시각이 숫자가 아니면 읽을 수 있는 쪽을 남긴다', () => {
    const merged = mergeRecentErrorsByText([
      { key: 'k1', text: 'A', count: 1, firstAtMs: NaN, lastAtMs: NaN },
      row('k2', 'A', 1, 1_000, 2_000),
    ])
    expect(merged[0].firstAtMs).toBe(1_000)
    expect(merged[0].lastAtMs).toBe(2_000)
  })

  it('줄이 하나뿐이면 종전과 같은 값이다 — 없는 되풀이를 만들지 않는다', () => {
    const items = [row('k1', 'A', 1, 10)]
    expect(mergeRecentErrorsByText(items)).toEqual(items)
  })

  it('서로 다른 문장은 모으지 않는다 — 배너 기록과도 섞이지 않는다', () => {
    const items = [
      row('통신이 끊겼습니다', '오류가 발생했습니다 — 통신이 끊겼습니다', 1, 20),
      row('crash:TypeError: Failed to fetch', '화면을 그리다가 오류가 나서 멈췄습니다 — 통신이 끊겼습니다', 1, 10),
    ]
    expect(mergeRecentErrorsByText(items)).toHaveLength(2)
  })

  it('빈 목록·없는 값에도 터지지 않는다', () => {
    expect(mergeRecentErrorsByText([])).toEqual([])
    expect(mergeRecentErrorsByText(null)).toEqual([])
    expect(mergeRecentErrorsByText(undefined)).toEqual([])
  })

  it('한 번 더 모아도 값이 달라지지 않는다(화면이 두 번 불러도 안전하다)', () => {
    const once = mergeRecentErrorsByText([row('k1', 'A', 1, 20), row('k2', 'A', 2, 10)])
    expect(mergeRecentErrorsByText(once)).toEqual(once)
  })
})

describe('모아 읽은 목록이 화면 문장에 어떻게 나타나나 (조각 ⓐ-1ᵃ¹′)', () => {
  const dup = [
    { key: 'crash:Error: /api/a → 500', text: '화면을 그리다가 오류가 나서 멈췄습니다 — 서버 오류', count: 1, firstAtMs: 5_000, lastAtMs: 5_000 },
    { key: 'crash:Error: /api/b → 500', text: '화면을 그리다가 오류가 나서 멈췄습니다 — 서버 오류', count: 1, firstAtMs: 1_000, lastAtMs: 1_000 },
  ]

  it('종전 — 같은 문장이 두 줄로 붙었고 되풀이라고 적히지 않았다', () => {
    const before = recentErrorBlock(dup, 2_000, fmt).text
    expect(before.match(/서버 오류/g)).toHaveLength(2)
    expect(before).not.toContain('번 일어남')
    expect(recentErrorSummary(dup)).toBe('최근 오류 2건')
  })

  it('모아 읽으면 한 줄이 되고 되풀이라고 적힌다 — 멈춘 화면의 「2번째」와 같은 숫자다', () => {
    const merged = mergeRecentErrorsByText(dup)
    const after = recentErrorBlock(merged, 2_000, fmt).text
    expect(after.match(/서버 오류/g)).toHaveLength(1)
    expect(after).toContain('2번 일어남')
    // 처음 본 때도 사실대로 적는다(모으기 전 가장 오래된 값).
    expect(after).toContain('처음 T1000')
    expect(recentErrorSummary(merged)).toBe('최근 오류 1건 · 모두 2번 일어났습니다')
    // 설정에서 보는 본문도 같은 한 줄이다.
    expect(recentErrorSettingsBody(merged, 1_200, fmt)).toContain('2번 일어남')
  })

  it('지우기 되묻는 문장도 고객이 읽은 줄 수로 센다', () => {
    expect(recentErrorClearConfirm(mergeRecentErrorsByText(dup))).toContain('오류 1건')
  })

  it('설정 줄의 값도 고객이 읽은 줄 수다', () => {
    expect(recentErrorStoredValue(mergeRecentErrorsByText(dup))).toBe('1건')
  })
})

/**
 * 조각 ⓐ-1ᵃ¹′ᵃ²′ᵃ — 앱을 올린 뒤 **다시 안 나는** 오류의 글자.
 *
 * 앞 회차(ⓐ-1ᵃ¹″)가 사유 `(500)` 을 `서버에서 오류가 돌아왔습니다 (500)` 으로 고쳤다.
 * 그 전에 담긴 줄은 `adopt` 가 지나갈 일이 없어 7일간 **숫자 하나**로 남았다.
 */
describe('담아 둔 옛 글자를 지금 글자로 올린다 (조각 ⓐ-1ᵃ¹′ᵃ²′ᵃ)', () => {
  const CRASH_OLD = '화면을 그리다가 오류가 나서 멈췄습니다 — (500)'
  const CRASH_NEW = '화면을 그리다가 오류가 나서 멈췄습니다 — 서버에서 오류가 돌아왔습니다 (500)'
  const BANNER_OLD = '작업 중 오류가 나서 멈췄습니다 — (503)'
  const BANNER_NEW = '작업 중 오류가 나서 멈췄습니다 — 서버에서 오류가 돌아왔습니다 (503)'

  const logOf = (rows: { key: string; text: string; firstAtMs: number; lastAtMs: number; count: number }[]) =>
    createRecentErrorLog(20, {
      store: { load: () => rows.map((r) => ({ ...r })), save: () => {} },
      now: () => 9_000,
    })

  it('멈춘 화면 갈래 — 담긴 줄이 지금 글자로 읽힌다', () => {
    const log = logOf([{ key: 'crash:Error: /api/a → 500: ', text: CRASH_OLD, firstAtMs: 1_000, lastAtMs: 2_000, count: 1 }])
    expect(log.list()[0].text).toBe(CRASH_NEW)
  })

  it('배너 갈래도 같다 — 숫자는 그대로 남긴다', () => {
    const log = logOf([{ key: '(503)', text: BANNER_OLD, firstAtMs: 1_000, lastAtMs: 2_000, count: 1 }])
    expect(log.list()[0].text).toBe(BANNER_NEW)
  })

  it('올린 뒤 한 번 더 난 오류와 한 줄로 모인다 — 스무 칸을 두 번 먹지 않는다', () => {
    const log = logOf([
      { key: '(503)', text: BANNER_OLD, firstAtMs: 1_000, lastAtMs: 2_000, count: 1 },
      { key: '서버에서 오류가 돌아왔습니다 (503)', text: BANNER_NEW, firstAtMs: 3_000, lastAtMs: 4_000, count: 2 },
    ])
    const got = log.list()
    expect(got).toHaveLength(1)
    expect(got[0].text).toBe(BANNER_NEW)
    // ★§178★ 더하는 것은 담겨 있던 횟수뿐이고, 처음/마지막은 실제로 있던 값이다.
    expect(got[0].count).toBe(3)
    expect(got[0].firstAtMs).toBe(1_000)
    expect(got[0].lastAtMs).toBe(4_000)
  })

  it('서버가 준 사유는 한 글자도 안 바꾼다', () => {
    const kept = '작업 중 오류가 나서 멈췄습니다 — 한도 초과 (일일 100건)'
    expect(upgradeStoredErrorText(kept)).toBe(kept)
    // 세 자리가 아니면 상태코드가 아니다.
    const year = '작업 중 오류가 나서 멈췄습니다 — (2026)'
    expect(upgradeStoredErrorText(year)).toBe(year)
    // 우리 제목으로 시작하지 않는 글자는 우리가 적은 것이 아니다.
    expect(upgradeStoredErrorText('(500)')).toBe('(500)')
  })

  it('올릴 것이 없으면 종전과 한 글자도 다르지 않다', () => {
    expect(upgradeStoredErrorText(CRASH_NEW)).toBe(CRASH_NEW)
    expect(upgradeStoredErrorText('서버에 연결하지 못했습니다')).toBe('서버에 연결하지 못했습니다')
  })
})

describe('기본 시각 표기 — 고객과 운영자가 같은 시각을 놓고 이야기한다', () => {
  // BACKLOG `ᵈʳᵛ-h⁴ᵐ⁶²¹ᵃ¹¹ᴾ²`. 위 시험들은 `fmt` 를 넣어 규칙만 봤다 — 그래서
  // **기본값이 기기 시간대였다는 사실을 아무도 못 봤다.** 여기서 기본값을 직접 본다.

  it('fmt 를 안 주면 KST 로 찍고 KST 라고 적는다', () => {
    const log = createRecentErrorLog()
    // 2026-09-24T04:38:00Z = 2026-09-24 13:38 KST
    log.record('a', '주문을 보내지 못했습니다', Date.parse('2026-09-24T04:38:00Z'))
    const { text } = recentErrorBlock(log.list())
    expect(text).toContain('- [26/09/24 13:38 KST] 주문을 보내지 못했습니다')
  })

  it('설정 화면의 목록도 같은 글자를 쓴다 — 말을 두 벌로 두지 않는다', () => {
    const log = createRecentErrorLog()
    log.record('a', '서버에 연결하지 못했습니다', Date.parse('2026-09-24T04:38:00Z'))
    expect(recentErrorSettingsBody(log.list())).toContain('26/09/24 13:38 KST')
  })

  it('되풀이된 오류의 「처음」 시각에도 KST 가 붙는다', () => {
    const log = createRecentErrorLog()
    log.record('a', '실패', Date.parse('2026-09-23T15:00:00Z'))
    log.record('a', '실패', Date.parse('2026-09-24T04:38:00Z'))
    const { text } = recentErrorBlock(log.list())
    expect(text).toContain('(2번 일어남, 처음 26/09/24 00:00 KST)')
  })
})
