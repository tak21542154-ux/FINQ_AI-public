/**
 * emailRule.test.ts — 폰 가입 화면의 이메일 규칙이 서버와 «같은 답» 을 내는가.
 *
 * ★이 시험이 지키는 것★ 규칙을 두 곳에 적었다는 사실 자체다. 서버가 문구나
 * 정규식을 바꾸면 화면이 조용히 다른 말을 하게 되므로 두 파일을 읽어 견준다
 * (웹 `alpha-web-trading/__tests__/emailRule.contract.test.mjs` 와 같은 방식).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EMAIL_RE,
  EMAIL_MAX_LEN,
  EMAIL_FORMAT_NOTICE,
  EMAIL_TOO_LONG_NOTICE,
  EMAIL_WHY_SIGNUP_NOTICE,
  emailOk,
  emailBlank,
  emailFieldNotice,
} from './emailRule';

const ROOT = join(__dirname, '..', '..', '..');
const guardSrc = readFileSync(
  join(ROOT, 'alpha-backend', 'app', 'services', 'lead_spam_guard.py'),
  'utf-8',
);
const authSrc = readFileSync(
  join(ROOT, 'alpha-backend', 'app', 'services', 'auth_service.py'),
  'utf-8',
);
const screenSrc = readFileSync(join(ROOT, 'alpha-mobile', 'app', 'signup.tsx'), 'utf-8');

describe('서버와 한 벌인가', () => {
  it('정규식이 서버 EMAIL_RE 와 글자까지 같다', () => {
    const block = guardSrc.slice(
      guardSrc.indexOf('EMAIL_RE = re.compile('),
      guardSrc.indexOf('EMAIL_FORMAT_NOTICE'),
    );
    expect(block).toContain('re.compile(');
    const joined = [...block.matchAll(/r"([^"]*)"/g)].map((x) => x[1]).join('');
    expect(joined.length).toBeGreaterThan(0);
    // 파이썬 소스의 `\\s` 는 실제 정규식에서 `\s` 다 — «같은 정규식인가» 만 본다.
    expect(EMAIL_RE.source).toBe(joined.replace(/\\\\/g, '\\'));
  });

  it('자릿수 상한이 서버 EMAIL_MAX_LEN 과 같다', () => {
    const m = guardSrc.match(/^EMAIL_MAX_LEN = (\d+)$/m);
    expect(m).toBeTruthy();
    expect(EMAIL_MAX_LEN).toBe(Number(m![1]));
  });

  it('자릿수 상한이 User.email 컬럼(String(100))을 넘지 않는다', () => {
    // 넘으면 저장 단계에서 DB 가 터져 고객은 「서버 오류」 만 본다.
    expect(EMAIL_MAX_LEN).toBeLessThanOrEqual(100);
  });

  it('안내 문장이 서버 상수와 글자까지 같다', () => {
    const pick = (name: string) => {
      // 괄호로 줄을 나눠 적은 상수도 같이 집는다(줄끝은 CRLF 다).
      const m = guardSrc.match(new RegExp(`^${name} = \\(?\\s*"([^"]*)"`, 'm'));
      expect(m, `lead_spam_guard.py 에서 ${name} 을 찾지 못했다`).toBeTruthy();
      return m![1];
    };
    expect(EMAIL_FORMAT_NOTICE).toBe(pick('EMAIL_FORMAT_NOTICE'));

    // TOO_LONG 은 서버가 f-string 으로 짓는다 — 자릿수를 끼운 결과가 같아야 한다.
    const t = guardSrc.match(/^EMAIL_TOO_LONG_NOTICE = f"([^"]*)"$/m);
    expect(t).toBeTruthy();
    expect(EMAIL_TOO_LONG_NOTICE).toBe(t![1].replace('{EMAIL_MAX_LEN}', String(EMAIL_MAX_LEN)));

    // ★가입용 이유 줄은 서버가 **두 조각으로 이어 붙인다**★ — 이은 결과와 견준다.
    const w = guardSrc.slice(
      guardSrc.indexOf('EMAIL_WHY_SIGNUP_NOTICE = ('),
      guardSrc.indexOf('def email_ok'),
    );
    expect(w).toContain('EMAIL_WHY_SIGNUP_NOTICE = (');
    const joined = [...w.matchAll(/"([^"]*)"/g)].map((x) => x[1]).join('');
    expect(EMAIL_WHY_SIGNUP_NOTICE).toBe(joined);
  });

  it('★가입 경로가 실제로 «가입용» 이유 줄로 422 를 던진다★', () => {
    // 무료체험 신청서의 `EMAIL_WHY_NOTICE` 가 아니다 — 갈리면 화면이 서버와 다른
    // 말을 하게 된다. 서버가 `why=` 를 떼는 날 이 시험이 깨진다.
    expect(authSrc).toContain('why=lead_spam_guard.EMAIL_WHY_SIGNUP_NOTICE');
  });
});

describe('판정이 옳은가', () => {
  it('멀쩡한 주소는 통과한다', () => {
    for (const v of [
      'hong@gmail.com',
      'Hong@Example.co.kr',
      'a@b.io',
      'hong.gil.dong+finq@naver.com',
      'hong_123@my-domain.example.com',
      '  hong@gmail.com  ', // 앞뒤 공백은 서버가 턴다
    ]) {
      expect(emailOk(v), `막히면 안 되는 주소: ${v}`).toBe(true);
    }
  });

  it('★종전 화면 검사(`includes("@")`)가 통과시켰지만 서버는 422 였던 값들★', () => {
    // 이것이 이 조각의 근거다 — 화면과 서버가 갈려 있어 고객이 늦게 실패했다.
    for (const v of ['hong@gmail', 'hong@', 'hong@@gmail.com', 'hong @gmail.com', 'hong@gmail.c']) {
      expect(v.includes('@'), `근거가 틀렸다 — 종전 검사가 막던 값이다: ${v}`).toBe(true);
      expect(emailOk(v), `막혀야 하는 글자: ${v}`).toBe(false);
    }
  });

  it('닿지 않는 글자를 막는다', () => {
    for (const v of [
      'hong.gmail.com', // @ 를 빠뜨림
      '@gmail.com', // 로컬부 없음
      'hong@gmail..com',
      'hong@-gmail.com',
    ]) {
      expect(emailOk(v), `막혀야 하는 글자: ${v}`).toBe(false);
    }
  });

  it('오타 도메인은 일부러 통과시킨다 — 여기서 가릴 수 없다(서버와 같다)', () => {
    expect(emailOk('hong@gmail.con')).toBe(true);
  });

  it('100자를 넘으면 막는다 (DB 컬럼이 100자다)', () => {
    const long = 'x'.repeat(EMAIL_MAX_LEN - 7) + '@ab.com';
    expect(long.length).toBe(EMAIL_MAX_LEN);
    expect(emailOk(long)).toBe(true);
    expect(emailOk('x' + long)).toBe(false);
  });

  it('★비워 두는 길은 종전 그대로 열려 있다 — 선택 칸이다★', () => {
    expect(emailOk('')).toBe(true);
    expect(emailOk('   ')).toBe(true); // 공백만 친 회도 «안 적은 것»
    expect(emailBlank('')).toBe(true);
    expect(emailBlank('   ')).toBe(true);
    expect(emailBlank('hong@gmail.com')).toBe(false);
  });
});

describe('화면이 말을 하는가', () => {
  it('★걸리는 값과 적힌 이유가 항상 짝이다★', () => {
    for (const v of ['hong.gmail.com', 'hong@', 'hong@gmail', 'h', 'x'.repeat(200)]) {
      if (!emailOk(v)) {
        expect(emailFieldNotice(v), `말 없이 걸린다: ${v}`).toBeTruthy();
      }
    }
  });

  it('통과하는 값·빈 칸에는 아무 말도 하지 않는다', () => {
    expect(emailFieldNotice('')).toBeNull();
    expect(emailFieldNotice('   ')).toBeNull();
    expect(emailFieldNotice('hong@gmail.com')).toBeNull();
  });

  it('말이 두 문장이다 — 형식과 «이 칸이 무엇에 쓰이는가»', () => {
    expect(emailFieldNotice('hong@gmail')).toBe(
      `${EMAIL_FORMAT_NOTICE} ${EMAIL_WHY_SIGNUP_NOTICE}`,
    );
    expect(emailFieldNotice('x'.repeat(200) + '@a.com')).toBe(
      `${EMAIL_TOO_LONG_NOTICE} ${EMAIL_WHY_SIGNUP_NOTICE}`,
    );
  });

  it('이유 줄이 «비밀번호를 잊은 뒤» 를 말한다 — 이 칸의 실제 쓰임새다(§178)', () => {
    expect(EMAIL_WHY_SIGNUP_NOTICE).toContain('비밀번호');
    expect(EMAIL_WHY_SIGNUP_NOTICE).toContain('재설정');
  });
});

describe('가입 화면이 실제로 이 규칙에 물려 있는가', () => {
  it('signup.tsx 가 emailRule 을 부른다', () => {
    // ★경로를 두 조각으로 잇는다★ 통짜로 적으면 `scripts/check_tracked_imports.py` 가
    //   이 문자열을 «이 시험 파일의 import» 로 읽어 깨진 경로로 신고한다 — 이 파일은
    //   `src/lib/` 에 있어서 `../src/lib/…` 이 `src/src/lib/…` 으로 풀린다.
    expect(screenSrc).toContain('emailOk, emailFieldNotice');
    expect(screenSrc).toContain("'.." + "/src/lib/emailRule'");
  });

  it('★종전의 느슨한 한 줄이 남아 있지 않다★', () => {
    expect(screenSrc).not.toContain("!email.includes('@')");
    expect(screenSrc).not.toContain('올바른 이메일을 입력하세요.');
  });

  it('누르기 전에 칸 아래에 그린다', () => {
    expect(screenSrc).toContain('emailFieldNotice(email)');
    expect(screenSrc).toContain('{emailNotice}');
  });

  it('누른 뒤의 마지막 문도 같은 판정·같은 말이다', () => {
    expect(screenSrc).toContain('!emailOk(email)');
    expect(screenSrc).toContain('emailFieldNotice(email) ?? ');
  });

  it('★안내 줄에 `lineHeight` 를 적지 않았다 — 큰글씨 고객의 줄이 붙지 않는다★', () => {
    const block = screenSrc.slice(
      screenSrc.indexOf('emailNoticeText: {'),
      screenSrc.indexOf('emailNoticeText: {') + 200,
    );
    expect(block).toContain('emailNoticeText: {');
    expect(block.slice(0, block.indexOf('},'))).not.toContain('lineHeight');
  });
});
