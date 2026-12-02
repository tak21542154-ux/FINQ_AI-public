import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { myLicenseFailNote, MY_LICENSE_ROUTE } from './myLicenseFailNote';
import { onboardingFailNote, ONBOARDING_ROUTE } from './onboardingFailNote';
import { DEFAULT_QUOTE_FAIL_HINT, NOT_LOGGED_IN_TEXT } from './quoteFailNote';
import { NETWORK_FAIL_TEXT } from './apiErrorText';

// ★화면이 실제로 넘기는 모양으로 쓴다★ 두 화면 다 `api.getX()` 의 예외를 `catch (e)`
// 에서 **그대로** 넘긴다 — `src/api/client.ts` 가 던지는 것은 `Error` 객체다.
// 문자열로만 시험하면 이 배선이 조용히 빈 줄을 내도 못 잡는다.
const AUTH = new Error('인증 만료');
const NOT_AUTH = new Error('API Error: 401 — Not authenticated');
const COLD = new Error(
  '서버가 응답하지 않습니다 (110초 대기). 무료 플랜 서버가 절전에서 깨어나는 중일 수 있습니다.',
);
const DETAIL500 = new Error('API Error: 500 — 라이선스 조회에 실패했습니다');
const CODE_ONLY = new Error('API Error: 404');
const NETWORK = new Error('Network request failed');

const LICENSE_TAIL = '요청: 내 라이선스 /api/account/license';
const ONBOARDING_TAIL = '요청: 시작 가이드 진행률 /api/onboarding/progress';

/** 이 회차가 두 화면에서 걷어낸 그 문장. 어느 갈래에서도 다시 나오면 안 된다. */
const OLD_LIE = '네트워크 상태를 확인';

describe('myLicenseFailNote — 폰 「내 라이선스」 조회가 막혔을 때', () => {
  // 이 회차가 고친 자리다. refresh 까지 실패한 뒤라 「다시 시도」를 아무리 눌러도
  // 안 풀리는데, 종전 화면은 네트워크를 확인하라고 말하고 있었다.
  it('세션 만료를 통신 문제로 바꿔 말하지 않는다', () => {
    expect(myLicenseFailNote(AUTH)).toBe(`인증 만료\n${LICENSE_TAIL}`);
  });

  it('로그인 전이면 «고장» 이라고 말하지 않는다 — 할 수 있는 일 하나만 말한다', () => {
    expect(myLicenseFailNote(NOT_AUTH)).toBe(NOT_LOGGED_IN_TEXT);
  });

  // 운영 백엔드는 잠든다(실측 콜드스타트 64.6초). 기다리면 풀릴 일을 「네트워크를
  // 확인」이라고 하면 고객이 자기 와이파이만 껐다 켠다.
  it('콜드스타트 안내를 그대로 전한다 — 기다리면 풀릴 일이다', () => {
    const note = myLicenseFailNote(COLD);
    expect(note).toContain('절전에서 깨어나는 중일 수 있습니다');
    expect(note).toContain(LICENSE_TAIL);
  });

  it('백엔드가 지은 사유는 접두사를 떼고 그대로 전한다', () => {
    expect(myLicenseFailNote(DETAIL500)).toBe(`라이선스 조회에 실패했습니다\n${LICENSE_TAIL}`);
  });

  // ★상태코드를 지우지 않는다★ 사유가 없으면 고객이 문의할 때 그 숫자가 유일한 단서다.
  it('사유 없이 상태코드만 온 회에도 코드가 화면에 남는다', () => {
    const note = myLicenseFailNote(CODE_ONLY);
    expect(note).toContain(DEFAULT_QUOTE_FAIL_HINT);
    expect(note).toContain('API Error: 404');
  });

  it('정말 닿지 못한 회에만 그 문장을 쓴다 — 제품 전체와 같은 한 벌이다', () => {
    expect(myLicenseFailNote(NETWORK)).toBe(`${NETWORK_FAIL_TEXT}\n${LICENSE_TAIL}`);
  });

  // 서버가 200 에 빈 몸통을 주면 예외가 없어 `err` 가 null 이다. 그때도 옛 거짓말로
  // 돌아가지 않는다 — 제품 전체가 쓰는 기본 한 벌을 낸다.
  it('사유를 한 마디도 못 얻은 회에도 옛 문구로 돌아가지 않는다', () => {
    const note = myLicenseFailNote(null);
    expect(note).toBe(`${DEFAULT_QUOTE_FAIL_HINT}\n${LICENSE_TAIL}`);
    expect(note).not.toContain(OLD_LIE);
  });

  it('어느 갈래에서도 고객 탓으로 단정하지 않는다', () => {
    for (const e of [AUTH, NOT_AUTH, COLD, DETAIL500, CODE_ONLY, NETWORK, null]) {
      expect(myLicenseFailNote(e)).not.toContain(OLD_LIE);
    }
  });

  it('라우트는 실제로 두드리는 그 경로다', () => {
    expect(MY_LICENSE_ROUTE.path).toBe('/api/account/license');
  });
});

describe('onboardingFailNote — 폰 「시작 가이드」 진행률이 막혔을 때', () => {
  it('세션 만료를 통신 문제로 바꿔 말하지 않는다', () => {
    expect(onboardingFailNote(AUTH)).toBe(`인증 만료\n${ONBOARDING_TAIL}`);
  });

  // ★가장 아픈 자리다★ 가입 직후 자동으로 열리는 화면이라, 여기서 「네트워크 상태를
  // 확인」을 읽은 사람은 제품이 아니라 제 폰을 의심하며 첫 인상을 정한다.
  it('로그인 전이면 «고장» 이라고 말하지 않는다', () => {
    expect(onboardingFailNote(NOT_AUTH)).toBe(NOT_LOGGED_IN_TEXT);
  });

  it('콜드스타트 안내를 그대로 전한다', () => {
    expect(onboardingFailNote(COLD)).toContain('절전에서 깨어나는 중일 수 있습니다');
  });

  it('어느 갈래에서도 고객 탓으로 단정하지 않는다', () => {
    for (const e of [AUTH, NOT_AUTH, COLD, DETAIL500, CODE_ONLY, NETWORK, null]) {
      expect(onboardingFailNote(e)).not.toContain(OLD_LIE);
    }
  });

  it('라우트는 실제로 두드리는 그 경로다', () => {
    expect(ONBOARDING_ROUTE.path).toBe('/api/onboarding/progress');
  });
});

/* ── 화면 배선을 소스로 못박는다 ────────────────────────────────────────────
   위 두 함수가 아무리 옳아도, 화면이 그것을 **안 부르면** 고객 화면은 한 줄도
   안 바뀐다. 종전 자리가 바로 그랬다 — 사유는 예외에 살아 있었고 화면이 안 읽었다.
   ★`entryNetworkFailSource.test.ts` 와 같은 짜임★ 렌더 없이 소스만 읽는다. */
const ROOT = resolve(__dirname, '../..');
const SCREENS = [
  { file: 'app/my-license.tsx', call: 'myLicenseFailNote(licErr)' },
  { file: 'app/onboarding.tsx', call: 'onboardingFailNote(progressErr)' },
] as const;

describe('빈상태 배선 — 두 화면이 사유를 버리지 않는다', () => {
  for (const { file, call } of SCREENS) {
    it(`${file} 는 옛 문장을 더 이상 손수 적지 않는다`, () => {
      const src = readFileSync(resolve(ROOT, file), 'utf8');
      expect(src).not.toContain(OLD_LIE);
    });

    it(`${file} 는 예외를 붙잡아 안내문에 싣는다`, () => {
      const src = readFileSync(resolve(ROOT, file), 'utf8');
      expect(src).toContain(`description={${call}}`);
    });
  }
});
