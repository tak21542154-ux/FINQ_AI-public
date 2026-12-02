// 폰 「비밀번호 재설정」 › 이메일② ★이메일을 다시 입력할 손잡이★
//   — 2026-10-03, 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳˢⁿᵈ` ㊁-ⁿᵉʷ (폰 몫)
//
// ★무엇을 못 박는가★ 이 화면의 이메일② 에는 ★주소를 다시 적을 손잡이가 0개★ 였다.
// PC 는 같은 자리에 「이메일을 다시 입력할게요」 를 갖고 있고, 바로 옆 형제 휴대폰② 도
// 「아이디·휴대폰 번호를 다시 입력할게요」 를 갖는다 — ★이메일② 하나만★ 0개였다.
// 그래서 주소를 잘못 적은 고객은 그 단계에서 칸을 고칠 자리가 없어 헤더 뒤로가기로
// 화면을 빠져나가야 했고(그러면 친 값이 전부 날아간다), 요청 단계에서만 그리는
// 「아이디를 잊으셨나요?」 안내(`findIdGuide`)로도 돌아갈 길이 없었다.
//
// ★시험이 세 가지를 견준다★ ⑴ 글자가 PC 와 같은가 ⑵ 화면 배선(소스를 읽는다 — 글자가
// 맞아도 화면이 안 그리면 고객에게는 아무 일도 안 일어난다) ⑶ 형제 둘과의 어긋남.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8');

const SCREEN = read('../../app/password-reset.tsx');
const PC_MODAL = read('../../../alpha-desktop/src/components/login/PasswordResetModal.tsx');

const BACK_LABEL = '이메일을 다시 입력할게요';
const PHONE_BACK_LABEL = '아이디·휴대폰 번호를 다시 입력할게요';

/** 이메일 확정 단계 JSX — 코드 칸에서 시작해 이 단계가 닫히는 곳까지. */
const emailConfirmBlock = () => {
  const start = SCREEN.indexOf('onPress={onEmailResend}');
  expect(start).toBeGreaterThan(-1);
  const end = SCREEN.indexOf('{!!error &&', start);
  expect(end).toBeGreaterThan(start);
  return SCREEN.slice(start, end);
};

// ── ⑴ 글자 ──────────────────────────────────────────────────────────────────
describe('손잡이 글자 — PC 것 그대로다', () => {
  it('★폰이 그 손잡이를 쥔다(종전 0개)★', () => {
    expect(SCREEN).toContain(BACK_LABEL);
  });

  it('★PC 와 한 글자도 다르지 않다★ 두 기기가 다른 말을 하면 고객이 그 차이를 물을 자리가 0곳이다', () => {
    expect(PC_MODAL).toContain(BACK_LABEL);
  });

  it('★새 어휘 0단어★ 형제 휴대폰② 의 꼴을 그대로 따른다(「…를 다시 입력할게요」)', () => {
    expect(SCREEN).toContain(PHONE_BACK_LABEL);
    for (const label of [BACK_LABEL, PHONE_BACK_LABEL]) {
      expect(label.endsWith('를 다시 입력할게요') || label.endsWith('을 다시 입력할게요')).toBe(true);
    }
  });
});

// ── ⑵ 화면 배선 ─────────────────────────────────────────────────────────────
describe('화면이 실제로 그 손잡이를 그린다', () => {
  it('★이메일② 안에 있다★ 휴대폰② 쪽에 붙어 있으면 고객은 여전히 못 쓴다', () => {
    expect(emailConfirmBlock()).toContain(BACK_LABEL);
  });

  it("★누르면 요청 단계로 돌아간다★ 그 자리가 주소를 고치는 칸이다", () => {
    expect(emailConfirmBlock()).toContain("setStage('request')");
  });

  it('★죽은 코드·죽은 안내를 손에 남기지 않는다★ 형제 휴대폰② 와 같은 한 벌을 되돌린다', () => {
    const block = emailConfirmBlock();
    const back = block.slice(block.indexOf("setStage('request')"));
    for (const call of ["setCode('')", "setError('')", "setNotice('')"]) {
      expect(back).toContain(call);
    }
  });

  it('★친 이메일 값은 날리지 않는다★ 고치러 오는 자리다 — 비우면 종전(뒤로가기)과 같아진다', () => {
    const block = emailConfirmBlock();
    const back = block.slice(block.indexOf("setStage('request')"));
    expect(back).not.toContain("setEmail('')");
  });

  it('★모양은 형제와 같은 한 벌이다★ 새 스타일 0개(`subBtn`·`subBtnText`)', () => {
    const block = emailConfirmBlock();
    const btn = block.slice(block.indexOf("setStage('request')"));
    expect(btn).toContain('styles.subBtn');
    expect(btn).toContain('styles.subBtnText');
  });

  it('★재전송 손잡이와 자리를 다투지 않는다★ PC 순서 그대로 — 제출 → 재전송 → 수명 줄 → 이 손잡이', () => {
    const block = emailConfirmBlock();
    expect(block.indexOf('resetCodeResendLabel(resendLeft)')).toBeLessThan(
      block.indexOf('RESET_CODE_TTL_NOTE'),
    );
    expect(block.indexOf('RESET_CODE_TTL_NOTE')).toBeLessThan(block.indexOf(BACK_LABEL));
  });
});

// ── ⑶ 형제 둘과의 어긋남 ────────────────────────────────────────────────────
describe('형제 둘과 견준다', () => {
  it('★이제 세 자리가 다 갖는다★ PC 이메일② · 폰 휴대폰② · 폰 이메일②', () => {
    expect(PC_MODAL).toContain(BACK_LABEL);
    expect(SCREEN).toContain(PHONE_BACK_LABEL);
    expect(SCREEN).toContain(BACK_LABEL);
  });

  it('★PC 도 요청 단계로 돌려보낸다★ 폰이 다른 곳으로 가지 않는다', () => {
    expect(PC_MODAL).toContain("setEmailStage('request')");
  });

  it('★요청 단계로 돌아가면 「아이디를 잊으셨나요?」 안내가 다시 선다★ 확정 단계에서는 안 그리는 줄이다', () => {
    expect(SCREEN).toContain("phoneStage === 'request' : stage === 'request'");
    expect(SCREEN).toContain("findIdGuide('passwordReset')");
  });

  it('★형제 휴대폰② 는 0글자 바뀜★ 손잡이가 종전 이름·종전 처리 그대로 서 있다', () => {
    expect(SCREEN).toContain("setPhoneStage('request')");
    expect(SCREEN).toContain("setSmsCode('')");
  });
});
