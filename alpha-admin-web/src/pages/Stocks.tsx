import { useNavigate } from 'react-router-dom'

/**
 * Stocks — 종목 관리 (bridge 연동 트레이딩 화면으로 리다이렉트)
 */
export default function Stocks() {
  const navigate = useNavigate()

  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white tracking-tight">종목 관리</h1>
        <p className="text-xs text-slate-500 mt-1">실시간 트레이딩 화면으로 종목 검색, 호가, 차트, 매매를 한 곳에서 관리</p>
      </div>

      <div className="rounded-xl bg-gradient-to-br from-navy-800 to-navy-850 border border-navy-700 shadow-card p-10 text-center relative overflow-hidden">
        {/* Glow accent */}
        <div className="absolute -top-20 -right-20 w-60 h-60 rounded-full opacity-20 blur-3xl bg-gradient-to-br from-alpha-red to-red-700" />
        <div className="absolute -bottom-20 -left-20 w-60 h-60 rounded-full opacity-15 blur-3xl bg-gradient-to-br from-blue-500 to-purple-600" />

        <div className="relative">
          <div className="w-20 h-20 mx-auto mb-5 rounded-2xl bg-gradient-to-br from-alpha-red to-red-700 flex items-center justify-center text-4xl shadow-glow-red">
            💹
          </div>
          <h2 className="text-xl font-bold text-white mb-2">실시간 트레이딩 화면</h2>
          <p className="text-sm text-slate-400 mb-6 leading-relaxed max-w-md mx-auto">
            키움 OCX 브리지와 연동된 실시간 화면에서
            <br />종목 검색·호가·차트·매매를 한 화면에서 관리하세요
          </p>
          <button
            onClick={() => navigate('/trading')}
            className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-alpha-red to-red-700 hover:shadow-glow-red text-white rounded-xl font-bold text-sm transition-all hover:scale-105 active:scale-95"
          >
            트레이딩 화면 열기
            <span>→</span>
          </button>

          {/* 빠른 통계 */}
          <div className="grid grid-cols-3 gap-4 mt-8 pt-6 border-t border-navy-700 max-w-md mx-auto">
            {[
              { label: '추적 종목', value: '120+', icon: '📊' },
              { label: '실시간 갱신', value: '1초', icon: '⚡' },
              { label: '동시 매매', value: '∞', icon: '🚀' },
            ].map((s) => (
              <div key={s.label}>
                <div className="text-lg mb-0.5">{s.icon}</div>
                <div className="text-base font-extrabold text-white">{s.value}</div>
                <div className="text-xxs text-slate-500 mt-0.5">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
