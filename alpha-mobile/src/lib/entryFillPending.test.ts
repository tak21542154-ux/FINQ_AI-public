/**
 * 폰 「예약매매」 카드의 진입 줄 — ⟪이미 산 것을 아는 회⟫ 를 「접수」 라 적지 않는다
 * (2026-10-09 · 조각 `ᵈʳᵛ-ᶠⁱˡˡˢʳᶜᵖʰⁿ`)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 「판정이 틀렸다」가 아니라 **「그 칸을 아예 안 읽었다」**
 * 였다 — 카드는 `entry_fill_confirmed === false` 하나만 보고 글자를 화면에서 손으로
 * 지었고, `entry_fill_source` 를 읽는 자리가 `app/` 전체에 ★0건★ 이었다. 순수 시험은
 * 「안 읽는 화면」을 영원히 못 잡는다(함수를 안 부르니 빨강이 날 자리가 없다).
 * ★폰은 vitest 렌더 대상이 아니다★ 그래서 소스를 읽는다 — 못 찾으면 던진다(§178).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ENTRY_FILL_CONFIRMED_LABEL,
  ENTRY_FILL_PENDING_AT_PREFIX,
  ENTRY_FILL_PENDING_HINT,
  ENTRY_FILL_PENDING_LABEL,
  ENTRY_FILL_PRICE_ONLY_HINT,
  ENTRY_FILL_QTY_CONFIRMED_SOURCES,
  entryFillAtPrefix,
  entryFillHintText,
  entryFillLabelText,
  entryFillPending,
  entryFillPriceOnlyPending,
  entryFillQtyPending,
} from './entryFillPending';

const CARD = 'app/(tabs)/scheduled.tsx';
const PC_LIB = '../alpha-desktop/src/lib/entryFillPending.ts';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 「그리는 글자」만 남긴다 — 머리말이 근거로 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/**
 * 그 셋을 **글자로 적어 둔다** — 상수를 돌면 상수가 비는 날 시험이 ⟪0건⟫ 으로 조용히
 * 사라진다(그래 보고 고쳤다 · 빈 배열로 되돌리니 빨강이 하나뿐이었다).
 */
const QTY_CONFIRMED = ['broker', 'balance', 'reconcile'] as const;

describe('⟪산 것은 아는⟫ 출처 셋 — 엔진이 `filled` 로 적고도 가격만 못 받은 갈래다', () => {
  it('상수가 그 셋 그대로다 — 아래 회들이 재는 것이 이 셋이다', () => {
    expect([...ENTRY_FILL_QTY_CONFIRMED_SOURCES]).toEqual([...QTY_CONFIRMED]);
  });

  for (const source of QTY_CONFIRMED) {
    it(`${source} — 「체결」 이라 적고 모르는 것은 ⟪체결가⟫ 라 이름 부른다`, () => {
      expect(entryFillPriceOnlyPending(false, source)).toBe(true);
      expect(entryFillQtyPending(false, source)).toBe(false);
      expect(entryFillLabelText(false, source)).toBe(ENTRY_FILL_CONFIRMED_LABEL);
      expect(entryFillHintText(false, source)).toBe(ENTRY_FILL_PRICE_ONLY_HINT);
      // 가격은 ⟪그 시점 현재가⟫ 라 여전히 단정하지 않는다.
      expect(entryFillAtPrefix(false)).toBe(ENTRY_FILL_PENDING_AT_PREFIX);
    });
  }

  it('`assumed_ack` 은 ⟪접수만 됐다⟫ 다 — 종전 글자 그대로다', () => {
    expect(entryFillPriceOnlyPending(false, 'assumed_ack')).toBe(false);
    expect(entryFillQtyPending(false, 'assumed_ack')).toBe(true);
    expect(entryFillLabelText(false, 'assumed_ack')).toBe(ENTRY_FILL_PENDING_LABEL);
    expect(entryFillHintText(false, 'assumed_ack')).toBe(ENTRY_FILL_PENDING_HINT);
  });

  it('★구버전 서버는 종전 그대로다★ 출처가 없으면 가를 근거가 0개다(§178)', () => {
    expect(entryFillLabelText(false, undefined)).toBe(ENTRY_FILL_PENDING_LABEL);
    expect(entryFillHintText(false, undefined)).toBe(ENTRY_FILL_PENDING_HINT);
    expect(entryFillLabelText(false, '')).toBe(ENTRY_FILL_PENDING_LABEL);
    // 모르는 출처(서버가 새 값을 늘려도)도 ⟪모른다⟫ 쪽으로 읽는다.
    expect(entryFillLabelText(false, 'future_source')).toBe(ENTRY_FILL_PENDING_LABEL);
  });

  it('체결이 확정된 회·칸이 없는 회는 꼬리말이 0픽셀이다', () => {
    for (const confirmed of [true, undefined] as const) {
      expect(entryFillPending(confirmed)).toBe(false);
      expect(entryFillLabelText(confirmed, 'balance')).toBe(ENTRY_FILL_CONFIRMED_LABEL);
      expect(entryFillHintText(confirmed, 'balance')).toBe('');
      expect(entryFillAtPrefix(confirmed)).toBe('');
    }
  });

  it('`paper` 는 이 갈래에 못 온다 — `true` 와만 같이 나온다', () => {
    expect(entryFillPriceOnlyPending(false, 'paper')).toBe(false);
  });
});

describe('PC 와 ⟪어느 회를 가르는가⟫ 가 같다 — 글자는 폰이 짧다', () => {
  it('출처 셋이 PC 한 벌과 같은 글자다', () => {
    const pc = src(PC_LIB);
    expect(pc).toContain("export const ENTRY_FILL_QTY_CONFIRMED_SOURCES = ['broker', 'balance', 'reconcile'] as const");
    expect(ENTRY_FILL_QTY_CONFIRMED_SOURCES).toEqual(['broker', 'balance', 'reconcile']);
  });

  it('★모르는 것을 이름으로 부르는 꼬리말이 PC 와 같은 낱말이다★', () => {
    // PC 는 「(체결가 확인 중)」 · 폰은 앞에 한 칸을 띄워 같은 줄에 붙인다.
    expect(src(PC_LIB)).toContain("ENTRY_FILL_PRICE_ONLY_HINT = '(체결가 확인 중)'");
    expect(ENTRY_FILL_PRICE_ONLY_HINT.trim()).toBe('(체결가 확인 중)');
  });
});

describe('배선 — 폰 카드가 실제로 그 한 벌을 부른다', () => {
  it('카드가 한 벌을 들여온다', () => {
    expect(src(CARD)).toContain("} from '../../src/lib/entryFillPending';");
  });

  it('★서버가 실어 준 ⟪출처⟫ 칸을 읽는다★ — 이 칸을 읽는 자리가 0건이었다', () => {
    expect(stripComments(src(CARD))).toContain('s.entry_fill_source');
  });

  it('판정·글자를 화면에서 손으로 짓지 않는다 — 한 벌에서만 온다', () => {
    const code = stripComments(src(CARD));
    expect(code).not.toContain("s.entry_fill_confirmed === false ? '접수' : '체결'");
    expect(code).not.toContain("s.entry_fill_confirmed === false ? '약 ' : ''");
    expect(code).not.toContain("s.entry_fill_confirmed === false ? ' (확인 중)' : ''");
  });

  it('진입 줄의 네 자리가 전부 그 한 벌을 부른다 — 칸 이름·색·접두사·꼬리말', () => {
    const code = stripComments(src(CARD));
    expect(code).toContain('{entryFillLabelText(s.entry_fill_confirmed, s.entry_fill_source)}');
    expect(code).toContain('{entryFillAtPrefix(s.entry_fill_confirmed)}');
    expect(code).toContain('{entryFillHintText(s.entry_fill_confirmed, s.entry_fill_source)}');
    // ★색은 ⟪샀는지 자체를 모르는⟫ 회만 회색이다★ 체결을 아는 회는 보유 중이 맞다.
    const at = code.indexOf('entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source)');
    expect(at).toBeGreaterThan(0);
    expect(code.slice(at, at + 160)).toContain('Colors.textMuted');
  });

  it('★이웃 두 줄도 같은 갈래로 가른다★ 한 카드가 한 회를 두 가지로 말하지 않는다', () => {
    const code = stripComments(src(CARD));
    expect(code).toContain('qtyLabel: entryFillLabelText(s.entry_fill_confirmed, s.entry_fill_source)');
    expect(code).toContain(
      "avgLabel: entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source) ? null : '체결'",
    );
  });

  it('읽기뿐이다 — 저장된 값·주문 경로를 한 글자도 안 고친다', () => {
    const lib = src('src/lib/entryFillPending.ts');
    expect(lib).not.toContain('fetch(');
    expect(lib).not.toContain('api.');
  });
});
