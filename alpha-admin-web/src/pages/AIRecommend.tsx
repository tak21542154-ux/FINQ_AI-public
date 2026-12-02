import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

/**
 * AIRecommend — AI 추천(신호·뉴스 감성·시장 인사이트)
 *
 * ★§178 정직 원칙 + 컴플라이언스 — 가짜 AI 신호 제거됨★
 *   과거 이 페이지는 어떤 API 도 호출하지 않은 채 하드코딩 값을
 *   실제 AI 분석 결과처럼 렌더링했다:
 *     · 매매 신호: BTC BUY 신뢰도 85% 목표가 55,000,000원 손절가 48,000,000원,
 *       ETH HOLD 72%, SOL SELL 68%
 *     · 뉴스 감성: 실제 언론사명(Bloomberg·CoinDesk·Reuters·CryptoNews)을 붙인
 *       실재하지 않는 기사 4건 + 감성점수(0.85·0.92·0.55·0.35)
 *     · 시장 지표: 공포/탐욕 62 '탐욕', 변동성 Medium, 시장심리 Bullish
 *     · 'AI 인사이트' 문단: "단기 매수 포지션을 고려해볼 만하나…" —
 *       실재하지 않는 근거로 특정 종목 매수를 권유하는 문구로,
 *       §178 위반인 동시에 투자자문·투자권유로 오인될 수 있는 표현이었다.
 *   추천/감성분석 API 가 붙기 전까지는 **미연동임을 명시**하고
 *   어떤 신호·목표가·인사이트도 만들어내지 않는다.
 */
export default function AIRecommend() {
  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🤖"
        title="AI 추천"
        subtitle="AI 신호 · 뉴스 감성 분석 · 시장 인사이트"
      />

      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-2">
        <EmptyState
          icon="🤖"
          title="AI 분석이 아직 연동되지 않았습니다"
          description="신호·뉴스 감성·시장 지표 API가 연결되면 이곳에 실제 분석 결과만 표시됩니다. 예시 신호나 임의의 목표가·신뢰도로 대체하지 않습니다."
        />
      </div>

      <p className="mt-4 text-xxs text-slate-500 leading-relaxed">
        ※ 본 화면의 정보는 시스템 상태 확인용이며, 투자 자문·권유나 수익을 보장하는 정보가 아닙니다.
      </p>
    </div>
  )
}
