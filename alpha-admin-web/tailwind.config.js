export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Legacy alias (기존 컴포넌트 호환)
        alpha: {
          bg: '#0B0F1A',
          surface: '#141A2B',
          border: '#1F2740',
          red: '#FF231F',     // ALPHA-LABEL 브랜드 빨강 (모바일/데스크톱 동일)
          blue: '#3691FF',    // KRX 표준 매도 파랑
          green: '#FF231F',   // KRX 표준: 상승=빨강
          yellow: '#FFD60A',
        },
        // 새 modern 팔레트
        navy: {
          950: '#070B16',
          900: '#0B0F1A',
          850: '#0F1422',
          800: '#141A2B',
          750: '#1A2236',
          700: '#1F2740',
          600: '#2A3552',
          500: '#3B4A6F',
        },
        accent: {
          DEFAULT: '#6366F1',  // indigo
          dim: '#4F46E5',
          bright: '#818CF8',
        },
        profit: '#FF231F',  // KRX 표준 — 상승=빨강
        loss: '#3691FF',    // 하락=파랑
        warn: '#FFD60A',
      },
      fontFamily: {
        sans: ['Pretendard', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        'glow-blue': '0 0 24px -4px rgba(99, 102, 241, 0.5)',
        'glow-red':  '0 0 24px -4px rgba(255, 35, 31, 0.5)',  // ALPHA-LABEL
        card: '0 4px 16px -4px rgba(0, 0, 0, 0.4)',
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(circle at 50% 0%, var(--tw-gradient-stops))',
      },
      fontSize: {
        xxs: ['0.625rem', { lineHeight: '0.875rem' }],
      },
    }
  },
  plugins: [],
}
