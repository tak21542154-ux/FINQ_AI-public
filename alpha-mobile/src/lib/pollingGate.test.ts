import { describe, it, expect } from 'vitest';
import { isAwake, pollAction } from './pollingGate';

// ★이 테스트가 고정하는 것★ "고객이 알림센터를 잠깐 내렸다 올렸을 때 화면이
// 초기화되지 않는다" 와 "주머니에 넣은 동안에는 폴링이 멈춘다" 두 가지다.
// 둘은 반대 방향이라, 규칙이 한쪽으로 기울면 다른 쪽이 깨진다.

describe('isAwake', () => {
  it("멈추는 상태는 'background' 하나다", () => {
    expect(isAwake('background')).toBe(false);
  });

  it("iOS 전환 순간('inactive')은 깨어 있는 것으로 본다 — 화면이 아직 보인다", () => {
    expect(isAwake('active')).toBe(true);
    expect(isAwake('inactive')).toBe(true);
  });

  it("모르는 값은 깨어 있는 것으로 본다 — 잘못 멈추면 다시 깨울 이벤트가 안 온다", () => {
    expect(isAwake('unknown')).toBe(true);
    expect(isAwake('extension')).toBe(true);
  });
});

describe('pollAction', () => {
  it('앱을 주머니에 넣으면 멈춘다', () => {
    expect(pollAction('active', 'background')).toBe('stop');
    expect(pollAction('inactive', 'background')).toBe('stop');
  });

  it('알림센터·앱 전환기로 잠깐 inactive 가 되어도 멈추지 않는다', () => {
    expect(pollAction('active', 'inactive')).toBe('poll');
  });

  it('그 알림센터에서 돌아올 때 화면을 초기화하지 않는다', () => {
    // ★이것이 이 회차의 회귀★ 예전 규칙은 'inactive' 를 백그라운드로 쳐서
    // 돌아오는 순간 restart(= 시세 훅에선 status='loading' + 호가 비우기)를 했다.
    expect(pollAction('inactive', 'active')).toBe('poll');
  });

  it('진짜 백그라운드에서 돌아오면 즉시 한 번 맞춘다', () => {
    expect(pollAction('background', 'active')).toBe('restart');
  });

  it('백그라운드 → inactive(복귀 도중)도 낡은 값이므로 restart 다', () => {
    // iOS 복귀 경로는 background → inactive → active 다. 첫 단계에서 이미
    // 화면이 보이기 시작하므로 여기서 맞춘다.
    expect(pollAction('background', 'inactive')).toBe('restart');
  });

  it('같은 상태가 두 번 와도 그대로 돈다', () => {
    expect(pollAction('active', 'active')).toBe('poll');
  });

  it('배경에 머무는 동안에는 계속 멈춤이다', () => {
    expect(pollAction('background', 'background')).toBe('stop');
  });

  it('화면을 떠나 있으면 앱이 앞에 있어도 멈춘다', () => {
    expect(pollAction('active', 'active', false)).toBe('stop');
    expect(pollAction('background', 'active', false)).toBe('stop');
  });

  it('isFocused 기본값은 true — useFocusEffect 안에서는 항상 포커스다', () => {
    expect(pollAction('active', 'active')).toBe(pollAction('active', 'active', true));
  });
});
