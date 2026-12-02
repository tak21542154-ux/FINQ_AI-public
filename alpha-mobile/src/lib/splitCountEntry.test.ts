import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  splitCountEntryVerdict,
  splitCountEntryNote,
  splitCountEntryBlocks,
  splitCountSentValue,
  SPLIT_COUNT_MIN,
  SPLIT_COUNT_MAX,
  SPLIT_COUNT_FALLBACK,
} from './splitCountEntry';

/**
 * 폰 예약매매 폼의 «매수 분할 횟수»·«매도 분할 횟수» 두 칸 —
 * ★조용히 다른 조각 수로 성공하는 갈래★ 와 ★범위 안인데도 422 인 갈래★ 를 함께 못 박는다.
 * 폼이 싣는 식은 `app/scheduled-new.tsx` 그대로이고(`split_*_count`),
 * 서버는 `split_buy_count: int = Field(default=1, ge=1, le=20)` 다.
 */

const on = (buyCount: unknown, sellCount: unknown = '2') =>
  ({ enabled: true, buyCount, sellCount } as Parameters<typeof splitCountEntryVerdict>[0]);

describe('splitCountSentValue — 폼이 실제로 싣는 그 수', () => {
  it('폼의 식과 한 글자도 다르지 않게 센다', () => {
    // Math.max(1, Math.min(20, Number(raw) || 1))
    const formula = (raw: string | number | null | undefined) => {
      const n = raw === null || raw === undefined ? NaN : Number(String(raw).trim());
      return Math.max(1, Math.min(20, n || 1));
    };
    for (const raw of [
      '3',
      '2',
      '1',
      '20',
      '',
      '   ',
      'abc',
      '.',
      '-',
      '0',
      '-5',
      '0.5',
      '3.5',
      '19.5',
      '20.5',
      '25.5',
      '50',
      '1000',
      3,
      3.5,
      null,
      undefined,
    ] as Array<string | number | null | undefined>) {
      expect(splitCountSentValue(raw), `raw=${String(raw)}`).toBe(formula(raw));
    }
  });

  it('★NaN 이 실리는 갈래가 0개다★ — 형제 「유효기간」 칸과 갈리는 자리다', () => {
    // 유효기간 칸은 `|| 기본값` 이 없어 `abc` 가 NaN → JSON null → 422 였다.
    // 이 칸은 `|| 1` 이 있어 NaN 이 falsy 로 걸러진다 — 그래서 1회로 ★성공★ 한다.
    for (const raw of ['abc', '.', '-', '', null, undefined]) {
      expect(splitCountSentValue(raw)).toBe(SPLIT_COUNT_FALLBACK);
    }
  });

  it('깎이는 자리를 값으로 못 박는다', () => {
    expect(splitCountSentValue('50')).toBe(SPLIT_COUNT_MAX);
    expect(splitCountSentValue('25.5')).toBe(SPLIT_COUNT_MAX);
    expect(splitCountSentValue('0')).toBe(SPLIT_COUNT_MIN);
    expect(splitCountSentValue('-5')).toBe(SPLIT_COUNT_MIN);
    expect(splitCountSentValue('0.5')).toBe(SPLIT_COUNT_MIN);
    expect(splitCountSentValue('3.5')).toBe(3.5); // ★반올림이 0개다 — 그대로 간다★
  });
});

describe('토글이 꺼져 있으면 0픽셀', () => {
  it('무엇이 적혀 있어도 말하지 않는다 — 폼이 1 을 고정으로 싣는다', () => {
    for (const raw of ['50', '3.5', '', 'abc', '-5']) {
      const v = splitCountEntryVerdict({ enabled: false, buyCount: raw, sellCount: raw });
      expect(v.kind).toBe('off');
      expect(v.ok).toBe(true);
      expect(v.note).toBeNull();
      expect(splitCountEntryBlocks({ enabled: false, buyCount: raw, sellCount: raw })).toBe(false);
    }
  });
});

describe('제대로 적은 고객에게는 0픽셀', () => {
  it('1~20 정수는 한 글자도 말하지 않는다', () => {
    for (let n = SPLIT_COUNT_MIN; n <= SPLIT_COUNT_MAX; n++) {
      const v = splitCountEntryVerdict(on(String(n), String(n)));
      expect(v.kind, `n=${n}`).toBe('runs');
      expect(v.note, `n=${n}`).toBeNull();
      expect(v.field).toBeNull();
    }
  });

  it('화면 기본값(매수 3 · 매도 2)은 0픽셀이다', () => {
    expect(splitCountEntryNote({ enabled: true, buyCount: '3', sellCount: '2' })).toBeNull();
  });

  it('앞뒤 공백은 폼과 같이 숫자로 읽는다', () => {
    expect(splitCountEntryNote(on(' 3 ', ' 2 '))).toBeNull();
  });
});

describe('★조용히 다른 조각 수로 성공하는 갈래★ — 422 가 아니다', () => {
  it('21 이상은 20회로 깎여 등록된다(capped)', () => {
    const v = splitCountEntryVerdict(on('50'));
    expect(v.kind).toBe('capped');
    expect(v.ok).toBe(false);
    expect(v.field).toBe('매수 분할 횟수');
    expect(v.note).toContain('50회가 아니라');
    expect(v.note).toContain('20회');
    expect(v.note).toContain('1~20회');
  });

  it('25.5 는 소수인데도 20 으로 깎여 ★정수가 실린다★ — 422 라고 말하지 않는다', () => {
    const v = splitCountEntryVerdict(on('25.5'));
    expect(v.kind).toBe('capped');
    expect(v.note).not.toContain('거절');
  });

  it('빈칸은 1회(나누지 않고 한 번에)로 등록된다 — 가장 나쁜 갈래다', () => {
    const v = splitCountEntryVerdict(on(''));
    expect(v.kind).toBe('collapsed');
    expect(v.note).toContain('비어 있습니다');
    expect(v.note).toContain('1회(나누지 않고 한 번에)');
  });

  it('0·음수·1 미만 소수도 1회로 눌린다', () => {
    for (const raw of ['0', '-5', '0.5']) {
      const v = splitCountEntryVerdict(on(raw));
      expect(v.kind, `raw=${raw}`).toBe('collapsed');
      expect(v.note, `raw=${raw}`).toContain('1회(나누지 않고 한 번에)');
      expect(v.note, `raw=${raw}`).not.toContain('거절');
    }
  });

  it('숫자로 안 읽히는 값도 ★422 가 아니라★ 1회로 등록된다', () => {
    for (const raw of ['abc', '.', '-']) {
      const v = splitCountEntryVerdict(on(raw));
      expect(v.kind, `raw=${raw}`).toBe('collapsed');
      expect(v.note, `raw=${raw}`).toContain('숫자로 읽을 수 없습니다');
      expect(v.note, `raw=${raw}`).not.toContain('거절');
    }
  });
});

describe('★범위 안인데도 서버가 거절하는 갈래★ — 폰에는 Math.round 가 0개다', () => {
  it('3.5 는 1~20 안이지만 int 필드라 422 다', () => {
    const v = splitCountEntryVerdict(on('3.5'));
    expect(v.kind).toBe('not_integer');
    expect(v.note).toContain('정수만 등록됩니다');
    expect(v.note).toContain('3.5회');
    expect(v.note).toContain('거절');
  });

  it('19.5 도 같다 — 상한에 걸리기 직전까지 소수는 소수다', () => {
    expect(splitCountEntryVerdict(on('19.5')).kind).toBe('not_integer');
  });

  it('20.5 는 Math.min 이 20 으로 만들어 ★소수가 아니게 된다★', () => {
    // 경계다 — 같은 값을 두 갈래가 다르게 말하면 그게 거짓이 된다.
    expect(splitCountSentValue('20.5')).toBe(20);
    expect(splitCountEntryVerdict(on('20.5')).kind).toBe('capped');
  });

  it('3.0 처럼 꼬리가 0 인 소수는 정수라 말하지 않는다(서버도 통과시킨다)', () => {
    expect(splitCountEntryNote(on('3.0', '2.0'))).toBeNull();
  });
});

describe('화면 순서대로 ★처음 걸리는 칸 하나★ 만 말한다', () => {
  it('매수 칸이 먼저다', () => {
    const v = splitCountEntryVerdict({ enabled: true, buyCount: '50', sellCount: '3.5' });
    expect(v.field).toBe('매수 분할 횟수');
  });

  it('매수가 멀쩡하면 매도를 말한다', () => {
    const v = splitCountEntryVerdict({ enabled: true, buyCount: '3', sellCount: '3.5' });
    expect(v.field).toBe('매도 분할 횟수');
    expect(v.kind).toBe('not_integer');
  });
});

describe('등록을 막는가', () => {
  it('말할 것이 있으면 막고, 없으면 막지 않는다', () => {
    expect(splitCountEntryBlocks(on('3', '2'))).toBe(false);
    expect(splitCountEntryBlocks(on('50'))).toBe(true);
    expect(splitCountEntryBlocks(on('3.5'))).toBe(true);
    expect(splitCountEntryBlocks(on(''))).toBe(true);
  });
});

describe('★배선★ 폼이 이 판정을 실제로 부르고, 보내는 수는 한 글자도 안 바뀐다', () => {
  const form = readFileSync(resolve(__dirname, '..', '../app/scheduled-new.tsx'), 'utf-8');

  it('판정을 들여온다', () => {
    expect(form).toContain("from '../src/lib/splitCountEntry'");
  });

  it('등록 전에 막는다 — 알림을 띄우고 돌아선다', () => {
    expect(form).toContain('const splitCountNote = splitCountEntryNote({');
    expect(form).toContain("Alert.alert('분할 횟수 값 확인', splitCountNote)");
  });

  it('칸 아래에 ⚠️ 로 그린다', () => {
    expect(form).toContain(
      'splitCountEntryNote({ enabled: splitEnabled, buyCount: splitBuyCount, sellCount: splitSellCount })',
    );
  });

  it('★화면 순서를 지킨다★ 횟수 칸이 간격 칸보다 먼저 판정된다', () => {
    expect(form.indexOf('const splitCountNote =')).toBeGreaterThan(0);
    expect(form.indexOf('const splitCountNote =')).toBeLessThan(
      form.indexOf('const splitNote = splitIntervalEntryNote({'),
    );
  });

  it('★보내는 수는 0글자 바뀌지 않았다★ payload 의 두 줄이 그대로다', () => {
    expect(form).toContain(
      'split_buy_count: splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1,',
    );
    expect(form).toContain(
      'split_sell_count: splitEnabled ? Math.max(1, Math.min(20, Number(splitSellCount) || 1)) : 1,',
    );
  });

  it('★입력칸에 min·max 를 붙여 막지 않았다★ 고객이 넣은 값을 새로 고치지 않는다', () => {
    // 이 계열 결함의 뿌리는 ⟪몰래 고치는 것⟫ 이다 — 이 조각은 ⟪말하는 것⟫ 까지만 한다.
    expect(form).toContain(
      'value={splitBuyCount} onChangeText={setSplitBuyCount} keyboardType="numeric" placeholder="3"',
    );
    expect(form).toContain(
      'value={splitSellCount} onChangeText={setSplitSellCount} keyboardType="numeric" placeholder="2"',
    );
  });

  it('★사이즈 판정에 넘기는 식도 그대로다★ 엔진이 사이즈를 횟수로 나누는 그 수다', () => {
    expect(form).toContain('splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1,');
  });
});

describe('★칸 이름은 화면에 찍힌 그 글자다 — 새 낱말을 짓지 않았다★', () => {
  const form = readFileSync(resolve(__dirname, '..', '../app/scheduled-new.tsx'), 'utf-8');

  it('두 칸 이름이 폼의 라벨과 한 글자도 같다', () => {
    expect(form).toContain('>매수 분할 횟수<');
    expect(form).toContain('>매도 분할 횟수<');
    expect(splitCountEntryVerdict(on('50')).field).toBe('매수 분할 횟수');
    expect(splitCountEntryVerdict(on('3', '50')).field).toBe('매도 분할 횟수');
  });

  it('토글 이름도 폼의 그 글자로 시작한다', () => {
    expect(form).toContain('분할 매수/매도 (TWAP)');
    expect(splitCountEntryNote(on('50'))!.startsWith('분할 매수/매도 «')).toBe(true);
  });
});

describe('금액·수익을 한 글자도 말하지 않는다(컴플라이언스)', () => {
  it('금지 낱말이 0건이다', () => {
    const notes = ['', '   ', 'abc', '.', '0', '-5', '0.5', '3.5', '19.5', '20.5', '25.5', '50']
      .map((raw) => splitCountEntryNote(on(raw)))
      .filter((n): n is string => !!n);
    expect(notes.length).toBe(12);
    for (const note of notes) {
      for (const banned of ['자동매매', '수익', '보장', '원', '%', '일임', '자문']) {
        expect(note, `banned=${banned}`).not.toContain(banned);
      }
    }
  });
});
