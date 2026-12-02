/**
 * backtestParamScope — 트레이닝 시스템의 파라미터 칸이 **결과를 바꾸는지** 밝히는 한 벌.
 *
 * ★왜 있나★ 화면의 전략 파라미터 11칸 중 4칸은 백테스트 결과를 한 값도 바꾸지 않는다.
 * 그런데 화면은 나머지 7칸과 똑같이 생긴 입력칸으로 그려서, 고객은 그 4칸을 올리고
 * 내리며 튜닝하고 있다고 믿는다. 아무리 바꿔도 숫자는 그대로다(§178).
 *
 * ★실측(2026-08-28, 소스 전수 확인)★
 *  - `bcnt`(분할매수 횟수) → `split_count` 로 **전송은 된다**. 백엔드 라우트
 *    (`app/api/routes/backtest.py`)가 `StrategyParams.split_count` 로 넘기지만
 *    엔진(`app/engine/backtester.py`)에서 그 이름은 **필드 선언 한 줄이 전부**다 —
 *    시뮬레이션 어디에서도 읽지 않는다. 1·10·99 가 모두 같은 결과였다.
 *  - `bsec`(분할매수 간격) · `multi_from`(배수 시작 차수) · `target_gravity`
 *    (절반매도 기준) → `/api/backtest/run` 요청 body 에 **실리지도 않는다**.
 *
 * ★고객에게는 한 가지로 말한다★ '보내지만 안 읽힌다' 와 '보내지도 않는다' 는
 * 우리 쪽 사정이고, 고객이 할 일은 둘 다 같다 — 이 칸을 튜닝하지 마라.
 * ★'실매매 설정에만 쓰입니다' 라고 쓰지 않는다★ 이 값들은 화면 로컬 상태이고
 * 백테스트 요청 말고는 아무 데도 나가지 않는다. 근거 없는 위안이 된다.
 *
 * 숫자는 한 값도 바꾸지 않는다. 바뀌는 것은 **화면이 사실을 말한다**는 것뿐이다.
 */

/** 백테스트 결과를 바꾸지 않는 파라미터 키. 위 실측이 근거다. */
export const UNAPPLIED_BACKTEST_PARAM_KEYS = [
  'target_gravity',
  'bsec',
  'bcnt',
  'multi_from',
] as const

export type UnappliedBacktestParamKey = (typeof UNAPPLIED_BACKTEST_PARAM_KEYS)[number]

/** 이 칸이 백테스트 결과에 반영되는가. 모르는 키는 **반영된다**고 본다(없는 경고를 만들지 않는다). */
export function isAppliedBacktestParam(key: string): boolean {
  return !(UNAPPLIED_BACKTEST_PARAM_KEYS as readonly string[]).includes(key)
}

/**
 * 반영되지 않는 칸 아래에 붙는 한 줄.
 * 반영되는 칸이면 빈 문자열 — 그 칸의 화면은 예전과 한 글자도 다르지 않다.
 */
export function unappliedParamNote(key: string): string {
  if (isAppliedBacktestParam(key)) return ''
  return '백테스트 결과에 반영되지 않습니다 — 값을 바꿔도 결과가 달라지지 않습니다.'
}

/**
 * 파라미터 목록 위에 붙는 한 줄 — 몇 칸이 반영되지 않는지 미리 밝힌다.
 * 칸을 하나하나 눌러 보기 전에 알 수 있어야 한다.
 * 반영 안 되는 칸이 없으면 빈 문자열(줄이 아예 안 붙는다).
 */
export function unappliedParamSummary(keys: readonly string[]): string {
  const unapplied = keys.filter((k) => !isAppliedBacktestParam(k))
  if (unapplied.length === 0) return ''
  return `아래 ${keys.length}칸 중 ${unapplied.length}칸은 백테스트 결과에 반영되지 않습니다.`
}

/**
 * `holdv`(엔진의 `hold_ratio`) 칸이 **지금 값으로 무엇을 하는지** 한 줄로 밝힌다.
 *
 * ★왜 있나★ 이 칸은 이름이 화면에 문자 그대로 `holdv` 였고 입력이 `max: 0` 이었다.
 * 엔진은 이 값을 '팔고 남길 비율(%)' 로 읽는데(`sell_qty = min(int(qty * (1 - h/100)), qty)`),
 * 0 이하는 계수가 1 이상이라 전부 **전량매도**로 같아진다 — 즉 고객이 넣을 수 있던
 * 모든 값이 같은 결과였다. 칸은 있는데 아무 일도 하지 않았다(§178).
 *
 * ★실측(2026-08-28, 합성 일봉 · `initial_amount=1,000,000`·`max_rounds=3`·
 *   `drop_rate=3`·`target_rate=5`)★
 *   -50 / -3 / -0.5 / 0 → 모두 총수익률 44.42% · 매도 2건(370주·476주) — **한 값도 다르지 않다**
 *   30              → 44.64% · 매도 7건(259·77·23·340·102·31·9주)
 *   50              → 45.36% · 매도 7건(185·92·46·261·131·65·33주)
 *   100 / 150       → 매도 0건(목표에 닿아도 한 주도 팔지 않는다)
 *
 * 그래서 범위를 엔진이 실제로 쓰는 0~100 으로 열고 이름을 붙였다. 기본값을 -3.0 에서
 * 0 으로 옮겨도 **결과 숫자는 한 값도 바뀌지 않는다**(위 실측이 그 근거다).
 */
export function holdRatioNote(holdRatio: number): string {
  if (!Number.isFinite(holdRatio)) return ''
  if (holdRatio <= 0) {
    // 음수도 여기로 온다 — 엔진 하한에 걸려 전량매도와 같아진다. 다르게 말하면 거짓이 된다.
    return holdRatio < 0
      ? '0 미만은 0 과 같습니다 — 목표수익률에 닿으면 전량 매도합니다.'
      : '목표수익률에 닿으면 전량 매도합니다.'
  }
  if (holdRatio >= 100) {
    return holdRatio > 100
      ? '100 초과는 100 과 같습니다 — 목표에 닿아도 한 주도 팔지 않습니다.'
      : '목표에 닿아도 한 주도 팔지 않습니다 — 매도가 일어나지 않습니다.'
  }
  const sellPct = Math.round((100 - holdRatio) * 10) / 10
  const keepPct = Math.round(holdRatio * 10) / 10
  return `목표수익률에 닿을 때마다 보유의 ${sellPct}% 를 팔고 ${keepPct}% 를 남깁니다 — 분할 익절.`
}

/**
 * 트레이닝 시스템 백테스트가 **1차를 언제 사는지** 밝히는 한 줄.
 *
 * ★왜 있나★ 화면에는 파라미터가 11칸 있는데, 그중 어느 칸도 **진입 시점**을 정하지
 * 않는다. 엔진(`alpha-backend/app/engine/backtester.py:248`)의 매수 신호는 고정이다:
 *
 *     buy_signal = (rsi[i] is not None and rsi[i] < 30) or
 *                  (ma20[i] is not None and price < ma20[i] * 0.97)
 *
 * 그리고 1차는 그 신호만 보고 산다 — 하락% 트리거는 `current_round == 0` 갈래에서
 * **건너뛴다**(`backtester.py:253`). `/api/backtest/run` 요청 body(`BacktestRequest`)에는
 * 진입 조건을 담는 필드가 **아예 없다** — 조건검색식·종가매수처럼 고객이 예약매매에
 * 걸어 둔 진입 조건은 이 백테스트에 실릴 자리가 없다.
 *
 * 그런데 화면은 결과를 '전략 성과' 로 그린다. 고객은 자기 전략의 승률로 읽는다(§178).
 * 숫자는 한 값도 바꾸지 않는다 — 무엇으로 산 숫자인지를 밝힐 뿐이다.
 */
export const ENTRY_SIGNAL_NOTE =
  '1차 매수 시점은 아래 칸이 아니라 엔진에 고정된 신호로 정해집니다 — ' +
  'RSI 30 미만이거나 종가가 20일 이동평균보다 3% 이상 낮은 날에 삽니다. ' +
  '예약매매에 걸어 둔 진입 조건(조건검색식·종가매수 등)은 이 백테스트에 반영되지 않습니다.'

/**
 * `dgap`(엔진의 `drop_rate`) 칸이 **무엇을 기준으로 재는지** 한 줄로 밝힌다.
 *
 * ★소스로 확인한 두 가지★
 *  ① 기준이 **평단가**다 — `price <= avg_price * (1 - drop_rate / 100)`
 *     (`backtester.py:253`). 실매매 엔진의 같은 이름 개념은 **직전 차수 진입가**
 *     기준이라(`app/services/strategy_engine.py:545` — `state.step_kprc * (1 + holdv/100)`)
 *     물타기가 붙을수록 둘의 발동 가격이 갈린다. 어느 쪽인지 화면이 말해야 한다.
 *  ② **1차에는 적용되지 않는다** — 같은 줄의 `current_round == 0` 이 먼저 참이 되어
 *     하락률을 아예 보지 않는다. 고객이 "5% 내려야 산다" 로 읽으면 틀린다.
 *
 * 값을 못 읽으면 빈 문자열(줄이 안 붙고 화면이 예전과 같다).
 */
export function dropTriggerNote(dropRate: number): string {
  if (!Number.isFinite(dropRate)) return ''
  const tail = ' 1차 매수에는 적용되지 않습니다.'
  if (dropRate < 0) {
    return '0 미만에서는 평단가보다 비싼 값에서도 다음 차수를 삽니다 — 하락을 기다리지 않습니다.' + tail
  }
  if (dropRate === 0) {
    return '평단가 이하로 내려가기만 하면 다음 차수를 삽니다 — 하락폭을 보지 않습니다.' + tail
  }
  const pct = Math.round(dropRate * 100) / 100
  return (
    `평단가보다 ${pct}% 이상 내려간 날에만 다음 차수를 삽니다` +
    `(직전 매수가가 아니라 평단가 기준입니다).` + tail
  )
}
