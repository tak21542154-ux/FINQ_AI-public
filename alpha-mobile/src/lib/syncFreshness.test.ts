import { describe, it, expect } from 'vitest';
import {
  syncFreshness,
  elapsedText,
  syncStaleNote,
  SYNC_NEVER_NOTE,
  SYNC_STALE_AFTER_SEC,
  instanceSyncNote,
  aggregateSyncNote,
} from './syncFreshness';

const NOW = 1_757_000_000; // 고정 시각(초) — 벽시계를 쓰지 않는다.

describe('syncFreshness', () => {
  it('sync 대상이 없으면 아무 말도 하지 않는다 — 값이 안 오는 것이 정상이다', () => {
    const r = syncFreshness({ syncingCount: 0, lastSyncAt: 0, nowSec: NOW });
    expect(r.kind).toBe('idle');
  });

  it('전부 정지했으면 값이 아무리 낡아도 idle 이다', () => {
    const r = syncFreshness({ syncingCount: 0, lastSyncAt: NOW - 9999, nowSec: NOW });
    expect(r.kind).toBe('idle');
  });

  it('운영 중인데 한 번도 못 받았으면 화면의 0 이 잰 값이 아니라고 말한다', () => {
    const r = syncFreshness({ syncingCount: 1, lastSyncAt: 0, nowSec: NOW });
    expect(r.kind).toBe('never');
    expect(r.kind === 'never' && r.note).toBe(SYNC_NEVER_NOTE);
    // §178 — 0 을 거래소가 준 값처럼 말하지 않는다.
    expect(SYNC_NEVER_NOTE).toContain('받은 값이 아닙니다');
  });

  it('방금 받았으면 fresh 다 — 안내를 띄우지 않는다', () => {
    const r = syncFreshness({ syncingCount: 2, lastSyncAt: NOW - 2, nowSec: NOW });
    expect(r.kind).toBe('fresh');
    expect(r.kind === 'fresh' && r.secondsAgo).toBe(2);
  });

  it('경계값(30초)까지는 fresh, 넘으면 stale', () => {
    // 자산군 주기가 1~3초라 30초는 10~30 주기를 놓친 것이다.
    expect(SYNC_STALE_AFTER_SEC).toBe(30);
    expect(syncFreshness({ syncingCount: 1, lastSyncAt: NOW - 30, nowSec: NOW }).kind).toBe('fresh');
    expect(syncFreshness({ syncingCount: 1, lastSyncAt: NOW - 31, nowSec: NOW }).kind).toBe('stale');
  });

  it('낡았으면 몇 전 값인지와 무엇을 하면 되는지를 말한다', () => {
    const r = syncFreshness({ syncingCount: 1, lastSyncAt: NOW - 125, nowSec: NOW });
    expect(r.kind).toBe('stale');
    expect(r.kind === 'stale' && r.secondsAgo).toBe(125);
    expect(r.kind === 'stale' && r.note).toBe('2분 전에 받은 값입니다. 그 뒤로 갱신이 오지 않았습니다 — 당겨서 새로고침해 주세요.');
  });

  it('폰 시계가 뒤로 감겨도 없던 미래를 말하지 않는다', () => {
    const r = syncFreshness({ syncingCount: 1, lastSyncAt: NOW + 500, nowSec: NOW });
    expect(r.kind).toBe('fresh');
    expect(r.kind === 'fresh' && r.secondsAgo).toBe(0);
  });

  it('lastSyncAt 이 숫자가 아니면 never 로 본다 — 받은 적이 없는 것이다', () => {
    expect(syncFreshness({ syncingCount: 1, lastSyncAt: NaN, nowSec: NOW }).kind).toBe('never');
  });
});

describe('elapsedText', () => {
  it('초 · 분 · 시간 · 일 순으로 내려 적는다(올림하지 않는다)', () => {
    expect(elapsedText(0)).toBe('0초');
    expect(elapsedText(59)).toBe('59초');
    expect(elapsedText(60)).toBe('1분');
    expect(elapsedText(119)).toBe('1분');
    expect(elapsedText(3599)).toBe('59분');
    expect(elapsedText(3600)).toBe('1시간');
    expect(elapsedText(86_399)).toBe('23시간');
    expect(elapsedText(86_400)).toBe('1일');
  });

  it('음수·NaN 은 0초다', () => {
    expect(elapsedText(-5)).toBe('0초');
    expect(elapsedText(NaN)).toBe('0초');
  });
});

describe('syncStaleNote', () => {
  it('경과 길이만 갈아 끼울 뿐 문장은 한 벌이다', () => {
    expect(syncStaleNote(45)).toBe('45초 전에 받은 값입니다. 그 뒤로 갱신이 오지 않았습니다 — 당겨서 새로고침해 주세요.');
  });
});

// ─────────────────────────────────────────────────────────────────────
// 인스턴스 카드 한 장의 낡음 (조각 ㋿¹⁸²″)
//
// 탭 전체 판정은 `Math.max(lastSyncAt)` 하나라, 셋 중 하나만 끊기고 나머지가
// 최신이면 `fresh` 다 — 그 카드의 숫자는 낡았는데 화면이 조용했다. 그 구멍만
// 연다. 탭 줄이 이미 떠 있는 화면은 종전과 한 글자도 같아야 한다.
// ─────────────────────────────────────────────────────────────────────
describe('instanceSyncNote', () => {
  it('탭 줄이 조용한데(fresh) 이 카드만 끊겼으면 그 카드가 말한다 — 이게 조각이 지목한 구멍이다', () => {
    expect(
      instanceSyncNote({ tabKind: 'fresh', status: 'running', lastSyncAt: NOW - 120, nowSec: NOW }),
    ).toBe(syncStaleNote(120));
  });

  it('탭 줄이 이미 떠 있으면(stale) 카드는 아무 말도 하지 않는다 — 같은 말을 두 번 하지 않는다', () => {
    expect(
      instanceSyncNote({ tabKind: 'stale', status: 'running', lastSyncAt: NOW - 120, nowSec: NOW }),
    ).toBeNull();
  });

  it('탭 줄이 never 로 이미 떠 있어도 카드는 0줄이다', () => {
    expect(
      instanceSyncNote({ tabKind: 'never', status: 'running', lastSyncAt: 0, nowSec: NOW }),
    ).toBeNull();
  });

  it('sync 대상이 하나도 없어 탭이 idle 이어도, 켜져 있는 카드가 끊겼으면 말한다', () => {
    expect(
      instanceSyncNote({ tabKind: 'idle', status: 'paused', lastSyncAt: NOW - 90, nowSec: NOW }),
    ).toBe(syncStaleNote(90));
  });

  it('한 번도 못 받았으면 0 을 잰 값처럼 말하지 않는다', () => {
    expect(
      instanceSyncNote({ tabKind: 'fresh', status: 'running', lastSyncAt: 0, nowSec: NOW }),
    ).toBe(SYNC_NEVER_NOTE);
  });

  it('방금 받은 카드에는 줄을 붙이지 않는다 — 늘 떠 있으면 아무도 안 읽는다', () => {
    expect(
      instanceSyncNote({ tabKind: 'fresh', status: 'running', lastSyncAt: NOW - 3, nowSec: NOW }),
    ).toBeNull();
  });

  it('경계(30초)까지는 방금 받은 값이다 — 탭 줄과 같은 자를 쓴다', () => {
    expect(
      instanceSyncNote({
        tabKind: 'fresh', status: 'running',
        lastSyncAt: NOW - SYNC_STALE_AFTER_SEC, nowSec: NOW,
      }),
    ).toBeNull();
  });

  it('멈춘 인스턴스는 값이 안 오는 것이 정상이라 낡을 것이 없다', () => {
    for (const status of ['stopped', 'error']) {
      expect(
        instanceSyncNote({ tabKind: 'fresh', status, lastSyncAt: NOW - 9999, nowSec: NOW }),
      ).toBeNull();
    }
  });

  it('백엔드가 sync 하는 상태는 running·paused 둘뿐이다 — paused 도 낡으면 말한다', () => {
    expect(
      instanceSyncNote({ tabKind: 'fresh', status: 'paused', lastSyncAt: NOW - 300, nowSec: NOW }),
    ).toBe(syncStaleNote(300));
  });

  it('폰 시계가 뒤로 감겨도 없던 미래를 말하지 않는다', () => {
    expect(
      instanceSyncNote({ tabKind: 'fresh', status: 'running', lastSyncAt: NOW + 500, nowSec: NOW }),
    ).toBeNull();
  });
});

// ── 조각 ㋿¹⁸⁵″ — 합계·자산군 배분이 어떤 값들로 이루어졌는지 ────────────────
// 카드 한 장은 자기 낡음을 말하게 됐지만(`instanceSyncNote`) 그 숫자는 여전히
// 합계에 그대로 더해진다. 여기서는 **빼지 않고 세어 붙이는** 것을 못박는다.
describe('aggregateSyncNote', () => {
  const run = (lastSyncAt: number) => ({ status: 'running', lastSyncAt });

  it('탭 전체 줄이 이미 떠 있으면 아무 말도 하지 않는다 — 같은 말을 두 번 하지 않는다', () => {
    const instances = [run(NOW - 300), run(NOW - 400)];
    expect(aggregateSyncNote({ tabKind: 'stale', instances, nowSec: NOW })).toBeNull();
    expect(aggregateSyncNote({ tabKind: 'never', instances, nowSec: NOW })).toBeNull();
  });

  it('전부 최신이면 아무 말도 하지 않는다 — 늘 떠 있으면 아무도 안 읽는다', () => {
    expect(
      aggregateSyncNote({ tabKind: 'fresh', instances: [run(NOW - 1), run(NOW - 5)], nowSec: NOW }),
    ).toBeNull();
  });

  it('탭 줄이 조용한데 한 계좌만 낡았으면 그 사실을 합계 옆에 적는다', () => {
    const note = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [run(NOW - 2), run(NOW - 300)],
      nowSec: NOW,
    });
    expect(note).toBe(
      '위 합계(총 평가금액·오늘 손익)와 아래 자산군 배분에는 갱신이 끊긴 계좌 1개의 값이 들어 있습니다 — 당겨서 새로고침해 주세요.',
    );
  });

  it('여럿이 낡았으면 수만 말한다 — 하나의 경과를 여럿에 붙이지 않는다(경과는 각 카드가 말한다)', () => {
    const note = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [run(NOW - 100), run(NOW - 7200), run(NOW - 2)],
      nowSec: NOW,
    });
    expect(note).toContain('갱신이 끊긴 계좌 2개의 값');
  });

  it('한 번도 못 받은 계좌는 「0 이 들어 있다」고 따로 센다 — 그 0 은 거래소가 준 값이 아니다', () => {
    const note = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [run(NOW - 2), { status: 'running', lastSyncAt: 0 }],
      nowSec: NOW,
    });
    expect(note).toBe(
      '위 합계(총 평가금액·오늘 손익)와 아래 자산군 배분에는 아직 한 번도 받지 못한 계좌 1개의 0이 들어 있습니다 — 당겨서 새로고침해 주세요.',
    );
  });

  it('낡은 것과 못 받은 것이 섞이면 둘을 따로 적는다', () => {
    const note = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [run(NOW - 300), run(NOW - 60), { status: 'paused', lastSyncAt: 0 }],
      nowSec: NOW,
    });
    expect(note).toBe(
      '위 합계(총 평가금액·오늘 손익)와 아래 자산군 배분에는 갱신이 끊긴 계좌 2개의 값, 아직 한 번도 받지 못한 계좌 1개의 0이 들어 있습니다 — 당겨서 새로고침해 주세요.',
    );
  });

  it('멈춘 인스턴스는 세지 않는다 — 값이 안 오는 것이 정상이라 낡았다고 하면 거짓말이다', () => {
    const note = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [
        { status: 'stopped', lastSyncAt: 0 },
        { status: 'error', lastSyncAt: NOW - 9999 },
        run(NOW - 2),
      ],
      nowSec: NOW,
    });
    expect(note).toBeNull();
  });

  it('paused 는 백엔드가 sync 하므로 낡으면 센다', () => {
    const note = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [{ status: 'paused', lastSyncAt: NOW - 300 }],
      nowSec: NOW,
    });
    expect(note).toContain('갱신이 끊긴 계좌 1개의 값');
  });

  it('인스턴스가 없으면 아무 말도 하지 않는다', () => {
    expect(aggregateSyncNote({ tabKind: 'idle', instances: [], nowSec: NOW })).toBeNull();
  });

  it('폰 시계가 뒤로 감겨도 없던 낡음을 만들지 않는다', () => {
    expect(
      aggregateSyncNote({ tabKind: 'fresh', instances: [run(NOW + 500)], nowSec: NOW }),
    ).toBeNull();
  });
});

// ── 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ — 같은 판정을 홈의 큰 자산 카드도 쓴다 ─────────
// 홈 카드에는 「자산군 배분」이 없다. 한 문장을 그대로 내면 화면에 없는 것을
// 가리키게 된다(§178) — `scope` 가 그 한 대목만 가르고, 판정은 한 벌 그대로다.
describe('aggregateSyncNote — scope', () => {
  const run = (lastSyncAt: number) => ({ status: 'running', lastSyncAt });

  it('★기본값은 종전 그대로다★ scope 를 안 주면 인스턴스 탭 문장과 한 글자도 같다', () => {
    const args = { tabKind: 'fresh' as const, instances: [run(NOW - 2), run(NOW - 300)], nowSec: NOW };
    expect(aggregateSyncNote(args)).toBe(aggregateSyncNote({ ...args, scope: 'instances' }));
    expect(aggregateSyncNote(args)).toContain('위 합계(총 평가금액·오늘 손익)와 아래 자산군 배분에는');
  });

  it('홈은 화면에 없는 「자산군 배분」을 가리키지 않는다 — 카드에 있는 것만 말한다', () => {
    const note = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [run(NOW - 2), run(NOW - 300)],
      nowSec: NOW,
      scope: 'home',
    });
    expect(note).toBe(
      '이 카드의 숫자(내 투자·오늘 손익)에는 갱신이 끊긴 계좌 1개의 값이 들어 있습니다 — 당겨서 새로고침해 주세요.',
    );
    expect(note).not.toContain('자산군 배분');
  });

  it('세는 규칙은 scope 와 무관하다 — 홈에서도 멈춘 인스턴스는 안 세고, 전부 최신이면 침묵한다', () => {
    expect(
      aggregateSyncNote({
        tabKind: 'fresh',
        instances: [{ status: 'stopped', lastSyncAt: 0 }, run(NOW - 2)],
        nowSec: NOW,
        scope: 'home',
      }),
    ).toBeNull();
    expect(
      aggregateSyncNote({ tabKind: 'fresh', instances: [run(NOW - 1)], nowSec: NOW, scope: 'home' }),
    ).toBeNull();
  });

  it('홈에서도 탭 전체 줄이 이미 떠 있으면 침묵한다 — 카드에 두 줄이 겹치지 않는다', () => {
    const instances = [run(NOW - 300), run(NOW - 400)];
    expect(aggregateSyncNote({ tabKind: 'stale', instances, nowSec: NOW, scope: 'home' })).toBeNull();
    expect(aggregateSyncNote({ tabKind: 'never', instances, nowSec: NOW, scope: 'home' })).toBeNull();
  });

  it('한 번도 못 받은 계좌도 홈 문장에서 따로 센다', () => {
    const note = aggregateSyncNote({
      tabKind: 'fresh',
      instances: [run(NOW - 2), { status: 'running', lastSyncAt: 0 }],
      nowSec: NOW,
      scope: 'home',
    });
    expect(note).toBe(
      '이 카드의 숫자(내 투자·오늘 손익)에는 아직 한 번도 받지 못한 계좌 1개의 0이 들어 있습니다 — 당겨서 새로고침해 주세요.',
    );
  });
});
