/**
 * OnboardingChecklist — 7일 온보딩 체크리스트 카드 (Phase B1)
 *
 * 로그인 후 대시보드 상단에 5단계(전략 생성 → 모의 체결 → 텔레그램 알림 연동 →
 * 커뮤니티 참여 → 실계좌 연동)의 완료/미완료를 보여주고, 미완료 단계는 해당 화면으로
 * 이동하는 버튼을 제공한다. 완료율 진행바 + 무료체험 남은 일수를 노출.
 *
 * ⚠️ 정직 원칙(§178): completed_count·trial_days_left 등 모든 수치는 백엔드 응답 그대로.
 *   백엔드 미가동/오류/미인증 시엔 카드를 렌더하지 않는다(가짜 완료 상태 금지).
 * ⚠️ 컴플라이언스: '자동매매' 금지(→'시스템 트레이딩'). 수익보장·자문·권유 문구 없음.
 */
import { useState } from 'react'
import { useOnboarding } from '../../hooks/useOnboarding'
import { useLayoutStore } from '../../store/useLayoutStore'
import { useAppStore } from '../../store/useAppStore'
import type { OnboardingSteps } from '../../api/backend'
import {
  TELEGRAM_STEP_DESC,
  TELEGRAM_STEP_CTA,
  COMMUNITY_STEP_DESC,
} from '../../lib/onboardingStepGuide'

interface StepDef {
  key: keyof OnboardingSteps
  label: string
  desc: string      // 미완료 시 안내 문구
  cta: string       // 이동 버튼 라벨
}

// 요구된 순서: 전략 생성 → 모의 체결 → 텔레그램 알림 연동 → 커뮤니티 참여 → 실계좌 연동
const STEP_DEFS: StepDef[] = [
  { key: 'strategy_created',    label: '전략 생성',        desc: '나만의 매매 전략을 만들어 보세요.',                    cta: '전략 만들기' },
  { key: 'mock_executed',       label: '모의 체결',        desc: '모의투자로 전략을 한 번 체결해 보세요.',                cta: '모의투자로 이동' },
  // ★안내는 «화면에 실재하는 이름»만 가리킨다(조각 ᵈʳᵛ-n²)★ 종전에는 「상단
  //   타이틀바의 ✈ Telegram 버튼」이라고 했는데 그 이름의 버튼이 PC 에 0곳이었다.
  { key: 'telegram_linked',     label: '텔레그램 알림 연동', desc: TELEGRAM_STEP_DESC, cta: TELEGRAM_STEP_CTA },
  { key: 'community_engaged',   label: '커뮤니티 참여',     desc: COMMUNITY_STEP_DESC,                          cta: '커뮤니티로 이동' },
  { key: 'real_account_linked', label: '실계좌 연동',       desc: '증권사 실계좌를 연동해 시스템 트레이딩을 운용하세요.',    cta: '실계좌 연동' },
]

export default function OnboardingChecklist() {
  const { data, loading } = useOnboarding()
  const setMainTab = useLayoutStore((s) => s.setMainTab)
  const setShowPaymentModal = useAppStore((s) => s.setShowPaymentModal)
  const setShowMyPage = useAppStore((s) => s.setShowMyPage)
  // #21: 기본 접힘(드롭다운) — 공간 절약. '펼치기'를 눌러야 단계 목록이 열린다.
  const [open, setOpen] = useState(false)

  // 미완료 단계 → 해당 화면으로 이동. 실제 존재하는 탭 id 만 사용한다.
  //   - 전략 생성:   'strategy' 탭
  //   - 모의 체결:   'trading' 탭(실시간 매매)
  //   - 알림 연동:   마이페이지 창을 «실제로 연다» (조각 ᵈʳᵛ-n²). 종전에는 'trading'
  //                   탭으로만 가서, [연동 위치로 이동] 이 연동 위치로 가지 않았다.
  //   - 커뮤니티:    'trading' 탭 (💬 커뮤니티 버튼이 이 탭에서 노출)
  //   - 실계좌 연동: 'trading' 탭 + 증권사 추가 결제/연동 모달(PaymentModal) 오픈
  const goToStep = (key: keyof OnboardingSteps) => {
    switch (key) {
      case 'strategy_created':
        setMainTab('strategy')
        break
      case 'telegram_linked':
        // 타이틀바 [👤 마이페이지] 를 누른 것과 같다 — 그 안에 [✈ 텔레그램 알림 설정] 이 있다.
        setShowMyPage(true)
        break
      case 'real_account_linked':
        setMainTab('trading')
        setShowPaymentModal(true)
        break
      default:
        // mock_executed / community_engaged
        setMainTab('trading')
        break
    }
  }

  // 로딩 중 — 스켈레톤(가짜 데이터 대신 자리표시자)
  if (loading && !data) {
    return (
      <div className="mx-3 mt-3 panel p-4 animate-pulse" aria-hidden>
        <div className="h-4 w-40 bg-navy-700 rounded mb-3" />
        <div className="h-2 w-full bg-navy-800 rounded mb-4" />
        <div className="space-y-2">
          <div className="h-8 bg-navy-800 rounded" />
          <div className="h-8 bg-navy-800 rounded" />
          <div className="h-8 bg-navy-800 rounded" />
        </div>
      </div>
    )
  }

  // 데이터 없음(미인증/오류/백엔드 미가동) → 조용히 숨김
  if (!data) return null

  const { steps, completed_count, total, trial_days_left } = data
  // 모든 단계 완료 시 카드 숨김(온보딩 종료 — 대시보드 정리)
  if (completed_count >= total) return null
  // #21: 마지막 단계(실계좌 연동)까지 완료하면 튜토리얼 종료로 보고 위젯 제거.
  if (steps.real_account_linked) return null

  const pct = total > 0 ? Math.round((completed_count / total) * 100) : 0

  return (
    <section
      className="mx-3 mt-3 panel p-4"
      aria-label="7일 온보딩 체크리스트"
    >
      {/* 헤더 — 클릭 시 접기/펼치기(#21). 제목 + 진행 카운트 + 무료체험 남은 일수 */}
      <div className={`flex items-center justify-between gap-2 flex-wrap ${open ? 'mb-2' : 'mb-0'}`}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-2 min-w-0 text-left"
          aria-expanded={open}
          title={open ? '접기' : '펼치기'}
        >
          <span className="text-slate-400 text-xs shrink-0">{open ? '▾' : '▸'}</span>
          <span className="text-sm font-bold text-slate-100">🚀 7일 온보딩 체크리스트</span>
          <span className="text-xxs text-slate-400 font-mono">{completed_count}/{total} 완료</span>
          {!open && <span className="text-xxs text-alpha-300">펼치기</span>}
        </button>
        {trial_days_left != null && (
          <span
            className={`text-xxs font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${
              trial_days_left <= 0
                ? 'bg-loss/15 text-loss border-loss/40'
                : trial_days_left <= 3
                  ? 'bg-warn/10 text-warn border-warn/30'
                  : 'bg-alpha-500/10 text-alpha-300 border-alpha-500/30'
            }`}
            title="무료체험 남은 기간"
          >
            {trial_days_left <= 0 ? '무료체험 종료' : `무료체험 D-${trial_days_left}`}
          </span>
        )}
      </div>

      {open && (<>
      {/* 진행바 — 브랜드 크림슨(=수익/손실 데이터 색과 구분). 접근성: role=progressbar */}
      <div
        className="h-2 w-full bg-navy-800 rounded-full overflow-hidden mb-4"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`온보딩 진행률 ${pct}%`}
      >
        <div
          className="h-full bg-alpha-500 rounded-full transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* 단계 목록 */}
      <ul className="space-y-1.5">
        {STEP_DEFS.map((step, idx) => {
          const done = steps[step.key]
          return (
            <li
              key={step.key}
              className={`flex items-center gap-3 rounded-lg px-2.5 py-2 border ${
                done ? 'border-navy-800 bg-navy-800/30' : 'border-navy-700 bg-navy-800/60'
              }`}
            >
              {/* 완료/미완료 표시 */}
              <span
                className={`shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-xxs font-bold border ${
                  done
                    ? 'bg-success/20 text-success border-success/40'
                    : 'bg-navy-900 text-slate-500 border-navy-600'
                }`}
                aria-hidden
              >
                {done ? '✓' : idx + 1}
              </span>

              {/* 라벨 + 안내 */}
              <div className="min-w-0 flex-1">
                <div className={`text-xs font-medium ${done ? 'text-slate-400 line-through' : 'text-slate-100'}`}>
                  {step.label}
                </div>
                {!done && (
                  <div className="text-xxs text-slate-500 mt-0.5 leading-relaxed">{step.desc}</div>
                )}
              </div>

              {/* 상태 텍스트 / 이동 버튼 */}
              {done ? (
                <span className="shrink-0 text-xxs text-success font-medium">완료</span>
              ) : (
                <button
                  type="button"
                  onClick={() => goToStep(step.key)}
                  className="shrink-0 text-xxs text-alpha-300 hover:text-white hover:bg-alpha-500 border border-alpha-500/40 hover:border-alpha-500 rounded px-2.5 py-1 transition-colors"
                  aria-label={`${step.label} — ${step.cta}`}
                >
                  {step.cta}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      </>)}
    </section>
  )
}
