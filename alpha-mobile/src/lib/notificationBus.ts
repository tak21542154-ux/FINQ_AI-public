// 인앱 알림 이벤트 버스 — 포그라운드 중 푸시 수신 시 알림 화면 자동 갱신용
// (외부 라이브러리 없이 최소 pub/sub. 실제 알림 데이터는 여전히 서버 API 가 단일 출처.)

export type NotificationBusListener = () => void;

const listeners = new Set<NotificationBusListener>();

/** 알림 화면 등 구독자에게 "새 푸시 수신" 을 알린다. 실제 목록은 각자 서버에서 다시 조회한다. */
export function emitNotificationReceived(): void {
  listeners.forEach((l) => {
    try {
      l();
    } catch {}
  });
}

/** 구독. 반환된 함수를 호출하면 구독 해제. */
export function subscribeNotificationReceived(listener: NotificationBusListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
