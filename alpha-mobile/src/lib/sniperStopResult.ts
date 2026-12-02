/**
 * WILD_SNIPER [정지] 의 결말을 고객 말로 옮기는 규칙 — 화면에서 판정을 만들지 않는다.
 *
 * ★PC 사본의 짝이다(2026-10-16 · 조각 `ᵈʳᵛ-ˢⁿᵖʳˢᵗᵖ ㊀`)★ 같은 결함이 폰에
 *  ⟪그대로⟫ 남아 있었다 — `app/(tabs)/sniper.tsx` 의 `stop` 은
 *  `catch (e) { Alert.alert('정지 실패', apiErrorText(e, …)) }` 하나였다.
 *
 * ★왜 필요한가(백엔드 소스로 셌다 · 추측 0건)★
 *  ⑴ ★「정지 실패」 라고 적으면서 봇은 멈춰 있었다★ `POST /api/sniper/{id}/stop` 은
 *    청산하지 못한 포지션이 남은 회에 **502** 로 나간다 —
 *    「봇은 정지했지만 보유 포지션 N건을 청산하지 못했습니다 (…) — 거래소에서 직접
 *    청산하세요.」(`app/api/routes/sniper.py` 의 `stop_bot`). 그 502 는
 *    `sniper_registry.stop()` 과 `_record_user_stop()` 이 **이미 끝난 뒤** 올라온다 —
 *    즉 ⟪봇은 멈췄다⟫ 가 사실이다. ★폰은 그 갈래를 PC 보다 ⟪더 자주⟫ 밟는다★
 *    이 화면의 [정지] 는 `liquidate` 를 ⟪늘⟫ true 로 걸기 때문이다(확인창도
 *    「보유 포지션을 시장가로 청산하고 봇을 정지합니다」 라고 적는다) — 502 는
 *    `liquidate and remaining` 일 때만 나가므로 청산을 고를 수 있는 PC 와 다르다.
 *  ⑵ ★그 갈래에서 `poll()` 이 0건이었다★ 성공 갈래에만 `await poll()` 이 있어
 *    502 를 받은 회에는 다음 5초 폴링까지 패널이 ⟪가동중⟫ 과 옛 포지션을 그렸다.
 *  ⑶ ★서버가 싣는 두 칸을 읽는 자리가 0곳이었다★ 성공 본문은
 *    `{ok, instance_id, liquidated, already_stopped, open_positions}` 인데
 *    `stopSniper` 의 타입이 `Promise<any>` 였다. 그래서 `already_stopped`(봇이 이
 *    [정지] 전에 ⟪이미⟫ 멈춰 있었다)를 읽는 자리가 한 곳도 없었고, 스스로 멈춘 봇을
 *    끈 고객은 아무 말도 듣지 못해 ⟪제 손으로 끈 것⟫ 으로 읽었다.
 *
 * ★주문·청산 경로는 한 줄도 안 건드린다★ 이 파일에 `fetch`·주문·재시도가 0건이다.
 *  일어난 일을 그대로 말하기만 한다.
 *
 * ★고객이 읽는 ⟪문장⟫ 은 PC 와 한 글자도 다르지 않다★ 아래 `alreadyStoppedText`·
 *  `openPositionsText` 두 벌은 `alpha-desktop/src/lib/sniperStopResult.ts` 의 그것과
 *  글자까지 같고 `scripts/check_qty_text_parity.py` 가 전수로 견준다(상태코드 502 도).
 *  ★⟪엮는 법⟫ 만 다르다★ PC 는 토스트 한 줄이고 폰은 `Alert`(제목+본문)이라
 *  제목은 ⟪폰 종전 글자⟫ 를 그대로 쓴다 — 새 어휘 0글자다.
 */
import { apiErrorStatus, apiErrorText } from './apiErrorText';

/**
 * ★이 라우트의 502 는 뜻이 하나다 — ⟪봇은 멈췄고 청산만 실패했다⟫★
 * `stop_bot` 이 올리는 것은 404(정지할 봇이 없다)와 이 502 둘뿐이고(소스로 셌다),
 * 502 는 `sniper_registry.stop()` 이 끝난 뒤에만 올라온다.
 */
export const SNIPER_STOP_LIQUIDATE_FAIL_STATUS = 502;

/** 종전 실패 알림의 기본 사유 — 글자를 바꾸지 않는다(`sniper.tsx` 가 쓰던 그것). */
export const SNIPER_STOP_FAIL_FALLBACK = '봇을 정지하지 못했습니다.';

/** 종전 실패 알림의 제목 — 진짜 실패 갈래는 어제와 한 글자도 같다. */
export const SNIPER_STOP_FAIL_TITLE = '정지 실패';

/** ★봇이 멈춘 회의 제목 — 확인창이 쓰는 그 낱말이다(새 어휘 0글자).★ */
export const SNIPER_STOP_DONE_TITLE = '봇 정지';

export interface SniperStopResultLike {
  /** 실제로 청산이 일어났는가 — 요청값을 되돌려 준 것이 아니다. */
  liquidated?: unknown;
  /** 이 [정지] 전에 이미 멈춰 있었는가(`not was_running`). */
  already_stopped?: unknown;
  /** 정지 뒤에도 거래소에 남은 포지션 심볼 — 청산하지 못한 것이다. */
  open_positions?: unknown;
}

export interface SniperStopView {
  /** 이 요청 뒤 봇이 실제로 멈췄는가 — 화면을 다시 읽을지 고르는 값이다. */
  stopped: boolean;
  /** 띄울 알림의 결 — 할 일이 남은 회는 조용히 지나가지 않는다. */
  kind: 'success' | 'warn' | 'error';
  /** `Alert` 제목 — 폰 종전 글자다. */
  title: string;
  /** 고객이 읽을 본문. 할 말이 없는 회는 ★0글자★ 다(§178: 지어내지 않는다). */
  text: string;
}

/** 거래소에 남은 포지션 한 문장 — 셀 수 없으면 아무 말도 안 한다(§178). */
function openPositionsText(res: SniperStopResultLike | null | undefined): string {
  const raw = Array.isArray(res?.open_positions) ? res?.open_positions : []
  const syms = (raw as unknown[])
    .map((s) => (typeof s === 'string' ? s.trim() : ''))
    .filter((s) => s.length > 0)
  if (syms.length === 0) return ''
  return (
    ` 보유 포지션 ${syms.length}건이 거래소에 그대로 남아 있습니다(${syms.join(', ')}) — ` +
    '봇이 꺼진 뒤에는 이 포지션을 봐 주는 것이 없으니 거래소에서 직접 확인해 주세요.'
  )
}

/**
 * ★이미 멈춰 있던 봇★ — 스스로 멈춘 사유를 이 줄이 지어내지 않는다.
 * 그 사유는 화면이 이미 제 자리에서 적는다(`sniperHaltNotice`·`sniperLastHaltView`).
 */
function alreadyStoppedText(res: SniperStopResultLike | null | undefined): string {
  return res?.already_stopped === true
    ? ' 봇은 이 [정지] 전에 이미 멈춰 있었습니다 — 스스로 멈춘 사유는 위 정지 사유에 적힙니다.'
    : ''
}

/**
 * [정지] 가 200 으로 돌아온 회 — 할 말이 남았으면 조용히 지나가지 않는다.
 *
 * ★할 말이 없는 회는 어제와 ⟪0픽셀⟫ 이다★ 폰은 종전에 성공 회에 아무것도 띄우지
 *  않았다(PC 는 토스트가 있다). 모든 [정지] 에 `Alert` 를 띄우면 탭 한 번이 더
 *  늘어나는 ⟪퇴보⟫ 라, 새로 뜨는 것은 ★할 말이 생긴 회뿐★ 이다(`kind === 'warn'`).
 */
export function sniperStopSuccessView(
  res: SniperStopResultLike | null | undefined,
): SniperStopView {
  const extra = `${alreadyStoppedText(res)}${openPositionsText(res)}`;
  return {
    stopped: true,
    kind: extra ? 'warn' : 'success',
    title: SNIPER_STOP_DONE_TITLE,
    // ★앞 공백을 떼어 낸다★ PC 는 「WILD_SNIPER 정지」 뒤에 이어 붙이는 토막이라
    //   문장 머리에 공백이 있다 — 그 글자는 PC 와 같게 두고 여기서만 다듬는다.
    text: extra.trim(),
  };
}

/**
 * [정지] 가 예외로 돌아온 회 — ★502 는 실패가 아니다★.
 *
 * 502 에서는 서버 문장이 이미 「봇은 정지했지만 …」 으로 시작하므로 제목을
 * 「정지 실패」 로 두지 않는다. 두면 한 알림 안에서 「실패」 와 「정지했다」 가
 * 어긋나고, 고객은 ★청산되지 않고 거래소에 남은 실제 포지션★ 을 손도 안 댄 채
 * 「다시 눌러야 하는 줄」 로 읽는다.
 */
export function sniperStopFailView(
  err: unknown,
  fallback: string = SNIPER_STOP_FAIL_FALLBACK,
): SniperStopView {
  const reason = apiErrorText(err, fallback);
  if (apiErrorStatus(err) === SNIPER_STOP_LIQUIDATE_FAIL_STATUS) {
    return {
      stopped: true,
      kind: 'warn',
      title: SNIPER_STOP_DONE_TITLE,
      text: reason,
    };
  }
  // ★진짜 실패(404·연결 실패)는 종전과 한 글자도 다르지 않다★
  return { stopped: false, kind: 'error', title: SNIPER_STOP_FAIL_TITLE, text: reason };
}
