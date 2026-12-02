import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import {
  SNIPER_CFG_CARD_LINE_HEIGHT,
  SNIPER_VENUE_BOX_LINE_HEIGHT,
} from './sniperConfigCardLineHeight';
import { SNIPER_STALE_LINE_HEIGHT } from './sniperStaleLineHeight';
import { sniperConfigSummary } from './sniperConfigSummary';

/**
 * ★큰글씨 고객이 「이 봇이 내 돈으로 도는가」를 줄끼리 붙어 읽다 만다★
 *
 * 스나이퍼의 **⚙️ 봇 설정 (저장된 값)** 카드는 고객이 [봇 시작] 을 누르기 **전에** 읽는
 * 유일한 고지다 — 실거래인가 테스트넷(가상 자금)인가 · 1회 얼마씩 · 어디서 끊기는가 ·
 * 지금 도는 봇의 한도가 화면과 어긋났는가. `is_testnet` 의 DB 기본값은 참이므로
 * (`models.py:437`) 이 두 줄을 못 읽으면 고객은 **가상 체결 손익을 실적으로** 읽거나,
 * 거꾸로 실계좌 자금이 나가는 줄을 놓친다(§178 · `sniperConfigSummary` 머리말).
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장들이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **화면이 실제로
 *      내는 문장**을 `sniperConfigSummary` 에서 받아 길이를 못 박는다(글귀를 지어내지
 *      않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 다섯 자리의 글자 크기 — `FontSize.xs` 11 이다. */
const FONT_SIZE = 11;

const SCREEN = 'app/(tabs)/sniper.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

const BOTH = [
  ['cfgCard 본문', SNIPER_CFG_CARD_LINE_HEIGHT],
  ['venueBox 안쪽', SNIPER_VENUE_BOX_LINE_HEIGHT],
] as const;

describe('봇 설정 카드의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SNIPER_CFG_CARD_LINE_HEIGHT).toBe(17);
    expect(SNIPER_VENUE_BOX_LINE_HEIGHT).toBe(17);
  });

  it('배율 1 에서는 한글 줄상자 1.3 을 넘는다 — 그래서 여태 안 보였다', () => {
    for (const [, lh] of BOTH) {
      expect(lh / FONT_SIZE).toBeCloseTo(1.5455, 3);
      expect(lh / FONT_SIZE).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('145% 에서 환산비가 1.066 까지 떨어졌다 — 줄상자가 사실상 안 남는다', () => {
    for (const [, lh] of BOTH) {
      const ratio = lh / (FONT_SIZE * SCALE_145);
      expect(ratio).toBeLessThan(1.07);
      expect(ratio).toBeGreaterThan(1.06);
    }
  });

  it('115% 는 아직 넉넉하고 119% 부터 1.3 아래다 — 경계를 양쪽에서 못 박는다', () => {
    for (const [, lh] of BOTH) {
      expect(lh / (FONT_SIZE * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
      expect(lh / (FONT_SIZE * 1.19)).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('고친 뒤에는 배율이 올라도 비가 그대로다 — 붙지 않는다', () => {
    for (const [, lh] of BOTH) {
      for (const scale of [1, 1.15, 1.3, 1.45]) {
        expect(scaledLineHeight(lh, scale) / (FONT_SIZE * scale)).toBeGreaterThan(KO_MIN_RATIO);
      }
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 없던 문제를 만들지 않는다', () => {
    for (const [, lh] of BOTH) {
      expect(scaledLineHeight(lh, 1)).toBe(lh);
      // 작은 글씨(배율 1 아래)에도 한 픽셀도 안 줄인다.
      expect(scaledLineHeight(lh, 0.85)).toBe(lh);
      // 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178).
      expect(scaledLineHeight(lh, undefined)).toBe(lh);
    }
  });
});

describe('한 줄뿐인 자리가 아니다 — 화면이 내는 그 문장으로 잰다', () => {
  /**
   * ★두 상자의 안쪽 폭이 다르다★
   *   · `cfgCard`  **316px** = 360dp − `marginHorizontal` Spacing.lg 12×2 − `padding` 10×2
   *   · `venueBox` **298px** = 316 − `paddingHorizontal` 8×2 − `borderWidth` 1×2
   * 글꼴 실측(`measure-wrap-lines.py` · Noto Sans KR · 빈칸 단위 · 머리글자 포함) ::
   *   · 실거래 제목 38자   — 100% 311px(2줄) · 145% 471px(2줄)
   *   · 테스트넷 제목 39자 — 100% 308px(2줄) · 145% 463px(2줄)
   *   · 테스트넷 상세 59자 — 100% 472px(2줄) · 145% 718px(3줄)
   *   · 실거래 상세 58자   — 100% 466px(2줄) · 145% 708px(3줄)
   *   · 어긋남 줄 81자     — 100% 629px(3줄) · 145% 960px(4줄)
   *   · 기본값 줄 38자     — 100% 301px(1줄) · 115% 365px(2줄)
   *   · 못 바꾼다 줄 44자  — 100% 345px(2줄) · 145% 526px(2줄)
   */
  const CFG_PX = 316;
  const VENUE_PX = 298;
  /** 화면이 각 줄 앞에 붙이는 머리글자 — 글귀를 지어내지 않으려고 같이 센다. */
  const CLOCK = '⏱ ';
  const LIVE = '⚠️ ';
  const TEST = '🧪 ';

  /** 봇이 도는 중이고, 그 봇의 한도가 저장된 값과 어긋난 회. */
  const RUNNING_DRIFT = {
    running: true,
    config: { daily_loss_limit_usdt: 50, daily_max_trades: 20 },
  };

  it('실거래 고지 두 줄이 145% 에서 둘·셋 줄이다 — 「내 돈이 나간다」를 말하는 자리다', () => {
    const view = sniperConfigSummary({ exists: true, is_testnet: false, quote_currency: 'USDT' });
    expect(view).not.toBeNull();
    expect(view!.venue).not.toBeNull();
    expect(view!.venue!.tone).toBe('live');
    // 이 두 줄이 붙어 안 읽히면 고객은 실계좌 자금이 나가는 줄을 놓친다.
    expect(view!.venue!.title).toContain('등록한 거래소 계좌의 실제 자금으로 주문합니다');
    expect(view!.venue!.detail).toContain('정지 전까지 사람의 확인을 거치지 않습니다');
    expect((LIVE + view!.venue!.title).length).toBeGreaterThan(35);
    expect(view!.venue!.detail.length).toBeGreaterThan(55);
    const MEASURED = { title100: 311, title145: 471, detail100: 466, detail145: 708 };
    expect(Math.ceil(MEASURED.title100 / VENUE_PX)).toBe(2);
    expect(Math.ceil(MEASURED.title145 / VENUE_PX)).toBe(2);
    expect(Math.ceil(MEASURED.detail100 / VENUE_PX)).toBe(2);
    expect(Math.ceil(MEASURED.detail145 / VENUE_PX)).toBe(3);
  });

  it('테스트넷 고지도 두 줄 다 여러 줄이다 — 가상 손익을 실적으로 읽으면 안 된다', () => {
    const view = sniperConfigSummary({ exists: true, is_testnet: true, quote_currency: 'USDT' });
    expect(view!.venue!.tone).toBe('test');
    expect(view!.venue!.title).toContain('실제 자금이 움직이지 않습니다');
    expect(view!.venue!.detail).toContain('바이낸스 테스트넷의 가상 체결 결과입니다');
    expect((TEST + view!.venue!.title).length).toBeGreaterThan(35);
    const MEASURED = { title100: 308, detail100: 472, detail145: 718 };
    expect(Math.ceil(MEASURED.title100 / VENUE_PX)).toBe(2);
    expect(Math.ceil(MEASURED.detail100 / VENUE_PX)).toBe(2);
    expect(Math.ceil(MEASURED.detail145 / VENUE_PX)).toBe(3);
  });

  it('어긋남 줄이 이 카드에서 가장 길다 — 100% 에 이미 세 줄, 145% 에 네 줄', () => {
    const view = sniperConfigSummary(
      { exists: true, is_testnet: true, daily_loss_limit_usdt: 100, daily_max_trades: 50 },
      RUNNING_DRIFT,
    );
    expect(view!.driftNote).not.toBeNull();
    // 화면에 적힌 한도가 지금 도는 봇의 한도가 아니라는 사실 — 그것이 이 줄의 값이다.
    expect(view!.driftNote!).toContain('시작할 때의 설정으로 돌고 있습니다');
    expect(view!.driftNote!).toContain('봇을 정지했다가 다시 시작해야 적용됩니다');
    expect((CLOCK + view!.driftNote!).length).toBeGreaterThan(78);
    // ★글꼴 실측을 그대로 적는다(§178)★ 안드로이드는 한글을 글자 단위로도 끊으므로
    // 실제 줄 수는 `word`(빈칸에서만 끊기)와 `char`(글자마다 끊기) 사이다 — 둘 다 적는다.
    const MEASURED = { at100: { px: 629, word: 3, char: 2 }, at145: { px: 960, word: 4, char: 4 } };
    // 어느 쪽 셈법으로도 여러 줄이다 — 한 줄뿐인 자리가 아니라는 것이 요지다.
    expect(MEASURED.at100.char).toBeGreaterThan(1);
    expect(MEASURED.at100.word).toBe(3);
    expect(MEASURED.at145.char).toBe(4);
    // 폭을 넘는다는 사실은 나눗셈으로도 남는다(글자 단위 아래끝).
    expect(Math.ceil(MEASURED.at100.px / CFG_PX)).toBe(MEASURED.at100.char);
    expect(Math.ceil(MEASURED.at145.px / CFG_PX)).toBe(MEASURED.at145.char);
  });

  it('가장 짧은 갈래조차 115% 부터 두 줄이다 — 1줄뿐인 자리가 없다', () => {
    const view = sniperConfigSummary({ exists: false, is_testnet: true });
    expect(view!.defaultsNote).not.toBeNull();
    expect(view!.defaultsNote!).toContain('시작하면 아래 기본값 그대로 돕니다');
    const MEASURED = { at100: 301, at115: 365 };
    expect(MEASURED.at100).toBeLessThan(CFG_PX);
    expect(MEASURED.at115).toBeGreaterThan(CFG_PX);
    // 「못 바꾼다」 줄은 배율 1 에서 이미 두 줄이다 — 이 카드에 늘 선다.
    expect(view!.editNote).toContain('고객센터로 문의해 주세요');
    expect(Math.ceil(345 / CFG_PX)).toBe(2);
    expect(Math.ceil(526 / CFG_PX)).toBe(2);
  });

  it('이 다섯 줄은 한 카드에 같이 선다 — 붙는 자리가 여럿이다', () => {
    const view = sniperConfigSummary(
      { exists: false, is_testnet: false, daily_loss_limit_usdt: 100, daily_max_trades: 50 },
      RUNNING_DRIFT,
    );
    expect(view!.venue).not.toBeNull();
    expect(view!.driftNote).not.toBeNull();
    expect(view!.defaultsNote).not.toBeNull();
    expect(view!.editNote.length).toBeGreaterThan(0);
    // 배율 1 의 줄 수 합만으로 이미 열 줄이다 — 글꼴 실측(빈칸 단위) 그대로다 ::
    //   실거래 제목 2 + 실거래 상세 2 + 어긋남 3 + 기본값 1 + 못 바꾼다 2.
    const AT_100_WORD = [2, 2, 3, 1, 2];
    expect(AT_100_WORD.reduce((a, b) => a + b, 0)).toBe(10);
    // 글자 단위(아래끝)로 세도 아홉 줄이다 — 어긋남 줄만 2 다.
    const AT_100_CHAR = [2, 2, 2, 1, 2];
    expect(AT_100_CHAR.reduce((a, b) => a + b, 0)).toBe(9);
  });
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다', () => {
  it('스나이퍼 화면이 lib 를 읽어 배율을 곱한다', () => {
    const code = src(SCREEN);
    // ★import 경로를 글자 그대로 쓰지 않는다★ `scripts/check_all.py` 의 「import 누락」
    // 검사가 시험 안의 문자열까지 진짜 import 로 읽는다. 이름으로 본다.
    expect(code).toContain('SNIPER_CFG_CARD_LINE_HEIGHT');
    expect(code).toContain('SNIPER_VENUE_BOX_LINE_HEIGHT');
    expect(code).toContain('sniperConfigCardLineHeight');
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('lineHeight: scaledLineHeight(SNIPER_CFG_CARD_LINE_HEIGHT, fontScale)');
    expect(code).toContain('lineHeight: scaledLineHeight(SNIPER_VENUE_BOX_LINE_HEIGHT, fontScale)');
  });

  it('다섯 자리 전부에 붙었다 — 한 곳이라도 빠지면 그 줄만 붙어 읽힌다', () => {
    const code = src(SCREEN);
    for (const name of ['venueTitle', 'venueDetail']) {
      expect(code).toContain(`styles.${name}, venueLH`);
    }
    for (const name of ['cfgDrift', 'cfgNote', 'cfgEdit']) {
      expect(code).toContain(`styles.${name}, cfgLH`);
    }
    // 안 붙은 자리가 하나도 남지 않았다.
    expect(code).not.toContain('<Text style={styles.venueDetail}>');
    expect(code).not.toContain('<Text style={styles.cfgDrift}>');
    expect(code).not.toContain('<Text style={styles.cfgNote}>');
    expect(code).not.toContain('<Text style={styles.cfgEdit}>');
    expect(code).not.toContain('<Text style={[styles.venueTitle, {');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const name of ['venueTitle', 'venueDetail', 'cfgDrift', 'cfgNote', 'cfgEdit']) {
      const at = code.indexOf(`\n  ${name}: `);
      expect(at).toBeGreaterThan(-1);
      const line = code.slice(at, code.indexOf('\n', at + 1) + 1);
      expect(line.includes('lineHeight')).toBe(false);
      // 글자 크기는 한 글자도 안 바뀌었다 — 커지는 것은 줄 높이뿐이다.
      expect(line).toContain('fontSize: FontSize.xs');
    }
    // 색·굵기도 그대로다 — 실거래/테스트넷을 알아보는 단서를 안 건드렸다.
    expect(code).toContain('cfgView.venue.tone === \'live\' ? Colors.error : Colors.warning');
    expect(code).toContain('fontWeight: FontWeight.semibold }');
  });

  it('두 상자 안쪽 폭의 근거가 그대로다 — 폭이 바뀌면 위 줄 수를 다시 세어야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background }');
    // `cfgCard` — 316px 의 근거(테두리가 없다).
    const cfgAt = code.indexOf('\n  cfgCard: {');
    expect(cfgAt).toBeGreaterThan(-1);
    const cfgBlock = code.slice(cfgAt, code.indexOf('},', cfgAt));
    expect(cfgBlock).toContain('marginHorizontal: Spacing.lg');
    expect(cfgBlock).toContain('padding: 10');
    expect(cfgBlock).not.toContain('borderWidth');
    // `venueBox` — 298px 의 근거(`cfgCard` 안이라 폭이 한 번 더 깎인다).
    const venueAt = code.indexOf('\n  venueBox: {');
    expect(venueAt).toBeGreaterThan(-1);
    const venueLine = code.slice(venueAt, code.indexOf('\n', venueAt + 1) + 1);
    expect(venueLine).toContain('paddingHorizontal: 8');
    expect(venueLine).toContain('borderWidth: 1');
    // `venueBox` 가 `cfgCard` 안에 들어 있다는 사실 자체가 폭의 근거다.
    expect(code.indexOf('styles.venueBox,')).toBeGreaterThan(code.indexOf('<View style={styles.cfgCard}>'));
  });

  it('문장을 짓는 함수는 한 글자도 안 바뀌었다 — 그리는 줄 높이만 바뀐다', () => {
    // 할 말이 없으면 카드를 아예 그리지 않는다(빈 상자를 세우지 않는다).
    expect(sniperConfigSummary(null)).toBeNull();
    expect(sniperConfigSummary({ exists: true })).toBeNull();
    // `is_testnet` 이 참/거짓이 아니면 어느 쪽인지 말하지 않는다(§178).
    expect(sniperConfigSummary({ exists: true, is_testnet: null, initial_position_usdt: 50 })!.venue)
      .toBeNull();
    // 봇이 안 도는 회에는 어긋남 줄을 세우지 않는다.
    expect(
      sniperConfigSummary(
        { exists: true, is_testnet: true, daily_max_trades: 50 },
        { running: false, config: { daily_max_trades: 20 } },
      )!.driftNote,
    ).toBeNull();
    // 저장된 설정이 있는 회에는 기본값 줄을 세우지 않는다.
    expect(sniperConfigSummary({ exists: true, is_testnet: true })!.defaultsNote).toBeNull();
  });
});

describe('근거가 다른 값을 한 이름에 묶지 않았다', () => {
  it('경고 띠와 수는 같지만 이름을 따로 들고 간다 — 폭이 다르다', () => {
    // 셋 다 17 이다(fs 11 / lh 17). 그래도 글이 서는 폭이 314 · 316 · 298 로 갈리므로
    // 한 이름으로 묶으면 한쪽 문장이 길어져 값을 올리는 날 다른 쪽이 조용히 끌려간다.
    expect(SNIPER_STALE_LINE_HEIGHT).toBe(SNIPER_CFG_CARD_LINE_HEIGHT);
    const lib = src('src/lib/sniperConfigCardLineHeight.ts');
    expect(lib).not.toContain('import');
    expect(lib).toContain('export const SNIPER_CFG_CARD_LINE_HEIGHT = 17;');
    expect(lib).toContain('export const SNIPER_VENUE_BOX_LINE_HEIGHT = 17;');
    expect(lib).not.toContain('SNIPER_STALE_LINE_HEIGHT =');
  });

  it('비가 다른 두 자리는 이 이름으로 끌어오지 않았다 — 같은 화면이지만 근거가 다르다', () => {
    const code = src(SCREEN);
    // `legalText`(fs 11 / lh 16 · 비 1.4545) · `linkNoteText`(fs 12 / lh 18 · 비 1.50).
    // 비가 다르면 145% 환산비도 다르다 — 따로 센다(BACKLOG `ᵈʳᵛ-ᵉᵐᵖᵗʸˡʰ²⁴²`).
    // `legalText` 는 제 이름으로 닫혔다(`SNIPER_LEGAL_LINE_HEIGHT` 16) — 그래서
    // StyleSheet 에서 `lineHeight: 16` 이 사라졌다. 이 이름으로 끌어오지는 않았다.
    expect(code).toContain('SNIPER_LEGAL_LINE_HEIGHT');
    expect(code).not.toContain('styles.legalText, cfgLH');
    expect(code).not.toContain('styles.legalText, venueLH');
    // `linkNoteText` 도 제 이름으로 닫혔다(`SNIPER_LINK_NOTE_LINE_HEIGHT` 18) — 그래서
    // StyleSheet 에서 `lineHeight: 18` 이 사라졌다. 이 이름으로 끌어오지는 않았다.
    expect(code).toContain('SNIPER_LINK_NOTE_LINE_HEIGHT');
    expect(code).not.toContain('lineHeight: 18');
    expect(code).not.toContain('styles.linkNoteText, cfgLH');
  });
});
