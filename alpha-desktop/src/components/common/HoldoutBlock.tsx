/**
 * HoldoutBlock — 「앞 구간 / 뒤 구간」 한 덩어리.
 *
 * 위 요약 카드는 전 구간을 뭉친 값이라 **'표본 안' 만** 보여 준다. 기준값을 만지다 보면
 * 과거에만 맞는 규칙이 나오는데, 잘 나온 결과일수록 화면에 의심할 근거가 없었다.
 *
 * ★왜 컴포넌트로 뽑았나★ 이 그림을 쓰는 화면이 둘이 됐다 —
 * 매매화면 백테스트(`BacktestModal`)와 트레이닝 시스템(`TrainingSystem`).
 * 두 벌로 두면 같은 제품의 두 화면이 조용히 갈린다(잣대·문구는 `backtestHoldout`
 * 한 벌 그대로인데 **그리는 쪽만** 갈리면 고객은 같은 값을 다르게 읽는다).
 *
 * §178 — 못 가른 회에는 **가른 척하지 않는다.** 사유가 있으면 사유만 내고,
 * 사유조차 없으면(거래 0건 등) 아무것도 그리지 않는다.
 */
import type { HoldoutState } from '../../lib/backtestHoldout'
import { HOLDOUT_SCOPE_NOTE } from '../../lib/backtestHoldout'

export default function HoldoutBlock({ state }: { state: HoldoutState | null | undefined }) {
  if (!state) return null
  if (state.kind === 'ok' && state.front && state.back) {
    return (
      <div className="bg-navy-800 rounded-xl p-4 space-y-2 finq-holdout-cq">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xxs text-slate-400 font-semibold">앞 구간 / 뒤 구간</span>
          {state.splitDate && (
            <span className="text-xxs text-slate-500 font-mono">{state.splitDate} 에서 자름</span>
          )}
        </div>
        {/* ★좁고 큰글씨면 2열이 1열로 내려간다 — `index.css` 의 `finq-holdout-cq` 참고★
            트레이닝 시스템을 `ToolWindow` 최소폭까지 끌어 쓰고 큰글씨(145%·160%)를 켜면
            칸이 69~78px 이 되는데, `-100.00%`·`-1234.56%` 는 안에 줄바꿈 자리가 0개라
            접지 못하고 ★칸 밖으로 샜다★(실측 6~35px) — 앞 구간 숫자가 뒤 구간 상자로
            들어가 ⟪어느 구간의 값인지⟫ 를 고를 수 없었다. 기준은 창 폭이 아니라 이
            상자가 받은 폭이고 단위가 `rem` 이라 배율과 함께 커진다. */}
        <div className="grid grid-cols-2 gap-2 finq-holdout-grid">
          {[state.front, state.back].map((seg) => (
            <div key={seg.label} className="rounded-md bg-navy-900 border border-navy-700 px-2 py-1.5">
              <div className="text-xxs text-slate-500">{seg.label} · {seg.tradeCount}건</div>
              <div className={`text-sm font-mono ${seg.winRatePct === null ? 'text-slate-500' : 'text-slate-200'}`}>
                {/* 거래 0건이면 승률은 0% 가 아니라 잴 수 없는 값이다(§178) */}
                {seg.winRatePct === null ? '-' : `${seg.winRatePct}%`}
              </div>
              {/* ★이름표와 그 숫자는 한 줄에 둔다 — `index.css` 의 `finq-holdout-grid` 참고★
                  좁은 칸에서 「평균」/「-12.34%」 로 줄이 갈리면 그 수가 ⟪아래 이름표⟫
                  와 나란히 앉아 어느 수가 무엇인지 고를 수 없었다(실측 16행). */}
              <div className="text-xxs text-slate-500 whitespace-nowrap">
                평균 {seg.avgReturnPct === null ? '-' : `${seg.avgReturnPct > 0 ? '+' : ''}${seg.avgReturnPct}%`}
              </div>
              {/* 누적 — 승률·평균이 못 보여 주는 것을 보여 준다(미리보기 모달과 같은 잣대). */}
              <div
                className={`text-xxs font-mono whitespace-nowrap ${
                  seg.cumReturnPct === null
                    ? 'text-slate-500'
                    : seg.cumReturnPct > 0
                      ? 'text-profit'
                      : seg.cumReturnPct < 0
                        ? 'text-loss'
                        : 'text-slate-300'
                }`}
              >
                누적 {seg.cumReturnPct === null ? '-' : `${seg.cumReturnPct > 0 ? '+' : ''}${seg.cumReturnPct.toFixed(2)}%`}
              </div>
              {/* ★낙폭·샤프 — 이 두 칸은 백엔드가 자산곡선에서 잰 값이다★
                  승률·평균·누적이 못 보여 주는 것을 보여 준다. 뒤 구간에서
                  낙폭만 깊어지는 규칙은 승률·누적이 멀쩡해도 고객이 못 버틴다.
                  못 받은 회(구버전 백엔드·못 가른 회)에는 ★0픽셀★ 이다(§178). */}
              {(seg.mddPct !== null || seg.sharpe !== null) && (
                <div className="text-xxs text-slate-500 font-mono">
                  {/* 쌍 둘이 각자 안 갈라진다 — 줄바꿈은 ⟪· 앞뒤⟫ 에서만 일어난다. */}
                  <span className="whitespace-nowrap">
                    낙폭 {seg.mddPct === null ? '-' : `-${seg.mddPct.toFixed(2)}%`}
                  </span>
                  {' · '}
                  <span className="whitespace-nowrap">
                    샤프 {seg.sharpe === null ? '-' : seg.sharpe.toFixed(2)}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
        {state.note && (
          <div className="text-xxs text-amber-300/80 leading-relaxed">{state.note}</div>
        )}
        {state.returnNote && (
          <div className="text-xxs text-amber-300/80 leading-relaxed">{state.returnNote}</div>
        )}
        {/* ★낙폭 한 문장 — 숫자 두 칸의 뺄셈을 화면이 대신 한다★ 승률(`note`)·
            누적(`returnNote`)은 그 뺄셈을 이미 해 주는데 낙폭만 0곳이었다. 백엔드가
            곡선을 안 준 회·한쪽 표본이 작은 회·문턱 아래인 회는 ★0픽셀★ 이다(§178). */}
        {state.mddNote && (
          <div className="text-xxs text-amber-300/80 leading-relaxed">{state.mddNote}</div>
        )}
        {/* ★샤프 한 문장 — 네 칸 가운데 마지막까지 ⟪뺄셈이 0곳⟫ 이던 자리다★ 승률
            (`note`)·누적(`returnNote`)·낙폭(`mddNote`)은 두 칸의 뺄셈을 화면이 대신
            하는데 샤프는 ⟪앞 0.81 · 뒤 -0.44⟫ 가 나란히 서 있을 뿐이었다. ★부호가
            뒤집힌 회만★ 말한다 — 크기 문턱은 운영 분포를 세기 전엔 근거가 0건이다.
            곡선을 안 준 회·한쪽 표본이 작은 회·부호가 같은 회는 ★0픽셀★ 이다(§178). */}
        {state.sharpeNote && (
          <div className="text-xxs text-amber-300/80 leading-relaxed">{state.sharpeNote}</div>
        )}
        <div className="text-xxs text-slate-500 leading-relaxed">{HOLDOUT_SCOPE_NOTE}</div>
      </div>
    )
  }
  // 못 가른 회에는 사유만 낸다 — 가른 척하지 않는다(§178).
  return state.note ? (
    <div className="text-xxs text-slate-500 leading-relaxed">{state.note}</div>
  ) : null
}
