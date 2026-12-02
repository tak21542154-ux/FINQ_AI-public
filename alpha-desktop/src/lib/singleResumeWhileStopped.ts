/**
 * PC — 전략 한 줄의 [재개] 를 «멈춰 있는 계좌» 에서 누를 때 먼저 할 말.
 *
 * ★근거(2026-09-17 · 소스로 셌다, 추측 0건)★ 같은 위험을 두고 제품이 **두 가지로**
 * 행동한다. 폰은 직전 조각(`c3c7613f6`)이 닫았고, 그 조각이 「PC 에도 같은 구멍이
 * 그대로 있다」고 백로그에 남긴 자리(ˢʳˢ-a)가 여기다.
 *  · 일괄 재개(`POST /api/instances/{id}/resume-strategies`) — 백엔드가 계좌가
 *    `running` 이 아니면 **아무것도 켜지 않고** `{ok:false, reason:'instance_not_running'}`
 *    을 돌려준다. 그 이유를 라우트가 직접 적어 두었다(`instances.py:1710`):
 *    「예약매매 루프는 `ScheduledStrategy.status` 만 보고 `TradingInstance.status` 는
 *    보지 않는다 — 멈춰 있는 계좌의 전략을 켜면 화면은 '중지' 인데 실계좌로 주문이
 *    나간다(§178)」. PC 도 그 말을 그대로 띄운다(`instanceResumeStrategies`).
 *  · 전략별 [재개](`POST /api/strategies/scheduled/{id}/resume`) — **그 검사가 한 줄도
 *    없다**(`scheduled_strategy.py:1390`). PC 의 두 자리
 *    (`ScheduledStrategyPanel`·`StrategyRunList`)는 계좌 상태를 보는 줄이 0건이었다.
 *
 * ★예약매매 엔진이 계좌 상태를 안 본다는 것은 확인했다★ `scheduled_strategy_engine`
 * 이 `TradingInstance` 를 읽는 자리는 증권사 어댑터를 만들 때뿐이고
 * (`_evaluate_one`·`_get_reconcile_broker`), `inst.status` 를 보는 곳은 0곳이다.
 * 그래서 계좌가 'stopped' 여도 되살린 전략은 제 주기로 주문을 낸다.
 *
 * ★막지 않는다 — 말하고 고객이 고른다★ 보유 중인 종목의 청산 감시를 되살려야 하는
 * 자리가 있고(장 마감 뒤 국내주식·주말 코인은 계좌를 켤 수 없다), 서버가 허용하는
 * 일을 화면이 임의로 없애면 고객이 할 수 있던 일이 줄어든다. 대신 **누르기 전에**
 * 무슨 일이 일어나는지 사실대로 말한다.
 *
 * ★모르면 «모른다고» 말한다(§178)★ 계좌를 못 찾으면 상태를 지어내지 않는다. 다만
 * 2026-09-17(ˢʳˢ-c¹) 부터 **그냥 입을 다물지도 않는다** — 목록을 «읽다 실패한» 것이
 * 확인되면(`instancesLoadError`) 조건부로 말한다(`unknownStateWarning`). 계좌를 가장
 * 모르는 갈래가 경고가 가장 없는 갈래이던 것이 종전의 구멍이었다. 아직 «안 읽었을»
 * 뿐이면 종전대로 한 글자도 안 띄운다.
 *
 * ★판정은 폰과 같은 한 벌의 «규약»이다★ 문구·갈래는 `alpha-mobile/src/lib/
 * singleResumeWhileStopped.ts` 와 맞춘다. 다른 것은 계좌를 찾는 열쇠뿐이다 —
 * PC 스토어의 `TradingInstance.id` 는 로컬 문자열이고 백엔드 키는 `backendId` 다
 * (`scheduledRowDead` 와 같은 규약).
 */

import { INSTANCE_LIST_WHERE, INSTANCE_START_WHERE } from './instanceStartGuide'

/** 이 판정에 필요한 계좌 한 벌 — 스토어의 `TradingInstance` 가 그대로 들어맞는다. */
export interface ResumeGuardInstance {
  backendId?: number
  name?: string | null
  status?: string | null
  isMock?: boolean
}

export interface SingleResumeWarning {
  /** 확인 대화상자 제목 */
  title: string
  /** 본문 — 무슨 일이 일어나는지 */
  text: string
  /** 그대로 진행하는 버튼에 적을 글자 */
  confirmLabel: string
  /** 계좌 «상태를 모르는» 채로 띄우는 경고인가 — 문구가 조건부임을 부르는 쪽이 안다. */
  unknownState: boolean
}

const INSTANCE_STATUS_LABEL: Record<string, string> = {
  paused: '일시정지',
  stopped: '중지',
  error: '오류',
}

/**
 * 전략 한 건을 지금 재개해도 되는지 — 계좌가 멈춰 있으면 띄울 경고를 만든다.
 *
 * @returns 경고가 필요 없으면(계좌가 가동 중이거나, 계좌 상태를 모를 때) `null`.
 */
export function singleResumeWarning(input: {
  instanceId: number | null | undefined
  instances: ReadonlyArray<ResumeGuardInstance> | null | undefined
  /** 줄에 적힌 종목 이름 — 어느 전략인지 밝히는 데만 쓴다. 없으면 생략한다. */
  symbolLabel?: string | null
  /**
   * 계좌 목록 조회가 **실패했을 때** 그 사유(스토어의 `instancesLoadError`).
   * 비어 있으면 「아직 안 읽었다」로 보고 종전대로 아무 말도 하지 않는다.
   */
  instancesError?: string | null
}): SingleResumeWarning | null {
  const id = input.instanceId
  if (typeof id !== 'number' || !Number.isFinite(id) || id <= 0) return null

  const list = Array.isArray(input.instances) ? input.instances : null
  const inst = list ? list.find((x) => x?.backendId === id) : undefined
  if (!inst) return unknownStateWarning(input.instancesError, input.symbolLabel)

  const raw = typeof inst.status === 'string' ? inst.status.trim() : ''
  if (!raw) return null // 상태를 모른다 — 지어내지 않는다.
  if (raw === 'running') return null

  const stateLabel = INSTANCE_STATUS_LABEL[raw] || raw
  const rawName = typeof inst.name === 'string' ? inst.name.trim() : ''
  const account = rawName ? `「${rawName}」 계좌` : '이 전략의 계좌'

  // ★모의계좌에 실주문이 나간다고 말하지 않는다(§178)★ 겁을 주는 것이 목적이 아니다.
  const orderWord = inst.isMock === true ? '모의투자 주문' : '실계좌 주문'
  const symbol = (input.symbolLabel || '').trim()
  const which = symbol ? `${symbol} 전략을 ` : '이 전략을 '

  return {
    title: `${account}가 «${stateLabel}» 상태입니다`,
    text:
      `${which}지금 재개하면, 예약매매는 계좌 상태와 상관없이 제 주기로 돌기 때문에 ` +
      `계좌가 «${stateLabel}» 인 채로 ${orderWord}가 나갈 수 있습니다. ` +
      `계좌를 다시 쓰실 생각이면 ${INSTANCE_START_WHERE} 을 먼저 눌러 주세요. ` +
      '보유 중인 종목의 청산 감시만 되살리려는 것이라면 그대로 진행하셔도 됩니다.',
    confirmLabel: '그래도 재개',
    unknownState: false,
  }
}

/**
 * 계좌 목록을 **못 읽은** 갈래에서 할 말 (2026-09-17 · BACKLOG ˢʳˢ-c¹).
 *
 * ★여기가 종전에 가장 조용했던 자리다★ 목록을 못 읽으면 위 판정은 계좌를 못 찾아
 * `null` 이 된다 — 즉 **계좌를 가장 모르는 상태에서 경고가 0건**이었고, 그대로 실주문이
 * 나갈 수 있는 길이 열려 있었다. 폰은 같은 구멍을 `8ff8f5dc2` 가 닫았다.
 *
 * ★그렇다고 「중지 상태입니다」라고 하면 그건 거짓말이다(§178)★ 계좌가 잘 돌고 있을
 * 수도 있다. 그래서 **아는 것만** 적는다 —
 *  ⑴ 계좌 상태를 확인하지 못했다(사유 그대로).
 *  ⑵ 예약매매는 계좌 상태와 상관없이 제 주기로 돈다(코드에서 확인한 사실).
 *  ⑶ 그래서 «만약» 계좌가 멈춰 있다면 화면이 멈춘 채로 주문이 나갈 수 있다.
 *
 * ★모의/실계좌를 가르지 않는다★ `isMock` 을 못 읽었으므로 「실계좌 주문」이라고
 * 단정하지 않는다. 그냥 「주문」이다.
 *
 * ★«아직 안 읽음» 은 겁주지 않는다★ 사유가 없으면 `null` — 부팅 몇 초 동안 목록이
 * 아직 안 온 것을 실패라고 말하면, 실제로 실패했을 때 고객이 그 말을 안 믿는다.
 */
function unknownStateWarning(
  instancesError: string | null | undefined,
  symbolLabel: string | null | undefined,
): SingleResumeWarning | null {
  const why = typeof instancesError === 'string' ? instancesError.trim() : ''
  if (!why) return null

  const symbol = (symbolLabel || '').trim()
  const which = symbol ? `${symbol} 전략을 ` : '이 전략을 '

  return {
    title: '계좌 상태를 확인하지 못했습니다',
    text:
      `${why}\n\n` +
      `${which}지금 재개하면, 예약매매는 계좌 상태와 상관없이 제 주기로 돌기 때문에 ` +
      '계좌가 멈춰 있는 상태라면 멈춰 있는 채로 주문이 나갈 수 있습니다. ' +
      '지금은 계좌를 읽지 못해 어느 쪽인지 말씀드릴 수 없습니다 — ' +
      `${INSTANCE_LIST_WHERE}에서 상태를 확인하신 뒤 누르시길 권합니다.`,
    confirmLabel: '그래도 재개',
    unknownState: true,
  }
}

/**
 * `window.confirm` 한 칸에 담을 문장 — 제목·본문·물음을 한 벌로 만든다.
 *
 * ★PC 에는 폰의 세 버튼 대화상자가 없다★ 버튼 글자를 못 바꾸므로, 진행하는 쪽이
 * 무엇인지 마지막 줄에 적어 [확인] 이 무엇을 뜻하는지 남지 않게 한다.
 */
export function singleResumeConfirmText(w: SingleResumeWarning): string {
  return `${w.title}\n\n${w.text}\n\n[확인] 을 누르면 «${w.confirmLabel}» 입니다.`
}

/**
 * 누르는 그 순간에 **계좌를 다시 읽어 보고** 판정한다. (2026-09-17 · BACKLOG ˢʳˢ-c¹ᵃ)
 *
 * ★고치는 것★ 위 판정은 「목록을 읽다 실패했다」를 사실대로 말하지만, PC 에는 그 자리에서
 * **다시 읽을 길이 없었다.** 부팅 토스트의 [다시 시도] 는 토스트가 사라지면 누를 데가
 * 없고, 매매 화면은 조건부 렌더라 로그아웃 말고는 재마운트가 없다 — 즉 한 번 실패하면
 * 앱을 다시 켜기 전까지 고객은 **영영 계좌 상태를 모르는 채로** [재개] 를 눌러야 했다.
 * 폰에는 경고 상자에 [계좌 다시 확인] 이 있다(`instsEpoch`). PC 는 버튼을 놓을 상자가
 * 없으므로(경고가 `window.confirm` 한 칸이다) **누르는 동작 자체에** 다시 읽기를 붙인다.
 *
 * ★평소에는 한 번도 안 부른다★ 다시 읽는 것은 「읽다 실패한 사유가 남아 있을 때」뿐이다.
 * 계좌를 이미 읽은 화면에서는 호출 0회 — 종전과 완전히 같은 길로 지나간다.
 *
 * ★다시 읽어서 성공하면 그쪽이 이긴다★ 새 목록으로 판정하므로, 계좌가 실은 `running`
 * 이었다면 경고 없이 바로 재개된다(고객이 할 수 있던 일을 잃지 않는다). 멈춰 있었다면
 * 「확인하지 못했다」는 조건부 문장 대신 **정확한 상태**로 말한다.
 *
 * ★다시 읽어서 또 실패하면 사유를 «새것»으로 바꾼다★ 방금 잰 사유가 더 참이다.
 */
export async function singleResumeWarningWithRefresh(input: {
  instanceId: number | null | undefined
  instances: ReadonlyArray<ResumeGuardInstance> | null | undefined
  symbolLabel?: string | null
  instancesError?: string | null
  /** 계좌 목록을 다시 읽는다 — 성공하면 새 목록, 실패하면 새 사유. */
  reload: () => Promise<{
    instances: ReadonlyArray<ResumeGuardInstance> | null
    error: string | null
  }>
}): Promise<SingleResumeWarning | null> {
  const why = typeof input.instancesError === 'string' ? input.instancesError.trim() : ''
  if (!why) {
    // 읽다 실패한 적이 없다 — 다시 읽을 이유가 없다(호출 0회).
    return singleResumeWarning(input)
  }

  let instances = input.instances
  let error: string | null = why
  try {
    const r = await input.reload()
    if (r?.instances) {
      instances = r.instances
      error = null
    } else if (typeof r?.error === 'string' && r.error.trim()) {
      error = r.error.trim()
    }
  } catch {
    // 다시 읽기 자체가 터졌다 — 알던 사유를 그대로 쓴다(없던 사실을 만들지 않는다).
  }

  return singleResumeWarning({
    instanceId: input.instanceId,
    instances,
    symbolLabel: input.symbolLabel,
    instancesError: error,
  })
}
