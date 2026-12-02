import { describe, it, expect } from 'vitest';
import { communityReportState, settle, type ReportReply, type Settled } from './communityReportState';

const ok = (data: ReportReply): Settled<ReportReply> => ({ data, err: null });
const fail = (err: unknown = new Error('500')): Settled<ReportReply> => ({ data: null, err });

describe('communityReportState', () => {
  it('접수되면 서버가 준 누적 신고 수를 그대로 낸다', () => {
    const s = communityReportState({ result: ok({ ok: true, hidden: false, reports: 2 }) });
    expect(s.accepted).toBe(true);
    expect(s.failed).toBe(false);
    expect(s.reports).toBe(2);
    expect(s.hidden).toBe(false);
    expect(s.title).toContain('접수됐습니다');
    expect(s.desc).toContain('2건');
  });

  it('★접수돼도 화면에 남을 문구가 있다★ (이 조각이 고친 것 — 예전에는 Alert 뿐이라 닫으면 끝이었다)', () => {
    const s = communityReportState({ result: ok({ ok: true, hidden: false, reports: 1 }) });
    expect(s.title).not.toBeNull();
    expect(s.desc).not.toBeNull();
    // 백엔드가 user_id 집합이라 다시 눌러도 수가 안 는다 — 그 사실을 고객에게 말한다
    expect(s.desc).toContain('다시 신고해도');
  });

  it('★2xx 라도 ok 가 없으면 접수됐다고 말하지 않는다★ (§178 성공 위장 금지)', () => {
    const s = communityReportState({ result: ok({ hidden: false, reports: 3 }) });
    expect(s.accepted).toBe(false);
    expect(s.failed).toBe(true);
    expect(s.reports).toBeNull(); // 확인 못 한 숫자는 안 쓴다
    expect(s.title).toContain('확인되지 않았습니다');
  });

  it('본문이 아예 없어도 접수됐다고 말하지 않는다', () => {
    const s = communityReportState({ result: ok(null) });
    expect(s.accepted).toBe(false);
    expect(s.failed).toBe(true);
  });

  it('★실패가 조용히 사라지지 않는다★ 서버가 준 사유를 그대로 쓴다', () => {
    const s = communityReportState({ result: fail(new Error('네트워크 연결 실패')) });
    expect(s.failed).toBe(true);
    expect(s.accepted).toBe(false);
    expect(s.reports).toBeNull();
    expect(s.title).toContain('접수하지 못했습니다');
    expect(s.desc).toContain('네트워크 연결 실패');
  });

  it('서버가 준 사유가 없으면 지어내지 않고 모른다고 말한다', () => {
    const s = communityReportState({ result: fail({}) });
    expect(s.failed).toBe(true);
    expect(s.desc).toContain('알 수 없는 오류');
  });

  it('누적으로 자동 숨김되면 그 사실을 말한다 (서버가 hidden 을 못 박은 경우만)', () => {
    const s = communityReportState({ result: ok({ ok: true, hidden: true, reports: 5 }) });
    expect(s.accepted).toBe(true);
    expect(s.hidden).toBe(true);
    expect(s.title).toContain('숨김 처리됐습니다');
    expect(s.desc).toContain('5건');
  });

  it('접수는 됐는데 숫자가 없으면 숫자는 모른다고 두고 지어내지 않는다', () => {
    const s = communityReportState({ result: ok({ ok: true }) });
    expect(s.accepted).toBe(true);
    expect(s.failed).toBe(false);
    expect(s.reports).toBeNull();
    expect(s.desc).not.toContain('건입니다');
  });

  it('숫자가 숫자가 아니면(문자열·NaN) 쓰지 않는다', () => {
    const bad = communityReportState({ result: ok({ ok: true, reports: '3' as unknown as number }) });
    expect(bad.reports).toBeNull();
    const nan = communityReportState({ result: ok({ ok: true, reports: Number.NaN }) });
    expect(nan.reports).toBeNull();
  });

  it('settle 은 형제 모듈과 같은 것을 다시 내보낸다 (실패를 값으로 받는다)', async () => {
    const r = await settle(Promise.reject(new Error('boom')));
    expect(r.err).toBeInstanceOf(Error);
    expect(r.data).toBeNull();
  });
});

// ── 조각 ㉠³ — 사유가 영어로 나가던 것 ────────────────────────────────
// `api/client.ts` 는 `API Error: <상태코드> — <사유>` 로 던지고, 서버까지 못 가면
// React Native 가 `Network request failed` 를 던진다. 그 값이 화면 문장 안에
// 괄호로 그대로 박혀 나갔다. 이제 `lib/apiErrorText` 를 거친다.
describe('communityReportState — 사유를 고객이 읽을 말로 (조각 ㉠³)', () => {
  it('서버에 닿지도 못한 실패를 영어로 싣지 않는다', () => {
    const s = communityReportState({ result: fail(new Error('Network request failed')) });
    expect(s.desc).toContain('서버에 연결하지 못했습니다');
    expect(s.desc).not.toContain('Network request failed');
  });
});
