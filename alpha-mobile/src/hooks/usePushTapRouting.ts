// 푸시 알림을 «눌렀을 때» 해당 화면으로 보낸다.
//
// ★시작 크래시 격리를 깨지 않는다★ `usePushSetup()` 이 `app/_layout.tsx` 에서 꺼져
// 있는 것은 그대로 둔다. 이 훅은 그보다 훨씬 좁다 — **권한 요청·토큰 발급·서버
// 등록을 하지 않고**, 알림을 «누른 결과» 만 읽는다. 모듈이 없거나 읽기가 실패하면
// 조용히 아무것도 하지 않는다(시작을 막지 않는다).
//
// 갈 곳을 정하는 규칙은 `src/lib/pushRoute.ts` 한 곳뿐이다(순수 함수).

import { useEffect } from 'react';
import { router } from 'expo-router';
import {
  addNotificationResponseReceivedListener,
  getLastNotificationTapData,
} from '../services/push';
import { pushTapTarget } from '../lib/pushRoute';

function go(data: unknown): void {
  const target = pushTapTarget(data);
  // ★모르는 종류는 아무 데도 안 보낸다★ 지금 보고 있던 화면을 그대로 둔다.
  if (!target) return;
  try {
    // ★파라미터가 있으면 같이 넘긴다★ 그래야 「어느 글에 답이 달렸는지」가
    //   화면까지 간다 — 목록만 열어 주면 고객이 그 글을 다시 찾아야 한다.
    router.push(
      (target.params
        ? { pathname: target.pathname, params: target.params }
        : target.pathname) as never,
    );
  } catch {
    // 라우터가 아직 준비되지 않았거나 경로가 막혔으면 이동만 못 한 것이다 —
    // 앱을 넘어뜨리지 않는다.
  }
}

/**
 * @param ready 라우터가 이동을 받을 수 있는 상태인가. `false` 동안에는 아무것도 안 한다
 *              (마운트 직후 `router.push` 는 삼켜질 수 있다).
 */
export function usePushTapRouting(ready: boolean = true): void {
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    (async () => {
      try {
        // ⑴ 앱이 꺼져 있을 때 눌린 알림 — 뜨자마자 한 번 읽는다.
        const last = await getLastNotificationTapData();
        if (cancelled) return;
        go(last);

        // ⑵ 앱이 떠 있는 동안 눌리는 알림.
        const off = await addNotificationResponseReceivedListener((response) => {
          go(response.notification?.data);
        });
        if (cancelled) {
          try { off?.(); } catch { /* 이미 정리됐다 */ }
          return;
        }
        unsubscribe = off;
      } catch {
        // 알림 모듈이 없는 빌드 등 — 이동만 못 한다.
      }
    })();

    return () => {
      cancelled = true;
      try { unsubscribe?.(); } catch { /* 이미 정리됐다 */ }
    };
  }, [ready]);
}
