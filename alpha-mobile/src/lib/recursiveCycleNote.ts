/**
 * 예약매매 **반복매매(청산 후 자동 재진입)** 의 진행·한도 한 줄을 만든다.
 *
 * ★데스크톱 `alpha-desktop/src/lib/recursiveCycleNote.ts` 와 한 벌이다★
 * RN 은 데스크톱 소스를 import 할 수 없어 두 벌로 갖는다. 갈라지면 같은 전략을
 * PC 와 폰으로 보는 고객이 **몇 번 더 재진입하는지**를 서로 다른 수로 읽는다 —
 * `scripts/check_qty_text_parity.py` 가 네 토막을 글자까지 견준다.
 *
 * ★폰에 옮기기 전에 있던 것(2026-09-28 · 소스로 셌다 · 추측 0건)★
 * 서버는 셋을 다 싣는다 — `recursive` · `recursive_max_cycles` · `cycle_count`
 * (`app/api/routes/scheduled_strategy.py:256`·`:257`·`:266`). 엔진은 청산 뒤
 * 재무장할 때 `cycle_count` 를 1 올리고, 그 값이 한도에 닿으면 **다시 진입하지
 * 않고 그대로 끝낸다**(`app/engine/scheduled_strategy_engine.py:4714`).
 * 그런데 폰이 그 셋을 읽는 자리는 **0곳**이었다 — 목록 DTO
 * (`src/api/client.ts` `ScheduledStrategyDto`)에 세 칸이 아예 없었고
 * (`git grep` → 등록 폼·마켓 프리필 등 **보내는 쪽**뿐), 카드는 물타기·신용 줄은
 * 그리면서 반복 한도는 한 글자도 안 적었다. 폰에는 전략 상세 화면조차 없어
 * (`app/(tabs)/scheduled.tsx`) 「최대 3회」로 걸어 둔 전략이 3회를 다 채워
 * **엔진이 영영 재진입을 그만둔 뒤에도** 고객이 그 사실을 볼 곳이 0곳이었다.
 *
 * ★새 어휘를 0글자 짓지 않았다★ 「반복매매」는 등록 폼 셀렉트 글자이고
 * (`app/scheduled-new.tsx` · PC `components/trading/StrategyForm.tsx:1337`),
 * 「재진입」·「누적 N회」는 폰 성과 카드가 이미 쓰는 말이다
 * (`src/lib/scheduledCycleSummary.ts`).
 *
 * ★모르는 것을 말하지 않는다(§178)★
 *  - `recursive` 가 참이 아니면 **한 글자도 안 적는다** — 안 쓰는 고객 화면은
 *    0픽셀도 안 바뀐다.
 *  - `cycle_count` 를 모르는 회(구버전 서버 · 정수가 아닌 값)는 침묵한다.
 *    0 으로 가정하면 「아직 한 번도 재진입 안 했다」는 **거짓**이 된다.
 *  - 한도 0(무제한)에 재진입이 0회면 침묵한다 — 「반복 ON」 칸이 이미 하는 말이라
 *    같은 사실을 두 번 적지 않는다.
 *
 * ★만료는 이 줄이 말하지 않는다★ 엔진은 한도와 **별개로** 만료 시각이 지나면
 * 재무장을 그만둔다(`:4709`). 만료일은 같은 카드의 다른 자리가 적는 사실이라
 * 여기서 겹쳐 적지 않고, 한도가 남은 전략에는 「만료 전까지」라고만 적는다.
 *
 * ★끝난 전략에 적을지는 화면이 정한다★ 이 판정은 상태를 안 받는다. 「더
 * 재진입합니다」는 앞날의 이야기라 청산·만료·취소된 줄에는 거짓이 된다 —
 * 폰 카드는 살아 있는 넷(`pending_entry`·`entered`·`entering`·`exiting`)에만
 * 이 줄을 낸다(이웃 줄들과 같은 문이다).
 *
 * 이 모듈은 판정·표기만 한다. 등록·취소·주문 경로는 한 줄도 건드리지 않는다.
 */

export interface RecursiveCycleInput {
  /** 반복매매 토글(`recursive`). 참이 아니면 침묵한다. */
  recursive?: boolean | null
  /** 최대 반복 횟수(`recursive_max_cycles`). 0 = 만료까지 무제한. */
  maxCycles?: number | null
  /** 끝난 사이클 수(`cycle_count`). 모르면 `undefined` — 침묵한다. */
  cycleCount?: number | null
}

/** 서버가 받는 범위와 같게 자른다 — `Field(default=0, ge=0, le=100)`. */
function normMax(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null
  if (!Number.isInteger(raw) || raw < 0 || raw > 100) return null
  return raw
}

/** 센 값이다 — 음수·소수는 서버가 낼 수 없는 값이라 반올림하지 않고 버린다. */
function normCount(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null
  if (!Number.isInteger(raw) || raw < 0) return null
  return raw
}

/**
 * 반복매매가 **끝났는가** — 한도를 다 채워 엔진이 더는 재진입하지 않는 상태다.
 * 판정을 따로 내주는 이유는 화면이 색을 고를 때 문구를 다시 파싱하지 않게 하려는 것이다.
 */
export function recursiveCycleExhausted(input: RecursiveCycleInput): boolean {
  if (input.recursive !== true) return false
  const max = normMax(input.maxCycles)
  const done = normCount(input.cycleCount)
  if (max === null || done === null || max <= 0) return false
  return done >= max
}

/** 반복매매 진행 한 줄. 적을 것이 없으면 `null` 이다. */
export function recursiveCycleNote(input: RecursiveCycleInput): string | null {
  if (input.recursive !== true) return null
  const done = normCount(input.cycleCount)
  if (done === null) return null
  const max = normMax(input.maxCycles)
  if (max === null) return null
  // 한도 0 = 만료까지 무제한.
  if (max <= 0) {
    if (done <= 0) return null
    return `반복매매 재진입 누적 ${done}회 — 만료 전까지 횟수 제한이 없습니다`
  }
  if (done >= max) {
    return `반복매매 ${max}회를 다 채웠습니다 — 청산해도 다시 진입하지 않습니다`
  }
  return `반복매매 ${max}회 중 ${done}회 끝 — ${max - done}회 더 재진입합니다`
}

/**
 * ★전략마켓 「템플릿 상세」 설정 표의 «반복매매» 행★ (2026-10-14 · 조각 ㊀)
 *
 * ★고치기 전에 있던 것(소스로 셌다 · 추측 0건)★
 * PC `TemplateDetailModal.tsx:126` 과 폰 `marketplace.ts:216` 이 똑같이
 *   `rows.push({ label: '반복매매', value: p.recursive ? '사용' : '사용안함' })`
 * 한 줄이었다. 그런데 **몇 바퀴인가는 게시본에 실려 온다** —
 * `app/api/routes/marketplace.py` `STRATEGY_SETTING_FIELDS:79` 의
 * `recursive_max_cycles` 가 그것이고, 복제하면 그 한도까지 함께 등록된다.
 * ⇒ 「3바퀴에서 끝나는 전략」 과 「만료까지 무제한으로 도는 전략」 이 상세 표에서
 * **한 글자도 다르지 않았다.** 미리보기 고지(`templateSimApproxNotes`)는
 * [미리보기] 를 **눌러야** 뜨므로, 누르지 않고 복제하는 고객에게 그 수는 0곳이었다.
 *
 * ★실엔진★ 청산할 때마다 `cycle_count` 를 1 올리고
 * `if s.recursive_max_cycles and s.cycle_count >= s.recursive_max_cycles: return`
 * 이면 **재무장하지 않는다**(`app/engine/scheduled_strategy_engine.py:4887`).
 * 그래서 한도 N 은 「N 번 더 재진입」 이 아니라 **N 번째 청산에서 끝**이다.
 *
 * ★0 은 「반복 0회」 가 아니다(§178)★ 위 문의 `and` 앞이 falsy 라 한도 비교를
 * **아예 하지 않는다** ⇒ 청산할 때마다 **만료일까지** 다시 진입한다. 그 수를 적을
 * 때는 언제나 그 뜻을 함께 적는다(`FORM_SAVE_RECURSIVE_MAX` 주석과 같은 규칙).
 *
 * ★말하지 않는 회★ `recursive` 가 `null`/`undefined`(행 자체가 안 선다 — 종전
 * 게이트 `p.recursive != null` 그대로) · `recursive === false`(엔진이 한도를 쓰지
 * 않는다 — 없는 값을 적지 않는다) · `recursive_max_cycles` 가 없거나 서버가 낼 수
 * 없는 값(2026-10 이전 게시본 — 「사용」 한 글자 그대로 두고 침묵한다).
 *
 * ★만료일은 여기서 겹쳐 적지 않는다★ 한도와 별개로 만료가 지나면 재무장이 멎는데
 * (`engine:4882`), 만료는 같은 창의 다른 자리가 적는 사실이다.
 *
 * ★형제 행과 같은 꼴이다★ 같은 표의 「분할매수 3회 · 5초 간격」·「종가매도 사용
 * (15:20 이후 시장가 청산)」 은 켠 값을 괄호로 풀어 적는다 — 반복매매 행만 ON/OFF 였다.
 */
export type RecursiveTemplateRowKind =
  /** 게시본에 칸 자체가 없다 — 행을 세우지 않는다. */
  | 'absent'
  /** 반복매매를 쓰지 않는 템플릿 — 한도는 엔진이 읽지 않는다. */
  | 'off'
  /** 켜져 있는데 한도를 모른다(옛 게시본) — 「사용」 한 글자만. */
  | 'unknown'
  /** 한도 0 — 만료일까지 횟수 제한 없이 다시 진입한다. */
  | 'unlimited'
  /** 한도 N(1~100) — N 번째 청산에서 끝난다. */
  | 'capped'

export interface RecursiveTemplateRowInput {
  /** `payload.recursive`. `null`/`undefined` 면 행 자체가 서지 않는다. */
  recursive?: boolean | null
  /** `payload.recursive_max_cycles`. 0 = 만료일까지 무제한. 옛 게시본엔 없다. */
  maxCycles?: number | null
}

export interface RecursiveTemplateRowVerdict {
  kind: RecursiveTemplateRowKind
  /** 행의 값 칸. 세울 것이 없으면 `null`. */
  value: string | null
  /** 행 바로 밑 고지. 할 말이 없으면 `null`. */
  note: string | null
}

/** 전략마켓 상세 «반복매매» 행 — PC·폰 한 벌(갈라지면 두 기기가 다른 바퀴 수를 적는다). */
export function recursiveTemplateRowVerdict(t: RecursiveTemplateRowInput): RecursiveTemplateRowVerdict {
  if (t.recursive === null || t.recursive === undefined) return { kind: 'absent', value: null, note: null }
  if (t.recursive !== true) return { kind: 'off', value: '사용안함', note: null }
  const max = normMax(t.maxCycles)
  // 옛 게시본에는 이 칸이 없다 — 0(무제한)이라고 단정하지 않고 종전 글자를 그대로 둔다.
  if (max === null) return { kind: 'unknown', value: '사용', note: null }
  if (max === 0) {
    return {
      kind: 'unlimited',
      value: '사용 (횟수 제한 없음 — 만료일까지 반복)',
      note: '최대 반복 횟수가 0 으로 담겨 있습니다 — 「반복하지 않음」이 아니라 청산할 때마다 만료일까지 횟수 제한 없이 다시 진입한다는 뜻입니다.',
    }
  }
  if (max === 1) {
    return {
      kind: 'capped',
      value: '사용 (최대 1회 — 첫 청산에서 종료)',
      note: '반복매매가 켜져 있지만 최대 반복 횟수가 1회라 첫 청산에서 끝납니다 — 다시 진입하지 않습니다.',
    }
  }
  return { kind: 'capped', value: `사용 (최대 ${max}회 — ${max}번째 청산에서 종료)`, note: null }
}
