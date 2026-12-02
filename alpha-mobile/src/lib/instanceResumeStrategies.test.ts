import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  instanceResumeStrategiesVerdict,
  instanceStopPausedGroups,
  RESUME_GROUPS_UNREADABLE_HINT,
  STRATEGY_RESUME_BUTTON_LABEL,
} from './instanceResumeStrategies';
import { INSTANCE_LIST_WHERE, INSTANCE_START_WHERE } from './instanceStartGuide';

const paused = (instance_id: number, marker: string, extra: Record<string, unknown> = {}) => ({
  instance_id,
  status: 'paused',
  note: `[paused_from=pending_entry] ${marker}`,
  exit_reason: '',
  ...extra,
});

describe('instanceResumeStrategiesVerdict — 200 을 성공으로 읽지 않는다(§178)', () => {
  it('계좌가 안 돌고 있으면 실패로 말하고 상태를 그대로 적는다', () => {
    const v = instanceResumeStrategiesVerdict({
      ok: false, reason: 'instance_not_running', instance_status: 'stopped', resumed: [],
    });
    expect(v.success).toBe(false);
    expect(v.resumed).toBe(false);
    expect(v.text).toContain('«중지»');
    expect(v.text).toContain(INSTANCE_START_WHERE);
  });

  it('★이 조각의 알맹이★ 「계좌 화면」이라는 없는 자리로 보내지 않는다', () => {
    // 종전: 「먼저 계좌 화면에서 [시작] 해 주세요」 — 폰 「계좌」 탭에는 [시작] 이 0개다.
    const v = instanceResumeStrategiesVerdict({
      ok: false, reason: 'instance_not_running', instance_status: 'stopped',
    });
    expect(v.text).not.toContain('계좌 화면');
    expect(v.text).toContain(INSTANCE_START_WHERE);

    // 상태를 모르는 갈래도 같은 자리를 짚는다.
    const u = instanceResumeStrategiesVerdict({ ok: false, reason: 'instance_not_running' });
    expect(u.text).not.toContain('계좌 화면');
    expect(u.text).toContain(INSTANCE_START_WHERE);
  });

  it('상태를 모르면 지어내지 않는다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: false, reason: 'instance_not_running' });
    expect(v.text).toContain('가동 중이 아닙니다');
    expect(v.text).not.toContain('«');
  });

  it('모르는 사유는 그대로 옮긴다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: false, reason: 'weird_thing' });
    expect(v.success).toBe(false);
    expect(v.text).toContain('weird_thing');
  });

  it('켠 건수는 resumed 배열 길이로만 센다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: true, resumed: [1, 2, 3] });
    expect(v.success).toBe(true);
    expect(v.resumed).toBe(true);
    expect(v.text).toContain('3건');
  });

  it('resumed 가 배열이 아니면 건수를 말하지 않는다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: true, resumed: 5 as unknown as number[] });
    expect(v.success).toBe(false);
    expect(v.text).toContain('다시 켤 것이 없었습니다');
  });

  it('안 켠 것을 숨기지 않는다', () => {
    const v = instanceResumeStrategiesVerdict({
      ok: true, resumed: [1], skipped: { circuit_breaker: 2, emergency_stop: 1, manual_pause: 3 },
    });
    expect(v.text).toContain('1건을 다시 켰습니다');
    expect(v.text).toContain('자동정지된 2건');
    expect(v.text).toContain('긴급정지된 1건');
    expect(v.text).toContain('직접 멈추신 3건');
  });

  it('0건인데 건너뛴 것만 있으면 성공이라 하지 않는다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: true, resumed: [], skipped: { circuit_breaker: 2 } });
    expect(v.success).toBe(false);
    expect(v.resumed).toBe(false);
    expect(v.text).toContain('다시 켠 전략이 없습니다');
  });

  it('0건은 말하지 않는다', () => {
    const v = instanceResumeStrategiesVerdict({ ok: true, resumed: [1], skipped: { circuit_breaker: 0, emergency_stop: 0, manual_pause: 0 } });
    expect(v.text).toBe('전략 1건을 다시 켰습니다.');
  });

  it('응답이 없으면 켜졌다고 하지 않는다', () => {
    const v = instanceResumeStrategiesVerdict(null);
    expect(v.success).toBe(false);
    expect(v.resumed).toBe(false);
  });
});

describe('instanceStopPausedGroups — 켜질 것만 센다', () => {
  const instances = [
    { id: 7, name: '키움 실전', status: 'running' },
    { id: 8, name: '업비트', status: 'stopped' },
  ];

  it('[instance_stop] 만 세고 계좌별로 나눈다', () => {
    const g = instanceStopPausedGroups(
      [paused(7, '[instance_stop]'), paused(7, '[instance_stop]'), paused(8, '[instance_stop]')],
      instances,
    );
    expect(g.map((x) => [x.instanceId, x.count])).toEqual([[7, 2], [8, 1]]);
    expect(g[0].name).toBe('키움 실전');
  });

  it('서킷브레이커·긴급정지·직접 멈춘 것은 세지 않는다', () => {
    const g = instanceStopPausedGroups(
      [
        paused(7, '[circuit_breaker]'),
        paused(7, '[emergency_stop]'),
        { instance_id: 7, status: 'paused', note: '[paused_from=entered]', exit_reason: '' },
      ],
      instances,
    );
    expect(g).toEqual([]);
  });

  it('일시정지가 아닌 전략은 세지 않는다', () => {
    const g = instanceStopPausedGroups(
      [{ instance_id: 7, status: 'entered', note: '[paused_from=entered] [instance_stop]', exit_reason: '' }],
      instances,
    );
    expect(g).toEqual([]);
  });

  it('계좌 목록에 없는 계좌에는 버튼을 그리지 않는다', () => {
    const g = instanceStopPausedGroups([paused(99, '[instance_stop]')], instances);
    expect(g).toEqual([]);
  });

  it('계좌 목록을 못 읽었으면 아무것도 그리지 않는다', () => {
    expect(instanceStopPausedGroups([paused(7, '[instance_stop]')], [])).toEqual([]);
    expect(instanceStopPausedGroups([paused(7, '[instance_stop]')], null)).toEqual([]);
  });

  it('가동 중이 아닌 계좌는 미리 알려 주되 버튼은 그린다', () => {
    const g = instanceStopPausedGroups([paused(8, '[instance_stop]')], instances);
    expect(g[0].running).toBe(false);
    expect(g[0].notRunningNote).toContain('«중지»');
    expect(g[0].notRunningNote).toContain(INSTANCE_START_WHERE);
    expect(g[0].notRunningNote).not.toContain('계좌 화면');
    const r = instanceStopPausedGroups([paused(7, '[instance_stop]')], instances);
    expect(r[0].running).toBe(true);
    expect(r[0].notRunningNote).toBe('');
  });

  it('이름이 비어도 어느 계좌인지는 말한다', () => {
    const g = instanceStopPausedGroups([paused(7, '[instance_stop]')], [{ id: 7, name: '  ', status: 'running' }]);
    expect(g[0].name).toBe('계좌 #7');
  });

  it('많이 멈춘 계좌가 위로, 같으면 id 순 — 볼 때마다 순서가 바뀌지 않는다', () => {
    const g = instanceStopPausedGroups(
      [paused(8, '[instance_stop]'), paused(7, '[instance_stop]')],
      instances,
    );
    expect(g.map((x) => x.instanceId)).toEqual([7, 8]);
  });
});

// ── 계좌를 못 읽은 갈래의 안내 (2026-09-23 · BACKLOG ᵈʳᵛ-o¹ᵇ⁴ᵃ¹) ────────────

/** 폰 예약매매 화면의 소스 — 주석을 걷고 «그려지는 글자» 만 남긴다. */
const scheduledSource = (): string => {
  const raw = fs.readFileSync(
    path.join(__dirname, '..', '..', 'app', '(tabs)', 'scheduled.tsx'),
    'utf-8',
  );
  return raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
};

describe('계좌를 못 읽어 일괄 재개 버튼이 사라진 자리의 안내', () => {
  it('«없는 이름»(「계좌 화면」)을 짚지 않는다', () => {
    expect(RESUME_GROUPS_UNREADABLE_HINT).not.toContain('계좌 화면');
  });

  it('폰에 실재하는 자리(「시스템」 탭 › 「인스턴스」)로 보낸다', () => {
    expect(RESUME_GROUPS_UNREADABLE_HINT).toContain(INSTANCE_LIST_WHERE);
  });

  it('왜 버튼이 없는지와, 전략별 버튼은 그대로 쓸 수 있다는 것을 같이 말한다', () => {
    expect(RESUME_GROUPS_UNREADABLE_HINT).toContain('일괄 재개 버튼을 그리지 못했습니다');
    expect(RESUME_GROUPS_UNREADABLE_HINT).toContain(`[${STRATEGY_RESUME_BUTTON_LABEL}]`);
  });

  it('계좌가 멈춰 있다고 단정하지 않는다(§178)', () => {
    // 아는 것은 «못 읽었다» 뿐이다 — 「멈춰 있습니다」로 끝나는 단정을 두지 않는다.
    expect(RESUME_GROUPS_UNREADABLE_HINT).toContain('멈춰 있는 상태라면');
    expect(RESUME_GROUPS_UNREADABLE_HINT).not.toContain('계좌가 멈춰 있습니다');
  });

  it('★전제 자체★ 폰 화면이 그 말을 손수 적은 사본은 0건이다', () => {
    const src = scheduledSource();
    expect(src).toContain('RESUME_GROUPS_UNREADABLE_HINT');
    expect(src).not.toContain('계좌 화면');
    expect(src).not.toContain('일괄 재개 버튼을 그리지 못했습니다');
  });

  it('★전제 자체★ 안내가 짚는 버튼 이름을 화면이 그 상수로 그린다', () => {
    const src = scheduledSource();
    expect(src).toContain('STRATEGY_RESUME_BUTTON_LABEL');
    expect(src).not.toContain(`'${STRATEGY_RESUME_BUTTON_LABEL}'`);
  });
});
