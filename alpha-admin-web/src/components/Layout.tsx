import { Outlet, NavLink, useLocation } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useHealth } from '../hooks/useHealth'
import TelegramModal from './TelegramModal'

interface NavItem {
  to: string
  icon: string
  label: string
  badge?: string
}

interface NavSection {
  section: string
  items: NavItem[]
}

const NAV: NavSection[] = [
  { section: '대시보드', items: [
    { to: '/', icon: '📊', label: '대시보드' },
  ]},
  { section: '회원', items: [
    { to: '/unified-members', icon: '🧑‍🤝‍🧑', label: '통합 회원관리 (4,630)' },
    { to: '/users', icon: '👤', label: '회원 관리 (백엔드)' },
    { to: '/members', icon: '👥', label: '회원 목록 (gnu)' },
    { to: '/member-system-trading', icon: '📈', label: '회원 모의투자/시스템트레이딩' },
    { to: '/trial', icon: '🎯', label: '무료체험 관리' },
    { to: '/license', icon: '🔑', label: '라이센스 관리' },
    { to: '/expiry', icon: '⏰', label: '만료 관리' },
    { to: '/churn-risk', icon: '⚠️', label: '이탈 위험 + Funnel' },
    { to: '/crm', icon: '🎛️', label: '통합 CRM' },
  ]},
  { section: '운영', items: [
    { to: '/stocks', icon: '📋', label: '종목 관리' },
    { to: '/strategy-image', icon: '🖼️', label: '전략종목 이미지 업로드' },
    { to: '/strategies', icon: '⚙️', label: '전략 관리' },
    { to: '/coin', icon: '🪙', label: '코인 시스템 트레이딩' },
    { to: '/instances', icon: '🌐', label: '운영 인스턴스 (v9)' },
    { to: '/sniper', icon: '🚀', label: 'WILD_SNIPER 봇' },
    { to: '/scheduled', icon: '📅', label: '예약 매매 (시스템트레이딩)' },
    { to: '/platform-halt', icon: '🛑', label: '플랫폼 긴급정지 (킬스위치)' },
    { to: '/v10/asset-classes', icon: '🌐', label: '자산군 통합 (5종)' },
    { to: '/v10/mock-trading', icon: '📈', label: '모의투자 매매 (키움)' },
    { to: '/v10/backtest', icon: '🔬', label: '예약매매 미리보기' },
    { to: '/v10/risk', icon: '🛑', label: '리스크 모니터' },
    { to: '/v10/activity', icon: '📈', label: '사용자 행동 분석' },
    { to: '/v10/audit-actions', icon: '🛡', label: '관리자 감사' },
    { to: '/v11/activation', icon: '🚀', label: '활성화 Funnel (v11)' },
    { to: '/v13/license-reminders', icon: '🔔', label: '라이선스 만료 알림 (v13)' },
    { to: '/v14/live-price-health', icon: '📡', label: '시세 캐시 헬스 (v14)' },
    { to: '/broker', icon: '🏦', label: '증권사 모니터' },
    { to: '/trade', icon: '📈', label: '실시간 거래' },
    { to: '/orders', icon: '📑', label: '주문 관리' },
    { to: '/trading', icon: '💹', label: '트레이딩' },
  ]},
  { section: '분석', items: [
    { to: '/profit', icon: '💰', label: '수익 통계' },
    { to: '/analytics', icon: '📉', label: '접속 분석' },
    { to: '/traffic', icon: '🌐', label: '트래픽·유입경로' },
    { to: '/rule-interest', icon: '🧩', label: '규칙 빌더 관심도' },
    { to: '/market-overview', icon: '📊', label: '시장 개요' },
  ]},
  { section: 'AI 통합 (v9.2)', items: [
    { to: '/autoresearch', icon: '🔬', label: 'AI 매매 연구' },
    { to: '/paper-trading', icon: '📈', label: '실전 모의투자' },
    { to: '/venues', icon: '🏛', label: '거래소 (KRX+NXT)' },
    { to: '/kis-broker', icon: '🔌', label: 'KIS 실거래 게이트' },
    { to: '/broker-sessions', icon: '🔐', label: '브로커 세션 모니터' },
    { to: '/live-prices', icon: '📡', label: '실시간 시세 캐시' },
    { to: '/audit-log', icon: '📋', label: '실주문 감사 로그' },
    { to: '/access-logs', icon: '🔐', label: '접속 로그' },
    { to: '/trade-logs', icon: '📒', label: '매매 로그' },
  ]},
  { section: '고객 상담', items: [
    { to: '/cs', icon: '💬', label: '통합 CS' },
    // 앱 안 게시판(오류신고·건의). 고객은 앱에서 쓰고, 답은 여기서 단다.
    { to: '/support', icon: '🛟', label: '오류신고·건의 (앱)' },
  ]},
  { section: '관리', items: [
    { to: '/ai-team', icon: '🛡️', label: 'AI팀' },
    { to: '/notifications', icon: '🔔', label: '알림 관리' },
    { to: '/notices', icon: '📢', label: '공지사항' },
    { to: '/settings', icon: '🔧', label: '시스템 설정' },
  ]},
  { section: '홈페이지 관리', items: [
    { to: '/hp/members', icon: '🌐', label: '홈페이지 회원' },
    { to: '/hp/content', icon: '📝', label: '콘텐츠 관리' },
    { to: '/hp/inquiry', icon: '📬', label: '체험신청 관리' },
    { to: '/hp/stats', icon: '📊', label: '홈페이지 통계' },
  ]},
  { section: '소셜 트레이딩', items: [
    { to: '/social', icon: '👥', label: '소셜 트레이딩' },
    { to: '/chat', icon: '💬', label: '실시간 채팅' },
    { to: '/ai-recommend', icon: '🤖', label: 'AI 추천' },
    { to: '/ai-news', icon: '📰', label: 'AI 트레이딩 뉴스' },
  ]},
]

function Topbar() {
  const location = useLocation()
  const logout = useAuthStore((s) => s.logout)
  const user = useAuthStore((s) => s.user) as { username?: string; full_name?: string } | null
  const { status: backendStatus } = useHealth()
  const [now, setNow] = useState(new Date())
  const [telegramOpen, setTelegramOpen] = useState(false)

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  // 현재 경로의 NAV 라벨 찾기
  const currentLabel = (() => {
    for (const section of NAV) {
      for (const item of section.items) {
        if (item.to === '/' && location.pathname === '/') return item.label
        if (item.to !== '/' && location.pathname.startsWith(item.to)) return item.label
      }
    }
    return '대시보드'
  })()

  return (
    <header className="h-14 bg-gradient-to-r from-navy-850 to-navy-800 border-b border-navy-700 flex items-center justify-between px-6 flex-shrink-0 relative">
      <div className="flex items-center gap-4">
        <h1 className="text-base font-bold tracking-tight">
          <span className="text-slate-400 font-normal">α / </span>
          <span className="text-white">{currentLabel}</span>
        </h1>
      </div>
      <div className="flex items-center gap-5">
        {/* Live clock */}
        <div className="text-xxs text-slate-500 font-mono tabular-nums hidden md:block">
          {now.toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'medium' })}
        </div>
        {/* Status pill — 실제 /api/health 폴링 기반 실시간 연결상태 */}
        {(() => {
          const cfg = {
            online:   { dot: 'status-dot--online',   text: 'text-profit', box: 'bg-profit/10 border-profit/30', label: '백엔드 연결됨' },
            offline:  { dot: 'status-dot--offline',  text: 'text-loss',   box: 'bg-loss/10 border-loss/30',     label: '백엔드 연결 끊김' },
            checking: { dot: 'status-dot--degraded', text: 'text-amber-400', box: 'bg-amber-500/10 border-amber-500/30', label: '연결 확인 중…' },
          }[backendStatus]
          return (
            <div className={`flex items-center gap-1.5 border rounded-full px-2.5 py-1 ${cfg.box}`}>
              <span className={`status-dot ${cfg.dot}`}></span>
              <span className={`text-xxs font-medium ${cfg.text}`}>{cfg.label}</span>
            </div>
          )
        })()}
        {/* Telegram quick access */}
        <button
          onClick={() => setTelegramOpen(true)}
          title="Telegram 알림 설정"
          className="flex items-center gap-1.5 bg-navy-800 hover:bg-navy-700 border border-navy-700 rounded-full px-2.5 py-1 transition"
        >
          <span className="text-sm">✈️</span>
          <span className="text-xxs font-medium text-slate-300">Telegram</span>
        </button>
        <TelegramModal open={telegramOpen} onClose={() => setTelegramOpen(false)} />
        {/* User menu */}
        <div className="flex items-center gap-2.5 pl-4 border-l border-navy-700">
          <div className="text-right hidden md:block">
            <div className="text-xs font-medium text-slate-200">{user?.full_name || user?.username || '관리자'}</div>
            <button onClick={logout} className="text-xxs text-slate-500 hover:text-loss transition">로그아웃</button>
          </div>
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-alpha-red to-red-700 flex items-center justify-center text-sm font-bold text-white shadow-glow-red">
            {(user?.username || 'A')[0].toUpperCase()}
          </div>
        </div>
      </div>
    </header>
  )
}

export default function Layout() {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    return localStorage.getItem('alpha_admin_sidebar_collapsed') === '1'
  })

  useEffect(() => {
    localStorage.setItem('alpha_admin_sidebar_collapsed', collapsed ? '1' : '0')
  }, [collapsed])

  return (
    <div className="flex h-screen bg-navy-950 text-slate-100">
      {/* Sidebar */}
      <aside
        className={`${collapsed ? 'w-16' : 'w-60'} bg-gradient-to-b from-navy-850 via-navy-900 to-navy-950 border-r border-navy-700 flex flex-col transition-all duration-200 flex-shrink-0`}
      >
        {/* Brand */}
        <div className="h-14 flex items-center justify-between px-4 border-b border-navy-700 flex-shrink-0">
          <div className="flex items-center gap-2 overflow-hidden">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-alpha-red to-red-700 shadow-glow-red flex items-center justify-center flex-shrink-0">
              <span className="text-white text-base font-bold">α</span>
            </div>
            {!collapsed && (
              <div className="overflow-hidden">
                <div className="text-sm font-bold text-white whitespace-nowrap">알파시스템</div>
                <div className="text-xxs text-slate-500 whitespace-nowrap">Admin Console</div>
              </div>
            )}
          </div>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="text-slate-500 hover:text-slate-200 text-xs flex-shrink-0"
            title={collapsed ? '펼치기' : '접기'}
          >
            {collapsed ? '»' : '«'}
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-3 px-2">
          {NAV.map((section) => (
            <div key={section.section} className="mb-3">
              {!collapsed && (
                <div className="px-3 py-1.5 text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                  {section.section}
                </div>
              )}
              <div className="space-y-0.5">
                {section.items.map((n) => (
                  <NavLink
                    key={n.to}
                    to={n.to}
                    end={n.to === '/'}
                    title={collapsed ? n.label : undefined}
                    className={({ isActive }) =>
                      `relative flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all
                       ${isActive
                          ? 'bg-gradient-to-r from-alpha-red/25 to-transparent text-white border-l-2 border-alpha-red shadow-glow-red'
                          : 'text-slate-400 hover:bg-navy-800 hover:text-white'}
                       ${collapsed ? 'justify-center' : ''}`
                    }
                  >
                    <span className="text-base flex-shrink-0">{n.icon}</span>
                    {!collapsed && <span className="truncate">{n.label}</span>}
                    {!collapsed && n.badge && (
                      <span className="ml-auto bg-alpha-red/30 text-alpha-red text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                        {n.badge}
                      </span>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className={`px-4 py-3 border-t border-navy-700 text-xxs text-slate-600 flex-shrink-0 ${collapsed ? 'text-center' : ''}`}>
          {collapsed ? (
            <span title="v2.0.0">v2</span>
          ) : (
            <>
              <div className="flex items-center justify-between mb-1">
                <span>v2.0.0</span>
                <span className="status-dot status-dot--online"></span>
              </div>
              <div>© 2026 Alpha System</div>
            </>
          )}
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <Topbar />
        <main className="flex-1 overflow-auto bg-navy-950 relative">
          {/* Subtle background pattern */}
          <div
            className="absolute inset-0 pointer-events-none opacity-30"
            style={{
              backgroundImage: 'radial-gradient(circle at 20% 0%, rgba(99,102,241,0.06) 0%, transparent 60%), radial-gradient(circle at 80% 100%, rgba(99,102,241,0.04) 0%, transparent 60%)',
            }}
          />
          <div className="relative">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
