import React from 'react';

interface TopBarProps {
  onToggleSidebar: () => void;
  currentPage: string;
}

const pageTitles: Record<string, string> = {
  dashboard: '대시보드',
  members: '회원관리',
  stocks: '종목관리',
  strategies: '전략관리',
  orders: '주문관리',
  profits: '수익분석',
  push: '푸시메시지',
  notices: '공지사항',
  'access-log': '접속로그',
  'visitor-stats': '접속자수',
  settings: '시스템설정',
};

export default function TopBar({ onToggleSidebar, currentPage }: TopBarProps) {
  const now = new Date();
  const timeStr = now.toLocaleString('ko-KR', { 
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit'
  });

  return (
    <header style={{
      height: '60px',
      backgroundColor: '#0d1b2e',
      borderBottom: '1px solid #1e2d45',
      display: 'flex',
      alignItems: 'center',
      padding: '0 16px',
      gap: '12px',
      position: 'sticky',
      top: 0,
      zIndex: 20,
      flexShrink: 0,
    }}>
      {/* Hamburger */}
      <button
        onClick={onToggleSidebar}
        style={{
          background: 'none',
          border: 'none',
          color: '#94a3b8',
          cursor: 'pointer',
          padding: '6px',
          borderRadius: '6px',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
        }}
      >
        <span style={{ display: 'block', width: '20px', height: '2px', backgroundColor: '#94a3b8', borderRadius: '1px' }} />
        <span style={{ display: 'block', width: '20px', height: '2px', backgroundColor: '#94a3b8', borderRadius: '1px' }} />
        <span style={{ display: 'block', width: '20px', height: '2px', backgroundColor: '#94a3b8', borderRadius: '1px' }} />
      </button>

      {/* Breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <span style={{ color: '#475569', fontSize: '13px' }}>홈페이지 관리자</span>
        <span style={{ color: '#475569', fontSize: '13px' }}>/</span>
        <span style={{ color: '#e2e8f0', fontSize: '13px', fontWeight: '600' }}>
          {pageTitles[currentPage] || currentPage}
        </span>
      </div>

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* Time */}
      <span style={{ color: '#475569', fontSize: '12px' }}>{timeStr}</span>

      {/* Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {/* Notifications */}
        <button style={{
          background: 'none',
          border: '1px solid #1e2d45',
          color: '#94a3b8',
          cursor: 'pointer',
          padding: '6px 10px',
          borderRadius: '6px',
          fontSize: '14px',
          position: 'relative',
        }}>
          🔔
          <span style={{
            position: 'absolute',
            top: '2px',
            right: '2px',
            width: '8px',
            height: '8px',
            backgroundColor: '#FF231F',
            borderRadius: '50%',
          }} />
        </button>

        {/* Admin profile */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '4px 10px',
          borderRadius: '8px',
          border: '1px solid #1e2d45',
          cursor: 'pointer',
        }}>
          <div style={{
            width: '28px',
            height: '28px',
            background: 'linear-gradient(135deg, #FF231F, #cc1b18)',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '12px',
            fontWeight: 'bold',
            color: 'white',
          }}>A</div>
          <div>
            <div style={{ fontSize: '13px', color: '#e2e8f0', fontWeight: '600' }}>admin</div>
            <div style={{ fontSize: '11px', color: '#475569' }}>관리자</div>
          </div>
        </div>

        {/* Logout */}
        <button style={{
          background: 'rgba(255,35,31,0.1)',
          border: '1px solid rgba(255,35,31,0.3)',
          color: '#FF231F',
          cursor: 'pointer',
          padding: '6px 12px',
          borderRadius: '6px',
          fontSize: '13px',
          fontWeight: '500',
        }}>
          로그아웃
        </button>
      </div>
    </header>
  );
}
