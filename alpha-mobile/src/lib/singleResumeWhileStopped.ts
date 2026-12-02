/**
 * 폰 — 전략 카드의 [전략 재개] 를 «멈춰 있는 계좌» 에서 누를 때 먼저 할 말.
 *
 * ★근거(2026-09-17 · 소스로 셌다, 추측 0건)★ 같은 위험을 두고 이 화면이 **두 가지로**
 * 행동하고 있었다.
 *  · 일괄 재개(`POST /api/instances/{id}/resume-strategies`) — 백엔드가 계좌가
 *    `running` 이 아니면 **아무것도 켜지 않고** `{ok:false, reason:'instance_not_running'}`
 *    을 돌려준다. 그 이유를 라우트가 직접 적어 두었다: 「예약매매 루프는
 *    `ScheduledStrategy.status` 만 보고 `TradingInstance.status` 는 보지 않는다 —
 *    멈춰 있는 계좌의 전략을 켜면 화면은 '중지' 인데 실계좌로 주문이 나간다」.
 *    폰도 그 말을 그대로 띄운다(`instanceResumeStrategies`).
 *  · 전략별 [전략 재개](`POST /api/strategies/scheduled/{id}/resume`) — **그 검사가
 *    한 줄도 없다.** `status === 'paused'` 만 보고 그대로 켠다.
 *
 * 그리고 이 화면은 일괄 재개가 막혔을 때 고객에게 **「아래에서 전략별로 [전략 재개] 를
 * 눌러 주세요」** 라고 안내한다. 즉 위험하다고 말해 놓은 자리를 피해 그 위험으로
 * 고객을 직접 안내하고 있었다.
 *
 * ★예약매매 엔진이 계좌 상태를 안 본다는 것은 실제로 확인했다★
 * `scheduled_strategy_engine` 이 `TradingInstance` 를 읽는 자리는 **증권사 어댑터를
 * 만들 때뿐**이고(`_evaluate_one`·`_get_reconcile_broker`), `inst.status` 를 보는 곳은
 * 0곳이다. 그래서 계좌가 'stopped' 여도 되살린 전략은 제 주기로 주문을 낸다.
 *
 * ★막지 않는다 — 말하고 고객이 고른다★ 보유 중인 전략의 청산 감시를 되살려야 하는
 * 자리가 있고, 서버가 허용하는 일을 화면이 임의로 없애면 고객이 할 수 있던 일이
 * 줄어든다. 대신 **누르기 전에** 무슨 일이 일어나는지 사실대로 말한다.
 *
 * ★모르면 말하지 않는다(§178)★ 계좌 목록을 못 읽었거나 그 `instance_id` 가 목록에
 * 없으면 `null` 이다 — 상태를 모르는 채 「중지 상태입니다」라고 하면 그것이 거짓말이다.
 */

import { INSTANCE_LIST_WHERE, INSTANCE_START_WHERE } from './instanceStartGuide';

export interface ResumeGuardInstanceLike {
  id?: unknown;
  name?: unknown;
  status?: unknown;
  is_mock?: unknown;
}

export interface SingleResumeWarning {
  /** 확인 대화상자 제목 */
  title: string;
  /** 본문 — 무슨 일이 일어나는지 */
  text: string;
  /** 그대로 진행하는 버튼에 적을 글자 */
  confirmLabel: string;
  /**
   * 계좌 상태를 **읽어서** 판정했으면 `false`, 계좌를 못 읽어 「모른다」고 말하는
   * 것이면 `true`. 화면이 말투를 가릴 일은 없지만, 시험이 두 갈래를 섞지 않게 한다.
   */
  unknownState: boolean;
}

const INSTANCE_STATUS_LABEL: Record<string, string> = {
  paused: '일시정지',
  stopped: '중지',
  error: '오류',
};

function idOf(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * 전략 한 건을 지금 재개해도 되는지 — 계좌가 멈춰 있으면 띄울 경고를 만든다.
 *
 * @returns 경고가 필요 없으면(계좌가 가동 중이거나, 계좌 상태를 모를 때) `null`.
 */
export function singleResumeWarning(input: {
  instanceId: unknown;
  instances: ReadonlyArray<ResumeGuardInstanceLike> | null | undefined;
  /** 카드에 적힌 종목 이름 — 어느 전략인지 밝히는 데만 쓴다. 없으면 생략한다. */
  symbolLabel?: string | null;
  /**
   * 계좌 목록 조회가 **실패했을 때** 그 사유(`instsError`). 비어 있으면 「아직 안
   * 읽었다」로 보고 종전대로 아무 말도 하지 않는다.
   */
  instancesError?: string | null;
}): SingleResumeWarning | null {
  const id = idOf(input.instanceId);
  if (id <= 0) return null;

  const list = Array.isArray(input.instances) ? input.instances : null;
  const inst = list ? list.find((x) => idOf(x?.id) === id) : undefined;
  if (!inst) return unknownStateWarning(input.instancesError, input.symbolLabel);

  const raw = typeof inst.status === 'string' ? inst.status.trim() : '';
  if (!raw) return null; // 상태를 모른다 — 지어내지 않는다.
  if (raw === 'running') return null;

  const stateLabel = INSTANCE_STATUS_LABEL[raw] || raw;
  const rawName = typeof inst.name === 'string' ? inst.name.trim() : '';
  const account = rawName ? `「${rawName}」 계좌` : '이 전략의 계좌';

  // ★모의계좌에 실주문이 나간다고 말하지 않는다(§178)★ 겁을 주는 것이 목적이 아니다.
  const orderWord = inst.is_mock === true ? '모의투자 주문' : '실계좌 주문';
  const symbol = (input.symbolLabel || '').trim();
  const which = symbol ? `${symbol} 전략을 ` : '이 전략을 ';

  return {
    title: `${account}가 «${stateLabel}» 상태입니다`,
    text:
      `${which}지금 재개하면, 예약매매는 계좌 상태와 상관없이 제 주기로 돌기 때문에 ` +
      `계좌가 «${stateLabel}» 인 채로 ${orderWord}가 나갈 수 있습니다. ` +
      `계좌를 다시 쓰실 생각이면 ${INSTANCE_START_WHERE} 을 먼저 눌러 주세요. ` +
      '보유 중인 종목의 청산 감시만 되살리려는 것이라면 그대로 진행하셔도 됩니다.',
    confirmLabel: '그래도 재개',
    unknownState: false,
  };
}

/**
 * 계좌 목록을 **못 읽은** 갈래에서 할 말 (2026-09-17 · BACKLOG ˢʳˢ-c).
 *
 * ★여기가 종전에 가장 조용했던 자리다★ 계좌를 못 읽으면 일괄 재개 버튼이 사라지고,
 * 화면은 그 자리에서 고객에게 **「아래에서 전략별로 [전략 재개] 를 눌러 주세요」** 라고
 * 안내했다. 그런데 계좌 상태를 모르니 위 경고는 한 글자도 안 뜬다 — 즉 **가장 모르는
 * 상태에서 가장 아무 말 없이** 실주문이 나갈 수 있는 길로 고객을 보내고 있었다.
 *
 * ★그렇다고 「중지 상태입니다」라고 하면 그건 거짓말이다(§178)★ 계좌가 잘 돌고 있을
 * 수도 있다. 그래서 **아는 것만** 적는다 —
 *  ⑴ 계좌 상태를 확인하지 못했다(사유 그대로).
 *  ⑵ 예약매매는 계좌 상태와 상관없이 제 주기로 돈다(이건 코드에서 확인한 사실이다).
 *  ⑶ 그래서 «만약» 계좌가 멈춰 있다면 화면이 멈춘 채로 주문이 나갈 수 있다.
 *
 * ★모의/실계좌를 가르지 않는다★ `is_mock` 을 못 읽었으므로 「실계좌 주문」이라고
 * 단정하지 않는다. 그냥 「주문」이다.
 */
function unknownStateWarning(
  instancesError: string | null | undefined,
  symbolLabel: string | null | undefined,
): SingleResumeWarning | null {
  const why = typeof instancesError === 'string' ? instancesError.trim() : '';
  if (!why) return null; // 아직 안 읽었을 뿐이다 — 겁주지 않는다.

  const symbol = (symbolLabel || '').trim();
  const which = symbol ? `${symbol} 전략을 ` : '이 전략을 ';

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
  };
}
