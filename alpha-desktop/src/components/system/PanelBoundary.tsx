// 패널 단위 에러 경계 (2026-11-15, Q-193)
//
// ★고치는 것★ 지금까지 이 앱의 에러 경계는 `main.tsx` 루트 `AppErrorBoundary` 하나뿐이었다.
// React 18 은 잡히지 않은 렌더 오류가 나면 **그 경계가 감싼 트리 전체**를 언마운트한다 —
// 경계가 루트 하나뿐이므로 패널 하나(호가·주문창·차트·포트폴리오·전략)가 렌더 중 터지면
// 멀쩡한 나머지 패널까지 전부 사라지고 매매 화면이 통째로 오류 화면이 됐다.
//
// ★주문 실행 로직은 0줄 건드린다★ 여기는 기존 패널을 감싸기만 한다 — 그 패널이 오류로
// 바뀌면 아래 안내문만 보이고, 실제 주문 버튼은 트리에서 사라져(=다시 그려지지 않아)
// 눌릴 수 없다. 패널 내부 코드는 한 줄도 바꾸지 않는다.
//
// ★기록은 AppErrorBoundary 와 같은 자리를 쓴다★ `lib/recentErrors` — 「고객 게시판」에
// 다시 꺼내 적을 수 있게. 열쇠·문장 앞에 패널 이름을 붙여 어느 패널이 멈췄는지 구분한다
// (앱 전체가 멈춘 `AppErrorBoundary` 쪽 기록과도 같은 목록에 나란히 쌓인다).
//
// ★사유를 뽑는 규칙은 새로 짓지 않는다★ `lib/appCrashNotice.crashReason` 한 벌을 그대로
// 부른다 — API 내부 경로·JSON 껍데기를 고객에게 보이지 않는 규칙이 이미 거기 있다.

import React from 'react'
import { recentErrors, type RecentErrorLog } from '../../lib/recentErrors'
import { crashReason } from '../../lib/appCrashNotice'

type Props = {
  children: React.ReactNode
  /** 화면·기록에 함께 적는 패널 이름(예: '주문창'·'호가'·'차트'·'포트폴리오'·'전략'). */
  name: string
  /** 담아 둘 곳. 기본은 앱 공용 하나(테스트가 갈아 끼운다). */
  log?: RecentErrorLog
}

type State = {
  error: unknown
}

export default class PanelBoundary extends React.Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error }
  }

  componentDidCatch(error: unknown) {
    // ★담다가 터져도 이 패널의 안내문까지 죽이지 않는다★ 기록은 부수적이다.
    try {
      const { name } = this.props
      const reason = crashReason(error)
      const text = reason ? `패널 오류 — ${name}: ${reason}` : `패널 오류 — ${name}`
      const log = this.props.log ?? recentErrors
      log.record(`panel:${name}`, text, Date.now())
    } catch {
      /* 기록은 부수적이다 */
    }
  }

  private handleRetry = () => {
    // 이 패널만 다시 그려 본다. 다른 패널은 애초에 이 경계 밖이라 영향이 없다.
    this.setState({ error: null })
  }

  render() {
    if (this.state.error === null) return this.props.children

    return (
      <div
        data-testid="panel_boundary_fallback"
        data-panel-name={this.props.name}
        className="panel h-full w-full flex flex-col items-center justify-center gap-2 p-4 text-center"
      >
        <div className="text-xs text-slate-400">
          이 영역을 표시하지 못했습니다 · {this.props.name}
        </div>
        <button
          data-testid="panel_boundary_retry"
          onClick={this.handleRetry}
          className="px-3 py-1 rounded bg-navy-800 border border-navy-700 text-xs text-slate-200 hover:bg-navy-700"
        >
          다시 불러오기
        </button>
      </div>
    )
  }
}
