import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CLOSE_TIME_ENTRY_FIXED_TIME_NOTE,
  CLOSE_TIME_PATTERN,
  closeTimeEntryBlocks,
  closeTimeEntryFixedTimeNote,
  closeTimeEntryNote,
  closeTimeEntryVerdict,
  closeTimeReachOf,
} from './closeTimeEntry';

// 백엔드 실측(2026-08-27 pydantic — 폰이 보내는 몸통 그대로):
//   close_time_kst: Field(default="15:20", pattern="^([01]?[0-9]|2[0-3]):[0-5][0-9]$")
//   '15:20' '9:05' '23:59' '0:00' '00:00' → OK
//   '9:5' '1520' '15시20분' '15-20' '' '15:20 ' ' 15:20' '24:00' '15:60' '15:2' → 422
const OK = ['15:20', '9:05', '23:59', '0:00', '00:00', '20:00', '19:59'];
const REJECTED = ['9:5', '1520', '15시20분', '15-20', '', '15:20 ', ' 15:20', '24:00', '15:60', '15:2'];

const stockOn = (closeTime: string) => ({ assetClass: 'stock', sellAtClose: true, closeTime });

describe('closeTimeEntryVerdict — 마감 시각 칸이 등록되는 값인가', () => {
  it('★백엔드가 받는 값은 하나도 막지 않는다★ — 되는 등록을 막으면 그게 더 나쁜 결함이다', () => {
    for (const t of OK) {
      expect(CLOSE_TIME_PATTERN.test(t)).toBe(true); // 패턴이 백엔드와 같은지부터
      expect(closeTimeEntryVerdict(stockOn(t))).toMatchObject({ kind: 'runs', ok: true, note: null });
      expect(closeTimeEntryBlocks(stockOn(t))).toBe(false);
    }
  });

  it('★백엔드가 422 로 거부하는 값은 하나도 통과시키지 않는다★', () => {
    for (const t of REJECTED) {
      expect(CLOSE_TIME_PATTERN.test(t)).toBe(false);
      expect(closeTimeEntryBlocks(stockOn(t))).toBe(true);
      expect(closeTimeEntryNote(stockOn(t))).toBeTruthy();
    }
  });

  it('빈 칸은 empty — 지우면 등록 전체가 422 였다', () => {
    expect(closeTimeEntryVerdict(stockOn('')).kind).toBe('empty');
    expect(closeTimeEntryVerdict(stockOn('   ')).kind).toBe('empty');
    expect(closeTimeEntryVerdict({ assetClass: 'stock', sellAtClose: true, closeTime: null }).kind).toBe('empty');
  });

  it('앞뒤 공백만 붙은 경우는 지울 글자를 짚어 준다', () => {
    const v = closeTimeEntryVerdict(stockOn('15:20 '));
    expect(v.kind).toBe('spaced');
    expect(v.note).toContain('15:20');
    expect(v.note).toContain('공백');
  });

  it('없는 시각(24시·60분)과 모양이 틀린 것(1520·15:2)을 구분해 말한다', () => {
    expect(closeTimeEntryVerdict(stockOn('24:00')).kind).toBe('out_of_range');
    expect(closeTimeEntryVerdict(stockOn('15:60')).kind).toBe('out_of_range');
    expect(closeTimeEntryVerdict(stockOn('1520')).kind).toBe('bad_format');
    expect(closeTimeEntryVerdict(stockOn('15:2')).kind).toBe('bad_format');
    expect(closeTimeEntryVerdict(stockOn('15시20분')).kind).toBe('bad_format');
  });
});

describe('칸이 화면에 없을 때 — 폼이 이 값을 조건 없이 항상 싣기 때문에 봐야 한다', () => {
  it('★종가 청산을 꺼도 막는다★ 껐다고 안 실리는 것이 아니다', () => {
    const v = closeTimeEntryVerdict({ assetClass: 'stock', sellAtClose: false, closeTime: '1520' });
    expect(v.reach).toBe('toggle_off');
    expect(v.ok).toBe(false);
    expect(v.note).toContain('종가 청산');
  });

  it('★국내주식이 아닌 인스턴스에서도 막고, 어디서 고치는지 말한다★', () => {
    const v = closeTimeEntryVerdict({ assetClass: 'crypto', sellAtClose: false, closeTime: '15시20분' });
    expect(v.reach).toBe('not_stock');
    expect(v.ok).toBe(false);
    expect(v.note).toContain('국내주식');
  });

  it('칸이 안 보여도 값이 멀쩡하면 아무 말도 안 한다 — 기본값 15:20 이 그렇다', () => {
    for (const assetClass of ['stock', 'crypto', 'us_stock', 'spot', 'futures']) {
      for (const sellAtClose of [true, false]) {
        expect(closeTimeEntryNote({ assetClass, sellAtClose, closeTime: '15:20' })).toBeNull();
      }
    }
  });

  it('칸이 보일 때는 다른 데로 가라는 말을 붙이지 않는다', () => {
    const v = closeTimeEntryVerdict(stockOn('1520'));
    expect(v.reach).toBe('visible');
    expect(v.note).not.toContain('종가 청산');
    expect(v.note).not.toContain('국내주식 인스턴스');
  });
});

describe('§178 — 고객이 넣은 값을 몰래 바꾸지 않는다', () => {
  it('판정은 값을 돌려주지 않는다 — 15:20 으로 되돌려 보내는 길이 없다', () => {
    const v = closeTimeEntryVerdict(stockOn('1520'));
    expect(Object.keys(v).sort()).toEqual(['kind', 'note', 'ok', 'reach']);
  });

  it('고지는 금액·손익을 한 글자도 말하지 않는다', () => {
    for (const t of REJECTED) {
      const note = closeTimeEntryNote(stockOn(t)) ?? '';
      expect(note).not.toMatch(/원|수익|손실|%/);
    }
  });
});

describe('★마감이 평소와 다른 거래일 — 이 칸에 적은 시각은 바뀌지 않는다★', () => {
  const root = join(__dirname, '../../..');
  const engine = readFileSync(
    join(root, 'alpha-backend/app/engine/scheduled_strategy_engine.py'),
    'utf-8',
  );
  const form = readFileSync(join(__dirname, '../../app/scheduled-new.tsx'), 'utf-8');

  it('★엔진이 ⟪그 날 시간표⟫ 를 부르는 자리가 0곳이다 — 이 고지의 근거다★', () => {
    // 이 수가 0 이 아니게 되면(엔진이 그 날 마감을 보게 되면) 이 고지는 거짓이 된다.
    expect(engine.split('special_hours').length - 1).toBe(0);
    // 발동은 시각만 본다 — 네 함수가 그대로 있어야 이 문장이 사실이다(매수·청산 양쪽).
    expect(engine).toContain('def _within_close_window');
    expect(engine).toContain('_within_close_time_only');
    expect(engine).toContain('def _is_past_close_kst');
    expect(engine).toContain('_past_close_time_only');
  });

  it('칸이 보이는 회에만 말한다 — 종가매수만 켜도, 종가청산만 켜도 선다', () => {
    expect(closeTimeEntryFixedTimeNote({ assetClass: 'stock', sellAtClose: true })).toBe(
      CLOSE_TIME_ENTRY_FIXED_TIME_NOTE,
    );
    expect(
      closeTimeEntryFixedTimeNote({ assetClass: 'stock', sellAtClose: false, buyAtClose: true }),
    ).toBe(CLOSE_TIME_ENTRY_FIXED_TIME_NOTE);
    expect(
      closeTimeEntryFixedTimeNote({ assetClass: 'stock', sellAtClose: true, buyAtClose: true }),
    ).toBe(CLOSE_TIME_ENTRY_FIXED_TIME_NOTE);
  });

  it('★돌지도 않는 시각을 두고 「그대로입니다」 라 적지 않는다★ 접힌 칸·다른 자산군은 침묵', () => {
    expect(closeTimeEntryFixedTimeNote({ assetClass: 'stock', sellAtClose: false })).toBeNull();
    expect(
      closeTimeEntryFixedTimeNote({ assetClass: 'stock', sellAtClose: false, buyAtClose: false }),
    ).toBeNull();
    for (const assetClass of ['crypto', 'us_stock', 'spot', 'futures', 'kr_futures']) {
      for (const buyAtClose of [true, false]) {
        expect(
          closeTimeEntryFixedTimeNote({ assetClass, sellAtClose: true, buyAtClose }),
        ).toBeNull();
      }
    }
  });

  it('칸이 보이는가 하는 판정이 ⚠️ 고지와 ★한 벌★ 이다', () => {
    // 같은 한 줄을 쓰므로 둘이 갈라질 수 없다 — 갈라지면 돌지 않는 시각에 말하게 된다.
    expect(closeTimeReachOf({ assetClass: 'stock', sellAtClose: true })).toBe('visible');
    expect(closeTimeEntryVerdict({ assetClass: 'stock', sellAtClose: true, closeTime: '1520' }).reach).toBe(
      'visible',
    );
    expect(closeTimeReachOf({ assetClass: 'stock', sellAtClose: false })).toBe('toggle_off');
    expect(closeTimeReachOf({ assetClass: 'crypto', sellAtClose: true })).toBe('not_stock');
  });

  it('★글자를 못 박는다★ 비워 두면 위 `toBe` 들이 눈이 먼다', () => {
    expect(CLOSE_TIME_ENTRY_FIXED_TIME_NOTE).toBe(
      '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.',
    );
  });

  it('★PC·폰·마켓이 쓰는 그 문장과 한 글자도 다르지 않다★ 두 말로 하면 상담이 갈라진다', () => {
    const sources = [
      'alpha-mobile/src/lib/buyAtCloseSaved.ts',
      'alpha-mobile/src/lib/sellAtCloseSaved.ts',
      'alpha-mobile/src/lib/marketplaceBuyAtCloseRow.ts',
      'alpha-mobile/src/lib/marketplaceSellAtCloseRow.ts',
      'alpha-desktop/src/lib/buyAtCloseSaved.ts',
      'alpha-desktop/src/lib/sellAtCloseSaved.ts',
      'alpha-desktop/src/lib/marketplaceBuyAtCloseRow.ts',
      'alpha-desktop/src/lib/marketplaceSellAtCloseRow.ts',
    ];
    for (const rel of sources) {
      const src = readFileSync(join(root, rel), 'utf-8');
      expect(src).toContain(CLOSE_TIME_ENTRY_FIXED_TIME_NOTE);
    }
  });

  it('★폼이 문구를 스스로 짓지 않는다★ 한 벌만 부른다', () => {
    expect(form).not.toContain('정규장 마감이 평소와 다른 날에도');
  });

  it('★배선을 ⟪끄면⟫ 여기서 빨개진다★ 이름만 세면 `false &&` 한 글자에 눈이 먼다', () => {
    // 지난 조각들이 겪은 자리다 — `toContain('함수이름')` 은 호출을 죽여도 참이다.
    // 그래서 ⟪판정 자리⟫ 와 ⟪그리는 자리⟫ 를 글자째로 못 박는다.
    expect(form).toContain(
      '{!!closeTimeEntryFixedTimeNote({ assetClass, sellAtClose, buyAtClose }) && (',
    );
    expect(form).toContain(
      '🕒 {closeTimeEntryFixedTimeNote({ assetClass, sellAtClose, buyAtClose })}',
    );
    // ⟪마감 시각 칸⟫ 아래에 선다 — 칸과 떨어지면 무슨 시각 이야기인지 읽을 수 없다.
    const atField = form.indexOf('마감 시각 (KST)');
    const atNote = form.indexOf('closeTimeEntryFixedTimeNote({');
    expect(atField).toBeGreaterThan(-1);
    expect(atNote).toBeGreaterThan(atField);
  });

  it('고지는 금액·손익·숫자를 한 글자도 말하지 않는다(§178)', () => {
    expect(CLOSE_TIME_ENTRY_FIXED_TIME_NOTE).not.toMatch(/[0-9]/);
    expect(CLOSE_TIME_ENTRY_FIXED_TIME_NOTE).not.toMatch(/원|수익|손실|%/);
  });

  it('★금지표현 0글자★ 자동매매·일임·수익보장을 적지 않는다', () => {
    expect(CLOSE_TIME_ENTRY_FIXED_TIME_NOTE).not.toMatch(/자동매매|일임|자문|수익보장|무제한/);
  });
});
