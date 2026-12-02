/**
 * 폰 「새 전략 등록」 폼의 «매도는 시장가» 스위치 아래 한 줄
 * — 폰 (2026-10-16 · ᵈʳᵛ-ᵐᵏᵉˣᵗᶠˡᵈᵖʰⁿ)
 *
 * 이 시험이 지키는 것 ::
 *  ⑴ ⟪위험한 쪽(끈 회)⟫ 만 적는다 — 기본값(켬)은 0픽셀.
 *  ⑵ PC 짝(`alpha-desktop/src/lib/marketExitClone.ts`)과 ★판정이 같고★,
 *     ⟪위험을 말하는 두 문장⟫ 도 한 글자도 다르지 않다.
 *  ⑶ ⟪고치는 법⟫ 만 ⟪이 화면에 있는 손잡이⟫ 를 가리킨다 — PC 의 「고르세요」 를
 *     그대로 베끼면 폰에 0개인 선택지를 가리키는 말이 된다.
 *  ⑷ 등록 폼이 그 줄을 실제로 그리고, 화면이 같은 판정을 다시 쓰지 않는다.
 *  ⑸ 금액·수익률을 한 글자도 말하지 않는다(§178).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MARKET_EXIT_LIMIT_FIELD_NOTE, marketExitFieldNote } from './marketExitFieldNote';

describe('marketExitFieldNote — 끈 회에만 적는다', () => {
  it('★기본값(시장가)은 0픽셀★ 적을 위험이 없다', () => {
    expect(marketExitFieldNote(true)).toBeNull();
  });

  it('★끄면 적는다★ 그 한 줄이 그대로 나온다', () => {
    expect(marketExitFieldNote(false)).toBe(MARKET_EXIT_LIMIT_FIELD_NOTE);
  });

  it('★스위치가 0글자로 둔 그 사실을 말한다★ 체결되지 않고 보유가 남는다', () => {
    expect(MARKET_EXIT_LIMIT_FIELD_NOTE).toContain('체결되지 않고 보유가 그대로 남습니다');
  });

  it('★고치는 법이 ⟪이 화면에 있는 손잡이⟫ 를 가리킨다★', () => {
    expect(MARKET_EXIT_LIMIT_FIELD_NOTE).toContain('「매도는 시장가」 를 켜세요');
    // PC 의 `<select>` 선택지를 가리키는 말은 폰에 0개여야 한다.
    expect(MARKET_EXIT_LIMIT_FIELD_NOTE.includes('고르세요')).toBe(false);
  });

  it('★금액·수익률을 한 글자도 말하지 않는다★', () => {
    expect(/[0-9]/.test(MARKET_EXIT_LIMIT_FIELD_NOTE)).toBe(false);
    for (const banned of ['원', '%', '수익', '보장', '자동매매']) {
      expect(MARKET_EXIT_LIMIT_FIELD_NOTE.includes(banned)).toBe(false);
    }
  });
});

describe('★PC 짝과 같은 말·같은 판정★ 갈라지면 두 기기가 다른 위험을 읽는다', () => {
  const pc = readFileSync(
    resolve(__dirname, '../../../alpha-desktop/src/lib/marketExitClone.ts'),
    'utf-8',
  );

  it('판정 꼴이 PC 와 한 글자도 같다', () => {
    expect(pc).toContain('export function marketExitFieldNote(sent: boolean): string | null');
    expect(pc).toContain('return sent ? null : MARKET_EXIT_LIMIT_FIELD_NOTE');
  });

  it('★위험을 말하는 두 문장이 PC 와 한 글자도 같다★', () => {
    const shared = MARKET_EXIT_LIMIT_FIELD_NOTE.split('즉시 청산하려면')[0];
    expect(shared.length).toBeGreaterThan(30);
    expect(pc).toContain(shared);
  });

  it('★PC 쪽은 ⟪고르세요⟫ 다 — 갈라진 곳이 ⟪고치는 법⟫ 한 마디뿐임을 못박는다★', () => {
    expect(pc).toContain('「시장가 (체결 우선)」 을 고르세요');
  });
});

describe('등록 폼이 그 줄을 실제로 그린다', () => {
  const src = readFileSync(resolve(__dirname, '..', '../app/scheduled-new.tsx'), 'utf-8');

  it('판정을 부르고, 그 값을 그리는 자리가 있다', () => {
    expect(src).toContain("from '../src/lib/marketExitFieldNote'");
    expect(src).toContain('marketExitFieldNote(marketExit)');
  });

  it('★글자를 화면에 베껴 적지 않았다★', () => {
    expect(src.includes(MARKET_EXIT_LIMIT_FIELD_NOTE)).toBe(false);
  });

  it('★자리가 스위치 바로 아래다★ 고급 전략 머리글보다 위다', () => {
    const noteAt = src.indexOf('marketExitFieldNote(marketExit)');
    const switchAt = src.indexOf('onValueChange={setMarketExit}');
    const advAt = src.indexOf('고급 전략 (선택)');
    expect(switchAt).toBeGreaterThan(0);
    expect(noteAt).toBeGreaterThan(switchAt);
    expect(advAt).toBeGreaterThan(noteAt);
  });
});
