// 앱 시작 시 푸시 알림 자동 등록 + 알림 수신 핸들러 등록
// 권한 거부 시 조용히 skip

import { useEffect } from 'react';
import {
  registerForPushNotifications,
  registerTokenToServer,
  addNotificationReceivedListener,
} from '../services/push';
import { emitNotificationReceived } from '../lib/notificationBus';

export function usePushSetup() {
  useEffect(() => {
    let cancelled = false;
    let receivedSub: any = null;

    (async () => {
      try {
        const token = await registerForPushNotifications();
        if (cancelled) return;
        if (token) {
          await registerTokenToServer(token).catch(() => {});
        }
        receivedSub = await addNotificationReceivedListener((n) => {
          console.log('[push] received', n.title, n.body);
          // 알림 화면이 떠 있으면 즉시 재조회하도록 신호만 보낸다(실제 데이터는 서버에서 다시 가져옴).
          emitNotificationReceived();
        });
      } catch {
        // 권한 거부 등 — 무시
      }
    })();

    return () => {
      cancelled = true;
      try { receivedSub?.remove?.(); } catch {}
    };
  }, []);
}
