/**
 * 「청산」 을 **폰 카드가 실제로 적는지** — 배선 시험 (2026-10-16 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ ㊁)
 *
 * ★왜 소스를 읽어 재나★ 순수 시험만으로는 ⟪부르는 곳이 0곳⟫ 이어도 전부 초록이다 —
 * 이 조각이 고친 것이 바로 그 꼴이다(서버·DTO 는 `exit_filled_at` 을 들고 있었고
 * 그리는 폰 화면이 0곳이었다 · 형제 조각 `ᵈʳᵛ-ᵉˣᵗᶠˡᵖʳᶜ ㊀` 과 같은 잣대다).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SCREEN = 'app/(tabs)/scheduled.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 주석을 뺀 본문 — 머리말이 근거로 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('청산 시각 — 폰 예약매매 카드가 적는다', () => {
  it('한 벌을 들여온다 — 화면 안에서 꼴·폴백을 다시 짓지 않는다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain("from '../../src/lib/scheduledExitFilledAt'");
    expect(code).toContain('exitFilledAtText');
    expect(code).toContain('EXIT_FILLED_AT_LABEL');
  });

  it('서버가 내려주는 그 칸을 그대로 넘긴다 — 새 조회 0회', () => {
    const code = body(src(SCREEN));
    expect(code).toContain('exitFilledAtText(s.exit_filled_at)');
  });

  it('값이 없는 회는 줄째 0픽셀이다 — 「-」 를 찍지 않는다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain('{!!exitFilledAtText(s.exit_filled_at) && (');
  });

  it('★「청산가」 **바로 위** 에 선다 — PC 두 화면의 순서(청산 → 청산가)와 같다★', () => {
    const code = src(SCREEN);
    const at = code.indexOf('{!!exitFilledAtText(s.exit_filled_at) && (');
    const price = code.indexOf('exitFillPriceShown(s.exit_fill_price)');
    const pnl = code.indexOf('<Text style={styles.detailLabel}>실현손익</Text>');
    expect(at).toBeGreaterThan(0);
    expect(price).toBeGreaterThan(at);
    expect(pnl).toBeGreaterThan(price);
  });

  it('상태로 거르지 않는다 — 엔진이 재무장 때 그 칸을 비운다(PC 와 같은 판단)', () => {
    const code = body(src(SCREEN));
    const i = code.indexOf('{!!exitFilledAtText(s.exit_filled_at) && (');
    const line = code.slice(code.lastIndexOf('\n', i) + 1, code.indexOf('\n', i));
    expect(line).not.toContain('scheduledGroup');
    expect(line).not.toContain('isActive');
    expect(line).not.toContain('s.status');
  });

  it('값 칸은 형제 줄과 같은 `detailValue` 꼴이다 — 새 스타일 0개', () => {
    const code = body(src(SCREEN));
    const i = code.indexOf('{!!exitFilledAtText(s.exit_filled_at) && (');
    const block = code.slice(i, i + 400);
    expect(block).toContain('styles.detailRow');
    expect(block).toContain('styles.detailLabel');
    expect(block).toContain('styles.detailValue');
  });
});
