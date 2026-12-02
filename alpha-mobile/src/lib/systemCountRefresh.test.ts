// 「시스템」 탭 [새로고침] — 무엇을 다시 셌는지·언제 것인지 말하는 한 줄 (조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²¹)
//
// ★이 시험이 잡는 것★ ⑴ 아직 못 물어본 회를 「0개」나 「실패」로 둔갑시키지 않는가(§178)
// ⑵ 누를 때마다 시각이 앞으로 가는가(= 「아무 일도 안 하는 버튼」이 아닌가)
// ⑶ 입력 폼을 새로고침에 걸지 않았는가(고객 입력이 덮이는 손해) — 소스를 직접 열어 잰다.

import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  systemCountNote,
  systemCountNoteIsFailure,
  SYSTEM_COUNT_SUBJECT,
} from './systemCountRefresh';
import { kstTimeLabel } from './kstLabel';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '../..', rel), 'utf8');

describe('systemCountNote — 네 갈래', () => {
  it('★첫 조회가 안 끝났으면 한 글자도 안 적는다★ 곧 올 값을 두고 말하지 않는다', () => {
    expect(systemCountNote({ countedAt: null, failed: false })).toBeNull();
    expect(systemCountNote(null)).toBeNull();
    expect(systemCountNote(undefined)).toBeNull();
    expect(systemCountNote({})).toBeNull();
  });

  it('세었으면 «언제 센 값인지» 를 적는다 — 시각 글자는 폰의 한 벌(`kstTimeLabel`)이다', () => {
    const at = Date.UTC(2026, 8, 30, 6, 42); // 15:42 KST
    const note = systemCountNote({ countedAt: at, failed: false });
    expect(note).toBe(`${SYSTEM_COUNT_SUBJECT} 15:42 KST 기준.`);
    expect(note).toContain(kstTimeLabel(new Date(at).toISOString()));
  });

  it('★누를 때마다 시각이 앞으로 간다 — 숫자가 그대로인 회에도 «눌린 결과» 가 보인다★', () => {
    const a = systemCountNote({ countedAt: Date.UTC(2026, 8, 30, 6, 42) });
    const b = systemCountNote({ countedAt: Date.UTC(2026, 8, 30, 6, 47) });
    expect(a).not.toBe(b);
    expect(b).toContain('15:47 KST');
  });

  it('★못 다시 센 회 — 실패를 말하고, 위 숫자가 «언제 것인지» 함께 적는다(§178)★', () => {
    const note = systemCountNote({ countedAt: Date.UTC(2026, 8, 30, 6, 42), failed: true });
    expect(note).toContain('다시 세지 못했습니다');
    expect(note).toContain('15:42 KST');
    // 「없다」로 말하지 않는다 — 있는 숫자가 낡았을 뿐이다.
    expect(note).not.toContain('0개');
  });

  it('★한 번도 못 세었으면 그렇게 적는다 — 카드가 숫자 없이 범위만 적는 중이라는 것까지★', () => {
    const note = systemCountNote({ countedAt: null, failed: true });
    expect(note).toContain('아직 세지 못했습니다');
    expect(note).toContain('숫자 없이 범위만');
  });

  it('읽을 수 없는 시각은 «세지 못한 것» 으로 다룬다 — 지어낸 시각을 찍지 않는다', () => {
    expect(systemCountNote({ countedAt: Number.NaN, failed: false })).toBeNull();
    expect(systemCountNote({ countedAt: Number.POSITIVE_INFINITY, failed: true })).toContain(
      '아직 세지 못했습니다',
    );
  });

  it('실패한 회만 경고색으로 간다', () => {
    expect(systemCountNoteIsFailure({ countedAt: 1, failed: true })).toBe(true);
    expect(systemCountNoteIsFailure({ countedAt: 1, failed: false })).toBe(false);
    expect(systemCountNoteIsFailure(null)).toBe(false);
  });
});

describe('★배선이 실제 소스에 있다 — 표를 베껴 적지 않는다★', () => {
  const src = read('app/(tabs)/system.tsx');

  it('상단줄 [새로고침] 과 당겨서-새로고침이 «같은 한 자리» 를 부른다', () => {
    expect(src).toContain("useTabRefresh } from '../../src/hooks/useTabRefresh'");
    // ★주석으로 죽은 배선은 «걸려 있는 것» 이 아니다★ 줄 맨 앞이 `//` 면 빨강이 된다.
    expect(src).toMatch(/^\s*useTabRefresh\(onRefresh\);$/m);
    expect(src).toContain('onRefresh={onRefresh}');
    expect(src).toContain('<RefreshControl');
  });

  it('★입력 폼은 새로고침에 걸지 않았다 — 고객이 적어 둔 값이 덮이면 안 된다★', () => {
    const body = src.slice(src.indexOf('const onRefresh'), src.indexOf('useTabRefresh(onRefresh)'));
    expect(body).toContain('countMockAccounts');
    expect(body).not.toContain('loadSystemSettings');
  });

  it('화면이 이 한 벌로 말한다 — 같은 사실을 두 문장으로 적지 않는다', () => {
    expect(src).toContain("from '../../src/lib/systemCountRefresh'");
    expect(src).toContain('systemCountNote({ countedAt, failed: countFailed })');
  });
});
