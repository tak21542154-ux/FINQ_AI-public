// 첫 화면(📈 실시간 매매 탭) 최상단 — **매매가 돌지 않는 계좌**를 한 줄로 말한다.
//
// ★왜 여기인가★ 로그인 후 뜨는 탭은 `useLayoutStore` 기본값 `mainTab: 'trading'` 이다.
// 그 화면이 계좌가 서 있는 사실을 말하는 곳은 탭줄의 ⚠·⛔ 글리프 **툴팁뿐**이라
// 마우스를 올려 보기 전엔 읽히지 않았다(판정 근거는 `lib/homeInstanceAlert.ts` 머리말).
// 사유의 전문과 [▶ 시작]·[삭제] 는 통합 대시보드 계좌 표에 있으므로 **그리로 보낸다.**
//
// ★새 조회를 붙이지 않았다★ 매매화면이 이미 들고 있는 목록만 읽는다(서버 요청 0건).
import { useAppStore } from '../../store/useAppStore'
import { useLayoutStore } from '../../store/useLayoutStore'
import { homeInstanceAlert } from '../../lib/homeInstanceAlert'

export default function HomeInstanceAlertBanner() {
  const instances = useAppStore((s) => s.instances)
  const setMainTab = useLayoutStore((s) => s.setMainTab)

  const alert = homeInstanceAlert(instances)
  if (!alert) return null

  return (
    <button
      type="button"
      onClick={() => setMainTab('dashboard')}
      title="통합 대시보드 계좌 표에서 사유 전문과 [▶ 시작]·[삭제] 를 볼 수 있습니다"
      className="mx-2 mb-1 shrink-0 flex items-start gap-2 rounded-lg px-3 py-2 text-left
        border border-loss/50 bg-loss/10 hover:bg-loss/20 transition-colors"
    >
      <span className="text-loss text-sm leading-tight shrink-0">⛔</span>
      <span className="min-w-0">
        <span className="block text-xs font-bold text-loss leading-tight">{alert.title}</span>
        <span className="block text-xxs text-slate-300 leading-tight mt-0.5 break-words">{alert.sub}</span>
      </span>
    </button>
  )
}
