import PageHeader from '../components/ui/PageHeader'
import EmptyState from '../components/ui/EmptyState'

/**
 * Notices — 공지사항
 *
 * ★§178 정직 원칙 — 가짜 공지 목록 제거됨★
 *   과거 이 페이지는 공지 API 연동 없이 하드코딩된 공지 6건을
 *   실제 등록물처럼 표로 보여줬다(제목·작성일 2025-03-17~22·조회수 567~3,456).
 *   "금일의 전략종목 공개!!", "3월 수익왕 이벤트 당첨자 발표" 등은 실재하지 않는
 *   공지이며, 조회수까지 붙어 운영 실적으로 오인될 수 있었다.
 *   (또한 편집·삭제 버튼은 아무 동작도 하지 않았다.)
 *   공지 API 가 붙기 전까지는 **미연동임을 명시**한다.
 */
export default function Notices() {
  return (
    <div className="p-6 min-h-screen">
      <PageHeader
        icon="📢"
        title="공지사항"
        subtitle="고정 공지 및 회원 안내 관리"
      />

      <div className="rounded-xl bg-navy-800 border border-navy-700 shadow-card p-2">
        <EmptyState
          icon="📢"
          title="공지 관리 API가 아직 연동되지 않았습니다"
          description="공지 목록·작성·수정 API가 연결되면 이곳에 실제 등록된 공지만 표시됩니다. 예시 공지나 임의의 조회수로 대체하지 않습니다."
        />
      </div>
    </div>
  )
}
