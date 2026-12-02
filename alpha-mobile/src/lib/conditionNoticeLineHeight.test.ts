import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { CONDITION_NOTICE_LINE_HEIGHT } from './conditionNoticeLineHeight';

/**
 * ★큰글씨 고객의 조건검색 「매수추천이 아닙니다」 고지가 붙는다★
 *
 * 조건검색은 **종목 이름을 늘어놓는 화면**이다. 그 목록이 추천이 아니라는 것,
 * 손익 책임이 투자자 본인에게 있다는 것을 말하는 자리가 화면에 이 줄 하나뿐이다.
 * 그런데 fs 11 / lh 17 이라 145% 에서 줄상자를 잃고, 이 고지는 **언제나 3줄 이상**
 * 이라 붙는 자리가 실제로 생긴다 — 뭉개져 안 읽히면 그 고지가 없는 것과 같다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는가** — 한 줄뿐이면 고칠 것이 0개다.
 *      글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고(300px · fs 11),
 *      여기서는 글귀를 **글귀가 실제로 나는 곳**(백엔드 `DISCLAIMER`)에 못 박는다.
 *      화면 소스에는 이 문장이 한 글자도 없다 — 서버가 주는 값이다.
 *   ⑶ **화면이 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객 화면은
 *      한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;
/** 이 자리는 `FontSize.xs` 를 쓴다 — `constants/colors.ts` 에서 11 이다. */
const FS = 11;

const SCREEN = 'app/condition-search.tsx';
const STYLE_NAME = 'noticeText';
/** 이 글귀가 실제로 나는 한 곳. 화면도 라우트도 이 상수를 **그대로** 실어 나른다. */
const BACKEND_DISCLAIMER_SRC = 'alpha-backend/app/ai/condition_engine.py';
const BACKEND_ROUTE_SRC = 'alpha-backend/app/api/routes/condition_search.py';

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

/** 단일 저장소의 형제 폴더(백엔드) 소스. 못 찾으면 «통과» 로 넘기지 않고 던진다. */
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

describe('조건검색 「매수추천이 아닙니다」 고지의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(CONDITION_NOTICE_LINE_HEIGHT).toBe(17);
  });

  it('그 자리가 `FontSize.xs`(=11) 라는 전제를 화면 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(styleBlock(src(SCREEN), STYLE_NAME)).toContain('fontSize: FontSize.xs,');
  });

  it('`FontSize.xs` 가 실제로 11 이다 — 상수 쪽이 바뀌면 여기서 걸린다', () => {
    expect(src('constants/colors.ts')).toContain('xs:  11,');
  });

  it('색·`flex: 1` 을 안 건드렸다 — 되던 모양 그대로다', () => {
    const block = styleBlock(src(SCREEN), STYLE_NAME);
    expect(block).toContain('flex: 1,');
    expect(block).toContain('color: Colors.textSecondary');
  });

  it('배율 1(기본)에서는 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    expect(CONDITION_NOTICE_LINE_HEIGHT / FS).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('145% 에서는 한글 줄상자보다 좁아진다 — 윗줄 받침과 아랫줄 첫 획이 붙는다', () => {
    const ratio = CONDITION_NOTICE_LINE_HEIGHT / (FS * SCALE_145);
    // 잘리지는 않는다(1 위다) — 그래서 이 축은 「잘림」이 아니라 「붙음」이다.
    expect(ratio).toBeGreaterThanOrEqual(1);
    expect(ratio).toBeLessThan(1.15);
  });

  it('119% 어름부터 이미 줄상자를 잃는다 — 145% 만의 일이 아니다', () => {
    const lh = CONDITION_NOTICE_LINE_HEIGHT;
    expect(lh / (FS * 1.18)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    expect(lh / (FS * 1.19)).toBeLessThan(KO_MIN_RATIO);
  });

  it('배율만큼 키우면 줄상자를 되찾는다', () => {
    const fixed = scaledLineHeight(CONDITION_NOTICE_LINE_HEIGHT, SCALE_145);
    expect(fixed / (FS * SCALE_145)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다', () => {
    const lh = CONDITION_NOTICE_LINE_HEIGHT;
    expect(scaledLineHeight(lh, 1)).toBe(lh);
    expect(scaledLineHeight(lh, 0.85)).toBe(lh);
  });
});

describe('그 고지는 실제로 여러 줄이 된다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /*
    줄 수 자체는 `.ai-team/measure-wrap-lines.py` 가 실제 글꼴(Noto Sans KR)로
    쟀다(300px · fs 11) :: 82자 · 글자폭 646.0px — 100% 3줄 · 115% 3줄 ·
    130%/145% 4줄. 여기서는 그 글귀를 **글귀가 실제로 나는 곳**에 못 박는다 —
    문장이 짧아지면 이 시험이 먼저 깨져 다시 재게 된다.
  */
  /** 백엔드 `condition_engine.DISCLAIMER` 를 이어 붙인 그대로(82자). */
  const 고지 =
    '조건검색 결과는 매수추천이 아닙니다. 기술적 조건 충족 종목의 참고 목록이며, ' +
    '투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다.';

  it('그 자리에서 실제로 나는 글귀다 — 백엔드 상수를 그대로 잰다', () => {
    const py = repoSrc(BACKEND_DISCLAIMER_SRC);
    expect(py).toContain('DISCLAIMER = (');
    expect(py).toContain(
      '"조건검색 결과는 매수추천이 아닙니다. 기술적 조건 충족 종목의 참고 목록이며, "',
    );
    expect(py).toContain('"투자 판단과 그 결과(수익·손실)의 책임은 투자자 본인에게 있습니다."');
  });

  it('라우트가 그 상수를 `notice` 로 실어 보낸다 — 화면이 짓는 문장이 아니다', () => {
    expect(repoSrc(BACKEND_ROUTE_SRC)).toContain('"notice": condition_engine.DISCLAIMER,');
  });

  it('화면은 서버가 준 값을 그대로 그린다 — 자기 문장을 끼워 넣지 않는다', () => {
    const code = src(SCREEN);
    expect(code).toContain("setNotice(data.notice ?? '')");
    expect(code).toContain('{!!notice && (');
    // 화면 소스에 이 문장이 박혀 있으면 서버와 갈린다.
    expect(code).not.toContain('매수추천이 아닙니다.');
  });

  it('잰 그 길이 그대로다 — 문장이 짧아지면 줄 수를 다시 재야 한다', () => {
    // 300px · fs 11 실측 :: 82자 → 글자폭 646.0px(100% 부터 3줄)
    expect(고지.length).toBe(82);
  });

  it('안쪽 폭 300px 의 근거가 소스에 있다 — 336 이 아니다', () => {
    const code = src(SCREEN);
    // 360 − ScrollView padding 12×2 = 336
    expect(code).toContain('contentContainerStyle={{ padding: Spacing.lg');
    // − noticeBox padding 8×2 = 320
    expect(styleBlock(code, 'noticeBox')).toContain('padding: Spacing.md,');
    // − 나란히 선 아이콘 14 − gap 6 = 300
    expect(styleBlock(code, 'noticeBox')).toContain("flexDirection: 'row',");
    expect(styleBlock(code, 'noticeBox')).toContain('gap: Spacing.sm,');
    expect(code).toContain('<Ionicons name="information-circle-outline" size={14}');
    const px = src('constants/colors.ts');
    expect(px).toContain('lg:  12,');
    expect(px).toContain('md:  8,');
    expect(px).toContain('sm:  6,');
  });
});

describe('화면이 실제로 배율을 곱한다 — 배선이 빠지면 고객 화면은 안 바뀐다', () => {
  it('그 한 자리가 `noticeLH` 를 함께 준다', () => {
    const code = src(SCREEN);
    // 배선 전 모양(`style={styles.noticeText}`)이 한 곳도 남아 있으면 안 된다.
    expect(code).not.toContain('style={styles.noticeText}');
    const wired = code.split('style={[styles.noticeText, noticeLH]}').length - 1;
    expect(wired).toBe(1);
  });

  it('그 값을 `scaledLineHeight` 로 만든다 — 상수를 그대로 쓰면 배율이 안 먹는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const noticeLH = {');
    expect(code).toContain(
      'lineHeight: scaledLineHeight(CONDITION_NOTICE_LINE_HEIGHT, fontScale)',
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

  it('앞 조각들의 배선을 안 건드렸다 — `scopeHelp`·`scanPriceNote`·`scanScopeNote`·`regUnknown` 이 그대로다', () => {
    const code = src(SCREEN);
    expect(code.split('style={[styles.scopeHelp, scopeHelpLH]}').length - 1).toBe(2);
    expect(code.split('style={[styles.scanPriceNote, scanPriceNoteLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.scanScopeNote, scanScopeNoteLH]}').length - 1).toBe(1);
    expect(code.split('style={[styles.regUnknown, regUnknownLH]}').length - 1).toBe(1);
  });
});
