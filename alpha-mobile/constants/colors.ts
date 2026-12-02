// 알파시스템 ALPHA-LABEL 정밀 컬러 시스템 (2026-05-11 리뉴얼)
// 기존 winnerstock 모바일 앱 디자인 토큰 추출
// 다크 테마 + 빨간 α 액센트 + 베이지 보조

export const Colors = {
  // ── 배경 (단계별) ────────────────────────────────────────
  background:    '#1a1a2e',   // 메인 배경 (다크 네이비)
  backgroundDark:'#0f0f1a',   // 더 깊은 배경 (캔버스)
  surface:       '#2a2a4a',   // 카드/패널 표면
  surfaceLight:  '#3a3a5a',   // 헤더 패널
  card:          '#0f1929',   // 탭바 배경 (가장 진함)
  inputBg:       '#1f1f2e',   // 입력 박스 배경
  border:        '#3a3a5a',   // 경계선
  borderDark:    '#252540',   // 미묘한 분리선

  // ── 액센트 (알파 브랜드 — 빨간) ───────────────────────────
  primary:       '#FF231F',   // α 로고 + 섹션 헤더 + 활성 탭 + 매수
  primaryDark:   '#c41b19',   // hover/pressed
  primaryLight:  '#FF453F',   // 강조 hover

  // ── 트레이딩 컬러 (한국식: 매수=빨간, 매도=파랑) ──────────
  profit:        '#FF231F',   // 상승 / 수익 / 매수
  loss:          '#3691FF',   // 하락 / 손실 / 매도 (KRX 표준)
  upper:         '#FF231F',   // 상한
  lower:         '#3691FF',   // 하한
  neutral:       '#9098b1',   // 보합

  // ── 텍스트 (계층) ─────────────────────────────────────────
  textPrimary:   '#FFFFFF',
  textSecondary: '#c8c8d8',
  textMuted:     '#8a8aa0',
  textPlaceholder:'#5a5a70',
  textLabel:     '#9090a8',

  // ── 상태 (액션) ──────────────────────────────────────────
  success:       '#4CD964',   // 확정 (체결/정정 완료)
  warning:       '#FFD60A',   // 노랑 (취소/주의)
  error:         '#FF231F',   // 에러 = 빨간
  info:          '#3691FF',   // 정보

  // ── 보조 버튼 (베이지/탄 — ALPHA-LABEL 시그니처) ────────
  beige:         '#a89478',   // 단축 키 (주, 가, 원 등)
  beigeDark:     '#8c7860',
  beigeText:     '#FFFFFF',

  // ── 액션 버튼 ─────────────────────────────────────────────
  buttonBuy:     '#FF231F',   // 매수 (빨간)
  buttonSell:    '#3691FF',   // 매도 (파랑)
  buttonModify:  '#4CD964',   // 정정 (녹색)
  buttonCancel:  '#a89478',   // 취소 (베이지)
  buttonNeutral: '#384060',   // 기본 회색

  // ── 탭바 ─────────────────────────────────────────────────
  tabActive:     '#FF231F',
  tabInactive:   '#7a7a8c',
  tabBackground: '#0f1929',
  tabBorder:     '#252540',

  // ── 호가창 ───────────────────────────────────────────────
  bidBarBg:      'rgba(255, 35, 31, 0.10)',
  askBarBg:      'rgba(54, 145, 255, 0.10)',
  currentPriceBg:'#284878',
  currentPriceText:'#a8d4ff',

  // ── 차트 ─────────────────────────────────────────────────
  chartGreenBar: '#FF231F',   // 양봉 (KRX: 양봉=빨강)
  chartRedBar:   '#3691FF',   // 음봉 (KRX: 음봉=파랑)
  chartGrid:     '#22223a',
  chartCross:    '#4a4a64',
  ma5:           '#FF9F0A',
  ma20:          '#FFD60A',
  ma60:          '#9067ff',
  // 기준선(내 평단·진입가) — 이동평균 3색(주황·노랑·보라)과 겹치지 않고,
  // 손익 방향을 암시하지 않는 무채색이어야 한다(§178: 빨강/파랑은 방향을 단정한다).
  chartRefLine:  '#FFFFFF',

  // ── 프리미엄 추가 토큰 (하위호환 — 기존 키 불변, 신규만 추가) ──
  // 표면 계층 확장 (카드 elevation 단계용)
  surfaceElevated:'#32325a', // 떠 있는 카드 (elevated variant)
  surfaceSunken: '#16162a',  // 눌린/오목한 영역 (인풋·트랙)

  // 상태색 부드러운 배경 틴트 (pill/배너 대비 안전) ─ 알파 합성
  successBg:     'rgba(76, 217, 100, 0.14)',
  warningBg:     'rgba(255, 214, 10, 0.14)',
  errorBg:       'rgba(255, 35, 31, 0.14)',
  infoBg:        'rgba(54, 145, 255, 0.14)',
  neutralBg:     'rgba(144, 152, 177, 0.14)',
  profitBg:      'rgba(255, 35, 31, 0.14)',   // 상승 틴트 (한국식 빨강)
  lossBg:        'rgba(54, 145, 255, 0.14)',  // 하락 틴트 (한국식 파랑)

  // 상태색 보더 (틴트 배경 위 얇은 테두리)
  successBorder: 'rgba(76, 217, 100, 0.35)',
  warningBorder: 'rgba(255, 214, 10, 0.35)',
  errorBorder:   'rgba(255, 35, 31, 0.35)',
  infoBorder:    'rgba(54, 145, 255, 0.35)',
  neutralBorder: 'rgba(144, 152, 177, 0.30)',

  // 반투명 오버레이 (모달 백드롭·스크림·프레스 상태)
  overlayScrim:  'rgba(10, 10, 20, 0.62)',    // 모달 뒤 어둡게
  overlaySoft:   'rgba(10, 10, 20, 0.35)',    // 옅은 스크림
  pressOverlay:  'rgba(255, 255, 255, 0.06)', // 밝은 표면 프레스 하이라이트
  pressOverlayDark:'rgba(0, 0, 0, 0.20)',     // 컬러 버튼 프레스 딤

  // 스켈레톤 로딩
  skeletonBase:  '#26264a',
  skeletonHighlight:'#34345e',

  // 그림자 색 (elevation 토큰과 함께 사용)
  shadow:        '#000000',
  brandGlow:     'rgba(255, 35, 31, 0.45)',   // 빨강 발광 (액센트 그림자)
};

// ── 그라데이션 페어 (LinearGradient colors 배열로 그대로 사용) ─────
// react-native 기본엔 그라데이션이 없으므로 expo-linear-gradient 등에 전달.
// 토큰 파생 hex 만 사용 (브랜드 유지).
export const Gradient = {
  brand:      ['#FF453F', '#FF231F', '#c41b19'] as const, // α 빨강 강조 버튼/헤더
  sell:       ['#5AA8FF', '#3691FF', '#1f6fd6'] as const, // 매도 파랑
  surface:    ['#32325a', '#2a2a4a'] as const,            // 카드 미묘한 결
  backdrop:   ['#1a1a2e', '#0f0f1a'] as const,            // 화면 배경 딥 페이드
  profit:     ['#FF453F', '#FF231F'] as const,            // 상승 KPI
  loss:       ['#5AA8FF', '#3691FF'] as const,            // 하락 KPI
  gold:       ['#c2a878', '#a89478'] as const,            // 베이지 시그니처
};

// ── 그림자 / Elevation (Platform 별 style 로 펼쳐 사용) ────────────
// 사용 예:  style={[styles.card, Elevation.md]}
// iOS 는 shadow* 속성, Android 는 elevation 정수. RN 스타일 객체 호환.
export const Elevation = {
  none: {
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
  },
  sm: {
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  md: {
    shadowColor: '#000000',
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  lg: {
    shadowColor: '#000000',
    shadowOpacity: 0.32,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  // 브랜드 발광 (강조 CTA 버튼용 빨강 그림자)
  brand: {
    shadowColor: '#FF231F',
    shadowOpacity: 0.40,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
} as const;

// 글자 크기 (반응형 기반 척도)
export const FontSize = {
  xxs: 10,
  xs:  11,
  sm:  12,
  base:13,
  md:  14,
  lg:  16,
  xl:  18,
  xxl: 22,
  hero:28,
};

// 폰트 굵기
export const FontWeight = {
  regular: '400' as const,
  medium:  '500' as const,
  semibold:'600' as const,
  bold:    '700' as const,
  heavy:   '800' as const,
};

// 간격 시스템 (4 단위)
export const Spacing = {
  xxs: 2,
  xs:  4,
  sm:  6,
  md:  8,
  base:10,
  lg:  12,
  xl:  16,
  xxl: 20,
  xxxl:24,
  huge:32,
};

// 둥근 정도
export const Radius = {
  xs:   4,
  sm:   6,
  base: 8,
  md:   10,
  lg:   12,
  xl:   16,
  pill: 999,
};
