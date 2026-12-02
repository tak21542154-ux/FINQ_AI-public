import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  phoneVerifyRowLayout,
  phoneVerifyInputInnerWidth,
  phoneVerifyNeededWidth,
} from './phoneVerifyRowLayout';

/**
 * 잰 값은 `_measure_phvbtn.cjs` 가 2026-10-01 에 낸 `_phvbtn_measured.json` 이다.
 * 이 시험은 그 실측과 식이 **어긋나지 않는지**를 못 박는다 — 식을 고치면 여기가 빨개진다.
 */
const MEASURED: Array<{ width: number; scale: number; inner: number; need: number }> = [
  { width: 360, scale: 1.0, inner: 193.8, need: 96.3 },
  { width: 360, scale: 1.3, inner: 170.9, need: 125.2 },
  { width: 360, scale: 1.45, inner: 159.5, need: 139.6 },
  { width: 360, scale: 1.6, inner: 148.0, need: 154.1 },
  { width: 390, scale: 1.6, inner: 178.0, need: 154.1 },
  { width: 412, scale: 1.6, inner: 200.0, need: 154.1 },
  { width: 430, scale: 1.6, inner: 218.0, need: 154.1 },
];

describe('phoneVerifyRowLayout — 실측과 식이 맞는가', () => {
  for (const m of MEASURED) {
    it(`${m.width}dp·${Math.round(m.scale * 100)}% 의 입력칸 속 폭이 실측과 1px 안에 든다`, () => {
      expect(phoneVerifyInputInnerWidth(m.width, m.scale)).toBeCloseTo(m.inner, 0);
    });
    it(`${m.width}dp·${Math.round(m.scale * 100)}% 의 필요 폭이 실측과 1px 안에 든다`, () => {
      expect(phoneVerifyNeededWidth(m.scale)).toBeCloseTo(m.need, 0);
    });
  }
});

describe('phoneVerifyRowLayout — 언제 아랫줄로 내리는가', () => {
  it('★145% 까지는 한 줄 그대로다 — 좁은 폰에서도 19.9px 남는다(쟀다)★', () => {
    expect(phoneVerifyRowLayout(360, 1.45)).toBe('row');
  });

  it('★360dp·160% 에서만 아랫줄로 내린다 — 거기서 6.0px 모자랐다(쟀다)★', () => {
    expect(phoneVerifyRowLayout(360, 1.6)).toBe('stack');
  });

  it('넓은 폰은 160% 에서도 한 줄 그대로다 — 없던 문제를 만들지 않는다', () => {
    expect(phoneVerifyRowLayout(390, 1.6)).toBe('row');
    expect(phoneVerifyRowLayout(412, 1.6)).toBe('row');
    expect(phoneVerifyRowLayout(430, 1.6)).toBe('row');
  });

  it('보통 글씨(100%·130%)는 어느 폭에서도 종전 그대로다', () => {
    for (const w of [360, 390, 412, 430]) {
      expect(phoneVerifyRowLayout(w, 1.0)).toBe('row');
      expect(phoneVerifyRowLayout(w, 1.3)).toBe('row');
    }
  });

  it('배율이 1 아래인 회는 한 픽셀도 안 바꾼다', () => {
    expect(phoneVerifyRowLayout(360, 0.85)).toBe('row');
  });

  it('★모르는 회(§178)는 종전 그대로 한 줄이다 — 모르는 채 모양을 바꾸지 않는다★', () => {
    expect(phoneVerifyRowLayout(undefined, 1.6)).toBe('row');
    expect(phoneVerifyRowLayout(360, undefined)).toBe('row');
    expect(phoneVerifyRowLayout(null, null)).toBe('row');
    expect(phoneVerifyRowLayout(NaN, 1.6)).toBe('row');
    expect(phoneVerifyRowLayout(360, NaN)).toBe('row');
    expect(phoneVerifyRowLayout(0, 1.6)).toBe('row');
  });

  it('★더 큰 접근성 배율에서도 좁은 폰은 내려간다 — 임계는 360dp 에서 약 1.565★', () => {
    expect(phoneVerifyRowLayout(360, 1.55)).toBe('row');
    expect(phoneVerifyRowLayout(360, 1.58)).toBe('stack');
    expect(phoneVerifyRowLayout(360, 2.0)).toBe('stack');
    expect(phoneVerifyRowLayout(430, 2.0)).toBe('stack');
  });
});

/**
 * ★배선이 빠지면 고객 화면은 한 픽셀도 안 바뀐다★
 * 폰은 vitest 렌더 대상이 아니라 **소스를 읽는다**. 소스를 못 찾으면 «통과» 로
 * 넘기지 않고 던진다(§178) — 형제 시험들과 같은 잣대다.
 */
const SCREEN = ['app', 'signup.tsx'].join('/');

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  // ★줄끝을 고른다(2026-10-17)★ 이 시험은 소스를 ⟪글자⟫ 로 읽는다 — 아래 호출을
  //   찾는 자가 줄바꿈(LF)을 글자로 들고 있었다. 그 화면이 CRLF 로 저장된 회
  //   (`7967e2461` 이후 `app/signup.tsx` 가 그렇다)에는 ★그 자가 못 찾았고★,
  //   `indexOf` 가 `-1` 을 주어 ⟪배선이 빠진 것⟫ 과 ⟪줄끝이 다른 것⟫ 이 같은
  //   빨강이 됐다. ★배선은 멀쩡했다 — 시험이 줄끝에 걸린 것이다★(소스로 셌다 ·
  //   `app/signup.tsx` 가 폭·배율·라벨폭 셋을 그대로 넘긴다 · §178).
  //   줄끝은 Windows·git 설정이 정하고 고객 화면과 무관하므로 여기서 고른다.
  return readFileSync(p, 'utf8').split('\r\n').join('\n');
}

describe('그 판단을 화면이 실제로 부른다 — 배선이 빠지면 큰글씨 고객 화면이 그대로다', () => {
  it('가입 화면이 이 한 벌을 들여오고 폭·배율을 시스템에서 읽는다', () => {
    const code = src(SCREEN);
    expect(code).toContain('phoneVerifyRowLayout');
    expect(code).toContain('const { width, fontScale } = useWindowDimensions();');
  });

  it("★판단을 실제로 부른다 — 상수로 굳히면 여기가 빨개진다★", () => {
    const code = src(SCREEN);
    // 2026-10-08 `ᵈʳᵛ-ˢᵘᵖʳˢⁿᵈᶜᵈᵐᵇ` 부터 ★셋째 칸(라벨 폭)★ 을 같이 넘긴다 —
    //   [재발송] 쿨다운 글자가 이 버튼에 설 수 있는 ⟪가장 넓은 라벨⟫ 이기 때문이다.
    //   판단을 부르는 것은 여전히 ★이 한 벌 하나★ 이고, 상수로 굳히면 여기가 빨개진다.
    const call = code.slice(code.indexOf('phoneVerifyRowLayout(\n'));
    const args = call.slice(0, call.indexOf(') ==='));
    expect(args).toContain('width,');
    expect(args).toContain('fontScale,');
    expect(code).toContain("    ) === 'stack';");
  });

  it('그 판단이 두 줄(휴대폰·인증번호) 모두의 모양을 정한다', () => {
    const code = src(SCREEN);
    // 줄 상자·버튼·입력칸 셋 다 갈린다.
    expect(code).toContain('verifyStacked ? styles.verifyRowStacked : styles.verifyRow');
    expect(code).toContain('verifyStacked ? styles.verifyBtnStacked : styles.verifyBtn');
    expect(code).toContain('verifyStacked ? styles.verifyInputStacked : styles.verifyInput');
    // 두 줄이 **같은** 판단을 쓴다 — 한쪽만 내려가면 화면이 어긋난다.
    expect((code.match(/style=\{verifyRowStyle\}/g) ?? []).length).toBe(2);
    expect((code.match(/style=\{verifyInputStyle\}/g) ?? []).length).toBe(2);
    expect((code.match(/\[verifyBtnStyle,/g) ?? []).length).toBe(2);
  });

  it('★아랫줄로 내려간 회에 `flex: 1` 을 안 쓴다 — 세로축을 뜻하게 된다★', () => {
    const code = src(SCREEN);
    expect(code).toContain("verifyInputStacked: { alignSelf: 'stretch' }");
    expect(code).toContain("verifyRowStacked: { flexDirection: 'column'");
  });
});
