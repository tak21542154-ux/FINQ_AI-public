import { useEffect } from 'react'

interface Props {
  onClose: () => void
}

// '시스템 트레이딩이 뭔가요?' 도움말 모달 — 로그인 화면 ? 버튼에서 진입.
// 처음 접하는 사용자를 위한 쉬운 설명 + 시각적 카드 구성.
// 컴플라이언스: 수익 보장·자문·일임 표현 금지. 원금 손실 고지 포함.
export default function SystemTradingInfoModal({ onClose }: Props) {
  // ESC 로 닫기
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const steps = [
    { icon: '📋', title: '① 규칙을 정합니다', desc: '"어떤 조건에 사고, 어떤 조건에 팔지"를 미리 정해둡니다. 예: 5% 오르면 매도, 3% 내리면 추가 매수.' },
    { icon: '🖥️', title: '② 프로그램이 지켜봅니다', desc: '사람이 하루 종일 차트를 볼 수 없지만, 프로그램은 장중 내내 가격과 조건을 실시간으로 감시합니다.' },
    { icon: '⚡', title: '③ 조건이 맞으면 실행', desc: '정해둔 규칙에 도달하는 순간, 회원님 본인 계좌에서 주문이 실행됩니다. 감정 개입 없이 규칙 그대로.' },
    { icon: '📊', title: '④ 결과를 확인합니다', desc: '체결 내역·수익률·알림(텔레그램)을 통해 언제든 확인하고, 규칙은 언제든 수정·중지할 수 있습니다.' },
  ]

  const benefits = [
    { icon: '🧘', text: '감정 매매 차단 — 공포·욕심 대신 규칙' },
    { icon: '⏰', text: '24시간 감시 — 자리를 비워도 조건 감시' },
    { icon: '🎯', text: '일관성 — 같은 조건엔 언제나 같은 대응' },
    { icon: '🔒', text: '내 계좌에서 직접 — 자금을 맡기지 않음' },
  ]

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-navy-900 border border-navy-700 rounded-2xl p-8 shadow-2xl max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close */}
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 text-slate-500 hover:text-slate-300 transition-colors"
          aria-label="닫기"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        {/* Header */}
        <div className="text-center mb-6">
          <div className="w-14 h-14 bg-gradient-to-br from-alpha to-alpha-dark rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-alpha/25">
            <span className="text-2xl">💡</span>
          </div>
          <h2 className="text-lg font-bold text-bright">시스템 트레이딩이 뭔가요?</h2>
          <p className="text-xs text-slate-400 mt-2 leading-relaxed">
            <span className="text-alpha-400 font-semibold">미리 정해둔 매매 규칙</span>대로
            프로그램이 <span className="text-alpha-400 font-semibold">회원님 본인 계좌</span>에서
            주문을 실행해 주는 투자 방식입니다.
          </p>
        </div>

        {/* 4단계 카드 */}
        <div className="space-y-2.5 mb-6">
          {steps.map((s) => (
            <div key={s.title} className="flex gap-3 bg-navy-800/70 border border-navy-700 rounded-xl px-4 py-3">
              <span className="text-xl leading-none mt-0.5">{s.icon}</span>
              <div>
                <p className="text-sm font-bold text-slate-200">{s.title}</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* 장점 그리드 */}
        <p className="text-xs font-bold text-slate-300 mb-2">왜 시스템 트레이딩인가요?</p>
        <div className="grid grid-cols-2 gap-2 mb-6">
          {benefits.map((b) => (
            <div key={b.text} className="flex items-start gap-2 bg-alpha/5 border border-alpha/15 rounded-lg px-3 py-2.5">
              <span className="text-sm leading-none mt-0.5">{b.icon}</span>
              <span className="text-[0.6875rem] text-slate-300 leading-snug">{b.text}</span>
            </div>
          ))}
        </div>

        {/* 핀큐AI 차별점 */}
        <div className="bg-navy-800/70 border border-navy-700 rounded-xl px-4 py-3 mb-5">
          <p className="text-sm font-bold text-slate-200 mb-1.5">핀큐AI에서는</p>
          <ul className="text-xs text-slate-400 space-y-1 leading-relaxed">
            <li>· 조건검색식·차트 지표(MACD·RSI 등)로 <span className="text-slate-200">나만의 규칙</span>을 만들고</li>
            <li>· 분할매수·목표수익·손절 라인을 설정해 <span className="text-slate-200">자동 실행</span>하며</li>
            <li>· 모든 체결을 <span className="text-slate-200">텔레그램 알림</span>으로 받아볼 수 있습니다</li>
            <li>· 처음이라면 <span className="text-slate-200">모의투자</span>로 부담 없이 연습해 보세요</li>
          </ul>
        </div>

        {/* 원금손실 고지 (컴플라이언스) */}
        <p className="text-[0.625rem] text-slate-500 bg-navy-800/50 border border-navy-700 rounded-lg px-3 py-2 leading-relaxed">
          ⚠️ 본 서비스는 투자 자문·일임이 아니며, 모든 투자 판단과 책임은 회원 본인에게 있습니다.
          시스템 트레이딩도 원금 손실 가능성이 있으며, 과거 성과가 미래 수익을 보장하지 않습니다.
        </p>

        <button
          onClick={onClose}
          className="w-full mt-5 bg-alpha-500 hover:bg-alpha-600 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm"
        >
          이해했어요
        </button>
      </div>
    </div>
  )
}
