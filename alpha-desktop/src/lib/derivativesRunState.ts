/**
 * 선물옵션 주문 패널(`DerivativesOrderPanel`) 맨 아래 **시스템 트레이딩 줄**을 실제 상태에서 만든다.
 *
 * ★고치기 전에 있던 것★ 그 자리는 `useAppStore.isRunning` **로컬 불리언 하나**로 그렸다.
 *  · `onClick={() => setRunning(!isRunning)}` — 스토어만 뒤집는다. 「▶ 선물옵션 시스템
 *    트레이딩 시작」을 눌러도 **전략은 하나도 시작되지 않고**, 「⏹ 중지」를 누른 고객은
 *    멈춘 줄 알고 자리를 뜨는데 예약 전략은 그대로 감시·주문한다.
 *  · 그 아래 「🟡 선물옵션 시스템 트레이딩 — 실주문은 실키 검증 후 동작」 안내 블록도
 *    같은 가짜 값으로 켜졌다. 즉 **계좌 사실과 무관하게** 뜨고 꺼졌다(§178).
 *  · 초기값이 `false` 라, 이 계좌가 실제로 가동 중이어도 패널을 열면 늘 「시작」이었다.
 *
 * 화면㉒(`2c79fa8e`, 좌상단 `RunningStatus`)와 **같은 결함의 짝**이다. 다만 저기는 계좌
 * 전체를 세는 자리고 여기는 **주문 패널이 지금 보고 있는 인스턴스 하나**의 자리라,
 * `status` 를 뭉개지 않고 갈래대로(`paused`·`error`까지) 말한다.
 *
 * 새 조회를 붙이지 않는다 — 패널이 이미 들고 있는 `instances.find(activeInstanceId)` 만 본다.
 * ★여기서 시작/중지를 만들지 않는다★ 국내 선물옵션은 실주문이 **미검증 스캐폴딩**이라
 * (`types/index.ts` · 이 패널 머리말) 더욱, 진짜 시작/중지는 통합 대시보드의 계좌별
 * 버튼(`UnifiedDashboard.handleToggle` → 백엔드 start/stop) 하나뿐이고 이 줄은 그리로 보낸다.
 */

export type DerivativesRunTone =
  /** 계좌를 못 읽었거나 status 가 우리가 아는 값이 아니다 — 가동 여부를 단정하지 않는다. */
  | 'unknown'
  /** 읽었고 이 패널이 볼 계좌가 없다. */
  | 'none'
  /** 멈춰 있다. */
  | 'stopped'
  /** 일시정지. */
  | 'paused'
  /** 오류로 멈췄다. */
  | 'error'
  /** 가동 중. */
  | 'on'

export interface DerivativesRunStateInput {
  /** 주문 패널이 보고 있는 인스턴스. 없으면 `null`/`undefined`. */
  instance?: { status?: string | null; runningStrategies?: number | null } | null
  /** 인스턴스 목록을 한 번이라도 받아 봤는가(`useAppStore.instancesLoaded`). */
  loaded?: boolean
}

export interface DerivativesRunStateView {
  tone: DerivativesRunTone
  /** 초록(profit)으로 강조할지. **모르면 강조하지 않는다.** */
  active: boolean
  /** 굵은 한 줄. */
  label: string
  /** 그 아래 작은 줄 — 지금 무엇을 해야 하는지. */
  note: string
  /** 마우스를 올렸을 때의 전체 문장. */
  title: string
  /** 버튼 문구. **빈 문자열이면 버튼을 그리지 않는다**(보낼 곳이 없다). */
  actionText: string
  /** 「실주문은 실키 검증 후 동작」 안내 블록을 켤지 — **실제로 가동 중일 때만**. */
  showLiveCaveat: boolean
}

const DASHBOARD = '통합 대시보드'

/**
 * ★'모른다' 를 '정지' 로도 '가동 중' 으로도 단정하지 않는다★ 이 함수의 유일한 규칙이다.
 */
export function derivativesRunStateView(input: DerivativesRunStateInput): DerivativesRunStateView {
  const inst = input.instance

  if (!inst) {
    if (!input.loaded) {
      return {
        tone: 'unknown',
        active: false,
        label: '가동 상태 확인 필요',
        note: '계좌 목록을 아직 읽지 못했습니다',
        title: '계좌 상태를 아직 읽지 못했습니다 — 로그인과 서버 연결을 확인해주세요.',
        actionText: '',
        showLiveCaveat: false,
      }
    }
    return {
      tone: 'none',
      active: false,
      label: '연결된 계좌 없음',
      note: '위 인스턴스 탭줄의 [+ 추가]로 계좌를 연결해주세요',
      title: '이 패널이 볼 계좌가 없습니다 — 계좌를 연결해야 시스템 트레이딩을 시작할 수 있습니다.',
      actionText: '',
      showLiveCaveat: false,
    }
  }

  switch (inst.status) {
    case 'running': {
      const n = inst.runningStrategies
      // ★0 을 집계 결과처럼 말하지 않는다★ `runningStrategies` 는 동기화 플래그가 없어
      //   '아직 못 받은 0' 과 '받아 보니 0' 이 구분되지 않는다 — 셀 수 있을 때만 센다.
      const note = typeof n === 'number' && n > 0
        ? `실행 중인 전략 ${n}개 · 중지는 ${DASHBOARD}에서`
        : `중지는 ${DASHBOARD}에서 계좌별로 합니다`
      return {
        tone: 'on',
        active: true,
        label: '시스템 트레이딩 가동 중',
        note,
        title: `이 계좌는 가동 중입니다 — 중지는 ${DASHBOARD}의 계좌별 [⏹ 중지]로 합니다.`,
        actionText: `${DASHBOARD}로 이동`,
        showLiveCaveat: true,
      }
    }
    case 'paused':
      return {
        tone: 'paused',
        active: false,
        label: '일시정지',
        note: `재개는 ${DASHBOARD}에서 합니다`,
        title: `이 계좌는 일시정지 상태입니다 — 재개는 ${DASHBOARD}의 계좌별 버튼으로 합니다.`,
        actionText: `${DASHBOARD}로 이동`,
        showLiveCaveat: false,
      }
    case 'error':
      return {
        tone: 'error',
        active: false,
        label: '오류로 멈춤',
        note: `${DASHBOARD}에서 사유를 확인해주세요`,
        title: `이 계좌는 오류로 멈춰 있습니다 — ${DASHBOARD}에서 사유를 확인하고 다시 시작해주세요.`,
        actionText: `${DASHBOARD}로 이동`,
        showLiveCaveat: false,
      }
    case 'stopped':
      return {
        tone: 'stopped',
        active: false,
        label: '정지',
        note: `시작은 ${DASHBOARD}에서 계좌별로 합니다`,
        title: `이 계좌는 정지 상태입니다 — 시작은 ${DASHBOARD}의 계좌별 [▶ 시작]으로 합니다.`,
        actionText: `${DASHBOARD}로 이동`,
        showLiveCaveat: false,
      }
    default:
      // ★모르는 status 문자열을 '정지' 로 읽지 않는다★ 계좌는 손에 있으니 보낼 곳은 있다.
      return {
        tone: 'unknown',
        active: false,
        label: '가동 상태 확인 필요',
        note: `${DASHBOARD}에서 이 계좌의 상태를 확인해주세요`,
        title: '이 계좌의 가동 상태를 확인하지 못했습니다 — 통합 대시보드에서 확인해주세요.',
        actionText: `${DASHBOARD}로 이동`,
        showLiveCaveat: false,
      }
  }
}
