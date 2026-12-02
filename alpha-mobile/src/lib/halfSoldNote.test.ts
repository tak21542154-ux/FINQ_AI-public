import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { halfSellArmedNote, halfSoldEntryQtyNote } from './halfSoldNote';

/** 절반매도가 이미 한 번 나간 보유 중 전략 — 카드가 「체결 50 @ 10,000」 을 찍는 회. */
const sold = { halfSold: true, halfSellPct: 2, status: 'entered', qty: 50, qtyLabel: '체결' };

describe('halfSoldEntryQtyNote — 켜지는 조건', () => {
  it('절반매도가 나간 보유 중 전략에만 적는다', () => {
    const note = halfSoldEntryQtyNote(sold);
    expect(note).toContain('지금 남은 보유');
    expect(note).toContain('덜 사진 것이 아닙니다');
  });

  it('★`true` 그 값일 때만 센다★ 멀쩡한 체결 기록을 의심하게 만들지 않는다(§178)', () => {
    expect(halfSoldEntryQtyNote({ ...sold, halfSold: false })).toBeNull();
    // 구버전 서버는 칸을 안 준다 — 0픽셀이어야 한다.
    expect(halfSoldEntryQtyNote({ ...sold, halfSold: undefined })).toBeNull();
    expect(halfSoldEntryQtyNote({ ...sold, halfSold: null })).toBeNull();
    // 참 같은 값을 켜진 것으로 세지 않는다.
    expect(halfSoldEntryQtyNote({ ...sold, halfSold: 1 as unknown as boolean })).toBeNull();
    expect(halfSoldEntryQtyNote({ ...sold, halfSold: 'true' as unknown as boolean })).toBeNull();
  });

  it('보유가 남은 갈래에만 적는다 — 끝난 전략에 지금 일처럼 적지 않는다', () => {
    for (const status of ['entered', 'exiting', 'paused']) {
      expect(halfSoldEntryQtyNote({ ...sold, status })).not.toBeNull();
    }
    for (const status of ['pending_entry', 'entering', 'exited', 'expired', 'cancelled', '', 'zzz']) {
      expect(halfSoldEntryQtyNote({ ...sold, status })).toBeNull();
    }
    expect(halfSoldEntryQtyNote({ ...sold, status: undefined })).toBeNull();
    expect(halfSoldEntryQtyNote({ ...sold, status: '  entered  ' })).not.toBeNull();
  });

  it('★화면이 수를 안 찍는 회엔 바로잡을 거짓말이 없다★', () => {
    expect(halfSoldEntryQtyNote({ ...sold, qty: 0 })).toBeNull();
    expect(halfSoldEntryQtyNote({ ...sold, qty: -1 })).toBeNull();
    expect(halfSoldEntryQtyNote({ ...sold, qty: null })).toBeNull();
    expect(halfSoldEntryQtyNote({ ...sold, qty: undefined })).toBeNull();
    expect(halfSoldEntryQtyNote({ ...sold, qty: NaN })).toBeNull();
    // 소수 계약(선물·코인)도 찍히는 수다.
    expect(halfSoldEntryQtyNote({ ...sold, qty: 0.5 })).not.toBeNull();
  });
});

describe('halfSoldEntryQtyNote — 가리키는 글자·지어내지 않는 수', () => {
  it('넘긴 칸 이름을 그대로 가리킨다 — 폰 카드는 「체결」·「접수」 다', () => {
    expect(halfSoldEntryQtyNote({ ...sold, qtyLabel: '체결' })).toContain('「체결」 의 수');
    expect(halfSoldEntryQtyNote({ ...sold, qtyLabel: '접수' })).toContain('「접수」 의 수');
  });

  it('칸 이름을 안 넘기면 「위 수」 로 적는다 — 없는 글자를 가리키지 않는다', () => {
    expect(halfSoldEntryQtyNote({ ...sold, qtyLabel: null })).toContain('위 수는');
    expect(halfSoldEntryQtyNote({ ...sold, qtyLabel: '  ' })).toContain('위 수는');
    const { qtyLabel: _drop, ...noLabel } = sold;
    expect(halfSoldEntryQtyNote(noLabel)).toContain('위 수는');
  });

  it('트리거로 저장된 수를 읽을 수 있는 회에만 괄호를 붙인다', () => {
    expect(halfSoldEntryQtyNote(sold)).toContain('절반매도(2%)가');
    for (const halfSellPct of [0, -1, null, undefined, NaN]) {
      const note = halfSoldEntryQtyNote({ ...sold, halfSellPct });
      expect(note).toContain('절반매도가 이번 회차에');
      // ★없는 수를 짓지 않는다★ 괄호 자체는 「(덜 사진 것이 아닙니다)」 때문에 남는다 —
      //   「절반매도(」 가 0건이어야 한다.
      expect(note).not.toContain('절반매도(');
    }
  });

  it('★까닭을 단정하는 낱말을 쓰지 않는다★ 증권사·오류·지연·실패 0글자', () => {
    const note = halfSoldEntryQtyNote(sold) ?? '';
    for (const word of ['증권사', '오류', '지연', '실패', '거절']) {
      expect(note).not.toContain(word);
    }
  });

  it('★금지표현 0건★ 자동매매·수익 보장·원금 보장·일임', () => {
    const note = halfSoldEntryQtyNote(sold) ?? '';
    for (const word of ['자동매매', '수익 보장', '원금 보장', '일임']) {
      expect(note).not.toContain(word);
    }
  });

  it('★PC 한 벌과 글자가 같다★ 두 벌로 갈리면 이 시험이 깨진다', () => {
    const pc = fs.readFileSync(
      path.join(__dirname, '..', '..', '..', 'alpha-desktop', 'src', 'lib', 'halfSoldNote.ts'),
      'utf8',
    );
    const note = halfSoldEntryQtyNote({ ...sold, qtyLabel: null }) ?? '';
    // 문장을 만드는 조각들이 PC 원본에 글자까지 그대로 있다.
    expect(pc).toContain('는 ⟪지금 남은 보유⟫ 입니다 — 절반매도');
    expect(pc).toContain('진입 때 체결된 수보다 줄어 있습니다(덜 사진 것이 아닙니다). ');
    expect(pc).toContain('가격은 진입 때 그대로입니다.');
    expect(note).toContain('는 ⟪지금 남은 보유⟫ 입니다 — 절반매도');
    expect(note.endsWith('가격은 진입 때 그대로입니다.')).toBe(true);
  });
});

describe('배선 — 폰 예약매매 카드가 실제로 그 한 벌을 부른다', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', '..', 'app', '(tabs)', 'scheduled.tsx'),
    'utf8',
  );

  it('카드가 halfSoldNote 를 import 하고 호출한다', () => {
    expect(src).toContain("from '../../src/lib/halfSoldNote'");
    expect(src).toContain('halfSoldEntryQtyNote({');
  });

  it('서버가 내려주는 칸을 그대로 넘긴다 — 화면에서 짓지 않는다', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({');
    expect(at).toBeGreaterThan(-1);
    const call = src.slice(at, at + 500);
    expect(call).toContain('halfSold: s.half_sold');
    expect(call).toContain('halfSellPct: s.half_sell_pct');
    expect(call).toContain('status: s.status');
    expect(call).toContain('qty: s.entry_fill_qty');
  });

  it('★화면에 실제로 찍힌 칸 이름만 가리킨다★ 「체결」·「접수」 둘 다 바로 위에 선다', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({');
    const call = src.slice(at, at + 500);
    //: ★2026-10-09(조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜᵖʰⁿ) — 그 갈래가 ⟪둘⟫ 이 됐다★ 「접수」 와
    //:   ⟪체결은 알고 가격만 모른다⟫ 를 가르게 되면서 칸 이름을 `entryFillLabelText`
    //:   한 벌이 고른다 — 화면의 칸 이름도 **같은 함수**가 찍으므로 여전히
    //:   ⟪바로 위에 선 글자⟫ 다(두 벌로 갈릴 수 없다).
    expect(call).toContain(
      'qtyLabel: entryFillLabelText(s.entry_fill_confirmed, s.entry_fill_source)',
    );
    expect(src).toContain(
      '{entryFillLabelText(s.entry_fill_confirmed, s.entry_fill_source)}',
    );
    expect(src).toContain('{scheduledQtyText(s.entry_fill_qty, s.asset_class)} @');
  });

  it('★수가 찍히지 않는 회엔 아예 묻지 않는다★ 가격이 0인 줄은 「체결」 자체가 없다', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({');
    const before = src.slice(Math.max(0, at - 2500), at);
    expect(before).toContain("s.status === 'entered' && s.entry_fill_price > 0");
  });

  it('★null 이면 아무것도 그리지 않는다★ 빈 줄이 자리를 먹지 않게', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({');
    expect(src.slice(at, at + 700)).toContain('if (!note) return null');
  });

  it('이웃 ⚠ 줄과 같은 색·같은 줄상자를 쓴다 — 새 색·새 줄높이 0개', () => {
    const at = src.indexOf('halfSoldEntryQtyNote({');
    const render = src.slice(at, at + 900);
    expect(render).toContain('styles.checkNoteText');
    expect(render).toContain('exitUnconfirmedLH');
    expect(render).toContain('color: Colors.warning');
  });

  it('★폰 DTO 가 두 칸을 더 이상 버리지 않는다★ 없으면 늘 undefined 로 침묵했다', () => {
    const dto = fs.readFileSync(path.join(__dirname, '..', 'api', 'client.ts'), 'utf8');
    const at = dto.indexOf('export interface ScheduledStrategyDto');
    expect(at).toBeGreaterThan(-1);
    const body = dto.slice(at, dto.indexOf('\n}', at));
    expect(body).toContain('half_sold?: boolean;');
    expect(body).toContain('half_sell_pct?: number | null;');
  });
});

/* ───────────────────────────────────────────────────────────────────────────
 * 조각 ᵈʳᵛ-ʰˢᵖʰⁿᵏⁱⁿᵈ — 「매도조건」 줄에서 전량이 나가지 않는다는 한 줄
 * ─────────────────────────────────────────────────────────────────────────── */

/** 절반익절을 걸어 두고 아직 안 나간 보유 중 전략 — 카드가 「TP +2.0% / SL -1.5%」 를 찍는 회. */
const armed = { halfSellPct: 2, halfSold: false, status: 'entered', autoHoldEnabled: false };

describe('halfSellArmedNote — 켜지는 조건', () => {
  it('절반익절이 걸린 보유 중 전략에 그 수와 ⟪절반⟫ 을 적는다', () => {
    const note = halfSellArmedNote(armed);
    expect(note).toContain('평단보다 2% 오르면');
    expect(note).toContain('보유의 절반');
    expect(note).toContain('수량은 언제나 절반이고 고를 수 없습니다');
    expect(note).toContain('한 회차에 한 번만');
  });

  it('★화면에 찍힌 줄 이름만 가리킨다★ 안 넘기면 이 카드의 기본값이다', () => {
    expect(halfSellArmedNote(armed)).toContain('위 「매도조건」');
    expect(halfSellArmedNote({ ...armed, exitLabel: '매도조건' })).toContain('위 「매도조건」');
    // 빈 글자·공백만 넘긴 회도 기본값으로 떨어진다(이름 없는 따옴표를 안 그린다).
    expect(halfSellArmedNote({ ...armed, exitLabel: '   ' })).toContain('위 「매도조건」');
  });

  it('★수를 못 읽으면 0픽셀★ 지어낸 수를 적지 않는다(§178)', () => {
    for (const halfSellPct of [null, undefined, 0, -2, NaN, Infinity]) {
      expect(halfSellArmedNote({ ...armed, halfSellPct: halfSellPct as number })).toBeNull();
    }
  });

  it('★이미 한 번 나간 회는 ✂ 줄의 차례다 — 두 줄이 같이 서지 않는다★', () => {
    expect(halfSellArmedNote({ ...armed, halfSold: true })).toBeNull();
    // 같은 입력에서 위 한 벌은 말을 한다 — 자리를 서로 넘긴다.
    expect(
      halfSoldEntryQtyNote({ halfSold: true, halfSellPct: 2, status: 'entered', qty: 50, qtyLabel: '체결' }),
    ).not.toBeNull();
    // 구버전 서버가 칸을 안 주면(`undefined`) 이 줄은 선다 — 아직 안 나간 쪽이 기본이다.
    expect(halfSellArmedNote({ ...armed, halfSold: undefined })).not.toBeNull();
    expect(halfSellArmedNote({ ...armed, halfSold: null })).not.toBeNull();
  });

  it('★엔진이 이 문을 평가조차 안 하는 전략엔 0픽셀★ 자동보유선이 매도를 전담한다', () => {
    expect(halfSellArmedNote({ ...armed, autoHoldEnabled: true })).toBeNull();
    // `true` 그 값만 센다 — 꺼짐·구버전 서버는 평소대로 적는다.
    for (const v of [false, undefined, null]) {
      expect(halfSellArmedNote({ ...armed, autoHoldEnabled: v as boolean })).not.toBeNull();
    }
  });

  it('앞으로 그 문을 지날 갈래에만 적는다 — 끝난 전략엔 0픽셀', () => {
    for (const status of ['pending_entry', 'entering', 'entered', 'exiting', 'paused']) {
      expect(halfSellArmedNote({ ...armed, status })).not.toBeNull();
    }
    for (const status of ['exited', 'expired', 'cancelled', 'failed', '', 'zzz']) {
      expect(halfSellArmedNote({ ...armed, status })).toBeNull();
    }
    for (const status of [null, undefined]) {
      expect(halfSellArmedNote({ ...armed, status })).toBeNull();
    }
  });

  it('소수 트리거도 그대로 적는다 — 반올림해 다른 수를 적지 않는다(§178)', () => {
    expect(halfSellArmedNote({ ...armed, halfSellPct: 1.5 })).toContain('평단보다 1.5% 오르면');
  });
});

describe('배선 — 폰 카드가 「매도조건」 줄 아래에서 그 한 벌을 부른다', () => {
  // ★줄끝을 LF 로 맞춰 읽는다★ 이 저장소는 `core.autocrlf=true` 라 워킹트리 소스가
  //   CRLF 로 체크아웃된다 — 여러 줄 토막을 찾는 잣대가 배선과 무관하게 빨개진다
  //   (BACKLOG 조각 `ᵈʳᵛ-ˡᶠᵍᵘᵃʳᵈ`).
  const src = fs
    .readFileSync(path.join(__dirname, '..', '..', 'app', '(tabs)', 'scheduled.tsx'), 'utf8')
    .replace(/\r\n/g, '\n');

  it('카드가 halfSellArmedNote 를 import 하고 호출한다', () => {
    expect(src).toContain("from '../../src/lib/halfSoldNote'");
    expect(src).toContain('halfSellArmedNote({');
  });

  it('서버가 내려주는 칸을 그대로 넘긴다 — 화면에서 짓지 않는다', () => {
    const at = src.indexOf('halfSellArmedNote({');
    expect(at).toBeGreaterThan(-1);
    const call = src.slice(at, at + 500);
    expect(call).toContain('halfSellPct: s.half_sell_pct');
    expect(call).toContain('halfSold: s.half_sold');
    expect(call).toContain('status: s.status');
    expect(call).toContain('autoHoldEnabled: s.auto_hold_enabled');
    expect(call).toContain("exitLabel: '매도조건'");
  });

  it('★가리키는 글자가 실제로 바로 위에 찍혀 있다★ 「매도조건」 행', () => {
    const at = src.indexOf('halfSellArmedNote({');
    const before = src.slice(0, at);
    expect(before).toContain('<Text style={styles.detailLabel}>매도조건</Text>');
    // 그 행의 값이 `TP …` 한 줄이라는 것도 같이 못 박는다.
    expect(before).toContain('{exitSavedTpText({ takeProfitPct: s.take_profit_pct })} /');
  });

  it('★null 이면 아무것도 그리지 않는다★ 빈 줄이 자리를 먹지 않게', () => {
    const at = src.indexOf('halfSellArmedNote({');
    expect(src.slice(at, at + 700)).toContain('if (!note) return null');
  });

  it('이웃 줄과 같은 줄상자를 쓴다 — 새 색·새 줄높이 0개', () => {
    const at = src.indexOf('halfSellArmedNote({');
    const render = src.slice(at, at + 900);
    expect(render).toContain('styles.checkNoteText');
    expect(render).toContain('exitUnconfirmedLH');
    expect(render).toContain('color: Colors.textSecondary');
  });

  it('★폰 DTO 가 자동보유선 칸도 갖고 있다★ 없으면 늘 undefined 로 거짓말을 적는다', () => {
    const dto = fs.readFileSync(path.join(__dirname, '..', 'api', 'client.ts'), 'utf8');
    const at = dto.indexOf('export interface ScheduledStrategyDto');
    expect(at).toBeGreaterThan(-1);
    const body = dto.slice(at, dto.indexOf('\n}', at));
    expect(body).toContain('auto_hold_enabled?: boolean;');
  });
});
