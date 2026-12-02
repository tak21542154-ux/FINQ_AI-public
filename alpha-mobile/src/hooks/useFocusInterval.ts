import { useCallback, useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { isAwake, pollAction } from '../lib/pollingGate';

/**
 * useFocusInterval — **화면이 떠 있고 앱이 앞에 있을 때만** 도는 폴링.
 *
 * ★왜 필요한가★ 폴링 화면들이 평범한 `useEffect` 로 `setInterval` 을 걸고 있었다.
 * expo-router 는 다른 화면으로 이동해도 스택의 화면을 **언마운트하지 않는다.**
 * 그래서 저격수 화면(5초)·모의투자(5초)·예약매매(15초)·포트폴리오(30초) 폴링이
 * 그 화면을 떠난 뒤에도 계속 돌았다. 고객 휴대폰의 배터리와 데이터를 그대로 먹는다.
 *
 * 데스크톱의 `lib/visibleInterval.ts` 와 짝이다 — 그쪽은 창이 가려지면 멈추고
 * 이쪽은 화면을 떠나거나 앱이 백그라운드로 가면 멈춘다.
 *
 * ★다시 돌아오면 즉시 한 번 맞춘다★ 주기를 기다리면 낡은 화면이 그대로 보인다.
 *
 * ★멈추는 기준은 `lib/pollingGate` 하나다★ 예전엔 `s === 'active'` 가 아니면
 * 멈췄는데, iOS 는 **앱이 그대로 보이는 순간에도** `'inactive'` 를 보낸다
 * (알림센터를 반쯤 내렸을 때·앱 전환기·시스템 팝업). 그때마다 타이머를 끊고
 * 돌아오는 순간 다시 걸면 값이 한 박자씩 튄다. 실제로 멈춰야 하는 것은
 * `'background'` 하나다 — 그 판단을 시세 훅(`useLivePrice`)과 같이 쓴다.
 *
 * ★쓰지 말아야 할 곳★ 체결 알림처럼 **어느 화면에 있든 놓치면 안 되는** 폴링,
 * 그리고 벽시계 기준 카운트다운. 멈추면 알림을 놓치거나 값이 틀린다.
 */
export function useFocusInterval(fn: () => void, intervalMs: number): void {
  // 최신 콜백을 붙잡아 둔다 — fn 이 매 렌더 새로 만들어져도 타이머를 다시 걸지 않는다.
  const saved = useRef(fn);
  useEffect(() => { saved.current = fn; }, [fn]);

  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setInterval> | null = null;

      const start = () => {
        if (timer === null) timer = setInterval(() => saved.current(), intervalMs);
      };
      const stop = () => {
        if (timer !== null) { clearInterval(timer); timer = null; }
      };

      // 화면에 들어온 순간 한 번 맞추고 시작한다.
      // ★단, 앱이 이미 백그라운드면 걸지 않는다★ 그 상태에서 타이머를 걸면
      //   `AppState` 는 이미 'background' 라 멈출 이벤트가 더 오지 않는다 —
      //   아무도 안 보는 화면의 폴링이 그대로 남는다(안드로이드는 JS 가 계속 돈다).
      let last: AppStateStatus = AppState.currentState;
      if (isAwake(last)) {
        saved.current();
        start();
      }

      const onAppState = (s: AppStateStatus) => {
        const action = pollAction(last, s);
        last = s;
        if (action === 'stop') stop();
        else if (action === 'restart') { saved.current(); start(); }
        else start();   // 'poll' — 잠깐 'inactive' 였을 뿐이면 끊지도 다시 받지도 않는다
      };
      const sub = AppState.addEventListener('change', onAppState);

      return () => { stop(); sub.remove(); };
    }, [intervalMs]),
  );
}
