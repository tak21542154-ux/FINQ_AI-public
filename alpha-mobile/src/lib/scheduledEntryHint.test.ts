// 폰 진입 조건의 「무엇으로 판정하는가」 한 줄 — PC 짝과 ★같은 글자★ 인가, 화면이
// 그것을 ⟪실제로 그리는가⟫.
//
// ★기대값은 PC 소스에서 그대로 옮긴 것이다(지어내지 않았다 · §178)★
// `alpha-desktop/src/lib/scheduledEntry.ts` 의 `SCHEDULED_ENTRY_TYPES[].hint` 셋이고,
// 괄호 안의 수는 엔진(`app/engine/scheduled_strategy_engine.py:_entry_met` ·
// `app/engine/indicators.py`)과 대조한 값이다 — 모듈 머리말에 어느 줄인지 적어 두었다.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scheduledEntryHint } from './scheduledEntryHint';

/**
 * 소스를 읽어 배선을 센다. 경로는 폰 루트(`alpha-mobile/`) 기준 — 형제 잣대들과 같은 꼴.
 *
 * ★줄끝을 맞춘 뒤 본다★ 이 저장소는 `core.autocrlf=true` 라 워킹트리 소스가 CRLF 다 —
 * 맞추지 않으면 여러 줄 토막을 찾는 아래 셈이 배선과 무관하게 빨개진다.
 */
function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
}

describe('진입 조건의 판정 근거 한 줄', () => {
  it('값 칸이 없는 둘은 ⟪무엇을 보는지⟫ 와 ⟪입력값이 없다⟫ 를 같이 말한다', () => {
    const macd = scheduledEntryHint('macd_cross_up');
    expect(macd).toContain('MACD(12·26·9)');
    expect(macd).toContain('시그널선을 상향 돌파');
    expect(macd).toContain('입력값이 없습니다');

    const bb = scheduledEntryHint('bb_lower');
    expect(bb).toContain('볼린저밴드(20·2σ)');
    expect(bb).toContain('하단을 터치');
    expect(bb).toContain('입력값이 없습니다');
  });

  it('MA골든은 ⟪단기 5일선⟫ 을 말한다 — 값 칸 라벨만으로는 모르는 몫이다', () => {
    const ma = scheduledEntryHint('ma_cross_up');
    expect(ma).toContain('단기 5일선');
    expect(ma).toContain('장기선을 상향 돌파');
    // 값 칸이 있는 조건이라 「입력값이 없습니다」 를 붙이면 거짓말이 된다.
    expect(ma).not.toContain('입력값이 없습니다');
  });

  it('RSI과매도는 ⟪어느 기간 RSI 인가⟫ 를 말한다 — 값 칸 라벨만으로는 모르는 몫이다', () => {
    const rsi = scheduledEntryHint('rsi_below');
    expect(rsi).toContain('14일 기준 RSI');
    expect(rsi).toContain('이 값 밑으로 내려가면 진입');
    // 값 칸이 있는 조건이라 「입력값이 없습니다」 를 붙이면 거짓말이 된다.
    expect(rsi).not.toContain('입력값이 없습니다');
  });

  it('적을 말이 없는 조건에는 ⟪없는 설명⟫ 을 만들지 않는다', () => {
    for (const t of ['price_below', 'price_above', 'market', 'finq_condition']) {
      expect(scheduledEntryHint(t)).toBeNull();
    }
    expect(scheduledEntryHint(null)).toBeNull();
    expect(scheduledEntryHint(undefined)).toBeNull();
    expect(scheduledEntryHint('')).toBeNull();
    expect(scheduledEntryHint('없는조건')).toBeNull();
  });

  it('★PC 짝과 사본이 갈리지 않았다★ — 네 문장을 PC 소스로 대조한다', () => {
    const pc = src('../alpha-desktop/src/lib/scheduledEntry.ts');
    expect(pc).toContain('MACD(12·26·9) 가 시그널선을 상향 돌파하는 봉에 진입합니다. 입력값이 없습니다.');
    expect(pc).toContain('단기 5일선이 아래 장기선을 상향 돌파하면 진입합니다.');
    expect(pc).toContain('볼린저밴드(20·2σ) 하단을 터치하면 진입합니다. 입력값이 없습니다.');
    expect(pc).toContain('14일 기준 RSI 가 이 값 밑으로 내려가면 진입합니다.');
  });
});

describe('「예약 매매 등록」 이 그 한 줄을 실제로 그린다 — 소스로 센다', () => {
  const screen = src('app/scheduled-new.tsx');

  it('한 벌을 불러서 쓴다(화면이 제 글자를 따로 들지 않는다)', () => {
    expect(screen).toContain("from '../src/lib/scheduledEntryHint'");
    expect(screen).toContain('scheduledEntryHint(entryType)');
    // 문장을 화면에 베껴 두면 PC 와 갈린다 — 한 벌에만 있어야 한다.
    expect(screen).not.toContain('MACD(12·26·9)');
    expect(screen).not.toContain('볼린저밴드(20·2σ)');
  });
});
