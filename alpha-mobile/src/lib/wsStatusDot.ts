/* ── 상단줄 α 로고 옆의 실시간 연결 점 (2026-09-30, 조각 ᵈʳᵛ-ʷˢᵈᵒᵗ) ────────────────
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★ `src/ui/TopHeader.tsx` 의
 * `useWsStatus` 는 `false`(=오프라인)로 시작해서 `alphaWs.onConnectionChange` 가
 * 알려 줄 때까지 기다린다. 그런데 그 구독 함수는 **명부에 이름만 올린다** ::
 *
 *     onConnectionChange(handler) { this.connectionHandlers.add(handler); ... }
 *
 * 「지금 연결돼 있는가」를 **한 글자도 알려 주지 않는다.** 연결 사실은
 * `ws.onopen` 이 **그 순간 붙어 있던 구독자에게만** 한 번 외치고 사라진다
 * (`services/websocket.ts` — `onopen`/`onclose` 두 자리).
 *
 * ★그래서 고객이 겪던 일 — 탭을 옮기면 점이 회색으로 죽는다★ 소켓은 앱을 켤 때
 * **한 번** 맺힌다(`app/_layout.tsx` 의 `alphaWs.connect()`). 탭 화면은 **처음
 * 들어갈 때** 만들어진다(`@react-navigation/bottom-tabs` 의 `BottomTabView` 가
 * `lazy = true` 기본값으로 「navigated to」 한 탭만 `loaded` 에 넣는다 — 소스를 열어
 * 확인했다). 헤더는 탭마다 하나씩 생기므로, **소켓이 열린 뒤에 처음 들어간 탭의
 * 헤더는 열렸다는 말을 들을 기회가 영영 없다.** 홈에서는 초록인 점이 계좌·시세
 * 탭에서는 회색이고, 그 상태가 그 세션 내내 간다 — 같은 앱이 같은 순간에
 * 「실시간 연결됨」과 「오프라인」을 **동시에** 말한다.
 *
 * ★이 점이 틀릴 때 고객이 잃는 것 — 세고 나서 적는다★ 폰에서 「시세·체결이 지금
 * 흐르는가」를 말하는 자리는 이 점 **하나뿐**이다(`onConnectionChange` 구독자는
 * 헤더 하나다 — `useAlphaWs` 는 부르는 곳이 0곳이다). 그것이 회색이면 고객은 눈앞의
 * 잔고·호가를 낡은 값으로 의심하고, 멀쩡한 연결을 고치려고 앱을 다시 켜거나 다시
 * 로그인한다. 시스템 트레이딩에서 「내 숫자가 지금 것인가」는 추측으로 둘 값이 아니다.
 *
 * ★고침 — 명부가 «지금 값» 을 아는 채로 새 구독자를 받는다★ 붙는 순간 한 번
 * 알려 주면 늦게 온 구독자도 곧 참을 말한다. 이 파일은 소켓·화면을 모르는 순수
 * 함수만 담는다(`WebSocket` 전역을 쓰지 않는다 — 지금 값은 부르는 쪽이 낸다).
 *
 * ★모르면 초록으로 말하지 않는다(§178)★ 지금 값을 내는 함수가 터지면 `false` 다.
 * 「연결됐다」는 확인된 회에만 하는 말이고, 못 물어본 회는 오프라인 쪽으로 눕는다.
 *
 * ★새 어휘 0글자★ 두 라벨은 `TopHeader` 가 이미 쓰고 있던 그 말 그대로다.
 */

/** 점이 초록인 회의 접근성 라벨 — 종전 `TopHeader` 의 그 말 그대로다. */
export const WS_DOT_LABEL_ONLINE = '실시간 연결됨';

/** 점이 회색인 회의 접근성 라벨 — 종전 `TopHeader` 의 그 말 그대로다. */
export const WS_DOT_LABEL_OFFLINE = '오프라인';

/**
 * 연결 점의 접근성 라벨. 점을 못 보는 고객에게도 같은 두 갈래를 소리로 낸다.
 *
 * ★불리언이 아닌 값은 오프라인이다(§178)★ 「연결됐다」고 말할 근거가 없는 회다.
 */
export function wsDotAccessibilityLabel(connected: unknown): string {
  return connected === true ? WS_DOT_LABEL_ONLINE : WS_DOT_LABEL_OFFLINE;
}

export type WsConnectionHandler = (connected: boolean) => void;

export interface WsConnectionSubscribers {
  /** 명부에 올리고 **그 자리에서 지금 값을 한 번** 알려 준다. 떼는 함수를 돌려준다. */
  subscribe(handler: WsConnectionHandler): () => void;
  /** 상태가 바뀐 회 — 올라 있는 모두에게 알린다. */
  notify(connected: boolean): void;
  /** 지금 올라 있는 구독자 수(시험이 「뗐는가」를 잰다). */
  count(): number;
}

/**
 * 연결 상태 구독자 명부 — ★새로 붙은 구독자에게 «지금 값» 을 먼저 알려 준다★
 *
 * `current` 는 부르는 쪽이 낸다(소켓의 `readyState` 를 이 파일이 알 필요가 없다).
 * ⑴ 지금 값을 내다 터지면 **오프라인**으로 말한다(§178 — 모르면 초록이 아니다).
 * ⑵ 한 구독자의 핸들러가 터져도 나머지에게는 그대로 알린다 — 헤더 하나가 언마운트
 *    중이라고 다른 탭의 점이 굳어서는 안 된다.
 */
export function createWsConnectionSubscribers(
  current: () => boolean,
): WsConnectionSubscribers {
  const handlers = new Set<WsConnectionHandler>();

  const now = (): boolean => {
    try {
      return current() === true;
    } catch {
      return false;
    }
  };

  return {
    subscribe(handler: WsConnectionHandler): () => void {
      handlers.add(handler);
      try {
        handler(now());
      } catch {
        /* 구독자가 터져도 명부는 남는다 — 다음 알림은 받아야 한다. */
      }
      return () => {
        handlers.delete(handler);
      };
    },
    notify(connected: boolean): void {
      // 알리는 중에 구독을 떼는 구독자가 있어도 순회가 깨지지 않게 복사해서 돈다.
      for (const h of Array.from(handlers)) {
        try {
          h(connected);
        } catch {
          /* 한 구독자의 실패가 나머지를 막지 않는다. */
        }
      }
    },
    count(): number {
      return handlers.size;
    },
  };
}
