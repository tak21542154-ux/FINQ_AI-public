// AI 종합분석 모달(`modals/AIStockAnalysisModal.tsx`)의 「분석 관점(렌즈)」 목록.
//
// ★라벨·id 를 지어내지 않았다★ 백엔드 `app/ai/stock_analysis_ai.py` 의 `PERSPECTIVES`
// 와 같은 id·label 문구를 쓴다(인바운드 링크 「주식 투자자 치트키 프롬프트」, 2026-10-17).
// 백엔드가 관점을 늘리거나 이름을 바꾸면 여기도 함께 바꾼다 — 이 목록은 **고르기 전**
// 드롭다운을 그리는 용도이고, 「실제로 쓴 관점」의 표시는 응답 `perspective.label`
// (백엔드가 돌려준 값)을 그대로 쓴다(§178 — 화면은 응답이 말한 것만 말한다).
//
// ★관점은 '무엇을 보는가' 일 뿐이다★ 매수·매도·보유 판단이 아니다. 그 사실은
// 백엔드 프롬프트(`_persona_suffix`)·코멘트·모달 하단 고지가 함께 지킨다.
export interface PerspectiveOption {
  id: string
  label: string
}

export const PERSPECTIVE_OPTIONS: PerspectiveOption[] = [
  { id: 'buffett', label: '워런 버핏 · 장기 가치' },
  { id: 'lynch', label: '피터 린치 · 성장' },
  { id: 'munger', label: '찰리 멍거 · 퀄리티 복리' },
  { id: 'livermore', label: '제시 리버모어 · 추세' },
  { id: 'soros', label: '조지 소로스 · 매크로' },
  { id: 'bogle', label: '존 보글 · 인덱스' },
  { id: 'graham', label: '벤저민 그레이엄 · 안전마진' },
  { id: 'marks', label: '하워드 막스 · 사이클' },
]

/** 고른 값 → 요청 파라미터. 빈값('')은 관점 없음(기본 종합분석)이라 싣지 않는다. */
export function perspectiveParam(selected: string): string | undefined {
  const id = selected.trim()
  return id ? id : undefined
}
