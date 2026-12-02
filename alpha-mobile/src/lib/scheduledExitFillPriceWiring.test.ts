/**
 * 「청산가」 를 **폰 카드가 실제로 적는지** — 배선 시험 (2026-10-16 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵖʳᶜ ㊀)
 *
 * ★왜 소스를 읽어 재나★ 순수 시험만으로는 ⟪부르는 곳이 0곳⟫ 이어도 전부 초록이다 —
 * 이 조각이 고친 것이 바로 그 꼴이다(서버·DTO 는 `exit_fill_price` 를 들고 있었고
 * 그리는 폰 화면이 0곳이었다).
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

describe('청산가 — 폰 예약매매 카드가 적는다', () => {
  it('한 벌을 들여온다 — 화면 안에서 판정·글자를 다시 짓지 않는다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain("from '../../src/lib/scheduledExitFillPrice'");
    expect(code).toContain('exitFillPriceShown');
    expect(code).toContain('EXIT_FILL_PRICE_LABEL');
  });

  it('서버가 내려주는 그 칸을 그대로 넘긴다 — 새 조회 0회', () => {
    const code = body(src(SCREEN));
    expect(code).toContain('exitFillPriceShown(s.exit_fill_price)');
    expect(code).toContain('exitFillPrice: s.exit_fill_price');
    expect(code).toContain('exitFillConfirmed: s.exit_fill_confirmed');
  });

  it('접두사·꼬리말을 둘 다 그린다 — 폰에는 hover 가 없다', () => {
    const code = body(src(SCREEN));
    expect(code).toContain('exitFillPricePrefix({');
    expect(code).toContain('exitFillPriceHint({');
  });

  it('값은 같은 꼴 한 벌로 찍는다 — 폰 안에 금액 포맷 사본 0개', () => {
    const code = body(src(SCREEN));
    expect(code).toContain('scheduledPriceText(s.exit_fill_price, s.asset_class)');
  });

  it('「실현손익」 **바로 위** 에 선다 — 아래 ⚠ 고지와 실현손익 사이를 벌리지 않았다', () => {
    const code = src(SCREEN);
    const price = code.indexOf('exitFillPriceShown(s.exit_fill_price)');
    const pnl = code.indexOf('<Text style={styles.detailLabel}>실현손익</Text>');
    const warn = code.indexOf('exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source) && (');
    expect(price).toBeGreaterThan(0);
    expect(pnl).toBeGreaterThan(price);
    expect(warn).toBeGreaterThan(pnl);
  });

  it('상태로 거르지 않는다 — 엔진이 재무장 때 그 칸을 비운다(PC 와 같은 판단)', () => {
    const code = body(src(SCREEN));
    const i = code.indexOf('exitFillPriceShown(s.exit_fill_price)');
    const line = code.slice(code.lastIndexOf('\n', i) + 1, code.indexOf('\n', i));
    expect(line).not.toContain('scheduledGroup');
    expect(line).not.toContain('isActive');
    expect(line).not.toContain('s.status');
  });
});
