import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

/**
 * useFocusEpoch — **화면에 들어올 때마다 1씩 오르는 수.** 「한 번만 읽는」 목록을
 * 돌아왔을 때 딱 한 번 다시 읽게 하는 열쇠다.
 *
 * ★왜 필요한가 (2026-09-10 실측 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹)★
 * expo-router 는 탭을 옮겨도 화면을 **언마운트하지 않는다**(`useFocusInterval` 이
 * 같은 사실 위에 서 있다). 그래서 `if (x !== null) return;` 로 막아 둔 «한 번만
 * 읽기» 는 그 화면을 처음 연 뒤로 **영영 다시 안 읽는다.** 고객이 다른 탭에서
 * 계좌를 지우거나 조건검색식을 새로 만들고 돌아와도 화면은 옛날 것을 들고 있다.
 *
 * ★폴링이 아니다★ 15초마다 긁는 `useFocusInterval` 과 달리, 이건 **사람이
 * 화면에 들어온 순간에만** 오른다. 저사양 폰에서 호출이 늘지 않는다 —
 * 화면 하나당 들어올 때 한 번이고, 그나마도 쓰는 쪽이 「읽을 이유가 있는가」를
 * 따로 본 뒤에 부른다.
 *
 * ★값을 비우지 않는다★ 쓰는 쪽은 `setX(null)` 대신 「마지막으로 읽은 epoch」을
 * 들고 비교한다. 손에 든 값을 그대로 두고 뒤에서 갈아끼우므로, 돌아올 때마다
 * 고지·버튼이 사라졌다 나타나는 깜빡임이 없다.
 */
export function useFocusEpoch(): number {
  const [epoch, setEpoch] = useState(0);
  // ★첫 포커스는 세지 않는다★ 마운트할 때 이미 화면이 떠 있으면 `useFocusEffect` 가
  //   그 자리에서 한 번 돈다. 거기서도 수를 올리면 0 → 1 로 바뀌어, 쓰는 쪽이
  //   마운트에 한 번(0) · 곧바로 또 한 번(1) **같은 목록을 두 번 읽는다.** 처음 값
  //   0 이 곧 「첫 포커스」다 — 두 번째로 들어올 때부터 오른다.
  const seenFocus = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!seenFocus.current) { seenFocus.current = true; return; }
    setEpoch((n) => n + 1);
  }, []));
  return epoch;
}
