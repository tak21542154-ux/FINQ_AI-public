// 상단줄 [새로고침] 과 각 탭의 «이미 있는» 다시-불러오기를 잇는 훅 두 개
// (조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ² · 판정과 명부는 `lib/tabRefreshBus`)

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  isTabRefreshAvailable,
  registerTabRefresher,
  subscribeTabRefreshAvailability,
  type TabRefresher,
} from '../lib/tabRefreshBus';

/**
 * 「이 화면이 보이는 동안 상단줄 [새로고침] 은 이것을 부른다」.
 *
 * ★넘기는 함수의 정체(identity)가 매 그림마다 바뀌어도 된다★ 화면들의 `onRefresh` 는
 * 대개 렌더마다 새로 만들어진다(`app/(tabs)/index.tsx` 가 그렇다). 그것을 그대로
 * 의존성에 넣으면 포커스 효과가 매 그림마다 풀고-다시 걸려 헛돈다. 그래서 **최신
 * 것을 담아 두고** 등록은 포커스마다 한 번만 한다.
 */
export function useTabRefresh(run: TabRefresher): void {
  const latest = useRef(run);
  latest.current = run;
  useFocusEffect(
    useCallback(() => registerTabRefresher(() => latest.current()), []),
  );
}

/**
 * 헤더가 아이콘을 잠글지 정하는 훅.
 *
 * ★`false` 로 시작하지 않는다 — 같은 파일의 소켓 점이 이미 배운 것이다★ 헤더는 그 탭에
 * 처음 들어갈 때 만들어지므로, 이미 등록을 마친 화면 위에서 늦게 만들어진 헤더가
 * `false` 로 시작하면 멀쩡한 버튼이 한 프레임 이상 잠겨 보인다.
 */
export function useTabRefreshAvailable(): boolean {
  const [available, setAvailable] = useState(() => isTabRefreshAvailable());
  useEffect(() => {
    setAvailable(isTabRefreshAvailable()); // 구독이 붙는 사이에 바뀐 것을 놓치지 않는다
    return subscribeTabRefreshAvailability(setAvailable);
  }, []);
  return available;
}
