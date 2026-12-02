import React from 'react';

type Page = 'dashboard' | 'members' | 'stocks' | 'strategies' | 'orders' | 'profits' | 'settings' | 'notices' | 'push' | 'access-log' | 'visitor-stats' | 'ai-news';

interface SidebarProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
  isOpen: boolean;
  onToggle: () => void;
}

const navItems = [
  { id: 'dashboard' as Page, label: '대시보드', icon: '📊' },
  { id: 'members' as Page, label: '회원관리', icon: '👥' },
  { id: 'stocks' as Page, label: '종목관리', icon: '📈' },
  { id: 'strategies' as Page, label: '전략관리', icon: '🎯' },
  { id: 'orders' as Page, label: '주문관리', icon: '📋' },
  { id: 'profits' as Page, label: '수익분석', icon: '💰' },
  { id: 'ai-news' as Page, label: 'AI 트레이딩 뉴스', icon: '📰' },
  { id: 'push' as Page, label: '푸시메시지', icon: '🔔' },
  { id: 'notices' as Page, label: '공지사항', icon: '📢' },
  { id: 'access-log' as Page, label: '접속로그', icon: '🔍' },
  { id: 'visitor-stats' as Page, label: '접속자수', icon: '📉' },
  { id: 'settings' as Page, label: '시스템설정', icon: '⚙️' },
];

export default function Sidebar({ currentPage, onNavigate, isOpen, onToggle }: SidebarProps) {
  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/50 lg:hidden"
          onClick={onToggle}
        />
      )}

      {/* Sidebar */}
      <aside
        style={{
          width: isOpen ? '240px' : '0',
          minWidth: isOpen ? '240px' : '0',
          backgroundColor: '#0d1b2e',
          borderRight: '1px solid #1e2d45',
          transition: 'all 0.3s ease',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          height: '100vh',
          position: 'sticky',
          top: 0,
          zIndex: 30,
          flexShrink: 0,
        }}
        className="lg:relative fixed"
      >
        {/* Logo */}
        <div style={{
          padding: '20px 16px',
          borderBottom: '1px solid #1e2d45',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          flexShrink: 0,
        }}>
          <div style={{
            width: '36px',
            height: '36px',
            background: 'linear-gradient(135deg, #FF231F, #cc1b18)',
            borderRadius: '10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '18px',
            fontWeight: 'bold',
            color: 'white',
            flexShrink: 0,
          }}>α</div>
          <div style={{ whiteSpace: 'nowrap' }}>
            <div style={{ fontSize: '15px', fontWeight: '700', color: '#e2e8f0' }}>알파시스템</div>
            <div style={{ fontSize: '11px', color: '#64748b' }}>관리자 패널</div>
          </div>
        </div>

        {/* Navigation */}
        <nav style={{ flex: 1, overflowY: 'auto', padding: '12px 8px' }}>
          <div style={{ fontSize: '11px', color: '#475569', padding: '8px 8px 4px', fontWeight: '600', letterSpacing: '0.08em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
            메인 메뉴
          </div>
          {navItems.map(item => (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 12px',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer',
                marginBottom: '2px',
                transition: 'all 0.15s',
                whiteSpace: 'nowrap',
                backgroundColor: currentPage === item.id ? 'rgba(255,35,31,0.15)' : 'transparent',
                color: currentPage === item.id ? '#FF231F' : '#94a3b8',
                borderLeft: currentPage === item.id ? '3px solid #FF231F' : '3px solid transparent',
              }}
            >
              <span style={{ fontSize: '16px', width: '20px', textAlign: 'center' }}>{item.icon}</span>
              <span style={{ fontSize: '14px', fontWeight: currentPage === item.id ? '600' : '400' }}>{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Bottom info */}
        <div style={{
          padding: '12px 16px',
          borderTop: '1px solid #1e2d45',
          flexShrink: 0,
        }}>
          <div style={{ fontSize: '12px', color: '#475569', whiteSpace: 'nowrap' }}>
            v1.0.0 · Alpha System
          </div>
        </div>
      </aside>
    </>
  );
}
