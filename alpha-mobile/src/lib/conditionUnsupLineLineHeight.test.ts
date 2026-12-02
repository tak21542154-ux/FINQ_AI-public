import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CONDITION_UNSUP_LINE_LINE_HEIGHT } from './conditionUnsupLineLineHeight';
import { mergeHoldingScope } from './holdingsScanScope';

/**
 * ★큰글씨 고객의 조건검색 「훑지 못한 종목」 사유 줄이 붙는다★
 *
 * 이 두 상자는 «이 종목은 훑지 못했고 까닭은 이것이다» 를 종목마다 한 줄씩 적는다.
 * 안 읽히면 고객은 자기 선물 포지션·글로벌 코인을 «훑었는데 조건에 안 걸린 것»으로
 * 읽는다 — 실제로는 아예 훑히지 않은 것이다(§178).
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장들이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      줄 수는 `.ai-team/measure-wrap-lines.py` 가 실제 글꼴로 쟀고(324px · fs 10),
 *      여기서는 글귀를 **함수를 실제로 불러**·**백엔드 소스에 못 박아** 길이를 잡는다.
 *      소스에서 베끼면 사이에 끼는 토막(종목명·자산군·계좌명)을 놓친다.
 *   ⑶ 두 자리의 **폭이 같다**(324px)는 전제를 화면 소스로 못 박는다 — 이웃
 *      `scopeWarn` 열두 자리의 336px 과 **다르다**는 것까지 같이 못 박는다.
 *   ⑷ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리는 `FontSize.xxs` 를 쓴다 — `constants/colors.ts` 에서 10 이다. */
const FS = 10;
/** 부르는 자리 수. 줄어도 늘어도 폭을 다시 세야 한다. */
const CALL_SITES = 2;

const SCREEN = 'app/condition-search.tsx';
const STYLE_NAME = 'unsupLine';
/** 보낸 종목의 사유를 짓는 곳. */
const BACKEND_ENGINE_SRC = 'alpha-backend/app/ai/condition_engine.py';
/** 보내지도 못한 모의 보유의 사유를 짓는 곳. */
const BACKEND_PAPER_SRC = 'alpha-backend/app/services/paper_trading_service.py';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

function repoSrc(rel: string): string {
  const p = resolve(__dirname, '../../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/**
 * StyleSheet 선언 한 덩이를 글자로 잘라 온다.
 * ★정규식으로 안 긁는다★ 폰 소스는 LF 와 CRLF 가 섞여 있어 줄 끝을 가정하는 패턴이
 * 조용히 빗나간다 — 여는 글자를 찾고 거기서부터 **한 줄짜리 선언이면 그 줄 끝까지**,
 * 여러 줄짜리면 닫는 글자까지 자른다.
 */
function styleBlock(code: string, name: string): string {
  const head = code.indexOf(`\n  ${name}: {`);
  if (head < 0) throw new Error(`StyleSheet 선언을 못 찾았다: ${name}`);
  const eol = code.indexOf('\n', head + 1);
  const firstLine = eol >= 0 ? code.slice(head, eol) : code.slice(head);
  if (firstLine.includes('}')) return firstLine;
  const multi = code.indexOf('\n  },', head);
  if (multi < 0) throw new Error(`선언이 안 닫힌다: ${name}`);
  return code.slice(head, multi);
}

describe('「훑지 못한 종목」 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(CONDITION_UNSUP_LINE_LINE_HEIGHT).toBe(15);
  });

  it('그 자리가 `FontSize.xxs`(=10) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.xxs,');
  });

  it('`FontSize.xxs` 가 실제로 10 이다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('xxs: 10,');
  });

  it('색·여백을 안 건드렸다 — 되던 모양 그대로다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('color: Colors.textMuted,');
    expect(block).toContain('marginTop: 2');
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(CONDITION_UNSUP_LINE_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = CONDITION_UNSUP_LINE_LINE_HEIGHT / (FS * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.05);
  });

  it('116% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = CONDITION_UNSUP_LINE_LINE_HEIGHT;
    expect(lh / (FS * 1.15)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS * 1.16)).toBeLessThan(KO_MIN_RATIO);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(CONDITION_UNSUP_LINE_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = CONDITION_UNSUP_LINE_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 사유 줄들은 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /*
    ★이름이 한 글자뿐인 «가장 짧은 회»로 바닥을 잰다★ 종목명·자산군·계좌명은
    고객·증권사가 주는 값이라 길이가 변한다. 바닥에서도 두 줄이면 어느 회에도
    붙는 자리가 있다 — 그 위를 안다고 말하지 않는다(§178).
    줄 수는 `.ai-team/measure-wrap-lines.py` 가 324px · fs 10 으로 쟀다.
  */
  /** 화면이 「훑지 못한 보유」 상자에 그리는 꼴 그대로. */
  const 보유줄 = (u: { name: string; detail?: string; reason: string }) =>
    `· ${u.name}${u.detail ? ` · ${u.detail}` : ''} — ${u.reason}`;
  /** 화면이 「훑지 못한 N종목」 상자에 그리는 꼴 그대로. */
  const 응답줄 = (u: { name: string; code: string; reason: string }) =>
    `· ${u.name || u.code} — ${u.reason}`;

  it('보내지도 못한 보유 — 사유는 서버가 짓는다(모의 보유 · 52자)', () => {
    const py = repoSrc(BACKEND_PAPER_SRC);
    expect(py).toContain('"조건검색 일봉 소스가 없는 자산군입니다 "');
    expect(py).toContain('"(국내·해외주식과 업비트 원화마켓만 훑을 수 있습니다)"');
    const reason =
      '조건검색 일봉 소스가 없는 자산군입니다 (국내·해외주식과 업비트 원화마켓만 훑을 수 있습니다)';
    expect(reason).toHaveLength(52);
    // 자산군까지 붙는 가장 짧은 회 — 70자(100% 2줄 → 115% 부터 3줄).
    expect(보유줄({ name: 'A', detail: '글로벌 코인 현물', reason })).toHaveLength(70);
  });

  it('표기가 달라 못 보낸 계좌 보유 — 글귀를 함수를 실제로 불러 받는다(51자)', () => {
    /*
      ★소스에서 베끼지 않는다★ 이 사유는 `mergeHoldingScope` 안에 있다 — 실제로
      불러서 받은 값으로 잰다. 선물 종목코드(`101S12000`)는 `isScannableCode` 가
      「국내 6자리·해외 티커·KRW 마켓」 어디에도 안 넣어 여기로 떨어진다.
    */
    const merged = mergeHoldingScope(
      [],
      [],
      [
        {
          stock_code: '101S12000',
          stock_name: 'A',
          quantity: 1,
          source: 'instance',
          is_mock: false,
        },
      ],
      (c) => c,
    );
    expect(merged.symbols).toHaveLength(0);
    expect(merged.unscannable).toHaveLength(1);
    const u = merged.unscannable[0];
    expect(u.reason).toHaveLength(51);
    // 계좌 이름이 없는 가장 짧은 회 — 57자(100% 부터 2줄).
    expect(보유줄(u)).toHaveLength(57);
  });

  it('보냈는데 일봉 소스가 없는 종목 — 사유는 백엔드가 짓는다(44자)', () => {
    const py = repoSrc(BACKEND_ENGINE_SRC);
    expect(py).toContain('"조건검색 일봉 소스가 없는 종목입니다 "');
    expect(py).toContain('"(국내·해외주식과 업비트 원화마켓만 지원)"');
    const reason = '조건검색 일봉 소스가 없는 종목입니다 (국내·해외주식과 업비트 원화마켓만 지원)';
    expect(reason).toHaveLength(44);
    // 가장 짧은 회 — 50자(100% 부터 2줄).
    expect(응답줄({ name: '', code: 'A', reason })).toHaveLength(50);
  });

  it('보냈는데 일봉이 안 온 종목 — 주식 41자 · 코인 37자(둘 다 115% 부터 2줄)', () => {
    const py = repoSrc(BACKEND_ENGINE_SRC);
    const 주식 = '일봉을 받지 못했습니다 (종목코드가 맞는지 확인하거나 잠시 후 다시 시도)';
    const 코인 = '일봉을 받지 못했습니다 (거래소 응답 없음 — 잠시 후 다시 시도)';
    expect(py).toContain(`"${주식}"`);
    expect(py).toContain(`"${코인}"`);
    expect(주식).toHaveLength(41);
    expect(코인).toHaveLength(37);
    // 가장 짧은 회 — 47자·43자(100% 1줄 → 115% 부터 2줄).
    expect(응답줄({ name: '', code: 'A', reason: 주식 })).toHaveLength(47);
    expect(응답줄({ name: '', code: 'A', reason: 코인 })).toHaveLength(43);
  });

  it('화면이 그 두 꼴을 실제로 그린다 — 여기서 잰 문장이 화면 문장과 같다', () => {
    const code = src(SCREEN);
    expect(code).toContain('{u.detail ? ` · ${u.detail}` : \'\'} — {u.reason}');
    expect(code).toContain('· {u.name || u.code} — {u.reason}');
  });

  it('글귀는 화면이 아니라 `src/lib` 의 함수와 백엔드가 짓는다 — 소스에서 베낀 문장이 아니다', () => {
    const code = src(SCREEN);
    /*
      ★경로를 한 토막으로 적지 않는다★ `scripts/check_all.py` 의 「import 누락」은
      소스에서 따옴표로 묶인 상대경로를 **실제 import 로 보고** 푼다 — 시험 안의
      문자열도 같이 잡혀 「없는 경로」로 잘못 걸린다. 그래서 갈라 붙인다.
    */
    const 모듈 = (name: string) => `${'from '}'..${'/src/lib/'}${name}'`;
    expect(code).toContain(모듈('holdingsScanScope'));
  });
});

describe('두 자리의 폭이 같다(324px) — 이웃 `scopeWarn` 의 336px 과는 다르다', () => {
  it('`unsupBox` 가 `padding: Spacing.sm`(6) 를 더 깎는다 — 그래서 336 이 아니라 324 다', () => {
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg');
    expect(src('constants/colors.ts')).toContain('lg:  12,');
    expect(styleBlock(code, 'unsupBox')).toContain('padding: Spacing.sm,');
    expect(src('constants/colors.ts')).toContain('sm:  6,');
  });

  it('`unsupBox` 에 테두리가 없다 — 있으면 폭을 더 빼야 한다', () => {
    expect(styleBlock(src(SCREEN), 'unsupBox')).not.toContain('borderWidth');
  });

  it('두 자리가 모두 같은 `unsupBox` 안이다 — 한쪽만 다른 상자면 묶은 것이 틀린 것이 된다', () => {
    const code = src(SCREEN);
    expect(code.split('<View style={styles.unsupBox}>').length - 1).toBe(CALL_SITES);
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('두 자리가 모두 `unsupLineLH` 를 함께 준다', () => {
    const code = src(SCREEN);
    // 배선 전 모양(`style={styles.unsupLine}`)이 한 곳도 남아 있으면 안 된다.
    expect(code).not.toContain('style={styles.unsupLine}');
    const wired = code.split('style={[styles.unsupLine, unsupLineLH]}').length - 1;
    expect(wired).toBe(CALL_SITES);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const unsupLineLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(CONDITION_UNSUP_LINE_LINE_HEIGHT, fontScale)',
    );
  });

  it('배율을 `useWindowDimensions` 에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
  });

  it('StyleSheet 에 줄 높이를 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).not.toContain('lineHeight:');
  });

  it('앞 조각들의 배선을 안 건드렸다 — 이 화면의 일곱이 그대로다', () => {
    const code = src(SCREEN);
    expect(code.split('style={[styles.scopeHelp, scopeHelpLH]}').length - 1).toBe(2);
    expect(code.split('style={[styles.scanPriceNote, scanPriceNoteLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.scanScopeNote, scanScopeNoteLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.regUnknown, regUnknownLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.noticeText, noticeLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.condRules, condRulesLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.scopeWarn, scopeWarnLH]}').length - 1).toBe(12);
  });

  it('이 화면의 StyleSheet 에 남은 `lineHeight:` 가 0개다 — 이 파일은 이 조각으로 닫힌다', () => {
    const code = src(SCREEN);
    const styles = code.slice(code.indexOf('StyleSheet.create('));
    expect(styles.split('lineHeight:').length - 1).toBe(0);
  });
});
