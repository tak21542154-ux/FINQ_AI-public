'use client';
/**
 * TopToolbar — Alpha System 시그니처 헤더
 * 딥 버건디 브랜딩 + 얇고 정돈된 레이아웃
 */
import { useState, useEffect } from 'react';
// bridge 실데이터 사용
import type { SectionTheme } from '@/App';
import BrokerLoginModal from './BrokerLoginModal';
import { BRIDGE_URL } from '@/lib/config';
import { marketIndexView, type MarketIndex } from '@/lib/statusBarView';
// 지수 두 칸은 하단 상태바와 ★같은 답★ 을 본다 — 묻는 쪽은 앱에 하나뿐이다.
import { useMarketIndices } from '@/hooks/useMarketIndices';
import { brokerChipView } from '@/lib/brokerChipView';
import { authFetch } from '@/lib/auth';
import {
  STOCK_WATCH_EVENT,
  isStockWatched,
  loadStockWatchlist,
  saveStockWatchlist,
  stockWatchStarLabel,
  stockWatchStarTitle,
  toggleStockWatch,
  type StoredStock,
} from '@/lib/stockWatchlist';
import {
  SERVER_IDLE,
  krStockSearchPath,
  localStockMatches,
  parseStockSearch,
  resolveStockQuery,
  stockSearchView,
  type StockSearchServer,
} from '@/lib/stockSearch';

interface Props {
  onShowMulti?: () => void;
  onStockChange?: (code: string) => void;
  showMultiPanel?: boolean;
  onMultiToggle?: () => void;
  selectedInstanceId?: string;
  username?: string;
  broker?: string;
  onLogout?: () => void;
  sectionTheme?: SectionTheme;
  authToken?: string;  // JWT 토큰 (자동 로그인 API 호출용)
  bridgeReached?: boolean;
  bridgeHealth?: unknown;
}

// 테마별 툴바 색상
const TOOLBAR_THEMES: Record<SectionTheme, { bg: string; border: string; accent: string; inputBg: string; divider: string }> = {
  stock: {
    bg: '#231815',
    border: '#2e1f1f',
    accent: '#8e0a23',
    inputBg: '#1a0f0f',
    divider: '#2e1f1f',
  },
  crypto: {
    bg: '#1a1500',
    border: '#3a2e00',
    accent: '#f59e0b',
    inputBg: '#120f00',
    divider: '#3a2e00',
  },
  futures: {
    bg: '#0f0a1a',
    border: '#2d1f4a',
    accent: '#7c3aed',
    inputBg: '#0a0714',
    divider: '#2d1f4a',
  },
};

const STOCK_MAP: Record<string, string> = {
  '삼성전자': '005930', 'lg전자': '066570', 'LG전자': '066570',
  'sk하이닉스': '000660', 'SK하이닉스': '000660', '현대차': '005380',
  '카카오': '035720', '네이버': '035420', 'NAVER': '035420',
  '셀트리온': '068270', '삼성바이오로직스': '207940',
  '현대모비스': '012330', '기아': '000270',
  'lg화학': '051910', 'LG화학': '051910',
  'lg이노텍': '011070', 'LG이노텍': '011070',
  '포스코홀딩스': '005490', 'KB금융': '105560',
  '신한지주': '055550', '하나금융지주': '086790',
  '삼성물산': '028260', 'sk이노베이션': '096770',
  '두산에너빌리티': '034020', '한국전력': '015760',
  '하이트진로': '000080', '서희건설': '035890',
  '강원랜드': '035250', '동국제약': '086450',
  '보락': '002760', 'ds단석': '017860', 'DS단석': '017860',
};

export default function TopToolbar({ onShowMulti, onStockChange, sectionTheme = 'stock', authToken = '', bridgeReached = false, bridgeHealth = null }: Props) {
  const [searchQuery, setSearchQuery] = useState('');
  // ★검색 범위★ 종전에는 이 파일에 손으로 박은 `STOCK_MAP`(24종목) 안에서만 찾아,
  //   거기 없는 이름을 치면 추천 0건 · 엔터도 아무 일을 안 했다. 이제 서버의 전
  //   종목 검색(`/api/paper-trading/search`)을 함께 보고, 서버가 못 답한 회에는
  //   ⟪결과 없음⟫ 이 아니라 ★사유와 찾은 범위★ 를 적는다(판정·글자는 `stockSearch` 한 벌).
  const [localHits, setLocalHits] = useState(() => localStockMatches('', STOCK_MAP));
  const [server, setServer] = useState<StockSearchServer>(SERVER_IDLE);
  const [currentStock, setCurrentStock] = useState({ name: '삼성전자', code: '005930' });
  /**
   * ★이 브라우저에 담아 둔 관심종목★ — 서버에 담을 길이 0곳이라 여기 적는다.
   * 사유는 `lib/stockWatchlist` 머리말 한 곳에만 있다(화면에 손박음 설명 0건).
   */
  const [watched, setWatched] = useState<StoredStock[]>([]);
  useEffect(() => {
    const read = () => setWatched(loadStockWatchlist(typeof window === 'undefined' ? null : window.localStorage));
    read();
    if (typeof window === 'undefined') return;
    // 「관심」 탭에서 빼면 이 ☆ 도 같이 꺼진다(같은 창의 다른 화면).
    window.addEventListener(STOCK_WATCH_EVENT, read);
    return () => window.removeEventListener(STOCK_WATCH_EVENT, read);
  }, []);

  const currentWatched = isStockWatched(watched, currentStock.code);
  const toggleCurrentWatch = () => {
    const next = toggleStockWatch(watched, currentStock);
    setWatched(next);
    if (typeof window !== 'undefined') {
      saveStockWatchlist(window.localStorage, next);
      window.dispatchEvent(new Event(STOCK_WATCH_EVENT));
    }
  };
  const theme = TOOLBAR_THEMES[sectionTheme];

  // 지수 두 칸 — ★하단 상태바와 같은 답★ 을 본다(묻는 쪽은 앱 전체에 하나).
  const marketIndices = useMarketIndices();

  // 증권사 로그인 모달 상태
  const [showBrokerModal, setShowBrokerModal] = useState(false);
  // 증권사 점등 칩 — 판정·글자는 상태바와 ★같은 한 벌★(`brokerChipView`)이 낸다.
  // App.tsx에서 한 번 묻는 브리지 /health 를 받아 쓴다 — 위·아래 두 바가 서로 다른 말을 하지 않게 한다.
  const brokerChip = brokerChipView(bridgeReached, bridgeHealth);

  // 손박음 목록은 ★곧바로★ 센다(서버를 기다리지 않는다 — 어제와 같은 속도).
  const handleSearch = (query: string) => {
    setSearchQuery(query);
    setLocalHits(localStockMatches(query, STOCK_MAP));
    if (!query.trim()) setServer(SERVER_IDLE);
  };

  // 서버 전 종목 검색 — 타이핑이 멈춘 뒤에만 한 번 묻는다(250ms).
  //   ★못 받은 회를 「결과 없음」 으로 덮지 않는다★ `kind: 'fail'` 로 두면
  //   `stockSearchView` 가 사유와 찾은 범위를 적는다.
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) return;
    const ctl = new AbortController();
    setServer((prev) => ({ ...prev, kind: 'loading' }));
    const timer = setTimeout(() => {
      authFetch(krStockSearchPath(q), { signal: ctl.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(String(res.status));
          return res.json();
        })
        .then((body) => setServer(parseStockSearch(body)))
        .catch((e) => {
          if (ctl.signal.aborted) return;
          // 사유를 지어내지 않는다 — 서버 글자가 없으면 한 벌의 기본 사유를 쓴다.
          void e;
          setServer({ kind: 'fail', items: [], available: false, reason: '' });
        });
    }, 250);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [searchQuery]);

  const searchView = stockSearchView({ query: searchQuery, local: localHits, server });

  const selectStock = (name: string, code: string) => {
    setCurrentStock({ name, code });
    setSearchQuery('');
    setLocalHits(localStockMatches('', STOCK_MAP));
    setServer(SERVER_IDLE);
    onStockChange?.(code);
  };

  // ★고를 수 없으면 아무 종목도 지어내지 않는다★ 판정은 `resolveStockQuery` 한 벌.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || !searchQuery) return;
    const hit = resolveStockQuery(searchQuery, searchView.rows);
    if (hit) selectStock(hit.name, hit.code);
  };

  /**
   * ★한 벌을 본다★ — 지수 한 칸. 하단 상태바(`StatusBar.tsx`)와 ★같은 한 벌★ 을 본다(§178).
   * 종전엔 이 자리가 `{"---"}{"0.00"}` 로 ⟪잰 적 없는 `0.00`⟫ 을 써 붙여
   * 고객 화면에 「KOSPI --- ---0.00」 으로 떴고, ★사유는 0글자★ 여서
   * ⟪지수가 보합⟫ 인지 ⟪못 받은 것⟫ 인지 가릴 수 없었다. 그 다음엔 ⟪모른다⟫(`null`)
   * 를 넘겼는데 — ★「지수를 받는 경로가 0개」 라는 그 까닭이 거짓이 됐다★
   * `GET /api/market/indices`(`routes/market.py:189`)가 진작부터 있었고 하단 바가
   * 이미 그 수를 그린다 ⇒ 이제 ★위·아래가 같은 수★ 를 적는다. 못 받은 회에는
   * 종전처럼 `—` 와 ★갈래별 사유★ 만 남긴다(§178 — 지어내지 않는다).
   */
  const renderIndex = (label: string, idx: MarketIndex | null, note?: string) => {
    const v = marketIndexView(idx, note);
    return (
      <div className="flex items-center gap-1" title={v.title || undefined}>
        <span className="text-[10px]" style={{ color: '#858b92' }}>{label}</span>
        <span
          className="font-mono text-[11px]"
          style={{ color: v.known ? '#ffffff' : v.color }}
        >
          {v.valueText}
        </span>
        {/* 모르는 회에는 등락 두 칸이 ★0픽셀★ 이다 — 없는 수를 지어내지 않는다. */}
        {v.changeText && (
          <span className="text-[10px] font-mono" style={{ color: v.color }}>
            {v.changeText}
          </span>
        )}
        {v.rateText && (
          <span className="text-[10px] font-mono" style={{ color: v.color }}>
            {v.rateText}
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      className="flex items-center px-3 gap-3 flex-shrink-0 text-xs theme-transition"
      style={{
        height: '36px',
        backgroundColor: theme.bg,
        borderBottom: `1px solid ${theme.border}`,
      }}
    >
      {/* 로고 */}
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <span
          className="text-base font-black leading-none theme-transition"
          style={{ color: theme.accent, fontStyle: 'italic' }}
        >
          α
        </span>
        <span className="font-bold text-white text-xs tracking-wider">ALPHA</span>
      </div>

      {/* 구분선 */}
      <div className="w-px h-4 flex-shrink-0 theme-transition" style={{ backgroundColor: theme.divider }} />

      {/* 현재 종목 */}
      <div
        className="flex items-center gap-1.5 px-2 py-0.5 rounded flex-shrink-0 theme-transition"
        style={{ backgroundColor: theme.inputBg, border: `1px solid ${theme.border}` }}
      >
        <span className="text-white text-xs font-medium">{currentStock.name}</span>
        <span className="font-mono text-[10px]" style={{ color: '#858b92' }}>{currentStock.code}</span>
        {/* ★관심종목 담기★ 눌러 둔 것은 「관심」 탭에 모인다(이 브라우저에만 저장). */}
        <button
          type="button"
          onClick={toggleCurrentWatch}
          title={stockWatchStarTitle(currentWatched, currentStock.name)}
          aria-label={stockWatchStarTitle(currentWatched, currentStock.name)}
          aria-pressed={currentWatched}
          className="text-xs leading-none px-0.5 hover:opacity-80 transition-opacity"
          style={{ color: currentWatched ? '#ffc53d' : '#858b92', background: 'none', border: 'none', cursor: 'pointer' }}
        >
          {stockWatchStarLabel(currentWatched)}
        </button>
      </div>

      {/* 종목 검색 */}
      <div className="relative flex-shrink-0">
        <input
          type="text"
          value={searchQuery}
          onChange={e => handleSearch(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="종목 검색"
          className="text-xs placeholder-gray-600 focus:outline-none theme-transition"
          style={{
            width: '120px',
            padding: '2px 8px',
            backgroundColor: theme.inputBg,
            border: `1px solid ${theme.border}`,
            borderRadius: '3px',
            color: '#ffffff',
          }}
          onFocus={e => (e.target.style.borderColor = theme.accent)}
          onBlur={e => (e.target.style.borderColor = theme.border)}
        />
        {(searchView.rows.length > 0 || searchView.note) && (
          <div
            className="absolute top-6 left-0 z-50 w-56 rounded shadow-xl"
            style={{ backgroundColor: theme.bg, border: `1px solid ${theme.border}` }}
          >
            {searchView.rows.map(s => (
              <div
                key={s.code}
                onClick={() => selectStock(s.name, s.code)}
                className="flex justify-between items-center gap-2 px-2 py-1.5 cursor-pointer text-xs"
                style={{ borderBottom: `1px solid ${theme.border}` }}
                onMouseEnter={e => ((e.currentTarget as HTMLDivElement).style.backgroundColor = theme.border)}
                onMouseLeave={e => ((e.currentTarget as HTMLDivElement).style.backgroundColor = 'transparent')}
                title={s.caution || undefined}
              >
                <span className="text-white truncate">{s.name}</span>
                {/* ★거래소가 붙인 주의는 숨기지 않는다★ 없으면 0픽셀이다. */}
                {s.caution && (
                  <span className="flex-shrink-0" style={{ color: '#f0b90b', fontSize: '10px' }}>⚠</span>
                )}
                <span className="font-mono flex-shrink-0" style={{ color: '#858b92' }}>{s.code}</span>
              </div>
            ))}
            {/* ★못 찾은 회를 ⟪없다⟫ 로 두지 않는다★ 사유·찾은 범위를 적는다(§178). */}
            {searchView.note && (
              <div className="px-2 py-1.5" style={{ color: '#858b92', fontSize: '10px', lineHeight: 1.4 }}>
                {searchView.note}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 구분선 */}
      <div className="w-px h-4 flex-shrink-0 theme-transition" style={{ backgroundColor: theme.divider }} />

      {/* 시장 지수 — 하단 상태바와 ★같은 한 번의 조회★ 가 낸 수다(`useMarketIndices`).
          못 받은 회엔 `—` 와 사유 쪽지만 남고, 서버가 `stale` 로 답한 회엔
          「직전 정규장 종가」 가 쪽지로 붙는다. */}
      <div className="flex items-center gap-4">
        {renderIndex('KOSPI', marketIndices.kospi, marketIndices.note)}
        {renderIndex('KOSDAQ', marketIndices.kosdaq, marketIndices.note)}
      </div>

      <div className="flex-1" />

      {/* 증권사 로그인 버튼 */}
      <button
        onClick={() => setShowBrokerModal(true)}
        className="flex-shrink-0 text-xs px-2 py-1 rounded theme-transition flex items-center gap-1"
        style={{
          backgroundColor: brokerChip.connected ? '#0d2b0d' : theme.inputBg,
          border: brokerChip.connected ? '1px solid #1a5c1a' : `1px solid #8e0a23`,
          color: brokerChip.connected ? '#4ade80' : '#ff6b6b',
        }}
        title={brokerChip.title}
      >
        <span>{brokerChip.icon}</span>
        <span style={{ fontSize: '10px' }}>{brokerChip.label}</span>
      </button>

      {/* 멀티 버튼 */}
      <button
        onClick={onShowMulti}
        className="flex-shrink-0 text-xs px-2 py-1 rounded theme-transition"
        style={{
          backgroundColor: theme.inputBg,
          border: `1px solid ${theme.border}`,
          color: '#858b92',
        }}
        onMouseEnter={e => {
          (e.currentTarget as HTMLButtonElement).style.color = '#ffffff';
          (e.currentTarget as HTMLButtonElement).style.borderColor = theme.accent;
        }}
        onMouseLeave={e => {
          (e.currentTarget as HTMLButtonElement).style.color = '#858b92';
          (e.currentTarget as HTMLButtonElement).style.borderColor = theme.border;
        }}
      >
        멀티
      </button>

      {/* 증권사 로그인 모달 */}
      {/*
        ★`onSessionChange` 는 넘기지 않는다★ `BrokerLoginModal` 은 그 콜백을 ⟪한 번도
        부르지 않는다⟫(호출 0건 — 그 창은 저장된 크리덴셜 CRUD 만 한다). 넘겨 두면
        ⟪백엔드 세션⟫ 과 ⟪브릿지 /health⟫ 라는 서로 다른 두 출처가 같은 칸을 덮어써서,
        나중에 그 창이 로그인을 붙이는 날 칩이 30초마다 뒤집힌다.
        시험이 그 ⟪0건⟫ 을 센다 — 창이 콜백을 부르기 시작하면 시험이 먼저 빨강이 되고,
        그때 칩을 ⟪두 출처⟫ 로 제대로 세우면 된다.
      */}
      <BrokerLoginModal
        isOpen={showBrokerModal}
        onClose={() => setShowBrokerModal(false)}
        token={authToken}
      />
    </div>
  );
}
