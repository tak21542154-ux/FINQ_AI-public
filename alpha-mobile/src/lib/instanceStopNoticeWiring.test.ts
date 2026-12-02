/**
 * [중지]·[일시정지] 알림이 **함께 멈춘 것**을 말하고, 갈 곳을 준다
 * (2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑻`).
 *
 * ★지어낸 문제가 아니다★ 고친 것은 둘이다 ::
 *  ⑴ 폰 `app/(tabs)/instances.tsx` 는 `if (!verdict.stopped)` 인 회에만 알림을 띄웠다 —
 *    즉 **[중지] 가 성공하면 아무 말도 안 했다.** 성공 갈래에 붙는 말 셋(함께 멈춘
 *    예약매매 전략 · 증권사에 남은 미체결 주문 · 함께 선 코인 봇)이 통째로 버려졌다.
 *    PC 는 같은 회에 `toastSuccess(verdict.text)` 로 띄운다.
 *  ⑵ 본문이 가리키는 「시스템」 탭 › 「예약 매매」 는 **탭바에 안 뜨는 화면**인데
 *    (`app/(tabs)/_layout.tsx` 에서 `href: null`) 알림 단추가 [확인] 하나뿐이었다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { instanceStopVerdict } from './instanceStopResult';
import { instancePauseVerdict } from './instancePauseResult';
import {
  SCHEDULED_OPEN_ACTION,
  SCHEDULED_ROUTE,
  SCHEDULED_WHERE,
} from './scheduledResumeGuide';

describe('[중지] 성공 회 — 함께 멈춘 것을 말한다', () => {
  it('예약매매 전략이 함께 멈췄으면 notice 가 차고, 갈 곳이 붙는다', () => {
    const v = instanceStopVerdict({ status: 'stopped', paused_strategies: [1, 2] });
    expect(v.stopped).toBe(true);
    expect(v.notice).not.toBe('');
    expect(v.notice).toContain('예약매매 전략 2건');
    // 어디로 가야 하는지를 문장이 말한다 — 그 이름은 한 벌에서 온다.
    expect(v.text).toContain(SCHEDULED_WHERE);
    expect(v.resumeAction).toEqual(SCHEDULED_OPEN_ACTION);
    expect(v.resumeAction?.route).toBe(SCHEDULED_ROUTE);
  });

  it('미체결 주문만 남은 회에도 말한다(전략은 0건이라 갈 곳은 없다)', () => {
    const v = instanceStopVerdict({
      status: 'stopped',
      paused_strategies: [],
      open_orders_note: '증권사에 미체결 주문 1건이 남아 있습니다.',
    });
    expect(v.notice).toBe('증권사에 미체결 주문 1건이 남아 있습니다.');
    // ★없는 사실로 손잡이를 세우지 않는다(§178)★ 멈춘 전략이 0건이면 보낼 곳도 없다.
    expect(v.resumeAction).toBeNull();
  });

  it('붙은 말이 없는 회는 빈 문자열이다 — 화면은 종전처럼 조용하다', () => {
    const v = instanceStopVerdict({ status: 'stopped' });
    expect(v.text).toBe('인스턴스를 중지했습니다.');
    expect(v.notice).toBe('');
    expect(v.resumeAction).toBeNull();
  });

  it('모르는 응답에는 갈 곳도 notice 도 없다(§178)', () => {
    const v = instanceStopVerdict({ status: 'weird', paused_strategies: [1] });
    expect(v.unknown).toBe(true);
    expect(v.notice).toBe('');
    expect(v.resumeAction).toBeNull();
  });

  it('멈추지 못한 회에도 함께 멈춘 전략이 있으면 갈 곳을 준다', () => {
    const v = instanceStopVerdict({ status: 'stop_failed', paused_strategies: [1] });
    expect(v.stopped).toBe(false);
    expect(v.resumeAction).toEqual(SCHEDULED_OPEN_ACTION);
  });
});

describe('[일시정지] — 같은 손잡이를 준다', () => {
  it('함께 멈춘 전략이 있으면 갈 곳이 붙는다', () => {
    const v = instancePauseVerdict({ status: 'paused', paused_strategies: [1, 2, 3] });
    expect(v.paused).toBe(true);
    expect(v.text).toContain('예약매매 전략 3건');
    expect(v.resumeAction).toEqual(SCHEDULED_OPEN_ACTION);
  });

  it('전략 0건이면 갈 곳이 없다', () => {
    const v = instancePauseVerdict({ status: 'paused', paused_strategies: [] });
    expect(v.resumeAction).toBeNull();
  });

  it('모르는 응답에는 갈 곳이 없다', () => {
    const v = instancePauseVerdict({ status: '' });
    expect(v.unknown).toBe(true);
    expect(v.resumeAction).toBeNull();
  });
});

describe('화면이 그 둘을 실제로 쓴다', () => {
  const src = readFileSync(
    join(__dirname, '..', '..', 'app', '(tabs)', 'instances.tsx'),
    'utf-8',
  );

  it('[중지] 성공 회에 notice 가 있으면 알림을 띄운다', () => {
    expect(src).toMatch(/else if \(verdict\.notice\)/);
  });

  it('알림 단추를 판정이 들고 온 갈 곳으로 만든다', () => {
    expect(src).toContain('resumeAlertButtons(verdict.resumeAction)');
    // 경로 문자열을 화면에서 새로 짓지 않는다 — 한 벌에서 온다.
    expect(src).not.toContain("'/(tabs)/scheduled'");
  });
});
