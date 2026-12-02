import { describe, expect, it } from 'vitest';
import {
  SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK,
  scheduledPreviewGate,
} from './scheduledPreviewGate';

describe('scheduledPreviewGate', () => {
  it('실일봉이면 그린다', () => {
    expect(scheduledPreviewGate({ data_source: 'real', note: '실제 일봉 30봉…' })).toEqual({
      usable: true,
    });
  });

  it('mock 이면 숫자를 막고 서버가 준 사유를 올린다', () => {
    const r = scheduledPreviewGate({
      data_source: 'mock',
      note: '실제 시세가 아닙니다 (실일봉 실패: 업비트 응답 없음) — 변동성 모델 기반 mock 시뮬레이션입니다.',
    });
    expect(r.usable).toBe(false);
    expect(r.usable === false && r.reason).toContain('실제 시세가 아닙니다');
  });

  it("none 은 unavailable_reason 을 note 보다 먼저 쓴다", () => {
    const r = scheduledPreviewGate({
      data_source: 'none',
      unavailable_reason: '앞 일봉이 모자라 지표를 만들 수 없습니다',
      note: '미리보기를 낼 수 없습니다 — …',
    });
    expect(r).toEqual({
      usable: false,
      reason: '앞 일봉이 모자라 지표를 만들 수 없습니다',
    });
  });

  it('필드가 없는 구버전 서버 응답도 막는다', () => {
    expect(scheduledPreviewGate({ note: '' })).toEqual({
      usable: false,
      reason: SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK,
    });
    expect(scheduledPreviewGate(null).usable).toBe(false);
  });
});
