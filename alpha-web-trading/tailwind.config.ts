import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // ── Alpha System 시그니처 색상 ──────────────────────
        "alpha-red":     "#8e0a23",   // 딥 버건디 (메인 레드)
        "alpha-bg":      "#1e1e1e",   // 다크 배경
        "alpha-surface": "#231815",   // 패널 배경
        "alpha-border":  "#2e1f1f",   // 보더
        "alpha-gold":    "#fff000",   // 골드 포인트
        "alpha-text":    "#ffffff",   // 주 텍스트
        "alpha-muted":   "#858b92",   // 보조 텍스트

        // ── 매수/매도 색상 ──────────────────────────────────
        buy:  "#8e0a23",   // 매수: 딥 버건디
        sell: "#007AFF",   // 매도: 블루

        // ── 레거시 호환 ─────────────────────────────────────
        bg: {
          primary:   "#1e1e1e",
          secondary: "#231815",
          tertiary:  "#2e1f1f",
          panel:     "#231815",
          hover:     "#3a1f1f",
        },
        text: {
          primary:   "#ffffff",
          secondary: "#858b92",
          muted:     "#4a4a4a",
        },
        border: "#2e1f1f",
        accent: "#8e0a23",
      },
      fontFamily: {
        mono: ["'Noto Sans KR'", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
