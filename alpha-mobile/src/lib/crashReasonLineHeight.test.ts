import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CRASH_REASON_LINE_HEIGHTS } from './crashReasonLineHeight';
import { NETWORK_FAIL_TEXT, NOT_LOGGED_IN_ACTION_TEXT } from './apiErrorText';
import { crashReason } from './appCrashNotice';

/**
 * ★큰글씨 고객이 앱이 멈춘 화면에서 «왜 멈췄는지»를 잘린 줄로 읽는다★
 *
 * `src/ui/AppErrorBoundary.tsx` 의 `reason` 은 이 화면에서 **사유를 말하는 유일한
 * 줄**이다. 나머지는 안내다(「매매는 계속된다」·되풀이 횟수·보고서 붙여 달라).
 * 잘리면 고객은 「앱이 멈췄습니다」만 읽고, 고객 게시판에도 「그냥 안 됩니다」밖에
 * 적을 수 없다 — 이 화면이 애초에 막으려던 그 자리로 되돌아간다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      여기는 `numberOfLines` 가 없고, 화면이 실제로 그리는 사유 문장이 길다.
 *   ⑶ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/** 한 화면 한 자리다 — 키 · 그 줄의 `fontSize` · StyleSheet 이름. */
const SCREEN = 'src/ui/AppErrorBoundary.tsx';
const SITE = { key: 'reason', fontSize: 14, style: 'reason' } as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('멈춘 화면 사유 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(CRASH_REASON_LINE_HEIGHTS).toEqual({ reason: 20 });
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(CRASH_REASON_LINE_HEIGHTS.reason / SITE.fontSize).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 줄 높이가 글자보다도 작아졌다 — 위아래가 잘리는 쪽이다', () => {
    expect(CRASH_REASON_LINE_HEIGHTS.reason / (SITE.fontSize * SCALE_145)).toBeLessThan(1);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(CRASH_REASON_LINE_HEIGHTS.reason, SCALE_145);
    expect(fixed / (SITE.fontSize * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('115%·130% 에서도 줄상자를 되찾는다 — 145% 만 고친 것이 아니다', () => {
    for (const scale of [1.15, 1.3]) {
      const fixed = scaledLineHeight(CRASH_REASON_LINE_HEIGHTS.reason, scale);
      expect(fixed / (SITE.fontSize * scale), String(scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = CRASH_REASON_LINE_HEIGHTS.reason;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
  });
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  // 폭 320px = 360dp 화면 − `body` 좌우 여백 20×2. 줄 수는
  // `.ai-team/measure-wrap-lines.py` 로 글꼴 실측해 셌다(이 수는 그 결과다).
  it('화면이 사유 줄의 줄 수를 안 묶어 둔다 — 길면 길어지는 줄이다', () => {
    const code = src(SCREEN);
    const at = code.indexOf('{reason ? (');
    if (at < 0) throw new Error(`${SCREEN} 에서 사유 줄을 못 찾았다`);
    const close = code.indexOf(') : null}', at);
    if (close < 0) throw new Error(`${SCREEN} 의 사유 줄이 닫히는 곳을 못 찾았다`);
    expect(code.slice(at, close)).not.toContain('numberOfLines');
  });

  it('가장 흔한 두 사유가 320px 에서 여러 줄이 되는 길이다', () => {
    // 글꼴 실측(Noto Sans KR) :: 네트워크 실패 문장은 네 배율 다 3줄, 로그인 문장은 2줄.
    // 여기서는 그 문장이 **여전히 그만큼 길다**는 것만 못 박는다 — 문구를 짧게 고친 날
    // 줄 수를 다시 재게 하려는 잣대다.
    expect(NETWORK_FAIL_TEXT.length).toBeGreaterThanOrEqual(50);
    expect(NOT_LOGGED_IN_ACTION_TEXT.length).toBeGreaterThanOrEqual(25);
  });

  it('그 문장들이 실제로 이 줄에 실린다 — 사유를 뽑는 함수가 그대로 돌려준다', () => {
    expect(crashReason(new Error(NETWORK_FAIL_TEXT))).toBe(NETWORK_FAIL_TEXT);
    expect(crashReason(new Error('Cannot read property \'symbol\' of undefined'))).toBe(
      "Cannot read property 'symbol' of undefined",
    );
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 잘린다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('crashReasonLineHeight');
  });

  it('사유 줄이 배선되어 있다', () => {
    const code = src(SCREEN);
    const needle = `lineHeight: scaledLineHeight(CRASH_REASON_LINE_HEIGHTS.${SITE.key}, fontScale)`;
    expect(code.split(needle).length - 1).toBe(1);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    const code = src(SCREEN);
    const at = code.indexOf(`${SITE.style}: {`);
    if (at < 0) throw new Error(`${SCREEN} 의 ${SITE.style} 스타일 블록을 못 찾았다`);
    const close = code.indexOf('},', at);
    if (close < 0) throw new Error(`${SCREEN} 의 ${SITE.style} 블록이 닫히는 곳을 못 찾았다`);
    expect(code.slice(at, close)).not.toContain('lineHeight');
  });

  it('그 줄의 글자 크기가 이 시험이 잰 수 그대로다 — 바뀌면 비를 다시 재야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain(`${SITE.style}: { color: Colors.warning, fontSize: ${SITE.fontSize} }`);
  });
});
