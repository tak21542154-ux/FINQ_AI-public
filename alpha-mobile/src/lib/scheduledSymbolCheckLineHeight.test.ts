import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS } from './scheduledSymbolCheckLineHeight';
import {
  scheduledSymbolCheckFailNote,
  SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD,
  SCHEDULED_SYMBOL_CHECK_ROUTE,
} from './strategySubmitFail';
import { finqConditionSymbolVerdict } from './finqConditionSymbolCheck';
import { nxtVenueNote } from './nxtVenueNote';

/**
 * ★큰글씨 고객이 「이 종목으로 되기는 하는가」 세 자리를 줄끼리 붙어 읽다 만다★
 *
 * 이 셋은 고객이 **[등록] 을 누르기 전에** 읽는 말이다 — 종목 대조를 못 했다는 사실,
 * 대조가 막은 사유, 조건검색식이 이 종목을 판정할 수 있는지. 「등록해도 매번 진입이
 * 보류되어 영영 매수되지 않는다」처럼 **돈이 안 나가는 이유**가 이 자리에 선다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 **실제 판정
 *      함수가 내는 문장**으로 그 길이를 못 박는다(글귀를 지어내지 않는다).
 *   ⑶ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 세 자리의 글자 크기 — 셋 다 11 이다(이 화면 동의 두 자리의 12 와 다르다). */
const FONT_SIZE = 11;

const FORM = 'app/scheduled-new.tsx';
const SLOTS = ['symCheckUnknown', 'symCheckOk', 'symCheckBadText'] as const;
const WIRE: Record<(typeof SLOTS)[number], string> = {
  symCheckUnknown: 'symCheckUnknownLH',
  symCheckOk: 'symCheckOkLH',
  symCheckBadText: 'symCheckBadTextLH',
};

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('종목 판정 세 자리의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳에만 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS).toEqual({
      symCheckUnknown: 16,
      symCheckOk: 16,
      symCheckBadText: 16,
    });
  });

  for (const slot of SLOTS) {
    const base = SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS[slot];

    it(`${slot} — 배율 1(기본)에서는 한글 줄상자보다 넉넉했다(기본 고객 결함 0개)`, () => {
      expect(base / FONT_SIZE).toBeCloseTo(1.4545, 3);
      expect(base / FONT_SIZE).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${slot} — 110% 까지는 아직 줄상자가 남고 115% 부터 붙는다(없던 문제를 만들지 않는다)`, () => {
      // 16 / (11×1.10) = 1.322 — 아직 넉넉하다. 붙기 시작하는 곳은 112% 어름이다
      // (16 / (11 × 1.1189) = 1.30).
      expect(base / (FONT_SIZE * 1.1)).toBeGreaterThan(KO_MIN_RATIO);
      expect(base / (FONT_SIZE * 1.15)).toBeLessThan(KO_MIN_RATIO);
    });

    it(`${slot} — 145% 에서는 줄상자보다 좁아진다(잘림이 아니라 «붙음» 이다)`, () => {
      const ratio = base / (FONT_SIZE * SCALE_145);
      // 1 을 넘으므로 글자가 줄상자 밖으로 나가 잘리는 것은 아니다.
      expect(ratio).toBeGreaterThanOrEqual(1);
      expect(ratio).toBeLessThan(KO_MIN_RATIO);
      // fs 11 / lh 16 의 145% 환산비는 1.003 이다 — 줄상자가 사실상 안 남는다.
      expect(ratio).toBeCloseTo(1.003, 2);
    });

    it(`${slot} — 배율만큼 키우면 줄상자를 되찾는다`, () => {
      expect(scaledLineHeight(base, SCALE_145) / (FONT_SIZE * SCALE_145)).toBeGreaterThanOrEqual(
        KO_MIN_RATIO,
      );
      expect(scaledLineHeight(base, 1.3) / (FONT_SIZE * 1.3)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });

    it(`${slot} — 배율 1 고객 화면은 0픽셀 변경이다(되던 것을 바꾸지 않았다)`, () => {
      expect(scaledLineHeight(base, 1)).toBe(base);
      // 작은 글씨(배율 1 아래)에서도 한 픽셀 안 줄인다.
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값 그대로다(§178)`, () => {
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    });
  }
});

describe('그 문장이 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 안드로이드에서 맨몸 줄 안쪽은 **332px**(360 − `container` paddingHorizontal 14×2),
   * ⚠ 상자(`symCheckBad`) 안쪽은 **314px**(같은 계산에 테두리 1×2 · paddingHorizontal 8×2
   * 더 뺀 것). 100%(fs 11)에서 332px 한 줄에 들어가는 한글은 **약 45자**다 — 글꼴 실측은
   * `.ai-team/measure-wrap-lines.py` 가 했다.
   */
  const KO_PER_LINE_100 = 45;

  it('대조를 못 한 갈래는 세 줄을 이어 내므로 네 배율 다 네 줄 이상이다', () => {
    const note = scheduledSymbolCheckFailNote(new Error('API Error: 500'));
    const lines = note.split('\n');
    expect(lines).toHaveLength(3);
    // 머리 68자 — 100·115% 2줄 · 130% 부터 3줄(char 기준).
    expect(lines[0]).toBe(SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD);
    expect(lines[0].length).toBeGreaterThan(KO_PER_LINE_100);
    // ★통과도 거절도 아니라는 사실을 말하는 자리다★ 이 줄이 안 읽히면 고객은 대조가
    //   통과한 줄로 읽는다.
    expect(lines[0]).toContain('통과도, 거절도 아닙니다');
    expect(lines[2]).toBe(SCHEDULED_SYMBOL_CHECK_ROUTE);
  });

  it('로그인 만료로 대조가 끊긴 회도 같은 자리에서 세 줄이다', () => {
    const note = scheduledSymbolCheckFailNote(new Error('인증 만료'));
    expect(note.split('\n')).toHaveLength(3);
    expect(note).toContain('로그인이 필요합니다');
  });

  it('조건검색이 판정 못 하는 종목 경고는 145% 에서 네 줄이다(⚠ 상자)', () => {
    const v = finqConditionSymbolVerdict('005930', {
      unsupported: [{ code: '005930', reason: '해외 종목은 일봉을 제공하지 않습니다.' }],
    });
    expect(v.workable).toBe(false);
    expect(v.kind).toBe('unsupported');
    // 91자 — 100~130% 3줄 · 145% 4줄(char 기준 · 폭 314px).
    expect(v.text.length).toBeGreaterThan(KO_PER_LINE_100 * 1.8);
    // ★돈이 안 나가는 이유를 말하는 자리다★
    expect(v.text).toContain('영영 매수되지 않습니다');
  });

  it('봉이 모자란 종목 경고도 여러 줄이다(⚠ 상자)', () => {
    const v = finqConditionSymbolVerdict('005930', { scanned: 1, excluded: 1 });
    expect(v.kind).toBe('no_data');
    expect(v.workable).toBe(false);
    expect(v.text.length).toBeGreaterThan(KO_PER_LINE_100 * 1.5);
    expect(v.text).toContain('진입을 보류합니다');
  });

  it('넥스트레이드 회원이 아닌 회의 경고도 여러 줄이다(⚠ 상자)', () => {
    const note = nxtVenueNote({
      assetClass: 'stock',
      venue: 'auto',
      brokerType: 'kis',
      members: ['ls'],
      label: (id) => (id === 'kis' ? '한국투자증권' : id),
    });
    expect(note?.tone).toBe('warn');
    // 100자 넘는다 — 100~130% 3줄 · 145% 4줄.
    expect((note?.text ?? '').length).toBeGreaterThan(KO_PER_LINE_100 * 2);
    expect(note?.text).toContain('전략이 자동 정지되고');
  });

  it('통과·정상 갈래도 조건검색식에서는 두세 줄이다 — 고칠 것이 0개인 자리가 아니다', () => {
    const v = finqConditionSymbolVerdict('005930', { scanned: 1, matched: 0 });
    expect(v.kind).toBe('not_matched');
    expect(v.workable).toBe(true);
    // 63자 — 100~130% 2줄 · 145% 3줄.
    expect(v.text.length).toBeGreaterThan(KO_PER_LINE_100);
    expect(v.text).toContain('충족되는 순간에 매수합니다');
  });

  it('같은 자리의 한 줄짜리 꼴에서는 잃는 것이 0개다 — 줄 높이만 커진다', () => {
    // 「✓ 종목 대조 통과」는 뒤에 「— 005930 로 등록됩니다」가 붙어도 네 배율 다 1줄이다
    // (145% 284px < 332px · 글꼴로 확인했다). 글자는 한 자도 안 바뀐다.
    const code = src(FORM);
    expect(code).toContain('✓ 종목 대조 통과');
    expect(code).toContain('로 등록됩니다');
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('등록 폼이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(FORM);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('scheduledSymbolCheckLineHeight');
  });

  for (const slot of SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      const code = src(FORM);
      expect(code).toContain(
        `lineHeight: scaledLineHeight(SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });

    it(`${slot} 에 배선을 안 탄 단독 사용이 한 곳도 없다`, () => {
      const code = src(FORM);
      expect(code).not.toContain(`style={styles.${slot}}`);
      expect(code).not.toContain(`? styles.${slot} :`);
      expect(code).not.toContain(`: styles.${slot}}`);
    });

    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다`, () => {
      const code = src(FORM);
      // StyleSheet 선언은 `styles.` 접두가 없다 — 여기 세는 것은 JSX 사용 자리뿐이다.
      // ★이름 경계를 봐야 한다★ `styles.symCheckBad`(상자 `View`)와 `symCheckBadText` 는
      //   접두가 겹친다 — 경계를 안 보면 상자까지 한 자리로 센다.
      const uses = (code.match(new RegExp(`styles\\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? []).length;
      expect(uses).toBeGreaterThan(0);
      const wired = code.split(`[styles.${slot}, ${WIRE[slot]}]`).length - 1;
      expect(wired).toBe(uses);
    });

    it(`${slot} 의 StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다`, () => {
      const code = src(FORM);
      const at = code.indexOf(`\n  ${slot}: {`);
      expect(at, `${slot} 스타일을 못 찾았다`).toBeGreaterThan(-1);
      const end = code.indexOf('},', at);
      expect(end).toBeGreaterThan(at);
      const block = code.slice(at, end);
      expect(block.includes('lineHeight')).toBe(false);
      // 글자 크기는 셋이 같다 — 비가 갈리면 한 줄만 붙는다.
      expect(block).toContain('fontSize: 11');
    });
  }

  it('`symCheckMuted` 는 건드리지 않았다 — `lineHeight` 가 아예 없어 배율과 함께 커진다', () => {
    const code = src(FORM);
    const at = code.indexOf('\n  symCheckMuted: {');
    expect(at).toBeGreaterThan(-1);
    const block = code.slice(at, code.indexOf('},', at));
    // 값을 새로 적지 않았다는 것을 못 박는다(없던 문제를 만들지 않았다).
    expect(block.includes('lineHeight')).toBe(false);
  });

  it('`finqScopeText` 를 이 값에 묶지 않았다 — 비는 같아도 다른 상자·다른 사실이다', () => {
    const code = src(FORM);
    // 다음 조각이 저 자리도 고쳤다 — 단, **이 값에 묶지 않고** 자기 lib 를 따로 두었다
    // (`lib/scheduledFinqScopeLineHeight`). 그 분리를 여기서 못 박아 둔다.
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_FINQ_SCOPE_LINE_HEIGHT, fontScale)',
    );
    expect(Object.keys(SCHEDULED_SYMBOL_CHECK_LINE_HEIGHTS)).not.toContain('finqScopeText');
  });

  it('앞 조각들이 고친 배선은 그대로다 — 되던 것을 안 건드렸다', () => {
    const code = src(FORM);
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_DCA_GATE_LINE_HEIGHT, fontScale)',
    );
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_EXIT_GATE_LINE_HEIGHT, fontScale)',
    );
    expect(code).toContain(
      'lineHeight: scaledLineHeight(SCHEDULED_CONSENT_LINE_HEIGHTS.consentText, fontScale)',
    );
  });
});
