import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

/**
 * SocialTrading — 소셜 트레이딩(리더보드·활동 피드)
 *
 * ★§178 정직 원칙 — 가짜 리더보드 제거됨★
 *   과거 이 페이지는 백엔드 연동이 전혀 없는 상태에서 하드코딩된 값을
 *   실데이터처럼 렌더링했다:
 *     · KPI: 전체 트레이더 2,847명 / 평균 수익률 +18.6% / 내 팔로잉 12
 *     · 리더보드: '알파트레이더 +45.2%, 팔로워 1,523, 승률 78%' 등 5명
 *     · 활동 피드: 'BTC 매수 신호 - 목표가 55,000,000원', 'ETH 익절 완료 +15% 수익'
 *   실재하지 않는 인물의 수익률·승률을 표시하는 것은 §178 위반이자
 *   수익보장/투자권유로 오인될 수 있는 컴플라이언스 위험이다.
 *   소셜 트레이딩 API 가 붙기 전까지는 **미연동임을 명시**한다.
 */
export default function SocialTrading() {
  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="🤝"
        title="소셜 트레이딩"
        subtitle="상위 트레이더 리더보드 · 팔로우·활동 피드"
      />

      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-2">
        <EmptyState
          icon="🤝"
          title="소셜 트레이딩이 아직 연동되지 않았습니다"
          description="리더보드·팔로워·활동 피드를 제공하는 API가 연결되면 이곳에 실제 집계 값만 표시됩니다. 예시 트레이더나 임의의 수익률로 대체하지 않습니다."
        />
      </div>
    </div>
  )
}
