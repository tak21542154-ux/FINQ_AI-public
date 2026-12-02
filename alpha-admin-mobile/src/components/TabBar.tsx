import { useNavigate, useLocation } from 'react-router-dom'

const tabs = [
  { path: '/', icon: '🏠', label: '홈' },
  { path: '/customers', icon: '👥', label: '고객' },
  { path: '/licenses', icon: '🔑', label: '라이센스' },
  { path: '/trials', icon: '🎯', label: '체험' },
  { path: '/revenue', icon: '💰', label: '매출' },
]

export default function TabBar() {
  const navigate = useNavigate()
  const location = useLocation()

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-gray-200 flex justify-around items-center h-16 pb-safe">
      {tabs.map((tab) => {
        const active = tab.path === '/'
          ? location.pathname === '/'
          : location.pathname.startsWith(tab.path)
        return (
          <button
            key={tab.path}
            onClick={() => navigate(tab.path)}
            className={`flex flex-col items-center gap-0.5 px-2 py-1 transition-colors ${
              active ? 'text-alpha-red' : 'text-alpha-muted'
            }`}
          >
            <span className="text-xl">{tab.icon}</span>
            <span className="text-[10px] font-medium">{tab.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
