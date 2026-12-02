/**
 * notificationUnreadRefresh — 「포그라운드에서 푸시가 도착한 회」에만 배지를 다시 세게
 * 묶어 주는 한 벌. `hooks/useNotificationUnread` 가 쓴다.
 *
 * ★왜 필요한가(2026-09-30 · 소스로 셌다 · 추측 0건)★ 배지(상단줄 알림 점 ·
 * 「시스템」 탭 카드)는 `useFocusEffect` 로만 셌다 — 고객이 한 탭에 **머무는 동안**
 * 도착한 체결·손절 알림은 탭을 옮기기 전까지 점을 켜지 못했다
 * (BACKLOG `ᵈʳᵛ-ʰᵈʳᵈᵒᵗ¹` 이 남긴 조각).
 *
 * ★타이머를 걸지 않았다★ 폰 배터리 때문이다(`useNotificationUnread` 머리말 그대로).
 * 대신 **이미 있던** 신호를 듣는다 :: `lib/notificationBus` 의
 * `emitNotificationReceived()` — `hooks/usePushSetup` 이 포그라운드 푸시 수신
 * (`addNotificationReceivedListener`)마다 부르고 있었고, 그것을 듣는 자리는
 * 알림함 화면(`app/notifications.tsx`) **한 곳뿐**이었다.
 *
 * ★소켓(`alphaWs.onExecution`)은 쓰지 않았다 — 세고 나서 적는다(§178)★
 * 백엔드에서 `{"type":"execution"}` 을 내보내는 자리는 `ws/realtime.py:118`
 * `broadcast_execution` 하나이고 그 함수를 **부르는 곳이 0곳**이다
 * (`git grep broadcast_execution` — 주석·문서 제외). 그 길로 묶으면 고객 화면이
 * 한 픽셀도 안 바뀐다.
 *
 * ★듣기를 그만둔 뒤에 도착한 회는 0건 센다★ 화면을 떠난 배지가 뒤늦게 조회를
 * 내보내면 배터리·데이터를 먹는다. 그래서 수명을 **포커스와 같게** 묶는다.
 */

export type Unsubscribe = () => void;

/**
 * 「푸시 도착」을 듣고 `recount()` 를 부른다. 반환값을 부르면 듣기를 그만둔다.
 *
 * - 그만둔 뒤에 오는 회는 **세지 않는다**(버스가 이미 지운 리스너를 한 번 더 부르는
 *   구현이더라도 여기서 막힌다).
 * - 두 번 그만둬도 안전하다(두 번째는 아무 일도 안 한다).
 * - 구독 해제가 터져도 삼킨다 — 그만두는 길이 막히면 화면이 못 내려간다.
 */
export function bindUnreadRefresh(
  subscribe: (listener: () => void) => Unsubscribe,
  recount: () => void,
): Unsubscribe {
  let listening = true;
  const off = subscribe(() => {
    if (!listening) return;
    recount();
  });
  return () => {
    if (!listening) return;
    listening = false;
    try {
      off();
    } catch {
      // 구독 해제가 터졌다 — 위 `listening` 이 이미 막았으므로 더 셀 일은 없다.
    }
  };
}
