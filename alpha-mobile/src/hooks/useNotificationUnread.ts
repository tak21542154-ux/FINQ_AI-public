import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import api from '../api/client';
import {
  NOTIFICATION_READ_KEY,
  notificationUnreadAfterFetch,
  notificationUnreadCount,
  parseStoredReadIds,
} from '../lib/notificationsRead';
import { subscribeNotificationReceived } from '../lib/notificationBus';
import { bindUnreadRefresh } from '../lib/notificationUnreadRefresh';

/**
 * useNotificationUnread — 알림함에 **안 읽은 알림**이 몇 건인가. 배지를 그리는 화면이 쓴다.
 *
 * ★왜 필요한가(2026-09-24 · 소스로 셌다 · 추측 0건)★ 폰에는 푸시가 없고
 * (`expo-notifications` 0건) 알림함으로 가는 길은 「시스템」 탭 카드 한 곳뿐이라,
 * 체결·라이센스 만료 알림이 쌓여도 고객에게 알리는 자리가 제품 안에 0곳이었다.
 *
 * ★언제 묻는가★ 화면에 들어올 때 한 번, 그리고 **포그라운드로 푸시가 도착한 회**에
 * 한 번 더 묻는다. 타이머는 여전히 0개다 — 폰에서 주기 조회를 걸면 화면을 떠난
 * 뒤에도 배터리와 데이터를 먹는다. (PC 는 창이 떠 있는 동안 3분마다 묻는다 — 그쪽은
 * 데스크톱이다.)
 *
 * ★★「머무는 동안」을 메운 자리(2026-09-30 · BACKLOG `ᵈʳᵛ-ʰᵈʳᵈᵒᵗ¹`)★★ 종전에는
 * `useFocusEffect` **하나**로만 셌다. 그래서 고객이 한 탭에 머무는 동안 도착한
 * 체결·손절 알림은 **탭을 옮기기 전까지** 상단줄 점도, 「시스템」 탭 배지도 켜지
 * 못했다. 이제 `lib/notificationBus` 의 「푸시 도착」을 같이 듣는다 — 그 신호는
 * `hooks/usePushSetup` 이 이미 내보내고 있었고, 듣는 자리가 알림함 화면 한 곳뿐이었다.
 * ★구독 수명은 포커스와 같다★ 떠난 배지가 뒤늦게 조회를 내보내지 않는다
 * (규칙은 `lib/notificationUnreadRefresh` 한 벌이 쥔다).
 *
 * ★모르면 말하지 않는다(§178)★
 *   · 로그인이 아니면 0 이다 — 남의 알림을 셀 수 없다.
 *   · 조회에 실패하면 배지를 0 으로 **내리지 않고** 직전 값을 그대로 둔다. 실패를
 *     「읽을 것이 없다」로 바꾸면, 알림은 실주문 체결의 기록이라 고객이 그것을 놓친다.
 *   · **반쪽만 읽힌 회(`partial:true`)도 같다**(2026-09-25). 서버가 저장된 알림을
 *     못 읽었다고 적어 보낸 회에는 이번에 센 수가 «아래한계» 일 뿐이라, 직전 값보다
 *     작으면 내리지 않는다(`notificationUnreadAfterFetch` — 규칙은 한 벌이다).
 *   · 이 기기의 읽음 표시를 못 읽은 회에는 **빈 집합**으로 센다(`parseStoredReadIds` 의
 *     규칙 그대로) — 읽은 것을 안 읽음으로 세는 쪽이지, 안 읽은 것을 숨기는 쪽이 아니다.
 *     배지는 「덜 세는」 실수보다 「더 세는」 실수가 안전하다.
 *
 * ★세는 규칙을 두 벌로 두지 않았다★ 건수는 `notificationUnreadCount` 가 내고, 그것은
 * 목록 화면이 쓰는 `effectiveReadIds` 를 그대로 부른다.
 */
export function useNotificationUnread(): number {
  const [unread, setUnread] = useState(0);
  // 화면을 떠난 뒤 늦게 도착한 응답이 배지를 되살리지 않게 한다.
  const alive = useRef(true);

  const tick = useCallback(async () => {
    if (!api.hasToken()) { if (alive.current) setUnread(0); return; }
    try {
      const r = await api.getNotifications(30, 100);
      if (!alive.current) return;
      const items = r.data?.items ?? [];
      let local = new Set<string>();
      try {
        local = parseStoredReadIds(await AsyncStorage.getItem(NOTIFICATION_READ_KEY));
      } catch {
        // 저장소가 던졌다 — 이 기기 몫을 모르는 회다. 빈 집합으로 센다(위 머리말).
      }
      if (!alive.current) return;
      const counted = notificationUnreadCount(items, local);
      // 반쪽 조회면 내리지 않는다 — 판정은 `lib/notificationsRead` 한 벌이 한다.
      setUnread((prev) => notificationUnreadAfterFetch(prev, counted, r.data?.partial));
    } catch {
      // 조회 실패 — 직전 값을 그대로 둔다(§178).
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      alive.current = true;
      void tick();
      // 포커스가 살아 있는 동안 도착한 푸시마다 다시 센다(타이머 0개).
      const off = bindUnreadRefresh(subscribeNotificationReceived, () => { void tick(); });
      return () => { off(); alive.current = false; };
    }, [tick]),
  );

  useEffect(() => () => { alive.current = false; }, []);

  return unread;
}
