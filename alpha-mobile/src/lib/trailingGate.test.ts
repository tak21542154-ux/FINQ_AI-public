// 폰 트레일링 게이트 회귀 — ★안 도는 보호장치를 도는 것처럼 말하지 않는다★
//
// 데스크톱 사본(`alpha-desktop/src/lib/trailingGate.test.ts`)과 같은 경우를 본다.
// 파일 대조(`scripts/check_qty_text_parity.py`)는 두 소스가 갈라지지 않았는지를
// 보고, 이 테스트는 **폰 쪽 사본이 실제로 도는지**를 본다.
import { describe, expect, it } from 'vitest';
import {
  trailingGateNote, trailingGateReason, trailingSavedGateApplies,
  trailingSavedGateNote, trailingSavedGateReason, trailingTemplateSpecValue,
} from './trailingGate';

describe('trailingGateReason — 등록 폼', () => {
  it('스위치가 꺼져 있으면 판정하지 않는다', () => {
    expect(trailingGateReason({ enabled: false, armPct: '0', distancePct: '' })).toBeNull();
  });

  it('둘 다 0 초과면 정상 — 화면이 한 글자도 안 바뀐다', () => {
    expect(trailingGateReason({ enabled: true, armPct: '0.5', distancePct: '0.3' })).toBeNull();
    expect(trailingGateNote({ enabled: true, armPct: '0.5', distancePct: '0.3' })).toBeNull();
  });

  it("빈칸은 0 과 같다 — Number('')===0 이라 엔진 게이트에서 꺼진다", () => {
    expect(trailingGateReason({ enabled: true, armPct: '', distancePct: '0.3' })).toBe('off');
    expect(trailingGateReason({ enabled: true, armPct: '0.5', distancePct: '   ' })).toBe('off');
    expect(trailingGateReason({ enabled: true, armPct: '0', distancePct: '0.3' })).toBe('off');
  });

  it('거리가 음수면 거꾸로 돈다(꺼지는 것이 아니다)', () => {
    expect(trailingGateReason({ enabled: true, armPct: '0.5', distancePct: '-0.3' })).toBe('inverted_distance');
    expect(trailingGateNote({ enabled: true, armPct: '0.5', distancePct: '-0.3' })).toContain('거꾸로');
  });

  it('발동이 음수면 진입 직후부터 발동한다', () => {
    expect(trailingGateReason({ enabled: true, armPct: '-0.5', distancePct: '0.3' })).toBe('negative_arm');
    expect(trailingGateNote({ enabled: true, armPct: '-0.5', distancePct: '0.3' })).toContain('진입 직후');
  });

  it('숫자가 아니면 꺼진 것으로 본다', () => {
    expect(trailingGateReason({ enabled: true, armPct: 'abc', distancePct: '0.3' })).toBe('off');
  });
});

describe('trailingTemplateSpecValue — 전략마켓 상세 행', () => {
  it('트레일링을 안 쓰는 템플릿은 행 자체가 없다', () => {
    expect(trailingTemplateSpecValue({ armPct: null, distancePct: null })).toBeNull();
    expect(trailingTemplateSpecValue({})).toBeNull();
  });

  it('제대로 만든 템플릿의 문구는 예전 그대로다', () => {
    expect(trailingTemplateSpecValue({ armPct: 5, distancePct: 1.5 }))
      .toBe('+5% 도달 후 고점 대비 -1.5%');
  });

  it('발동 0 인 템플릿을 도는 것처럼 팔지 않는다', () => {
    const v = trailingTemplateSpecValue({ armPct: 0, distancePct: 0.3 });
    expect(v).toContain('실행 안 됨');
    expect(v).not.toContain('+0% 도달');
  });

  it('한쪽만 저장된 템플릿도 행을 띄운다 — 그때도 안 돈다', () => {
    expect(trailingTemplateSpecValue({ armPct: 5, distancePct: null })).toContain('실행 안 됨');
    expect(trailingTemplateSpecValue({ armPct: null, distancePct: 1 })).toContain('실행 안 됨');
  });

  it("거리가 음수인 템플릿을 '--1%' 로 찍지 않는다", () => {
    const v = trailingTemplateSpecValue({ armPct: 5, distancePct: -1 });
    expect(v).toContain('거꾸로');
    expect(v).not.toContain('--1');
  });

  it('발동이 음수인 템플릿은 고점 대비 손절이라고 말한다', () => {
    expect(trailingTemplateSpecValue({ armPct: -2, distancePct: 1 })).toContain('진입 직후');
  });

  it('★금액·손익을 한 글자도 말하지 않는다★(§178)', () => {
    const cases: Array<[number | null, number | null]> = [
      [0, 0.3], [5, null], [null, 1], [5, -1], [-2, 1], [5, 1.5],
    ];
    for (const [armPct, distancePct] of cases) {
      const v = trailingTemplateSpecValue({ armPct, distancePct }) ?? '';
      for (const banned of ['원', '수익금', '손실', '이익', '벌', 'USDT']) {
        expect(v).not.toContain(banned);
      }
    }
  });
});

// ── 이미 저장된 전략 (예약매매 목록) ─────────────────────────────────────────
// 데스크톱 `trailingSavedGateNote` 와 같은 경우를 본다 — 같은 전략을 PC 와 폰으로
// 보는 고객이 서로 다른 말을 들으면 어느 하나가 거짓이다.

describe('trailingSavedGateReason — 저장된 전략', () => {
  it('둘 다 null 이면 고객이 트레일링을 안 쓰기로 한 것이다 — 결함이 아니다', () => {
    expect(trailingSavedGateReason({ armPct: null, distancePct: null })).toBeNull();
    expect(trailingSavedGateApplies({ armPct: null, distancePct: null })).toBe(false);
    expect(trailingSavedGateNote({})).toBeNull();
  });

  it('제대로 저장된 전략의 화면은 한 글자도 안 바뀐다', () => {
    expect(trailingSavedGateReason({ armPct: 0.5, distancePct: 0.3 })).toBeNull();
    expect(trailingSavedGateApplies({ armPct: 0.5, distancePct: 0.3 })).toBe(false);
    expect(trailingSavedGateNote({ armPct: 0.5, distancePct: 0.3 })).toBeNull();
  });

  it('발동이 0 이어도 목록이 침묵하지 않는다 — 이 회차가 고친 것', () => {
    expect(trailingSavedGateApplies({ armPct: 0, distancePct: 0.3 })).toBe(true);
    expect(trailingSavedGateReason({ armPct: 0, distancePct: 0.3 })).toBe('off');
    expect(trailingSavedGateReason({ armPct: 0.5, distancePct: 0 })).toBe('off');
  });

  it('한쪽만 저장돼 있어도 켜려던 것으로 보고 꺼졌다고 말한다', () => {
    expect(trailingSavedGateReason({ armPct: 0.5, distancePct: null })).toBe('off');
    expect(trailingSavedGateReason({ armPct: null, distancePct: 0.3 })).toBe('off');
  });

  it('음수는 꺼지는 것이 아니라 거꾸로 돈다 — 판정은 등록 폼과 같다', () => {
    expect(trailingSavedGateReason({ armPct: 0.5, distancePct: -0.3 })).toBe('inverted_distance');
    expect(trailingSavedGateReason({ armPct: -0.5, distancePct: 0.3 })).toBe('negative_arm');
    expect(trailingSavedGateApplies({ armPct: 0.5, distancePct: -0.3 })).toBe(true);
  });
});

describe('trailingSavedGateNote — 목록 문구', () => {
  const bad = [
    { armPct: 0, distancePct: 0.3 },
    { armPct: 0.5, distancePct: -0.3 },
    { armPct: -0.5, distancePct: 0.3 },
  ];

  it('입력칸이 없는 화면이므로 취소·재등록을 가리킨다', () => {
    for (const s of bad) {
      const note = trailingSavedGateNote(s)!;
      expect(note).toContain('취소');
      expect(note).toContain('다시 등록');
      // 등록 폼 문구(`입력하세요`)가 여기 새어 나오면 안 된다 — 칸이 없다.
      expect(note).not.toContain('입력하세요');
    }
  });

  it('★금액·손익을 한 글자도 말하지 않는다★ 1회 투입이 계약 수·잔고 비율일 수 있다(§178)', () => {
    for (const s of bad) {
      expect(trailingSavedGateNote(s)!).not.toMatch(/원|\$|손실|수익금/);
    }
  });

  it('세 경우가 서로 다른 말을 한다 — 무엇이 잘못됐는지 구분된다', () => {
    expect(new Set(bad.map((s) => trailingSavedGateNote(s)!)).size).toBe(3);
  });

  it('꺼진 경우는 익절·손절만 남는다는 사실을 적는다', () => {
    expect(trailingSavedGateNote({ armPct: 0, distancePct: 0.3 })!).toContain('익절·손절');
  });

  it('등록 폼 문구와 다른 문장이다 — 폼은 칸을 고치라 하고 목록은 재등록을 가리킨다', () => {
    const form = trailingGateNote({ enabled: true, armPct: '0', distancePct: '0.3' })!;
    const saved = trailingSavedGateNote({ armPct: 0, distancePct: 0.3 })!;
    expect(saved).not.toBe(form);
  });

  /**
   * ★자동보유선을 켠 전략엔 한 글자도 적지 않는다 (2026-10-03 · 조각 ㈡)★
   * 엔진은 그 가지 끝에서 `return` 으로 정규 매도 로직을 통째로 건너뛴다
   * (`scheduled_strategy_engine.py:4684`) ⇒ `_check_exit_condition:796` 의 트레일링
   * 문이 **한 번도 불리지 않으므로** 「발동하는 순간 곧바로 청산됩니다」 는 그
   * 전략에 ★거짓★ 이다. 서버 그물(`scheduled_inverted_trailing_reason` 첫 줄)·PC
   * 사본과 ★같은 잣대★ 다 — 세 자리가 다른 말을 하면 어느 하나는 거짓이다.
   */
  it('자동보유선을 켠 전략은 침묵한다 — 엔진이 트레일링 문을 한 번도 안 읽는다', () => {
    for (const g of bad) {
      expect(trailingSavedGateApplies({ ...g, autoHoldEnabled: true })).toBe(false);
      expect(trailingSavedGateNote({ ...g, autoHoldEnabled: true })).toBeNull();
      // ★끄거나 안 준 회는 종전 그대로★ 한 글자도 바뀌지 않는다.
      expect(trailingSavedGateApplies({ ...g, autoHoldEnabled: false })).toBe(true);
      expect(trailingSavedGateApplies(g)).toBe(true);
    }
  });

  it('구버전 서버가 자동보유선 값을 안 주면 종전 잣대로 센다 — 서버 기본값도 `False` 다', () => {
    expect(trailingSavedGateApplies({ armPct: 0, distancePct: 0.3, autoHoldEnabled: undefined })).toBe(true);
    expect(trailingSavedGateApplies({ armPct: 0, distancePct: 0.3, autoHoldEnabled: null })).toBe(true);
  });

  it('자동보유선을 켜도 제대로 등록한 전략은 종전 그대로 침묵한다', () => {
    expect(trailingSavedGateApplies({ armPct: 0.5, distancePct: 0.3, autoHoldEnabled: true })).toBe(false);
  });
});
