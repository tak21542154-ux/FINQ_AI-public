// 「보유 종목이 없습니다」 아래 한 줄이 «아는 만큼만» 말하는지 못질한다 (2026-09-17)
//
// ── 실측 ────────────────────────────────────────────────────────────────────
// 장중에 폰 계좌 › 잔고를 열었더니 「보유 종목이 없습니다 / **계좌를 연결하면**
// 실시간 잔고가 표시됩니다.」였다. 그 계정은 **이미 계좌를 연결했다** — 모의투자
// 인스턴스가 가동 중이고 홈에 모의 잔고 1,000만원이 떠 있었다. 아직 체결이 없어
// 0건일 뿐이다. 이미 한 일을 또 하라고 시키면, 고객은 자기가 뭘 잘못한 줄 알고
// 멀쩡한 설정을 다시 건드린다(§178).
//
// 화면은 알고 있었다 — `account.tsx` 가 `useInstances()` 를 쓰면서 그 값을 이 문장에
// 안 넘겼을 뿐이다. 그래서 이 파일은 **아는 것을 실제로 쓰는지**를 잰다.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  connectionKnown,
  holdingsEmptyHint,
  HOLDINGS_EMPTY_HINT_CONNECTED,
  HOLDINGS_EMPTY_HINT_NO_ACCOUNT,
} from './holdingsEmptyHint';

describe('★이미 연결한 고객에게 «연결하라» 고 하지 않는다★', () => {
  it('계좌가 있으면 체결이 없다는 사실만 말한다', () => {
    const hint = holdingsEmptyHint({ loading: false, error: null, count: 1 });
    expect(hint).toBe(HOLDINGS_EMPTY_HINT_CONNECTED);
    expect(hint).not.toContain('연결하면');
  });

  it('여러 개 연결돼 있어도 같다', () => {
    expect(holdingsEmptyHint({ count: 3 })).toBe(HOLDINGS_EMPTY_HINT_CONNECTED);
  });

  it('★할 일을 시키지 않는다★ 고객이 지금 할 수 있는 것이 없는 상태다', () => {
    expect(HOLDINGS_EMPTY_HINT_CONNECTED).not.toMatch(/하세요|해 주세요|연결/);
  });
});

describe('연결이 «정말» 없을 때는 종전 문구 그대로', () => {
  it('0개이고 읽기도 끝났으면 연결을 안내한다', () => {
    expect(holdingsEmptyHint({ loading: false, error: null, count: 0 }))
      .toBe(HOLDINGS_EMPTY_HINT_NO_ACCOUNT);
  });

  it('종전 문구를 글자 그대로 남겼다 — 틀린 적이 없던 갈래다', () => {
    expect(HOLDINGS_EMPTY_HINT_NO_ACCOUNT).toBe('계좌를 연결하면 실시간 잔고가 표시됩니다.');
  });
});

describe('★모르면 아무 말도 안 붙인다(§178)★', () => {
  it('목록을 읽는 중이면 이유를 말하지 않는다', () => {
    expect(holdingsEmptyHint({ loading: true, count: 0 })).toBeNull();
  });

  it('목록을 읽다 실패했으면 이유를 말하지 않는다', () => {
    // ★서버가 잠깐 흔들린 것을 «고객이 계좌를 안 만든 탓» 으로 돌리지 않는다★
    expect(holdingsEmptyHint({ error: '백엔드에 연결하지 못했습니다.', count: 0 })).toBeNull();
  });

  it('아무것도 안 넘어오면 말하지 않는다', () => {
    expect(holdingsEmptyHint(null)).toBeNull();
    expect(holdingsEmptyHint(undefined)).toBeNull();
  });

  it('★0건을 「없다」로 읽지 않는다★ 읽는 중에도 0 이다', () => {
    expect(connectionKnown({ loading: true, count: 0 })).toBe('unknown');
    expect(connectionKnown({ error: 'x', count: 0 })).toBe('unknown');
    expect(connectionKnown({ loading: false, error: null, count: 0 })).toBe('none');
  });

  it('읽어 낸 것이 있으면 로딩 중이어도 «연결됨» 이 확실하다', () => {
    // 갱신 중에 문장이 깜빡이며 「연결하면」으로 돌아가지 않게.
    expect(connectionKnown({ loading: true, count: 2 })).toBe('connected');
  });
});

describe('★화면이 실제로 이 한 벌을 쓰는지★ — 안 쓰면 이 파일은 헛돈다', () => {
  const src = readFileSync(resolve(__dirname, '../../app/(tabs)/account.tsx'), 'utf8');

  it('계좌 화면이 판정을 불러 쓴다', () => {
    expect(src).toContain("from '../../src/lib/holdingsEmptyHint'");
    expect(src).toMatch(/holdingsEmptyHint\(\{/);
    // ★조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ 로 한 칸 늘었다★ 서버가 «못 물어봤다» 고 말한 회에는
    // 이 문장(「아직 체결된 종목이 없습니다」)이 거짓이라 눌린다 — 그 갈래만 더했고,
    // 나머지 회는 종전 그대로 `holdingsHint` 가 선다.
    expect(src).toContain('holdingsHint) ?? undefined}');
    expect(src).toContain('suppressEmptyHint(holdingsHeadersReady)');
  });

  it('고정 문자열로 돌아가지 않았다', () => {
    expect(src).not.toContain('emptyHint="계좌를 연결하면');
  });

  it('판정에 «읽는 중·실패» 를 함께 넘긴다 — 개수만 넘기면 모름을 없음으로 읽는다', () => {
    const call = /holdingsEmptyHint\(\{([\s\S]*?)\}\)/.exec(src);
    expect(call, 'holdingsEmptyHint 호출을 못 찾았다').not.toBeNull();
    expect(call![1]).toContain('loading');
    expect(call![1]).toContain('error');
    expect(call![1]).toContain('count');
  });
});
