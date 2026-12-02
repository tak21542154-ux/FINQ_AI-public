/**
 * instanceStopResult.ts — 웹 트레이딩 ⟪왼쪽 기둥 계좌 목록⟫ 의 [정지] 결과를
 * ★고객 말로★ 옮기는 한 벌. 화면에서 판정을 만들지 않는다(§178).
 *
 * ★왜 웹에 생겼는가(2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★백엔드 `POST /api/instances/{id}/stop` 은 ⟪실패해도 HTTP 200⟫ 이다★
 *    라우트(`app/api/routes/instances.py:856`)는 `instance_manager.stop_instance`
 *    가 돌려준 dict 를 ★그대로★ `return` 한다(400 은 `ValueError` 갈래 하나뿐이다).
 *    그 dict 는 못 멈춘 회에 `{status:'stop_failed', reason}` 이고, 갈래가 둘이다 ::
 *      ⒜ 매매 엔진 task 가 취소 신호를 받고도 5초 안에 안 끝난 회
 *         (`instance_manager.py:2422` · `STOP_TIMEOUT_REASON`) — DB 는 'stopped' 로
 *         커밋되지 ★않는다★.
 *      ⒝ 엔진은 멈췄는데 ★코인 봇(WILD_SNIPER)이 아직 도는★ 회(`:2451` ·
 *         `SNIPER_STOP_FAILED_REASON`) — DB 는 이미 'stopped' 다. ⇒ 목록을 다시
 *         읽으면 ⟪중지됨⟫ 으로 보이는데 거래소에서는 실자금 주문이 계속 나간다.
 *  ⑵ ★그런데 웹은 그 칸을 ⟪한 칸도⟫ 읽지 않았다★ 종전 `MultiInstancePanel.toggleStatus`
 *    는 `stop` 갈래에서 본문을 ★0번★ 읽고(`git grep stop_failed -- alpha-web-trading/src`
 *    ⇒ 0건) 목록만 다시 읽었다. 게다가 재조회가 실패한 회에는 ⟪무조건⟫
 *    `status: "paused"` 를 적어, 서버가 「안 멈췄다」 고 답한 계좌까지 멈춘 것으로
 *    세웠다(시작 쪽에서 막은 그 거짓말의 정지판이다).
 *    PC 는 `alpha-desktop/src/lib/instanceStopResult.ts` 로 ★진작 말하고 있었다★.
 *
 * ★글자를 새로 짓지 않았다★ 아래 네 상수는 PC `instanceStopResult.ts` 와
 *  ★한 글자도 같다★ — ★시험이 PC 소스를 읽어 견준다★(사본이 아니라 못질이다).
 *
 * ★★이 한 벌이 ⟪아직 말하지 않는 것⟫ — 적어 두지 않으면 다음 회차가 못 본다(§178)★★
 *  PC 는 같은 자리에서 두 토막을 더 잇는다 ::
 *    ⒜ 함께 멈춘 예약매매 전략 N건의 ⟪재개는 수동이다⟫ — ★2026-10-16 에 닫았다★
 *       (아래 `pausedStrategiesResumeNote` · PC `scheduledResumeGuide` 의 그 문장이고
 *        ⟪어디서 켜라⟫ 만 이 앱의 말로 바꿨다 — 까닭은 그 머리말에 적었다)
 *    ⒝ 코인 봇의 결말·거래소에 남은 포지션 — ★2026-10-16 에 닫았다★
 *       (아래 `sniperHaltText` · PC `instanceSniperHalt.sniperText` 의 다섯 갈래이고
 *        ⟪어디서 끄라⟫ 만 이 앱의 말로 바꿨다 — 까닭은 그 머리말에 적었다)
 *  ★말을 덜 하는 쪽이라 거짓 경고가 되지 않는다★ — 덜 적은 칸은 ⟪0픽셀⟫ 이다.
 *
 * ★이 한 벌이 ⟪하지 않는 일⟫★ `fetch`·주문 전송·상태 쓰기가 ★0건★ 이다(순수함수).
 */

export interface InstanceStopResultLike {
  status?: string | null;
  reason?: string | null;
  /** 함께 멈춘 전략들이 증권사에 남긴 미체결 주문 한 문장 — 옛 서버는 주지 않는다. */
  open_orders_note?: unknown;
  /** 함께 멈추라고 지시받은 코인 봇의 결말 — 옛 서버는 아예 주지 않는다. */
  sniper?: unknown;
  paused_strategies?: unknown;
}

export interface InstanceStopVerdict {
  /** 이 요청 뒤 인스턴스가 실제로 멈췄는가 — 목록 상태를 멈춘 것으로 바꿔도 되는지 */
  stopped: boolean;
  /** 고객에게 적을 한 줄 */
  text: string;
  /** 쪽지를 세우지 않아도 되는가 — 멈췄지만 남은 주문이 있는 회는 `false` 다 */
  ok: boolean;
  /** 서버가 ⟪무엇을 했는지⟫ 를 말해 주지 않은 갈래인가 — 실패(`stop_failed`)와 다른 것이다 */
  unknown: boolean;
}

/** 멈췄다 — PC 와 같은 글자다. */
export const INSTANCE_STOP_OK_TEXT = '인스턴스를 중지했습니다.';

/** 못 멈춘 회의 머리 — ⟪코인 봇이 아직 도는⟫ 갈래. PC 와 같은 글자다. */
export const INSTANCE_STOP_FAIL_LEAD_SNIPER =
  '완전히 멈추지 않았습니다 — 코인 자동 봇이 아직 돌고 있어 거래소에서 계속 주문이 나갈 수 있습니다.';

/** 못 멈춘 회의 머리 — ⟪매매 엔진이 안 끊긴⟫ 갈래. PC 와 같은 글자다. */
export const INSTANCE_STOP_FAIL_LEAD_ENGINE =
  '완전히 멈추지 않았습니다 — 매매 엔진 실행이 끊기지 않아 주문이 더 나갔을 수 있습니다.';

/**
 * 함께 멈춘 예약매매 전략의 ⟪재개는 수동이다⟫ — ★웹에서는 켤 자리가 0곳이라 앱을 짚는다★
 *
 * ★왜 필요한가(2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★[정지] 는 전략을 ⟪같이⟫ 멈춘다★ `stop_instance` 는 [일시정지] 와 같은
 *    `pause_strategies_for_instance` 를 부르고, 멈춘 전략 id 들을 응답의
 *    `paused_strategies` 에 ★네 갈래 모두★ 싣는다(`instance_manager.py:2424`·
 *    `:2450`·`:2452`·그리고 `status:'stopped'` 갈래).
 *  ⑵ ★다시 [시작] 을 눌러도 전략은 안 켜진다★ 되살리는 길은 따로 있는 라우트
 *    (`instances.py` `resume_strategies_for_instance`)뿐이고 `start_instance` 는
 *    그것을 ★부르지 않는다★ ⇒ 계좌는 초록으로 돌아오는데 전략은 꺼진 채 남는다.
 *  ⑶ ★그 사실이 웹에 0글자였다★ `git grep -n paused_strategies -- alpha-web-trading/src`
 *    는 이 파일의 ⟪읽지 않는 선언 한 줄⟫ 뿐이었다 — 세어서 쓰는 자리가 0곳이다.
 *    PC·폰은 진작부터 토스트에 적었다(`scheduledResumeGuide.pausedStrategiesResumeNote`).
 *
 * ★글자를 거의 새로 짓지 않았다★ 문장은 PC `scheduledResumeGuide` 의 그 한 줄이고,
 *  ⟪어디서 켜라⟫ 만 이 앱의 말로 바꿨다 — ★PC 탭 이름만 적으면 웹 고객이 못 찾는다★
 *  (이 앱에는 전략을 켜는 길이 0곳이다 — `scheduledStrategyList` 머리말이 센 그 사실 ·
 *  `POST …/{id}/resume` 를 부르는 자리가 ★0건★ 이다). 그래서 이 앱이 ⟪못 하는 일⟫ 에
 *  이미 쓰는 그 짚음(`quickExecutionView.QUICK_ORDER_UNAVAILABLE_NOTE` 의
 *  「알파시스템 앱에서 해주세요」)을 앞에 세우고 PC 탭 이름을 그 뒤에 둔다.
 *  ★시험이 PC 소스를 읽어 ⑴ 앞 토막과 ⑵ 탭 이름이 한 글자도 같은지를 견준다★.
 */
export const SCHEDULED_MAIN_TAB_LABEL = '예약 매매';

/** 이 앱이 ⟪못 하는 일⟫ 을 짚을 때 쓰는 그 이름 — `quickExecutionView` 와 같은 글자다. */
export const APP_NAME = '알파시스템 앱';

export function pausedStrategiesResumeNote(count: number): string {
  return (
    ` 예약매매 전략 ${count}건도 함께 멈췄습니다 — 다시 [시작] 을 눌러도 전략은 자동으로 ` +
    `재개되지 않으니 ${APP_NAME}의 「${SCHEDULED_MAIN_TAB_LABEL}」 에서 직접 켜 주세요.`
  );
}

/** 못 멈춘 회의 꼬리 — PC 와 같은 글자다. */
export const INSTANCE_STOP_FAIL_TAIL =
  " '정지' 를 다시 눌러 주시고, 계속 멈추지 않으면 증권사/거래소에서 미체결 주문과 포지션을 직접 확인해 주세요.";

/**
 * 봇이 아직 도는가 — ★서버가 ⟪그렇다⟫ 고 말했을 때만 참★(모르면 참이라고 하지 않는다).
 *
 * ★왜 PC 처럼 `instanceSniperHalt` 를 부르지 않는가★ 그 한 벌은 웹에 ★0파일★ 이고
 *  (셌다) 끌어오면 그 안의 여러 문장까지 함께 들어온다 — 이 조각은 ⟪머리 문장을
 *  고르는 한 값⟫ 만 쓴다. 읽는 칸(`sniper.still_running`)과 판정 규칙은 PC
 *  `instanceSniperHalt.sniperStillRunning` 과 ★같다★(시험이 PC 소스로 견준다).
 */
function sniperStillRunning(res: InstanceStopResultLike | null | undefined): boolean {
  const s = res?.sniper;
  if (s === null || typeof s !== 'object' || Array.isArray(s)) return false;
  return (s as { still_running?: unknown }).still_running === true;
}

/**
 * ★코인 자동 봇(WILD_SNIPER)의 결말·거래소에 남은 포지션★ — 종전 웹에 ⟪0글자⟫ 였다.
 *
 * ★왜 필요한가(2026-10-16 에 소스로 셌다 · 추측 0건)★
 *  ⑴ ★[정지] 는 봇도 함께 멈추라고 지시한다★ `stop_instance` 는
 *    `halt_sniper_for_instance`(`instance_manager.py:1092`)를 부르고 그 결말을
 *    응답의 `sniper` 로 ★네 갈래 모두★ 싣는다(`checked`·`was_running`·`stopped`·
 *    `still_running`·`open_positions`·`error`).
 *  ⑵ ★★멈춤은 청산이 아니다★★ 그 함수는 일부러 `liquidate=False` 로 멈춘다 —
 *    고객이 지시한 적 없는 실자금 처분을 하지 않기 때문이다. 그래서 ⟪거래소에
 *    포지션이 그대로 남는다⟫. 그 사실을 말하지 않으면 고객은 「중지했습니다」 한 줄만
 *    믿고 포지션을 든 채 창을 닫는다(§178).
 *  ⑶ ★그리고 ⟪봇만 못 멈춘 회⟫ 가 있다★ `still_running:true` 는 거래소에서 실자금
 *    주문이 ★계속 나간다⟫ 는 뜻인데, 그 회의 DB 는 이미 'stopped' 라 목록을 다시
 *    읽으면 ⟪중지됨⟫ 으로 보인다.
 *  ⑷ ★웹은 그 칸을 한 칸도 읽지 않았다★ `git grep -ciE "WILD_SNIPER|sniper"
 *    -- alpha-web-trading/src` ⇒ 이 파일의 ⟪읽지 않는 선언·주석⟫ 뿐이었다.
 *    PC·폰은 `instanceSniperHalt.sniperText` 로 진작 말하고 있었다.
 *
 * ★★PC 화면 이름을 그대로 옮기지 않았다 — ⟪웹에 그 봇 화면이 0곳⟫ 이다★★
 *  PC 한 벌의 `SNIPER_SCREEN_NAME`(「SNIPER 시그널」 탭의 「WILD_SNIPER」 패널)을
 *  이 앱에 적으면 고객이 그 자리를 못 찾는다 — 없는 길을 알려 주는 것이다
 *  (`ᵈʳᵛ-n`·`ᵈʳᵛ-p` 와 같은 자리). 그래서 ⟪이 앱이 못 하는 일⟫ 에 쓰는 그 짚음
 *  (`pausedStrategiesResumeNote` 가 세운 선례 · `APP_NAME`)을 앞에 세우고 PC 탭
 *  이름을 그 뒤에 둔다. ★시험이 PC `TradingScreen.tsx` 의 탭 라벨을 읽어 견준다★.
 *
 * ★글자를 새로 짓지 않았다★ 다섯 갈래의 문장은 PC `instanceSniperHalt.ts` 와
 *  ⟪짚음 한 토막⟫ 만 다르고 나머지는 한 글자도 같다 — 시험이 PC 소스로 견준다.
 */
export const SNIPER_SCREEN_TAB_LABEL = 'SNIPER 시그널';

/** 봇을 끄고 켜는 자리 — ★웹에는 0곳이라 앱을 짚는다★ */
export const SNIPER_APP_POINTER = `${APP_NAME}의 「${SNIPER_SCREEN_TAB_LABEL}」`;

/** PC `SNIPER_STILL_RUNNING_LEAD` 와 한 글자도 같다. */
export const SNIPER_STILL_RUNNING_LEAD =
  ' 코인 자동 봇(WILD_SNIPER)은 멈추지 않았습니다 — 거래소에서 계속 주문이 나갈 수 있습니다.';

interface SniperHaltLike {
  checked?: unknown;
  stopped?: unknown;
  still_running?: unknown;
  open_positions?: unknown;
  error?: unknown;
}

/** 서버가 봇 얘기를 했을 때만 객체를 돌려준다(옛 서버·배열·null 은 전부 무시). */
function sniperOf(res: InstanceStopResultLike | null | undefined): SniperHaltLike | null {
  const s = res?.sniper;
  return s !== null && typeof s === 'object' && !Array.isArray(s) ? (s as SniperHaltLike) : null;
}

/**
 * 거래소에 남은 포지션 — ★PC `positionsText` 와 한 글자도 같다(화면 이름을 쓰지 않는
 * 토막이라 그대로 옮길 수 있다)★ 심볼이 0건이면 ★0글자★ 다.
 */
function sniperPositionsText(s: SniperHaltLike, stillRunning: boolean): string {
  const syms = Array.isArray(s.open_positions)
    ? s.open_positions
        .filter((x): x is string => typeof x === 'string' && x.trim() !== '')
        .map((x) => x.trim())
    : [];
  if (syms.length === 0) return '';
  const head = syms.slice(0, 3).join(', ');
  const more = syms.length > 3 ? ` 외 ${syms.length - 3}건` : '';
  // ★봇이 아직 도는 회에 「멈추기만 했을 뿐」 이라고 하면 거짓이다★ 그 회의 포지션은
  //   «그대로 남은 것» 이 아니라 지금도 늘거나 바뀌는 것이다.
  if (stillRunning) {
    return (
      ` 거래소에 포지션 ${syms.length}건이 남아 있습니다(${head}${more}) — ` +
      '봇이 아직 돌고 있어 이 포지션은 더 늘거나 바뀔 수 있습니다. ' +
      '거래소에서 직접 확인해 주세요.'
    );
  }
  return (
    ` 거래소에 포지션 ${syms.length}건이 그대로 남아 있습니다(${head}${more}) — ` +
    '멈추기만 했을 뿐 청산하지 않았습니다. 거래소에서 직접 확인해 주세요.'
  );
}

/** 서버가 실어 보낸 ⟪왜 못 멈췄는가⟫ 한 토막 — 없으면 아무 말도 하지 않는다. */
function sniperWhyText(s: SniperHaltLike): string {
  const e = typeof s.error === 'string' ? s.error.trim() : '';
  return e ? ` (사유: ${e})` : '';
}

/**
 * 코인 봇에게 무슨 일이 있었는지 한 줄 — ★모르면 아무 말도 하지 않는다(§178)★
 *
 * @param opts.ledWithStillRunning 호출부가 「봇이 아직 돌고 있다」 를 ★이미 앞세웠는가★
 *   (`status:'stop_failed'` 의 봇 갈래). 참이면 그 말을 겹쳐 하지 않는다.
 */
export function sniperHaltText(
  res: InstanceStopResultLike | null | undefined,
  opts?: { ledWithStillRunning?: boolean },
): string {
  const s = sniperOf(res);
  if (!s) return ''; // 서버가 봇 얘기를 하지 않았다 — 지어내지 않는다
  const why = sniperWhyText(s);

  // 레지스트리를 들여다보지도 못했다 — 「멈췄다」도 「돈다」도 말할 수 없다.
  if (s.checked === false) {
    return (
      ` 코인 자동 봇(WILD_SNIPER)이 멈췄는지는 확인하지 못했습니다${why} — ` +
      `${SNIPER_APP_POINTER}에서 직접 확인해 주세요.`
    );
  }
  // ★아직 도는 갈래 — 실자금이 계속 움직인다★ 호출부가 이미 앞세운 회만 겹쳐 말하지 않는다.
  if (s.still_running === true) {
    return (
      (opts?.ledWithStillRunning ? '' : SNIPER_STILL_RUNNING_LEAD) +
      why +
      ` ${SNIPER_APP_POINTER}에서 [정지] 를 눌러 직접 멈춰 주세요.` +
      sniperPositionsText(s, true)
    );
  }
  if (s.stopped === true) {
    return (
      ' 코인 자동 봇(WILD_SNIPER)도 함께 멈췄습니다 — 다시 [시작] 을 눌러도 봇은 ' +
      `자동으로 켜지지 않으니 ${SNIPER_APP_POINTER}에서 직접 켜 주세요.` +
      // 멈추기는 했는데 그 과정에서 서버가 사유를 실었다 — 삼키지 않는다.
      (why
        ? ` 다만 정지 과정에서 오류가 있었습니다${why} — 거래소에서 포지션을 확인해 주세요.`
        : '') +
      sniperPositionsText(s, false)
    );
  }
  // 이 계좌에 뜬 봇이 없었다 — 멈췄다고도, 돈다고도 하지 않는다.
  // ★다만 서버가 사유를 실었으면 그것은 말한다★
  if (why) {
    return (
      ` 코인 자동 봇(WILD_SNIPER)을 멈추는 중 오류가 있었습니다${why} — ` +
      `${SNIPER_APP_POINTER}에서 봇이 꺼져 있는지 직접 확인해 주세요.`
    ) + sniperPositionsText(s, false);
  }
  return sniperPositionsText(s, false);
}

/** 서버가 준 사유 한 줄 — 없거나 빈 문자열이면 지어내지 않는다. */
function reasonText(res: InstanceStopResultLike | null | undefined): string {
  const r = typeof res?.reason === 'string' ? res.reason.trim() : '';
  return r ? ` 사유: ${r}` : '';
}

/**
 * 증권사에 남은 미체결 주문 한 문장 — ★여기서 지어내지 않는다★
 * [중지] 는 [일시정지] 와 같은 `pause_strategies_for_instance` 를 부른다 — 전략 상태만
 * 바뀌고 증권사에 낸 지정가 미체결 주문은 그대로 살아 있다. 몇 건이 남았는지는 원장을
 * 센 서버만 안다(`instance_stop_unsettled_note()`) — 꺼내서 붙이는 일만 한다.
 * 칸이 없으면 빈 문자열이라 ★옛 서버를 쓰는 고객은 종전과 글자 하나 다르지 않다★.
 */
function openOrdersText(res: InstanceStopResultLike | null | undefined): string {
  const n = typeof res?.open_orders_note === 'string' ? res.open_orders_note.trim() : '';
  return n ? ` ${n}` : '';
}

/**
 * 함께 멈춘 전략 건수 — ★실제로 셀 수 있을 때만 말한다★ PC `pausedText` 와 같은 규칙이고
 * (배열이면 길이 · 아니면 0) 0건이면 ★0글자★ 다 ⇒ 전략이 없는 계좌·옛 서버를 쓰는
 * 고객은 종전과 글자 하나 다르지 않다.
 */
function pausedText(res: InstanceStopResultLike | null | undefined): string {
  const n = Array.isArray(res?.paused_strategies) ? res.paused_strategies.length : 0;
  return n > 0 ? pausedStrategiesResumeNote(n) : '';
}

export function instanceStopVerdict(
  res: InstanceStopResultLike | null | undefined,
): InstanceStopVerdict {
  const status = typeof res?.status === 'string' ? res.status.trim() : '';

  if (status === 'stopped') {
    // ★멈춘 것은 전략이지 ⟪이미 나간 주문⟫ 이 아니다★ 남은 미체결이 있으면 초록으로
    //   끝내지 않는다 — 고객이 창을 닫으면 그 주문은 아무도 안 본다.
    const open = openOrdersText(res);
    // ★멈췄어도 ⟪전략이 안 돌아온다⟫ 를 조용히 넘기지 않는다★ 이 쪽지가 0픽셀이면
    //   고객은 계좌를 다시 켜면 전략도 따라 켜진 줄 안다 — 걸어 둔 전략이 조용히
    //   꺼진 채 남는다(§178). PC 토스트는 같은 자리에서 진작 말하고 있었다.
    const paused = pausedText(res);
    // ★봇이 함께 멈췄는지·거래소에 무엇이 남았는지를 조용히 넘기지 않는다★ 멈춤은
    //   청산이 아니다(`liquidate=False`) — 이 쪽지가 0픽셀이면 고객은 「중지했습니다」
    //   한 줄만 믿고 포지션을 든 채 창을 닫는다(§178).
    const sniper = sniperHaltText(res);
    return {
      stopped: true,
      ok: open === '' && paused === '' && sniper === '',
      unknown: false,
      text: `${INSTANCE_STOP_OK_TEXT}${paused}${open}${sniper}`,
    };
  }
  if (status === 'stop_failed') {
    // ★무엇이 안 멈췄는지를 틀리게 말하지 않는다★ 봇이 아직 도는 갈래에서는 매매
    //   엔진은 멈춘 것이다 — 엔진을 탓하면 고객이 엉뚱한 곳을 들여다본다.
    return {
      stopped: false,
      ok: false,
      unknown: false,
      text:
        (sniperStillRunning(res)
          ? INSTANCE_STOP_FAIL_LEAD_SNIPER
          : INSTANCE_STOP_FAIL_LEAD_ENGINE) +
        pausedText(res) +
        openOrdersText(res) +
        reasonText(res) +
        // ★겹쳐 말하지 않는다★ 위 첫 문장이 이미 「봇이 아직 돌고 있다」 를 앞세운 회만
        //   그 말을 빼고 사유·남은 포지션을 잇는다(PC 와 ★같은 자리·같은 순서★).
        sniperHaltText(res, { ledWithStillRunning: sniperStillRunning(res) }) +
        INSTANCE_STOP_FAIL_TAIL,
    };
  }

  // ★모르는 응답을 성공으로 읽지 않는다(§178)★ 서버가 무엇을 했는지 모르면
  //   목록을 멈춘 것으로 바꾸지 않고, 모른다는 사실을 그대로 말한다.
  return {
    stopped: false,
    ok: false,
    unknown: true,
    text: status
      ? `중지 결과를 알 수 없습니다(서버 응답: ${status}).`
      : '중지 결과를 알 수 없습니다.',
  };
}
