import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CONDITION_SCOPE_WARN_LINE_HEIGHT } from './conditionScopeWarnLineHeight';
import { watchScopeNote } from './watchlistScopeNote';
import {
  holdingsScopeFailNotes,
  paperMissingScanResultNote,
  unaskedLiveResultNote,
  unaskedLiveScopeNote,
  unaskedLiveStopReasons,
  unreachableLiveResultNote,
  unreachableLiveScopeNote,
} from './holdingsScanScope';

/**
 * ★큰글씨 고객의 조건검색 「내 돈이 안 훑였다」 사유 줄이 붙는다★
 *
 * 이 색으로 서는 열두 자리는 **대상에서 빠진 것이 있다**는 것을 말한다. 안 읽히면
 * 고객은 결과를 «다 훑었는데 없다»로 읽는다 — 실제로는 제 실계좌 보유가 처음부터
 * 빠진 것이다. 조건에 안 걸린 것과 훑지 못한 것을 가르는 자리가 이 줄들뿐이다(§178).
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장들이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      줄 수는 `.ai-team/measure-wrap-lines.py` 가 실제 글꼴로 쟀고(336px · fs 10),
 *      여기서는 글귀를 **함수를 실제로 불러** 받아 그 길이를 못 박는다. 소스에서
 *      베끼면 사이에 끼는 토막(계좌 이름·상태·사유)을 놓친다.
 *   ⑶ 열두 자리의 **폭이 같다**는 전제를 화면 소스로 못 박는다 — 갈리면 묶은 것이
 *      틀린 것이 된다.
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
const CALL_SITES = 12;

const SCREEN = 'app/condition-search.tsx';
const STYLE_NAME = 'scopeWarn';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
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

describe('조건검색 사유 줄의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(CONDITION_SCOPE_WARN_LINE_HEIGHT).toBe(15);
  });

  it('그 자리가 `FontSize.xxs`(=10) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.xxs,');
  });

  it('`FontSize.xxs` 가 실제로 10 이다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('xxs: 10,');
  });

  it('색·여백을 안 건드렸다 — 되던 모양 그대로다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('color: Colors.warning,');
    expect(block).toContain('marginTop: 2');
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(CONDITION_SCOPE_WARN_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = CONDITION_SCOPE_WARN_LINE_HEIGHT / (FS * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.05);
  });

  it('116% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = CONDITION_SCOPE_WARN_LINE_HEIGHT;
    expect(lh / (FS * 1.15)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS * 1.16)).toBeLessThan(KO_MIN_RATIO);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(CONDITION_SCOPE_WARN_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = CONDITION_SCOPE_WARN_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 사유 줄들은 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /*
    줄 수 자체는 `.ai-team/measure-wrap-lines.py` 가 실제 글꼴(Noto Sans KR)로
    쟀다(336px · fs 10). 여기서는 그 글귀를 **함수를 실제로 불러** 받아 길이를
    못 박는다 — 문장이 짧아지면 이 시험이 먼저 깨져 다시 재게 된다.
  */
  /** 서버가 주는 꼴 그대로의 한 계좌. `stopNotice` 는 실제 문구 길이의 보기다. */
  const 계좌하나 = [
    {
      id: 1,
      name: '내 첫 계좌',
      statusLabel: '중지',
      stopNotice: '증권사 접속 토큰이 만료되어 자동으로 멈췄습니다. 다시 시작해 주세요.',
    },
  ];
  const 사유 = '서버가 500을 돌려줬습니다';

  it('관심종목을 못 읽은 회 — 78자(100% 2줄 → 115% 부터 3줄)', () => {
    expect(watchScopeNote('failed', '')).toHaveLength(78);
  });

  it('묻지도 않은 실계좌 — 한 개 127자(100% 3줄 → 115% 부터 4줄)', () => {
    expect(unaskedLiveScopeNote(계좌하나)).toHaveLength(127);
  });

  it('그 계좌를 빼고 돈 스캔 — 74자(100% 2줄 → 130% 부터 3줄)', () => {
    expect(unaskedLiveResultNote(계좌하나)).toHaveLength(74);
  });

  it('서버가 적어 둔 «왜 멈췄나» — 54자(100% 부터 2줄)', () => {
    const [r] = unaskedLiveStopReasons(계좌하나);
    expect(`${r.who} — ${r.notice}`).toHaveLength(54);
  });

  it('물어보려다 터진 계좌 — 칩 아래 92자 · 결과 칸 79자(둘 다 115% 부터 3줄)', () => {
    expect(unreachableLiveScopeNote(1)).toHaveLength(92);
    expect(unreachableLiveResultNote(1)).toHaveLength(79);
  });

  it('보유를 못 읽은 회 — 모의만 37자(130% 부터 2줄) · 계좌만 68자(130% 부터 3줄)', () => {
    expect(holdingsScopeFailNotes(사유, '')[0]).toHaveLength(37);
    expect(holdingsScopeFailNotes('', 사유)[0]).toHaveLength(68);
  });

  it('모의가 빠진 채 돈 스캔 — 99자(100% 3줄 → 145% 4줄)', () => {
    expect(paperMissingScanResultNote(사유, 3)).toHaveLength(99);
  });

  it('화면이 제 문장을 짓는 한 자리도 잰 길이 그대로다 — 41자(115% 부터 2줄)', () => {
    const code = src(SCREEN);
    // 이 줄만은 `src/lib` 이 아니라 화면이 직접 잇는다(사유는 서버 값이다).
    expect(code).toContain('이번 스캔에는 실계좌 보유가 빠져 있습니다 — {scannedLiveMissing}');
    expect(`이번 스캔에는 실계좌 보유가 빠져 있습니다 — ${사유}`).toHaveLength(41);
  });

  it('글귀는 화면이 아니라 `src/lib` 의 함수가 짓는다 — 소스에서 베낀 문장이 아니다', () => {
    const code = src(SCREEN);
    /*
      ★경로를 한 토막으로 적지 않는다★ `scripts/check_all.py` 의 「import 누락」은
      소스에서 따옴표로 묶인 상대경로를 **실제 import 로 보고** 푼다 — 시험 안의
      문자열도 같이 잡혀 「없는 경로」로 잘못 걸린다. 그래서 갈라 붙인다.
    */
    const 모듈 = (name: string) => `${'from '}'..${'/src/lib/'}${name}'`;
    expect(code).toContain(모듈('holdingsScanScope'));
    expect(code).toContain(모듈('watchlistScopeNote'));
  });
});

describe('열두 자리의 폭이 같다 — 갈리면 한 이름으로 묶은 것이 틀린 것이 된다', () => {
  it('안쪽 폭 336px 의 근거가 소스에 있다 — `ScrollView` padding 12×2 뿐이다', () => {
    const code = src(SCREEN);
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg');
    expect(src('constants/colors.ts')).toContain('lg:  12,');
  });

  it('결과 칸은 조각(`<>`)만 겹친 것이라 폭을 깎는 상자가 없다', () => {
    const code = src(SCREEN);
    expect(code).toContain('{(scanning || result || scanError) && (');
    expect(code).toContain('{!scanning && !scanError && result && (');
    expect(code).toContain("{result.universe === 'custom' ? (");
  });

  it('`unsupLine` 은 이 이름에 안 넣었다 — `unsupBox` 안이라 폭이 324px 로 갈린다', () => {
    const code = src(SCREEN);
    expect(styleBlock(code, 'unsupBox')).toContain('padding: Spacing.sm,');
    expect(src('constants/colors.ts')).toContain('sm:  6,');
    // 그쪽은 뒤 조각(`lib/conditionUnsupLineLineHeight`)이 **따로** 배선했다 —
    // 폭이 324px 라 이 이름(336px)에 넣으면 안 된다. 섞이지 않았음을 못 박는다.
    expect(styleBlock(code, 'unsupLine')).not.toContain('lineHeight:');
    expect(code).toContain('style={[styles.unsupLine, unsupLineLH]}');
    expect(code).not.toContain('style={[styles.unsupLine, scopeWarnLH]}');
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('열두 자리가 모두 `scopeWarnLH` 를 함께 준다', () => {
    const code = src(SCREEN);
    // 배선 전 모양(`style={styles.scopeWarn}`)이 한 곳도 남아 있으면 안 된다.
    expect(code).not.toContain('style={styles.scopeWarn}');
    const wired = code.split('style={[styles.scopeWarn, scopeWarnLH]}').length - 1;
    expect(wired).toBe(CALL_SITES);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const scopeWarnLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(CONDITION_SCOPE_WARN_LINE_HEIGHT, fontScale)',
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

  it('앞 조각들의 배선을 안 건드렸다 — `scopeHelp`·`scanPriceNote`·`scanScopeNote`·`regUnknown`·`noticeText`·`condRules` 가 그대로다', () => {
    const code = src(SCREEN);
    expect(code.split('style={[styles.scopeHelp, scopeHelpLH]}').length - 1).toBe(2);
    expect(code.split('style={[styles.scanPriceNote, scanPriceNoteLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.scanScopeNote, scanScopeNoteLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.regUnknown, regUnknownLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.noticeText, noticeLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.condRules, condRulesLH]}').length - 1).toBe(1);
  });
});
