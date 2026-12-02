import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scaledLineHeight } from './scaledLineHeight';
import { NOTIFICATION_ROW_LINE_HEIGHTS } from './notificationRowLineHeight';
import {
  notificationRowBodyLines,
  NOTIFICATION_ROW_BODY_LINES,
} from './notificationRowBodyLines';

/**
 * ★알림함의 «알림 본문» 한 자리가 큰글씨에서 두 줄이 서로 붙어 있었다★
 *
 * 이 파일이 재는 것은 다섯이다 ::
 *   ⑴ 그 자리가 **실제로 여러 줄이 되는가** — 한 줄짜리라면 비가 낮아도 고칠 결함이
 *      0개다(`measure-lineheight-ratio.py` 머리주석 「한계」).
 *   ⑵ 고치기 전 줄 높이 비가 한글 줄상자(1.3) 아래로 떨어지는가 —
 *      ★두 셈법을 갈라 못 박는다★(반올림 115% · 안 함 130% · 130% 는 둘 다).
 *   ⑶ 고친 뒤 네 배율에서 줄상자를 지키는가 · 배율 1 이하는 한 픽셀도 안 바꾸는가.
 *   ⑷ **화면이 그 계산을 실제로 부르는가** — 배선이 빠지면 고객 화면은 한 픽셀도
 *      안 바뀐다. 폰은 vitest 렌더 대상이 아니라 소스를 읽는다. 소스를 못 찾으면
 *      «통과» 로 넘기지 않고 던진다(§178).
 *   ⑸ 폭 268px·288px 계산의 **근거가 되는 조상 값**이 그대로인가 — 바뀌면 실측이
 *      거짓이 되므로 시험이 먼저 깨져야 한다.
 */

/** 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘는다. */
const KO_MIN_RATIO = 1.3;
const SCALES = [1.15, 1.3, 1.45] as const;
const SCALE_115 = 1.15;
const SCALE_130 = 1.3;
const SCALE_145 = 1.45;
/** 이 자리는 `FontSize.sm` = 12 다 — 이웃 고지(11)와 다르다. */
const FONT_SIZE = 12;

/**
 * ★통짜 경로를 적지 않는다★ `scripts/check_tracked_imports.py` 가 tracked 소스에서
 * `from '…'` 꼴을 정규식으로 긁어 **이 시험 파일의 import** 로 읽는다. 그래서 조각으로
 * 조립한다.
 */
const SCREEN = ['app', 'notifications.tsx'].join('/');
const LIB_MODULE = 'notificationRowLineHeight';
/** JSX 배선 이름 — 줄 높이가 한 값이라 자리도 하나다. */
const WIRE = 'rowMessageLH';

/**
 * ★실측 폭이 두 가지다★ 안 읽은 회 **268px**(행 여백 24 · 아이콘 36 · gap 12 ×2 ·
 * 점 8) · 읽은 회 **288px**(점과 gap 하나가 안 선다).
 * ★★글귀가 **서버에서 온다** — 저장소 정본이 0건이라 모듈을 불러 잴 수가 없다(§178)★★
 * 그래서 백엔드가 짓는 꼴(`app/api/routes/notifications.py` 의 `msg`)을 그대로 세워
 * `.ai-team/measure-wrap-lines.py <폭> 12 …` 로 쟀다. 두 폭이 아래 셋에서는 같은 답을
 * 줬다(44자 130% 만 word/char 가 갈렸다 — 스크립트 「한계」).
 */
const WRAP_LINES = {
  /** 18자 — 「삼성전자 10주 @ 70,000원」 체결 성공 회. */
  fillOnly: { 100: 1, 115: 1, 130: 1, 145: 1 },
  /** 39자 — 손익이 붙은 회(`· 손익 {pnl}`). */
  withPnl: { 100: 1, 115: 2, 130: 2, 145: 2 },
  /** 44자 — 실패 사유가 붙은 회(`— {result[:30]}`). ★100% 에 이미 두 줄이다★ */
  withFailReason: { 100: 2, 115: 2, 130: 3, 145: 3 },
} as const;

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('이 자리는 실제로 여러 줄이 된다 — 지어낸 문제가 아니다', () => {
  it('실패 사유가 붙은 회는 ★100% 에 이미 두 줄★ 이다 — 붙는 자리가 여기다', () => {
    expect(WRAP_LINES.withFailReason[100]).toBe(2);
    expect(WRAP_LINES.withFailReason[130]).toBe(3);
  });

  it('손익이 붙은 회는 115% 부터 두 줄이 된다', () => {
    expect(WRAP_LINES.withPnl[100]).toBe(1);
    expect(WRAP_LINES.withPnl[115]).toBe(2);
  });

  it('★체결만 적힌 회는 네 배율 다 한 줄이라 이 고침이 0픽셀이다(§178)★', () => {
    for (const n of Object.values(WRAP_LINES.fillOnly)) expect(n).toBe(1);
  });

  /**
   * ★2026-10-08 — 이 줄이 적어 둔 사실이 바뀌었다(조각 `ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹` ㈐)★
   * 이 조각은 ⟪줄끼리 붙는 것⟫ 만 고치고 자르는 규칙은 일부러 안 건드렸다 —
   * 그래서 여기에 `numberOfLines={2}` 가 **붙박이로** 있는지를 못 박아 두었다.
   * 그 뒤 ⟪차단⟫ 갈래의 본문이 2줄에 안 들어간다는 것이 재어졌고(라이선스 갈래는
   * 안 읽은 알림 폭에서 **100% 부터 3줄**), 줄 수가 `notificationRowBodyLines`
   * 로 갈렸다. ★그 한 벌이 차단이 아닌 줄에는 여전히 2 를 돌려준다★ — 이 조각이
   * 지키려던 사실(체결·손익·실패 줄의 자르는 규칙 0픽셀)은 그대로이므로, 못 박는
   * 자리를 «소스의 글자» 에서 «그 한 벌의 답» 으로 옮긴다.
   */
  it('자르는 규칙 — 차단이 아닌 줄은 여전히 두 줄까지다', () => {
    expect(NOTIFICATION_ROW_BODY_LINES.default).toBe(2);
    expect(notificationRowBodyLines('SUCCESS order_id=1')).toBe(2);
    expect(notificationRowBodyLines(undefined)).toBe(2);
    // 화면이 그 한 벌로 줄 수를 정한다(붙박이 숫자가 아니다).
    expect(src(SCREEN)).toContain('numberOfLines={notificationRowBodyLines(');
  });
});

describe('고치기 전 줄 높이는 한글 줄상자보다 좁았다 — ★두 셈법을 갈라 적는다★', () => {
  const base = NOTIFICATION_ROW_LINE_HEIGHTS.rowMessage;

  it('밑수는 1.5000 이다', () => {
    expect(base / FONT_SIZE).toBeCloseTo(1.5, 4);
  });

  it('★반올림하는 셈★ 115% 에서 이미 1.3 아래다(fs 14 → 1.2857)', () => {
    const fs115 = Math.round(FONT_SIZE * SCALE_115);
    expect(fs115).toBe(14);
    expect(base / fs115).toBeCloseTo(1.2857, 3);
    expect(base / fs115).toBeLessThan(KO_MIN_RATIO);
  });

  it('★안 하는 셈★ 115% 는 아직 1.3 위다(1.3043) — 여기서 두 셈이 갈린다', () => {
    expect(base / (FONT_SIZE * SCALE_115)).toBeCloseTo(1.3043, 3);
    expect(base / (FONT_SIZE * SCALE_115)).toBeGreaterThan(KO_MIN_RATIO);
  });

  it('★130% 는 두 셈이 같은 답을 준다★ — 「결함이다」는 어느 쪽으로도 같다', () => {
    expect(base / (FONT_SIZE * SCALE_130)).toBeCloseTo(1.1538, 3);
    expect(base / Math.round(FONT_SIZE * SCALE_130)).toBeCloseTo(1.125, 3);
    expect(base / (FONT_SIZE * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
    expect(base / Math.round(FONT_SIZE * SCALE_130)).toBeLessThan(KO_MIN_RATIO);
  });

  it('145% 도 1.00 「위」다 — 「잘린다」고 적지 않았다(§178)', () => {
    expect(base / (FONT_SIZE * SCALE_145)).toBeCloseTo(1.0345, 3);
    expect(base / (FONT_SIZE * SCALE_145)).toBeGreaterThan(1);
    expect(base / Math.round(FONT_SIZE * SCALE_145)).toBeCloseTo(1.0588, 3);
  });
});

describe('고친 뒤에는 배율이 올라도 비가 지켜진다 — 두 셈법 다', () => {
  const base = NOTIFICATION_ROW_LINE_HEIGHTS.rowMessage;

  for (const scale of SCALES) {
    it(`${scale * 100}% 에서 한글 줄상자(1.3)를 지킨다 — 반올림하든 안 하든`, () => {
      const lh = scaledLineHeight(base, scale);
      expect(lh / (FONT_SIZE * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
      expect(lh / Math.round(FONT_SIZE * scale)).toBeGreaterThanOrEqual(KO_MIN_RATIO);
    });
  }

  it('배율 1 과 작은 글씨에서는 한 픽셀도 안 바꾼다', () => {
    expect(scaledLineHeight(base, 1)).toBe(base);
    expect(scaledLineHeight(base, 0.85)).toBe(base);
  });

  it('배율을 못 읽은 회에는 적어 둔 값을 그대로 쓴다(§178)', () => {
    expect(scaledLineHeight(base, undefined)).toBe(base);
    expect(scaledLineHeight(base, NaN)).toBe(base);
  });
});

describe('그 계산을 화면이 실제로 부른다 — 배선이 빠지면 그 줄만 그대로 붙는다', () => {
  it('화면이 배율을 시스템에서 읽고 이 값을 들여온다', () => {
    const code = src(SCREEN);
    expect(code).toContain('const { fontScale } = useWindowDimensions();');
    expect(code).toContain(LIB_MODULE);
  });

  it('줄 높이를 배율만큼 키우는 계산이 한 곳에 있다', () => {
    expect(src(SCREEN)).toContain(
      'lineHeight: scaledLineHeight(NOTIFICATION_ROW_LINE_HEIGHTS.rowMessage, fontScale)',
    );
  });

  it('`styles.rowMessage` 를 홀로 쓰는 자리가 0곳이다 — 남으면 그 줄만 붙는다', () => {
    const code = src(SCREEN);
    expect(code.match(/style=\{styles\.rowMessage\}/g) ?? []).toHaveLength(0);
    const arrays = code.match(/\[styles\.rowMessage(?![A-Za-z0-9_])[^\]]*\]/g) ?? [];
    expect(arrays).toHaveLength(1);
    for (const a of arrays) expect(a).toContain(WIRE);
  });

  it('값을 StyleSheet 에 다시 적지 않았다 — 두 곳에 적으면 갈린다', () => {
    const decl = src(SCREEN).match(/\n {2}rowMessage: \{[^}]*\}/);
    expect(decl, 'rowMessage 선언을 못 찾았다').not.toBeNull();
    expect(decl![0]).not.toContain('lineHeight');
    expect(decl![0]).toContain('fontSize: FontSize.sm');
  });

  it('★이웃 한 벌을 안 끌어다 붙였다★ — 같은 화면이지만 밑수가 11/16 이라 다르다', () => {
    const decl = src(SCREEN).match(/const rowMessageLH = \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).not.toContain('NOTIFICATION_COUNTS_NOTE_LINE_HEIGHTS');
  });
});

describe('★폭 268px·288px 의 근거 — 조상이 바뀌면 이 시험이 먼저 깨진다★', () => {
  it('알림 한 줄의 좌우 여백이 `Spacing.lg`(12) 이고 칸 사이가 12 다', () => {
    const decl = src(SCREEN).match(/\n {2}row: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain("flexDirection: 'row'");
    expect(decl![0]).toContain('paddingHorizontal: Spacing.lg');
    expect(decl![0]).toContain('gap: 12');
  });

  it('아이콘 상자가 36px 다 — 360 − 24 − 36 − 12 = 288(읽은 회)', () => {
    const decl = src(SCREEN).match(/\n {2}iconBox: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('width: 36');
  });

  it('★안 읽은 회는 점이 서서 20px 를 더 먹는다 — 288 − 12 − 8 = 268★', () => {
    const decl = src(SCREEN).match(/\n {2}unreadDot: \{[^}]*\}/);
    expect(decl).not.toBeNull();
    expect(decl![0]).toContain('width: 8');
    // ★방금 온 알림이 더 좁다★ — 그래서 줄 수를 좁은 쪽으로 쟀다.
    expect(WRAP_LINES.withFailReason[100]).toBe(2);
  });

  it('바깥 스크롤 상자에는 좌우 여백이 없다 — 360 이 그대로 내려온다', () => {
    // ★줄바꿈 문자로 물지 않는다★ 이 저장소는 CRLF 다 — `\s*` 로 잇는다.
    expect(src(SCREEN)).toMatch(/<ScrollView\s+style=\{\{ flex: 1 \}\}/);
  });
});
