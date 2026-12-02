import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  scheduledExpiredHoldingLine,
  SCHEDULED_EXPIRED_HOLDING_LINE_HEIGHT,
} from './scheduledExpiredHolding';
import { scheduledPausedExpiryLine } from './scheduledPausedExpiry';
import { SCHEDULED_ROW_NOTICE_LINE_HEIGHTS } from './scheduledRowNoticeLineHeight';

/** 2026-09-30 15:30 KST = 06:30Z. */
const EXP = '2026-09-30T06:30:00Z';
const AFTER = Date.parse('2026-10-01T00:00:00Z');
const BEFORE = Date.parse('2026-09-29T00:00:00Z');

describe('scheduledExpiredHoldingLine — 판정', () => {
  it('진입한 전략이 유효기간을 지나면 말한다', () => {
    const line = scheduledExpiredHoldingLine({ status: 'entered', expires_at: EXP }, AFTER);
    expect(line).not.toBeNull();
    expect(line!.tone).toBe('warn');
    expect(line!.text).toContain('유효기간이 지났습니다');
    //: 꼴은 같은 카드의 다른 시각 줄과 한 벌이다 — 새 포맷 0개.
    expect(line!.text).toContain('09/30 15:30 KST');
    //: ⟪무엇이 멈췄는가⟫ 와 ⟪무엇이 계속되는가⟫ 를 둘 다 적는다.
    expect(line!.text).toContain('추가 매수');
    expect(line!.text).toContain('손절·익절은 계속 관리');
  });

  it('분할매수 중(entering)·청산 중(exiting)도 같다 — 막히는 자리가 그 둘이다', () => {
    for (const status of ['entering', 'exiting']) {
      expect(scheduledExpiredHoldingLine({ status, expires_at: EXP }, AFTER)).not.toBeNull();
    }
  });

  it('아직 안 지났으면 0글자다', () => {
    expect(scheduledExpiredHoldingLine({ status: 'entered', expires_at: EXP }, BEFORE)).toBeNull();
  });

  it('진입 전(pending_entry)은 0글자다 — 그 회는 엔진이 expired 로 바꾼다', () => {
    expect(
      scheduledExpiredHoldingLine({ status: 'pending_entry', expires_at: EXP }, AFTER),
    ).toBeNull();
  });

  it('끝난 전략(exited·expired·cancelled)은 0글자다', () => {
    for (const status of ['exited', 'expired', 'cancelled']) {
      expect(scheduledExpiredHoldingLine({ status, expires_at: EXP }, AFTER)).toBeNull();
    }
  });

  it('보유분을 들고 멈춘 전략(paused · 재개 자리 entered)은 말한다', () => {
    const row = { status: 'paused', expires_at: EXP, note: '[paused_from=entered]' };
    expect(scheduledExpiredHoldingLine(row, AFTER)).not.toBeNull();
    //: 마커가 없으면 보유 수량으로 보정한다 — 형제 한 벌과 같은 규칙.
    expect(
      scheduledExpiredHoldingLine({ status: 'paused', expires_at: EXP, entry_fill_qty: 3 }, AFTER),
    ).not.toBeNull();
  });

  it('★같은 사실을 두 번 말하지 않는다★ 재개 자리가 pending_entry 인 paused 는 형제 한 벌 몫이다', () => {
    const row = { status: 'paused', expires_at: EXP, note: '[paused_from=pending_entry]' };
    expect(scheduledExpiredHoldingLine(row, AFTER)).toBeNull();
    //: 그 회는 형제 줄이 이미 말한다 — 둘 중 ★정확히 하나★ 가 선다.
    expect(scheduledPausedExpiryLine(row, AFTER)).not.toBeNull();
  });

  it('보유분을 들고 멈춘 회에는 형제 줄이 0글자다 — 그래서 이 줄이 필요했다', () => {
    const row = { status: 'paused', expires_at: EXP, note: '[paused_from=entered]' };
    expect(scheduledPausedExpiryLine(row, AFTER)).toBeNull();
  });

  it('모르면 침묵한다 — 값이 없거나 날짜로 안 읽히면 0글자', () => {
    expect(scheduledExpiredHoldingLine({ status: 'entered' }, AFTER)).toBeNull();
    expect(scheduledExpiredHoldingLine({ status: 'entered', expires_at: '' }, AFTER)).toBeNull();
    expect(
      scheduledExpiredHoldingLine({ status: 'entered', expires_at: '만료없음' }, AFTER),
    ).toBeNull();
  });

  it('재는 때가 못 읽히면 0글자다 — NaN 으로 「지났다」 를 적지 않는다', () => {
    expect(
      scheduledExpiredHoldingLine({ status: 'entered', expires_at: EXP }, Number.NaN),
    ).toBeNull();
  });

  it('줄 높이는 ★새로 잰 수가 아니다★ — 같은 생김새의 이미 잰 수 그대로다', () => {
    expect(SCHEDULED_EXPIRED_HOLDING_LINE_HEIGHT).toBe(
      SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.buyHalted,
    );
  });
});

describe('PC 와 글자까지 같은 한 벌이다 — 두 화면이 다른 말을 하면 그게 더 나쁘다', () => {
  const pcPath = resolve(__dirname, '../../../alpha-desktop/src/lib/scheduledExpiredHolding.ts');

  it('PC 원본이 그 자리에 있다 — 없으면 통과로 넘기지 않고 던진다(§178)', () => {
    expect(existsSync(pcPath), pcPath).toBe(true);
  });

  it('그 문장이 PC 원본에 글자 그대로 들어 있다', () => {
    const pc = readFileSync(pcPath, 'utf8');
    for (const frag of [
      '⏰ 유효기간이 지났습니다(만료 ${stamp}) — 추가 매수(진입·물타기·분할매수)는 ',
      '더 나가지 않습니다. 보유분의 손절·익절은 계속 관리합니다.',
    ]) {
      expect(pc, frag).toContain(frag);
    }
  });

  it('PC 와 ★같은 집합★ · 같은 복귀 자리 규칙 · 같은 경계를 쓴다', () => {
    const pc = readFileSync(pcPath, 'utf8');
    expect(pc).toContain("const HOLDING_STATUSES = ['entered', 'entering', 'exiting']");
    expect(pc).toContain("status === 'paused' && scheduledPausedResumeTarget(row) === 'entered'");
    expect(pc).toContain('if (exp.getTime() > at) return null');
  });
});

describe('그 줄을 폰 화면이 실제로 그린다 — 배선이 빠지면 고객 화면은 0픽셀이다', () => {
  const SCREEN = 'app/(tabs)/scheduled.tsx';

  function src(): string {
    const p = resolve(__dirname, '../..', SCREEN);
    if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
    return readFileSync(p, 'utf8');
  }

  it('화면이 이 한 벌을 들여온다', () => {
    expect(src()).toContain("from '../../src/lib/scheduledExpiredHolding'");
  });

  it('판정을 부르고, 없으면 줄째 안 그린다', () => {
    const code = src();
    expect(code).toContain('const expHold = scheduledExpiredHoldingLine(s);');
    expect(code).toContain('if (!expHold) return null;');
  });

  it('문장을 화면에서 다시 짓지 않는다 — 글말은 그 한 벌만 낸다', () => {
    expect(src()).not.toContain('유효기간이 지났습니다(만료');
  });

  it('★「만료」 칸 바로 아래★ 에 선다 — 그 시각을 읽은 눈이 그대로 다음 줄을 읽는다', () => {
    const code = src();
    const stamp = code.indexOf('{scheduledExpiresText(s.expires_at)}');
    const at = code.indexOf('const expHold = scheduledExpiredHoldingLine(s);');
    expect(stamp).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(stamp);
    //: 그 사이에 다른 칸이 끼지 않는다 — 「만료」 행이 닫힌 바로 다음이다.
    expect(code.slice(stamp, at)).not.toContain('styles.detailRow');
  });

  it('형제 「멈춘 동안에도 흐른다」 줄보다 ★위★ 다 — 그 줄은 [재개] 단추 위에 선다', () => {
    const code = src();
    const mine = code.indexOf('const expHold = scheduledExpiredHoldingLine(s);');
    const sib = code.indexOf('const exp = scheduledPausedExpiryLine(s);');
    expect(sib).toBeGreaterThan(-1);
    expect(mine).toBeLessThan(sib);
  });

  it('큰글씨 배선을 탄다 — 줄 높이를 StyleSheet 에 다시 적지 않았다', () => {
    const code = src();
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_EXPIRED_HOLDING_LINE_HEIGHT, fontScale)',
    );
    expect(code).toContain('styles.expiredHoldingText,');
    expect(/expiredHoldingText: \{[^}]*lineHeight/.test(code)).toBe(false);
    expect(code).not.toContain('style={styles.expiredHoldingText}');
  });
});
