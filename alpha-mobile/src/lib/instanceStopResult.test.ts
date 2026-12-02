import { describe, it, expect } from 'vitest';
import { instanceStopVerdict } from './instanceStopResult';

describe('instanceStopVerdict — 200 을 성공으로 읽지 않는다', () => {
  it('stopped 면 멈췄다고 말하고 목록을 중지로 바꿔도 된다', () => {
    const v = instanceStopVerdict({ status: 'stopped' });
    expect(v.stopped).toBe(true);
    expect(v.text).toBe('인스턴스를 중지했습니다.');
  });

  it('함께 멈춘 예약매매 전략은 셀 수 있을 때만 말한다', () => {
    expect(instanceStopVerdict({ status: 'stopped', paused_strategies: [1, 2] }).text).toContain(
      '예약매매 전략 2건',
    );
    expect(instanceStopVerdict({ status: 'stopped', paused_strategies: [] }).text).not.toContain(
      '예약매매',
    );
    expect(instanceStopVerdict({ status: 'stopped' }).text).not.toContain('예약매매');
  });

  it('stop_failed 면 멈췄다고 하지 않고, 주문이 더 나갔을 수 있다고 말한다', () => {
    const v = instanceStopVerdict({ status: 'stop_failed', reason: '실행 취소 대기 시간 초과' });
    expect(v.stopped).toBe(false);
    expect(v.text).toContain('완전히 멈추지 않았습니다');
    expect(v.text).toContain('주문이 더 나갔을 수 있습니다');
    expect(v.text).toContain('사유: 실행 취소 대기 시간 초과');
    // 지금 할 수 있는 일을 준다
    expect(v.text).toContain('다시 눌러');
  });

  it('사유가 없으면 지어내지 않는다', () => {
    expect(instanceStopVerdict({ status: 'stop_failed' }).text).not.toContain('사유:');
    expect(instanceStopVerdict({ status: 'stop_failed', reason: '   ' }).text).not.toContain('사유:');
  });

  it('모르는 응답은 성공으로 읽지 않는다(§178)', () => {
    const v = instanceStopVerdict({ status: 'queued' });
    expect(v.stopped).toBe(false);
    expect(v.text).toContain('알 수 없습니다');
    expect(v.text).toContain('queued');
  });

  it('본문이 비어도(null·undefined·{}) 멈췄다고 하지 않는다', () => {
    expect(instanceStopVerdict(null).stopped).toBe(false);
    expect(instanceStopVerdict(undefined).stopped).toBe(false);
    expect(instanceStopVerdict({}).stopped).toBe(false);
  });

  it('실패 갈래는 "중지했습니다" 라고 말하지 않는다', () => {
    const v = instanceStopVerdict({ status: 'stop_failed', reason: 'x' });
    expect(v.text).not.toContain('중지했습니다');
  });

  it('제목은 Alert 에 그대로 쓰인다 — 성공/실패/불명이 구분된다', () => {
    expect(instanceStopVerdict({ status: 'stopped' }).title).toBe('중지');
    expect(instanceStopVerdict({ status: 'stop_failed' }).title).toBe('정지 실패');
    expect(instanceStopVerdict({ status: 'queued' }).title).toBe('중지 결과 불명');
  });
});

// ── 증권사에 남은 주문 (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ) ───────────────
//
// [중지] 도 [일시정지] 와 같은 `pause_strategies_for_instance` 를 부른다 — 전략 상태만
// 바뀌고 증권사에 낸 지정가 미체결 주문은 그대로 살아 있다. 그런데 일시정지만 그 사실을
// 말하고 더 센 말인 [중지] 가 침묵했다.
describe('instanceStopVerdict — 증권사에 남은 주문', () => {
  const NOTE =
    '중지는 이미 낸 주문을 취소하지 않습니다 — 증권사에 낸 주문 3건이 아직 체결되지 않았습니다. 증권사 앱에서 확인·취소해 주세요.';

  it('서버가 준 문장을 성공 문구에 그대로 싣는다', () => {
    const v = instanceStopVerdict({
      status: 'stopped',
      paused_strategies: [1, 2],
      open_orders_note: NOTE,
    });
    expect(v.stopped).toBe(true);
    expect(v.text).toContain(NOTE);
    // 전략이 함께 멈춘 사실도 그대로 남아 있어야 한다 — 덮어쓰지 않는다.
    expect(v.text).toContain('2건');
  });

  it('정지 실패 갈래에서도 말한다 — 그때가 더 중요하다', () => {
    const v = instanceStopVerdict({
      status: 'stop_failed',
      reason: 'engine stuck',
      open_orders_note: NOTE,
    });
    expect(v.stopped).toBe(false);
    expect(v.text).toContain(NOTE);
    expect(v.text).toContain('사유: engine stuck');
  });

  it('칸이 없거나 빈 문자열이면 종전과 글자 하나 다르지 않다', () => {
    const before = instanceStopVerdict({ status: 'stopped', paused_strategies: [1] }).text;
    expect(
      instanceStopVerdict({ status: 'stopped', paused_strategies: [1], open_orders_note: '   ' })
        .text,
    ).toBe(before);
    expect(
      instanceStopVerdict({ status: 'stopped', paused_strategies: [1], open_orders_note: 3 }).text,
    ).toBe(before);
  });

  it('여기서 문장을 지어내지 않는다 — 서버가 말이 없으면 침묵한다', () => {
    expect(
      instanceStopVerdict({ status: 'stopped', paused_strategies: [1] }).text,
    ).not.toContain('증권사 앱');
  });
});
