import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import {
  PAPER_GO_LIVE_BODY_LINE_HEIGHTS, PAPER_GO_LIVE_REQ_LINE_HEIGHTS,
  PAPER_GO_LIVE_NEXT_LINE_HEIGHTS,
} from './paperGoLiveLineHeight';
import { goLiveReqBodyText, goLiveReqHowLine } from './goLiveRequirementLine';

/**
 * ★「실전 전환 준비 상태」 다섯 줄이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * ★★띠가 둘이다 — 한 수로 뭉개면 거짓이 된다★★
 * 넷(`result`·`notice`·`reqDetail`·`reqHow`)은 fs 11 / lh 16 이라 밑수 **1.4545** 로
 * **115% 부터** 한글 줄상자(1.3)를 밑돌고, 「다음 할 일」 본문(`nextText`)은
 * fs 11 / lh 18 이라 밑수 **1.6364** 로 115% 는 넘고 **130% 부터** 밑돈다.
 * 폭도 셋으로 갈린다 :: 328 · 310 · **316**.
 *
 * 이 파일이 재는 것은 여섯이다 ::
 *   ⑴ 네 자리가 **실제로 서는가** · 그 문장이 **한 줄이 아닌가** — 한 줄짜리라면 비가
 *      낮아도 고칠 결함이 0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 **115% 에서 이미** 한글 줄상자(1.3) 아래였는가(밑수 1.4545).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 328·310 이 거짓이 되므로
 *      시험이 먼저 깨져야 한다. 이 패널을 부르는 자리는 **한 곳뿐**이다.
 *   ⑹ ★두 벌을 합치지 않았는가★ 328 과 310 은 **셈이 다르다** — `reqMark.width` 나
 *      `reqRow.gap` 이 바뀌면 310 쪽만 움직인다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
/** ★115% 를 같이 잰다★ 이 띠는 130% 가 아니라 115% 부터 깨진다. */
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
/** ★「다음 할 일」은 이 배율부터 붙는다★ 넷과 갈리는 자리다. */
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;
/** 네 자리의 글자 크기 — 전부 11 이다. */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const PANEL = ['src', 'ui', 'PaperGoLivePanel.tsx'].join('/');
const SCREEN = ['app', 'paper-account.tsx'].join('/');
const LIB_MODULE = 'paperGoLiveLineHeight';

/** ⓐ `body` 직접 자식 — 폭 328px. */
const BODY_SLOTS = ['result', 'notice'] as const;
/** ⓑ 준비물 줄 안 — 폭 310px. */
const REQ_SLOTS = ['reqDetail', 'reqHow'] as const;
/** ⓒ 「다음 할 일」 본문 — 폭 316px · ★밑수가 다른 띠다★. */
const NEXT_SLOTS = ['nextText'] as const;
/** 밑수 1.4545 인 띠(넷). 배선 검사는 다섯을 다 돈다. */
const BAND_1454 = [...BODY_SLOTS, ...REQ_SLOTS] as const;
const ALL_SLOTS = [...BODY_SLOTS, ...REQ_SLOTS, ...NEXT_SLOTS] as const;

const WIRE: Record<string, string> = {
  result: 'resultLH',
  notice: 'noticeLH',
  reqDetail: 'reqDetailLH',
  reqHow: 'reqHowLH',
  nextText: 'nextLH',
};

const BASE = {
  ...PAPER_GO_LIVE_BODY_LINE_HEIGHTS,
  ...PAPER_GO_LIVE_REQ_LINE_HEIGHTS,
  ...PAPER_GO_LIVE_NEXT_LINE_HEIGHTS,
} as Record<string, number>;

/**
 * ★폭 328px 실측★ `.ai-team/measure-wrap-lines.py 328 11 …`.
 * 360 − ScrollView `padding: Spacing.md`(8)×2 − `body` `paddingHorizontal`(8)×2 = 328.
 */
const WRAP_328 = {
  /** 80자 서버 고정 고지 — 이 패널에서 가장 긴 줄이다(145% 는 word 4 · char 3). */
  notice: { 100: 2, 115: 3, 130: 3, 145: 4 },
  /** 66자 거절 사유(남은 준비물 셋) — 자산군 이름이 길면 더 는다(아래쪽 경계). */
  resultRejectThree: { 100: 2, 115: 3, 130: 3, 145: 3 },
  /** 50자 「연결 수단이 제품에 없습니다…」 — 네 배율 다 두 줄. */
  resultUnsupported: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 30자 거절 사유(남은 준비물 하나). */
  resultRejectOne: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 29자 「이미 실전 전환으로 표시돼 있습니다.」 */
  resultAlready: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 20자 「… 실전 전환으로 표시했습니다.」 — 네 배율 다 한 줄(결함 0건인 갈래). */
  resultMarked: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 17자 「실전 전환 표시를 해제했습니다.」 — 네 배율 다 한 줄(결함 0건인 갈래). */
  resultUnmarked: { 100: 1, 115: 1, 130: 1, 145: 1 },
} as const;

/**
 * ★폭 310px 실측★ `.ai-team/measure-wrap-lines.py 310 11 …`.
 * 328 − `reqMark` `width`(12) − `reqRow` `gap`(6) = 310. `width` 는 수라 배율로 안 커진다.
 */
const WRAP_310 = {
  /** 53자 「글로벌 코인 선물은 아직 실거래 연결 수단이 …」 */
  detailUnsupported: { 100: 2, 115: 2, 130: 2, 145: 3 },
  /** 49자 해외주식 연결 방법 — `detail` 이 비어 본문에 `how` 가 오는 갈래다. */
  detailHowAsBody: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 33자 「유효하지만 N일 뒤 만료됩니다(만료일 …)」 — 날짜가 백엔드 값이다. */
  detailExpiringSoon: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 29자 「라이선스가 만료됐습니다(만료일 …)」 — 네 배율 다 한 줄(결함 0건인 갈래). */
  detailExpired: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 24자 「청산 N건 · 연습 N일째 (기준 10건)」 — 네 배율 다 한 줄(결함 0건인 갈래). */
  detailPractice: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 34자 「결제 또는 라이선스 등록 후 …」 — 115% 가 두 줄이 되는 첫 배율이다. */
  howBuyLicense: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 45자 「… 모의투자에서 매수·매도를 끝낸 거래가 10건 …」 — 네 배율 다 두 줄. */
  howPractice: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 23자 「갱신 후 실전 거래를 연결할 수 있습니다.」 — 네 배율 다 한 줄. */
  howRenew: { 100: 1, 115: 1, 130: 1, 145: 1 },
} as const;

/**
 * ★폭 316px 실측★ `.ai-team/measure-wrap-lines.py 316 11 …`(word/char 둘이 같은 수).
 * 328 − `nextBox` `padding: Spacing.sm`(6)×2 = 316. `nextBox` 에는 테두리가 없다.
 *
 * 글귀는 전부 백엔드 상수다 — 서버가 남은 준비물 중 **첫 번째**의 `how` 또는 `detail`
 * 을 골라 보낸다(`go_live_service:271`).
 */
const WRAP_316 = {
  /** 34자 「결제 또는 라이선스 등록 후 …」 — ★버튼이 안 서는 갈래★(`action` 이 빈 값). */
  nextBuyLicense: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 23자 「갱신 후 실전 거래를 연결할 수 있습니다.」 — 네 배율 다 한 줄(결함 0건인 갈래). */
  nextRenew: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 30자 국내주식 연결 방법. */
  nextKrStock: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 49자 해외주식 연결 방법 — 네 배율 다 두 줄. */
  nextUsStock: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 32자 코인 거래소 연결 방법. */
  nextCrypto: { 100: 1, 115: 1, 130: 1, 145: 2 },
  /** 50자 「글로벌 현물/선물은 아직 실거래 연결 수단이 …」 — ★버튼이 아예 안 선다★. */
  nextUnsupported: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 40자 「국내주식 모의투자에서 … 10건 …」 — 자산군 이름이 백엔드 값이다. */
  nextPractice: { 100: 2, 115: 2, 130: 2, 145: 2 },
  /** 38자 「코인 모의투자에서 … 10건 …」 — 이름이 가장 짧은 갈래라 100% 만 한 줄이다. */
  nextPracticeCrypto: { 100: 1, 115: 2, 130: 2, 145: 2 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('네 줄은 실제로 서는 자리다 — 지어낸 문제가 아니다', () => {
  it('서버 고지(`notice`)는 100% 부터 두 줄이고 115% 에서 세 줄이 된다 — 이 패널에서 가장 긴 줄', () => {
    expect(WRAP_328.notice[100]).toBe(2);
    expect(WRAP_328.notice[115]).toBe(3);
    expect(WRAP_328.notice[145]).toBe(4);
  });

  it('거절 사유(`result`)는 남은 준비물을 이어 붙인 것이라 115% 에서 세 줄이 된다', () => {
    // ★사유 길이를 못 정한다(§178)★ 위 실측 66자는 국내주식에서 셋이 다 남은 회다 —
    //   자산군 이름이 더 긴 회(「글로벌 코인 선물」)는 더 길어지므로 **아래쪽 경계**다.
    expect(WRAP_328.resultRejectThree[100]).toBe(2);
    expect(WRAP_328.resultRejectThree[115]).toBe(3);
    // 연결 수단이 없는 자산군의 사유는 네 배율 다 두 줄이다.
    for (const n of Object.values(WRAP_328.resultUnsupported)) expect(n).toBe(2);
    // 짧은 거절·성공 갈래는 145% 에서 비로소 두 줄이 된다.
    expect(WRAP_328.resultRejectOne[145]).toBe(2);
    expect(WRAP_328.resultAlready[145]).toBe(2);
  });

  it('준비물 본문(`reqDetail`)은 서버가 준 두 칸에서 오고, 145% 에서 세 줄이 되는 갈래가 있다', () => {
    // ★`detail` 이 비면 본문에 `how` 가 온다 — 그 갈래가 네 배율 다 두 줄이다★
    const conn = {
      done: false,
      detail: '',
      how: '국내주식과 같은 계좌 연결을 씁니다. 해외주식 거래 신청은 증권사에서 따로 해야 합니다.',
    };
    expect(goLiveReqBodyText(conn)).toBe(conn.how);
    expect(goLiveReqHowLine(conn)).toBe('');
    for (const n of Object.values(WRAP_310.detailHowAsBody)) expect(n).toBe(2);
    expect(WRAP_310.detailUnsupported[100]).toBe(2);
    expect(WRAP_310.detailUnsupported[145]).toBe(3);
    expect(WRAP_310.detailExpiringSoon[145]).toBe(2);
  });

  it('방법 줄(`reqHow`)은 본문과 다를 때만 서고, 115% 에서 두 줄이 된다', () => {
    const lic = {
      done: false,
      detail: '활성 라이선스가 없습니다.',
      how: '결제 또는 라이선스 등록 후 실전 거래를 연결할 수 있습니다.',
    };
    expect(goLiveReqHowLine(lic)).toBe(lic.how);
    expect(WRAP_310.howBuyLicense[100]).toBe(1);
    expect(WRAP_310.howBuyLicense[115]).toBe(2);
    for (const n of Object.values(WRAP_310.howPractice)) expect(n).toBe(2);
    // 갖춰진 줄에는 방법을 안 적는다 — 그 회는 이 자리가 아예 안 선다.
    expect(goLiveReqHowLine({ done: true, detail: '유효합니다.', how: lic.how })).toBe('');
  });

  it('★「다음 할 일」은 줄이 붙기 시작하는 130% 에서 여덟 갈래 중 ★다섯★ 이 여러 줄이다', () => {
    // ★손으로 적었다가 틀렸다 — 처음 「일곱」이라 적었고 이 시험이 다섯으로 잡았다★
    //   갈래 수를 세는 식을 여기 박아 두면 다음 회차도 잡힌다(§178).
    const pick = (n: 100 | 115 | 130 | 145) =>
      Object.values(WRAP_316).map((w) => w[n]);
    expect(pick(130).length).toBe(8);
    expect(pick(130).filter((n) => n >= 2).length).toBe(5);
    // 145% 에서는 일곱이 된다 — 남는 하나가 「갱신 후 …」다.
    expect(pick(145).filter((n) => n >= 2).length).toBe(7);
    // ★네 배율 다 한 줄인 갈래는 「갱신 후 …」 하나뿐이다 — 그 갈래만 보면 결함 0건★
    for (const n of Object.values(WRAP_316.nextRenew)) expect(n).toBe(1);
    expect(
      Object.entries(WRAP_316).filter(([, w]) => Object.values(w).every((n) => n === 1)).length,
    ).toBe(1);
  });

  it('★버튼이 안 서는 갈래가 있다 — 그때 이 줄이 유일한 답이다★', () => {
    const code = src(PANEL);
    // 화면이 아는 행동 지점은 둘뿐이고, 모르는 값이면 버튼을 안 만든다.
    expect(code).toContain('connect_broker:');
    expect(code).toContain('connect_exchange:');
    expect(code).toContain('{!!ACTION_LABEL[row.next_step_action] && (');
    // 라이선스·연습 기록·연결 수단 없는 자산군은 `action` 이 빈 문자열이라 버튼이
    // 안 선다 — 그 세 갈래는 100% 에서도 이미 한 줄이 아니거나 130% 에서 두 줄이다.
    expect(WRAP_316.nextBuyLicense[130]).toBe(2);
    expect(WRAP_316.nextUnsupported[100]).toBe(2);
    expect(WRAP_316.nextPractice[130]).toBe(2);
  });

  it('한 줄뿐인 갈래는 고칠 결함이 0건이다 — 그래도 같은 줄 높이를 쓴다', () => {
    // 같은 스타일이라 갈라 놓으면 한 패널 안에 두 줄 높이가 섞인다.
    for (const n of Object.values(WRAP_328.resultMarked)) expect(n).toBe(1);
    for (const n of Object.values(WRAP_328.resultUnmarked)) expect(n).toBe(1);
    for (const n of Object.values(WRAP_310.detailExpired)) expect(n).toBe(1);
    for (const n of Object.values(WRAP_310.detailPractice)) expect(n).toBe(1);
    for (const n of Object.values(WRAP_310.howRenew)) expect(n).toBe(1);
  });
});

describe('고치기 전 줄 높이는 ★115% 에서 이미★ 한글 줄상자보다 좁았다 — ★넷만★', () => {
  for (const slot of BAND_1454) {
    it(`${slot} — 적어 둔 값 그대로면 115% 환산비가 1.3 아래로 떨어진다(1.2648)`, () => {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
      expect(raw).toBeCloseTo(1.2648, 3);
    });

    it(`${slot} — 145% 에서는 줄상자와 사실상 같아진다(1.0031)`, () => {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeCloseTo(1.0031, 3);
      // ★1.00 아래는 아니다 — 「잘린다」고 적지 않았다(§178)★
      expect(raw).toBeGreaterThan(1);
    });
  }

  it('밑수는 1.4545 다 — 네 자리가 같은 띠다', () => {
    for (const slot of BAND_1454) {
      expect(BASE[slot] / FONT_SIZE).toBeCloseTo(1.4545, 4);
    }
    // ★다섯째 자리는 이 띠가 아니다 — 같이 묶으면 위 1.2648 이 거짓이 된다★
    for (const slot of NEXT_SLOTS) {
      expect(BASE[slot] / FONT_SIZE).not.toBeCloseTo(1.4545, 4);
    }
  });
});

describe('★「다음 할 일」은 다른 띠다 — 115% 는 넘고 130% 부터 붙는다★', () => {
  for (const slot of NEXT_SLOTS) {
    it(`${slot} — 밑수가 1.6364 다(fs 11 = FontSize.xs · lh 18)`, () => {
      // ※ 이 파일이 예전에 이 자리를 「fs 13 / 밑수 1.3846」이라 적어 두었었다.
      //    `FontSize.xs` 는 11 이라 그 수가 틀렸다 — 재서 바로잡았다(§178).
      expect(BASE[slot]).toBe(18);
      expect(BASE[slot] / FONT_SIZE).toBeCloseTo(1.6364, 4);
    });

    it(`${slot} — 고치기 전 115% 는 줄상자(1.3)를 ★넘는다★(1.4229)`, () => {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_115);
      expect(raw).toBeCloseTo(1.4229, 3);
      expect(raw).toBeGreaterThan(KO_MIN_RATIO);
    });

    it(`${slot} — 고치기 전 130% 부터 줄상자를 밑돈다(1.2587)`, () => {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_130);
      expect(raw).toBeCloseTo(1.2587, 3);
      expect(raw).toBeLessThan(KO_MIN_RATIO);
    });

    it(`${slot} — 145% 는 1.1285 다(1.00 아래는 아니라 「잘린다」고 적지 않는다 · §178)`, () => {
      const raw = BASE[slot] / (FONT_SIZE * SCALE_145);
      expect(raw).toBeCloseTo(1.1285, 3);
      expect(raw).toBeGreaterThan(1);
    });
  }

  it('★두 띠가 「언제부터 붙는가」에서 갈린다 — 한 수로 뭉개면 거짓이다★', () => {
    for (const slot of BAND_1454) {
      expect(BASE[slot] / (FONT_SIZE * SCALE_115)).toBeLessThan(KO_MIN_RATIO);
    }
    for (const slot of NEXT_SLOTS) {
      expect(BASE[slot] / (FONT_SIZE * SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
    }
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다', () => {
  for (const slot of ALL_SLOTS) {
    const base = BASE[slot];

    for (const scale of SCALES) {
      it(`${slot} — ${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다`, () => {
        expect(scaledLineHeight(base, scale) / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(
          KO_MIN_RATIO,
        );
      });
    }

    it(`${slot} — 배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다`, () => {
      expect(scaledLineHeight(base, 1)).toBe(base);
      expect(scaledLineHeight(base, 0.85)).toBe(base);
    });

    it(`${slot} — 배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)`, () => {
      expect(scaledLineHeight(base, undefined)).toBe(base);
      expect(scaledLineHeight(base, NaN)).toBe(base);
    });
  }
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('패널이 배율을 시스템에서 읽고 세 벌을 다 들여온다', () => {
    const code = src(PANEL);
    expect(code).toContain('useWindowDimensions');
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain('PAPER_GO_LIVE_BODY_LINE_HEIGHTS');
    expect(code).toContain('PAPER_GO_LIVE_REQ_LINE_HEIGHTS');
    expect(code).toContain('PAPER_GO_LIVE_NEXT_LINE_HEIGHTS');
    // ★두 컴포넌트가 따로 읽는다★ 준비물 줄은 별개 함수 컴포넌트다.
    expect((code.match(/const \{ fontScale \} = useWindowDimensions\(\);/g) ?? []).length).toBe(2);
  });

  for (const slot of BODY_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(PANEL)).toContain(
        `lineHeight: scaledLineHeight(PAPER_GO_LIVE_BODY_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  for (const slot of REQ_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(PANEL)).toContain(
        `lineHeight: scaledLineHeight(PAPER_GO_LIVE_REQ_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  for (const slot of NEXT_SLOTS) {
    it(`${slot} 의 줄 높이를 배율만큼 키우는 계산이 한 곳에 있다`, () => {
      expect(src(PANEL)).toContain(
        `lineHeight: scaledLineHeight(PAPER_GO_LIVE_NEXT_LINE_HEIGHTS.${slot}, fontScale)`,
      );
    });
  }

  for (const slot of ALL_SLOTS) {
    it(`${slot} 이 쓰이는 모든 자리에 배선 이름이 붙어 있다 — 단독 사용이 0곳이다`, () => {
      const code = src(PANEL);
      // ★이름 경계를 봐야 한다★ `reqRow`·`reqMark`·`reqLabel`·`reqLink` 처럼 접두가
      //   같은 이름이 여럿 있다. 여기 세는 것은 JSX 사용 자리(`styles.` 접두)뿐이다.
      const uses = (code.match(new RegExp(String.raw`styles\.${slot}(?![A-Za-z0-9_])`, 'g')) ?? [])
        .length;
      expect(uses).toBe(1);
      const arrays =
        code.match(new RegExp(String.raw`\[styles\.${slot}(?![A-Za-z0-9_])[^\]]*\]`, 'g')) ?? [];
      expect(arrays.length).toBe(uses);
      for (const a of arrays) expect(a).toContain(WIRE[slot]);
    });
  }

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const code = src(PANEL);
    for (const slot of ALL_SLOTS) {
      const decl = code.match(new RegExp(String.raw`\n  ${slot}: \{[^}]*\}`));
      expect(decl, `${slot} 선언을 못 찾았다`).not.toBeNull();
      expect(decl![0]).not.toContain('lineHeight');
    }
  });

  it('★이 패널의 StyleSheet 에 남은 `lineHeight` 는 0 건이다 — 다섯을 다 옮겼다★', () => {
    const code = src(PANEL);
    // 예전에 이 시험은 「하나 남았다(`nextText`)」였다. 그 자리를 «fs 13 / 밑수 1.3846»
    // 이라 적어 두었었는데 `FontSize.xs` 는 **11** 이라 그 수가 틀렸다 — 폭 316 과
    // 갈래별 줄 수를 재서 1.6364 로 바로잡고 이 한 벌로 옮겼다(§178).
    const left = code.match(/^ {2}(\w+): \{[^}]*lineHeight/gm) ?? [];
    expect(left.length).toBe(0);
    expect(code).toContain('nextText: { color: Colors.textPrimary, fontSize: FontSize.xs },');
  });
});

describe('★폭 328·310 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('이 패널을 부르는 자리는 한 곳뿐이다 — 그래서 조상이 하나다', () => {
    expect(src(SCREEN)).toContain('<PaperGoLivePanel market={market} />');
  });

  it('그 화면의 바깥 폭은 `padding: Spacing.md`(8) 다 — 360 − 16 = 344', () => {
    expect(src(SCREEN)).toContain(
      'contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }}',
    );
  });

  it('`card` 는 padding·테두리가 0 이라 폭을 안 줄인다 — 344 가 그대로 내려온다', () => {
    const decl = src(PANEL).match(/\n {2}card: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('padding');
    expect(decl![0]).not.toContain('borderWidth');
  });

  it('`body` 의 `paddingHorizontal`(8) 이 328 을 만든다', () => {
    expect(src(PANEL)).toContain('body: { paddingHorizontal: Spacing.md,');
  });

  it('★준비물 줄은 328 이 아니라 310 이다 — `reqMark` width 12 · `gap` 6★', () => {
    const code = src(PANEL);
    expect(code).toContain("reqRow: { flexDirection: 'row', gap: 6 }");
    const mark = code.match(/\n {2}reqMark: \{[^}]*\}/);
    expect(mark).not.toBeNull();
    expect(mark![0]).toContain('width: 12');
  });

  it('★세 벌을 합치지 않았다 — 수가 같아도 셈이 다르다★', () => {
    // 같은 값(16)이지만 `reqMark.width`·`reqRow.gap` 이 바뀌면 310 쪽만 움직인다.
    // 합치면 그 순간 한쪽 폭 실측이 거짓이 된다.
    expect(Object.keys(PAPER_GO_LIVE_BODY_LINE_HEIGHTS).sort()).toEqual(['notice', 'result']);
    expect(Object.keys(PAPER_GO_LIVE_REQ_LINE_HEIGHTS).sort()).toEqual(['reqDetail', 'reqHow']);
    // ⓒ 는 `nextBox` 의 `padding` 이 바뀌면 **이쪽만** 움직인다 — 그래서 또 따로다.
    expect(Object.keys(PAPER_GO_LIVE_NEXT_LINE_HEIGHTS)).toEqual(['nextText']);
  });

  it('★「다음 할 일」 상자의 폭은 316 이다 — `nextBox` `padding: Spacing.sm`(6)×2★', () => {
    const decl = src(PANEL).match(/\n {2}nextBox: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('padding: Spacing.sm');
    // 테두리가 없다 — 있으면 316 이 거짓이 된다.
    expect(decl![0]).not.toContain('borderWidth');
    // `gap` 은 세로 간격이라 폭을 안 줄인다(그 사실을 여기 못 박는다).
    expect(decl![0]).toContain('gap: 4');
  });

  it('`Spacing.sm` 이 6 이다 — 이 수가 바뀌면 316 이 거짓이 된다', () => {
    expect(src(['constants', 'colors.ts'].join('/'))).toMatch(/sm:\s+6,/);
  });

  it('`Spacing.md` 가 8 이다 — 이 수가 바뀌면 328·310 이 다 거짓이 된다', () => {
    const colors = src(['constants', 'colors.ts'].join('/'));
    expect(colors).toMatch(/md:\s+8,/);
  });
});
