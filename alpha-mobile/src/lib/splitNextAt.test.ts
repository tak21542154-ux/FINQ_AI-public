import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { splitNextAtNote, SPLIT_NEXT_AT_LINE_HEIGHT } from './splitNextAt';

/**
 * `splitNextAtNote` — 분할 진행 중 「다음 조각이 언제」 한 줄 (폰 몫).
 *
 * 시각 문자열은 **offset 없는 ISO** 를 주로 쓴다 — 서버 컬럼이 naive `TIMESTAMP` 고
 * 엔진이 UTC 를 넣으므로(`_due` 가 `tzinfo is None` 을 UTC 로 읽는 그대로다) 그게
 * 운영에서 실제로 오는 꼴이다.
 *
 * ★기댓값은 PC 시험(`alpha-desktop/src/lib/splitNextAt.test.ts`)과 **글자까지 같다**★
 * 같은 전략을 두 화면에서 보는 고객에게 한 글자라도 다르게 적으면 그것부터 의심이 된다.
 */
describe('splitNextAtNote — 그리는 회', () => {
  it('분할매수 1/3 체결 뒤 — 다음 조각 번호와 KST 시각을 적는다', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T05:05:00', // UTC → KST 14:05
        splitBuyDone: 1,
        splitBuyCount: 3,
      }),
    ).toBe('남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.');
  });

  it('분할매도도 같은 꼴 — 낱말만 갈린다', () => {
    expect(
      splitNextAtNote({
        status: 'exiting',
        splitNextAt: '2026-10-03T05:05:00',
        splitSellDone: 1,
        splitSellCount: 2,
      }),
    ).toBe('남은 분할매도 조각(2/2)은 10/03 14:05 KST 부터 이어집니다.');
  });

  it('offset 이 붙어 와도 같은 시각을 적는다(+09:00)', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T14:05:00+09:00',
        splitBuyDone: 1,
        splitBuyCount: 3,
      }),
    ).toContain('10/03 14:05 KST');
  });

  it('공백으로 끊긴 꼴도 읽는다(서버가 낼 수 있는 꼴)', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03 05:05:00',
        splitBuyDone: 0,
        splitBuyCount: 3,
      }),
    ).toBe('남은 분할매수 조각(1/3)은 10/03 14:05 KST 부터 이어집니다.');
  });

  it('휴장을 건너 며칠 뒤로 밀린 회 — 날짜가 함께 선다', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-06T00:00:00', // KST 10/06 09:00
        splitBuyDone: 1,
        splitBuyCount: 3,
      }),
    ).toBe('남은 분할매수 조각(2/3)은 10/06 09:00 KST 부터 이어집니다.');
  });
});

describe('splitNextAtNote — 침묵해야 하는 회(§178)', () => {
  it('분할이 도는 상태가 아니면 0글자 — 감시중·보유중·일시정지·종료 전부', () => {
    for (const status of ['pending_entry', 'entered', 'paused', 'exited', 'expired', 'cancelled', '']) {
      expect(
        splitNextAtNote({
          status,
          splitNextAt: '2026-10-03T05:05:00',
          splitBuyDone: 1,
          splitBuyCount: 3,
          splitSellDone: 1,
          splitSellCount: 3,
        }),
        status,
      ).toBe('');
    }
  });

  it('분할을 안 쓴 전략(count <= 1)은 0글자', () => {
    for (const count of [1, 0, -2]) {
      expect(
        splitNextAtNote({
          status: 'entering',
          splitNextAt: '2026-10-03T05:05:00',
          splitBuyDone: 0,
          splitBuyCount: count,
        }),
        String(count),
      ).toBe('');
    }
  });

  it('구버전 서버 — 조각 수를 안 주면 0 으로 가정하지 않고 0글자', () => {
    expect(
      splitNextAtNote({ status: 'entering', splitNextAt: '2026-10-03T05:05:00', splitBuyCount: 3 }),
    ).toBe('');
    expect(
      splitNextAtNote({ status: 'entering', splitNextAt: '2026-10-03T05:05:00', splitBuyDone: 1 }),
    ).toBe('');
  });

  it('시각을 안 주거나 못 읽으면 0글자 — 조각 수만 되풀이하지 않는다', () => {
    for (const at of [undefined, null, '', '   ', '어제', 'not-a-date']) {
      expect(
        splitNextAtNote({ status: 'entering', splitNextAt: at, splitBuyDone: 1, splitBuyCount: 3 }),
        String(at),
      ).toBe('');
    }
  });

  it('남은 조각이 없으면 0글자 — 엔진도 그 회에 이 칸을 비운다', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T05:05:00',
        splitBuyDone: 3,
        splitBuyCount: 3,
      }),
    ).toBe('');
  });

  it('수가 숫자로 읽히지 않으면 0글자', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T05:05:00',
        splitBuyDone: Number.NaN,
        splitBuyCount: 3,
      }),
    ).toBe('');
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T05:05:00',
        splitBuyDone: 1,
        splitBuyCount: Number.POSITIVE_INFINITY,
      }),
    ).toBe('');
  });

  it('매수 갈래는 매도 칸을 보지 않는다(그 반대도)', () => {
    expect(
      splitNextAtNote({
        status: 'entering',
        splitNextAt: '2026-10-03T05:05:00',
        splitSellDone: 1,
        splitSellCount: 3,
      }),
    ).toBe('');
    expect(
      splitNextAtNote({
        status: 'exiting',
        splitNextAt: '2026-10-03T05:05:00',
        splitBuyDone: 1,
        splitBuyCount: 3,
      }),
    ).toBe('');
  });
});

/**
 * ★유효기간이 지난 전략 — 분할매수만 침묵한다(2026-10-15 · ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊇)★
 *
 * 엔진의 자동 만료 문은 `status == "pending_entry"` 인 회에만 열려
 * (`scheduled_strategy_engine.py:4296`) ★분할매수 중(`entering`)인 전략은 유효기간이
 * 지나도 status 가 안 바뀐다★ — 그런데 그 회에 `_expired_blocks_buy`(`:2133`)가
 * `_split_buy_tranche`(`:3620`) 맨 앞에서 조각을 전부 막는다. 그래서 이 줄은
 * ⟪그 시각이 와도 나가지 않는 조각⟫ 을 약속했다.
 *
 * ★분할매도는 그대로 적는다★ `_expired_blocks_buy` 가 걸린 세 자리는 진입 `:2335`·
 * 차수 추가매수 `:3128`·분할매수 `:3620` ★셋뿐★ 이고 분할매도에는 0건이다 — 만료됐다고
 * 보유분 청산을 멈추는 쪽이 더 위험하다는 그 함수의 머리말 그대로다.
 *
 * ★기댓값은 PC 시험과 글자까지 같다★ (`alpha-desktop/src/lib/splitNextAt.test.ts`)
 */
describe('유효기간이 지난 전략 — 분할매수만 침묵한다', () => {
  //: 다음 조각 시각(10/03 14:05 KST)보다 «뒤» 를 지금으로 둔다 — 만료 판정이
  //:   조각 시각 판정과 섞이지 않는 것을 보려고 둘을 떼어 적는다.
  const NOW = new Date('2026-10-10T00:00:00Z');

  it('만료된 분할매수 — 시각을 약속하지 않는다(0픽셀)', () => {
    expect(
      splitNextAtNote(
        {
          status: 'entering',
          splitNextAt: '2026-10-03T05:05:00',
          splitBuyDone: 1,
          splitBuyCount: 3,
          expiresAt: '2026-10-05T06:30:00',
        },
        NOW,
      ),
    ).toBe('');
  });

  it('만료 시각 «정각» 도 지난 것으로 센다 — 엔진의 `<` 비교와 같은 경계다', () => {
    const exp = '2026-10-05T06:30:00';
    expect(
      splitNextAtNote(
        {
          status: 'entering',
          splitNextAt: '2026-10-03T05:05:00',
          splitBuyDone: 1,
          splitBuyCount: 3,
          expiresAt: exp,
        },
        new Date(`${exp}Z`),
      ),
    ).toBe('');
  });

  it('아직 안 지난 분할매수 — 종전 그대로 적는다', () => {
    expect(
      splitNextAtNote(
        {
          status: 'entering',
          splitNextAt: '2026-10-03T05:05:00',
          splitBuyDone: 1,
          splitBuyCount: 3,
          expiresAt: '2026-10-31T06:30:00',
        },
        NOW,
      ),
    ).toBe('남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.');
  });

  it('★만료된 분할매도는 적는다★ — 그 문은 매수만 막는다', () => {
    expect(
      splitNextAtNote(
        {
          status: 'exiting',
          splitNextAt: '2026-10-03T05:05:00',
          splitSellDone: 1,
          splitSellCount: 2,
          expiresAt: '2026-10-05T06:30:00',
        },
        NOW,
      ),
    ).toBe('남은 분할매도 조각(2/2)은 10/03 14:05 KST 부터 이어집니다.');
  });

  it('칸이 없거나 못 읽는 유효기간은 막지 않는다 — 엔진이 그 값에 입을 다무는 그대로다', () => {
    const base = {
      status: 'entering',
      splitNextAt: '2026-10-03T05:05:00',
      splitBuyDone: 1,
      splitBuyCount: 3,
    } as const;
    const want = '남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.';
    expect(splitNextAtNote({ ...base }, NOW)).toBe(want);
    expect(splitNextAtNote({ ...base, expiresAt: null }, NOW)).toBe(want);
    expect(splitNextAtNote({ ...base, expiresAt: '  ' }, NOW)).toBe(want);
    expect(splitNextAtNote({ ...base, expiresAt: '어제' }, NOW)).toBe(want);
  });

  it('`now` 를 안 넘기면 지금으로 잰다 — 화면은 인자 없이 부른다', () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const base = {
      status: 'entering',
      splitNextAt: '2026-10-03T05:05:00',
      splitBuyDone: 1,
      splitBuyCount: 3,
    } as const;
    expect(splitNextAtNote({ ...base, expiresAt: past })).toBe('');
    expect(splitNextAtNote({ ...base, expiresAt: future })).toBe(
      '남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.',
    );
  });

  it('★PC 한 벌과 같은 판정이다★ — 두 화면이 같은 회에 침묵한다', () => {
    const pc = resolve(__dirname, '../../../alpha-desktop/src/lib/splitNextAt.ts');
    if (!existsSync(pc)) throw new Error(`PC 한 벌을 못 찾았다: ${pc}`);
    const code = readFileSync(pc, 'utf8');
    //: PC 도 ⟪분할매수 + 만료⟫ 한 회에만 막는다 — 글자까지 같은 문이다.
    expect(code).toContain('if (isBuy && splitBuyExpired(input.expiresAt, now)) return');
  });
});

/**
 * ★큰글씨 고객에게 이 줄이 붙지 않는가★
 *
 * RN 은 `fontSize` 만 배율로 곱하고 `lineHeight` 는 안 곱한다
 * (`lib/scaledLineHeight` 머리주석). 이 줄은 **한 줄뿐인 자리가 아니다** —
 * 글꼴 실측(`.ai-team/measure-wrap-lines.py` · 312px · fs 11)에서 44~46자 문장이
 * **115% 부터 2줄**이다. 그래서 줄 높이를 배율만큼 키워야 한다.
 */
describe('이 줄의 줄 높이 — 115% 부터 두 줄이 되는 자리다', () => {
  const KO_MIN_RATIO = 1.3;
  const FS = 11;
  const SCALE_145 = 1.45;

  it('기준값이 한 곳으로 적혀 있다 — 형제(buyHalted)와 같은 폭·같은 크기라 같은 수다', () => {
    expect(SPLIT_NEXT_AT_LINE_HEIGHT).toBe(17);
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉하다 — 기본 고객은 결함이 0개다', () => {
    expect(SPLIT_NEXT_AT_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 안 키우면 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = SPLIT_NEXT_AT_LINE_HEIGHT / (FS * SCALE_145);
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(KO_MIN_RATIO);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(SPLIT_NEXT_AT_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다', () => {
    expect(scaledLineHeight(SPLIT_NEXT_AT_LINE_HEIGHT, 1)).toBe(SPLIT_NEXT_AT_LINE_HEIGHT);
  });

  it('그 문장이 실제로 312px 한 줄을 넘는다 — 한 줄뿐이면 고칠 것이 0개다', () => {
    const line = `🕒 ${splitNextAtNote({
      status: 'entering',
      splitNextAt: '2026-10-03T05:05:00',
      splitBuyDone: 1,
      splitBuyCount: 3,
    })}`;
    // 130%(fs 14.3)에서 312px 한 줄에 들어가는 한글은 약 25자(형제 시험이 쓴 그 수).
    expect(line.length).toBeGreaterThan(25);
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const p = resolve(__dirname, '../..', 'app/(tabs)/scheduled.tsx');
    if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
    const code = readFileSync(p, 'utf8');
    expect(/splitNextAtText: \{[^}]*lineHeight/.test(code)).toBe(false);
  });
});
