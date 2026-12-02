/**
 * 실시간 매매 탭 좌상단 **「실행 중 / 정지」 패널**(`RunningStatus`)을 실제 상태에서 만든다.
 *
 * ★고치기 전에 있던 것★ 그 패널은 `useAppStore.isRunning` **로컬 불리언 하나**로 그렸다.
 *  · 초기값이 `false` 라, 계좌 3개가 실제로 가동 중이어도 매매화면을 열면 늘 회색
 *    「정지 · STOPPED」였다. 서버를 한 번도 안 본 값이다(§178).
 *  · [시작] 버튼은 `setRunning(!isRunning)` — 스토어만 바꾼다. 누르면 초록불에
 *    「실행 중」이 되지만 **전략은 하나도 시작되지 않는다.** 반대로 [중지]를 누른
 *    고객은 멈춘 줄 알고 자리를 뜨는데 예약 전략은 그대로 감시·주문한다.
 *  · `isRunning` 을 읽는 곳은 이 패널과 `DerivativesOrderPanel` 뿐이고, 백엔드로
 *    나가는 경로가 없다(전수 grep 확인).
 *
 * 여기서는 매매화면이 **이미 들고 있는** 인스턴스 목록만 본다 — 새 조회를 붙이지 않는다.
 * 진짜 시작/중지는 통합 대시보드의 계좌별 [▶ 시작]/[⏹ 중지]
 * (`UnifiedDashboard.tsx` `handleToggle`)고, 이 패널은 **그리로 보낸다.**
 * ★일괄 시작/중지를 여기서 만들지 않는다★ 실주문 경로에 닿는 일이라 레인이 판단할 것이 아니다.
 *
 * ★2026-09-09 실측(BACKLOG ⓖ-3) — 초록불이 거짓말하던 마지막 칸★ 추측 0건, 소스로 셌다.
 * 직전 회차(`e825538b2`, 조각 52)가 이 패널 **옆에** 빨강 배너를 세우며 남긴 자리다.
 *  · 백엔드는 어댑터가 없는 증권사(`yuanta`·`kb`·`nxt`)로 만든 계좌라도 [시작] 을 받으면
 *    `_init_broker()` 의 `ValueError` 를 삼키고 `status="running"` 을 커밋한다
 *    (`instance_manager.py:797` — `deadInstanceNotice` 머리말이 끝까지 따라간 그 경로).
 *  · 이 패널은 `status === 'running'` 하나만 셌으므로 그 계좌가 **초록불에 「가동 2/2」**
 *    로 세어졌다. broker 가 `None` 이라 시세·잔고·주문이 한 건도 없는 계좌다.
 *  · 같은 화면의 다른 칸들은 이미 그 사실을 말하고 있었다 — 통합 대시보드 계좌 표
 *    (`deadInstanceLines`) · 탭줄 ⛔ 글리프(`InstanceTabBar`) · 첫 화면 배너
 *    (`homeInstanceAlert`). **이 패널만 혼자 초록이었다.**
 * → 「가동」의 뜻은 한 글자도 안 바꿨다(여전히 `status === 'running'` 이다). 그중 **주문이
 *   나갈 수 없는 계좌 수**를 같은 판정(`isDeadInstance`)으로 따로 세어 덧붙이고,
 *   **하나도 못 나가는 회에는 초록으로 칠하지 않는다.** 판정을 두 벌로 만들지 않는다 —
 *   백엔드에 어댑터가 생기면 `brokerSupport` 한 곳이 바뀌고 이 칸도 같이 사라진다.
 *
 * ★정지 실패(`stopNotice`)를 여기서 세지 않는 이유★ 그 계좌는 «못 멈춘» 것이라 DB 가
 * 'running' 인 채로 남고 **엔진이 실제로 아직 돈다**(`instance_manager._mark_stop_failure`).
 * 「가동 아님」으로 세면 거꾸로 된 거짓말이 된다 — 그 갈래는 배너·대시보드가 말한다.
 */

import { isDeadInstance, DEAD_INSTANCE_MARK } from './deadInstanceNotice'
import {
  INSTANCE_ADD_WHERE, PORTFOLIO_PANEL_TITLE, INSTANCE_ADD_BUTTON_LABEL,
  DASHBOARD_MAIN_TAB_LABEL,
} from './instanceStartGuide'

export type SystemRunTone =
  /** 목록을 못 읽었다 — 가동 중인지 아닌지 모른다. 초록으로 칠하지 않는다. */
  | 'unknown'
  /** 읽었고 연결된 계좌가 없다. */
  | 'none'
  /** 읽었고 가동 중인 계좌가 0개다. */
  | 'off'
  /** 읽었고 가동 중인 계좌가 있다. */
  | 'on'
  /** 읽었지만 «가동 중» 인 계좌가 전부 주문이 나갈 수 없는 계좌다 — 초록으로 칠하지 않는다. */
  | 'blind'

export interface SystemRunStateInput {
  /**
   * 인스턴스 목록. 스토어가 들고 있는 것 그대로.
   * `brokerType` 은 **주문이 나갈 수 있는 계좌인가**를 같은 판정으로 재기 위해 읽는다
   * (`isDeadInstance`). 없으면 «모른다» 이므로 죽었다고 세지 않는다(§178).
   */
  instances: Array<{ status?: string | null; brokerType?: string | null }>
  /** 목록을 한 번이라도 받아 봤는가(`useAppStore.instancesLoaded`). */
  loaded?: boolean
}

export interface SystemRunStateView {
  tone: SystemRunTone
  /** 점·글씨를 초록(profit)으로 칠할지. **모르면 칠하지 않는다.** */
  active: boolean
  /** 굵은 한 줄. */
  label: string
  /** 그 아래 작은 줄. 무엇을 보고 있는지 / 무엇을 해야 하는지. */
  note: string
  /** 마우스를 올렸을 때의 전체 문장(좁은 자리라 note 를 줄인 대신). */
  title: string
  /** 오른쪽 버튼 문구. **빈 문자열이면 버튼을 그리지 않는다.** */
  actionText: string
  /**
   * 그 버튼에 마우스를 올렸을 때의 문장.
   *
   * ★화면이 직접 지지 않게 여기서 말한다★ 종전엔 `RunningStatus` 가 「통합 대시봐드에서
   * 계좌별로 시작·중지합니다」 한 벏을 **모든 갈래에** 붙여, 계좌가 0개인 고객에게도
   * 「계좌별로 시작·중지」를 읽혔다 — 시작할 계좌가 없는 사람에게 할 말이 아니다.
   */
  actionTitle: string
  /** 「가동 중」으로 세어졌지만 주문이 한 건도 나갈 수 없는 계좌 수. 없으면 0. */
  blind: number
}

/**
 * 작은 줄에 붙는 표식. **숫자를 여기 적지 않는다** — 이 칸은 폭이 좁아
 * (`StockInfoBar` 를 밀지 않아야 한다) 한 글자만 걸어 두고, 몇 대인지와 왜인지는
 * 툴팁·첫 화면 배너·통합 대시보드 표가 말한다. 글리프는 탭줄·배너와 같은 것을 쓴다
 * (`DEAD_INSTANCE_MARK`).
 */
const BLIND_MARK = DEAD_INSTANCE_MARK

/** 계좌가 있는 회의 버튼 툴합 — 종전에 화면이 들고 있던 그 한 줄 그대로다. */
const ACTION_TITLE_MANAGE = `「${DASHBOARD_MAIN_TAB_LABEL}」에서 계좌별로 시작·중지합니다`

/**
 * 계좌가 **하나도 없는** 회의 버튼 툴합.
 *
 * ★자리 이름을 여기서 «짓지» 않는다★ PC 에서 계좌를 만들러 갈 자리는
 * `instanceStartGuide` 한 벌(`INSTANCE_ADD_WHERE`)이다. 이 버튼은 그 자리가 서 있는
 * 통합 대시봐드로 보낸다.
 */
const ACTION_TITLE_ADD =
  `「${DASHBOARD_MAIN_TAB_LABEL}」 탭으로 이동합니다 — 「${PORTFOLIO_PANEL_TITLE}」의 `
  + `[${INSTANCE_ADD_BUTTON_LABEL}]로 계좌를 만들 수 있습니다.`

/** 가동으로 세는 상태. 통합 대시보드의 판정(`inst.status === 'running'`)과 같은 한 벌. */
function isRunning(status?: string | null): boolean {
  return status === 'running'
}

/**
 * ★'모른다' 를 '정지' 로도 '실행 중' 으로도 단정하지 않는다★ 이 함수의 유일한 규칙이다.
 * 셀 수 있을 때만 숫자를 말하고, 못 세면 왜 못 셌는지 말한다.
 */
export function systemRunStateView(input: SystemRunStateInput): SystemRunStateView {
  const instances = input.instances ?? []
  const total = instances.length
  const runningRows = instances.filter((i) => isRunning(i.status))
  const running = runningRows.length
  // ★「가동」 중에서 **주문이 나갈 수 없는** 계좌를 따로 센다★ 판정은 대시보드 표·탭줄·
  //   첫 화면 배너와 같은 한 벌(`isDeadInstance` → `brokerSupport`)이다. 모르는
  //   `brokerType` 은 세지 않는다 — 근거 없이 죽었다고 말하지 않는다(§178).
  const blind = runningRows.filter((i) => isDeadInstance(i)).length

  // ★데이터가 플래그보다 우선★ 목록이 손에 있으면 `loaded` 가 false 여도 그것으로 센다 —
  //   다른 경로로 채워진 실제 계좌를 '모름' 으로 숨기지 않는다.
  if (total === 0) {
    if (!input.loaded) {
      return {
        tone: 'unknown',
        active: false,
        label: '확인 필요',
        note: '연결 확인',
        title: '계좌 상태를 아직 읽지 못했습니다 — 로그인과 서버 연결을 확인해주세요.',
        actionText: '',
        actionTitle: '',
        blind: 0,
      }
    }
    // ★계좌를 만들러 갈 자리를 이 패널이 짚고, 보낸다★
    //   종전엔 `actionText: ''` 라 **버튼이 없었다** — 나머지 다섯 갈래는 전부 [관리] 를
    //   내는데, 정작 **가장 갈 곳이 필요한 회**(계좌 0개)만 회색 글자만 서 있었다.
    //   그 글자도 「위 인스턴스 탭줄의 [+ 추가]」를 짚었는데, 계좌가 0개인 회의 탭줄은
    //   `InstanceTabBar:236~247` 에서 「+ 증권사 추가」를 그린다 — 「[+ 추가]」라는 글자는
    //   그 자리에 없다(그것은 대시보드 표 머리의 버튼이다). 자리 이름은 여기서 짓지 않고
    //   `instanceStartGuide` 한 벌(`INSTANCE_ADD_WHERE`)을 그대로 쓴다.
    return {
      tone: 'none',
      active: false,
      label: '계좌 없음',
      note: '연결 0개',
      title: `연결된 계좌가 없습니다 — ${INSTANCE_ADD_WHERE} 에서 만들 수 있습니다.`,
      actionText: '계좌 추가',
      actionTitle: ACTION_TITLE_ADD,
      blind: 0,
    }
  }

  if (running === 0) {
    return {
      tone: 'off',
      active: false,
      label: '정지',
      note: `가동 0/${total}`,
      title: `연결된 계좌 ${total}개 중 가동 중인 계좌가 없습니다 — 통합 대시보드에서 계좌별로 시작합니다.`,
      actionText: '관리',
      actionTitle: ACTION_TITLE_MANAGE,
      blind: 0,
    }
  }

  // ★가동으로 세어진 계좌가 **전부** 주문이 못 나가는 계좌다★ 여기서 초록을 켜면
  //   한 화면 안에서 첫 화면 배너·대시보드 표와 정반대 말을 하게 된다.
  if (blind === running) {
    return {
      tone: 'blind',
      active: false,
      label: '매매 안 됨',
      note: `가동 ${running}/${total} ${BLIND_MARK}`,
      title:
        `가동 중으로 표시된 계좌 ${running}개가 모두 서버에 붙을 수 없는 증권사로 만들어져 `
        + '시세·잔고·주문이 한 건도 되지 않습니다 — 통합 대시보드 계좌 표에서 사유를 확인해 주세요.',
      actionText: '관리',
      actionTitle: ACTION_TITLE_MANAGE,
      blind,
    }
  }

  // 일부만 못 나가는 회 — 진짜로 매매하는 계좌가 남아 있으니 초록은 켜되, 몇 대가
  // 헛돌고 있는지 숫자로 같이 적는다. 「가동 3/3」만 보고 다 도는 줄 알면 안 된다.
  if (blind > 0) {
    return {
      tone: 'on',
      active: true,
      label: '실행 중',
      note: `가동 ${running}/${total} ${BLIND_MARK}`,
      title:
        `연결된 계좌 ${total}개 중 ${running}개가 가동 중입니다. 그중 ${blind}개는 서버에 `
        + '붙을 수 없는 증권사로 만들어져 시세·잔고·주문이 한 건도 되지 않습니다 — '
        + '통합 대시보드 계좌 표에서 사유를 확인해 주세요.',
      actionText: '관리',
      actionTitle: ACTION_TITLE_MANAGE,
      blind,
    }
  }

  return {
    tone: 'on',
    active: true,
    label: '실행 중',
    note: `가동 ${running}/${total}`,
    title: `연결된 계좌 ${total}개 중 ${running}개가 가동 중입니다 — 통합 대시보드에서 계좌별로 중지합니다.`,
    actionText: '관리',
    actionTitle: ACTION_TITLE_MANAGE,
    blind: 0,
  }
}
