import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { INSTANCE_ADD_LINE_HEIGHTS } from './instanceAddLineHeight';
import { paperFieldPlan } from './paperMode';
import { brokerGuideStep } from './brokerGuideUrl';
import { unselectableNote } from './brokerSupport';
import { connectionNotice } from './loginMethodHost';
import {
  assetSupportMatrix,
  withQuoteSources,
  liveWarningLines,
  delayedQuoteSummary,
  quoteColumnNotice,
} from './assetSupportMatrix';
import { BROKERS } from '../api/client';
import type { QuoteSourceRow } from '../api/client';

/**
 * ★큰글씨 고객의 인스턴스 추가 화면 안내 줄 넷이 붙거나 잘린다★
 *
 * 이 화면은 고객이 **증권사·거래소 계좌를 잇는** 자리다. 잘리면 이렇게 된다 ::
 *   · `connOptDesc` — 「PC 전용」이 안 보여 폰 고객이 OCX 를 고르고, 뒤에 가서야
 *     폰에서 못 쓴다는 것을 안다.
 *   · `matrixFoot` — 비교표의 초록 칸을 「체결이 된다」로 읽는다. 그게 아니라는
 *     §178 단서가 바로 그 줄이다.
 *   · `kisHelpText` — 상자 셋의 본문이다. **키를 어디서 발급받는지 · 이 조합에
 *     키가 필요한지 아닌지**가 전부 이 줄에 있다. 붙어 버리면 고객이 계좌를 못 잇는다.
 *   · `blockedNoteText` — ⚠️ 상자 **둘**의 본문이다. 고른 증권사가 **왜 막혀 있는지**와
 *     **대신 무엇을 하면 되는지**가 여기에만 있다. 붙어 버리면 고객은 안 붙는 계좌를
 *     등록하고, 「NXT 는 증권사가 아니다」·「키움 프로그램이 떠 있으면 주문이 키움
 *     계좌로 나갈 수 있다」는 §178 경고를 못 읽는다.
 *   · `paperWarnText` — App Key 칸 **바로 위** ⚠️ 상자의 본문이다. 모의투자를 켠 고객이
 *     **어떤 키를 넣어야 하는지**가 여기에만 있다. 붙어 버리면 고객은 실전 앱키를
 *     모의 칸에 넣고, 시세가 0원으로 뜨거나 주문이 거부되는 계좌를 등록한다 — 이
 *     상자가 막으려던 바로 그 일이다.
 *   · `matrixWarn` — 비교표 **맨 위** ⚠️ 줄 둘이다. 「폰으로 등록하셔도 PC 가 꺼져
 *     있으면 실전 주문이 전송되지 않습니다」(브리지)와 「지금 실시간이 아닌 시세로
 *     돕니다」(지연 시세)가 여기에만 있다 — 고객이 **계좌를 만들기 전에** 읽는
 *     경고다. 붙어 버리면 폰으로 국내주식 전략을 켜 두고 PC 를 끄거나, 전일 종가로
 *     도는 자산군을 실시간으로 믿는다.
 *   · `matrixCell` — 비교표의 **표 칸 셋**이다(「모의투자 …」·「실전 주문 …」·「시세 …」).
 *     위 ⚠️ 줄들과 달리 이 칸은 **판정 그 자체**라, 붙어 버리면 「실전 주문 내 PC 의
 *     브리지를 거쳐 전송 · **PC 가 켜져 있어야 합니다**」에서 뒤엣말(조건)이 안 읽히고
 *     「전송」만 남는다 — 고객은 그 자산군이 그냥 되는 줄로 읽는다.
 *
 * 이 파일이 재는 것은 셋이다 ::
 *   ⑴ 네 자리의 고치기 전 비가 실제로 좁았는가(= 지어낸 문제가 아니다)
 *   ⑵ 그 문장이 **실제로 여러 줄이 되는 회가 있는가** — 한 줄뿐이면 고칠 것이 0개다
 *      (글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했고, 여기서는 그 글귀가
 *      좁은 알약 한 줄에 안 들어갈 길이임을 글자수로 못 박는다)
 *   ⑶ **그 네 자리가 `scaledLineHeight` 를 실제로 부르는가** — 배선이 빠지면 고객
 *      화면은 한 픽셀도 안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다.
 *      소스를 못 찾으면 «통과» 로 넘기지 않고 던진다(§178).
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALE_145 = 1.45;

/** 네 자리는 한 화면 안이다 — 키 · 그 문장의 `fontSize` · StyleSheet 이름. */
const SCREEN = 'app/instance-add.tsx';
const SITES = [
  { key: 'connOptDesc', fontSize: 10, style: 'connOptDesc' },
  { key: 'matrixFoot', fontSize: 10, style: 'matrixFoot' },
  { key: 'kisHelpText', fontSize: 11, style: 'kisHelpText' },
  { key: 'blockedNoteText', fontSize: 11, style: 'blockedNoteText' },
  { key: 'paperWarnText', fontSize: 11, style: 'paperWarnText' },
  { key: 'matrixWarn', fontSize: 11, style: 'matrixWarn' },
  { key: 'disclaimerText', fontSize: 11, style: 'disclaimerText' },
  { key: 'matrixNoteWarnText', fontSize: 11, style: 'matrixNoteWarnText' },
  { key: 'matrixNoteInfoText', fontSize: 11, style: 'matrixNoteInfoText' },
  { key: 'matrixCell', fontSize: 10, style: 'matrixCell' },
] as const;

/**
 * `kisHelpText`·`blockedNoteText` 는 앞의 둘과 갈린다 — 145% 환산비가 **1.003** 이라 글자가 줄상자를
 * 넘지는 «않는다». 그래서 「1 아래로 떨어진다」 묶음에는 넣지 않고, 한글 줄상자(1.3)
 * 보다 좁다는 것만 따로 못 박는다. 없는 문제를 만들지 않기 위해서다(§178).
 */
const FS11_SITES = [
  'kisHelpText',
  'blockedNoteText',
  'paperWarnText',
  'matrixWarn',
  'disclaimerText',
  'matrixNoteWarnText',
  'matrixNoteInfoText',
] as const;
/**
 * 145% 에 환산비가 **1 아래로 떨어지지는 않는** 자리 — 위 일곱(fs 11 / lh 16 · 1.003)에
 * `matrixCell`(fs 10 / lh 15 · **1.034**)을 더한 여덟이다. `matrixCell` 은 fs 가 10 이라
 * `FS11_SITES` 에 넣을 수 없다(그 묶음은 11 을 수로 못 박는다) — 그래서 따로 적는다.
 */
const OVER_ONE_SITES = [...FS11_SITES, 'matrixCell'] as const;
const SITES_UNDER_ONE = SITES.filter(
  (s) => !(OVER_ONE_SITES as readonly string[]).includes(s.key),
);

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('인스턴스 추가 안내 줄 열의 줄 높이 — 고치기 전에 실제로 좁았다', () => {
  it('기준값 열이 한 곳으로 적혀 있다 — 자리마다 베끼면 갈린다', () => {
    expect(INSTANCE_ADD_LINE_HEIGHTS).toEqual({
      connOptDesc: 13,
      matrixFoot: 14,
      kisHelpText: 16,
      blockedNoteText: 16,
      paperWarnText: 16,
      matrixWarn: 16,
      disclaimerText: 16,
      matrixNoteWarnText: 16,
      matrixNoteInfoText: 16,
      matrixCell: 15,
    });
  });

  it('배율 1(기본)에서는 열 다 한글 줄상자보다 넉넉했다 — 기본 고객은 결함이 0개였다', () => {
    for (const s of SITES) {
      expect(
        INSTANCE_ADD_LINE_HEIGHTS[s.key] / s.fontSize,
        s.key,
      ).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('145% 에서는 앞의 둘이 줄 높이가 글자보다도 작아졌다 — 위아래가 잘리는 쪽이다', () => {
    for (const s of SITES_UNDER_ONE) {
      expect(
        INSTANCE_ADD_LINE_HEIGHTS[s.key] / (s.fontSize * SCALE_145),
        s.key,
      ).toBeLessThan(1);
    }
  });

  it('fs 11 인 일곱은 잘리지는 않지만 한글 줄상자보다 좁아진다 — 줄과 줄이 붙는다', () => {
    for (const key of FS11_SITES) {
      const ratio = INSTANCE_ADD_LINE_HEIGHTS[key] / (11 * SCALE_145);
      // 1 은 넘는다(글자가 상자 밖으로 나가지는 않는다) — 그렇게 적는다.
      expect(ratio, key).toBeGreaterThan(1);
      // 그러나 한글 줄상자에는 한참 못 미친다 — 이것이 고칠 결함이다.
      expect(ratio, key).toBeLessThan(KO_MIN_RATIO);
    }
  });

  it('배율만큼 키우면 열 다 줄상자를 되찾는다', () => {
    for (const s of SITES) {
      const fixed = scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS[s.key], SCALE_145);
      expect(fixed / (s.fontSize * SCALE_145), s.key).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    }
  });

  it('배율 1 고객 화면은 0픽셀 변경이다 — 되던 것을 바꾸지 않았다(열 다)', () => {
    for (const s of SITES) {
      const lh = INSTANCE_ADD_LINE_HEIGHTS[s.key];
      expect(scaledLineHeight(lh, 1), s.key).toBe(lh);
    }
  });
});

describe('그 문장이 여러 줄이 되는 회가 있다 — 한 줄뿐이면 고칠 것이 0개다', () => {
  /**
   * 360dp 기기에서 [연결 방식] 알약의 안쪽 폭은 138px 이다(화면 328 − 가운데 틈 8 을
   * 둘로 나눠 160, 테두리 1·안쪽 여백 10 씩 뺀다). 145%(fs 14.5)에서 한 줄에 들어가는
   * 한글은 **9자**다 — 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다.
   * 비교표 단서는 표 안쪽 306px 로 넓지만 57자라 100% 에서도 2줄이다.
   */
  const KO_PER_LINE_IN_PILL_145 = 9;

  it('연결 방식 설명 둘이 좁은 알약 한 줄에 못 들어간다 — 화면이 그 글귀를 그대로 그린다', () => {
    const code = src(SCREEN);
    for (const desc of ['앱키 발급 후 입력 · 모바일/PC 어디서나', '영웅문/HTS 로그인 · PC 전용']) {
      expect(code).toContain(desc);
      expect(desc.length, desc).toBeGreaterThan(KO_PER_LINE_IN_PILL_145);
    }
  });

  it('「PC 전용」이라는 말이 그 줄에 남아 있다 — 폰 고객이 OCX 를 고르지 않게 하는 말이다', () => {
    expect(src(SCREEN)).toContain('PC 전용');
  });

  it('비교표 단서는 넓은 표에서도 여러 줄이다 — 「체결된다」로 읽지 말라는 §178 줄이다', () => {
    const code = src(SCREEN);
    const foot = '실제 체결은 증권사·거래소 계좌 상태와';
    expect(code).toContain(foot);
    expect(code).toContain('주문이 전송되는 경로가 있는지까지입니다');
  });
});

describe('연결 안내 상자 셋의 본문은 «한 줄인 회가 아예 없다»', () => {
  /**
   * 상자 안쪽 폭 **301px** = 화면 360 − `container` `paddingHorizontal` `Spacing.xl`(16)×2
   * − `kisHelp` 의 `borderLeftWidth`(3) − `padding`(12)×2. 글꼴 실측은
   * `.ai-team/measure-wrap-lines.py` 가 했다(fs 11 · Noto Sans KR).
   *
   * ★글귀를 화면 소스에서 베끼지 않았다★ `plan.paper.text` 는 `paperMode` 가,
   * 절차 줄은 `brokerGuideUrl` 이 짓는다 — **그 함수를 실제로 불러** 재고, 그 파일에
   * 못 박는다. 글귀가 짧아지면 이 시험이 먼저 깨져 다시 재게 된다.
   */
  const BOX_WIDTH = 301;

  it('상자 안쪽 폭 301px 을 짓는 수 셋이 화면에 그대로 있다 — 하나만 바뀌어도 다시 재야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('paddingHorizontal: Spacing.xl');
    expect(code).toContain('marginTop: 12, padding: 12,');
    expect(code).toContain('borderLeftWidth: 3');
    // 360 − 16×2 − 3 − 12×2
    expect(360 - 16 * 2 - 3 - 12 * 2).toBe(BOX_WIDTH);
  });

  it('OCX 상자는 줄바꿈만으로 이미 여섯 줄이다 — 배율과 무관하게 여러 줄이다', () => {
    const code = src(SCREEN);
    const at = code.indexOf('✅ App Key 발급 불필요');
    expect(at, 'OCX 안내 글귀를 화면에서 못 찾았다').toBeGreaterThan(-1);
    const box = code.slice(at, code.indexOf('</Text>', at));
    // 화면 소스에 적힌 줄바꿈 토막을 센다 — 역슬래시와 n **두 글자**이지 실제 개행이 아니다.
    // 홑 줄바꿈 셋 + 겹 줄바꿈 하나 = 문단 다섯 + 빈 줄 하나 = **여섯 줄**.
    const BS = String.fromCharCode(92);
    const BR = `{'` + BS + `n'}`;
    expect(box.split(BR).length - 1).toBe(3);
    expect(box).toContain(`{'` + BS + `n` + BS + `n'}`);
  });

  it('「연결 키가 필요 없습니다」 본문은 가장 짧은 회로 바닥을 재도 100% 부터 두 줄이다', () => {
    // 함수를 실제로 부른다 — 소스에서 베끼면 사이에 끼는 토막을 놓친다.
    const shortest = paperFieldPlan('us_stock', 'openapi', 'kis_us', true).paper?.text ?? '';
    expect(shortest, 'paperFieldPlan 이 글귀를 안 줬다').not.toBe('');
    // fs 11 · 301px 에서 실측 379.0px(> 301) — 100% 에서 이미 2줄이다.
    expect(shortest.length).toBeGreaterThan(40);
    // 화면이 그 값을 그대로 그린다.
    expect(src(SCREEN)).toContain("{plan.paper?.text ?? ''}");
  });

  it('그 본문을 짓는 곳이 `paperMode` 다 — 거기 글귀가 짧아지면 이 시험이 먼저 깨진다', () => {
    const lib = src('src/lib/paperMode.ts');
    expect(lib).toContain('한국투자 모의투자(해외주식)에 붙습니다');
    expect(lib).toContain('핀큐AI 안에서 가상으로 체결됩니다');
  });

  it('「공식 Open API 발급」은 머릿줄만으로도 115% 부터 두 줄이다', () => {
    const code = src(SCREEN);
    const head = '증권사/거래소 홈페이지에 접속해서 OpenAPI 키를 발급받으세요.';
    expect(code).toContain(head);
    // 실측 :: 100% 287.0px(1줄) → 115% 348.0px(2줄) · 301px 기준.
    expect(code).toContain('발급된 App Key / Secret 를 아래에 입력하세요.');
    // 절차 줄이 그 사이에 더 붙는다 — 글귀는 `brokerGuideUrl` 이 짓는다.
    for (const bt of ['kiwoom', 'korea', 'upbit', 'binance']) {
      expect(brokerGuideStep(bt), bt).toBeTruthy();
    }
  });

  it('배선이 셋이다 — 상자가 셋이라 하나만 고치면 나머지 둘이 그대로 붙는다', () => {
    const code = src(SCREEN);
    const needle = 'lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.kisHelpText, fontScale)';
    expect(code.split(needle).length - 1).toBe(3);
  });
});

describe('⚠️ 「왜 막혀 있는가」 상자 둘의 본문도 «한 줄인 회가 아예 없다»', () => {
  /**
   * ★폭이 `kisHelp` 와 다르다 — 이름을 합치지 않은 까닭이다★
   * 상자 안쪽 폭 **306px** = 화면 360 − `container` `paddingHorizontal` `Spacing.xl`(16)×2
   * − `blockedNote` 의 `padding`(10)×2 − `borderWidth`(1)×2. 같은 화면인데도
   * `kisHelp` 의 301 과 **5px 갈린다**(padding 12·borderLeft 3 이라서다).
   *
   * ★글귀를 화면 소스에서 베끼지 않았다★ 두 글귀는 `unselectableNote`(증권사 칸 아래)와
   * `connectionNotice`([연결 방식] 아래)가 짓는다 — **그 함수를 실제로 불러** 재고
   * 여기에 못 박는다. 사이에 끼는 토막(증권사 이름 목록)을 놓치지 않기 위해서다.
   *
   * 글꼴 실측(`.ai-team/measure-wrap-lines.py` · fs 11 · Noto Sans KR · 306px) ::
   *   · 「국내주식」 회 418자 — 100% **11줄** → 115% 14 → 130% 15 → 145% **18줄**
   *   · 삼성·미래에셋 회 89자 — 100% **3줄** → 130% 4 → 145% **4줄**
   */
  const BOX_WIDTH = 306;

  it('상자 안쪽 폭 306px 을 짓는 수 셋이 화면에 그대로 있다 — 하나만 바뀌어도 다시 재야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('paddingHorizontal: Spacing.xl');
    const at = code.indexOf('blockedNote: {');
    expect(at, '`blockedNote` 스타일 블록을 못 찾았다').toBeGreaterThan(-1);
    const box = code.slice(at, code.indexOf('},', at));
    expect(box).toContain('padding: 10');
    expect(box).toContain('borderWidth: 1');
    // 360 − 16×2 − 10×2 − 1×2
    expect(360 - 16 * 2 - 10 * 2 - 1 * 2).toBe(BOX_WIDTH);
  });

  it('`kisHelp` 상자(301px)와 폭이 갈린다 — 그래서 두 이름을 따로 둔다', () => {
    const KIS_BOX_WIDTH = 360 - 16 * 2 - 3 - 12 * 2;
    expect(KIS_BOX_WIDTH).toBe(301);
    expect(BOX_WIDTH).not.toBe(KIS_BOX_WIDTH);
  });

  it('증권사 칸 아래 상자는 「국내주식」 회에 100% 에서도 여러 줄이다 — 함수를 실제로 불렀다', () => {
    const note = unselectableNote(BROKERS.filter((b) => b.assetClass === 'stock'));
    expect(note, '국내주식 회에 막힌 증권사가 하나도 없다고 나왔다').not.toBeNull();
    // 실측 :: fs 11 · 306px 에서 글자폭 3183.0px — 306 으로 나누면 이미 열 줄이 넘는다.
    expect(note!.text.length).toBeGreaterThan(300);
    // 잘리면 안 되는 §178 경고 둘이 **이 본문 안에** 있다.
    expect(note!.text).toContain('주문이 키움 계좌로 나갈 수 있습니다');
    expect(note!.text).toContain('대체거래소(ATS)');
    // 화면이 그 값을 그대로 그린다.
    expect(src(SCREEN)).toContain('{blockedNote.text}');
  });

  it('[연결 방식] 아래 상자도 100% 에서 세 줄이다 — 「대신 OCX 로 연결하라」가 그 안이다', () => {
    const notice = connectionNotice('samsung', 'stock');
    expect(notice, '삼성을 고른 회에 안내가 안 나왔다').not.toBeNull();
    // 실측 :: fs 11 · 306px 에서 글자폭 684.0px(= 306 의 두 배가 넘는다) — 3줄이다.
    expect(notice!.text.length).toBeGreaterThan(60);
    expect(notice!.text).toContain('HTS 로그인(OCX) 방식으로 연결해 주세요');
    expect(src(SCREEN)).toContain('{connNotice.text}');
  });

  it('배선이 둘이다 — 상자가 둘이라 한 쪽만 고치면 나머지가 그대로 붙는다', () => {
    const code = src(SCREEN);
    const needle = 'lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.blockedNoteText, fontScale)';
    expect(code.split(needle).length - 1).toBe(2);
  });
});

describe('⚠️ 「어떤 키를 넣어야 하는가」 상자의 본문도 «한 줄인 회가 아예 없다»', () => {
  /**
   * ★상자 안쪽 폭 306px — `blockedNote` 와 **같은 수**다★
   * 306 = 화면 360 − `container` `paddingHorizontal` `Spacing.xl`(16)×2
   * − `paperWarn` 의 `padding`(10)×2 − `borderWidth`(1)×2. 조상까지 훑어 셌다 ::
   * 이 상자는 `kisHelp` 와 **형제**로 `ScrollView style={styles.container}` 바로 아래에
   * 있다(가운데 끼는 `View` 가 없다).
   *
   * ★그래도 값을 합치지 않았다★ 밑값(16)·폭(306)이 `blockedNoteText` 와 둘 다 같지만
   * 글귀를 짓는 곳이 다르고(`paperMode.keyWarning` vs `brokerSupport`·`loginMethodHost`)
   * 상자도 다른 자리다 — 한쪽 여백이 바뀌면 다른 쪽이 따라가면 안 된다.
   *
   * ★글귀를 화면 소스에서 베끼지 않았다★ 네 글귀는 `paperMode` 가 짓고 화면은
   * `plan.paper.keyWarning` 을 그대로 그린다 — **`paperFieldPlan` 을 `BROKERS` 전수 ×
   * 연결방식으로 실제로 불러** 받아 쟀다(아래 시험이 그 전수를 다시 돈다).
   *
   * 글꼴 실측(`.ai-team/measure-wrap-lines.py` · fs 11 · Noto Sans KR · 306px ·
   * 화면이 앞에 붙이는 `⚠️ ` 까지 넣었다) ::
   *   · 42자(테스트넷) — 100% 358.0px **2줄** → 145% 543.0px **2줄**
   *   · 43자(한국투자 모의 해외) — 100% 360.0px 2줄 → 145% 547.0px 2줄
   *   · 53자(국내주식 모의투자) — 100% 440.0px **2줄** → 145% 668.0px **3줄**
   *   · 55자(알파카 페이퍼) — 100% 445.0px 2줄 → 145% 678.0px **3줄**
   * 즉 **가장 짧은 회도 100% 에서 이미 2줄**이다 — 한 줄인 회가 없다.
   */
  const BOX_WIDTH = 306;

  /** 화면이 그 앞에 붙이는 토막. 이것까지 넣어야 실측 폭이 맞는다. */
  const PREFIX = '⚠️ ';

  /** `paperFieldPlan` 을 전수로 돌려 실제 `keyWarning` 을 받는다 — 소스에서 베끼지 않는다. */
  function keyWarnings(): string[] {
    const seen = new Set<string>();
    for (const b of BROKERS) {
      for (const conn of ['openapi', 'ocx'] as const) {
        const w = paperFieldPlan(b.assetClass, conn, b.id, true).paper?.keyWarning;
        if (w) seen.add(w);
      }
    }
    return [...seen];
  }

  it('상자 안쪽 폭 306px 을 짓는 수 셋이 화면에 그대로 있다 — 하나만 바뀌어도 다시 재야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('paddingHorizontal: Spacing.xl');
    const at = code.indexOf('paperWarn: {');
    expect(at, '`paperWarn` 스타일 블록을 못 찾았다').toBeGreaterThan(-1);
    const box = code.slice(at, code.indexOf('},', at));
    expect(box).toContain('padding: 10');
    expect(box).toContain('borderWidth: 1');
    // 360 − 16×2 − 10×2 − 1×2
    expect(360 - 16 * 2 - 10 * 2 - 1 * 2).toBe(BOX_WIDTH);
  });

  it('`blockedNote` 상자와 폭이 같다 — 그래도 이름을 합치지 않았다(글귀를 짓는 곳이 다르다)', () => {
    const BLOCKED_BOX_WIDTH = 360 - 16 * 2 - 10 * 2 - 1 * 2;
    expect(BOX_WIDTH).toBe(BLOCKED_BOX_WIDTH);
    // 값이 갈릴 자리를 둘로 들고 있다는 것을 못 박는다 — 오늘은 같은 수다.
    expect(INSTANCE_ADD_LINE_HEIGHTS.paperWarnText).toBe(
      INSTANCE_ADD_LINE_HEIGHTS.blockedNoteText,
    );
    expect(Object.keys(INSTANCE_ADD_LINE_HEIGHTS)).toContain('paperWarnText');
    expect(Object.keys(INSTANCE_ADD_LINE_HEIGHTS)).toContain('blockedNoteText');
  });

  it('`paperMode` 가 짓는 경고가 넷이다 — 함수를 실제로 불러 받았다', () => {
    const ws = keyWarnings();
    expect(ws.length, ws.join(' | ')).toBe(4);
  });

  it('가장 짧은 회도 306px 에 한 줄로 안 들어간다 — 고칠 결함이 실재한다', () => {
    const ws = keyWarnings().map((w) => PREFIX + w);
    const shortest = ws.reduce((a, b) => (a.length <= b.length ? a : b));
    // 실측 :: 45자(= `⚠️ ` + 42자)가 fs 11 · 100% 에서 358.0px — 306 을 이미 넘는다.
    expect(shortest.length).toBeGreaterThan(40);
    for (const w of ws) expect(w.length, w).toBeGreaterThan(40);
  });

  it('실계좌 키를 모의 칸에 넣으면 무슨 일이 나는지가 그 본문 안에 있다 — 잘리면 안 되는 §178 줄이다', () => {
    const joined = keyWarnings().join(' | ');
    expect(joined).toContain('실전 앱키를 넣으면 시세가 0원으로 뜨고 주문이 거부됩니다');
    expect(joined).toContain('실전 앱키로는 모의 서버에 붙지 않습니다');
    expect(joined).toContain('실계좌 키를 넣어도 테스트넷에는 붙지 않습니다');
    expect(joined).toContain('키를 비우면 거래소에 붙지 않고');
  });

  it('화면이 그 값을 그대로 그린다 — 앞에 `⚠️ ` 를 붙인다', () => {
    const code = src(SCREEN);
    expect(code).toContain('{plan.paper.keyWarning}');
    expect(code).toContain(`${PREFIX}{plan.paper.keyWarning}`);
  });

  it('배선이 하나다 — 상자가 하나라 그 하나가 빠지면 이 본문만 그대로 붙는다', () => {
    const code = src(SCREEN);
    const needle = 'lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.paperWarnText, fontScale)';
    expect(code.split(needle).length - 1).toBe(1);
  });
});

describe('⭐ 표 맨 위 ⚠️ 경고 줄도 «한 줄인 회가 아예 없다»', () => {
  /**
   * ★이 자리는 폭이 **두 번** 깎인다 — 같은 표 안의 `matrixFoot` 와도 갈린다★
   *   화면 360 − `container` `paddingHorizontal` `Spacing.xl`(16)×2 = **328**
   *   → `matrixBox` 의 `padding`(10)×2 + `borderWidth`(1)×2 를 빼 **306**
   *     (= `matrixFoot` 가 쓰는 표 안쪽 폭)
   *   → 다시 `matrixWarn` **자신의** `padding`(8)×2 + `borderWidth`(1)×2 를 빼 **288**.
   * 이 줄은 표 안에 ⚠️ 통이 하나 더 있어서 그런다.
   *
   * ★글귀를 화면 소스에서 베끼지 않았다★ 두 글귀는 `liveWarningLines` 와
   * `delayedQuoteSummary` 가 **자산군 표를 돌며** 짓는다 — 사이에 끼는 자산군 이름
   * 목록(「국내주식 · HTS 로그인 · 국내주식 · 앱키(OpenAPI) · …」)을 소스에서 베끼면
   * 놓친다. 그래서 그 함수를 **실제로 불러** 재고 여기에 못 박는다.
   *
   * 글꼴 실측(`.ai-team/measure-wrap-lines.py` · fs 11 · Noto Sans KR · 288px ·
   * 화면이 앞에 붙이는 `⚠️ ` 까지 넣었다) ::
   *   · 브리지 경고 88자 — 100% 650.0px **3줄** → 130%부터 **4줄**
   *   · 지연 시세 경고(국내주식 한 벌만 지연인 가장 짧은 회) 88자 —
   *     100% 624.0px **3줄** → 145% **4줄**
   *   · 다섯 벌 다 지연인 회 119자 — 100% 823.0px **3줄** → 145% **5줄**
   * 즉 **배율이 1 인 고객도 이미 3줄**이다 — 한 줄인 회가 없다.
   */
  const BOX_WIDTH = 288;

  /** 화면이 그 앞에 붙이는 토막. 이것까지 넣어야 실측 폭이 맞는다. */
  const PREFIX = '⚠️ ';

  /** 화면이 표에 넘기는 자산군 다섯 — 아래 시험이 화면 소스와 같은가를 본다. */
  const TABS = ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const;

  function rows() {
    return assetSupportMatrix(TABS as unknown as Parameters<typeof assetSupportMatrix>[0]);
  }

  it('상자 안쪽 폭 288px 을 짓는 수 다섯이 화면에 그대로 있다 — 하나만 바뀌어도 다시 재야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('paddingHorizontal: Spacing.xl');
    const boxAt = code.indexOf('matrixBox: {');
    expect(boxAt, '`matrixBox` 스타일 블록을 못 찾았다').toBeGreaterThan(-1);
    const box = code.slice(boxAt, code.indexOf('},', boxAt));
    expect(box).toContain('padding: 10');
    expect(box).toContain('borderWidth: 1');
    const warnAt = code.indexOf('matrixWarn: {');
    expect(warnAt, '`matrixWarn` 스타일 블록을 못 찾았다').toBeGreaterThan(-1);
    const warn = code.slice(warnAt, code.indexOf('},', warnAt));
    expect(warn).toContain('padding: 8');
    expect(warn).toContain('borderWidth: 1');
    // 360 − 16×2 − 10×2 − 1×2 − 8×2 − 1×2
    expect(360 - 16 * 2 - 10 * 2 - 1 * 2 - 8 * 2 - 1 * 2).toBe(BOX_WIDTH);
  });

  it('같은 표 안의 `matrixFoot` 와 폭도 밑값도 갈린다 — 그래서 이름을 합치지 않았다', () => {
    const FOOT_WIDTH = 360 - 16 * 2 - 10 * 2 - 1 * 2;
    expect(FOOT_WIDTH).toBe(306);
    expect(BOX_WIDTH).not.toBe(FOOT_WIDTH);
    expect(INSTANCE_ADD_LINE_HEIGHTS.matrixWarn).not.toBe(INSTANCE_ADD_LINE_HEIGHTS.matrixFoot);
  });

  it('화면이 넘기는 자산군이 이 다섯이다 — 표가 달라지면 이 시험이 먼저 깨진다', () => {
    const code = src(SCREEN);
    expect(code).toContain('assetSupportMatrix(ASSET_TABS.map((t) => t.id))');
    for (const id of TABS) expect(code, id).toContain(`id: '${id}'`);
  });

  it('브리지 경고는 100% 에서도 여러 줄이다 — 함수를 실제로 불렀다', () => {
    const lines = liveWarningLines(rows());
    expect(lines.length, lines.join(' | ')).toBe(1);
    const text = PREFIX + lines[0];
    // 실측 :: fs 11 · 288px 에서 글자폭 650.0px — 288 의 두 배가 넘는다(3줄).
    expect(text.length).toBeGreaterThan(60);
    // 잘리면 안 되는 §178 사실이 **이 본문 안**에 있다.
    expect(lines[0]).toContain('PC 가 꺼져 있으면 실전 주문이 전송되지 않습니다');
    expect(lines[0]).toContain('내 PC 의 브리지를 거쳐');
    // 화면이 그 값을 그대로 그린다.
    expect(src(SCREEN)).toContain(`${PREFIX}{line}`);
  });

  it('지연 시세 경고도 가장 짧은 회에 이미 여러 줄이다 — 서버 값을 지어내지 않았다', () => {
    // 서버가 실제로 보내는 줄 모양 그대로 만든다 — 빠진 칸이 있으면 tsc 가 먼저 잡는다.
    const delayed = (acs: readonly string[]): QuoteSourceRow[] =>
      acs.map((a) => ({
        asset_class: a,
        state: 'delayed',
        text: '전일 종가',
        source: 'fdr_daily',
        needs_server_key: false,
        server_key_configured: false,
      }));
    const shortest = delayedQuoteSummary(withQuoteSources(rows(), delayed(['stock'])));
    const longest = delayedQuoteSummary(withQuoteSources(rows(), delayed(TABS)));
    expect(shortest, '지연 회에도 경고가 null 이었다').not.toBeNull();
    expect(longest).not.toBeNull();
    // 실측 :: 88자 624.0px(3줄) · 119자 823.0px(3줄 → 145% 5줄) · 288px 기준.
    expect((PREFIX + shortest!).length).toBeGreaterThan(60);
    expect(longest!.length).toBeGreaterThan(shortest!.length);
    expect(shortest!).toContain('지금 실시간이 아닌 시세로 돕니다');
    expect(shortest!).toContain('전략 판단과 모의 체결이 그 값을 씁니다');
    expect(src(SCREEN)).toContain(`${PREFIX}{delayedQuoteWarning}`);
  });

  it('배선이 둘이다 — ⚠️ 줄이 두 갈래라 한 쪽만 고치면 나머지가 그대로 붙는다', () => {
    const code = src(SCREEN);
    const needle = 'lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.matrixWarn, fontScale)';
    expect(code.split(needle).length - 1).toBe(2);
  });
});

describe('맨 아래 고지는 «한 줄인 회가 아예 없다» — 표를 안 펼친 고객도 읽는 줄이다', () => {
  /**
   * 고지 통 안쪽 폭 **282px** = 화면 360 − `container` `paddingHorizontal` `Spacing.xl`(16)×2
   * = 328 − `disclaimerBox` 의 `padding`(12)×2 − `borderWidth`(1)×2 = 302 − 나란히 선
   * `<Ionicons size={14}>` 의 14 − `gap`(6). 이 화면 일곱 중 **혼자 282** 다.
   *
   * ★글귀를 여기 베끼지 않았다★ 이 줄은 함수가 짓지 않고 **JSX 에 박혀 있다** — 그래서
   * 화면 소스에서 그 토막을 잘라 **JSX 가 빈칸으로 접는 모양 그대로** 되살려 잰다
   * (줄바꿈+들여쓰기 → 빈칸 하나). 글귀가 바뀌면 이 시험이 먼저 다시 재게 만든다.
   */
  const BOX_WIDTH = 282;

  /** JSX 가 접은 모양 그대로 — 화면 소스에서 잘라 온다. */
  function disclaimerSentence(): string {
    const code = src(SCREEN);
    const at = code.indexOf('API 키는 서버에서');
    if (at < 0) throw new Error(`${SCREEN} 에서 고지 글귀를 못 찾았다`);
    const end = code.indexOf('</Text>', at);
    if (end < 0) throw new Error(`${SCREEN} 의 고지 Text 가 닫히는 곳을 못 찾았다`);
    // JSX 는 줄 끝 + 다음 줄 들여쓰기를 **빈칸 하나**로 접는다.
    // `\s+` 로 한 번에 접는다 — 이 글귀의 빈칸 뭉치는 «빈칸 하나»와
    // «줄바꿈+들여쓰기» 둘뿐이라 결과가 JSX 와 같다.
    return code.slice(at, end).replace(/\s+/g, ' ').trim();
  }

  it('폭 282px 을 짓는 수 넷이 화면에 그대로 있다 — 하나만 바뀌어도 다시 재야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('paddingHorizontal: Spacing.xl');
    const at = code.indexOf('disclaimerBox: {');
    expect(at, '`disclaimerBox` 스타일 블록을 못 찾았다').toBeGreaterThan(-1);
    const box = code.slice(at, code.indexOf('},', at));
    expect(box).toContain('padding: 12');
    expect(box).toContain('borderWidth: 1');
    expect(box).toContain('gap: 6');
    // 아이콘이 **나란히** 서기 때문에 폭이 깎인다 — 통이 row 인 것까지 못 박는다.
    expect(box).toContain("flexDirection: 'row'");
    expect(code).toContain('name="information-circle-outline" size={14}');
    // 360 − 16×2 − 12×2 − 1×2 − 14 − 6
    expect(360 - 16 * 2 - 12 * 2 - 1 * 2 - 14 - 6).toBe(BOX_WIDTH);
  });

  it('이 화면의 다른 어느 자리와도 폭이 같지 않다 — 그래서 이름을 합치지 않았다', () => {
    const MATRIX_WARN = 360 - 16 * 2 - 10 * 2 - 1 * 2 - 8 * 2 - 1 * 2; // 288
    const MATRIX_FOOT = 360 - 16 * 2 - 10 * 2 - 1 * 2; // 306
    const KIS_HELP = 360 - 16 * 2 - 3 - 12 * 2; // 301
    for (const w of [MATRIX_WARN, MATRIX_FOOT, KIS_HELP]) expect(BOX_WIDTH).not.toBe(w);
  });

  it('고지는 100% 에서도 두 줄이다 — 한 줄뿐이면 고칠 것이 0개였다', () => {
    const text = disclaimerSentence();
    // 실측(`.ai-team/measure-wrap-lines.py` · fs 11 · 282px) ::
    //   100% 455.0px(2줄) · 115% 549.0px(3줄) · 130% 593.0px(3줄) · 145% 689.0px(3줄).
    // 글자폭이 폭의 한 배를 넘으면 2줄 이상이다 — 그 사실만 글자수로 못 박는다.
    expect(text.length).toBeGreaterThan(40);
    // JSX 가 접었으니 소스의 줄바꿈이 문장 안에 남아 있지 않다.
    // 접힌 뒤에는 빈칸이 **두 개 이어지는 곳**도, 개행도 남지 않는다.
    expect(text).not.toMatch(/\s\s/);
    expect(text.includes(String.fromCharCode(10))).toBe(false);
  });

  it('잘리면 안 되는 사실 둘이 이 줄 안에 있다 — 고지가 잘리는 것은 없는 것보다 나쁘다', () => {
    const text = disclaimerSentence();
    // ⓐ 넣은 키가 평문으로 안 쌓인다.
    expect(text).toContain('AES-256');
    // ⓑ **출금 권한은 빼라** — 이 말이 안 읽히면 출금 권한까지 켠 키를 붙인다.
    expect(text).toContain('출금 권한은 제외하세요');
    expect(text).toContain('거래 권한만 부여');
  });

  it('배선이 하나다 — 이 고지는 갈래가 없다(글귀가 한 벌뿐이다)', () => {
    const code = src(SCREEN);
    const needle =
      'lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.disclaimerText, fontScale)';
    expect(code.split(needle).length - 1).toBe(1);
  });
});

describe('「시세」 칸이 «왜 없는가»를 적는 줄도 «한 줄인 회가 아예 없다»', () => {
  /**
   * ★이 줄이 사라지면 §178 이 사라진다★ 시세 출처를 못 물어봤거나 서버가 하나도 안
   * 알려 준 회에 비교표는 「시세」 칸을 **통째로 안 그린다**. 그 빈자리를 「실시간이다」로
   * 읽지 말라고 적는 줄이 이것 하나다 — 붙어서 안 읽히면 빈 상태에 사유를 안 붙인
   * 것과 같다.
   *
   * 상자 안쪽 폭 **288px** = 화면 360 − `container` `paddingHorizontal` `Spacing.xl`(16)×2
   * − `matrixBox` 의 `padding`(10)×2 − `borderWidth`(1)×2 − `matrixNoteBox*` 의
   * `padding`(8)×2 − `borderWidth`(1)×2. `matrixWarn` 과 **같은 수**다(둘 다 표 안에
   * 통이 하나 더 겹친다) — 그래도 이름을 합치지 않는다(아래 시험).
   *
   * ★글귀를 화면 소스에서 베끼지 않았다★ `quoteColumnNotice` 를 **실제로 불러** 갈래
   * 넷을 다 받고, 화면이 앞에 붙이는 `⚠️ `/`⏳ ` 까지 넣어 쟀다
   * (`.ai-team/measure-wrap-lines.py` · fs 11 · Noto Sans KR · 288px) ::
   *   · `idle` — **null**(표를 안 펼쳤다 · 할 말이 없다)
   *   · `loading` 52자 — 100% **2줄**(412.0px) → 145% **3줄**(627.0px)
   *   · `failed` 95자 — 100% **3줄**(738.0px) → 115%부터 **4줄**(898.0 → 1127.0px)
   *   · 출처 0건 60자 — 100% **2줄**(469.0px) → 115%부터 **3줄**(570.0 → 715.0px)
   */
  const BOX_WIDTH = 288;

  /** 화면이 넘기는 자산군 다섯 — 위 `matrixWarn` 묶음과 같은 목록이다. */
  const TABS = ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const;

  function rows() {
    return assetSupportMatrix(TABS as unknown as Parameters<typeof assetSupportMatrix>[0]);
  }

  /** 화면이 갈래마다 앞에 붙이는 토막. 이것까지 넣어야 실측 폭이 맞는다. */
  function withPrefix(n: { tone: 'info' | 'warn'; text: string }): string {
    return (n.tone === 'warn' ? '⚠️ ' : '⏳ ') + n.text;
  }

  it('상자 안쪽 폭 288px 을 짓는 수 다섯이 화면에 그대로 있다 — 하나만 바뀌어도 다시 재야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('paddingHorizontal: Spacing.xl');
    const boxAt = code.indexOf('matrixBox: {');
    expect(boxAt, '`matrixBox` 스타일 블록을 못 찾았다').toBeGreaterThan(-1);
    const box = code.slice(boxAt, code.indexOf('},', boxAt));
    expect(box).toContain('padding: 10');
    expect(box).toContain('borderWidth: 1');
    for (const name of ['matrixNoteBoxWarn: {', 'matrixNoteBoxInfo: {']) {
      const at = code.indexOf(name);
      expect(at, `${name} 스타일 블록을 못 찾았다`).toBeGreaterThan(-1);
      const note = code.slice(at, code.indexOf('},', at));
      expect(note, name).toContain('padding: 8');
      expect(note, name).toContain('borderWidth: 1');
      // ★통이 row 가 아니다★ `disclaimerBox` 와 달리 아이콘이 나란히 서지 않아
      // 폭이 더 깎이지 않는다 — 아이콘은 글 앞에 붙는 토막이다(위 실측에 넣었다).
      expect(note, name).not.toContain('flexDirection');
    }
    // 360 − 16×2 − 10×2 − 1×2 − 8×2 − 1×2
    expect(360 - 16 * 2 - 10 * 2 - 1 * 2 - 8 * 2 - 1 * 2).toBe(BOX_WIDTH);
  });

  it('오늘은 `matrixWarn` 과 밑값·폭이 셋 다 같다 — 그래도 이름을 합치지 않는다', () => {
    const MATRIX_WARN_WIDTH = 360 - 16 * 2 - 10 * 2 - 1 * 2 - 8 * 2 - 1 * 2;
    expect(BOX_WIDTH).toBe(MATRIX_WARN_WIDTH);
    expect(INSTANCE_ADD_LINE_HEIGHTS.matrixNoteWarnText).toBe(INSTANCE_ADD_LINE_HEIGHTS.matrixWarn);
    expect(INSTANCE_ADD_LINE_HEIGHTS.matrixNoteInfoText).toBe(INSTANCE_ADD_LINE_HEIGHTS.matrixWarn);
    // 그래도 셋은 갈릴 이유가 있다 — 통과 글자색과 글귀를 짓는 곳이 다르다.
    const code = src(SCREEN);
    expect(code).toContain('matrixNoteWarnText: { color: Colors.textPrimary');
    expect(code).toContain('matrixNoteInfoText: { color: Colors.textMuted');
  });

  it('표를 안 펼친 회에는 아무 말도 하지 않는다 — 없는 말을 지어내지 않는다(§178)', () => {
    expect(quoteColumnNotice('idle', rows())).toBeNull();
    // 칸이 그려졌으면 표가 스스로 말한다 — 덧붙일 말이 없다.
    // 서버가 실제로 보내는 줄 모양 그대로 만든다 — 빠진 칸이 있으면 tsc 가 먼저 잡는다.
    const realtime: QuoteSourceRow[] = TABS.map((a) => ({
      asset_class: a,
      state: 'realtime',
      text: '실시간',
      source: 'ws',
      needs_server_key: false,
      server_key_configured: false,
    }));
    expect(quoteColumnNotice('ok', withQuoteSources(rows(), realtime))).toBeNull();
  });

  it('줄이 서는 세 갈래가 100% 에서도 여러 줄이다 — 함수를 실제로 불렀다', () => {
    const loading = quoteColumnNotice('loading', rows());
    const failed = quoteColumnNotice('failed', rows());
    const none = quoteColumnNotice('ok', withQuoteSources(rows(), []));
    for (const [label, n] of [
      ['loading', loading],
      ['failed', failed],
      ['출처 0건', none],
    ] as const) {
      expect(n, `${label} 회에 안내가 null 이었다`).not.toBeNull();
      // fs 11 · 288px 에서 글자폭이 폭의 한 배를 넘으면 2줄 이상이다.
      // 실측 :: 412.0 / 738.0 / 469.0px — 셋 다 288 을 넘는다.
      expect(withPrefix(n!).length, label).toBeGreaterThan(45);
    }
    // 노랑이냐 회색이냐가 여기서 갈린다 — 배선이 두 벌이어야 하는 까닭이다.
    expect(loading!.tone).toBe('info');
    expect(failed!.tone).toBe('warn');
    expect(none!.tone).toBe('warn');
  });

  it('잘리면 안 되는 §178 사실이 이 본문 안에 있다 — 빈 칸을 실시간으로 믿게 된다', () => {
    const failed = quoteColumnNotice('failed', rows())!;
    expect(failed.text).toContain('어느 자산군이 실시간 시세로 도는지');
    expect(failed.text).toContain('모의 체결과 전략 판단이 쓰는 값도 함께 모르는 상태입니다');
    const none = quoteColumnNotice('ok', withQuoteSources(rows(), []))!;
    expect(none.text).toContain('「시세」 칸은 비워 둡니다');
    const loading = quoteColumnNotice('loading', rows())!;
    expect(loading.text).toContain('답이 오기 전까지 「시세」 칸은 그리지 않습니다');
  });

  it('화면이 그 값을 그대로 그린다 — 앞 토막까지 화면이 붙인다', () => {
    const code = src(SCREEN);
    expect(code).toContain('{quoteNote.text}');
    expect(code).toContain("{quoteNote.tone === 'warn' ? '⚠️ ' : '⏳ '}");
  });

  it('배선이 갈래마다 하나씩 둘이다 — 한 쪽만 고치면 나머지 tone 이 그대로 붙는다', () => {
    const code = src(SCREEN);
    for (const key of ['matrixNoteWarnText', 'matrixNoteInfoText'] as const) {
      const needle = `lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.${key}, fontScale)`;
      expect(code.split(needle).length - 1, key).toBe(1);
    }
  });
});

describe('비교표 «표 칸» 셋은 «100% 는 한 줄이고 115% 부터 두 줄이 된다»', () => {
  /**
   * ★이 자리는 위 묶음들과 거꾸로다 — 그래서 따로 잰다★ ⚠️ 줄들은 「한 줄인 회가 아예
   * 없다」였지만, 표 **칸**은 **100% 에서 열 갈래가 다 한 줄**이다. 즉 기본 배율 고객에게
   * 결함이 0개고, 큰글씨를 켠 고객에게만 생긴다 — 없는 문제를 만들지 않기 위해 이 사실을
   * 먼저 적는다(§178). 한 줄뿐이면 고칠 것이 0개였겠지만 **한 줄이 아니게 되는 배율이
   * 있다**.
   *
   * 표 안쪽 폭 **306px** = 화면 360 − `container` `paddingHorizontal` `Spacing.xl`(16)×2
   * − `matrixBox` 의 `padding`(10)×2 − `borderWidth`(1)×2. `matrixRow` 는
   * `paddingTop`·`borderTopWidth` 만 있어 **폭을 더 깎지 않는다**(통이 하나뿐이다) —
   * `matrixFoot` 이 쓰는 수와 **같다**.
   *
   * ★글귀를 화면 소스에서 베끼지 않았다★ `assetSupportMatrix` → `withQuoteSources` 를
   * **실제로 불러** 갈래를 받고, 화면이 앞에 이어 붙이는 `matrixCellKey` 토막
   * (「모의투자 」·「실전 주문 」·「시세 」)까지 합쳐 쟀다(한 `Text` 안에 이어 붙는다).
   * 서버 `quote_source_rows()` 의 **두 갈래**(KIS 시세 키 있음/없음)를 다 넣었다 ::
   *   · 100% — 열 갈래 **다 한 줄**(가장 긴 41자가 262.0px / 306px)
   *   · 115% — **하나**가 두 줄(브리지 41자 · 326.0px)
   *   · 130% — **셋**이 두 줄 · 145% — **넷**이 두 줄
   * 글꼴 실측은 `.ai-team/measure-wrap-lines.py` 가 했다(fs 10 · Noto Sans KR · 306px).
   */
  const BOX_WIDTH = 306;

  /** 화면이 넘기는 자산군 다섯 — 위 묶음들과 같은 목록이다. */
  const TABS = ['stock', 'us_stock', 'crypto', 'spot', 'futures'] as const;

  /**
   * 306px 한 줄에 들어가는 글자수 — 위 실측(41자 = 262.0px)에서 환산했다.
   * 100% 는 47자까지, 115% 는 **38자까지**다. 경계가 1~2자라 기기 글꼴이 다르면
   * 갈릴 수 있다 — 그래서 넉넉한 쪽으로 잡고 그 사실을 적는다.
   */
  const KO_PER_LINE_100 = 47;
  const KO_PER_LINE_115 = 38;

  /** 서버가 보내는 시세 출처 — `app/services/quote_sources.py` 의 두 갈래 그대로. */
  function quoteRows(kis: boolean): QuoteSourceRow[] {
    const base = [
      ['crypto', 'realtime', '업비트 실시간 · 15호가까지 받습니다'],
      ['us_stock', 'near', 'Yahoo 공개 시세 · 지연될 수 있고 호가는 없습니다'],
      ['spot', 'realtime', '거래소 공개 시세(바이낸스·OKX·바이빗 순) · 호가 포함'],
      ['futures', 'realtime', '거래소 공개 시세(바이낸스·OKX·바이빗 순) · 호가 포함'],
    ] as const;
    const stock = kis
      ? (['stock', 'realtime', '장중 실시간(KIS) · 장이 닫히면 전일 종가'] as const)
      : (['stock', 'delayed', '전일 종가(일봉) · 이 서버에는 실시간 시세 키가 없습니다'] as const);
    return [stock, ...base].map(([asset_class, state, text]) => ({
      asset_class,
      state,
      text,
      source: 'x',
      needs_server_key: false,
      server_key_configured: kis,
    })) as QuoteSourceRow[];
  }

  /** 한 칸에 실제로 들어가는 글귀 — 키 토막 + 값이 **이어 붙은** 한 `Text` 다. */
  function cellTexts(): string[] {
    const out: string[] = [];
    const tabs = TABS as unknown as Parameters<typeof assetSupportMatrix>[0];
    for (const kis of [true, false]) {
      for (const row of withQuoteSources(assetSupportMatrix(tabs), quoteRows(kis))) {
        out.push(`모의투자 ${row.paper.text}`);
        out.push(`실전 주문 ${row.live.text}`);
        // 서버가 답해 준 줄에만 있다 — 없는 회는 칸이 안 선다(§178).
        if (row.quote) out.push(`시세 ${row.quote.text}`);
      }
    }
    return [...new Set(out)];
  }

  it('표 안쪽 폭 306px 을 짓는 수 넷이 화면에 그대로 있다 — 하나만 바뀌어도 다시 재야 한다', () => {
    const code = src(SCREEN);
    expect(code).toContain('paddingHorizontal: Spacing.xl');
    const boxAt = code.indexOf('matrixBox: {');
    expect(boxAt, '`matrixBox` 스타일 블록을 못 찾았다').toBeGreaterThan(-1);
    const box = code.slice(boxAt, code.indexOf('},', boxAt));
    expect(box).toContain('padding: 10');
    expect(box).toContain('borderWidth: 1');
    // ★줄 통이 폭을 더 깎지 않는다★ `matrixRow` 에 좌우 여백이 생기면 위 실측이 무너진다.
    const rowAt = code.indexOf('matrixRow: {');
    expect(rowAt, '`matrixRow` 스타일 블록을 못 찾았다').toBeGreaterThan(-1);
    const row = code.slice(rowAt, code.indexOf('},', rowAt));
    expect(row).not.toContain('paddingHorizontal');
    expect(row).not.toContain('paddingLeft');
    expect(row).not.toContain('flexDirection');
    // 360 − 16×2 − 10×2 − 1×2
    expect(360 - 16 * 2 - 10 * 2 - 1 * 2).toBe(BOX_WIDTH);
  });

  it('그 자리가 `FontSize.xxs`(=10) 라는 전제를 소스로 못 박는다 — 바뀌면 이 셈이 무너진다', () => {
    expect(src(SCREEN)).toContain('matrixCell: { fontSize: FontSize.xxs }');
    expect(src('constants/colors.ts')).toContain('xxs: 10,');
  });

  it('같은 표 안의 `matrixFoot` 과 폭은 같고 밑값은 갈린다 — 그래서 이름을 합치지 않았다', () => {
    // `matrixFoot` 도 표 안쪽 306px 이다(통이 하나뿐이다).
    expect(BOX_WIDTH).toBe(360 - 16 * 2 - 10 * 2 - 1 * 2);
    expect(INSTANCE_ADD_LINE_HEIGHTS.matrixCell).not.toBe(INSTANCE_ADD_LINE_HEIGHTS.matrixFoot);
    expect(INSTANCE_ADD_LINE_HEIGHTS.matrixCell).toBe(15);
    expect(INSTANCE_ADD_LINE_HEIGHTS.matrixFoot).toBe(14);
    // 이 화면 열 중 밑값이 15 인 것은 이 자리 하나다.
    const fifteens = Object.entries(INSTANCE_ADD_LINE_HEIGHTS).filter(([, v]) => v === 15);
    expect(fifteens.map(([k]) => k)).toEqual(['matrixCell']);
  });

  it('칸 갈래가 열이다 — 함수를 실제로 불러 받았다(소스에서 베끼지 않았다)', () => {
    expect(cellTexts()).toHaveLength(10);
  });

  it('100% 에서는 열 갈래가 다 한 줄이다 — 기본 배율 고객에게는 결함이 0개였다', () => {
    for (const t of cellTexts()) {
      expect(t.length, t).toBeLessThanOrEqual(KO_PER_LINE_100);
    }
  });

  it('115% 부터 두 줄이 되는 칸이 있다 — 여기부터가 고칠 결함이다', () => {
    const wraps = cellTexts().filter((t) => t.length > KO_PER_LINE_115);
    expect(wraps.length).toBeGreaterThan(0);
  });

  it('가장 먼저 넘어가는 칸이 「PC 가 켜져 있어야 합니다」다 — 붙으면 조건이 안 읽힌다', () => {
    const longest = cellTexts().sort((a, b) => b.length - a.length)[0];
    expect(longest).toBe('실전 주문 내 PC 의 브리지를 거쳐 전송 · PC 가 켜져 있어야 합니다');
    // 조건이 **뒤엣말**이다 — 두 줄이 붙으면 이쪽이 안 읽힌다.
    expect(longest.indexOf('켜져 있어야')).toBeGreaterThan(longest.indexOf('전송'));
    expect(longest.length).toBeGreaterThan(KO_PER_LINE_115);
  });

  it('키 토막 셋을 화면이 값 앞에 이어 붙인다 — 그것까지 넣어야 폭이 맞는다', () => {
    const code = src(SCREEN);
    for (const key of ['모의투자 ', '실전 주문 ', '시세 ']) {
      expect(code, key).toContain(`<Text style={styles.matrixCellKey}>${key}</Text>`);
    }
  });

  it('배선이 칸마다 하나씩 셋이다 — 하나만 고치면 나머지 칸이 그대로 붙는다', () => {
    const code = src(SCREEN);
    const needle =
      'lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.matrixCell, fontScale)';
    expect(code.split(needle).length - 1).toBe(3);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 잘린다', () => {
  it('화면이 배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain('instanceAddLineHeight');
  });

  it('열 자리가 전부 배선되어 있다 — 하나만 빠져도 그 줄은 그대로 잘린다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      expect(code, s.key).toContain(
        `lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.${s.key}, fontScale)`,
      );
    }
  });

  it('연결 방식 알약은 둘이라 배선도 두 벌이어야 한다 — 한 쪽만 고치면 다른 알약이 잘린다', () => {
    const code = src(SCREEN);
    const needle = 'lineHeight: scaledLineHeight(INSTANCE_ADD_LINE_HEIGHTS.connOptDesc, fontScale)';
    expect(code.split(needle).length - 1).toBe(2);
  });

  it('StyleSheet 의 그 이름에 줄 높이를 숫자로 다시 적어 두지 않았다 — 두 값이 갈리면 안 된다', () => {
    const code = src(SCREEN);
    for (const s of SITES) {
      // 정규식을 쓰지 않는다 — 그 이름의 StyleSheet 선언부터 블록이 닫히는 곳까지
      // 글자로 잘라 본다(JSX 의 `styles.<이름>` 쪽은 콜론이 없어 안 걸린다).
      const at = code.indexOf(`${s.style}: {`);
      if (at < 0) throw new Error(`${SCREEN} 의 ${s.style} 스타일 블록을 못 찾았다`);
      const close = code.indexOf('},', at);
      if (close < 0) throw new Error(`${SCREEN} 의 ${s.style} 블록이 닫히는 곳을 못 찾았다`);
      expect(code.slice(at, close), s.style).not.toContain('lineHeight');
    }
  });
});
