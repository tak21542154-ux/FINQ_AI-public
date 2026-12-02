import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

/**
 * RealtimeChat — 실시간 채팅(회원 커뮤니티)
 *
 * ★§178 정직 원칙 — 가짜 채팅/접속자/투표 제거됨★
 *   과거 이 페이지는 채팅 백엔드가 전혀 없는 상태에서 하드코딩 값을
 *   실데이터처럼 표시했다:
 *     · 대화 5건('트레이더A: BTC 지금 매수 타이밍 좋은 것 같은데요?' 등)
 *     · 접속자 수 47명(useState(47) 고정값)
 *     · 접속 중인 사용자 6명 목록(트레이더A·크립토킹·…)
 *     · 빠른 투표 결과 '상승 45% / 횡보 35% / 하락 20%'
 *   입력창의 전송은 로컬 state 에만 쌓여 서버로 가지 않으면서도
 *   실제 채팅이 동작하는 것처럼 보였다.
 *   채팅 API(WebSocket) 가 붙기 전까지는 **미연동임을 명시**한다.
 */
export default function Chat() {
  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="💬"
        title="실시간 채팅"
        subtitle="회원 커뮤니티 채팅방 · 접속자·투표 현황"
        actions={
          <span className="flex items-center gap-1.5 text-xxs text-slate-400 font-bold border border-navy-600 bg-navy-800 rounded-full px-2.5 py-1">
            <span className="status-dot status-dot--offline" /> 접속자 —
          </span>
        }
      />

      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-2">
        <EmptyState
          icon="💬"
          title="채팅 서버가 아직 연동되지 않았습니다"
          description="채팅 API(WebSocket)가 연결되면 이곳에 실제 대화·접속자·투표 결과만 표시됩니다. 예시 대화나 임의의 접속자 수로 대체하지 않습니다."
        />
      </div>
    </div>
  )
}
