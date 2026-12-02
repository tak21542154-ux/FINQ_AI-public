import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  SUMMARY_OFFLINE_TEXT,
  TILE_LABEL_EXECUTED,
  TILE_LABEL_TODAY_REALIZED,
  TILE_LABEL_EVAL,
  TILE_LABEL_LIFETIME,
  failedTileLabels,
  lifetimeRejectedState,
  isAllCoreError,
  partialLoadFailText,
  summaryFailReasonText,
  type DailySummaryLoadInput,
} from './dailySummaryLoadNote';

const OK: DailySummaryLoadInput = { summary: 'ready', executed: 'ready', profit: 'ready' };

const CARD = fs.readFileSync(
  path.resolve(__dirname, '../../components/DailySummaryCard.tsx'),
  'utf8',
);

describe('전제 — 고치기 전의 카드가 무엇을 했는가', () => {
  it('다시 시도 줄의 문구는 종전 그대로다', () => {
    expect(SUMMARY_OFFLINE_TEXT).toBe('요약을 불러오지 못했습니다 · 다시 시도');
  });

  it('타일 라벨을 손으로 적은 사본이 카드에 0개다', () => {
    // 라벨이 이 한 벌에서만 나오게 — 그래야 이름을 고쳐도 사유 줄이 안 갈린다.
    for (const label of [TILE_LABEL_EXECUTED, TILE_LABEL_TODAY_REALIZED, TILE_LABEL_EVAL]) {
      expect(CARD).not.toContain(`label="${label}"`);
    }
    expect(CARD).toContain('label={TILE_LABEL_EXECUTED}');
    expect(CARD).toContain('label={TILE_LABEL_TODAY_REALIZED}');
    expect(CARD).toContain('label={TILE_LABEL_EVAL}');
  });

  it('카드가 이 한 벌의 판정을 쓴다 — 손으로 다시 적은 && 갈래가 없다', () => {
    expect(CARD).toContain('isAllCoreError(loadStates)');
    expect(CARD).toContain('partialLoadFailText(loadStates)');
    expect(CARD).not.toContain("summaryS === 'error' && execS === 'error'");
  });

  it('사유 줄은 같은 load 를 다시 부른다 — 두 자리가 다른 일을 하지 않는다', () => {
    const rows = CARD.match(/style=\{styles\.offline\} onPress=\{load\}/g) ?? [];
    expect(rows.length).toBe(2);
  });
});

describe('셋 다 실패한 회 — 종전 그대로 한 줄이다', () => {
  const ALL: DailySummaryLoadInput = { summary: 'error', executed: 'error', profit: 'error' };

  it('allCoreError 로 갈린다', () => {
    expect(isAllCoreError(ALL)).toBe(true);
  });

  it('같은 말을 두 번 하지 않는다 — 부분 줄은 안 낸다', () => {
    expect(partialLoadFailText(ALL)).toBe('');
  });
});

describe('일부만 못 불러온 회 — 어느 칸인지 말하고 다시 부를 자리를 준다', () => {
  it('하나만 실패하면 그 칸 이름을 적는다', () => {
    expect(partialLoadFailText({ ...OK, profit: 'error' })).toBe(
      '「오늘 실현손익」을 불러오지 못했습니다 · 다시 시도',
    );
    expect(partialLoadFailText({ ...OK, summary: 'error' })).toBe(
      '「평가손익」을 불러오지 못했습니다 · 다시 시도',
    );
    expect(partialLoadFailText({ ...OK, executed: 'error' })).toBe(
      '「오늘 체결」을 불러오지 못했습니다 · 다시 시도',
    );
  });

  it('둘이 실패하면 둘 다 적고, 화면에 그려지는 차례를 따른다', () => {
    expect(partialLoadFailText({ summary: 'error', executed: 'error', profit: 'ready' })).toBe(
      '「오늘 체결」·「평가손익」을 불러오지 못했습니다 · 다시 시도',
    );
    expect(failedTileLabels({ summary: 'error', executed: 'error', profit: 'error' })).toEqual([
      TILE_LABEL_EXECUTED,
      TILE_LABEL_TODAY_REALIZED,
      TILE_LABEL_EVAL,
    ]);
  });

  it('조사는 늘 「을」이다 — 세 라벨이 다 받침으로 끝난다', () => {
    for (const s of [
      partialLoadFailText({ ...OK, executed: 'error' }),
      partialLoadFailText({ ...OK, profit: 'error' }),
      partialLoadFailText({ ...OK, summary: 'error' }),
    ]) {
      expect(s).toContain('」을 불러오지');
    }
  });
});

describe('안 내는 회', () => {
  it('실패 0건이면 줄이 없다', () => {
    expect(partialLoadFailText(OK)).toBe('');
  });

  it('아직 부르는 중이면 줄이 없다 — 스켈레톤이 그 자리를 말한다', () => {
    expect(
      partialLoadFailText({ summary: 'loading', executed: 'loading', profit: 'loading' }),
    ).toBe('');
    expect(isAllCoreError({ summary: 'loading', executed: 'loading', profit: 'loading' })).toBe(
      false,
    );
  });

  it('로딩과 실패가 섞이면 실패한 것만 적는다', () => {
    expect(partialLoadFailText({ summary: 'loading', executed: 'error', profit: 'ready' })).toBe(
      '「오늘 체결」을 불러오지 못했습니다 · 다시 시도',
    );
  });
});

// ── 누적 실현손익 칸 — 「못 받았다」와 「없는 칸이다」를 가른다 (2026-09-26) ──────
//
// ★고치기 전★ `DailySummaryCard` 는 `getLifetimeRealized()` 가 거절된 회와 라우트가
// 없는 회를 **둘 다 `null`** 로 뭉갰다. `lifetimeCardView(null)` 은 `absent` 라 타일이
// 통째로 안 그려지는데, 카드가 다른 세 칸에 붙여 주는 「…을 불러오지 못했습니다 ·
// 다시 시도」 줄은 이 칸을 세지 않아 **0줄**이었다.
describe('누적 실현손익 — 못 받은 회를 말한다', () => {
  it('거절된 회는 그 칸 이름으로 말하고 다시 시도를 권한다', () => {
    expect(partialLoadFailText({ ...OK, lifetime: 'error' })).toBe(
      '「누적 실현손익」을 불러오지 못했습니다 · 다시 시도',
    );
  });

  it('★그 라우트가 없는 서버(404·405)는 한 글자도 안 말한다 — 종전 그대로★', () => {
    expect(lifetimeRejectedState(404)).toBe('absent');
    expect(lifetimeRejectedState(405)).toBe('absent');
    expect(partialLoadFailText({ ...OK, lifetime: 'absent' })).toBe('');
  });

  it('서버에 닿지도 못한 회(상태코드 없음)는 말한다 — 다시 눌러 풀릴 수 있다', () => {
    expect(lifetimeRejectedState(null)).toBe('error');
    expect(lifetimeRejectedState(500)).toBe('error');
    expect(lifetimeRejectedState(503)).toBe('error');
  });

  it('칸을 안 넘기면 종전과 한 글자도 같다', () => {
    expect(partialLoadFailText(OK)).toBe('');
    expect(failedTileLabels(OK)).toEqual([]);
  });

  it('★격자에 그려지는 차례로 낸다★ 오늘 체결 → 오늘 실현손익 → 누적 → 평가손익', () => {
    expect(
      failedTileLabels({ summary: 'error', executed: 'error', profit: 'error', lifetime: 'error' }),
    ).toEqual([
      TILE_LABEL_EXECUTED,
      TILE_LABEL_TODAY_REALIZED,
      TILE_LABEL_LIFETIME,
      TILE_LABEL_EVAL,
    ]);
  });

  it('★핵심 셋이 다 죽은 회는 카드 한 줄이 대신한다 — 겹쳐 말하지 않는다★', () => {
    const allDead: DailySummaryLoadInput = {
      summary: 'error', executed: 'error', profit: 'error', lifetime: 'error',
    };
    expect(isAllCoreError(allDead)).toBe(true);
    expect(partialLoadFailText(allDead)).toBe('');
  });

  it('누적만 죽은 회는 「셋 다 실패」가 아니다 — 그 칸만 말한다', () => {
    expect(isAllCoreError({ ...OK, lifetime: 'error' })).toBe(false);
  });
});

// ── 부르는 자리까지 잇는다 — 판정이 있어도 화면이 안 읽으면 0줄이다 ──────────────
describe('카드가 그 판정을 실제로 읽는다', () => {
  it('거절 갈래를 `lifetimeRejectedState` 로 가른다', () => {
    expect(CARD).toContain('lifetimeRejectedState(apiErrorStatus(lf.reason))');
  });

  it('그 상태를 `partialLoadFailText` 가 보는 칸에 싣는다', () => {
    expect(CARD).toMatch(/loadStates\s*=\s*\{[^}]*lifetime:\s*lifetimeS/);
  });

  it('타일 라벨 사본을 두지 않는다 — 한 벌을 그린다', () => {
    expect(CARD).toContain('label={TILE_LABEL_LIFETIME}');
    expect(CARD).not.toContain('label="누적 실현손익"');
  });
});


// ── 왜 못 불러왔는지 (2026-09-26 · 조각 ᵈʳᵛ-ᵐᵉᵃˢ-ᶜᵖ) ───────────────────────
// ★고치기 전★ 카드의 `Promise.allSettled` 는 거절된 항목의 `.reason` 을 누적 실현손익
// 하나 말고는 한 번도 안 읽었다(그것도 상태코드만). 그래서 세션이 만료된 날에도
// 「요약을 불러오지 못했습니다 · 다시 시도」만 떴다 — 계좌 탭이 2026-08-28 에 고친
// 것과 같은 결함인데, 이 카드가 `components/` 에 있어 census 에서 빠져 남아 있었다.
describe('summaryFailReasonText — 사유를 버리지 않는다', () => {
  const NET = new Error('Network request failed');
  const EXPIRED = new Error('API Error: 401 — Not authenticated');
  const QUOTA = new Error('API Error: 500 — 데이터베이스에 연결하지 못했습니다.');

  it('실패가 0건이면 빈 문자열이다 — 줄이 0픽셀이다', () => {
    expect(summaryFailReasonText([])).toBe('');
  });

  it('세션이 만료된 회는 «다시 로그인» 이라고 적는다 — 통신을 의심하게 두지 않는다', () => {
    const t = summaryFailReasonText([EXPIRED, EXPIRED, EXPIRED]);
    expect(t).toContain('로그인');
    expect(t).not.toBe('');
  });

  it('닿지 못한 회는 통신을 보라고 적는다', () => {
    expect(summaryFailReasonText([NET, NET])).toContain('연결');
  });

  it('서버가 지은 말은 그대로 전한다 — 해석하지 않는다', () => {
    expect(summaryFailReasonText([QUOTA, QUOTA])).toBe('데이터베이스에 연결하지 못했습니다.');
  });

  it('★§178 — 서로 다른 말을 주면 한 사유로 뭉개지 않고 침묵한다★', () => {
    expect(summaryFailReasonText([EXPIRED, QUOTA])).toBe('');
  });

  it('하나라도 사유를 못 얻으면 침묵한다 — 나머지의 말을 그 회 원인으로 옮기지 않는다', () => {
    expect(summaryFailReasonText([QUOTA, new Error('')])).toBe('');
    expect(summaryFailReasonText([QUOTA, undefined])).toBe('');
  });

  it('배선 — 카드가 거절된 `.reason` 을 실제로 모아서 넘긴다', () => {
    expect(CARD).toContain('summaryFailReasonText(rejected)');
    for (const v of ['s.reason', 'e.reason', 'p.reason']) expect(CARD).toContain(v);
  });

  it('배선 — 라우트가 없는 서버의 누적 실현손익(`absent`)은 안 넘긴다', () => {
    expect(CARD).toContain("lf.status === 'rejected' && lifetimeState === 'error'");
  });

  it('배선 — 사유 줄을 실제로 그린다', () => {
    expect(CARD).toContain('{failReason}');
  });
});
