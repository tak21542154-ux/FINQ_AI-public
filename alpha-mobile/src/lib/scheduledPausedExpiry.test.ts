import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  scheduledPausedExpiryLine,
  scheduledPausedResumeTarget,
  SCHEDULED_PAUSED_EXPIRY_LINE_HEIGHT,
  type PausedExpiryRow,
} from './scheduledPausedExpiry';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_ROW_NOTICE_LINE_HEIGHTS } from './scheduledRowNoticeLineHeight';

/**
 * ★무엇을 못 박는가★ 폰 카드가 [전략 재개] 를 누르기 **전에** ⟪일시정지 중에도
 * 유효기간은 흐른다⟫ 고 말하는가 — 그리고 그 말이 **PC 와 갈리지 않는가.**
 *
 * `paused` 는 엔진의 `ACTIVE_STATUSES` 에 없어 멈춘 동안 만료 판정이 안 도는데
 * `expires_at` 은 절대 시각이라 그동안에도 지나간다(미루는 라우트 0개). PC 는
 * `235a4d88d` 로 그것을 말하고, 폰은 「만료」 칸에 시각 하나만 찍고 있었다.
 */

const EXP = '2026-10-07T09:00:00';
/**
 * ★offset 이 안 붙은 값은 **UTC** 로 읽힌다 — 실측으로 못 박는다★
 * `expires_at` 컬럼은 naive `TIMESTAMP` 라 offset 없이 올 수 있는데
 * `parseFailAt`(=`parseServerTime`) 은 그 회를 **UTC** 로 읽고
 * `scheduledFailAtLabel` 이 +09:00 을 더해 찍는다 — 그래서 `09:00` 은 화면에
 * `18:00 KST` 다. 이 축을 섞으면 남은 기간이 9시간 어긋난다(§178).
 */
const EXP_MS = Date.parse(EXP + 'Z');
const NOW_5H_BEFORE = EXP_MS - 5 * 3_600_000;
const NOW_AFTER = EXP_MS + 86_400_000;

const paused = (over: Partial<PausedExpiryRow> = {}): PausedExpiryRow => ({
  status: 'paused',
  expires_at: EXP,
  note: '',
  entry_fill_qty: 0,
  ...over,
});

describe('멈춘 줄에만 적는다 — 돌고 있는 전략의 만료는 엔진이 제때 판정한다', () => {
  for (const st of ['pending_entry', 'entered', 'entering', 'exiting', 'exited', 'expired', 'cancelled']) {
    it(`status=${st} 에는 0글자다`, () => {
      expect(scheduledPausedExpiryLine(paused({ status: st }), NOW_5H_BEFORE)).toBeNull();
    });
  }

  it('paused 면 적는다', () => {
    expect(scheduledPausedExpiryLine(paused(), NOW_5H_BEFORE)).not.toBeNull();
  });
});

describe('막는 집합과 말하는 집합이 같다 — 보유분의 재개는 막히지 않는다', () => {
  it('마커가 `entered` 면 0글자다(백엔드 문이 안 선다)', () => {
    expect(scheduledPausedExpiryLine(paused({ note: '[paused_from=entered]' }), NOW_5H_BEFORE)).toBeNull();
  });

  it('마커가 `pending_entry` 면 적는다', () => {
    expect(
      scheduledPausedExpiryLine(paused({ note: '[paused_from=pending_entry]' }), NOW_5H_BEFORE),
    ).not.toBeNull();
  });

  it('마커가 없으면 보유 여부로 보정한다 — 체결분이 있으면 0글자다', () => {
    expect(scheduledPausedResumeTarget(paused({ entry_fill_qty: 3 }))).toBe('entered');
    expect(scheduledPausedExpiryLine(paused({ entry_fill_qty: 3 }), NOW_5H_BEFORE)).toBeNull();
    expect(scheduledPausedResumeTarget(paused())).toBe('pending_entry');
  });

  it('모르는 마커 값은 마커가 없는 것과 같게 본다(보유 보정)', () => {
    expect(scheduledPausedResumeTarget(paused({ note: '[paused_from=zzz]' }))).toBe('pending_entry');
    expect(
      scheduledPausedResumeTarget(paused({ note: '[paused_from=zzz]', entry_fill_qty: 2 })),
    ).toBe('entered');
  });
});

describe('모르면 입을 다문다(§178) — 손상된 값 하나로 「곧 만료」 라고 적지 않는다', () => {
  for (const v of [null, undefined, '', '   ', '만료없음', 'not-a-date']) {
    it(`expires_at=${JSON.stringify(v)} 에는 0글자다`, () => {
      expect(scheduledPausedExpiryLine(paused({ expires_at: v as any }), NOW_5H_BEFORE)).toBeNull();
    });
  }

  it('재는 때가 숫자로 안 읽히면 0글자다', () => {
    expect(scheduledPausedExpiryLine(paused(), Number.NaN)).toBeNull();
  });
});

describe('아직 남은 회 — ⟪흐른다⟫·⟪남은 기간⟫·⟪그 전에 재개⟫ 셋을 다 적는다', () => {
  const line = scheduledPausedExpiryLine(paused(), NOW_5H_BEFORE)!;

  it('색은 경고다(아직 되돌릴 수 있다)', () => {
    expect(line.kind).toBe('burning');
    expect(line.tone).toBe('warn');
  });

  it('「일시정지 중에도 유효기간은 그대로 흐릅니다」 를 적는다 — 이것이 이 줄의 요점이다', () => {
    expect(line.text).toContain('일시정지 중에도 유효기간은 그대로 흐릅니다');
  });

  it('만료 시각을 KST 꼴로 적는다 — 기기 시간대로 찍지 않는다', () => {
    expect(line.text).toContain('10/07 18:00 KST');
  });

  it('남은 기간을 적는다 — 「언제까지」 만으로는 며칠 남았는지 고객이 세어야 한다', () => {
    expect(line.text).toContain('남은 5시간');
  });

  it('그 전에 재개하지 않으면 어떻게 되는지 적는다', () => {
    expect(line.text).toContain('그 전에 재개하지 않으면 진입하지 못하고 만료됩니다');
  });

  it('남은 기간 꼴 — 일·시간·분·1분 미만', () => {
    const at = (ms: number) => scheduledPausedExpiryLine(paused(), EXP_MS - ms)!.text;
    expect(at(3 * 86_400_000 + 4 * 3_600_000)).toContain('남은 3일 4시간');
    expect(at(2 * 86_400_000)).toContain('남은 2일');
    expect(at(5 * 3_600_000 + 20 * 60_000)).toContain('남은 5시간 20분');
    expect(at(12 * 60_000)).toContain('남은 12분');
    expect(at(30_000)).toContain('남은 1분 미만');
  });
});

describe('이미 지난 회 — ⟪눌러도 재개되지 않는다⟫ 를 누르기 전에 적는다', () => {
  const line = scheduledPausedExpiryLine(paused(), NOW_AFTER)!;

  it('색이 더 세다', () => {
    expect(line.kind).toBe('expired');
    expect(line.tone).toBe('loss');
  });

  it('지났다는 사실 · 흐른다는 사유 · 눌러도 안 된다는 결과 · 할 수 있는 일 넷을 다 적는다', () => {
    expect(line.text).toContain('유효기간이 이미 지났습니다');
    expect(line.text).toContain('일시정지 중에도 유효기간은');
    expect(line.text).toContain('재개되지 않습니다');
    expect(line.text).toContain('새로 등록해주세요');
  });

  it('만료 시각이 정확히 지금이면 「지났다」 쪽이다 — 라우트의 `now >= expires_at` 과 같은 경계', () => {
    expect(scheduledPausedExpiryLine(paused(), EXP_MS)!.kind).toBe('expired');
  });
});

describe('컴플라이언스·§178 — 지어낸 수치·금지표현 0건', () => {
  const texts = [
    scheduledPausedExpiryLine(paused(), NOW_5H_BEFORE)!.text,
    scheduledPausedExpiryLine(paused(), NOW_AFTER)!.text,
  ];

  it('금지표현이 0건이다', () => {
    for (const t of texts) {
      for (const bad of ['자동매매', '수익보장', '원금보장', '투자자문', '일임']) {
        expect(t, bad).not.toContain(bad);
      }
    }
  });

  it('금액·손익을 적지 않는다 — 이 줄은 시각과 기간만 말한다', () => {
    for (const t of texts) {
      expect(t).not.toContain('₩');
      expect(t).not.toContain('원');
      expect(t).not.toMatch(/[+-]\d+(\.\d+)?%/);
    }
  });
});

describe('PC 와 글자까지 같은 한 벌이다 — 두 화면이 다른 말을 하면 그게 더 나쁘다', () => {
  const pcPath = resolve(__dirname, '../../../alpha-desktop/src/lib/scheduledPausedExpiry.ts');

  it('PC 원본이 그 자리에 있다 — 없으면 통과로 넘기지 않고 던진다(§178)', () => {
    expect(existsSync(pcPath), pcPath).toBe(true);
  });

  it('두 문장이 PC 원본에 글자 그대로 들어 있다', () => {
    const pc = readFileSync(pcPath, 'utf8');
    for (const frag of [
      '⏰ 유효기간이 이미 지났습니다(만료 ${stamp}) — 일시정지 중에도 유효기간은 ',
      '그대로 흐릅니다. 지금 [재개] 를 눌러도 재개되지 않습니다 — ',
      '같은 조건으로 새로 등록해주세요.',
      '⏰ 일시정지 중에도 유효기간은 그대로 흐릅니다 — ${stamp} 만료(남은 ',
      '${remainText(left)}). 그 전에 재개하지 않으면 진입하지 못하고 만료됩니다.',
    ]) {
      expect(pc, frag).toContain(frag);
    }
  });

  it('PC 와 같은 복귀 자리 규칙·같은 경계를 쓴다', () => {
    const pc = readFileSync(pcPath, 'utf8');
    expect(pc).toContain("if (row.status !== 'paused') return null");
    expect(pc).toContain("if (scheduledPausedResumeTarget(row) !== 'pending_entry') return null");
    expect(pc).toContain('if (left <= 0)');
    expect(pc).toContain('paused_from=(\\w+)');
  });
});

describe('그 줄을 화면이 실제로 그린다 — 배선이 빠지면 고객 화면은 0픽셀이다', () => {
  const SCREEN = 'app/(tabs)/scheduled.tsx';

  function src(): string {
    const p = resolve(__dirname, '../..', SCREEN);
    if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
    return readFileSync(p, 'utf8');
  }

  it('화면이 이 한 벌을 들여온다', () => {
    expect(src()).toContain("from '../../src/lib/scheduledPausedExpiry'");
  });

  it('판정을 부르고, 없으면 줄째 안 그린다', () => {
    const code = src();
    expect(code).toContain('const exp = scheduledPausedExpiryLine(s);');
    expect(code).toContain('if (!exp) return null;');
  });

  it('★상자 밖 · [전략 재개] 단추 위★ 에 선다 — 가장 흔한 회에 줄째 사라지지 않는 자리다', () => {
    const code = src();
    const at = code.indexOf('const exp = scheduledPausedExpiryLine(s);');
    const box = code.indexOf('{pausedView.paused && (');
    const btn = code.indexOf('{pausedView.canResume && (');
    expect(at).toBeGreaterThan(-1);
    expect(box).toBeGreaterThan(-1);
    expect(btn).toBeGreaterThan(-1);
    //: 상자가 닫힌 뒤이고(= 상자 안이 아니다) 단추보다 위다.
    expect(at).toBeGreaterThan(code.indexOf('</View>', box));
    expect(at).toBeLessThan(btn);
  });

  it('지난 회는 더 센 색으로 덮는다', () => {
    expect(src()).toContain("exp.tone === 'loss' ? { color: Colors.error } : null");
  });

  it('큰글씨 배선을 탄다 — 줄 높이를 StyleSheet 에 다시 적지 않았다', () => {
    const code = src();
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_PAUSED_EXPIRY_LINE_HEIGHT, fontScale)',
    );
    expect(code).toContain('styles.pausedExpiryText,');
    expect(/pausedExpiryText: \{[^}]*lineHeight/.test(code)).toBe(false);
    expect(code).not.toContain('style={styles.pausedExpiryText}');
  });

  it('위 「만료」 칸을 그대로 둔다 — 되던 것을 바꾸지 않았다', () => {
    expect(src()).toContain('{scheduledExpiresText(s.expires_at)}');
  });
});

describe('줄 높이 — 새로 잰 수가 아니라 같은 생김새의 이미 잰 수다', () => {
  it('`buyHalted` 와 같은 수다(fs 11 · bold · 카드 직속)', () => {
    expect(SCHEDULED_PAUSED_EXPIRY_LINE_HEIGHT).toBe(SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.buyHalted);
  });

  it('배율 1 고객 화면은 줄 높이가 그대로다', () => {
    expect(scaledLineHeight(SCHEDULED_PAUSED_EXPIRY_LINE_HEIGHT, 1)).toBe(
      SCHEDULED_PAUSED_EXPIRY_LINE_HEIGHT,
    );
  });

  it('145% 에서는 한글 줄상자(1.3)를 되찾는다 — 이 문장은 그 배율에서 여러 줄이다', () => {
    const fixed = scaledLineHeight(SCHEDULED_PAUSED_EXPIRY_LINE_HEIGHT, 1.45);
    expect(fixed / (11 * 1.45)).toBeGreaterThanOrEqual(1.3);
  });

  it('그 문장은 실제로 여러 줄이 된다 — 한 줄이면 줄 높이는 고칠 것이 0개다', () => {
    //: 카드 직속 폭 312px · 130%(fs 14.3) 에서 한 줄 약 25자(`.ai-team/measure-wrap-lines.py`).
    for (const t of [
      scheduledPausedExpiryLine(paused(), NOW_5H_BEFORE)!.text,
      scheduledPausedExpiryLine(paused(), NOW_AFTER)!.text,
    ]) {
      expect(t.length).toBeGreaterThan(25 * 2);
    }
  });
});
