import { describe, it, expect } from 'vitest';
import { instancePauseVerdict } from './instancePauseResult';
import { SCHEDULED_SCREEN_TITLE } from './scheduledResumeGuide';

describe('instancePauseVerdict — 200 을 성공으로 읽지 않는다', () => {
  it('paused 면 멈췄다고 말하고 목록을 일시정지로 바꿔도 된다', () => {
    const v = instancePauseVerdict({ status: 'paused' });
    expect(v.paused).toBe(true);
    expect(v.text).toBe('인스턴스를 일시정지했습니다.');
  });

  it('함께 멈춘 예약매매 전략은 셀 수 있을 때만 말한다', () => {
    expect(instancePauseVerdict({ status: 'paused', paused_strategies: [1, 2] }).text).toContain(
      '예약매매 전략 2건',
    );
    expect(instancePauseVerdict({ status: 'paused', paused_strategies: [] }).text).not.toContain(
      '예약매매',
    );
    expect(instancePauseVerdict({ status: 'paused' }).text).not.toContain('예약매매');
  });

  it('★재개가 자동이 아니라는 것을 말한다★ 안 적으면 켜 놓은 줄 알고 기다린다', () => {
    const v = instancePauseVerdict({ status: 'paused', paused_strategies: [9] });
    expect(v.text).toContain('자동으로 재개되지 않');
    // ★가리키는 자리가 폰에 실재해야 한다★ 종전 「전략 화면」 은 어디에도 안 그려졌다
    //   (조각 ᵈʳᵛ-o¹ᵇ). 이름 한 벌·전제는 `scheduledResumeGuide.test.ts` 가 맡는다.
    expect(v.text).toContain(`「${SCHEDULED_SCREEN_TITLE}」`);
  });

  it('pause_failed 면 멈췄다고 하지 않고, 주문이 더 나갈 수 있다고 말한다', () => {
    const v = instancePauseVerdict({ status: 'pause_failed', reason: 'boom' });
    expect(v.paused).toBe(false);
    expect(v.text).toContain('멈추지 않았습니다');
    expect(v.text).toContain('주문이 더 나갈 수 있습니다');
    expect(v.text).toContain('사유: boom');
    // 지금 할 수 있는 일을 준다 — 확실히 멈추는 길은 [중지] 다
    expect(v.text).toContain('중지');
  });

  it('일시정지에 실패해도 멈춘 전략 건수는 그대로 말한다', () => {
    const v = instancePauseVerdict({ status: 'pause_failed', paused_strategies: [1] });
    expect(v.text).toContain('예약매매 전략 1건');
  });

  it('사유가 없으면 지어내지 않는다', () => {
    expect(instancePauseVerdict({ status: 'pause_failed' }).text).not.toContain('사유:');
    expect(instancePauseVerdict({ status: 'pause_failed', reason: '  ' }).text).not.toContain(
      '사유:',
    );
  });

  it('모르는 응답은 성공으로 읽지 않는다(§178)', () => {
    const v = instancePauseVerdict({ status: 'queued' });
    expect(v.paused).toBe(false);
    expect(v.text).toContain('알 수 없습니다');
    expect(v.text).toContain('queued');
  });

  it('본문이 없거나 망가져도 성공이라 하지 않는다', () => {
    for (const res of [null, undefined, {}, { status: '' }, { status: 123 as any }]) {
      const v = instancePauseVerdict(res as any);
      expect(v.paused).toBe(false);
      expect(v.text).toContain('알 수 없습니다');
    }
  });

  it('전략 건수가 배열이 아니면 세지 않는다', () => {
    expect(
      instancePauseVerdict({ status: 'paused', paused_strategies: 3 as any }).text,
    ).not.toContain('예약매매');
  });
});

// ── 증권사에 남은 주문 (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²) ────────────────
//
// 일시정지는 `ScheduledStrategy.status` 만 바꾼다 — 그 전략들이 증권사에 낸 지정가
// 미체결 주문은 그대로 살아 있다. 종전 문구는 「전략 N건도 함께 멈췄습니다」까지라
// 고객은 계좌를 다 멈춘 줄 알고 창을 닫았다.
describe('instancePauseVerdict — 증권사에 남은 주문', () => {
  const NOTE =
    '일시정지는 이미 낸 주문을 취소하지 않습니다 — 증권사에 낸 주문 3건이 아직 체결되지 않았습니다. 증권사 앱에서 확인·취소해 주세요.';

  it('서버가 준 문장을 성공 문구에 그대로 싣는다', () => {
    const v = instancePauseVerdict({ status: 'paused', paused_strategies: [1, 2], open_orders_note: NOTE });
    expect(v.paused).toBe(true);
    expect(v.text).toContain(NOTE);
    // 전략이 함께 멈춘 사실도 그대로 남아 있어야 한다 — 덮어쓰지 않는다.
    expect(v.text).toContain('예약매매 전략 2건');
  });

  it('일시정지 실패 갈래에서도 말한다 — 그때가 더 중요하다', () => {
    const v = instancePauseVerdict({ status: 'pause_failed', reason: 'engine stuck', open_orders_note: NOTE });
    expect(v.paused).toBe(false);
    expect(v.text).toContain(NOTE);
    expect(v.text).toContain('사유: engine stuck');
  });

  it('칸이 없거나 빈 문자열이면 종전과 글자 하나 다르지 않다', () => {
    const before = instancePauseVerdict({ status: 'paused', paused_strategies: [1] }).text;
    expect(instancePauseVerdict({ status: 'paused', paused_strategies: [1], open_orders_note: '   ' }).text)
      .toBe(before);
    expect(instancePauseVerdict({ status: 'paused', paused_strategies: [1], open_orders_note: 3 as any }).text)
      .toBe(before);
  });

  it('여기서 문장을 지어내지 않는다 — 서버가 말이 없으면 침묵한다', () => {
    expect(instancePauseVerdict({ status: 'paused', paused_strategies: [1] }).text)
      .not.toContain('증권사 앱');
  });
});
