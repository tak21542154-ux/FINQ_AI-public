import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { HOME_ALERT_SUB_LINE_HEIGHT } from './homeAlertSubLineHeight';
import { licenseExpiryBanner } from './licenseExpiryBanner';
import { homeInstanceAlert } from './homeInstanceAlert';
import { homeGradeUnknownNotice } from './homeGradeUnknownNotice';

/**
 * ★홈 맨 위 두 배너의 «까닭 줄»이 큰글씨에서 줄끼리 붙어 있었다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 그 자리가 **실제로 여러 줄이 되는가** — 한 줄짜리면 비가 낮아도 고칠 결함이
 *      0개다. 글귀는 **두 모듈을 실제로 불러** 확인한다(§178 · 지어내지 않는다).
 *   ⑵ 고치기 전 비가 한글 줄상자(1.3) 아래로 떨어지는가 — ★두 셈법을 갈라 못 박는다★.
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 0픽셀이다.
 *   ⑸ 폭 258px 계산의 **근거가 되는 조상 값**이 그대로인가.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;
/** 두 배너가 같이 쓰는 `styles.licSub` 는 `FontSize.xs` = 11 이다. */
const FONT_SIZE = 11;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 조각으로 조립한다.
 */
const SCREEN = ['app', '(tabs)', 'index.tsx'].join('/');
const LIB_MODULE = 'homeAlertSubLineHeight';
const WIRE = 'licSubLH';

/**
 * ★폭 258px★ = 360dp − `contentContainerStyle` `padding`(`Spacing.md` 8)×2
 * − `borderWidth` 1×2 − 배너 `padding` 14×2 − 아이콘 20 − 꺾쇠 16 − `gap` 10×2.
 * 아래 줄 수는 `.ai-team/measure-wrap-lines.py 258 11 …` 실측이다.
 */
const WRAP_LINES = {
  /** 31자 — 만료일이 있는 회. ★115% 가 255px 로 폭 258 에 3px 차라 경계다★ */
  licWithDate: { 100: 1, 115: 1, 130: 2, 145: 2 },
  /** 14자 — 만료일을 못 읽은 회. 네 배율 다 한 줄이라 이 갈래는 0픽셀이다. */
  licNoDate: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /**
   * 357자 — 계좌가 하나이고 사유가 저장소 글귀인 회(`deadInstanceNotice`).
   * ★2026-10-17 에 다시 쟀다★ 그 글귀에서 「백엔드에 붙을」(고객이 쓰지 않는 낱말)을
   * 「연결할」 로 바꿔 ★네 자가 짧아졌다★(361→357) — `.ai-team/measure-wrap-lines.py
   * 258 11 …` 전수 실측으로 100% 만 열둘→★열하나★ 로 줄고 115·130·145% 는 그대로다.
   * 글자가 짧아지는 방향이라 줄이 늘어날 수가 없다(이 자리는 여전히 여러 줄이다).
   */
  instOne: { 100: 11, 115: 14, 130: 15, 145: 17 },
  /** 66자 — 계좌가 여럿인 회. */
  instMany: { 100: 2, 115: 3, 130: 3, 145: 3 },
  /**
   * 104자 — ★등급이 한도표에 없는 회★(2026-10-01 에 늘어난 셋째 카드).
   * 서버가 거부 사유에 쓰는 그 문장 + 「눌러서 주문 한도 보기」. 네 배율 **다
   * 여러 줄**이라 이 자리에 줄높이 배선이 빠지면 바로 붙는다.
   */
  gradeUnknown: { 100: 4, 115: 5, 130: 5, 145: 6 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error('소스를 못 찾았다: ' + p);
  return readFileSync(p, 'utf8');
}

describe('그 자리는 실제로 여러 줄이 된다 — 지어낸 문제가 아니다', () => {
  it('★만료 배너의 까닭 줄은 만료일이 있으면 130% 부터 두 줄이다★', () => {
    const banner = licenseExpiryBanner({
      ok: true, has_license: true, days_left: 5,
      end_date: '2026-10-05T00:00:00Z', license_label: '프로',
    } as any);
    expect(banner).not.toBeNull();
    // 글귀를 베끼지 않는다 — 실제로 불러 길이를 확인한다.
    expect(banner!.sub.length).toBe(31);
    expect(WRAP_LINES.licWithDate[130]).toBe(2);
  });

  it('★만료일을 못 읽은 회는 네 배율 다 한 줄이다 — 이 갈래는 0픽셀이다(§178)★', () => {
    const banner = licenseExpiryBanner({
      ok: true, has_license: true, days_left: 5, end_date: null,
    } as any);
    expect(banner!.sub.length).toBe(14);
    for (const n of Object.values(WRAP_LINES.licNoDate)) expect(n).toBe(1);
  });

  it('계좌 배너 · 하나뿐이고 사유가 저장소 글귀인 회는 100% 에 이미 열한 줄이다', () => {
    const alert = homeInstanceAlert([{ name: '내 키움 계좌', broker_type: 'nxt' }]);
    expect(alert).not.toBeNull();
    expect(alert!.sub.length).toBe(357);
    expect(WRAP_LINES.instOne[100]).toBe(11);
  });

  it('계좌 배너 · 여럿인 회도 100% 에 두 줄이고 115% 부터 세 줄이다', () => {
    const alert = homeInstanceAlert([
      { name: '키움 실계좌', broker_type: 'nxt' },
      { name: '한국투자 모의', broker_type: 'nxt' },
      { name: '업비트', broker_type: 'nxt' },
      { name: '바이낸스', broker_type: 'nxt' },
      { name: '알파카', broker_type: 'nxt' },
    ]);
    expect(alert!.sub.length).toBe(66);
    expect(WRAP_LINES.instMany[100]).toBe(2);
    expect(WRAP_LINES.instMany[115]).toBe(3);
  });

  it('★등급 미상 카드는 100% 에 이미 네 줄이다 — 셋째 배너도 같은 줄높이가 필요하다★', () => {
    // 글귀를 베끼지 않는다 — 실제로 불러 길이를 확인한다(서버 문장 그대로).
    const card = homeGradeUnknownNotice({
      ok: true,
      limits: {
        order_limits: {
          unknown_grade: 'paid',
          unknown_grade_note:
            '결제 등급이 «paid» 로만 적혀 있어 등급별 한도를 찾지 못했습니다.' +
            ' 체험판 한도가 적용된 상태입니다. 결제하신 등급으로 맞추려면 고객센터에 문의해 주세요.',
        },
      },
    });
    expect(card).not.toBeNull();
    expect(card!.sub.length).toBe(104);
    expect(WRAP_LINES.gradeUnknown[100]).toBe(4);
    expect(WRAP_LINES.gradeUnknown[145]).toBe(6);
  });

  it('★서버가 사유를 쓴 회는 줄 수를 안 적었다(§178) — 이름이 앞에 붙는 것만 못 박는다★', () => {
    const notice = '증거금이 부족해 주문이 거부되었습니다.';
    const alert = homeInstanceAlert([
      { name: '내 키움 계좌', broker_type: 'kiwoom', stop_notice: notice },
    ]);
    expect(alert!.sub).toBe('내 키움 계좌 · ' + notice);
    expect(Object.keys(WRAP_LINES)).not.toContain('instServerNotice');
  });
});

describe('고치기 전 줄 높이는 한글 줄상자보다 좁았다 — ★두 셈법을 갈라 적는다★', () => {
  const base = HOME_ALERT_SUB_LINE_HEIGHT;

  it('밑수는 1.5455 다 — 같은 화면 자산카드의 1.5833 을 베끼지 않았다', () => {
    expect(base).toBe(17);
    expect(base / FONT_SIZE).toBeCloseTo(1.5455, 4);
  });

  it('★115% 는 두 셈 다 아직 1.3 위다 — 다만 반올림 셈은 1.3077 로 바로 위다★', () => {
    expect(base / (FONT_SIZE * SCALE_115)).toBeCloseTo(1.3439, 3);
    expect(base / Math.round(FONT_SIZE * SCALE_115)).toBeCloseTo(1.3077, 3);
    expect(base / (FONT_SIZE * SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
    expect(base / Math.round(FONT_SIZE * SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('★130% 부터 두 셈이 같이 1.3 아래로 떨어진다 — 결함은 여기서 시작한다★', () => {
    expect(base / (FONT_SIZE * SCALE_130)).toBeCloseTo(1.1888, 3);
    expect(base / Math.round(FONT_SIZE * SCALE_130)).toBeCloseTo(1.2143, 3);
    expect(base / (FONT_SIZE * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(base / Math.round(FONT_SIZE * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
  });

  it('145% 도 1.00 「위」다 — 「잘린다」고 적지 않았다(§178)', () => {
    expect(base / (FONT_SIZE * SCALE_145)).toBeCloseTo(1.0658, 3);
    expect(base / Math.round(FONT_SIZE * SCALE_145)).toBeCloseTo(1.0625, 3);
    expect(base / (FONT_SIZE * SCALE_145)).toBeGreaterThan(1);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다 — 두 셈법 다', () => {
  for (const scale of SCALES) {
    it(scale * 100 + '% 에서 한글 줄상자(1.3)를 지킨다', () => {
      const lh = scaledLineHeight(HOME_ALERT_SUB_LINE_HEIGHT, scale);
      expect(lh / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(lh / Math.round(FONT_SIZE * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    expect(scaledLineHeight(HOME_ALERT_SUB_LINE_HEIGHT, 1)).toBe(HOME_ALERT_SUB_LINE_HEIGHT);
    expect(scaledLineHeight(HOME_ALERT_SUB_LINE_HEIGHT, 0.85)).toBe(HOME_ALERT_SUB_LINE_HEIGHT);
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    expect(scaledLineHeight(HOME_ALERT_SUB_LINE_HEIGHT, undefined)).toBe(HOME_ALERT_SUB_LINE_HEIGHT);
    expect(scaledLineHeight(HOME_ALERT_SUB_LINE_HEIGHT, NaN)).toBe(HOME_ALERT_SUB_LINE_HEIGHT);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
    expect(code).toContain('scaledLineHeight(HOME_ALERT_SUB_LINE_HEIGHT, fontScale)');
  });

  it('★그 스타일을 홀로 쓰는 자리가 0곳이다 — 남으면 그 배너만 붙는다★', () => {
    expect(src(SCREEN).match(/style=\{styles\.licSub\}/g) ?? []).toHaveLength(0);
  });

  it('★그리는 자리의 개수를 센다★ — 만료 배너 1곳 · 등급 미상 1곳 · 계좌 배너 1곳', () => {
    const code = src(SCREEN);
    const used = code.match(/\[styles\.licSub(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(used).toHaveLength(3);
    for (const a of used) expect(a).toContain(WIRE);
    expect(code).toContain('[styles.licSub, ' + WIRE + ']}>{licBanner.sub}');
    expect(code).toContain('[styles.licSub, ' + WIRE + ']}>{gradeUnknown.sub}');
    expect(code).toContain('[styles.licSub, ' + WIRE + ']}>{instAlert.sub}');
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const decl = src(SCREEN).match(/\n {2}licSub: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    expect(decl![0]).toContain('fontSize: FontSize.xs');
  });
});

describe('★폭 258px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('스크롤 안쪽 여백이 `Spacing.md`(8) 다 — 360 − 16 = 344', () => {
    expect(src(SCREEN)).toContain('contentContainerStyle={{ padding: Spacing.md');
  });

  it('두 배너의 상자가 같은 모양이다 — 테두리 1 · 안쪽 여백 14 · 사이 10', () => {
    const code = src(SCREEN);
    for (const name of ['licCard', 'instAlertCard']) {
      const decl = code.match(new RegExp('\\n {2}' + name + ': \\{[^}]*\\}'));
      expect(decl, name + ' 선언을 못 찾았다').not.toBeNull();
      expect(decl![0]).toContain('padding: 14');
      expect(decl![0]).toContain('borderWidth: 1');
      expect(decl![0]).toContain('gap: 10');
    }
  });

  it('두 배너의 아이콘이 20 · 꺾쇠가 16 이다 — 344 − 2 − 28 − 30 − 26 = 258', () => {
    const code = src(SCREEN);
    expect(code).toContain('<Ionicons name="alert-circle" size={20}');
    expect(code).toContain('<Ionicons name="warning" size={20}');
    expect((code.match(/<Ionicons name="chevron-forward" size=\{16\}/g) ?? []).length)
      .toBeGreaterThanOrEqual(2);
  });
});
