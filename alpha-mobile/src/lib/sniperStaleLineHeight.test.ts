import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SNIPER_STALE_LINE_HEIGHT } from './sniperStaleLineHeight';
import { SNIPER_HALT_LINE_HEIGHT } from './sniperHaltLineHeight';
import {
  sniperStaleNote,
  sniperStaleValuesNote,
  sniperStalePositionsNote,
} from './sniperPanelState';
import { sniperConfigLoadNote } from './sniperConfigSummary';
import { sniperTradeLoadView } from './sniperTradeLoad';

/**
 * ★큰글씨 고객이 「이 수가 지금 값인가」를 줄끼리 붙어 읽다 만다★
 *
 * 스나이퍼 화면의 점선 경고 띠 다섯은 전부 한 가지를 말한다 — **«화면에 서 있는 수가
 * 지금 값이 아니다»**. 고객은 이 화면의 초록 누적 손익·승률·`TP`·`SL` 을 보고 실거래소에
 * 주문을 내는 봇을 끌지 정한다. 그 경고가 붙어 흐려지면 낡은 수를 현재값으로 읽고
 * **손절이 아직 살아 있다고 믿는다**(§178). 값을 지우지 않고 「언제 것인지」를 밝히는
 * 것이 이 앱의 규약이니(`sniperPanelState` 머리말), 그 줄을 **읽히게 하는 것**이 곧
 * 규약의 나머지 절반이다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장들이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **화면이 실제로
 *      내는 문장**을 그 판정 함수에서 받아 길이를 못 박는다(글귀를 지어내지 않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리의 글자 크기 — `FontSize.xs` 11 이다. */
const FONT_SIZE = 11;

const SCREEN = 'app/(tabs)/sniper.tsx';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('「지금 값이 아니다」 띠의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SNIPER_STALE_LINE_HEIGHT).toBe(17);
  });

  it('배율 1 에서는 한글 줄상자 1.3 을 넘는다 — 그래서 여태 안 보였다', () => {
    expect(SNIPER_STALE_LINE_HEIGHT / FONT_SIZE).toBeCloseTo(1.5455, 3);
    expect(SNIPER_STALE_LINE_HEIGHT / FONT_SIZE).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('145% 에서 환산비가 1.066 까지 떨어졌다 — 줄상자가 사실상 안 남는다', () => {
    const ratio = SNIPER_STALE_LINE_HEIGHT / (FONT_SIZE * SCALE_145);
    expect(ratio).toBeLessThan(1.07);
    expect(ratio).toBeGreaterThan(1.06);
  });

  it('115% 는 아직 넉넉하고 119% 부터 1.3 아래다 — 경계를 양쪽에서 못 박는다', () => {
    expect(SNIPER_STALE_LINE_HEIGHT / (FONT_SIZE * 1.15)).toBeGreaterThan(KO_MIN_RATIO);
    expect(SNIPER_STALE_LINE_HEIGHT / (FONT_SIZE * 1.19)).toBeLessThan(KO_MIN_RATIO);
  });

  it('고친 뒤에는 배율이 올라도 비가 그대로다 — 붙지 않는다', () => {
    for (const scale of [1, 1.15, 1.3, 1.45]) {
      const lh = scaledLineHeight(SNIPER_STALE_LINE_HEIGHT, scale);
      expect(lh / (FONT_SIZE * scale)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 없던 문제를 만들지 않는다', () => {
    expect(scaledLineHeight(SNIPER_STALE_LINE_HEIGHT, 1)).toBe(SNIPER_STALE_LINE_HEIGHT);
    // 작은 글씨(배율 1 아래)에도 한 픽셀도 안 줄인다.
    expect(scaledLineHeight(SNIPER_STALE_LINE_HEIGHT, 0.85)).toBe(SNIPER_STALE_LINE_HEIGHT);
    // 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178).
    expect(scaledLineHeight(SNIPER_STALE_LINE_HEIGHT, undefined)).toBe(SNIPER_STALE_LINE_HEIGHT);
  });
});

describe('한 줄뿐인 자리가 아니다 — 화면이 내는 그 문장으로 잰다', () => {
  /**
   * ★두 상자의 안쪽 폭이 같은 314px★ 360dp − `marginHorizontal` Spacing.lg 12×2 −
   * `paddingHorizontal` 10×2 − `borderWidth` 1×2(`container` 에는 패딩이 없다).
   * 글꼴 실측(`measure-wrap-lines.py` · Noto Sans KR · 빈칸 단위 · 머리글자 포함) ::
   *   · 봇 상태 띠 시각 있음 95자    — 100% 720px(3줄) · 145% 1091px(4줄)
   *   · 봇 상태 띠 시각 모름 81자    — 100% 638px(3줄) · 145% 972px(4줄)
   *   · 설정 띠 사유 있음 98자       — 100% 772px(3줄) · 145% 1176px(5줄)
   *   · 설정 띠 사유 없음 33자       — 100% 265px(1줄) · 115% 321px(2줄)
   *   · 수치 띠 38자                 — 100% 271px(1줄) · 115% 328px(2줄)
   *   · 포지션 띠 64자               — 100% 449px(2줄) · 145% 680px(3줄)
   *   · 장부 띠 한 번도 못 읽음 74자 — 100% 600px(2줄) · 145% 910px(4줄)
   *   · 장부 띠 낡음 94자            — 100% 696px(3줄) · 145% 1054px(4줄)
   */
  const INNER_PX = 314;
  /** 화면이 각 띠 앞에 붙이는 머리글자 — 글귀를 지어내지 않으려고 같이 센다. */
  const WARN = '⚠️ ';
  const CLOCK = '⏱ ';

  const AT = { failed: true, hasSnapshot: true, snapAt: 1_790_000_000_000 };

  it('봇 상태 띠는 세 줄이 넘는다 — 사유와 「언제 것인가」가 한 줄에 다 든다', () => {
    const note = sniperStaleNote({ ...AT, failError: null });
    expect(note).not.toBeNull();
    // 값을 지우지 않고 언제 것인지 밝히는 그 규약이 문장을 길게 만든다 — 짧아지면 근거가 사라진다.
    expect(note!).toContain('봇 상태를 지금 읽지 못하고 있습니다');
    expect(note!).toContain('그 사이 포지션·손익이 바뀌었을 수 있습니다');
    expect((WARN + note!).length).toBeGreaterThan(90);
    const MEASURED_100_PX = 720;
    const MEASURED_145_PX = 1091;
    expect(Math.ceil(MEASURED_100_PX / INNER_PX)).toBe(3);
    expect(Math.ceil(MEASURED_145_PX / INNER_PX)).toBe(4);
  });

  it('시각조차 모르는 회도 세 줄이다 — 짧은 갈래가 아니다', () => {
    const note = sniperStaleNote({ failed: true, hasSnapshot: true, snapAt: null, failError: null });
    expect(note).not.toBeNull();
    expect(note!).toContain('마지막으로 읽은 시점의 것이며 지금 값이 아닙니다');
    const MEASURED_100_PX = 638;
    expect(Math.ceil(MEASURED_100_PX / INNER_PX)).toBe(3);
  });

  it('설정 띠는 사유가 붙으면 145% 에서 다섯 줄이다 — 이 띠에서 가장 긴 갈래다', () => {
    const note = sniperConfigLoadNote(
      '서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.',
    );
    expect(note).toContain('이 봇이 어떤 금액·한도로 도는지 불러오지 못했습니다');
    expect((WARN + note).length).toBeGreaterThan(95);
    const MEASURED_145_PX = 1176;
    // 빈칸 단위로 끊은 글꼴 실측은 145% 에서 **5줄** 이었다 — 붙는 자리가 넷이다.
    expect(MEASURED_145_PX).toBeGreaterThan(INNER_PX * 3);
  });

  it('가장 짧은 두 갈래조차 115% 부터 두 줄이다 — 1줄뿐인 자리가 없다', () => {
    // 사유를 한 마디도 못 얻은 설정 띠.
    const cfg = WARN + sniperConfigLoadNote(null);
    expect(cfg).toBe('⚠️ 이 봇이 어떤 금액·한도로 도는지 불러오지 못했습니다.');
    // KPI 4박스 위 수치 띠.
    const values = sniperStaleValuesNote(AT);
    expect(values).not.toBeNull();
    expect(values!).toContain('아래 수치는 지금 값이 아닙니다');
    for (const [m100, m115] of [[265, 321], [271, 328]]) {
      expect(m100).toBeLessThan(INNER_PX);
      expect(m115).toBeGreaterThan(INNER_PX);
    }
  });

  it('포지션 띠는 두 갈래 모두 여러 줄이다 — 빈 목록인 회도 그냥 두지 않는다', () => {
    const held = sniperStalePositionsNote({ ...AT, count: 2 });
    const empty = sniperStalePositionsNote({ ...AT, count: 0 });
    expect(held).not.toBeNull();
    expect(empty).not.toBeNull();
    // 이 칸이 말하는 것은 `TP`·`SL` 이다 — 낡은 회에 지금 값으로 읽으면 손절이 살아 있다고 믿는다.
    expect(held!).toContain('그 뒤 TP·SL 이 닿았을 수 있습니다');
    expect(empty!).toContain('그 뒤 새로 잡힌 포지션이 있을 수 있습니다');
    expect((CLOCK + held!).length).toBeGreaterThan(60);
    const MEASURED_100_PX = 449;
    const MEASURED_145_PX = 680;
    expect(Math.ceil(MEASURED_100_PX / INNER_PX)).toBe(2);
    expect(Math.ceil(MEASURED_145_PX / INNER_PX)).toBe(3);
  });

  it('장부 띠도 두 갈래 모두 여러 줄이다 — 같은 상자·같은 폭이다', () => {
    const never = sniperTradeLoadView({ failed: true, answered: false, readAt: null, failError: null });
    expect(never.note).not.toBeNull();
    expect(never.note!).toContain('아래 건수·승률·누적 실현손익은 확인되지 않았습니다');
    expect(never.counted).toBe(false);
    const stale = sniperTradeLoadView({
      failed: true, answered: true, readAt: 1_790_000_000_000, failError: null,
    });
    expect(stale.note).not.toBeNull();
    expect(stale.note!).toContain('그 사이 청산이 더 있었을 수 있습니다');
    const MEASURED = { never100: 600, never145: 910, stale100: 696, stale145: 1054 };
    expect(Math.ceil(MEASURED.never100 / INNER_PX)).toBe(2);
    expect(Math.ceil(MEASURED.never145 / INNER_PX)).toBe(3);
    expect(Math.ceil(MEASURED.stale100 / INNER_PX)).toBe(3);
    expect(Math.ceil(MEASURED.stale145 / INNER_PX)).toBe(4);
  });

  it('폴링 한 번이 터지면 이 띠들이 한 화면에 동시에 선다 — 붙는 자리가 여럿이다', () => {
    // 같은 실패 한 번에서 봇 상태·수치·포지션 셋이 같이 서고, 장부까지 터지면 넷이다.
    expect(sniperStaleNote({ ...AT, failError: null })).not.toBeNull();
    expect(sniperStaleValuesNote(AT)).not.toBeNull();
    expect(sniperStalePositionsNote({ ...AT, count: 1 })).not.toBeNull();
    // 셋의 100% 줄 수 합(3 + 1 + 2)만으로 이미 여섯 줄이다.
    expect(Math.ceil(720 / INNER_PX) + Math.ceil(271 / INNER_PX) + Math.ceil(449 / INNER_PX)).toBe(6);
  });
});

describe('화면이 그 계산을 실제로 부른다 — 배선이 빠지면 0픽셀이다', () => {
  it('스나이퍼 화면이 lib 를 읽어 배율을 곱한다', () => {
    const code = src(SCREEN);
    // ★import 경로를 글자 그대로 쓰지 않는다★ `scripts/check_all.py` 의 「import 누락」
    // 검사가 시험 안의 문자열까지 진짜 import 로 읽어 깨진 경로로 센다. 이름으로 본다.
    expect(code).toContain('SNIPER_STALE_LINE_HEIGHT }');
    expect(code).toContain('sniperStaleLineHeight');
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('lineHeight: scaledLineHeight(SNIPER_STALE_LINE_HEIGHT, fontScale)');
  });

  it('다섯 자리 전부에 붙었다 — 한 곳이라도 빠지면 그 줄만 붙어 읽힌다', () => {
    const code = src(SCREEN);
    // `cfgFailText` 는 봇 상태 · 설정 · 수치 · 포지션 네 자리.
    expect(code.split('<Text style={[styles.cfgFailText, staleLH]}>').length - 1).toBe(4);
    expect(code.split('<Text style={[styles.tradeLoadFailText, staleLH]}>').length - 1).toBe(1);
    // 안 붙은 자리가 하나도 남지 않았다.
    expect(code).not.toContain('<Text style={styles.cfgFailText}>');
    expect(code).not.toContain('<Text style={styles.tradeLoadFailText}>');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(SCREEN);
    for (const name of ['cfgFailText', 'tradeLoadFailText']) {
      const at = code.indexOf(`\n  ${name}: {`);
      expect(at).toBeGreaterThan(-1);
      const block = code.slice(at, code.indexOf('},', at));
      expect(block.includes('lineHeight')).toBe(false);
      // 글자 크기는 한 글자도 안 바뀌었다 — 커지는 것은 줄 높이뿐이다.
      expect(block).toContain('fontSize: FontSize.xs');
      // 색도 그대로다 — 경고 띠임을 알아보는 단서를 안 건드렸다.
      expect(block).toContain('color: Colors.warning');
    }
  });

  it('두 상자 안쪽 폭의 근거가 그대로다 — 폭이 바뀌면 위 줄 수를 다시 세어야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('container: { flex: 1, backgroundColor: Colors.background }');
    for (const name of ['cfgFailCard', 'tradeLoadFailBox']) {
      const at = code.indexOf(`\n  ${name}: {`);
      expect(at).toBeGreaterThan(-1);
      const block = code.slice(at, code.indexOf('},', at));
      expect(block).toContain('marginHorizontal: Spacing.lg');
      expect(block).toContain('paddingHorizontal: 10');
      expect(block).toContain('borderWidth: 1');
      // 두 상자가 같은 꼴이라는 것이 한 값으로 묶은 근거다 — 점선까지 같다.
      expect(block).toContain("borderStyle: 'dashed'");
    }
  });

  it('문장을 짓는 함수는 한 글자도 안 바뀌었다 — 그리는 줄 높이만 바뀐다', () => {
    // 띠가 서는 조건도 그대로다 — 없던 상자를 세우지 않는다.
    expect(sniperStaleNote({ failed: false, hasSnapshot: true, snapAt: 1, failError: null })).toBeNull();
    expect(sniperStaleNote({ failed: true, hasSnapshot: false, snapAt: 1, failError: null })).toBeNull();
    expect(sniperStaleValuesNote({ failed: false, hasSnapshot: true, snapAt: 1 })).toBeNull();
    expect(sniperStalePositionsNote({ failed: false, hasSnapshot: true, snapAt: 1, count: 0 })).toBeNull();
    expect(sniperTradeLoadView({ failed: false, answered: true, readAt: 1 }).note).toBeNull();
  });
});

describe('근거가 다른 값을 한 이름에 묶지 않았다', () => {
  it('정지 배너와 수는 같지만 이름을 따로 들고 간다', () => {
    // 수는 같다(둘 다 fs 11 / lh 17 · 폭 314px). 그래도 한 이름으로 묶으면 한쪽 문장이
    // 길어져 값을 올리는 날 다른 쪽이 조용히 끌려간다 — 상자도 문장을 짓는 함수도 다르다.
    expect(SNIPER_HALT_LINE_HEIGHT).toBe(SNIPER_STALE_LINE_HEIGHT);
    const lib = src('src/lib/sniperStaleLineHeight.ts');
    expect(lib).not.toContain('import');
    expect(lib).toContain('export const SNIPER_STALE_LINE_HEIGHT = 17;');
    expect(lib).not.toContain('SNIPER_HALT_LINE_HEIGHT =');
  });

  it('같은 화면의 설정 카드 안쪽을 이 이름으로 끌어오지 않았다 — 상자와 폭이 다르다', () => {
    const code = src(SCREEN);
    // `venueTitle`·`venueDetail`·`cfgDrift`·`cfgNote`·`cfgEdit` 는 `cfgCard`(안쪽 316px) ·
    // `venueBox`(안쪽 298px) 안이라 글이 서는 폭이 314px 가 아니다. 그 다섯은 따로 센 제
    // 이름(`SNIPER_CFG_CARD_LINE_HEIGHT`·`SNIPER_VENUE_BOX_LINE_HEIGHT`)으로 고쳤다 —
    // 수가 같아도(셋 다 17) 여기서 `staleLH` 로 끌고 가지 않는다(BACKLOG `ᵈʳᵛ-ᵉᵐᵖᵗʸˡʰ²⁴²`).
    for (const name of ['venueTitle', 'venueDetail', 'cfgDrift', 'cfgNote', 'cfgEdit']) {
      const at = code.indexOf(`\n  ${name}: `);
      expect(at).toBeGreaterThan(-1);
      // StyleSheet 에 줄 높이가 남아 있지 않다 — 제 lib 가 쥔다.
      expect(code.slice(at, code.indexOf('\n', at + 1) + 1)).not.toContain('lineHeight');
      // 그리고 이 파일의 값이 아니라 제 이름을 붙였다.
      expect(code).not.toContain(`styles.${name}, staleLH`);
    }
    expect(code).toContain('styles.cfgDrift, cfgLH');
    expect(code).toContain('styles.venueDetail, venueLH');
  });
});
