import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SNIPER_LEGAL_LINE_HEIGHT } from './sniperLegalLineHeight';
import { SNIPER_STALE_LINE_HEIGHT } from './sniperStaleLineHeight';
import { SNIPER_HALT_LINE_HEIGHT } from './sniperHaltLineHeight';
import {
  SNIPER_CFG_CARD_LINE_HEIGHT,
  SNIPER_VENUE_BOX_LINE_HEIGHT,
} from './sniperConfigCardLineHeight';

/**
 * ★큰글씨 고객이 「이 봇이 내 돈으로 주문을 내는가」를 줄끼리 붙어 읽다 만다★
 *
 * 스나이퍼 화면의 법적 안내 띠는 [봇 시작] 바로 아래에 **늘 서 있는** 한 벌이고,
 * 이 화면에서 환산비가 **가장 낮은** 자리다(145% 에서 1.003 — 1.00 에 닿기 직전).
 * 붙어 읽히다 만 고객은 봇이 알아서 주문까지 낸다고 믿고 [예약 매매] 를 등록하지
 * 않는다. 게다가 이 문장은 이 제품이 **자동매매가 아니라 시스템 트레이딩**임을
 * 알리는 고지다 — 읽히지 않는 고지는 고지가 아니다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **화면이 실제로
 *      내는 그 문장**을 소스에서 읽어 길이를 못 박는다(글귀를 지어내지 않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리의 글자 크기 — `FontSize.xs` 11 이다. */
const FONT_SIZE = 11;
/** 배너 안쪽 폭 — 360dp − Spacing.lg 12×2 − paddingHorizontal 10×2 − borderWidth 1×2. */
const INNER_PX = 314;

const SCREEN = 'app/(tabs)/sniper.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 화면이 내는 그 한 벌을 **소스에서** 꺼낸다 — 글귀를 지어내지 않는다. */
function legalSentence(): string {
  const code = src(SCREEN);
  const m = code.match(/<Text style=\{\[styles\.legalText[^\]]*\]\}>\s*([\s\S]*?)\s*<\/Text>/);
  if (!m) throw new Error('법적 안내 문장을 소스에서 못 찾았다');
  return m[1].replace(/\s+/g, ' ').trim();
}

describe('법적 안내 띠의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SNIPER_LEGAL_LINE_HEIGHT).toBe(16);
  });

  it('배율 1 에서는 한글 줄상자 1.3 을 넘는다 — 그래서 여태 안 보였다', () => {
    expect(SNIPER_LEGAL_LINE_HEIGHT / FONT_SIZE).toBeCloseTo(1.4545, 3);
    expect(SNIPER_LEGAL_LINE_HEIGHT / FONT_SIZE).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('145% 환산비가 1.003 이다 — 이 화면에서 가장 낮고 1.00 에 닿기 직전이다', () => {
    const ratio = SNIPER_LEGAL_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    expect(ratio).toBeLessThan(1.004);
    expect(ratio).toBeGreaterThan(1.0);
    // 같은 화면의 나머지 넷(lh 17 · 환산 1.066)보다 낮다 — 여기가 이 파일의 바닥이다.
    for (const other of [
      SNIPER_STALE_LINE_HEIGHT,
      SNIPER_HALT_LINE_HEIGHT,
      SNIPER_CFG_CARD_LINE_HEIGHT,
      SNIPER_VENUE_BOX_LINE_HEIGHT,
    ]) {
      expect(ratio).toBeLessThan(other / (FONT_SIZE * SCALE_145));
    }
  });

  it('145.5% 부터는 글자가 줄상자 밖으로 나간다 — 잘리는 구간이 바로 옆이다', () => {
    // 비 1.4545 가 곧 「1.00 이 되는 배율」이다.
    expect(SNIPER_LEGAL_LINE_HEIGHT / (FONT_SIZE * 1.46)).toBeLessThan(1.0);
  });

  it('110% 는 아직 넉넉하고 112% 부터 1.3 아래다 — 경계를 양쪽에서 못 박는다', () => {
    expect(SNIPER_LEGAL_LINE_HEIGHT / (FONT_SIZE * 1.1)).toBeGreaterThan(KO_MIN_RATIO);
    expect(SNIPER_LEGAL_LINE_HEIGHT / (FONT_SIZE * 1.12)).toBeLessThan(KO_MIN_RATIO);
  });

  it('고친 뒤에는 배율이 올라도 비가 그대로다 — 붙지 않는다', () => {
    for (const scale of [1, 1.15, 1.3, 1.45, 1.6]) {
      const lh = scaledLineHeight(SNIPER_LEGAL_LINE_HEIGHT, scale);
      expect(lh / (FONT_SIZE * scale)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 없던 문제를 만들지 않는다', () => {
    expect(scaledLineHeight(SNIPER_LEGAL_LINE_HEIGHT, 1)).toBe(SNIPER_LEGAL_LINE_HEIGHT);
    // 작은 글씨(배율 1 아래)에도 한 픽셀도 안 줄인다.
    expect(scaledLineHeight(SNIPER_LEGAL_LINE_HEIGHT, 0.85)).toBe(SNIPER_LEGAL_LINE_HEIGHT);
    // 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178).
    expect(scaledLineHeight(SNIPER_LEGAL_LINE_HEIGHT, undefined)).toBe(SNIPER_LEGAL_LINE_HEIGHT);
  });
});

describe('한 줄뿐인 자리가 아니다 — 화면이 내는 그 문장으로 잰다', () => {
  /**
   * 글꼴 실측(`measure-wrap-lines.py` · Noto Sans KR · 빈칸 단위 · 폭 314px · fs 11) ::
   *   · 85자 — 100% 653px **3줄** · 115% 792px **3줄** · 130% 851px **3줄** ·
   *            145% 988px **4줄**
   */
  const MEASURED = { px100: 653, px115: 792, px130: 851, px145: 988 };

  it('배율 1 에서 이미 세 줄이고 145% 에서 네 줄이다', () => {
    expect(Math.ceil(MEASURED.px100 / INNER_PX)).toBe(3);
    expect(Math.ceil(MEASURED.px115 / INNER_PX)).toBe(3);
    expect(Math.ceil(MEASURED.px130 / INNER_PX)).toBe(3);
    expect(Math.ceil(MEASURED.px145 / INNER_PX)).toBe(4);
  });

  it('그 문장이 여전히 그 문장이다 — 짧아지면 위 줄 수를 다시 세어야 한다', () => {
    const s = legalSentence();
    expect(s.length).toBeGreaterThanOrEqual(80);
    // 고객이 잘못 읽으면 돈이 걸리는 두 마디 — 이것이 이 자리의 값이다.
    expect(s).toContain('주문을 내지 않습니다');
    expect(s).toContain('[예약 매매]');
  });

  it('컴플라이언스 문구를 한 글자도 안 건드렸다 — 「자동매매」가 아니다', () => {
    const s = legalSentence();
    expect(s).toContain('시스템 트레이딩');
    expect(s).not.toContain('자동매매');
  });
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다', () => {
  it('스나이퍼 화면이 lib 를 읽어 배율을 곱한다', () => {
    const code = src(SCREEN);
    // ★import 경로를 글자 그대로 쓰지 않는다★ `scripts/check_all.py` 의 「import 누락」
    // 검사가 시험 안의 문자열까지 진짜 import 로 읽어 깨진 경로로 센다. 이름으로 본다.
    expect(code).toContain('SNIPER_LEGAL_LINE_HEIGHT }');
    expect(code).toContain('sniperLegalLineHeight');
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('lineHeight: scaledLineHeight(SNIPER_LEGAL_LINE_HEIGHT, fontScale)');
  });

  it('그 한 자리에 붙었고 안 붙은 자리가 안 남았다', () => {
    const code = src(SCREEN);
    expect(code.split('<Text style={[styles.legalText, legalLH]}>').length - 1).toBe(1);
    expect(code).not.toContain('<Text style={styles.legalText}>');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    const at = code.indexOf('\n  legalText: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block.includes('lineHeight')).toBe(false);
    // 글자 크기는 한 글자도 안 바뀌었다 — 커지는 것은 줄 높이뿐이다.
    expect(block).toContain('fontSize: FontSize.xs');
    // 색도 그대로다 — 안내 띠임을 알아보는 단서를 안 건드렸다.
    expect(block).toContain('color: Colors.textSecondary');
  });

  it('배너 안쪽 폭의 근거가 그대로다 — 폭이 바뀌면 위 줄 수를 다시 세어야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background }');
    const at = code.indexOf('\n  legalBanner: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    expect(block).toContain('marginHorizontal: Spacing.lg');
    expect(block).toContain('paddingHorizontal: 10');
    expect(block).toContain('borderWidth: 1');
  });
});

describe('근거가 다른 값을 한 이름에 묶지 않았다', () => {
  it('같은 화면의 나머지 넷과 수가 아예 다르다 — 끌어올 수 없다', () => {
    for (const other of [
      SNIPER_STALE_LINE_HEIGHT,
      SNIPER_HALT_LINE_HEIGHT,
      SNIPER_CFG_CARD_LINE_HEIGHT,
      SNIPER_VENUE_BOX_LINE_HEIGHT,
    ]) {
      expect(SNIPER_LEGAL_LINE_HEIGHT).not.toBe(other);
    }
    const code = src(SCREEN);
    for (const lh of ['staleLH', 'haltLH', 'cfgLH', 'venueLH']) {
      expect(code).not.toContain(`styles.legalText, ${lh}`);
    }
  });

  it('lib 가 다른 값에 기대지 않는다 — 혼자 선다', () => {
    const lib = src('src/lib/sniperLegalLineHeight.ts');
    expect(lib).not.toContain('import');
    expect(lib).toContain('export const SNIPER_LEGAL_LINE_HEIGHT = 16;');
  });

  it('같은 화면의 `linkNoteText` 를 이 이름으로 끌어오지 않았다 — 비가 다르다', () => {
    // `linkNoteText` 는 fs 12 / lh 18(비 1.50)이라 이 자리(1.4545)와 다르다.
    // 이제 제 이름(`SNIPER_LINK_NOTE_LINE_HEIGHT` 18)으로 닫혔다 — 이 이름으로 끌어오지
    // 않았다는 사실은 그대로다(`sniperLinkNoteLineHeight.test.ts` 가 저쪽을 본다).
    const code = src(SCREEN);
    expect(code).not.toContain('styles.linkNoteText, legalLH');
    expect(code).toContain('styles.linkNoteText, linkNoteLH');
  });
});
