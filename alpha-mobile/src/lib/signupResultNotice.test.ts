/**
 * 가입이 «실패» 인지 «모름» 인지 — 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴¹ᵃ′.
 *
 * 못박는 것은 두 가지다. ⑴ 재전송이 있었던 중복 거절에서만 로그인 길을 준다.
 * ⑵ 그 밖의 회는 **한 글자도 안 바뀐다**(종전 「가입 실패」 + 서버 사유).
 */
import { describe, it, expect } from 'vitest';
import {
  signupFailureView, isDuplicateAccountDetail, signupSuccessView,
  SIGNUP_SUCCESS_BASE_MESSAGE, SIGNUP_ARRIVAL_NOTICES } from './signupResultNotice';
import { LOGIN_DEFAULT_ROUTE, LOGIN_RETURN_ROUTES, loginReturnHref } from './loginRedirect';

const DUP = '이미 사용 중인 아이디입니다.';

describe('isDuplicateAccountDetail', () => {
  it('백엔드가 실제로 쓰는 두 문장을 안다', () => {
    expect(isDuplicateAccountDetail(DUP)).toBe(true);
    expect(isDuplicateAccountDetail('이미 사용 중인 이메일입니다.')).toBe(true);
  });
  it('다른 사유는 중복이 아니다', () => {
    expect(isDuplicateAccountDetail('아이디는 4자 이상 입력해주세요.')).toBe(false);
    expect(isDuplicateAccountDetail('휴대폰 본인인증을 먼저 완료해주세요.')).toBe(false);
    expect(isDuplicateAccountDetail('')).toBe(false);
    expect(isDuplicateAccountDetail(undefined)).toBe(false);
  });
});

describe('signupFailureView — 재전송된 중복 거절', () => {
  const view = signupFailureView({ detail: DUP, status: 400, resent: true });

  it('로그인 길을 준다', () => {
    expect(view.offerLogin).toBe(true);
    expect(view.title).toBe('가입 결과 확인 필요');
  });

  it('★가입됐다고 단정하지 않는다(§178)★ 두 갈래를 둘 다 적는다', () => {
    expect(view.message).toContain('이미 만들어졌을 수 있습니다');
    expect(view.message).toContain('다른 분이 쓰고 있는 것');
    // 단정하는 말은 없다.
    expect(view.message).not.toContain('가입이 완료');
    expect(view.message).not.toContain('가입되었습니다');
  });

  it('가르는 방법을 준다 — 방금 넣은 아이디·비밀번호로 로그인해 보기', () => {
    expect(view.message).toContain('로그인해 보세요');
  });

  it('서버가 답한 사유를 지우지 않고 그대로 싣는다', () => {
    expect(view.message).toContain(DUP);
  });

  it('요청이 두 번 나갔다는 사실을 숨기지 않는다', () => {
    expect(view.message).toContain('한 번 더 보냈습니다');
  });
});

describe('signupFailureView — 그 밖의 회는 종전 그대로', () => {
  it('★재전송이 없었으면 그냥 아이디가 겹친 것이다★ 없는 계정을 있다고 말하지 않는다', () => {
    const v = signupFailureView({ detail: DUP, status: 400, resent: false });
    expect(v.offerLogin).toBe(false);
    expect(v.title).toBe('가입 실패');
    expect(v.message).toBe(DUP);
  });

  it('resent 를 안 준 회도 마찬가지다(기본이 «안 보냈다»)', () => {
    const v = signupFailureView({ detail: DUP, status: 400 });
    expect(v.offerLogin).toBe(false);
    expect(v.message).toBe(DUP);
  });

  it('재전송됐어도 사유가 중복이 아니면 로그인 길을 주지 않는다', () => {
    const v = signupFailureView({
      detail: '휴대폰 본인인증을 먼저 완료해주세요.', status: 403, resent: true,
    });
    expect(v.offerLogin).toBe(false);
    expect(v.message).toBe('휴대폰 본인인증을 먼저 완료해주세요.');
  });

  it('400 이 아닌 회는 중복 문장이 와도 가르지 않는다', () => {
    const v = signupFailureView({ detail: DUP, status: 500, resent: true });
    expect(v.offerLogin).toBe(false);
  });

  it('사유가 비었으면 종전 기본 문장', () => {
    const v = signupFailureView({ detail: '', resent: true });
    expect(v.message).toBe('가입 처리 중 오류가 발생했습니다.');
    expect(v.offerLogin).toBe(false);
  });
});

/**
 * 가입 «성공» 회의 문구가 도착지를 말하는가 — 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″.
 *
 * 못박는 것은 세 가지다. ⑴ 돌아갈 곳이 없으면 **한 글자도 안 바뀐다**.
 * ⑵ 버튼이 가는 곳(`loginReturnHref`)과 버튼 이름이 **같은 판정**에서 나온다.
 * ⑶ 돌아갈 수 있는 길(`LOGIN_RETURN_ROUTES`)이 늘면 할 말도 함께 늘어야 한다.
 */
describe('★가입을 마친 뒤 버튼이 «가는 곳»을 말한다★', () => {
  it('돌아갈 곳이 없으면 종전 그대로다 — 한 글자도 안 바뀐다', () => {
    for (const params of [{}, null, undefined, { next: '/settings' }, { next: 'https://x.kr' }]) {
      const v = signupSuccessView(params as Record<string, unknown> | null | undefined);
      expect(v.title).toBe('가입 완료');
      expect(v.message).toBe(SIGNUP_SUCCESS_BASE_MESSAGE);
      expect(v.confirmLabel).toBe('시작하기');
    }
  });

  it('게시판으로 가면 게시판이라고 말한다', () => {
    const v = signupSuccessView({ next: '/support' });
    expect(v.confirmLabel).toBe('「오류신고·건의」로 가기');
    expect(v.message).toContain(SIGNUP_SUCCESS_BASE_MESSAGE);
    expect(v.message).toContain('오류신고·건의');
  });

  it('글쓰기가 열린 채로 가면 «오류 접수» 라고 말한다', () => {
    const v = signupSuccessView({ next: '/support', write: '1' });
    expect(v.confirmLabel).toBe('오류 접수하러 가기');
    expect(v.message).toContain('글쓰기 칸이 열립니다');
    // 종전 본문은 그대로 앞에 남는다 — 7일 무료체험을 안 알리고 넘어가지 않는다.
    expect(v.message.startsWith(SIGNUP_SUCCESS_BASE_MESSAGE)).toBe(true);
  });

  it('글쓰기 칸은 약속한 한 글자일 때만 참이다 — 그 밖은 게시판 문구', () => {
    for (const write of ['0', 'true', '11', 1, {}, [], null, undefined]) {
      const v = signupSuccessView({ next: '/support', write } as Record<string, unknown>);
      expect(v.confirmLabel).toBe('「오류신고·건의」로 가기');
    }
    // 같은 이름이 여러 번이면 **마지막 것** — 받는 화면(`supportOpensWrite`)과 같은 규칙.
    expect(signupSuccessView({ next: '/support', write: ['0', '1'] }).confirmLabel)
      .toBe('오류 접수하러 가기');
  });

  it('★버튼 이름과 실제 도착지가 갈리지 않는다★', () => {
    // 크래시 → 게시판 → 로그인 → 회원가입 → 가입 완료 로 실려 온 칸 그대로.
    const atSignup = { next: '/support', write: '1' };
    const href = loginReturnHref(atSignup) as { pathname: string; params: Record<string, string> };
    expect(href.pathname).toBe('/support');
    expect(signupSuccessView(atSignup).confirmLabel).toBe('오류 접수하러 가기');
    // 첫 화면으로 가는 회에는 종전 버튼 이름이다.
    expect(loginReturnHref({})).toBe(LOGIN_DEFAULT_ROUTE);
    expect(signupSuccessView({}).confirmLabel).toBe('시작하기');
  });

  it('돌아갈 수 있는 길이 늘면 할 말도 함께 늘어야 한다', () => {
    for (const route of LOGIN_RETURN_ROUTES) {
      expect(SIGNUP_ARRIVAL_NOTICES[route], `${route} 에 할 말이 없다`).toBeTruthy();
    }
  });
});
