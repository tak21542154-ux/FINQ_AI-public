/** @type {import('tailwindcss').Config} */
// ALPHA-LABEL 디자인 시스템 — 모바일과 동일 토큰
// 양봉/매수=빨강 (KRX 표준), 음봉/매도=파랑
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // 2026-07 색감 재조정 — 배경을 단일 청색 hue 스케일로 통일(기존 청↔보라 혼재 제거).
        // R<G<B 유지, 밝기만 단계적으로 → 눈이 편안하고 패널 간 톤 통일감.
        // Phase D3 라이트 테마: profit/loss 선례대로 CSS 변수 우회(index.css :root = 아래 hex
        //   그대로 → 기본(다크) 화면 픽셀 불변). html.light 에서만 라이트 값으로 스왑.
        navy: {
          950: 'rgb(var(--c-navy-950) / <alpha-value>)',  // 앱 최하 배경 (기본 #0B0F1A)
          900: 'rgb(var(--c-navy-900) / <alpha-value>)',  // 패널 배경 (기본 #111725)
          850: 'rgb(var(--c-navy-850) / <alpha-value>)',  // 카드 헤더 (기본 #161D2D)
          800: 'rgb(var(--c-navy-800) / <alpha-value>)',  // surface/입력 배경 (기본 #1B2233)
          700: 'rgb(var(--c-navy-700) / <alpha-value>)',  // border (기본 #28324A)
          600: 'rgb(var(--c-navy-600) / <alpha-value>)',  // border-strong / hover (기본 #3A4664)
          500: 'rgb(var(--c-navy-500) / <alpha-value>)',  // muted (기본 #556278)
        },
        // 본문/보조 텍스트(tailwind 기본 slate 사용처) — 라이트에서 진회색 계열로 반전.
        // extend 는 shade 단위 딥머지라 미정의 shade(50/800/900…)는 tailwind 기본값 유지.
        slate: {
          100: 'rgb(var(--c-slate-100) / <alpha-value>)',  // 기본 #F1F5F9 (본문 밝은 텍스트)
          200: 'rgb(var(--c-slate-200) / <alpha-value>)',  // 기본 #E2E8F0
          300: 'rgb(var(--c-slate-300) / <alpha-value>)',  // 기본 #CBD5E1
          400: 'rgb(var(--c-slate-400) / <alpha-value>)',  // 기본 #94A3B8
          500: 'rgb(var(--c-slate-500) / <alpha-value>)',  // 기본 #64748B (muted)
          600: 'rgb(var(--c-slate-600) / <alpha-value>)',  // 기본 #475569 (subdued/placeholder)
          700: 'rgb(var(--c-slate-700) / <alpha-value>)',  // 기본 #334155 (상태 뱃지 bg)
        },
        // 최강조 텍스트 — 기본 흰색(#FFF, text-white 와 픽셀 동일), 라이트에서 진네이비.
        // 패널 위 제목류에만 사용. 유색 버튼 위 흰 글자는 text-white 그대로 둘 것.
        bright: 'rgb(var(--c-bright) / <alpha-value>)',
        blue: {
          // UI 강조(탭/선택/링크) — 매도 파랑(#3691FF)과 구분되는 인디고 톤
          400: 'rgb(var(--c-blue-400) / <alpha-value>)',  // 기본 #7AA2F7 (라이트=진인디고, 흰 배경 대비)
          500: '#4C82F7',
          600: '#3B6FE0',
          700: '#2E58BE',
        },
        // ─────────────────────────────────────────────────────────────
        // 브랜드 크롬 액센트 — 핀큐AI 신규 상징 팔레트 (한국AI투자센터 홈)
        // 2026-07 리테마: 로고 밝은 빨강 → 핀큐 크림슨. 값만 교체(토큰 이름 alpha 유지)
        //   → 기존 text-alpha/bg-alpha/border-alpha 브랜드 강조 일괄 전환.
        // ⚠️ 여기의 크림슨은 '브랜드'다. 매수/상승(profit) 데이터 빨강과 별개.
        // ─────────────────────────────────────────────────────────────
        alpha: {
          DEFAULT: '#8E0A23',        // 핀큐 크림슨 (=600, 밝은 배경 전용)
          50:  '#FBEEF0',
          100: '#F6D6DC',
          200: '#EBAAB6',
          // 300/400 은 '어두운 배경용 밝은 크림슨 텍스트' — 라이트에선 흰 배경 대비가 안 나와
          // CSS 변수 우회(기본값은 기존 hex 그대로, html.light 에서 진크림슨 500/600 값으로 스왑).
          300: 'rgb(var(--c-alpha-300) / <alpha-value>)',  // 기본 #DE7A8B
          400: 'rgb(var(--c-alpha-400) / <alpha-value>)',  // 기본 #C94A61 (다크 배경 텍스트/보조 강조)
          500: '#B01530',            // 다크 배경 위 버튼/텍스트 기본
          600: '#8E0A23',
          700: '#760A20',
          900: '#3E0410',
        },
        'alpha-dark': '#760A20',     // 크림슨 700 — 브랜드 hover(어두운 크림슨)
        // 딥 네이비 (브랜드 보조 — 상징 팔레트 secondary)
        royal: {
          100: '#C7DBF2',
          400: '#3E7ACB',
          500: '#1E5AAE',
          600: '#003A88',
          700: '#002A63',
        },
        // 시그널 그린 (브랜드 보조 — 상징 팔레트 tertiary)
        brandGreen: {
          100: '#CDEADD',
          400: '#67BE91',
          600: '#3E9A70',
        },
        beige: '#B5A184',           // 보조(채도 소폭 완화)
        // KRX 표준 — 매수/상승=빨강, 매도/하락=파랑 (기본값 절대 유지 · 매매 데이터 계층)
        // Phase D3 접근성: 값을 CSS 변수로 우회(index.css :root 에 기본 hex 정의).
        //   html.colorblind 에서만 적록색약 친화 팔레트(주황/시안)로 스왑 — 기본 화면은 불변.
        //   rgb(var()/<alpha-value>) 형태라 bg-profit/20 같은 불투명도 수식어도 그대로 동작.
        profit: {
          DEFAULT: 'rgb(var(--c-profit) / <alpha-value>)',     // 기본 #FF3B37 (상승/수익 빨강)
          700: 'rgb(var(--c-profit-700) / <alpha-value>)',     // 매수 버튼 hover 전용(어두운 톤)
        },
        loss: 'rgb(var(--c-loss) / <alpha-value>)',            // 기본 #3691FF (하락/손실 파랑)
        // warn/success 텍스트는 흰 배경에서 대비가 부족 → 라이트에서만 어두운 톤으로 스왑
        warn: 'rgb(var(--c-warn) / <alpha-value>)',            // 기본 #F0B429 경고 앰버
        success: 'rgb(var(--c-success) / <alpha-value>)',      // 기본 #22C55E 확정 그린
      },
      fontFamily: {
        sans: ['Pretendard', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Consolas', 'monospace'],
      },
      // 2026-07 가독성 2차 상향 — 회장님 '아직 작다' 피드백. 밸런스 유지하며 전 단계 +1~2px.
      // lg/xl 도 명시 상향해 헤더 위계 유지. line-height 함께 상향.
      fontSize: {
        'xxs':  ['0.75rem',   { lineHeight: '1.05rem' }],   // 11 → 12px
        'xs':   ['0.875rem',  { lineHeight: '1.25rem' }],   // 13 → 14px
        'sm':   ['1rem',      { lineHeight: '1.45rem' }],   // 15 → 16px
        'base': ['1.125rem',  { lineHeight: '1.7rem' }],    // 17 → 18px
        'lg':   ['1.25rem',   { lineHeight: '1.8rem' }],    // 20px (헤더 위계)
        'xl':   ['1.5rem',    { lineHeight: '2rem' }],      // 24px
        '2xl':  ['1.875rem',  { lineHeight: '2.3rem' }],    // 30px
      },
    },
  },
  plugins: [],
}
