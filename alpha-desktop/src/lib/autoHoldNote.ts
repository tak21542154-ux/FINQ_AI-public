/**
 * 저장된 전략의 **자동보유선(#8 계단식 트레일링 익절)** 고지 — 데스크톱 (2026-09-03)
 *
 * ★고객이 보던 것★ 등록 폼에서 '자동보유선' 을 골라 등록한 바로 그 PC 에서,
 * 예약매매 목록을 열면 매도조건 줄이 `TP +2.0% / SL -1.5%` 하나뿐이다.
 * 그런데 **엔진은 그 익절을 평가조차 하지 않는다.**
 *
 * 근거(2026-09-03 코드 실측) — `scheduled_strategy_engine.py:3002~3030`:
 *   `if getattr(strategy, "auto_hold_enabled", False) and (entry_fill_price or 0) > 0:`
 * 안에서 매 폴링이 **반드시 `return`** 한다. 주석도 그대로 적어 두었다 —
 * 「활성 시 이 로직이 매도를 전담한다 … (정규 절반매도/TP 는 건너뜀)」.
 * 그 아래에 있는 정규 익절·절반매도·트레일링·보유선 평가는 한 번도 안 돈다.
 * 병행하는 것은 **하드 손절 하나뿐**이다(같은 분기 안의 `stop_loss`).
 *
 * 실제로 도는 규칙은 세 값이 만든다(`auto_hold_first_pct`·`_step_pct`·`_scale_pct`):
 *   · 다음 목표가 `first + level×step` % 도달 → 남은 보유의 `scale`% 부분매도 + 목표 상향
 *   · 직전 목표가 **아래 한 단계**(플로어 = `first + (level-2)*step`)로
 *     되밀리면 → 남은 전량 청산(`auto_hold_floor`)
 * 백엔드는 이 다섯 값을 목록에 이미 내려준다(`routes/scheduled_strategy.py:226~231`) —
 * 데스크톱은 **등록 폼에서 보내기만 하고**(`StrategyForm.tsx:588~591`) 응답 DTO 가
 * 통째로 버렸다(`ScheduledStrategyDto` 에 `auto_hold_*` 가 한 칸도 없었다).
 *
 * ★이 파일은 폰(`alpha-mobile/src/lib/autoHoldNote.ts`)의 짝이다★ 먼저 폰에 들어갔고
 * (`1841cf8be`) 여기로 옮겨 왔다. 두 벌로 갈라지면 같은 전략을 PC 와 폰으로 보는
 * 고객이 **한쪽에서만** "저장된 익절이 안 돈다" 를 듣는다 —
 * `scripts/check_qty_text_parity.py` 가 네 함수를 대조한다.
 *
 * ★저장된 숫자를 손대지 않는다(§178)★ 매도조건 줄의 `TP/SL` 은 그대로 두고
 * 아래 한 줄을 덧붙일 뿐이다. 값을 몰래 고쳐 쓰지 않는다.
 * ★모르면 말하지 않는다★ 구버전 서버가 `auto_hold_enabled` 를 안 주면
 * (`undefined`) 침묵한다 — 켜지지 않은 전략을 켜졌다고 하지 않는다.
 * ★금액을 한 글자도 말하지 않는다★ 남은 보유수량·평단이 이 화면에 없다.
 */

export interface AutoHoldInput {
  /** `auto_hold_enabled` — 구버전 서버는 안 준다. */
  enabled?: boolean | null
  /** 첫 목표 수익률 %(`auto_hold_first_pct`). 서버 기본 3. */
  firstPct?: number | null
  /** 목표 상향 폭 %(`auto_hold_step_pct`). 서버 기본 3. */
  stepPct?: number | null
  /** 도달할 때마다 파는 남은 보유의 비율 %(`auto_hold_scale_pct`). 서버 기본 30. */
  scalePct?: number | null
  /** 지금까지 오른 단계(`auto_hold_level`). 0 이면 아직 첫 목표 전이다. */
  level?: number | null
}

/** 이 전략이 실제로 자동보유선으로 도는가. 모르면 `false`(§178). */
export function autoHoldApplies(s: AutoHoldInput): boolean {
  return s.enabled === true
}

function num(v: unknown, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

/** 퍼센트 표기 — 정수는 정수로, 소수는 한 자리까지(등록 폼과 같은 자리). */
function pct(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1)
}

/**
 * 다음에 도달해야 할 목표 수익률 % — 엔진의 `first + level*step` 과 같은 식이다
 * (`scheduled_strategy_engine.py:3008`). 기본값도 엔진과 같다(3 / 3).
 */
export function autoHoldNextTargetPct(s: AutoHoldInput): number {
  const first = num(s.firstPct, 3)
  const step = num(s.stepPct, 3)
  const level = Math.max(0, Math.round(Number(s.level) || 0))
  return first + level * step
}

/**
 * 되밀림 전량청산선(플로어) 수익률 % — `level >= 1` 에서만 생기고, 없으면 `null`.
 *
 * ★엔진 식을 그대로 옮겼다 — 「직전 목표」가 아니다★
 * `scheduled_strategy_engine.py:4811~4813` ::
 *     floor_pct = first + (level - 2) * step
 *     if level >= 1 and profit_pct <= floor_pct:   → `auto_hold_floor` 전량 청산
 * 직전에 **닿은** 목표는 `first + (level-1)*step` 인데 플로어는 그보다 `step` 만큼
 * 더 아래다. 등록 폼이 그걸 밝혀 적어 두었다 — 「직전 목표가 아래(한 단계)로 하락 시
 * 전량 청산합니다」(`StrategyForm.tsx:1353`) · 엔진 주석도 「플로어 = 직전 목표가
 * (바로 아래 단계)」 로 적었다. ★엔진과 등록 폼은 서로 맞는다★
 *
 * ★틀린 것은 이 고지문 한 자리였다★ 여기만 「직전 목표까지 되밀리면」 이라고
 * **한 단계 높게** 말했다. 그래서 첫 목표에서 일부를 팔아 둔 고객은 「+3% 는
 * 지켰다」 고 읽었는데, 엔진이 지향하는 선은 본전(0%) 이고 `step > first` 면
 * **손실 구간**이다(first 3·step 5 → level 1 의 플로어는 -2%).
 *
 * ★엔진을 고치지 않았다(§178)★ 파는 시점을 새로 지어내지 않고 **지금 도는 수**를 적는다.
 */
export function autoHoldFloorPct(s: AutoHoldInput): number | null {
  const first = num(s.firstPct, 3)
  const step = num(s.stepPct, 3)
  const level = Math.max(0, Math.round(Number(s.level) || 0))
  if (level < 1) return null
  return first + (level - 2) * step
}

/**
 * 플로어 수익률을 고객 글자로 — 본전·손실 구간을 숨기지 않는다(§178).
 * `+${pct(v)}%` 를 그냥 이어 찍으면 `-2` 가 「+-2%」 로 나가고 본전이 「+0%」 가 된다 —
 * 그 둘은 고객이 **수익으로 읽는** 글자다.
 */
export function autoHoldFloorLabel(floor: number): string {
  if (floor > 0) return `+${pct(floor)}%`
  if (floor === 0) return '본전(0%)'
  return `-${pct(-floor)}%(손실 구간)`
}

/**
 * 매도조건 줄 **옆에** 붙는 짧은 표기 — '자동보유선 +3%부터 30%씩'.
 * 저장된 TP/SL 을 지우지 않고, 실제로 도는 규칙이 따로 있다는 것만 먼저 알린다.
 */
export function autoHoldSpecText(s: AutoHoldInput): string | null {
  if (!autoHoldApplies(s)) return null
  const first = num(s.firstPct, 3)
  const step = num(s.stepPct, 3)
  const scale = num(s.scalePct, 30)
  return `자동보유선 +${pct(first)}%부터 +${pct(step)}%마다 남은 보유의 ${pct(scale)}%씩`
}

/**
 * 그 전략에서 **저장된 익절이 돌지 않는다**는 사실을 문단으로.
 *
 * ★PC 는 이 자리에 아무 말도 없었다★ 목록의 다른 고지(트레일링·익절손절)와 같은
 * `⚠` 배지 형태로 낸다 — 그 둘과 **독립**이다. 트레일링 고지는 '켠 트레일링이 안 돈다',
 * 익절손절 고지는 '0 으로 저장돼 안 돈다' 인데, 이건 **값이 멀쩡한데도** 다른 로직이
 * 전담해서 안 도는 자리라 서로를 대신하지 못한다.
 * ★손절은 살아 있다★ 같은 분기가 하드 손절을 병행하므로 '아무것도 안 판다' 로
 * 읽히면 안 된다 — 무엇이 돌고 무엇이 안 도는지를 같이 적는다.
 */
export function autoHoldNote(s: AutoHoldInput): string | null {
  if (!autoHoldApplies(s)) return null
  const scale = num(s.scalePct, 30)
  const next = autoHoldNextTargetPct(s)
  const step = num(s.stepPct, 3)
  const floor = autoHoldFloorPct(s)
  const floorLine = floor === null
    ? '아직 첫 목표에 닿지 않아 되밀림 전량청산선은 없습니다. '
    : `${autoHoldFloorLabel(floor)} 아래로 되밀리면 남은 전량이 청산됩니다 — 직전에 닿은 목표 +${pct(next - step)}% 가 아니라 그보다 한 단계 더 내려간 선입니다. `
  return (
    `자동보유선으로 파는 전략입니다 — 다음 목표 +${pct(next)}% 에 닿으면 남은 보유의 ${pct(scale)}% 를 팔고 목표가 +${pct(step)}% 올라갑니다. `
    + floorLine
    + `이때 위에 적힌 목표선(익절)·절반매도·트레일링은 엔진이 평가하지 않습니다 — 손절만 그대로 병행합니다.`
  )
}

/**
 * **등록 화면용** — 지금 적은 두 칸(첫 목표가·상향 스텝)으로 만들어지는
 * «첫 되밀림 전량청산선» 을 숫자로 말한다.
 *
 * ★왜 등록 화면에 또 적는가★ `autoHoldNote` 는 **저장된 전략**의 고지라 아직 첫
 * 목표에 닿지 않은 전략(level 0)에서는 「되밀림 전량청산선은 없습니다」 로 끝난다.
 * 그 말은 참이지만 — 고객이 ⟪상향 스텝⟫ 을 고르고 있는 바로 그 자리에서는
 * **아무 도움이 안 된다**. 첫 목표에 닿는 순간 생기는 선이 몇 %인지는
 * `first - step` 로 이미 정해져 있는데, 폼은 그 숫자를 0글자로 두었다.
 *
 * ★그 숫자가 손실 구간일 수 있다★ 엔진 식은 `first + (level-2)*step` 이므로
 * level 1 의 선은 `first - step` 다(`scheduled_strategy_engine.py:4811`).
 *   · first 3 · step 3 (서버 기본값) → **본전(0%)**
 *   · first 3 · step 10            → **-7%(손실 구간)**
 * 자동보유선을 켜면 목표선·절반매도·트레일링·보유선이 모두 평가되지 않고
 * 병행하는 것은 하드 손절 하나뿐이다 — 그래서 이 선이 손실 구간이면 고객은
 * **등록 전에** 손절선을 함께 봐야 한다. 그 말을 여기서 한다.
 *
 * ★엔진 식을 다시 적지 않는다★ `autoHoldFloorPct` 에 `level: 1` 을 넣어 **같은
 * 한 벌**에서 받는다 — 갈라지면 폼과 저장된 전략이 다른 선을 말한다.
 */
export function autoHoldFirstFloorNote(s: AutoHoldInput): string | null {
  if (!autoHoldApplies(s)) return null
  const first = num(s.firstPct, 3)
  const floor = autoHoldFloorPct({ ...s, level: 1 })
  if (floor === null) return null
  const tail = floor > 0
    ? ''
    : floor === 0
      ? ' 첫 목표에서 판 조각만 이익으로 남고, 나머지는 본전에 청산됩니다.'
      : ' 상향 스텝이 첫 목표가보다 커서 이익이 아니라 손실에서 청산됩니다 — 손절선을 함께 확인하세요.'
  return `첫 목표 +${pct(first)}% 에 닿은 뒤부터 되밀림 전량청산선이 생깁니다 — 그 선은 ${autoHoldFloorLabel(floor)} 입니다(직전에 닿은 목표가 아니라 그보다 한 단계 아래).${tail}`
}
