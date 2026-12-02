import { describe, it, expect } from 'vitest';
import { singleResumeWarning } from './singleResumeWhileStopped';

const RUNNING = { id: 7, name: '키움 모의', status: 'running', is_mock: true };
const STOPPED = { id: 7, name: '한국투자 실계좌', status: 'stopped', is_mock: false };
const PAUSED = { id: 7, name: '업비트', status: 'paused', is_mock: false };

describe('singleResumeWarning — 계좌가 돌고 있으면 아무 말도 하지 않는다', () => {
  it('running 이면 null', () => {
    expect(singleResumeWarning({ instanceId: 7, instances: [RUNNING] })).toBeNull();
  });
});

describe('★모르면 말하지 않는다(§178)★', () => {
  it('계좌 목록을 아직 못 읽었으면 null', () => {
    expect(singleResumeWarning({ instanceId: 7, instances: null })).toBeNull();
    expect(singleResumeWarning({ instanceId: 7, instances: undefined })).toBeNull();
    expect(singleResumeWarning({ instanceId: 7, instances: [] })).toBeNull();
  });

  it('★«아직 안 읽음» 과 «읽다 실패» 는 다르다★ 사유가 비면 종전대로 한 글자도 안 뜬다', () => {
    expect(singleResumeWarning({ instanceId: 7, instances: [], instancesError: '' })).toBeNull();
    expect(singleResumeWarning({ instanceId: 7, instances: [], instancesError: '   ' })).toBeNull();
    expect(singleResumeWarning({ instanceId: 7, instances: null, instancesError: null })).toBeNull();
  });

  it('그 instance_id 가 목록에 없으면 null — 남의 계좌 상태로 말하지 않는다', () => {
    expect(singleResumeWarning({ instanceId: 99, instances: [STOPPED] })).toBeNull();
  });

  it('instance_id 자체가 없으면 null', () => {
    expect(singleResumeWarning({ instanceId: null, instances: [STOPPED] })).toBeNull();
    expect(singleResumeWarning({ instanceId: 0, instances: [STOPPED] })).toBeNull();
  });

  it('상태 문자열이 비어 있으면 null — 「중지」라고 지어내지 않는다', () => {
    expect(singleResumeWarning({ instanceId: 7, instances: [{ id: 7, name: 'x', status: '' }] })).toBeNull();
    expect(singleResumeWarning({ instanceId: 7, instances: [{ id: 7, name: 'x' }] })).toBeNull();
  });
});

describe('★멈춰 있는 계좌에서는 누르기 전에 무슨 일이 나는지 말한다★', () => {
  it('중지된 실계좌 — 상태·계좌이름·실계좌 주문을 다 적는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED], symbolLabel: '삼성전자' })!;
    expect(w).not.toBeNull();
    expect(w.title).toContain('한국투자 실계좌');
    expect(w.title).toContain('중지');
    expect(w.text).toContain('삼성전자');
    expect(w.text).toContain('실계좌 주문');
    expect(w.text).toContain('[시작]');
    expect(w.confirmLabel).toBe('그래도 재개');
  });

  it('일시정지된 계좌도 같은 위험이다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [PAUSED] })!;
    expect(w.title).toContain('일시정지');
    expect(w.text).toContain('일시정지');
  });

  it('★모의계좌에 「실계좌 주문」이라고 하지 않는다(§178)★', () => {
    const w = singleResumeWarning({
      instanceId: 7,
      instances: [{ id: 7, name: '키움 모의', status: 'stopped', is_mock: true }],
    })!;
    expect(w.text).toContain('모의투자 주문');
    expect(w.text).not.toContain('실계좌 주문');
  });

  it('계좌 이름이 없으면 지어내지 않고 「이 전략의 계좌」로 부른다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [{ id: 7, status: 'stopped' }] })!;
    expect(w.title).toContain('이 전략의 계좌');
  });

  it('종목 이름이 없으면 그 자리를 비우지 않고 「이 전략을」로 잇는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED] })!;
    expect(w.text.startsWith('이 전략을 지금 재개하면')).toBe(true);
  });

  it('모르는 상태 문자열은 그대로 보여 준다 — 삼키지 않는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [{ id: 7, status: 'weird' }] })!;
    expect(w.title).toContain('weird');
  });

  it('★같은 위험을 일괄 재개와 같은 말로 설명한다★ — 계좌 상태와 무관하게 주문이 나간다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED] })!;
    expect(w.text).toContain('계좌 상태와 상관없이');
  });

  it("'자동매매' 라는 낱말을 쓰지 않는다(컴플라이언스)", () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [STOPPED], symbolLabel: 'BTC' })!;
    expect(`${w.title} ${w.text}`).not.toContain('자동매매');
  });
});

/*
 * ── 계좌를 «못 읽은» 갈래 (2026-09-17 · BACKLOG ˢʳˢ-c) ──────────────────────
 * 여기가 종전에 가장 조용했다. 조회가 실패하면 일괄 재개 버튼이 사라지고, 화면은 그
 * 자리에서 「아래에서 전략별로 [전략 재개] 를 눌러 주세요」라고 **안내**했다. 그런데
 * 계좌 상태를 모르니 경고는 한 글자도 안 떴다 — 가장 모르는 상태에서 가장 아무 말
 * 없이 주문이 나갈 수 있는 길로 고객을 보내고 있었다.
 */
const WHY = '계좌 목록을 불러오지 못했습니다. (네트워크 오류)';

describe('★계좌를 못 읽었으면 «모른다» 고 말한다 — 「중지」라고 지어내지 않는다★', () => {
  it('조회 실패 사유가 있으면 경고가 뜬다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!;
    expect(w).not.toBeNull();
    expect(w.unknownState).toBe(true);
    expect(w.title).toContain('확인하지 못했습니다');
    expect(w.confirmLabel).toBe('그래도 재개');
  });

  it('★사유를 삼키지 않는다(§178)★ 서버가 준 말이 본문에 그대로 실린다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!;
    expect(w.text).toContain(WHY);
  });

  it('★계좌가 «중지» 라고 단정하지 않는다★ 잘 돌고 있을 수도 있다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!;
    expect(w.title).not.toContain('«중지»');
    expect(w.text).toContain('멈춰 있는 상태라면');       // 조건부로만 말한다
    expect(w.text).toContain('어느 쪽인지 말씀드릴 수 없습니다');
  });

  it('★모의/실계좌를 가르지 않는다(§178)★ is_mock 을 못 읽었으므로 단정하지 않는다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!;
    expect(w.text).not.toContain('실계좌 주문');
    expect(w.text).not.toContain('모의투자 주문');
  });

  it('계좌 이름을 지어내지 않는다 — 못 읽었으니 이름이 없다', () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!;
    expect(w.title).not.toContain('「');
  });

  it('종목 이름은 알면 적는다 / 없으면 「이 전략을」로 잇는다', () => {
    const a = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY, symbolLabel: '삼성전자' })!;
    expect(a.text).toContain('삼성전자 전략을');
    const b = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!;
    expect(b.text).toContain('이 전략을');
  });

  it("'자동매매' 라는 낱말을 쓰지 않는다(컴플라이언스)", () => {
    const w = singleResumeWarning({ instanceId: 7, instances: [], instancesError: WHY })!;
    expect(`${w.title} ${w.text} ${w.confirmLabel}`).not.toContain('자동매매');
  });

  it('★사유가 있어도 instance_id 가 없으면 안 띄운다★ 어느 계좌인지조차 모른다', () => {
    expect(singleResumeWarning({ instanceId: null, instances: [], instancesError: WHY })).toBeNull();
    expect(singleResumeWarning({ instanceId: 0, instances: [], instancesError: WHY })).toBeNull();
  });

  it('★계좌를 읽었으면 그쪽이 이긴다★ 조회 실패 사유가 남아 있어도 실제 상태로 말한다', () => {
    const run = singleResumeWarning({ instanceId: 7, instances: [RUNNING], instancesError: WHY });
    expect(run).toBeNull();                                   // 돌고 있으면 아무 말 안 한다
    const stop = singleResumeWarning({ instanceId: 7, instances: [STOPPED], instancesError: WHY })!;
    expect(stop.unknownState).toBe(false);
    expect(stop.title).toContain('한국투자 실계좌');
  });
});
