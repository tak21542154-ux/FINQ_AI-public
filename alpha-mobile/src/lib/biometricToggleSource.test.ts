/**
 * 설정 화면의 생체인증 토글이 «켜진 것으로 그리기 전에 실제로 켜졌는지» 보는지,
 * 그리고 로그인 화면과 **같은 통로**를 쓰는지를 소스로 못박는다.
 *
 * ★왜 소스 대조인가★ `app/settings.tsx` 는 vitest 렌더 대상이 아니다(폰 전체가
 * 그렇다). 판정·문구는 `biometricSetupOffer` 가 순수 함수로 재지만, «어떤 순서로
 * 부르는가» 는 화면 파일에만 있다 — 이 결함이 바로 그 순서였다.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';

const settings = readFileSync(join(__dirname, '..', '..', 'app', 'settings.tsx'), 'utf-8');

/** 주석을 벗긴 소스 — 설명 글이 규칙을 통과시키지 못하게. */
const code = settings.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** 토글 함수 한 벌만 — 다음 함수(`handleLogout`) 전까지. */
const toggle = code.slice(
  code.indexOf('async function handleBiometricToggle'),
  code.indexOf('function handleLogout'),
);

describe('설정 화면 생체인증 토글 (소스 대조)', () => {
  it('토글 함수를 찾았다 — 이 자를 댈 곳이 있다', () => {
    expect(toggle.length).toBeGreaterThan(200);
  });

  it('★refresh 토큰 키 이름을 직접 적지 않는다★ — 로그인 화면과 한 통로다', () => {
    // 종전: AsyncStorage.getItem('alpha_refresh_token') 을 여기서 직접 읽었다.
    expect(code).not.toContain("'alpha_refresh_token'");
    expect(code).not.toContain('biometricService.saveRefreshToken');
  });

  it('auth 통로(`pushSecureRefreshNow`)를 지난다', () => {
    expect(toggle).toContain('auth.pushSecureRefreshNow()');
  });

  it('토큰이 없는 회와 넣지 못한 회를 갈라 적는다 — ★사유는 통로가 돌려준다★', () => {
    // 종전: 여기서 `hasStoredRefreshToken()` 을 한 번 더 물어 갈랐다(길 두 벌).
    // 지금: `pushSecureRefreshNow()` 의 답을 그대로 문구로 옮긴다(조각 ᵇⁱᵒ-c²).
    expect(toggle).toContain('secureRefreshPushOutcome(push)');
    expect(toggle).toContain("push !== 'stored'");
    expect(toggle).not.toContain('auth.hasStoredRefreshToken()');
  });

  it('★안 됐으면 켠 것을 도로 끈다★ — 되돌리는 자리가 셋이다', () => {
    // 끄기 갈래 1 + 밀기 실패(토큰없음·저장실패 한 갈래) 1 + catch 1
    const reverts = toggle.match(/biometricService\.setEnabled\(false\)/g) ?? [];
    expect(reverts.length).toBeGreaterThanOrEqual(3);
  });

  it('켜기 갈래가 try/catch 안에 있다 — 던져도 스위치가 켜진 채 남지 않는다', () => {
    expect(toggle).toContain('try {');
    expect(toggle).toContain('} catch {');
  });

  // ★이름이 바뀌었다★ 화면이 드는 값이 `boolean` 에서 «조회 결과»(`Settled<boolean>`)
  //   로 바뀌면서(조각 ᵖᵖʳᶠ-a¹ᵃ) 그리는 자리도 `setBioEnabled({ data, err: null })` 이다.
  //   재는 것은 종전과 같다 — 켜졌다고 그리는 곳이 저장 뒤 한 번뿐인가.
  const DRAW_ON = /setBioEnabled\(\{ data: true, err: null \}\)/g;

  it('켜졌다고 그리는 것은 저장에 성공한 뒤 한 번뿐이다', () => {
    const draws = toggle.match(DRAW_ON) ?? [];
    expect(draws.length).toBe(1);
    expect(toggle.search(DRAW_ON)).toBeGreaterThan(
      toggle.indexOf('auth.pushSecureRefreshNow()'),
    );
  });

  it('★못 읽은 값을 «읽은 것» 인 척 담지 않는다★ 그리는 자리는 방금 저장에 성공한 뒤다', () => {
    // `{ err: null }` 은 「확인했다」는 주장이다(§178). 조회가 던진 회에 이렇게 담으면
    // 다시 읽기 버튼이 사라지고 토글이 되살아난다 — 그 자리는 `loadBiometricBlock()` 뿐이다.
    const drawsOff = toggle.match(/setBioEnabled\(\{ data: false, err: null \}\)/g) ?? [];
    // 넷째가 늘었다(조각 ᵖᵖʳᶠ-a¹ᵃ¹) — `deleteRefreshToken()` 만 멎은 회다. 그 회는
    // **실제로 꺼졌으므로**(`setEnabled(false)` 는 됐다) 꺼짐으로 그리는 것이 맞다.
    expect(drawsOff.length).toBe(4);   // 끄기 성공 · 토큰만 못 지움 · 밀기 실패 되돌림 · catch 되돌림
  });
});
