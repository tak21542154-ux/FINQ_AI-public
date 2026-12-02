import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SUPPORT_BODY_LINE_HEIGHT } from './supportBodyLineHeight';
import { SUPPORT_COMPOSE_LINE_HEIGHTS } from './supportComposeLineHeights';

/**
 * ★고객이 기다린 «답 그 자체»가 큰글씨에서 붙어 버린다★
 *
 * `app/support.tsx` 상세 갈래의 `body` 두 자리(내 질문 본문 · 운영자 답변 본문)다.
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 고치기 전 145% 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 130% 까지는 **안 좁았다** — 글쓰기 갈래와 같은 배율에서 붙는 것처럼 적지 않는다
 *   ⑶ 「잘린다」가 아니라 「붙는다」인가(§178)
 *   ⑷ **화면이 `scaledLineHeight` 를 실제로 부르고 그 값을 `<Text>` 에 먹이는가** —
 *      셈만 하고 안 먹이면 고객 화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이
 *      아니라 소스를 읽는다. 소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;

const SCREEN = 'app/support.tsx';
/** `body` 는 `FontSize.sm` 이다. */
const FS_SM = 12;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('본문 줄 높이 — 고치기 전에 145% 에서 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SUPPORT_BODY_LINE_HEIGHT).toBe(21);
  });

  it('100%·115%·130% 에서는 줄상자보다 넉넉했다 — 그 고객들에게는 결함이 0개였다', () => {
    for (const scale of [1, 1.15, 1.3]) {
      expect(SUPPORT_BODY_LINE_HEIGHT / (FS_SM * scale), `@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('★145% 에서만 줄상자보다 좁아진다★ 130% 도 붙는 것처럼 적지 않는다(§178)', () => {
    expect(SUPPORT_BODY_LINE_HEIGHT / (FS_SM * 1.45)).toBeLessThan(KO_MIN_RATIO);
    // 머리주석이 적은 환산비 그대로다.
    expect(SUPPORT_BODY_LINE_HEIGHT / (FS_SM * 1.45)).toBeCloseTo(1.207, 3);
    expect(SUPPORT_BODY_LINE_HEIGHT / (FS_SM * 1.3)).toBeCloseTo(1.346, 3);
  });

  it('글쓰기 갈래와 붙는 배율이 다르다 — 같은 화면이라고 같은 수를 베끼지 않았다', () => {
    // 글쓰기 세 벌은 130% 에서 이미 1.3 아래였다. 본문은 아니다.
    for (const lh of Object.values(SUPPORT_COMPOSE_LINE_HEIGHTS)) {
      expect(lh / (11 * 1.3)).toBeLessThan(KO_MIN_RATIO);
    }
    expect(SUPPORT_BODY_LINE_HEIGHT / (FS_SM * 1.3)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('★«잘린다» 고 말하지 않는다(§178)★ 145% 에서도 환산비는 1.00 위다 — 붙는 쪽이다', () => {
    expect(SUPPORT_BODY_LINE_HEIGHT / (FS_SM * 1.45)).toBeGreaterThan(1);
  });

  it('배율만큼 키우면 145% 에서도 줄상자를 되찾는다', () => {
    for (const scale of [1.15, 1.3, 1.45]) {
      const fixed = scaledLineHeight(SUPPORT_BODY_LINE_HEIGHT, scale);
      expect(fixed / (FS_SM * scale), `@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율이 1 이하인 회에는 한 픽셀도 안 건드린다 — 없던 문제를 만들지 않는다', () => {
    for (const scale of [undefined, 0.85, 1]) {
      expect(scaledLineHeight(SUPPORT_BODY_LINE_HEIGHT, scale as number)).toBe(SUPPORT_BODY_LINE_HEIGHT);
    }
  });
});

describe('화면이 그 한 벌을 실제로 쓴다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  const code = src(SCREEN);

  it('한 벌을 들여오고 글씨 배율을 읽는다', () => {
    expect(code).toContain('SUPPORT_BODY_LINE_HEIGHT');
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('scaledLineHeight');
  });

  it('`scaledLineHeight(...)` 로 배율을 먹인다', () => {
    expect(code).toContain('scaledLineHeight(SUPPORT_BODY_LINE_HEIGHT, fontScale)');
  });

  /**
   * ★셈만 해 두고 «안 먹이는» 회를 잡는다★ 위 시험은 값을 **만들었는가** 까지만 본다.
   * 그 값을 `<Text>` 에 안 넘기면 고객 화면은 한 픽셀도 안 바뀌는데도 초록이 된다.
   * 그리는 자리의 **개수**를 못 박는다(글쓰기 갈래에서 되돌려 깨뜨려 보고 배운 자리다).
   */
  it('그린 자리가 둘이다 — 셈만 하고 안 먹인 자리가 0곳', () => {
    const count = (needle: string) => code.split(needle).length - 1;
    expect(count('{ lineHeight: bodyLh }')).toBe(2);
  });

  it('두 자리가 내 질문 본문과 운영자 답변 본문이다', () => {
    expect(code).toContain('<Text style={[styles.body, { lineHeight: bodyLh }]}>{detail.content}</Text>');
    expect(code).toContain('<Text style={[styles.body, { lineHeight: bodyLh }]}>{r.content}</Text>');
  });

  it('배율을 안 먹인 맨 스타일로 본문을 그리는 자리가 0곳이다', () => {
    expect(code.includes('style={styles.body}')).toBe(false);
  });

  /** StyleSheet 의 한 줄짜리 스타일 선언을 이름으로 집어 온다. 못 찾으면 빈 줄이다. */
  const styleLine = (name: string): string =>
    code.split('\n').find((l) => l.trimStart().startsWith(`${name}: {`)) ?? '';

  it('★StyleSheet 에 그 줄 높이를 다시 적지 않았다★ 두 곳에 적으면 갈린다', () => {
    expect(styleLine('body')).toContain('fontSize');
    expect(styleLine('body')).not.toContain('lineHeight');
  });

  /**
   * ★이 회차가 «남의 자리»를 닫았다고 적지 않는다(§178)★ 이 파일이 닫은 것은 SUPPORT_BODY_LINE_HEIGHT 하나다.
   * 이웃 넷은 저마다 다른 한 벌이 닫았다 :: `stale`·`reaskedNote`·`moreNote` 는
   * `supportListNoteLineHeights` 가 닫았고 `empty` 는 `supportEmptyLineHeight` 가 닫았다.
   * ★`moreNote` 는 종전에 「네 배율 다 1줄이라 고칠 결함이 0개」로 남아 있었다★ 그 잣대는
   * 수로 틀렸다 — 1줄이어도 lh 가 자연 줄상자보다 좁으면 **그 한 줄이 위아래로 깎인다**.
   * 이제는 맨 `lineHeight` 가 0곳이고, **이 파일의 한 벌이 아닌 다른 한 벌**이 그 값을
   * 준다. 아래 단정이 그 주인을 못 박는다 — 두 자리가 한 수로 끌려 붙는 날 빨강이 된다.
   */
  it('`moreNote` 의 주인은 이 파일이 아니다 — 닫은 범위를 부풀리지 않는다', () => {
    expect(styleLine('moreNote'), 'moreNote').toContain('fontSize');
    expect(styleLine('moreNote'), 'moreNote').not.toContain('lineHeight');
    expect(code).toContain('scaledLineHeight(SUPPORT_LIST_NOTE_LINE_HEIGHTS.moreNote, fontScale)');
    // 이 파일의 한 벌이 `moreNote` 에 흘러들지 않았는지 본다 — 이름이 겹치면 갈린다.
    expect(code).not.toContain('moreNote: scaledLineHeight(SUPPORT_BODY_LINE_HEIGHT');
  });
});
