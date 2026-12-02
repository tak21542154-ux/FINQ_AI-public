// 실시간 매매 탭 좌상단 「실행 중 / 정지」 패널.
//
// ★2026-08-28 — 여기는 서버를 한 번도 안 보던 자리였다★ 예전에는 로컬 불리언
// `useAppStore.isRunning` 하나로 등을 켜고 [시작]/[중지] 버튼이 그 값만 뒤집었다.
// 가동 중인 계좌가 있어도 늘 「정지」로 시작했고, [시작]을 눌러도 아무것도
// 시작되지 않았다(§178). 판정은 `lib/systemRunState.ts` 로 옮겼고, 진짜 시작/중지는
// 통합 대시보드의 계좌별 버튼이라 이 패널은 그리로 보낸다.
import { useAppStore } from '../../store/useAppStore'
import { useLayoutStore } from '../../store/useLayoutStore'
import { systemRunStateView } from '../../lib/systemRunState'

export default function RunningStatus() {
  const instances = useAppStore((s) => s.instances)
  const instancesLoaded = useAppStore((s) => s.instancesLoaded)
  const setMainTab = useLayoutStore((s) => s.setMainTab)

  const view = systemRunStateView({ instances, loaded: instancesLoaded })

  // ★색은 첫 화면 배너(`HomeInstanceAlertBanner`)와 한 벌이다★ 같은 사실을 두 칸이
  //   다른 색으로 말하면 어느 쪽이 급한지 고객이 못 고른다.
  const dotClass = view.tone === 'blind'
    ? 'bg-loss'
    : view.active ? 'bg-profit animate-pulse' : 'bg-slate-600'
  const labelClass = view.tone === 'blind'
    ? 'text-loss'
    : view.active ? 'text-profit' : 'text-slate-400'
  // 「가동 n/m」 옆의 「주문 불가 k」는 작은 줄에서도 눈에 걸려야 한다.
  const noteClass = view.blind > 0 ? 'text-xxs text-loss whitespace-nowrap' : 'text-xxs text-slate-500 whitespace-nowrap'

  return (
    <div className="panel flex items-center gap-3 px-4 py-2 shrink-0" title={view.title}>
      <div className={`w-2 h-2 rounded-full ${dotClass}`} />
      <div className="min-w-0">
        <div className={`text-sm font-bold whitespace-nowrap ${labelClass}`}>
          {view.label}
        </div>
        <div className={noteClass}>{view.note}</div>
      </div>
      {view.actionText && (
        <button
          onClick={() => setMainTab('dashboard')}
          title={view.actionTitle}
          className="ml-2 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all
            bg-navy-800 border border-navy-600 text-slate-300 hover:bg-navy-700 hover:text-white"
        >
          {view.actionText}
        </button>
      )}
    </div>
  )
}
