/**
 * 상단줄 실시간 연결 점 — 「늦게 붙은 구독자도 참을 듣는가」를 못 박는 시험.
 *
 * ★이 시험이 잡는 회귀★ 구독 함수가 다시 「명부에 이름만 올리는」 꼴로 돌아가면
 * ⑴ 「붙는 자리에서 지금 값을 받는다」가 빨강이 된다. 소켓이 열린 뒤에 만들어진
 * 탭 헤더의 점이 세션 내내 회색으로 굳던 그 결함이다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import {
  WS_DOT_LABEL_OFFLINE,
  WS_DOT_LABEL_ONLINE,
  createWsConnectionSubscribers,
  wsDotAccessibilityLabel,
} from './wsStatusDot';

describe('wsDotAccessibilityLabel — 점을 못 보는 고객에게도 같은 두 갈래', () => {
  it('연결된 회에는 「실시간 연결됨」', () => {
    expect(wsDotAccessibilityLabel(true)).toBe('실시간 연결됨');
    expect(wsDotAccessibilityLabel(true)).toBe(WS_DOT_LABEL_ONLINE);
  });

  it('끊긴 회에는 「오프라인」', () => {
    expect(wsDotAccessibilityLabel(false)).toBe('오프라인');
    expect(wsDotAccessibilityLabel(false)).toBe(WS_DOT_LABEL_OFFLINE);
  });

  it('두 라벨은 서로 다르다 — 같아지면 고객이 못 가른다', () => {
    expect(WS_DOT_LABEL_ONLINE).not.toBe(WS_DOT_LABEL_OFFLINE);
  });

  it('★모르는 값은 오프라인이다(§178)★ 연결됐다고 말할 근거가 없는 회다', () => {
    for (const v of [undefined, null, 0, 1, '', 'true', NaN, {}, []]) {
      expect(wsDotAccessibilityLabel(v)).toBe(WS_DOT_LABEL_OFFLINE);
    }
  });
});

describe('createWsConnectionSubscribers — ★붙는 자리에서 지금 값을 받는다★', () => {
  it('소켓이 이미 열려 있으면 새 구독자는 곧 true 를 듣는다', () => {
    const subs = createWsConnectionSubscribers(() => true);
    const h = vi.fn();
    subs.subscribe(h);
    expect(h).toHaveBeenCalledTimes(1);
    expect(h).toHaveBeenCalledWith(true);
  });

  it('★이것이 이 조각의 고침이다★ 열린 뒤에 붙은 구독자도 회색에 갇히지 않는다', () => {
    // 소켓이 열린다(그때 붙어 있던 구독자에게만 알림이 간다).
    let open = false;
    const subs = createWsConnectionSubscribers(() => open);
    const early = vi.fn();
    subs.subscribe(early);
    expect(early).toHaveBeenLastCalledWith(false);
    open = true;
    subs.notify(true);
    expect(early).toHaveBeenLastCalledWith(true);

    // 그 뒤에 만들어진 탭 헤더 — 종전에는 아무 말도 못 들었다.
    const late = vi.fn();
    subs.subscribe(late);
    expect(late).toHaveBeenCalledTimes(1);
    expect(late).toHaveBeenCalledWith(true);
  });

  it('소켓이 안 열렸으면 false 를 듣는다 — 종전과 같은 회다', () => {
    const subs = createWsConnectionSubscribers(() => false);
    const h = vi.fn();
    subs.subscribe(h);
    expect(h).toHaveBeenCalledWith(false);
  });

  it('★지금 값을 내다 터지면 초록이 아니다(§178)★', () => {
    const subs = createWsConnectionSubscribers(() => {
      throw new Error('소켓을 못 물어봤다');
    });
    const h = vi.fn();
    expect(() => subs.subscribe(h)).not.toThrow();
    expect(h).toHaveBeenCalledWith(false);
  });

  it('불리언이 아닌 지금 값도 초록으로 새지 않는다', () => {
    const subs = createWsConnectionSubscribers((() => 1) as unknown as () => boolean);
    const h = vi.fn();
    subs.subscribe(h);
    expect(h).toHaveBeenCalledWith(false);
  });

  it('notify 는 올라 있는 모두에게 알린다', () => {
    const subs = createWsConnectionSubscribers(() => false);
    const a = vi.fn();
    const b = vi.fn();
    subs.subscribe(a);
    subs.subscribe(b);
    subs.notify(true);
    expect(a).toHaveBeenLastCalledWith(true);
    expect(b).toHaveBeenLastCalledWith(true);
  });

  it('뗀 구독자에게는 더 안 알린다 — 언마운트한 헤더가 되살아나지 않는다', () => {
    const subs = createWsConnectionSubscribers(() => false);
    const h = vi.fn();
    const off = subs.subscribe(h);
    expect(subs.count()).toBe(1);
    off();
    expect(subs.count()).toBe(0);
    subs.notify(true);
    expect(h).toHaveBeenCalledTimes(1); // 붙을 때의 그 한 번뿐이다
  });

  it('알리는 중에 스스로 떼는 구독자가 있어도 나머지가 다 듣는다', () => {
    const subs = createWsConnectionSubscribers(() => false);
    const seen: string[] = [];
    let offSelf: (() => void) | null = null;
    offSelf = subs.subscribe(() => {
      seen.push('self');
      offSelf?.();
    });
    subs.subscribe(() => { seen.push('other'); });
    seen.length = 0;
    expect(() => subs.notify(true)).not.toThrow();
    expect(seen).toContain('other');
  });

  it('한 구독자가 터져도 나머지 탭의 점은 갱신된다', () => {
    const subs = createWsConnectionSubscribers(() => false);
    const good = vi.fn();
    subs.subscribe(() => { throw new Error('언마운트 중'); });
    subs.subscribe(good);
    expect(() => subs.notify(true)).not.toThrow();
    expect(good).toHaveBeenLastCalledWith(true);
  });

  it('구독자가 터져도 명부에 남는다 — 다음 알림은 받아야 한다', () => {
    const subs = createWsConnectionSubscribers(() => {
      throw new Error('못 물어봤다');
    });
    const h = vi.fn(() => { throw new Error('첫 회에 터졌다'); });
    subs.subscribe(h);
    expect(subs.count()).toBe(1);
    subs.notify(true);
    expect(h).toHaveBeenCalledTimes(2);
  });
});

/**
 * ★순수 판정만 재면 배선이 빠진 날을 못 잡는다★ 명부가 아무리 옳아도 소켓이 그것을
 * 안 쓰면 점은 종전처럼 회색으로 굳는다. `services/websocket.ts` 는 `WebSocket`·
 * `AsyncStorage` 전역을 타서 이 러너가 못 세우므로 **소스로 센다**
 * (`headerNotifDot.test.ts` 와 같은 까닭).
 */
const WS = readFileSync(join(__dirname, '..', 'services', 'websocket.ts'), 'utf-8');
const HEADER = readFileSync(join(__dirname, '..', 'ui', 'TopHeader.tsx'), 'utf-8');

describe('배선 — 실시간 연결 점', () => {
  it('★구독이 「명부에 이름만 올리던」 자리가 사라졌다★', () => {
    // 종전: onConnectionChange 가 `this.connectionHandlers.add(handler)` 한 줄이었다.
    expect(WS).not.toContain('connectionHandlers');
  });

  it('소켓이 한 벌 명부를 쓴다 — 붙는 자리에서 지금 값이 나간다', () => {
    expect(WS).toContain("from '../lib/wsStatusDot'");
    expect(WS).toMatch(
      /private connection = createWsConnectionSubscribers\(\(\) => this\.isConnected\(\)\);/,
    );
    expect(WS).toMatch(/return this\.connection\.subscribe\(handler\);/);
  });

  it('열림·닫힘도 같은 명부로 알린다', () => {
    expect(WS).toContain('this.connection.notify(true);');
    expect(WS).toContain('this.connection.notify(false);');
  });

  it('★열려 있던 소켓을 조용히 접는 회에도 «끊겼다» 고 말한다★ 재연결 사이에 초록으로 안 남는다', () => {
    expect(WS).toMatch(/const wasOpen = ws\?\.readyState === WebSocket\.OPEN;/);
    expect(WS).toMatch(/if \(wasOpen\) this\.connection\.notify\(false\);/);
  });

  it('헤더는 `false` 로 시작하지 않는다 — 첫 그림부터 참을 그린다', () => {
    expect(HEADER).not.toMatch(/useState\(false\)/);
    expect(HEADER).toMatch(/useState\(\(\) => alphaWs\.isConnected\(\)\)/);
  });

  it('점의 접근성 라벨도 같은 한 벌이 만든다 — 굳은 두 글귀가 아니다', () => {
    expect(HEADER).toContain('accessibilityLabel={wsDotAccessibilityLabel(wsConnected)}');
    expect(HEADER).not.toContain("wsConnected ? '실시간 연결됨' : '오프라인'");
  });
});
