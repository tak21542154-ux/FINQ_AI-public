import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { previewSplitNote, sentSplitIntervalSec } from './previewSplitNote';
import { SPLIT_COUNT_MAX } from './splitCountEntry';

// 조각 ᵈʳᵛ-ᵖʳᵛˢᵖˡⁱᵗ — 폰 30일 미리보기가 분할 매수·분할 매도를 아예 모른 채 ⟪한 가격에
// 전량 사고 한 가격에 전량 판⟫ 성적을 그 전략의 성적처럼 적었다(결과 상자에
// 「분할」·「조각」 0글자). 이 시험은 ⟪언제 적고 언제 침묵하는가⟫ 와 ⟪그 줄이 화면에
// 실제로 서는가⟫ 를 못박는다.

/** 폼 기본값 — 켜면 이 값들이 그대로 실린다(`3`·`30`·`2`·`30`). */
const ON = {
  enabled: true,
  buyCount: '3',
  buyIntervalSec: '30',
  sellCount: '2',
  sellIntervalSec: '30',
};

describe('previewSplitNote — 침묵해야 하는 회', () => {
  it('토글이 꺼져 있으면 0픽셀 — 폼이 1조각을 고정으로 싣는다', () => {
    expect(previewSplitNote({ ...ON, enabled: false })).toBeNull();
  });

  it('부르는 쪽이 칸을 안 넘기면 0픽셀', () => {
    expect(previewSplitNote({ enabled: true })).toBeNull();
    expect(previewSplitNote({ ...ON, buyCount: undefined })).toBeNull();
    expect(previewSplitNote({ ...ON, sellCount: null })).toBeNull();
    expect(previewSplitNote({ ...ON, buyIntervalSec: undefined })).toBeNull();
    expect(previewSplitNote({ ...ON, sellIntervalSec: null })).toBeNull();
  });

  it('★두 칸이 1조각으로 실리는 회는 침묵한다★ 실엔진도 나누지 않는다', () => {
    expect(previewSplitNote({ ...ON, buyCount: '1', sellCount: '1' })).toBeNull();
  });

  it('폼이 [등록]을 막는 횟수 값이면 침묵한다 — 비교할 전략이 생기지 않는다', () => {
    // 소수(422) · 상한 넘침(20 으로 깎임) · 빈칸·0·음수(1 로 눌림) — 전부 폼이 막는다.
    for (const bad of ['3.5', '50', '', '0', '-5', 'abc']) {
      expect(previewSplitNote({ ...ON, buyCount: bad })).toBeNull();
      expect(previewSplitNote({ ...ON, sellCount: bad })).toBeNull();
    }
  });

  it('폼이 [등록]을 막는 간격 값이면 침묵한다', () => {
    for (const bad of ['7200', '30.5', '0', '-5']) {
      expect(previewSplitNote({ ...ON, buyIntervalSec: bad })).toBeNull();
      expect(previewSplitNote({ ...ON, sellIntervalSec: bad })).toBeNull();
    }
  });
});

describe('previewSplitNote — 적어야 하는 회', () => {
  it('폼 기본값(3조각·30초 / 2조각·30초)에 ★두 사실이 같이★ 선다', () => {
    const note = previewSplitNote(ON) ?? '';
    expect(note).toContain('분할 매수와 분할 매도가');
    expect(note).toContain('1회 투입금을 3조각으로 나눠 30초 간격으로');
    expect(note).toContain('보유를 2조각으로 나눠 30초 간격으로');
    expect(note).toContain('가중평균');
    // ★마지막 조각까지 청산을 평가하지 않는다는 사실★ — 이 줄의 핵심이다.
    expect(note).toContain('마지막 조각이 들어가기 전까지는');
    expect(note).toContain('손절이 걸리지 않습니다');
  });

  it('★켠 쪽만 말한다★ 매수만 나누는 회에 「분할 매도」 는 0글자다', () => {
    const note = previewSplitNote({ ...ON, sellCount: '1' }) ?? '';
    expect(note).toContain('분할 매수가 켜져 있는데');
    expect(note).toContain('1회 투입금을 3조각으로');
    expect(note).not.toContain('보유를');
    expect(note).not.toContain('첫 조각뿐');
  });

  it('★켠 쪽만 말한다★ 매도만 나누는 회에 「분할 매수」 는 0글자다', () => {
    const note = previewSplitNote({ ...ON, buyCount: '1' }) ?? '';
    expect(note).toContain('분할 매도가 켜져 있는데');
    expect(note).toContain('보유를 2조각으로 나눠');
    expect(note).not.toContain('1회 투입금');
    expect(note).not.toContain('가중평균');
  });

  it('상한값(20조각·3600초)도 그대로 적는다', () => {
    const note =
      previewSplitNote({
        enabled: true,
        buyCount: String(SPLIT_COUNT_MAX),
        buyIntervalSec: '3600',
        sellCount: String(SPLIT_COUNT_MAX),
        sellIntervalSec: '3600',
      }) ?? '';
    expect(note).toContain(`1회 투입금을 ${SPLIT_COUNT_MAX}조각으로 나눠 3600초 간격으로`);
    expect(note).toContain(`보유를 ${SPLIT_COUNT_MAX}조각으로 나눠 3600초 간격으로`);
  });

  it('★금액·수익률·마크다운이 0글자다★', () => {
    const note = previewSplitNote(ON) ?? '';
    expect(note).not.toContain('**');
    expect(note).not.toContain('원');
    expect(note).not.toMatch(/\d+(\.\d+)?%/);
  });

  it('형제 다섯 줄의 어휘를 베껴 적지 않았다 — 다른 사실을 말한다', () => {
    const note = previewSplitNote(ON) ?? '';
    expect(note).not.toContain('유효기간');
    expect(note).not.toContain('반복');
    expect(note).not.toContain('차수');
    expect(note).not.toContain('마감');
  });
});

describe('sentSplitIntervalSec — payload 와 같은 한 벌', () => {
  it('폼이 싣는 그 값이다 — `Math.max(1, Number(raw) || 30)`', () => {
    expect(sentSplitIntervalSec('30')).toBe(30);
    expect(sentSplitIntervalSec(45)).toBe(45);
    // 빈칸·숫자아님·0 은 `|| 30` 이 받는다(칸 placeholder 와 같은 수다).
    expect(sentSplitIntervalSec('')).toBe(30);
    expect(sentSplitIntervalSec('abc')).toBe(30);
    expect(sentSplitIntervalSec('0')).toBe(30);
    // 하한은 `Math.max(1, …)` 다.
    expect(sentSplitIntervalSec('-5')).toBe(1);
    expect(sentSplitIntervalSec('0.5')).toBe(1);
  });
});

const FORM = resolve(__dirname, '../../app/scheduled-new.tsx');
const src = () => readFileSync(FORM, 'utf8');

describe('이 줄이 ★그 화면에 실제로 선다★', () => {
  it('폼 파일이 있다', () => {
    expect(existsSync(FORM)).toBe(true);
  });

  it('그 한 벌을 가져와 ⟪네 칸⟫ 을 넘긴다 — 꼴을 다시 짓지 않았다', () => {
    const code = src();
    expect(code).toContain("import { previewSplitNote } from '../src/lib/previewSplitNote';");
    expect(code).toContain('splitMismatchNote: previewSplitNote({');
    expect(code).toContain('enabled: splitEnabled,');
    expect(code).toContain('buyCount: splitBuyCount,');
    expect(code).toContain('buyIntervalSec: splitBuyInterval,');
    expect(code).toContain('sellCount: splitSellCount,');
    expect(code).toContain('sellIntervalSec: splitSellInterval,');
  });

  it('결과 상자가 그 줄을 ★그린다★ — 형제 고지와 같은 스타일 한 벌이다', () => {
    const code = src();
    expect(code).toContain('{!!preview.splitMismatchNote && (');
    expect(code).toContain('styles.previewMismatch, exitGateLH]}>⚠️ {preview.splitMismatchNote}');
  });

  it('형제 다섯 줄을 지우지 않았다 — 여섯 다 참인 회에는 여섯이 다 뜬다', () => {
    const code = src();
    expect(code).toContain('{!!preview.exitMismatchNote && (');
    expect(code).toContain('{!!preview.recursiveMismatchNote && (');
    expect(code).toContain('{!!preview.dcaMismatchNote && (');
    expect(code).toContain('{!!preview.expireMismatchNote && (');
    expect(code).toContain('{!!preview.closeMismatchNote && (');
  });

  it('미리보기 요청에 그 네 칸이 ★없다★ — 그래서 이 줄이 필요하다', () => {
    const req = src().split('api.previewScheduled({')[1]?.split('});')[0] ?? '';
    expect(req).not.toContain('split_buy_count');
    expect(req).not.toContain('split_sell_count');
    expect(req).not.toContain('interval_sec');
  });

  it('폼이 싣는 식과 ★같은 한 벌★ 이다 — 네 칸이 등록에 실린다', () => {
    const code = src();
    expect(code).toContain(
      'split_buy_count: splitEnabled ? Math.max(1, Math.min(20, Number(splitBuyCount) || 1)) : 1,',
    );
    expect(code).toContain(
      'split_sell_count: splitEnabled ? Math.max(1, Math.min(20, Number(splitSellCount) || 1)) : 1,',
    );
    expect(code).toContain(
      'split_buy_interval_sec: splitEnabled ? Math.max(1, Number(splitBuyInterval) || 30) : 30,',
    );
  });
});
