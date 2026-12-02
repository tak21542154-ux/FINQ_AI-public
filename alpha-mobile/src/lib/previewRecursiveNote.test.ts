import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { previewRecursiveNote, sentRecursiveMaxCycles } from './previewRecursiveNote';

/**
 * 폰 30일 미리보기의 ⟪반복매매 어긋남⟫ 고지 — 못 박아 두는 것은 넷이다.
 *  ⑴ 끈 회·안 넘긴 회는 ★0픽셀★ (없는 어긋남을 만들지 않는다)
 *  ⑵ 「1회」 는 실엔진도 재무장하지 않으므로 ★침묵★
 *  ⑶ 문구에 찍히는 수는 ★폼이 싣는 수★ 와 같다
 *  ⑷ 「0회」 와 「N회」 는 ★서로 다른 사실★ 을 말한다(무제한 / N 바퀴)
 */
describe('sentRecursiveMaxCycles — 폼이 싣는 수와 글자 하나까지 같다', () => {
  // `app/scheduled-new.tsx` 의 `Math.max(0, Number(recursiveMax) || 0)` 과 같은 식.
  const asForm = (raw: string) => Math.max(0, Number(raw) || 0);

  it.each(['0', '1', '3', '100', '101', '-5', '2.5', '', '   ', 'abc'])('「%s」', (raw) => {
    expect(sentRecursiveMaxCycles(raw)).toBe(asForm(raw));
  });

  it('깎지도 반올림하지도 않는다 — 폰 폼에는 상한·`Math.round` 가 0개다', () => {
    expect(sentRecursiveMaxCycles('101')).toBe(101);
    expect(sentRecursiveMaxCycles('2.5')).toBe(2.5);
  });
});

describe('previewRecursiveNote — 침묵해야 하는 회', () => {
  it('반복매매를 끈 회는 0픽셀이다', () => {
    expect(previewRecursiveNote({ enabled: false, maxCycles: '3' })).toBeNull();
  });

  it('부르는 쪽이 칸을 안 넘기면 0픽셀이다(모르면 침묵)', () => {
    expect(previewRecursiveNote({ enabled: true })).toBeNull();
    expect(previewRecursiveNote({ enabled: true, maxCycles: null })).toBeNull();
  });

  it('「1회」 는 실엔진도 재무장하지 않으므로 침묵한다 — 없는 어긋남을 만들지 않는다', () => {
    expect(previewRecursiveNote({ enabled: true, maxCycles: '1' })).toBeNull();
    expect(previewRecursiveNote({ enabled: true, maxCycles: 1 })).toBeNull();
  });
});

describe('previewRecursiveNote — 말해야 하는 회', () => {
  it('「3회」 는 ★3바퀴·3번째 청산★ 과 ⟪첫 청산 한 번까지만⟫ 을 함께 적는다', () => {
    const note = previewRecursiveNote({ enabled: true, maxCycles: '3' });
    expect(note).toContain('최대 반복 횟수 3회');
    expect(note).toContain('첫 청산 한 번까지만');
    expect(note).toContain('최대 3바퀴');
    expect(note).toContain('3번째 청산에서 끝납니다');
    expect(note).toContain('등록될 전략 전체의 성적이 아닙니다');
    // ⟪횟수 제한 없이 더 많이 돌았다⟫ 는 PC 쪽 사실이다 — 폰에서 그 말을 하면 거짓이다.
    expect(note).not.toContain('횟수 제한 없이');
  });

  it('「0회」 는 ⟪만료까지 무제한⟫ 을 적고 ⟪N 바퀴⟫ 를 적지 않는다', () => {
    const note = previewRecursiveNote({ enabled: true, maxCycles: '0' });
    expect(note).toContain('만료까지 무제한');
    expect(note).toContain('만료일 전이면');
    expect(note).not.toContain('바퀴를 돌고');
  });

  it('빈칸은 폼이 0 을 싣는다 — 「0회」 와 같은 말을 한다', () => {
    expect(previewRecursiveNote({ enabled: true, maxCycles: '' })).toBe(
      previewRecursiveNote({ enabled: true, maxCycles: '0' }),
    );
  });

  it('음수는 폼이 0 을 싣는다 — 화면에 「-5」 가 서 있어도 ⟪무제한⟫ 을 말한다', () => {
    expect(previewRecursiveNote({ enabled: true, maxCycles: '-5' })).toBe(
      previewRecursiveNote({ enabled: true, maxCycles: '0' }),
    );
  });

  it('금액·수익률을 한 글자도 말하지 않는다', () => {
    for (const raw of ['0', '3', '100']) {
      const note = previewRecursiveNote({ enabled: true, maxCycles: raw }) ?? '';
      expect(note).not.toMatch(/원|%/);
    }
  });

  it('마크다운 굵게를 쓰지 않는다 — 이 화면은 `**` 를 못 그린다', () => {
    for (const raw of ['0', '3']) {
      expect(previewRecursiveNote({ enabled: true, maxCycles: raw })).not.toContain('**');
    }
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 상자가 영원히 0픽셀이다', () => {
  const FORM = 'app/scheduled-new.tsx';
  const src = (): string => {
    const p = resolve(__dirname, '../..', FORM);
    if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
    return readFileSync(p, 'utf8');
  };

  it('등록 폼이 이 판정을 들여온다', () => {
    expect(src()).toContain("from '../src/lib/previewRecursiveNote'");
  });

  it('미리보기가 ⟪토글과 칸⟫ 을 넘긴다 — 둘 중 하나만 넘기면 침묵한다', () => {
    const code = src();
    expect(code).toContain('recursiveMismatchNote: previewRecursiveNote({');
    expect(code).toContain('enabled: recursive,');
    expect(code).toContain('maxCycles: recursiveMax,');
  });

  it('결과 상자가 그 줄을 ★그린다★ — 형제 고지와 같은 스타일 한 벌이다', () => {
    const code = src();
    expect(code).toContain('{!!preview.recursiveMismatchNote && (');
    expect(code).toContain('{preview.recursiveMismatchNote}');
    // 새 스타일·새 줄높이를 짓지 않았다 — 145% 에서 형제와 같이 늘어난다.
    expect(code).toContain('styles.previewMismatch, exitGateLH]}>⚠️ {preview.recursiveMismatchNote}');
  });

  it('형제 `exitMismatchNote` 줄을 지우지 않았다 — 둘 다 참인 회에는 둘 다 뜬다', () => {
    const code = src();
    expect(code).toContain('{!!preview.exitMismatchNote && (');
    expect(code).toContain('{preview.exitMismatchNote}');
  });
});
