/**
 * SNIPER 「진행 포지션」 카드의 꼬리표 둘 — 못질.
 *
 * ★무엇을 못질하나★ ⑴ 영문 `TRAIL`·`HIGH` 가 돌아오면 빨갛다 ⑵ 한글이
 * 이 앱이 **이미 쓰는 말**이다 ⑶ 긴 꼴(「트레일링 스탑」)을 쓰지 않는다 —
 * 실측에서 360px·130% 부터 종목줄이 두 줄로 접혔다 ⑷ 모르는 값에 꼬리표를
 * 달지 않는다 ⑸ 값은 한 글자도 안 바꾼다(머리말만 낸다).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sniperTrailingTag, sniperHighLabel, sniperElapsedText } from './sniperPositionTag';
import { sniperExitReasonLabel } from './sniperExitReasonLabel';

describe('트레일링 꼬리표 — 발동된 포지션에만 선다', () => {
  it('발동되면 꼬리표가 선다', () => {
    expect(sniperTrailingTag(true)).toBe('· 트레일링');
  });

  it('발동 안 됐으면 빈 문자열 — 부르는 쪽이 칸을 안 그린다', () => {
    expect(sniperTrailingTag(false)).toBe('');
  });

  it('★모르는 값에 꼬리표를 달지 않는다(§178)★ 옛 응답에 이 칸이 없을 수 있다', () => {
    expect(sniperTrailingTag(undefined)).toBe('');
    expect(sniperTrailingTag(null)).toBe('');
  });

  it('★되돌아오면 걸리는 자리★ 영문 `TRAIL` 은 더 이상 안 나온다', () => {
    for (const v of [true, false, null, undefined]) {
      expect(sniperTrailingTag(v as boolean | null | undefined)).not.toMatch(/TRAIL/i);
    }
  });
});

describe('고점 머리말 — 값은 한 글자도 안 바꾼다', () => {
  it('머리말은 「고점」이다', () => {
    expect(sniperHighLabel()).toBe('고점');
  });

  it('★되돌아오면 걸리는 자리★ 영문 `HIGH` 가 아니다', () => {
    expect(sniperHighLabel()).not.toMatch(/HIGH/i);
  });

  it('머리말만 낸다 — 숫자·단위를 붙이지 않는다(부르는 쪽이 `sniperPriceText` 로 찍는다)', () => {
    expect(sniperHighLabel()).not.toMatch(/[0-9]/);
  });
});

describe('★새 어휘를 짓지 않았다★ 이 앱이 이미 쓰는 말과 맞춘다', () => {
  it('꼬리표의 낱말이 청산 사유 표의 「트레일링 스탑」과 같은 줄기다', () => {
    const exit = sniperExitReasonLabel('trailing_stop');
    expect(exit).toBe('트레일링 스탑');
    expect(exit.startsWith('트레일링')).toBe(true);
    expect(sniperTrailingTag(true)).toContain('트레일링');
  });

  it('★긴 꼴을 쓰지 않는다 — 실측에서 종목줄이 접혔다★', () => {
    // `_measure_sniperpostag.cjs` :: 「· 트레일링 스탑」은 360px 130%·390px 145%
    // 부터 종목줄이 두 줄이 된다(26->52 · 30->60). 짧은 쪽만 16칸 전부 1줄이다.
    expect(sniperTrailingTag(true)).toBe('· 트레일링');
    expect(sniperTrailingTag(true)).not.toContain('스탑');
  });
});

describe('꼴 — 구분점은 꼬리표가 들고 있다(화면이 또 적지 않게)', () => {
  it('꼬리표는 구분점으로 시작한다', () => {
    expect(sniperTrailingTag(true).startsWith('· ')).toBe(true);
  });

  it('꼬리표에 줄바꿈이 없다 — 한 줄에 서는 글자다', () => {
    expect(/[\r\n]/.test(sniperTrailingTag(true))).toBe(false);
  });
});

/**
 * ★배선 시험 — 글자를 한 곳으로 뗐어도 화면이 그것을 «부르지» 않으면 소용없다★
 * 앞 조각들이 겪은 그 자리다(판정만 옮겨 두고 화면은 종전 글자를 그대로 찍는 길).
 * 그래서 화면 소스를 읽어 ⑴ 이 한 벌을 부르는가 ⑵ 영문 꼬리표가 남아 있지 않은가
 * 를 못질한다.
 */
describe('★배선★ 폰 「진행 포지션」 칸이 이 한 벌을 부른다', () => {
  const SRC = readFileSync(resolve(__dirname, '../../app/(tabs)/sniper.tsx'), 'utf8');

  it('화면이 꼬리표 한 벌을 import 한다', () => {
    expect(SRC).toContain('sniperPositionTag');
    expect(SRC).toContain('sniperTrailingTag');
    expect(SRC).toContain('sniperHighLabel');
  });

  it('★되돌아오면 걸리는 자리★ 영문 `· TRAIL` 이 화면 소스에 없다', () => {
    expect(SRC).not.toContain('· TRAIL');
  });

  it('★되돌아오면 걸리는 자리★ 고점 칸이 `HIGH ` 로 시작하지 않는다', () => {
    expect(SRC).not.toMatch(/>HIGH\s/);
  });

  it('값은 그대로 `sniperPriceText` 가 찍는다 — 숫자 꼴을 손대지 않았다', () => {
    expect(SRC).toContain('sniperPriceText(p.high_price)');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 경과 시간 — `999m 59s` → 「999분 59초」 (2026-10-02 · 조각 ᵈʳᵛ-ˢⁿᵖᵉˡᵃᵖˢᵈ)
// ★이 표가 못박는 것★ ⑴ 분·초를 고르는 셈이 **종전과 같다**(값을 안 바꿨다)
//   ⑵ 모르는 회를 「0분 0초」로 꾸미지 않는다 ⑶ 화면이 이 한 벌을 실제로 부르고
//   영문 단위가 소스에 남아 있지 않다.
// ─────────────────────────────────────────────────────────────────────────────
describe('sniperElapsedText — 쥔 지 얼마나 됐는가', () => {
  it('★종전과 같은 셈이다★ 분은 내림, 초는 나머지', () => {
    // 종전 코드: `${Math.floor(sec / 60)}m ${Math.floor(sec % 60)}s`
    expect(sniperElapsedText(754)).toBe('12분 34초');
    expect(sniperElapsedText(0)).toBe('0분 0초');
    expect(sniperElapsedText(59)).toBe('0분 59초');
    expect(sniperElapsedText(60)).toBe('1분 0초');
  });

  it('소수 초를 올림하지 않는다 — 없던 시간을 만들지 않는다', () => {
    expect(sniperElapsedText(754.9)).toBe('12분 34초');
    expect(sniperElapsedText(59.99)).toBe('0분 59초');
  });

  it('★시간을 넘겨도 분으로 센다 — 종전 거동 그대로★', () => {
    // 종전도 `75m 30s` 였다. 「1시간 15분」으로 바꾸면 고객이 읽던 수가 달라진다.
    expect(sniperElapsedText(4530)).toBe('75분 30초');
    expect(sniperElapsedText(59999)).toBe('999분 59초');
  });

  it('★모르는 값을 「0분 0초」로 꾸미지 않는다(§178)★', () => {
    // 종전 코드는 이 회에 `NaNm NaNs` 를 찍었다.
    expect(sniperElapsedText(undefined)).toBe('');
    expect(sniperElapsedText(null)).toBe('');
    expect(sniperElapsedText(Number.NaN)).toBe('');
    expect(sniperElapsedText(Number.POSITIVE_INFINITY)).toBe('');
  });

  it('시계가 어긋나 음수가 온 회에도 아무 말도 안 한다', () => {
    expect(sniperElapsedText(-1)).toBe('');
    expect(sniperElapsedText(-9999)).toBe('');
  });

  it('★영문 단위가 한 글자도 없다★', () => {
    const out = sniperElapsedText(754);
    expect(/[A-Za-z]/.test(out)).toBe(false);
    expect(out).not.toContain('m ');
    expect(out).not.toContain('s');
  });

  it('한 줄에 서는 글자다 — 줄바꿈이 없다', () => {
    expect(/[\r\n]/.test(sniperElapsedText(754))).toBe(false);
  });

  it('★「10:34」 꼴을 쓰지 않는다 — 이 화면에서 `:` 는 이미 시각이다★', () => {
    // 바로 위 「마지막 정지」 줄이 `YYYY-MM-DD HH:MM` 을 찍는다(`sniperLastHalt`).
    expect(sniperElapsedText(754)).not.toContain(':');
  });
});

describe('★배선★ 「진행 포지션」 경과 칸이 이 한 벌을 부른다', () => {
  const SRC2 = readFileSync(resolve(__dirname, '../../app/(tabs)/sniper.tsx'), 'utf8');

  it('화면이 경과 한 벌을 import 한다', () => {
    expect(SRC2).toContain('sniperElapsedText');
  });

  it('★되돌아오면 걸리는 자리★ 영문 단위 `m `·`s` 를 화면이 직접 안 찍는다', () => {
    expect(SRC2).not.toContain('elapsed_sec / 60)}m');
    expect(SRC2).not.toContain('elapsed_sec % 60)}s');
  });

  it('분·초 셈을 화면이 다시 하지 않는다 — 한 벌이 쥔다', () => {
    expect(SRC2).toContain('sniperElapsedText(p.elapsed_sec)');
  });
});
