// 폰 익절·손절 게이트 회귀 — ★안 걸리는 손절을 걸린다고 말하지 않는다★
//
// 데스크톱 사본(`alpha-desktop/src/lib/exitGate.test.ts`)과 같은 경우를 본다.
// 파일 대조(`scripts/check_qty_text_parity.py`)는 두 소스가 갈라지지 않았는지를
// 보고, 이 테스트는 **폰 쪽 사본이 실제로 도는지**를 본다.
// 폰에만 있는 것 — 보유선 토글(`app/scheduled-new.tsx` 의 '보유선')이 켜지면
// 엔진이 손절선 대신 그 선으로 끊으므로 손절 0 이 결함이 아니다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  exitGateNotes,
  exitGateReasons,
  exitPreviewMismatchNote,
  exitRunsAsEntered,
  exitSavedGateApplies,
  exitSavedGateNote,
  exitSavedGateReasons,
  exitSavedGateShort,
  exitSavedCutsAtHoldLine,
  exitSavedCutText,
  exitSavedTpText,
  exitSavedTpPct,
  exitSavedTpPctText,
  exitSavedCutPct,
} from './exitGate';

describe('exitGateReasons — 엔진 게이트와 같은 판정', () => {
  it('제대로 넣으면 아무 말도 하지 않는다(폼 기본값 2.0 / 1.5)', () => {
    expect(exitGateReasons({ takeProfitPct: '2.0', stopLossPct: '1.5' })).toEqual([]);
    expect(exitRunsAsEntered({ takeProfitPct: 2, stopLossPct: 1.5 })).toBe(true);
    expect(exitGateNotes({ takeProfitPct: '2.0', stopLossPct: '1.5' })).toEqual([]);
  });

  it("칸을 지우면 둘 다 꺼진 것으로 본다 — Number('')===0", () => {
    expect(exitGateReasons({ takeProfitPct: '', stopLossPct: '' })).toEqual(['tp_off', 'sl_off']);
    expect(exitGateReasons({ takeProfitPct: '   ', stopLossPct: '  ' })).toEqual(['tp_off', 'sl_off']);
  });

  it('0 을 직접 넣어도 같다 — 엔진의 `or 999`', () => {
    expect(exitGateReasons({ takeProfitPct: '0', stopLossPct: 0 })).toEqual(['tp_off', 'sl_off']);
  });

  it('한쪽만 비면 그쪽만 말한다', () => {
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '' })).toEqual(['sl_off']);
    expect(exitGateReasons({ takeProfitPct: '', stopLossPct: '1.5' })).toEqual(['tp_off']);
  });

  it('음수 손절은 꺼지지 않는다 — 엔진이 `-abs()` 로 같은 크기로 돌린다', () => {
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '-1.5' })).toEqual(['sl_negative']);
    expect(exitGateNotes({ takeProfitPct: '2', stopLossPct: '-1.5' })[0]).toContain('꺼지지 않고');
  });

  it('음수 목표는 진입 직후 곧바로 익절된다 — `abs()` 가 없다', () => {
    expect(exitGateReasons({ takeProfitPct: '-2', stopLossPct: '1.5' })).toEqual(['tp_negative']);
    expect(exitGateNotes({ takeProfitPct: '-2', stopLossPct: '1.5' })[0]).toContain('곧바로 익절');
  });

  it('숫자가 아닌 값도 꺼진 것으로 본다', () => {
    expect(exitGateReasons({ takeProfitPct: 'abc', stopLossPct: null })).toEqual(['tp_off', 'sl_off']);
  });
});

describe('보유선 — 폰 폼에만 있는 칸', () => {
  it('보유선이 켜져 있으면 손절 0 은 결함이 아니다(엔진이 그 선으로 끊는다)', () => {
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '', holdLinePct: '10' })).toEqual([]);
    expect(exitGateNotes({ takeProfitPct: '2', stopLossPct: '0', holdLinePct: 10 })).toEqual([]);
  });

  it('보유선이 0·꺼짐이면 그대로 손절이 꺼진 것이다', () => {
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '', holdLinePct: '0' })).toEqual(['sl_off']);
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '', holdLinePct: null })).toEqual(['sl_off']);
  });

  it('보유선은 목표(TP)를 대신하지 않는다 — 익절은 여전히 안 걸린다', () => {
    expect(exitGateReasons({ takeProfitPct: '', stopLossPct: '', holdLinePct: '10' })).toEqual(['tp_off']);
  });

  it('보유선이 켜져 있어도 음수 손절은 그대로 말한다(엔진이 그 값을 안 쓸 뿐)', () => {
    expect(exitGateReasons({ takeProfitPct: '2', stopLossPct: '-1.5', holdLinePct: '10' })).toEqual([
      'sl_negative',
    ]);
  });
});

describe('exitPreviewMismatchNote — 미리보기와 실엔진이 반대로 돈 자리', () => {
  it('제대로 넣었으면 아무 말도 하지 않는다', () => {
    expect(exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5' })).toBeNull();
  });

  it('0 이면 두 곳이 다른 규칙으로 돌았다고 말한다', () => {
    const both = exitPreviewMismatchNote({ takeProfitPct: '', stopLossPct: '' });
    expect(both).toContain('목표 수익률(TP)과 손절률(SL)이');
    expect(both).toContain('등록될 전략의 것이 아닙니다');
    expect(exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '' })).toContain('손절률(SL)이 0');
    expect(exitPreviewMismatchNote({ takeProfitPct: '', stopLossPct: '1.5' })).toContain(
      '목표 수익률(TP)이 0',
    );
  });

  it('음수는 두 곳이 같은 규칙이라 침묵한다(폼 문구가 이미 말한다)', () => {
    expect(exitPreviewMismatchNote({ takeProfitPct: '-2', stopLossPct: '-1.5' })).toBeNull();
  });

  it('★금액·손익을 한 글자도 말하지 않는다★', () => {
    const all = [
      ...exitGateNotes({ takeProfitPct: '', stopLossPct: '' }),
      ...exitGateNotes({ takeProfitPct: '-2', stopLossPct: '-1' }),
      exitPreviewMismatchNote({ takeProfitPct: '', stopLossPct: '' }) ?? '',
    ].join(' ');
    expect(all).not.toMatch(/원|달러|USD|\$|₩|만원/);
  });
});

// 이미 **저장된** 전략 — 폰 목록(`app/(tabs)/scheduled.tsx` 의 매도조건 줄)이
// `SL -0%` 를 '본전에서 끊는다' 처럼 보여주던 자리다. 데스크톱 사본
// (`exitGate.test.ts` 의 같은 describe)과 같은 경우를 본다.
describe('exitSavedGateReasons — 이미 저장된 전략(서버 값)', () => {
  it('제대로 등록한 전략에는 아무 말도 하지 않는다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: 1.5 })).toEqual([]);
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: 1.5 })).toBe(false);
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: 1.5 })).toBeNull();
    expect(exitSavedGateNote({ takeProfitPct: 2, stopLossPct: 1.5 })).toBeNull();
  });

  it('★구버전 서버가 값을 안 내려주면 침묵한다★ 0 인지 모르는 것을 단정하지 않는다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: null, stopLossPct: undefined })).toEqual([]);
    expect(exitSavedGateApplies({ takeProfitPct: undefined, stopLossPct: null })).toBe(false);
    expect(exitSavedGateNote({ takeProfitPct: undefined, stopLossPct: null })).toBeNull();
  });

  it('손절 0 — 목록의 SL -0% 가 안 끊긴다는 사실을 말한다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: 0 })).toEqual(['sl_off']);
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: 0 })).toBe(true);
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: 0 })).toBe(
      '손절률 0 — 손절이 실행되지 않음',
    );
    expect(exitSavedGateNote({ takeProfitPct: 2, stopLossPct: 0 })).toContain(
      '본전에서 끊는다는 뜻이 아닙니다',
    );
  });

  it('목표 0 — 익절이 안 걸린다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 0, stopLossPct: 1.5 })).toEqual(['tp_off']);
  });

  it('둘 다 0 이면 둘 다 말한다 — 서로 다른 칸이라 하나가 다른 하나를 대신하지 못한다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 0, stopLossPct: 0 })).toEqual([
      'tp_off',
      'sl_off',
    ]);
    const note = exitSavedGateNote({ takeProfitPct: 0, stopLossPct: 0 }) as string;
    expect(note).toContain('목표 수익률(TP)이 0');
    expect(note).toContain('손절률(SL)이 0');
  });

  it('★보유선이 켜진 전략은 손절 0 이 결함이 아니다★ 엔진이 그 선으로 끊는다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: 0, holdLinePct: 5 })).toEqual([]);
    // 보유선이 0·null·미전달이면 대체가 아니라 미설정이다 — 그때는 손절 0 을 말한다.
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: 0, holdLinePct: 0 })).toEqual([
      'sl_off',
    ]);
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: 0, holdLinePct: null })).toEqual([
      'sl_off',
    ]);
  });

  it('음수 손절은 "안 돈다" 고 말하지 않는다 — 엔진이 부호를 붙여 같은 크기로 돌린다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: 2, stopLossPct: -1.5 })).toEqual(['sl_negative']);
    const note = exitSavedGateNote({ takeProfitPct: 2, stopLossPct: -1.5 }) as string;
    expect(note).toContain('꺼지지 않습니다');
    expect(note).not.toContain('실행되지 않습니다');
  });

  it('음수 목표는 진입 직후 청산된다고 말한다', () => {
    expect(exitSavedGateReasons({ takeProfitPct: -2, stopLossPct: 1.5 })).toEqual(['tp_negative']);
    expect(exitSavedGateShort({ takeProfitPct: -2, stopLossPct: 1.5 })).toContain('진입 직후');
  });

  it('★금액·손익을 한 글자도 말하지 않는다★', () => {
    const all = [
      exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 0 }),
      exitSavedGateNote({ takeProfitPct: 0, stopLossPct: 0 }),
      exitSavedGateShort({ takeProfitPct: -2, stopLossPct: -1 }),
      exitSavedGateNote({ takeProfitPct: -2, stopLossPct: -1 }),
    ].filter(Boolean) as string[];
    all.forEach((n) => {
      expect(n).not.toMatch(/원|\$|손실금|수익금|전액|깡통/);
    });
  });

  it('폰 목록이 띄우는 문단은 취소·재등록을 가리킨다 — 저장된 전략에는 입력칸이 없다', () => {
    expect(exitSavedGateNote({ takeProfitPct: 0, stopLossPct: 0 })).toContain('취소하고 다시 등록');
  });
});

describe('exitSavedCutText — 목록이 말하는 아래쪽 선이 엔진이 끊는 선과 같은가', () => {
  it('보유선을 안 쓴 전략(대부분)은 지금까지와 한 글자도 다르지 않다', () => {
    expect(exitSavedCutText({ stopLossPct: 1.5 })).toBe('SL -1.5%');
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: null })).toBe('SL -1.5%');
  });

  it('보유선이 켜지면 엔진이 끊는 그 선을 찍는다 — 손절선이 아니다', () => {
    // 엔진: hold_line > 0 이면 stop_loss 는 평가조차 안 한다(`:541-546`).
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: 5 })).toBe('보유선 -5%');
  });

  it('0·음수 보유선은 보유선이 아니다 — 엔진이 손절선으로 되돌아간다', () => {
    expect(exitSavedCutsAtHoldLine({ stopLossPct: 1.5, holdLinePct: 0 })).toBe(false);
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: 0 })).toBe('SL -1.5%');
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: -5 })).toBe('SL -1.5%');
  });

  it('구버전 서버가 손절률을 안 내려주면 몇 %인지 아는 척하지 않는다(§178)', () => {
    expect(exitSavedCutText({ stopLossPct: null })).toBe('SL -?');
    expect(exitSavedCutText({ stopLossPct: undefined })).toBe('SL -?');
  });

  it('손절 0 은 그대로 `SL -0%` 로 남는다 — 값을 몰래 고치지 않고 고지가 따로 말한다', () => {
    expect(exitSavedCutText({ stopLossPct: 0 })).toBe('SL -0%');
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: 0 })).toBe(true);
  });

  it('보유선이 켜진 전략은 손절 0 을 결함이라고 말하지 않는다 — 표기와 고지가 같은 판정이다', () => {
    expect(exitSavedCutText({ stopLossPct: 0, holdLinePct: 5 })).toBe('보유선 -5%');
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: 0, holdLinePct: 5 })).toBe(false);
  });

  it('음수로 저장된 손절도 엔진이 끊는 자리를 그대로 말한다 — `SL --1.5%` 가 아니다', () => {
    // 엔진: `change_pct <= -abs(stop_loss_pct)` — `-1.5` 도 `1.5` 와 같은 자리에서 끊는다.
    expect(exitSavedCutText({ stopLossPct: -1.5 })).toBe('SL -1.5%');
    expect(exitSavedCutText({ stopLossPct: '-1.5' })).toBe('SL -1.5%');
  });

  it('음수로 저장된 보유선도 마찬가지다 — `보유선 --5%` 가 아니다', () => {
    // 보유선은 음수면 엔진이 손절선으로 되돌아가므로, 여기 오는 것은 문자열 음수가
    // 아니라 **양수로 저장된 보유선**이다. 아래는 `abs` 가 양수를 건드리지 않는 확인.
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: 5 })).toBe('보유선 -5%');
    expect(exitSavedCutText({ stopLossPct: 1.5, holdLinePct: '5' })).toBe('보유선 -5%');
  });

  it('음수 손절이라는 사실을 표기가 숨기지 않는다 — 고지가 따로 말한다(§178)', () => {
    expect(exitSavedGateApplies({ takeProfitPct: 2, stopLossPct: -1.5 })).toBe(true);
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: -1.5 })).toContain('음수');
  });

  it('폰·PC 가 같은 크기를 쓴다 — 사본이 갈라지지 않는다', () => {
    expect(exitSavedCutPct({ stopLossPct: -1.5 })).toBe(1.5);
    expect(exitSavedCutPct({ stopLossPct: 1.5, holdLinePct: 5 })).toBe(5);
    expect(exitSavedCutPct({ stopLossPct: null })).toBe(null);
  });

  it('★금액·손익을 한 글자도 말하지 않는다★', () => {
    [
      exitSavedCutText({ stopLossPct: 1.5, holdLinePct: 5 }),
      exitSavedCutText({ stopLossPct: 0 }),
      exitSavedCutText({ stopLossPct: null }),
    ].forEach((t) => expect(t).not.toMatch(/원|\$|손실금|수익금|전액|깡통/));
  });
});

describe('exitSavedTpText — 목록이 말하는 목표 수익률이 엔진이 끊는 자리와 같은가', () => {
  it('제대로 등록한 고객(대부분)은 지금까지와 한 글자도 다르지 않다', () => {
    expect(exitSavedTpText({ takeProfitPct: 2 })).toBe('TP +2%');
    expect(exitSavedTpText({ takeProfitPct: 2.5 })).toBe('TP +2.5%');
  });

  it('음수로 저장된 목표는 `TP +-2%` 가 아니라 `TP -2%` 다 — 부호를 겹쳐 찍지 않는다', () => {
    expect(exitSavedTpText({ takeProfitPct: -2 })).toBe('TP -2%');
    expect(exitSavedTpText({ takeProfitPct: '-2' })).toBe('TP -2%');
  });

  it('★음수 목표에 `abs` 를 씌우지 않는다★ 엔진이 진짜 그 자리에서 끊는다', () => {
    // 엔진: `change_pct >= (take_profit_pct or 999)` — 손절과 달리 `abs` 가 없다.
    // `+2%` 로 찍으면 진입 직후 청산되는 전략을 '+2% 에서 판다' 고 거짓말하게 된다.
    expect(exitSavedTpText({ takeProfitPct: -2 })).not.toBe('TP +2%');
  });

  it('구버전 서버가 목표를 안 내려주면 몇 %인지 아는 척하지 않는다(§178)', () => {
    expect(exitSavedTpText({ takeProfitPct: null })).toBe('TP ?');
    expect(exitSavedTpText({ takeProfitPct: undefined })).toBe('TP ?');
  });

  it('목표 0 은 그대로 `TP +0%` 로 남는다 — 값을 몰래 고치지 않고 고지가 따로 말한다', () => {
    expect(exitSavedTpText({ takeProfitPct: 0 })).toBe('TP +0%');
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 1.5 })).toContain('익절이 실행되지 않음');
  });

  it('음수 목표라는 사실을 표기가 숨기지 않는다 — 고지가 따로 말한다(§178)', () => {
    expect(exitSavedGateApplies({ takeProfitPct: -2, stopLossPct: 1.5 })).toBe(true);
    expect(exitSavedGateShort({ takeProfitPct: -2, stopLossPct: 1.5 })).toContain('진입 직후');
  });

  it('★금액·손익을 한 글자도 말하지 않는다★', () => {
    ;[
      exitSavedTpText({ takeProfitPct: 2 }),
      exitSavedTpText({ takeProfitPct: -2 }),
      exitSavedTpText({ takeProfitPct: null }),
    ].forEach((t) => expect(t).not.toMatch(/원|\$|손실금|수익금|전액|깡통/))
  });
});

describe('exitSavedTpPctText — 머리말 없이 크기만 찍는 네 화면(전략 운용 목록·전략 패널·마켓 상세·공유 모달)', () => {
  it('제대로 등록한 고객(대부분)은 지금까지와 한 글자도 다르지 않다', () => {
    expect(exitSavedTpPctText({ takeProfitPct: 2 })).toBe('+2%');
    expect(exitSavedTpPctText({ takeProfitPct: 2.5 })).toBe('+2.5%');
    expect(exitSavedTpPctText({ takeProfitPct: '2' })).toBe('+2%');
  });

  it('음수로 저장된 목표를 `+-2%` 로 겹쳐 찍지 않는다 — 네 화면이 이걸 찍고 있었다', () => {
    expect(exitSavedTpPctText({ takeProfitPct: -2 })).toBe('-2%');
    expect(exitSavedTpPctText({ takeProfitPct: '-2' })).toBe('-2%');
    expect(exitSavedTpPctText({ takeProfitPct: -2 })).not.toContain('+-');
  });

  it('★아래쪽 선과 달리 `abs` 를 씌우지 않는다★ 엔진의 익절에는 `abs` 가 없다', () => {
    // `scheduled_strategy_engine.py:536` — `change_pct >= (take_profit_pct or 999)`.
    // 음수 목표는 진입 직후 참이라 진짜로 곧바로 청산된다.
    expect(exitSavedTpPctText({ takeProfitPct: -2 })).not.toBe('+2%');
    // 같은 값에서 아래쪽 선은 `abs` 다 — 두 함수가 서로 다른 규칙이라는 것을 못박는다.
    expect(exitSavedCutPct({ stopLossPct: -2 })).toBe(2);
  });

  it('구버전 서버가 목표를 안 내려주면 몇 %인지 아는 척하지 않는다(§178)', () => {
    expect(exitSavedTpPct({ takeProfitPct: null })).toBe(null);
    expect(exitSavedTpPctText({ takeProfitPct: null })).toBe('?%');
    expect(exitSavedTpPctText({ takeProfitPct: undefined })).toBe('?%');
  });

  it('목표 0 은 그대로 `+0%` 다 — 값을 몰래 고치지 않는다(고지가 따로 말한다)', () => {
    expect(exitSavedTpPctText({ takeProfitPct: 0 })).toBe('+0%');
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 1.5 })).toContain('익절이 실행되지 않음');
  });

  it('머리말 붙은 표기와 같은 숫자를 말한다 — 목록과 네 화면이 갈라지지 않는다', () => {
    ;[2, 2.5, -2, 0].forEach((tp) => {
      expect(exitSavedTpText({ takeProfitPct: tp })).toBe(`TP ${exitSavedTpPctText({ takeProfitPct: tp })}`);
    });
  });

  it('★금액·손익을 한 글자도 말하지 않는다★', () => {
    ;[
      exitSavedTpPctText({ takeProfitPct: 2 }),
      exitSavedTpPctText({ takeProfitPct: -2 }),
      exitSavedTpPctText({ takeProfitPct: null }),
    ].forEach((t) => expect(t).not.toMatch(/원|\$|손실금|수익금|전액|깡통/));
  });
});

describe('자동보유선이 켜진 전략 — ⟪목표⟫ 쪽은 침묵하고 ⟪손절⟫ 쪽은 그대로 센다', () => {
  //: 엔진은 `auto_hold_enabled` 가지 끝에서 `return` 으로 정규 매도 로직을 통째로
  //:   건너뛴다(`app/engine/scheduled_strategy_engine.py:4820`) ⇒ `take_profit` 문이
  //:   한 번도 불리지 않는다. 같은 가지 안의 급락 안전장치(`:4815`)는 `stop_loss_pct`
  //:   를 `-abs()` 로 그대로 쓴다 ⇒ 손절 쪽 사실은 바뀌지 않는다.
  //: ★PC 사본과 같은 경우를 본다★ `alpha-desktop/src/lib/exitSavedGateWiring.test.ts`.
  it('음수 목표에 「곧바로 익절 청산됨」 을 적지 않는다 — 그 전략에는 거짓이다', () => {
    expect(exitSavedGateShort({ takeProfitPct: -5, stopLossPct: 1.5, autoHoldEnabled: true })).toBeNull();
    expect(exitSavedGateApplies({ takeProfitPct: -5, stopLossPct: 1.5, autoHoldEnabled: true })).toBe(false);
  });

  it('목표 0 에도 「0보다 크게 다시 등록하라」 를 적지 않는다 — 크게 넣어도 안 돈다', () => {
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 1.5, autoHoldEnabled: true })).toBeNull();
    expect(exitSavedGateNote({ takeProfitPct: 0, stopLossPct: 1.5, autoHoldEnabled: true })).toBeNull();
  });

  it('손절 0·음수는 ★그대로★ 말한다 — 급락 안전장치가 같은 값을 쓴다', () => {
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: 0, autoHoldEnabled: true }))
      .toBe('손절률 0 — 손절이 실행되지 않음');
    expect(exitSavedGateShort({ takeProfitPct: 2, stopLossPct: -1.5, autoHoldEnabled: true }))
      .toBe('손절률이 음수 — 꺼지지 않고 같은 크기로 손절됨');
    expect(exitSavedGateShort({ takeProfitPct: 0, stopLossPct: 0, autoHoldEnabled: true }))
      .toBe('손절률 0 — 손절이 실행되지 않음');
  });

  it('자동보유선이 꺼졌거나 값이 없으면 ★종전과 한 글자도 다르지 않다★', () => {
    ;([false, null, undefined] as const).forEach((v) => {
      expect(exitSavedGateShort({ takeProfitPct: -5, stopLossPct: 1.5, autoHoldEnabled: v }))
        .toBe('목표 수익률이 음수 — 진입 직후 곧바로 익절 청산됨');
    });
    //: `true` ★그 값일 때만★ 센다 — `1`·`'true'` 는 켜진 것으로 세지 않는다(§178).
    expect(exitSavedGateShort({
      takeProfitPct: -5, stopLossPct: 1.5, autoHoldEnabled: 1 as unknown as boolean,
    })).toBe('목표 수익률이 음수 — 진입 직후 곧바로 익절 청산됨');
  });

  it('예약매매 카드가 그 칸을 ★고지 호출의 인자 안★ 에 넘긴다 — 배선', () => {
    const src = readFileSync(resolve(__dirname, '../../app/(tabs)/scheduled.tsx'), 'utf-8');
    const calls = src.match(/exitSavedGate(?:Applies|Note)\(\{[^}]*\}/g) ?? [];
    expect(calls.length).toBe(2);
    for (const c of calls) expect(c).toMatch(/autoHoldEnabled: s\.auto_hold_enabled/);
  });
});

describe('등록 폼 — 자동보유선을 켠 채 넣은 목표는 말하지 않는다(손절은 그대로 말한다)', () => {
  //: ★왜★ 엔진은 `auto_hold_enabled` 가지 끝에서 `return` 으로 정규 매도 로직을
  //:   통째로 건너뛴다(`scheduled_strategy_engine.py:4820`) ⇒ `take_profit` 문이
  //:   한 번도 불리지 않는다. 그 전략에 「0보다 크게 입력하세요」는 ★안 통하는 길★
  //:   이고 「곧바로 익절 청산됩니다」는 ★일어날 수 없는 일★ 이다.
  //:   같은 가지 안의 급락 안전장치(`:4815`)는 `stop_loss_pct` 를 `-abs()` 로 그대로
  //:   쓴다 ⇒ 손절 쪽 두 마디는 그 전략에도 참이다.
  //: ★PC 사본과 같은 경우를 본다★ `alpha-desktop/src/lib/exitGate.test.ts`.
  it('목표 0·음수에 폼 문구를 적지 않는다', () => {
    expect(exitGateNotes({ takeProfitPct: '0', stopLossPct: '1.5', autoHoldEnabled: true })).toEqual([]);
    expect(exitGateNotes({ takeProfitPct: '', stopLossPct: '1.5', autoHoldEnabled: true })).toEqual([]);
    expect(exitGateNotes({ takeProfitPct: '-2', stopLossPct: '1.5', autoHoldEnabled: true })).toEqual([]);
  });

  it('손절 0·음수는 ★그대로★ 말한다 — 급락 안전장치가 같은 값을 쓴다', () => {
    const off = exitGateNotes({ takeProfitPct: '0', stopLossPct: '0', autoHoldEnabled: true });
    expect(off).toHaveLength(1);
    expect(off[0]).toContain('손절률(SL)이 0');
    const neg = exitGateNotes({ takeProfitPct: '-2', stopLossPct: '-1.5', autoHoldEnabled: true });
    expect(neg).toHaveLength(1);
    expect(neg[0]).toContain('꺼지지 않고');
  });

  it('자동보유선이 꺼졌거나 값이 없으면 ★종전과 한 글자도 다르지 않다★', () => {
    ;([false, null, undefined] as const).forEach((v) => {
      const notes = exitGateNotes({ takeProfitPct: '-2', stopLossPct: '1.5', autoHoldEnabled: v });
      expect(notes).toHaveLength(1);
      expect(notes[0]).toContain('곧바로 익절 청산됩니다');
    });
    //: `true` ★그 값일 때만★ 센다 — `1`·`'true'` 는 켜진 것으로 세지 않는다(§178).
    expect(
      exitGateNotes({ takeProfitPct: '-2', stopLossPct: '1.5', autoHoldEnabled: 1 as unknown as boolean })[0],
    ).toContain('곧바로 익절 청산됩니다');
  });

  it('★판정(`exitGateReasons`)은 안 바뀐다★ — 고치는 것은 ⟪문구⟫ 뿐이다', () => {
    expect(exitGateReasons({ takeProfitPct: '0', stopLossPct: '1.5', autoHoldEnabled: true })).toEqual([
      'tp_off',
    ]);
    expect(exitRunsAsEntered({ takeProfitPct: '0', stopLossPct: '1.5', autoHoldEnabled: true })).toBe(false);
  });

  it('등록 폼이 그 칸을 ★고지 호출의 인자 안★ 에 넘긴다 — 배선', () => {
    //: ★눈먼 셈을 피한다★ 파일 전역 `toContain` 이 아니라 호출 인자 안을 본다 —
    //:   같은 화면이 `exitPreviewMismatchNote` 도 부르는데 그쪽도 ★이제는 넘긴다★
    //:   (미리보기 엔진이 자동보유선을 아예 모르기 때문 — 아래 describe 가 왜인지 적는다).
    const src = readFileSync(resolve(__dirname, '../../app/scheduled-new.tsx'), 'utf-8');
    const notes = src.match(/exitGateNotes\(\{[^}]*\}/g) ?? [];
    expect(notes.length).toBe(1);
    expect(notes[0]).toMatch(/autoHoldEnabled,/);
    const preview = src.match(/exitPreviewMismatchNote\(\{[^}]*\}/g) ?? [];
    expect(preview.length).toBe(1);
    expect(preview[0]).toMatch(/autoHoldEnabled,/);
  });
});

describe('exitPreviewMismatchNote — 자동보유선을 켠 회는 ★값이 무엇이든★ 먼저 말한다', () => {
  //: `scheduled_preview.py` 는 `auto_hold` grep ★0건★ 이고 폰이 보내는 payload 에도
  //:   `auto_hold_*` 가 ★0개★ 다 — 미리보기는 그 전략을 ⟪끈 것⟫ 으로 치고 돌린다.
  //:   그래서 0 판정과 달리 ⟪제대로 넣은 값⟫ 에도 뜬다.
  it('폼 기본값(목표 2.0 · 손절 1.5)에도 뜬다 — 종전에는 이 자리가 ★침묵★ 이었다', () => {
    const note = exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', autoHoldEnabled: true });
    expect(note).toContain('자동보유선');
    expect(note).toContain('계단식 부분매도');
    expect(note).toContain('등록될 전략의 것이 아닙니다');
  });

  it('0 판정보다 ★앞에 선다★ — 한 줄만 낸다(두 벌의 말이 되지 않게)', () => {
    const note = exitPreviewMismatchNote({ takeProfitPct: '0', stopLossPct: '1.5', autoHoldEnabled: true });
    expect(note).toContain('자동보유선');
    //: 0 쪽 문구와 ⟪섞여 두 벌⟫ 이 되지 않는다 — 결론은 같고 손절 0 은 폼 문구가 말한다.
    expect(note).not.toContain("'진입 직후 곧바로 충족'");
  });

  it('자동보유선이 꺼졌거나 값이 없으면 ★종전과 한 글자도 다르지 않다★', () => {
    ;([false, null, undefined] as const).forEach((v) => {
      expect(
        exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', autoHoldEnabled: v }),
      ).toBeNull();
      expect(
        exitPreviewMismatchNote({ takeProfitPct: '0', stopLossPct: '1.5', autoHoldEnabled: v }),
      ).toContain('목표 수익률(TP)이');
    });
    //: `true` ★그 값일 때만★ 센다 — `1` 은 켜진 것으로 세지 않는다(§178).
    expect(
      exitPreviewMismatchNote({
        takeProfitPct: '2',
        stopLossPct: '1.5',
        autoHoldEnabled: 1 as unknown as boolean,
      }),
    ).toBeNull();
  });
});

describe('exitPreviewMismatchNote — 보유선·절반익절을 켠 회도 ★값이 무엇이든★ 먼저 말한다', () => {
  //: `scheduled_preview.py` 는 `hold_line`·`half_sell` grep ★각 0건★ 이다 —
  //:   미리보기는 둘을 ⟪끈 것⟫ 으로 치고 ⟪전량 한 번에 청산⟫ 으로 돌린다.
  it('보유선을 켜면 폼 기본값(목표 2.0 · 손절 1.5)에도 뜬다', () => {
    const note = exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', holdLinePct: '10' });
    expect(note).toContain('보유선을');
    expect(note).toContain('손절률은 한 번도 평가하지 않습니다');
    expect(note).toContain('등록될 전략의 것이 아닙니다');
  });

  it('절반익절을 켜면 ★전량 한 번에 청산이 아니다★ 를 말한다', () => {
    const note = exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', halfSellPct: '1.0' });
    expect(note).toContain('절반익절을');
    expect(note).toContain('먼저 절반만 팔고');
    expect(note).not.toContain('보유선');
  });

  it('둘 다 켜면 ★한 줄에★ 둘 다 담는다', () => {
    const note = exitPreviewMismatchNote({
      takeProfitPct: '2', stopLossPct: '1.5', holdLinePct: '10', halfSellPct: '1.0',
    }) as string;
    expect(note).toContain('보유선과 절반익절을');
    expect(note).toContain('둘 다 아예 모릅니다');
    expect(note).toContain('먼저 절반만 팔고');
  });

  it('★보유선이 손절 0 의 고지를 지우지 않는다★ — 종전에는 이 회가 ⟪무음⟫ 이 될 뻔했다', () => {
    //: `exitGateReasons` 는 보유선이 켜지면 `sl_off` 를 내지 않는다. 그 값을 그대로
    //:   0 판정에 흘리면 손절 빈칸 + 보유선 회가 아무 말도 없는 회가 된다.
    const note = exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '', holdLinePct: '10' });
    expect(note).toContain('보유선을');
    expect(note).toContain('등록될 전략의 것이 아닙니다');
  });

  it('자동보유선을 켠 회에는 ★그 한 줄만★ 낸다 — 엔진이 보유선·절반익절을 평가하지 않는다', () => {
    const note = exitPreviewMismatchNote({
      takeProfitPct: '2', stopLossPct: '1.5', holdLinePct: '10', halfSellPct: '1.0', autoHoldEnabled: true,
    }) as string;
    expect(note).toContain('자동보유선');
    expect(note).not.toContain('먼저 절반만 팔고');
  });

  it('폰 등록 폼이 ★켠 값만★ 고지 호출의 인자 안에 넘긴다 — 배선', () => {
    //: ★눈먼 셈을 피한다★ 파일 전역이 아니라 호출 인자 안을 본다. 토글이 꺼졌으면
    //:   `null` 이 가고(종전 그대로 침묵), 켜졌을 때만 그 값이 간다.
    const src = readFileSync(resolve(__dirname, '../../app/scheduled-new.tsx'), 'utf-8');
    const preview = src.match(/exitPreviewMismatchNote\(\{[^}]*\}/g) ?? [];
    expect(preview.length).toBe(1);
    expect(preview[0]).toMatch(/holdLinePct: holdLineEnabled \? holdLinePct : null,/);
    expect(preview[0]).toMatch(/halfSellPct: halfSellEnabled \? halfSellPct : null,/);
  });

  it('끄거나 0·빈칸이면 ★종전과 한 글자도 다르지 않다★', () => {
    ;[null, undefined, '', '0'].forEach((v) => {
      expect(
        exitPreviewMismatchNote({ takeProfitPct: '2', stopLossPct: '1.5', holdLinePct: v, halfSellPct: v }),
      ).toBeNull();
      expect(
        exitPreviewMismatchNote({ takeProfitPct: '0', stopLossPct: '1.5', holdLinePct: v, halfSellPct: v }),
      ).toContain('목표 수익률(TP)이');
    });
  });
});
