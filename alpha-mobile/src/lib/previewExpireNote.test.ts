import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { previewExpireNote, PREVIEW_WINDOW_DAYS } from './previewExpireNote';
import { expireDaysSentValue } from './expireDaysEntry';

// 조각 ᵈʳᵛ-ᵖʳᵛˣᵖⁱʳ — 폰 30일 미리보기가 유효기간을 아예 모른 채 구간 끝까지 기다린
// 성적이라는 사실을 결과 상자가 0글자로 두었다. 이 시험은 ⟪언제 적고 언제 침묵하는가⟫
// 와 ⟪그 줄이 화면에 실제로 서는가⟫ 를 못박는다.

describe('previewExpireNote — 침묵해야 하는 회', () => {
  it('부르는 쪽이 칸을 안 넘기면 0픽셀', () => {
    expect(previewExpireNote({})).toBeNull();
    expect(previewExpireNote({ expireDays: undefined })).toBeNull();
    expect(previewExpireNote({ expireDays: null })).toBeNull();
  });

  it('숫자로 안 읽히는 값은 침묵한다 — 그 회는 등록 자체가 422 다', () => {
    expect(previewExpireNote({ expireDays: 'abc' })).toBeNull();
    expect(previewExpireNote({ expireDays: '.' })).toBeNull();
  });

  it('유효기간이 미리보기 창과 같은 30일이면 침묵한다 — 어긋남이 0이다', () => {
    expect(previewExpireNote({ expireDays: '30' })).toBeNull();
    expect(previewExpireNote({ expireDays: 30 })).toBeNull();
    // 「45」 는 상한에 깎여 ★30일★ 로 실린다 ⇒ 실리는 값이 창과 같으니 침묵이다.
    expect(previewExpireNote({ expireDays: '45' })).toBeNull();
  });
});

describe('previewExpireNote — 적어야 하는 회', () => {
  it('화면 기본값 5일 — 아무것도 안 만진 고객의 미리보기가 이미 어긋난다', () => {
    const n = previewExpireNote({ expireDays: '5' });
    expect(n).not.toBeNull();
    expect(n).toContain('「5일」');
    expect(n).toContain('30일 구간의 마지막 날까지');
    expect(n).toContain('유효기간을 아예 모릅니다');
  });

  it('진입 전 만료 · 만료 뒤 매수 중단 두 사실을 적는다', () => {
    const n = previewExpireNote({ expireDays: '7' }) ?? '';
    expect(n).toContain('진입 전이면');
    expect(n).toContain('「만료」');
    expect(n).toContain('새 매수');
    // ★보유분 청산이 끊긴다고 말하지 않는다(§178)★ 실엔진은 매수만 막는다.
    expect(n).toContain('익절·손절만 계속 관리합니다');
  });

  it('수는 ⟪실리는 값⟫ 이다 — 빈칸은 1일로 실리고 그 수를 적는다', () => {
    expect(expireDaysSentValue('')).toBe(1);
    const n = previewExpireNote({ expireDays: '' }) ?? '';
    expect(n).toContain('「1일」');
    // 하한 아래도 같다 — 폼이 `Math.max(1, …)` 로 깎아 싣는다.
    expect(previewExpireNote({ expireDays: '0' })).toContain('「1일」');
    expect(previewExpireNote({ expireDays: '-3' })).toContain('「1일」');
  });

  it('29일은 적고 30일은 침묵한다 — 경계가 창 길이 한 곳이다', () => {
    expect(previewExpireNote({ expireDays: '29' })).not.toBeNull();
    expect(previewExpireNote({ expireDays: '30' })).toBeNull();
    expect(PREVIEW_WINDOW_DAYS).toBe(30);
  });

  it('금액·수익률을 한 글자도 말하지 않는다', () => {
    const n = previewExpireNote({ expireDays: '5' }) ?? '';
    expect(n).not.toMatch(/원|％|%/);
  });

  it('마크다운을 쓰지 않는다 — 이 화면은 `**` 를 그릴 자리가 0곳이다', () => {
    expect(previewExpireNote({ expireDays: '5' })).not.toContain('**');
  });
});

// ★순수함수 시험만으로는 자리가 다시 빠져도 초록이다★ — 화면이 그 한 벌을 부르고
//   그 줄을 그리는지 소스로 센다(형제 `previewDcaNote.test.ts` 와 같은 꼴).
const FORM = resolve(__dirname, '../../app/scheduled-new.tsx');
const src = () => readFileSync(FORM, 'utf8');

describe('배선 — 폰 등록 폼이 그 한 벌을 쓴다', () => {
  it('폼 파일이 있다', () => {
    expect(existsSync(FORM)).toBe(true);
  });

  it('그 한 벌을 가져와 ⟪유효기간 칸⟫ 을 넘긴다 — 꼴을 다시 짓지 않았다', () => {
    const code = src();
    expect(code).toContain("import { previewExpireNote } from '../src/lib/previewExpireNote';");
    expect(code).toContain('expireMismatchNote: previewExpireNote({ expireDays }),');
  });

  it('결과 상자가 그 줄을 ★그린다★ — 형제 고지와 같은 스타일 한 벌이다', () => {
    const code = src();
    expect(code).toContain('{!!preview.expireMismatchNote && (');
    expect(code).toContain('styles.previewMismatch, exitGateLH]}>⚠️ {preview.expireMismatchNote}');
  });

  it('형제 세 줄을 지우지 않았다 — 넷 다 참인 회에는 넷이 다 뜬다', () => {
    const code = src();
    expect(code).toContain('{!!preview.exitMismatchNote && (');
    expect(code).toContain('{!!preview.recursiveMismatchNote && (');
    expect(code).toContain('{!!preview.dcaMismatchNote && (');
  });

  it('미리보기 창이 상수 30일이다 — 문구의 「30일」 이 그 수다', () => {
    expect(src()).toContain('days: 30,');
  });

  it('폼이 싣는 식과 같은 한 벌이다 — payload 쪽 한 줄을 못박는다', () => {
    expect(src()).toContain('expires_in_days: Math.max(1, Math.min(30, Number(expireDays))),');
  });
});
