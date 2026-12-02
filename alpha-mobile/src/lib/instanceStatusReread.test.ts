/**
 * 폰 — 시작·중지·일시정지가 «모른다» 로 끝난 회의 되읽기 한 문장. 판정이 아니라
 * **주장**을 잰다. (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ′)
 *
 * ★PC 시험을 베끼지 않았다★ 폰에는 당겨서 새로고침이 **실재**하므로 「새로고침을 시키면
 * 안 된다」가 아니라 **「앱이 방금 한 일을 또 시키면 안 된다」**를 잰다. 실패한 회에
 * 권하는 행동(당겨서 새로고침)은 폰에 있는 것이라 그대로 둔다.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INSTANCE_STATUS_LABEL, instanceStatusRereadNote } from './instanceStatusReread';
import { instanceStartVerdict } from './instanceStartResult';
import { instanceStopVerdict } from './instanceStopResult';
import { instancePauseVerdict } from './instancePauseResult';

describe('instanceStatusRereadNote — 다시 읽은 것과 알아낸 것을 가른다', () => {
  it('읽었으면 서버가 말하는 상태를 카드 배지와 같은 글자로 적는다', () => {
    const s = instanceStatusRereadNote({ error: null, status: 'stopped' });
    expect(s).toContain('다시 읽었습니다');
    expect(s).toContain('「중지」');
    expect(s.startsWith(' ')).toBe(true); // 판정 문장 뒤에 그대로 이어 붙는 자리
  });

  it('배지의 「상태」 글자 한 벌을 쓴다 — 사본을 만들지 않는다', () => {
    expect(INSTANCE_STATUS_LABEL.running).toBe('실행중');
    expect(instanceStatusRereadNote({ error: null, status: 'running' })).toContain('「실행중」');
    expect(instanceStatusRereadNote({ error: null, status: 'paused' })).toContain('「일시정지」');
    expect(instanceStatusRereadNote({ error: null, status: 'error' })).toContain('「오류」');
  });

  it('모르는 상태 값은 원문 그대로 적는다 — 지어내지 않는다(§178)', () => {
    expect(instanceStatusRereadNote({ error: null, status: 'starting' })).toContain('「starting」');
  });

  it('다시 읽기마저 실패하면 상태를 짐작하지 않고 그 사실만 말한다', () => {
    const s = instanceStatusRereadNote({ error: '백엔드에 연결하지 못했습니다', status: null });
    expect(s).toContain('그것도 실패했습니다');
    expect(s).toContain('백엔드에 연결하지 못했습니다');
    expect(s).not.toContain('상태는 「');
  });

  it('읽었는데 그 계좌가 없으면 «지워졌다» 고 단정하지 않는다', () => {
    const s = instanceStatusRereadNote({ error: null, status: null });
    expect(s).toContain('목록에 없습니다');
    expect(s).not.toContain('삭제');
  });

  it('★못 읽은 회를 «목록에 없다» 로 읽지 않는다★ 둘은 다른 사실이다(§178)', () => {
    const failed = instanceStatusRereadNote({ error: '타임아웃', status: null });
    expect(failed).not.toContain('목록에 없습니다');
  });

  it('권하는 행동은 폰에 실재하는 것만 적는다 — 당겨서 새로고침', () => {
    // ★PC 와 갈리는 유일한 자리다★ PC 는 그 화면에 새로고침이 0곳이라 「표의 「상태」
    //   칸을 다시 봐 주세요」라 하고, 폰은 `RefreshControl` 이 실재하므로 그것을 가리킨다.
    expect(instanceStatusRereadNote({ error: '타임아웃', status: null })).toContain('당겨 새로고침');
    expect(instanceStatusRereadNote({ error: null, status: null })).toContain('당겨 새로고침');
    // 읽혔고 상태도 안 회에는 시킬 일이 없다 — 이미 답을 줬다.
    expect(instanceStatusRereadNote({ error: null, status: 'stopped' })).not.toContain('새로고침');
  });
});

describe('세 판정의 «모름» 갈래 — 앱이 방금 한 일을 고객에게 또 시키지 않는다', () => {
  const unknowns = [
    instanceStartVerdict({ status: 'weird' }),
    instanceStartVerdict(null),
    instanceStopVerdict({ status: 'weird' }),
    instanceStopVerdict(null),
    instancePauseVerdict({ status: 'weird' }),
    instancePauseVerdict(null),
  ];

  it('모름 갈래는 unknown 을 켜고, 아는 갈래는 켜지 않는다', () => {
    for (const v of unknowns) expect(v.unknown).toBe(true);
    expect(instanceStartVerdict({ status: 'started' }).unknown).toBe(false);
    expect(instanceStartVerdict({ status: 'started', market_note: '장 마감' }).unknown).toBe(false);
    expect(instanceStartVerdict({ status: 'error' }).unknown).toBe(false);
    expect(instanceStartVerdict({ status: 'already_running' }).unknown).toBe(false);
    expect(instanceStopVerdict({ status: 'stopped' }).unknown).toBe(false);
    expect(instanceStopVerdict({ status: 'stop_failed' }).unknown).toBe(false);
    expect(instancePauseVerdict({ status: 'paused' }).unknown).toBe(false);
    expect(instancePauseVerdict({ status: 'pause_failed' }).unknown).toBe(false);
  });

  it('★「목록을 새로고침해 상태를 확인해 주세요」를 더 이상 시키지 않는다★', () => {
    for (const v of unknowns) {
      expect(v.text).toContain('알 수 없습니다');
      expect(v.text).not.toContain('목록을 새로고침해');
    }
  });

  it('아는 갈래의 말은 한 글자도 안 바뀐다', () => {
    expect(instanceStartVerdict({ status: 'started' }).text).toBe('인스턴스를 시작했습니다.');
    expect(instanceStopVerdict({ status: 'stopped' }).text).toBe('인스턴스를 중지했습니다.');
    expect(instancePauseVerdict({ status: 'paused' }).text).toBe('인스턴스를 일시정지했습니다.');
  });
});

describe('화면 배선 — 모름 갈래에서 목록을 실제로 다시 읽는다', () => {
  // 순수함수가 아니라 화면이라 소스를 읽어 잰다(앞 회차들이 쓴 방식 그대로).
  const src = readFileSync(join(__dirname, '..', '..', 'app', '(tabs)', 'instances.tsx'), 'utf-8');

  it('세 갈래 전부 `verdict.unknown` 일 때 되읽기 문장을 이어 붙인다', () => {
    const hits = src.match(/verdict\.unknown \? await rereadInstanceStatusNote\(id\)/g) ?? [];
    expect(hits.length).toBe(3); // 시작 · 중지 · 일시정지
  });

  it('되읽기는 store 한 벌을 부른다 — 새 경로를 만들지 않는다', () => {
    expect(src).toContain('await rereadInstances()');
    expect(src).toContain('instanceStatusRereadNote');
  });

  it('★두 번 읽지 않는다★ 되읽은 갈래에서는 `refresh()` 를 다시 부르지 않는다', () => {
    expect(src).toContain('if (!verdict.unknown) await refresh();');
    expect(src).toContain('if (!verdict.paused && !verdict.unknown)');
  });

  it('카드 배지의 「상태」 글자는 lib 한 벌에서 온다 — 사본이 0곳이다', () => {
    expect(src).toContain('const STATUS_LABEL = INSTANCE_STATUS_LABEL');
    expect(src).not.toContain("running: '실행중'");
  });
});
