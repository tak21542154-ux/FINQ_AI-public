import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { exitPctEntryBlocks, exitPctEntryNote, exitPctEntryVerdict } from './exitPctEntry';
import { exitGateReasons } from './exitGate';

/**
 * 폼이 실제로 만드는 값과 같은 자리에서 본다 —
 * `take_profit_pct: Number(tpPct)` · `stop_loss_pct: Number(slPct)`
 * (`app/scheduled-new.tsx`) 뒤 `JSON.stringify` 가 실어 보내는 값.
 */
function whatGetsSent(tp: string, sl: string): { tp: unknown; sl: unknown } {
  const body = { take_profit_pct: Number(tp), stop_loss_pct: Number(sl) };
  const sent = JSON.parse(JSON.stringify(body));
  return { tp: sent.take_profit_pct, sl: sent.stop_loss_pct };
}

describe('exitPctEntryVerdict — TP·SL 칸이 서버에 받아들여지는 값인가', () => {
  it('기본값(2.0 / 1.5)에는 한 글자도 안 뜬다', () => {
    const r = exitPctEntryVerdict({ takeProfitPct: '2.0', stopLossPct: '1.5' });
    expect(r.kind).toBe('runs');
    expect(r.ok).toBe(true);
    expect(r.note).toBeNull();
  });

  it('빈칸·0·음수는 이 파일이 막지 않는다 — `exitGate` 가 말하는 갈래다', () => {
    for (const [tp, sl] of [['', ''], ['0', '0'], ['-5', '-1'], ['', '1.5'], ['2', '']]) {
      const r = exitPctEntryVerdict({ takeProfitPct: tp, stopLossPct: sl });
      expect(r.kind).toBe('runs');
      expect(r.ok).toBe(true);
      // 그 값들은 숫자로 실린다 — 서버가 받아 준다(결함은 '안 도는 것'이고 `exitGate` 몫).
      const sent = whatGetsSent(tp, sl);
      expect(typeof sent.tp).toBe('number');
      expect(typeof sent.sl).toBe('number');
      // 그리고 그 회에는 `exitGate` 가 실제로 말을 한다 — 침묵하는 회가 생기지 않는다.
      expect(exitGateReasons({ takeProfitPct: tp, stopLossPct: sl }).length).toBeGreaterThan(0);
    }
  });

  it('숫자로 안 읽히는 값은 ★null 로 실린다★ — 그 회를 막는다', () => {
    for (const bad of ['.', '-', '1.2.3', '2..5', '1,5', 'ㄴ']) {
      expect(whatGetsSent(bad, '1.5').tp).toBeNull();
      const r = exitPctEntryVerdict({ takeProfitPct: bad, stopLossPct: '1.5' });
      expect(r.kind).toBe('tp_not_number');
      expect(exitPctEntryBlocks({ takeProfitPct: bad, stopLossPct: '1.5' })).toBe(true);
      expect(r.note).toContain('목표 수익률(TP)');
      expect(r.note).toContain('등록 자체가 거부됩니다');
    }
  });

  it('손절률 칸도 같은 갈래로 막는다', () => {
    const r = exitPctEntryVerdict({ takeProfitPct: '2', stopLossPct: '.' });
    expect(r.kind).toBe('sl_not_number');
    expect(whatGetsSent('2', '.').sl).toBeNull();
    expect(r.note).toContain('손절률(SL)');
  });

  it('두 칸 다 숫자가 아니면 한 문단으로 둘 다 말한다', () => {
    const r = exitPctEntryVerdict({ takeProfitPct: '.', stopLossPct: '-' });
    expect(r.kind).toBe('both_not_number');
    expect(r.note).toContain('목표 수익률(TP)');
    expect(r.note).toContain('손절률(SL)');
  });

  it('null·undefined 도 null 로 실리는 갈래다 — 빈 글자를 띄우지 않는다', () => {
    const r = exitPctEntryVerdict({ takeProfitPct: null, stopLossPct: undefined });
    expect(r.ok).toBe(false);
    expect(r.note).toContain('(없음)');
  });

  it('exitPctEntryNote 는 판정의 문장을 그대로 낸다', () => {
    const input = { takeProfitPct: '.', stopLossPct: '1.5' };
    expect(exitPctEntryNote(input)).toBe(exitPctEntryVerdict(input).note);
    expect(exitPctEntryNote({ takeProfitPct: '2', stopLossPct: '1.5' })).toBeNull();
  });
});

describe('등록 폼이 이 앞문을 실제로 부른다', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', '..', 'app', 'scheduled-new.tsx'),
    'utf8',
  );

  it('`exitPctEntryNote` 를 import 하고 등록 직전에 막는다', () => {
    expect(src).toContain("from '../src/lib/exitPctEntry'");
    expect(src).toContain('exitPctEntryNote({');
  });

  it('★두 칸을 여전히 ⟪그대로⟫ 보낸다 — 앞문이 값을 바꾸지 않았다(§178)★', () => {
    expect(src).toContain('take_profit_pct: Number(tpPct)');
    expect(src).toContain('stop_loss_pct: Number(slPct)');
  });
});
