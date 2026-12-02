// ─────────────────────────────────────────────────────────────────────────────
// 차트 색상 토큰 — tailwind.config.js 브랜드 토큰에서 파생 (단일 출처).
// lightweight-charts / SVG 등 CSS 클래스를 못 쓰는 캔버스 렌더러 전용.
// 하드코딩 hex 를 각 차트 컴포넌트에 흩뿌리지 말고 여기서만 정의한다.
//
// ⚠️ 한국식(KRX) 캔들 규칙: 양봉/상승 = 빨강(profit), 음봉/하락 = 파랑(loss).
//    서구식 녹/적 반전 금지.
// ─────────────────────────────────────────────────────────────────────────────

// 브랜드 액센트 (tailwind: profit / loss / warn / blue-500)
export const CHART_UP = '#FF231F'    // 양봉·상승 = ALPHA 빨강 (tailwind profit)
export const CHART_DOWN = '#3691FF'  // 음봉·하락 = 파랑 (tailwind loss)

// 반투명 채움 (히스토그램/에어리어) — 상승/하락 색의 20% 알파
export const CHART_UP_FILL = '#FF231F33'
export const CHART_DOWN_FILL = '#3691FF33'

// 호가창 잔량 막대 — 25% 알파 (40) 로 상향해 잔량바 시인성 확보 (텍스트는 z-10 위)
export const DEPTH_BUY_FILL = '#FF231F40'   // 매수(빨강) 잔량바
export const DEPTH_SELL_FILL = '#3691FF40'  // 매도(파랑) 잔량바

// 이동평균선 (범례 스와치와 색 일치: warn = MA5, blue-500 = MA20)
// 2026-07 색감 재조정 동기화 — warn 앰버, MA20 은 UI 강조 blue-500 과 통일
export const CHART_MA5 = '#F0B429'   // tailwind warn (앰버)
export const CHART_MA20 = '#4C82F7'  // tailwind blue-500

// 거래량 히스토그램 기본색 (blue-500)
export const CHART_VOLUME = '#4C82F7'

// ── S13 지표 커스터마이징 확장 토큰 (2026-07-09 회장님 지시) ─────────────────
// 캔들 상승/하락 색(KRX 규칙)은 위 CHART_UP/DOWN 불변 — 아래는 지표 '선' 전용.
export const CHART_MA60 = '#C084FC'        // MA 3번 슬롯 (보라)
export const CHART_MA120 = '#2DD4BF'       // MA 4번 슬롯 (틸)
export const CHART_EMA = '#F472B6'         // EMA 오버레이 (핑크)
export const CHART_BB = '#7E8FB8'          // 볼린저밴드 상/하단선 (navy 밝은 톤)
export const CHART_RSI = '#F0B429'         // RSI 라인 (warn 계열 재사용)
export const CHART_MACD = '#4C82F7'        // MACD 라인 (blue-500)
export const CHART_MACD_SIGNAL = '#F0B429' // MACD 시그널선 (warn)

// MA 슬롯별 색 (설정 UI 순서와 1:1 — 기간을 바꿔도 슬롯 색은 유지)
export const MA_SLOT_COLORS = [CHART_MA5, CHART_MA20, CHART_MA60, CHART_MA120]

// 메인/서브패널 가격축 최소폭 — 차트 스택 세로 정렬용 (lightweight-charts minimumWidth)
export const CHART_AXIS_MIN_WIDTH = 64

// 차트 크롬 — navy 팔레트 파생 (앱 배경과 통일, 2026-07 스케일 동기화)
export const CHART_BG = '#111725'        // navy-900
export const CHART_GRID = '#1B2233'      // navy-800 그리드
export const CHART_BORDER = '#28324A'    // navy-700 보더
export const CHART_TEXT = '#556278'      // navy-500 축 라벨
export const CHART_TEXT_MUTED = '#94A3B8' // slate-400 (코인 차트 밝은 라벨)
export const CHART_BASELINE = '#3A4664'  // navy-600 기준선(평단가 등)

// lightweight-charts 공통 layout/grid 옵션 팩토리
export const chartChrome = (opts?: { textColor?: string }) => ({
  layout: {
    background: { color: CHART_BG },
    textColor: opts?.textColor ?? CHART_TEXT,
  },
  grid: {
    vertLines: { color: CHART_GRID },
    horzLines: { color: CHART_GRID },
  },
})

// 캔들시리즈 공통 색 옵션 (KRX: up=빨강, down=파랑)
export const candleColors = {
  upColor: CHART_UP,
  downColor: CHART_DOWN,
  borderUpColor: CHART_UP,
  borderDownColor: CHART_DOWN,
  wickUpColor: CHART_UP,
  wickDownColor: CHART_DOWN,
}
