import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CRASH_NOTICE_LINE_HEIGHTS } from './crashNoticeLineHeight';
import { CRASH_REASON_LINE_HEIGHTS } from './crashReasonLineHeight';
import {
  CRASH_TRADING_NOTE,
  CRASH_REPORT_NOTE,
  CRASH_COPY_HINT,
  CRASH_KEPT_NOTE,
  crashRepeatNote,
  crashRestartFailedNote,
} from './appCrashNotice';
import { crashReportNote, crashSubmittedText, crashSubmitFailText } from './crashReportSubmit';

/**
 * ★큰글씨 고객이 «앱이 멈춘 화면»의 안내 일곱 줄을 붙은 덩어리로 받는다★
 *
 * 이 화면은 고객이 **아무것도 못 하게 된** 자리다. 여기 적힌 말이 안 읽히면 고객은
 * ⓐ 매매까지 같이 멈춘 줄 알고 ⓑ 오류가 저절로 접수된 줄 알고 ⓒ 스택이 앱을 끄면
 * 사라진다는 것을 모른 채 앱을 끈다 — 셋 다 이 화면이 애초에 막으려던 것이다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장들이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *   ⑶ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

const SCREEN = 'src/ui/AppErrorBoundary.tsx';

/** 키 · 그 줄의 `fontSize` · StyleSheet 이름 · 화면에 배선된 자리 수. */
const SITES = [
  { key: 'note', fontSize: 13, style: 'note', wired: 1 },
  { key: 'repeat', fontSize: 13, style: 'repeat', wired: 2 },
  { key: 'submitDoneNote', fontSize: 12.5, style: 'submitDoneNote', wired: 1 },
  { key: 'submitFailNote', fontSize: 12.5, style: 'submitFailNote', wired: 1 },
  { key: 'reportNote', fontSize: 13, style: 'reportNote', wired: 1 },
  { key: 'copyHint', fontSize: 12, style: 'copyHint', wired: 1 },
  { key: 'keptNote', fontSize: 12, style: 'keptNote', wired: 1 },
] as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('멈춘 화면 안내 일곱 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(CRASH_NOTICE_LINE_HEIGHTS).toEqual({
      note: 19,
      repeat: 19,
      submitDoneNote: 19,
      submitFailNote: 19,
      reportNote: 19,
      copyHint: 18,
      keptNote: 18,
    });
  });

  it('배율 1(기본)에서는 일곱 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(CRASH_NOTICE_LINE_HEIGHTS[s.key] / s.fontSize, s.key).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
    }
  });

  it('★어느 배율부터 무너지는지가 셋으로 갈린다 — 「일곱 다 115% 부터」가 아니다(§178)★', () => {
    // fs 13(비 1.4615) 셋은 115% 에 1.2709 로 이미 줄상자 아래다.
    // fs 12.5(비 1.52) 둘은 115% 에 1.3217 · fs 12(비 1.50) 둘은 1.3043 으로 **아직 위**고,
    // 130% 에 1.1692 · 1.1538 로 떨어진다. 그 사실대로 못 박는다.
    const breaksAt115 = ['note', 'repeat', 'reportNote'] as const;
    const breaksAt130 = ['submitDoneNote', 'submitFailNote', 'copyHint', 'keptNote'] as const;
    expect([...breaksAt115, ...breaksAt130].sort()).toEqual(SITES.map((s) => s.key).sort());

    for (const key of breaksAt115) {
      const s = SITES.find((x) => x.key === key)!;
      expect(CRASH_NOTICE_LINE_HEIGHTS[key] / (s.fontSize * 1.15), key).toBeLessThan(KO_MIN_RATIO);
    }
    for (const key of breaksAt130) {
      const s = SITES.find((x) => x.key === key)!;
      expect(
        CRASH_NOTICE_LINE_HEIGHTS[key] / (s.fontSize * 1.15),
        `${key}@115%`,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(CRASH_NOTICE_LINE_HEIGHTS[key] / (s.fontSize * 1.3), `${key}@130%`).toBeLessThan(
        KO_MIN_RATIO,
      );
    }
  });

  it('★145% 에서도 비가 1.00 «위»다 — 「글자가 잘린다」고 적지 않는다(§178)★', () => {
    for (const s of SITES) {
      const ratio = CRASH_NOTICE_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145);
      expect(ratio, s.key).toBeGreaterThan(1);
      expect(ratio, s.key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('배율만큼 키우면 115%·130%·145% 셋 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      for (const scale of [1.15, 1.3, 1.45]) {
        const fixed = scaledLineHeight(CRASH_NOTICE_LINE_HEIGHTS[s.key], scale);
        expect(fixed / (s.fontSize * scale), `${s.key}@${scale}`).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      }
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    for (const s of SITES) {
      const lh = CRASH_NOTICE_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });

  it('이웃 사유 줄 한 벌에서 값을 끌어다 쓰지 않았다 — 글자 크기가 다른 줄이다', () => {
    const code = src('src/lib/crashNoticeLineHeight.ts');
    // 머리주석에서 이웃을 **가리키기만** 하고, 값을 import 해 오는 자리는 0곳이다.
    expect(code).not.toContain("from './crashReasonLineHeight'");
    expect(code).not.toContain('import');
    // 사유 줄은 fs 14 / lh 20 이다 — 이 일곱 중 어느 것도 그 값이 아니다.
    expect(CRASH_REASON_LINE_HEIGHTS.reason).toBe(20);
    for (const s of SITES) {
      expect(CRASH_NOTICE_LINE_HEIGHTS[s.key], s.key).not.toBe(CRASH_REASON_LINE_HEIGHTS.reason);
    }
  });
});

describe('그 문장들이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  // 폭 320px = 360dp 화면 − `body` 의 `padding: 20` 좌우. 줄 수는
  // `.ai-team/measure-wrap-lines.py` 로 글꼴 실측해 셌다(머리주석에 그 표가 있다).
  // 여기서는 그 문장이 **여전히 그만큼 길다**는 것만 못 박는다 — 문구를 짧게 고친 날
  // 줄 수를 다시 재게 하려는 잣대다.
  it('네 배율 모두 여러 줄인 긴 문장들이 그대로 길다', () => {
    expect(CRASH_TRADING_NOTE.length).toBeGreaterThanOrEqual(90);
    expect(CRASH_REPORT_NOTE.length).toBeGreaterThanOrEqual(70);
    expect(CRASH_KEPT_NOTE.length).toBeGreaterThanOrEqual(120);
    expect(crashReportNote(true, CRASH_REPORT_NOTE).length).toBeGreaterThanOrEqual(90);
    expect(crashRepeatNote(2)!.length).toBeGreaterThanOrEqual(100);
    expect(crashRestartFailedNote(true)!.length).toBeGreaterThanOrEqual(90);
    expect(crashSubmittedText(123).length).toBeGreaterThanOrEqual(85);
    expect(crashSubmitFailText(new Error('Network request failed')).length).toBeGreaterThanOrEqual(
      130,
    );
    expect(crashSubmitFailText({ response: { status: 500 } }).length).toBeGreaterThanOrEqual(65);
  });

  it('130% 부터 두 줄이 되는 짧은 갈래 둘도 같은 값을 받는다 — 한 화면에 두 줄높이를 섞지 않는다', () => {
    // 「이 오류는 … 2번째입니다.」(28자)·「아래 내용을 길게 눌러 …」(30자) 는 100·115%
    // 에 한 줄이라 그 회에는 고칠 것이 0개다. 그래도 같은 스타일이므로 값을 안 가른다.
    expect(crashRepeatNote(2, { restartFailed: true })!.length).toBeLessThan(40);
    expect(CRASH_COPY_HINT.length).toBeLessThan(40);
    expect(CRASH_NOTICE_LINE_HEIGHTS.repeat).toBe(19);
    expect(CRASH_NOTICE_LINE_HEIGHTS.copyHint).toBe(18);
  });

  it('화면이 이 일곱 줄의 줄 수를 안 묶어 둔다 — 길면 길어지는 줄이다', () => {
    const code = src(SCREEN);
    expect(code).not.toContain('numberOfLines');
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 한 벌을 가져온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain("from '../lib/crashNoticeLineHeight'");
  });

  it('일곱 자리가 모두 배선되어 있다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      const needle = `CRASH_NOTICE_LINE_HEIGHTS.${s.key}`;
      expect(code.split(needle).length - 1, s.key).toBe(s.wired);
    }
    // 그 참조가 전부 `scaledLineHeight(` 안에 들어가 있다(그냥 갖다 쓴 자리가 0곳).
    expect(code.split('CRASH_NOTICE_LINE_HEIGHTS.').length - 1).toBe(
      SITES.reduce((n, s) => n + s.wired, 0),
    );
  });

  it('★이 파일의 literal lineHeight 가 0곳이다★ — 남겨 두면 두 값이 갈린다', () => {
    const code = src(SCREEN);
    const styles = code.slice(code.indexOf('const styles = StyleSheet.create({'));
    if (!styles) throw new Error(`${SCREEN} 의 StyleSheet 를 못 찾았다`);
    expect(styles).not.toContain('lineHeight');
  });

  it('일곱 줄의 글자 크기가 이 시험이 잰 수 그대로다 — 바뀌면 비를 다시 재야 한다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      const at = code.indexOf(`  ${s.style}: {`);
      if (at < 0) throw new Error(`${SCREEN} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      expect(code.slice(at, close), s.style).toContain(`fontSize: ${s.fontSize}`);
    }
  });
});
