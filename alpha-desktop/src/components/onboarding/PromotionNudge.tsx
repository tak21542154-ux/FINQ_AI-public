/**
 * PromotionNudge — 모의→실계좌 승격 넛지 배너 (Phase B2)
 *
 * 백엔드가 promotion.eligible=true 를 줄 때만 노출. "모의 성과가 좋습니다 — 실계좌 연동을
 * 검토해보세요" 톤으로 사실 통계(모의 승률 등)만 제시하고, 실계좌 연동 화면으로 유도한다.
 *
 * ⚠️ 컴플라이언스: 수익보장·투자자문·일임·권유/추천 문구 금지. '자동매매' 금지(→시스템
 *   트레이딩). 넛지는 '사실 통계 제시 + 검토 제안' 수준을 넘지 않는다.
 * ⚠️ 정직 원칙(§178): win_rate 등 수치는 백엔드 응답 그대로. eligible=false 면 렌더 안 함.
 *
 * dismiss: 닫으면 약 하루(24h) 동안 다시 뜨지 않게 localStorage 에 만료 시각을 저장.
 */
import { useState } from 'react'
import { useOnboarding } from '../../hooks/useOnboarding'
import { useLayoutStore } from '../../store/useLayoutStore'
import { useAppStore } from '../../store/useAppStore'

const DISMISS_KEY = 'finq:promoNudgeDismissedUntil'
const DISMISS_MS = 24 * 60 * 60 * 1000 // 약 하루

// 닫은 뒤 24h 이내인지 검사 (localStorage 접근 실패 시 안전하게 false).
function isDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY)
    if (!raw) return false
    const until = Number(raw)
    return Number.isFinite(until) && Date.now() < until
  } catch {
    return false
  }
}

// 승률 표기 정규화 — 백엔드가 0~1(비율) 또는 0~100(%) 어느 쪽으로 주든 % 로 표기.
function formatWinRate(v: number): string {
  const pct = v <= 1 ? v * 100 : v
  return `${pct.toFixed(1)}%`
}

export default function PromotionNudge() {
  const { data } = useOnboarding()
  const setMainTab = useLayoutStore((s) => s.setMainTab)
  const setShowPaymentModal = useAppStore((s) => s.setShowPaymentModal)
  const [dismissed, setDismissed] = useState<boolean>(isDismissed)

  const promotion = data?.promotion
  // 자격 없음 / 데이터 없음 / 닫힌 상태면 렌더하지 않음
  if (!promotion?.eligible || dismissed) return null

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_MS))
    } catch {
      // localStorage 불가 환경 — 이번 세션 동안만 숨김
    }
    setDismissed(true)
  }

  // 실계좌 연동 화면으로 유도 — 실시간 매매 탭 + 증권사 추가/연동 모달.
  const goLinkRealAccount = () => {
    setMainTab('trading')
    setShowPaymentModal(true)
  }

  return (
    <section
      className="mx-3 mt-3 panel p-4 border-alpha-500/40 bg-alpha-500/[0.06]"
      aria-label="실계좌 연동 검토 안내"
    >
      <div className="flex items-start gap-3">
        <span className="text-lg leading-none mt-0.5" aria-hidden>📈</span>

        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold text-slate-100">
            모의 성과가 좋습니다 — 실계좌 연동을 검토해 보세요
          </div>

          {/* 사실 통계만 제시 (권유/보장 아님) */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
            {promotion.win_rate != null && (
              <span>
                모의 승률{' '}
                <span className="font-mono font-semibold text-slate-100">
                  {formatWinRate(promotion.win_rate)}
                </span>
              </span>
            )}
            {promotion.reason && (
              <span className="text-slate-400">{promotion.reason}</span>
            )}
          </div>

          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={goLinkRealAccount}
              className="text-xxs text-white bg-alpha-500 hover:bg-alpha-dark border border-alpha-500 rounded px-3 py-1.5 font-medium transition-colors"
            >
              실계좌 연동 화면으로
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="text-xxs text-slate-400 hover:text-slate-200 rounded px-2.5 py-1.5 transition-colors"
            >
              나중에
            </button>
          </div>

          {/* 컴플라이언스 고지 — 사실 통계이며 수익보장/자문이 아님을 명시 */}
          <div className="mt-3 pt-2 text-xxs text-slate-500 border-t border-navy-800 leading-relaxed">
            ※ 과거 모의 성과 통계이며, 향후 수익을 보장하지 않습니다. 투자 판단·주문은 본인 책임입니다.
          </div>
        </div>

        {/* 닫기(X) */}
        <button
          type="button"
          onClick={dismiss}
          title="닫기 (하루 동안 표시 안 함)"
          aria-label="배너 닫기"
          className="shrink-0 w-6 h-6 flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-navy-700 rounded transition-colors"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5">
            <line x1="1" y1="1" x2="9" y2="9" />
            <line x1="9" y1="1" x2="1" y2="9" />
          </svg>
        </button>
      </div>
    </section>
  )
}
