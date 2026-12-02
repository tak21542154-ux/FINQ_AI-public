/**
 * 인스턴스 [일시정지] 결과를 고객 말로 옮기는 규칙 — 화면에서 판정을 만들지 않는다.
 *
 * ★왜 필요한가★ 백엔드 `POST /api/instances/{id}/pause` 도 정지와 마찬가지로
 * **실패해도 HTTP 200** 이다. 매매 엔진을 세우지 못하면 본문이 `{status:'pause_failed',
 * reason}` 으로 온다(`instance_manager.pause_instance`). api 클라이언트는 HTTP 상태만
 * 보고 던지므로 **예외가 안 났다고 성공이라 읽으면** 목록만 '일시정지' 가 되고
 * 실계좌에서는 엔진이 계속 돈다 — 시작·정지 쪽에서 막은 그 거짓말의 일시정지판이다.
 *
 * ★재개가 자동이 아니라는 것을 반드시 말한다★ 백엔드는 일시정지할 때 그 인스턴스의
 * 예약매매 전략도 함께 'paused' 로 두는데(`pause_strategies_for_instance`), 다시
 * [시작] 을 눌러도 **전략은 자동으로 돌아오지 않는다**(`[paused_from=X]` 마커를 읽는
 * resume 은 별도다). 그걸 안 적으면 고객은 켜 놓은 줄 알고 기다리게 된다(§178).
 *
 * ★코인 봇도 함께 선다★ (2026-09-06 조각 ⓠ-1ᵖ″) 일시정지도 정지와 똑같이 코인 봇
 * (WILD_SNIPER)을 세우고 결말을 `sniper` 로 준다 — 읽는 규칙은 정지와 **같은 한 곳**
 * (`instanceSniperHalt`)이다.
 */
import { sniperStillRunning, sniperText } from './instanceSniperHalt';
import {
  pausedStrategiesResumeAction,
  pausedStrategiesResumeNote,
  type ScheduledAction,
} from './scheduledResumeGuide';

export interface InstancePauseResultLike {
  status?: string | null;
  reason?: string | null;
  paused_strategies?: unknown;
  /** 함께 멈추라고 지시받은 코인 봇의 결말 — 옛 서버는 아예 주지 않는다. */
  sniper?: unknown;
  /**
   * 함께 멈춘 전략들이 증권사에 남긴 미체결 주문 한 문장 — 옛 서버는 주지 않는다.
   * (`instance_pause_unsettled_note()`, `scheduled_strategy_engine.py`)
   */
  open_orders_note?: unknown;
}

export interface InstancePauseVerdict {
  /** 이 요청 뒤 인스턴스가 실제로 멈췄는가 — 목록 상태를 'paused' 로 바꿔도 되는지 */
  paused: boolean;
  /** 고객에게 띄울 제목 한 줄 */
  title: string;
  /** 고객에게 띄울 본문 한 줄 */
  text: string;
  /**
   * 서버가 무엇을 했는지 **모르는** 회인가. (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ′)
   * ★여기서 «다시 읽어라» 고 시키지 않는다★ 이 판정은 순수함수라 네트워크를 못 탄다 —
   * 대신 이 깃발을 켜서 **화면이 그 자리에서 목록을 다시 읽고** 그 결과 한 문장
   * (`instanceStatusReread.instanceStatusRereadNote`)을 이어 붙이게 한다.
   */
  unknown: boolean;
  /**
   * 그 알림에서 **그 자리에서 누를 것** — 함께 멈춘 전략이 있을 때만 채운다.
   *
   * ★말만 하고 손잡이를 안 줬다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑻`)★ 위 본문은
   * 「「시스템」 탭 › 「예약 매매」 에서 직접 켜 주세요」로 맺는데, 폰에서 그 자리는
   * **탭바에 안 뜨는 화면**이다(`app/(tabs)/_layout.tsx` 에서 `href: null`). 알림의
   * 단추는 [확인] 하나뿐이라, 돈이 걸린 전략이 멈춘 채 남는 그 순간에 고객이 갈
   * 손잡이가 **0개**였다. 보낼 곳은 `scheduledResumeGuide` 한 벌에서 온다.
   */
  resumeAction: ScheduledAction | null;
}

/**
 * 증권사에 남은 주문 한 문장 — ★여기서 지어내지 않는다★ (2026-09-14 · BACKLOG
 * ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²) 일시정지는 `ScheduledStrategy.status` 만 바꾼다. 그 전략들이
 * 증권사에 낸 지정가 미체결 주문은 **그대로 살아 있는데**, 종전 문구는 「전략 N건도
 * 함께 멈췄습니다」까지라 고객은 계좌를 다 멈춘 줄 알고 창을 닫았다. 몇 건이 남았는지는
 * 원장을 센 서버만 안다 — 꺼내서 붙이는 일만 한다(§178).
 * 칸이 없으면 빈 문자열이라 **옛 서버를 쓰는 고객은 종전과 글자 하나 다르지 않다.**
 * PC 의 같은 이름 파일과 **같은 칸을 같은 규칙**으로 읽는다.
 */
function openOrdersText(res: InstancePauseResultLike | null | undefined): string {
  const n = typeof res?.open_orders_note === 'string' ? res.open_orders_note.trim() : '';
  return n ? ` ${n}` : '';
}

/** 서버가 준 사유 한 줄 — 없거나 빈 문자열이면 지어내지 않는다. */
function reasonText(res: InstancePauseResultLike | null | undefined): string {
  const r = typeof res?.reason === 'string' ? res.reason.trim() : '';
  return r ? ` 사유: ${r}` : '';
}

/**
 * 함께 멈춘 예약매매 전략 건수 — 실제로 셀 수 있을 때만 말한다.
 * 셌더니 0건인 것과 서버가 아무 말도 안 한 것은 다른 사실이라 둘 다 침묵한다.
 */
function pausedCount(res: InstancePauseResultLike | null | undefined): number {
  return Array.isArray(res?.paused_strategies) ? res.paused_strategies.length : 0;
}

function pausedText(res: InstancePauseResultLike | null | undefined): string {
  const n = pausedCount(res);
  // ★가리키는 자리는 여기서 안 짓는다★ 화면 이름 한 벌은 `scheduledResumeGuide` 에 있다
  //   — 종전 「전략 화면」 은 폰 어디에도 안 그려지는 이름이었다(조각 ᵈʳᵛ-o¹ᵇ).
  return n > 0 ? pausedStrategiesResumeNote(n) : '';
}

export function instancePauseVerdict(
  res: InstancePauseResultLike | null | undefined,
): InstancePauseVerdict {
  const status = typeof res?.status === 'string' ? res.status.trim() : '';

  if (status === 'paused') {
    return {
      paused: true,
      unknown: false,
      title: '일시정지',
      text: `인스턴스를 일시정지했습니다.${pausedText(res)}${openOrdersText(res)}${sniperText(res)}`,
      resumeAction: pausedStrategiesResumeAction(pausedCount(res)),
    };
  }
  if (status === 'pause_failed') {
    // ★무엇이 안 멈췄는지를 틀리게 말하지 않는다★ 봇이 아직 도는 갈래에서는 매매
    //   엔진은 멈춘 것이다 — 엔진을 탓하면 고객이 엉뚱한 곳을 들여다본다.
    return {
      paused: false,
      unknown: false,
      title: '일시정지 실패',
      text:
        (sniperStillRunning(res)
          ? '멈추지 않았습니다 — 코인 자동 봇이 아직 돌고 있어 거래소에서 계속 주문이 ' +
            '나갈 수 있습니다.'
          : '멈추지 않았습니다 — 매매 엔진을 세우지 못해 주문이 더 나갈 수 있습니다.') +
        pausedText(res) +
        openOrdersText(res) +
        reasonText(res) +
        // ★겹쳐 말하지 않는다★ 위 첫 문장이 이미 「봇이 아직 돌고 있다」를 앞세운 회만
        //   그 말을 빼고 사유·남은 포지션을 잇는다(`instanceSniperHalt` 머리말 참고).
        sniperText(res, { ledWithStillRunning: sniperStillRunning(res) }) +
        " 확실히 멈추려면 '중지' 를 눌러 주시고, 그래도 멈추지 않으면 증권사/거래소에서 " +
        '미체결 주문과 포지션을 직접 확인해 주세요.',
      resumeAction: pausedStrategiesResumeAction(pausedCount(res)),
    };
  }

  // ★모르는 응답을 성공으로 읽지 않는다(§178)★ 서버가 무엇을 했는지 모르면
  //   '일시정지' 로 바꾸지 않고, 모른다는 사실을 그대로 말한다.
  // ★여기서 «다시 읽어라» 고 시키지 않는다 (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ′)★ 이 알림이
  //   뜨는 폰 화면(`app/(tabs)/instances.tsx`)은 실패한 갈래마다 **이미** `refresh()` 를
  //   부른다 — 앱이 방금 한 일을 고객에게 또 시키는 말이었다. 대신 `unknown` 을 켜서
  //   화면이 그 결과를 한 문장으로 이어 붙이게 한다.
  return {
    paused: false,
    unknown: true,
    title: '일시정지 결과 불명',
    text: status
      ? `일시정지 결과를 알 수 없습니다(서버 응답: ${status}).`
      : '일시정지 결과를 알 수 없습니다.',
    // ★모르는 회에 손잡이를 세우지 않는다(§178)★ [중지] 쪽과 같은 규칙이다.
    resumeAction: null,
  };
}
