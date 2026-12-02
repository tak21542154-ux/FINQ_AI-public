import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SUPPORT_COMPOSE_LINE_HEIGHTS } from './supportComposeLineHeights';
import { RECENT_ERRORS_WHERE, recentErrorClearConfirm, recentErrorClearedNote } from './recentErrors';
import { supportVersionNote } from './supportBoardView';

/**
 * ★큰글씨 고객이 «되돌릴 수 없는 지우기» 를 붙어 버린 줄로 읽는다★
 *
 * `app/support.tsx` 글쓰기 갈래의 세 벌(`recentConfirmText`·`recentWhere`·`hint`)은
 * ⓐ 지우면 다시 볼 수 없다는 사실 ⓑ 그 기록이 이 폰에만 있다는 사실 ⓒ 무엇이 함께
 * 전송되는지 를 말하는 **유일한** 자리다.
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 「잘린다」가 아니라 「붙는다」인가 — 넘겨 말하지 않는다(§178)
 *   ⑶ 그 줄들이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글귀는 제품이 실제로 내는 함수·상수에서 **직접 가져와** 길이를 잰다.
 *   ⑷ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;

const SCREEN = 'app/support.tsx';
/** 세 벌 다 `FontSize.xs` 다. */
const FS_XS = 11;

const SITES = [
  { key: 'recentConfirmText', style: 'recentConfirmText', lh: 17 },
  { key: 'recentWhere', style: 'recentWhere', lh: 17 },
  { key: 'hint', style: 'hint', lh: 18 },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('글쓰기 화면 안내 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SUPPORT_COMPOSE_LINE_HEIGHTS).toEqual({
      recentConfirmText: 17,
      recentWhere: 17,
      hint: 18,
    });
  });

  it('머리주석이 적은 fontSize 와 lineHeight 가 세 벌 다 맞다', () => {
    for (const s of SITES) {
      expect(SUPPORT_COMPOSE_LINE_HEIGHTS[s.key], s.key).toBe(s.lh);
    }
  });

  it('배율 1(기본)·115% 에서는 줄상자보다 넉넉했다 — 그 고객들에게는 결함이 0개였다', () => {
    for (const s of SITES) {
      for (const scale of [1, 1.15]) {
        expect(s.lh / (FS_XS * scale), `${s.key}@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      }
    }
  });

  it('130%·145% 에서는 줄상자보다 좁아졌다 — 윗줄 받침과 아랫줄이 닿는다', () => {
    for (const s of SITES) {
      for (const scale of [1.3, 1.45]) {
        expect(s.lh / (FS_XS * scale), `${s.key}@${scale}`).toBeLessThan(KO_MIN_RATIO);
      }
    }
  });

  it('★«잘린다» 고 말하지 않는다(§178)★ 145% 에서도 환산비는 1.00 위다 — 붙는 쪽이다', () => {
    for (const s of SITES) {
      expect(s.lh / (FS_XS * 1.45), s.key).toBeGreaterThan(1);
    }
  });

  it('배율만큼 키우면 130%·145% 에서도 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      for (const scale of [1.15, 1.3, 1.45]) {
        const fixed = scaledLineHeight(SUPPORT_COMPOSE_LINE_HEIGHTS[s.key], scale);
        expect(fixed / (FS_XS * scale), `${s.key}@${scale}`).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      }
    }
  });

  it('배율이 1 이하인 회에는 한 픽셀도 안 건드린다 — 없던 문제를 만들지 않는다', () => {
    for (const s of SITES) {
      for (const scale of [undefined, 0.85, 1]) {
        expect(scaledLineHeight(SUPPORT_COMPOSE_LINE_HEIGHTS[s.key], scale as number), s.key)
          .toBe(SUPPORT_COMPOSE_LINE_HEIGHTS[s.key]);
      }
    }
  });
});

describe('그 줄들이 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 폭·글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다(머리주석에 수를 적었다).
   * 여기서는 **그 결론이 서는 전제**를 못 박는다 :: 글귀가 짧아져 한 줄이 되어 버리면
   * 위 실측이 거짓이 되므로, 제품이 내는 글귀의 길이를 직접 잰다.
   */
  it('「지웁니다」 확인 문구는 318px 폭에서 두 줄이 될 만큼 길다', () => {
    const text = recentErrorClearConfirm([{} as never, {} as never, {} as never]);
    expect(text).toBeTruthy();
    // 「서버에 없는 기록이라 지우면 다시 볼 수 없습니다」가 이 문장의 값이다.
    expect(text).toContain('다시 볼 수 없습니다');
    expect((text as string).length).toBeGreaterThanOrEqual(40);
  });

  it('「이 폰에만 남는다」 안내는 좁은 flex 칸에서 여러 줄이 될 만큼 길다', () => {
    expect(RECENT_ERRORS_WHERE).toContain('이 폰에만');
    expect(RECENT_ERRORS_WHERE).toContain('운영자는 볼 수 없습니다');
    expect(RECENT_ERRORS_WHERE.length).toBeGreaterThanOrEqual(60);
  });

  it('지운 뒤 줄은 본문에 붙인 회에만 길어진다 — 짧은 회가 한 줄인 것을 숨기지 않는다', () => {
    const short = recentErrorClearedNote(3, false);
    const long = recentErrorClearedNote(3, true);
    expect(short).toBeTruthy();
    expect(long).toBeTruthy();
    // 짧은 회(23자)는 318px 에서 네 배율 다 한 줄이다 — 그 회에는 고칠 결함이 0개다.
    expect((short as string).length).toBeLessThan(30);
    expect((long as string).length).toBeGreaterThanOrEqual(60);
    expect(long).toContain('본문에서 지워 주세요');
  });

  it('버전을 못 읽은 회의 안내는 344px 에서 네 배율 다 두 줄이 될 만큼 길다', () => {
    const unknown = supportVersionNote(null, 'Android');
    expect(unknown).toContain('버전 없이 접수됩니다');
    expect(unknown.length).toBeGreaterThanOrEqual(45);
  });
});

describe('화면이 그 한 벌을 실제로 쓴다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  const code = src(SCREEN);

  it('한 벌을 들여오고 글씨 배율을 읽는다', () => {
    expect(code).toContain('SUPPORT_COMPOSE_LINE_HEIGHTS');
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('scaledLineHeight');
  });

  it('세 벌 다 `scaledLineHeight(...)` 로 배율을 먹인다', () => {
    for (const s of SITES) {
      expect(
        code.includes(`scaledLineHeight(SUPPORT_COMPOSE_LINE_HEIGHTS.${s.key}, fontScale)`),
        s.key,
      ).toBe(true);
    }
  });

  /**
   * ★셈만 해 두고 «안 먹이는» 회를 잡는다★ 위 시험은 배율을 먹인 값을 **만들었는가**
   * 까지만 본다. 그 값을 `<Text>` 에 안 넘기면 고객 화면은 한 픽셀도 안 바뀌는데도
   * 초록이 된다(되돌려 깨뜨려 보니 실제로 그랬다). 그리는 자리의 **개수**를 못 박는다.
   */
  it('그린 자리가 다섯이다 — 셈만 하고 안 먹인 자리가 0곳', () => {
    const count = (needle: string) => code.split(needle).length - 1;
    // 「지웁니다」 확인 문구 1곳.
    expect(count('{ lineHeight: composeLh.recentConfirmText }')).toBe(1);
    // 「이 폰에만 남는다」 + 「지운 뒤」 2곳.
    expect(count('{ lineHeight: composeLh.recentWhere }')).toBe(2);
    // 「함께 전송됩니다」 + 「운영자와 나만 봅니다」 2곳.
    expect(count('{ lineHeight: composeLh.hint }')).toBe(2);
  });

  it('배율을 안 먹인 맨 스타일로 그 다섯을 그리는 자리가 0곳이다', () => {
    for (const s of SITES) {
      expect(code.includes(`style={styles.${s.style}}`), s.style).toBe(false);
    }
  });

  it('★StyleSheet 에 그 세 줄 높이를 다시 적지 않았다★ 두 곳에 적으면 갈린다', () => {
    for (const s of SITES) {
      // 예: `recentConfirmText: { fontSize: FontSize.xs, …, lineHeight: 17 }`
      const decl = new RegExp(`\\b${s.style}:\\s*\\{[^}]*lineHeight`, 's');
      expect(decl.test(code), s.style).toBe(false);
    }
  });

  it('배율을 안 읽은 자리에 기본값을 지어 넣지 않았다 — 훅이 준 값을 그대로 쓴다', () => {
    expect(code).toMatch(/const\s*\{\s*fontScale\s*\}\s*=\s*useWindowDimensions\(\)/);
  });
});
