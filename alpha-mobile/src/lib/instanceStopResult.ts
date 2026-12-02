/**
 * 인스턴스 [정지] 결과를 고객 말로 옮기는 규칙 — 화면에서 판정을 만들지 않는다.
 *
 * ★왜 필요한가★ 백엔드 `POST /api/instances/{id}/stop` 은 **실패해도 HTTP 200** 이다.
 * 매매 엔진 실행이 취소 신호를 받고도 끝나지 않으면 본문이 `{status:'stop_failed',
 * reason}` 으로 온다(`instance_manager.stop_instance`). api 클라이언트는 HTTP 상태만
 * 보고 던지므로 **예외가 안 났다고 성공이라 읽으면** 목록만 '중지' 가 되고 실계좌에서는
 * 엔진이 계속 돈다 — 시작 쪽에서 막은 그 거짓말(`instanceStartResult`)의 정지판이다.
 *
 * ★PC 와 같은 규칙 한 벌이다★ 데스크톱 `src/lib/instanceStopResult.ts` 와 본문 문구가
 * 같다 — 같은 계좌를 PC 로 끄면 「완전히 멈추지 않았습니다」, 폰으로 끄면 「중지했습니다」
 * 라면 고객은 어느 쪽을 믿어야 할지 알 수 없다.
 *
 * ★넓혀 말하지 않는다★ 서버가 아는 것은 «취소 신호를 보냈는데 실행이 제때 끝나지
 * 않았다» 뿐이다. 그 사이 주문이 나갔는지는 서버도 모르므로 «나갔을 수 있다» 까지만
 * 말하고, 서버가 준 사유가 있으면 **그대로** 옮긴다.
 *
 * ★코인 봇은 예약매매와 다른 것이다★ (2026-09-06 조각 ⓠ-1ᵖ″) 계좌를 멈추면 코인 봇
 * (WILD_SNIPER)도 함께 서고 그 결말이 `sniper` 로 온다 — 그 칸을 읽는 규칙은 정지와
 * 일시정지가 **같은 한 곳**(`instanceSniperHalt`)이다.
 */
import { sniperStillRunning, sniperText } from './instanceSniperHalt';
import {
  pausedStrategiesResumeAction,
  pausedStrategiesResumeNote,
  type ScheduledAction,
} from './scheduledResumeGuide';

export interface InstanceStopResultLike {
  status?: string | null;
  reason?: string | null;
  paused_strategies?: unknown;
  /** 함께 멈추라고 지시받은 코인 봇의 결말 — 옛 서버는 아예 주지 않는다. */
  sniper?: unknown;
  /**
   * 함께 멈춘 전략들이 증권사에 남긴 미체결 주문 한 문장 — 옛 서버는 주지 않는다.
   * (`instance_stop_unsettled_note()`, `scheduled_strategy_engine.py`)
   */
  open_orders_note?: unknown;
}

export interface InstanceStopVerdict {
  /** 이 요청 뒤 인스턴스가 실제로 멈췄는가 — 목록 상태를 'stopped' 로 바꿔도 되는지 */
  stopped: boolean;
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
   * 「인스턴스를 중지했습니다.」 **뒤에 붙은 말**만 따로 — 붙은 것이 없으면 빈 문자열.
   *
   * ★성공한 회에 폰이 이 말을 통째로 버리고 있었다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑻` ·
   *   PC↔폰 대조에서 났다 · 소스로 셌다 · 추측 0건)★ 폰
   *   `app/(tabs)/instances.tsx` 는 `if (!verdict.stopped)` 인 회에만 알림을 띄웠다 —
   *   즉 **[중지] 가 성공하면 아무 말도 안 했다.** 그런데 이 파일이 성공 갈래에 붙이는
   *   것은 셋이고 전부 돈에 닿는다 :: 함께 멈춘 예약매매 전략(재개는 수동이다) ·
   *   증권사에 **남아 있는 미체결 주문** · 함께 선 코인 봇(자동으로 안 켜진다).
   *   PC 는 같은 회에 `toastSuccess(verdict.text)` 로 **그 말을 그대로 띄운다**
   *   (`components/trading/UnifiedDashboard.tsx:623`).
   * ★그렇다고 매번 창을 띄우지 않는다★ 붙은 말이 없는 회(옛 서버·전략 0건)는 이 칸이
   *   빈 문자열이라 화면이 종전처럼 **아무것도 안 띄운다** — 「중지했습니다」한 줄을
   *   확인받으려고 모달을 세우는 것은 고객의 손해다(폰은 토스트가 아니라 `Alert` 다).
   */
  notice: string;
  /**
   * 그 알림에서 **그 자리에서 누를 것** — 함께 멈춘 전략이 있을 때만 채운다.
   * 문구가 가리키는 「시스템」 탭 › 「예약 매매」 는 폰 탭바에 안 뜨는 화면이라
   * 말만 남기면 고객이 찾아 헤맨다(`scheduledResumeGuide.pausedStrategiesResumeAction`).
   */
  resumeAction: ScheduledAction | null;
}

/**
 * 증권사에 남은 주문 한 문장 — ★여기서 지어내지 않는다★ (2026-09-14 · BACKLOG
 * ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ) [중지] 도 [일시정지] 와 **같은** `pause_strategies_for_instance`
 * 를 부른다 — 전략 상태만 바뀌고 증권사에 낸 지정가 미체결 주문은 그대로 살아 있다.
 * 그런데 일시정지만 그 사실을 말하고 더 센 말인 [중지] 는 침묵했다. 몇 건이 남았는지는
 * 원장을 센 서버만 안다 — 꺼내서 붙이는 일만 한다(§178).
 * 칸이 없으면 빈 문자열이라 **옛 서버를 쓰는 고객은 종전과 글자 하나 다르지 않다.**
 */
function openOrdersText(res: InstanceStopResultLike | null | undefined): string {
  const n = typeof res?.open_orders_note === 'string' ? res.open_orders_note.trim() : '';
  return n ? ` ${n}` : '';
}

/** 서버가 준 사유 한 줄 — 없거나 빈 문자열이면 지어내지 않는다. */
function reasonText(res: InstanceStopResultLike | null | undefined): string {
  const r = typeof res?.reason === 'string' ? res.reason.trim() : '';
  return r ? ` 사유: ${r}` : '';
}

/**
 * 함께 멈춘 예약매매 전략 건수 — 실제로 셀 수 있을 때만 말한다.
 *
 * ★[중지] 는 «재개가 수동이다» 를 말하지 않고 있었다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`
 *   PC↔폰 대조에서 났다 · 백엔드 소스로 셌다 · 추측 0건)★
 *   · [중지] 는 [일시정지] 와 **같은** `pause_strategies_for_instance` 를 부른다
 *     (`instance_manager.py:2039` ↔ `:2156`). 되살리는 길은 **따로 있는 라우트**
 *     (`instances.py:2164` `resume_strategies_for_instance`)뿐이고
 *     `start_instance` 는 그것을 부르지 않는다 — 즉 **다시 [시작] 을 눌러도 전략은
 *     안 켜진다.**
 *   · 그런데 그 사실을 말하는 것은 [일시정지] 뿐이었다. [중지] 는 「예약매매 전략 N건은
 *     함께 멈췄습니다.」 로 끝나, 고객은 계좌를 다시 켜면 전략도 따라 켜진 줄 안다 —
 *     걸어 둔 전략이 조용히 꺼진 채 남는다(§178).
 *   · **같은 알림 안에서 코인 봇만 그 말을 하고 있었다** — `instanceSniperHalt` 의
 *     「다시 [시작] 을 눌러도 봇은 자동으로 켜지지 않으니 …」. 한 줄 아래에서 전략은
 *     침묵했으니, 고객이 읽는 말이 한 알림 안에서 어긋나 있었다.
 * ★문장을 여기서 새로 짓지 않는다★ [일시정지] 가 쓰는 그 한 벌
 *   (`scheduledResumeGuide.pausedStrategiesResumeNote`)을 그대로 부른다 — 두 벌이면
 *   한쪽이 낡는다(이 파일이 `instanceSniperHalt` 로 이미 세운 규약이다).
 */
function pausedCount(res: InstanceStopResultLike | null | undefined): number {
  return Array.isArray(res?.paused_strategies) ? res.paused_strategies.length : 0;
}

function pausedText(res: InstanceStopResultLike | null | undefined): string {
  const n = pausedCount(res);
  return n > 0 ? pausedStrategiesResumeNote(n) : '';
}

/**
 * 「중지했습니다」 뒤에 붙는 말 — 셋을 이 순서로 잇는다(종전 `text` 와 같은 순서다).
 * 앞뒤 공백은 걷는다: 각 토막이 스스로 앞 공백을 달고 있어서다.
 */
function stopNotice(res: InstanceStopResultLike | null | undefined): string {
  return `${pausedText(res)}${openOrdersText(res)}${sniperText(res)}`.trim();
}

export function instanceStopVerdict(
  res: InstanceStopResultLike | null | undefined,
): InstanceStopVerdict {
  const status = typeof res?.status === 'string' ? res.status.trim() : '';

  if (status === 'stopped') {
    return {
      stopped: true,
      unknown: false,
      title: '중지',
      text: `인스턴스를 중지했습니다.${pausedText(res)}${openOrdersText(res)}${sniperText(res)}`,
      notice: stopNotice(res),
      resumeAction: pausedStrategiesResumeAction(pausedCount(res)),
    };
  }
  if (status === 'stop_failed') {
    // ★무엇이 안 멈췄는지를 틀리게 말하지 않는다★ 봇이 아직 도는 갈래에서는 매매
    //   엔진은 멈춘 것이다 — 엔진을 탓하면 고객이 엉뚱한 곳을 들여다본다.
    return {
      stopped: false,
      unknown: false,
      title: '정지 실패',
      text:
        (sniperStillRunning(res)
          ? '완전히 멈추지 않았습니다 — 코인 자동 봇이 아직 돌고 있어 거래소에서 ' +
            '계속 주문이 나갈 수 있습니다.'
          : '완전히 멈추지 않았습니다 — 매매 엔진 실행이 끊기지 않아 주문이 더 나갔을 수 ' +
            '있습니다.') +
        pausedText(res) +
        openOrdersText(res) +
        reasonText(res) +
        // ★겹쳐 말하지 않는다★ 위 첫 문장이 이미 「봇이 아직 돌고 있다」를 앞세운 회만
        //   그 말을 빼고 사유·남은 포지션을 잇는다(`instanceSniperHalt` 머리말 참고).
        sniperText(res, { ledWithStillRunning: sniperStillRunning(res) }) +
        " '정지' 를 다시 눌러 주시고, 계속 멈추지 않으면 증권사/거래소에서 미체결 " +
        '주문과 포지션을 직접 확인해 주세요.',
      notice: stopNotice(res),
      resumeAction: pausedStrategiesResumeAction(pausedCount(res)),
    };
  }

  // ★모르는 응답을 성공으로 읽지 않는다(§178)★ 서버가 무엇을 했는지 모르면
  //   '중지' 로 바꾸지 않고, 모른다는 사실을 그대로 말한다.
  // ★여기서 «다시 읽어라» 고 시키지 않는다 (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ′)★ 이 알림이
  //   뜨는 폰 화면(`app/(tabs)/instances.tsx`)은 실패한 갈래마다 **이미** `refresh()` 를
  //   부른다 — 앱이 방금 한 일을 고객에게 또 시키는 말이었다. 대신 `unknown` 을 켜서
  //   화면이 그 결과를 한 문장으로 이어 붙이게 한다.
  return {
    stopped: false,
    unknown: true,
    title: '중지 결과 불명',
    text: status
      ? `중지 결과를 알 수 없습니다(서버 응답: ${status}).`
      : '중지 결과를 알 수 없습니다.',
    // ★모르는 회에 손잡이를 세우지 않는다(§178)★ 무엇이 멈췄는지를 모르므로
    //   「함께 멈춘 전략」 도 «있다» 고 말할 수 없다.
    notice: '',
    resumeAction: null,
  };
}
