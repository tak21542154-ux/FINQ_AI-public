// 폰 「비밀번호 재설정」 › 이메일② 「코드」 칸 — 2026-10-03, 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ` ㊁ (폰 몫)
//
// ★무엇을 못 박는가★ 이 칸의 앞문은 `!code.trim()` 하나였고, 칸에는 `maxLength`·숫자
// 손질·칸 아래 줄·단추 잠금이 ★0곳★ 이었다. 그래서 「12345」·「코드123456」 처럼
// ★서버가 맞다고 할 수조차 없는 값★ 이 그대로 나가 `reset_attempts` 를 하나 깎았고,
// 다섯이 차면 고객은 처음부터 다시 해야 했다.
//
// ★시험이 세 가지를 견준다★ ⑴ 순수 판정 ⑵ 화면 배선(소스를 읽는다 — 판정이 맞아도
// 화면이 안 부르면 고객에게는 아무 일도 안 일어난다) ⑶ 기기 사이 어긋남(PC 형제
// `passwordResetCodeRule.ts` 와 백엔드 `password_reset.py` 원문을 읽어 견준다).

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  RESET_CODE_LEN,
  RESET_CODE_MAX_ATTEMPTS,
  RESET_CODE_TTL_MINUTES,
  RESET_CODE_SHAPE_NOTICE,
  RESET_CODE_TTL_NOTE,
  RESET_CODE_FAULT,
  RESET_SMS_CODE_TTL_NOTE,
  RESET_PASSWORD_SHORT,
  RESET_PASSWORD_MISMATCH,
  SMS_CODE_LEN,
  resetCodeLooksIssued,
  resetCodeFieldNotice,
  resetConfirmFault,
} from './passwordResetForm';

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8');

const SCREEN = read('../../app/password-reset.tsx');
const PC_RULE = read('../../../alpha-desktop/src/lib/passwordResetCodeRule.ts');
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py');

// ── ⑴ 순수 판정 ─────────────────────────────────────────────────────────────
describe('resetCodeLooksIssued — 서버가 맞다고 할 수 있는 꼴인가', () => {
  it('★숫자 여섯 자는 참★ 앞자리 0 도 서버가 낸다(`:06d`)', () => {
    for (const v of ['123456', '000000', '000123', '999999', ' 123456 ']) {
      expect(resetCodeLooksIssued(v), v).toBe(true);
    }
  });

  it('★자릿수가 다르면 거짓★ 덜 적은 회·더 적은 회 다 맞을 수가 없다', () => {
    for (const v of ['', '1', '12345', '1234567', '0000000']) {
      expect(resetCodeLooksIssued(v), JSON.stringify(v)).toBe(false);
    }
  });

  it('★숫자가 아닌 글자가 섞이면 거짓★ 메일에서 긁어 붙인 그 꼴이다', () => {
    for (const v of ['코드123456', '12 3456', '12-345', '１２３４５６', '+12345', 'abcdef']) {
      expect(resetCodeLooksIssued(v), v).toBe(false);
    }
  });
});

describe('resetCodeFieldNotice — 누르기 전에 적을 한 줄', () => {
  it('★비워 둔 회는 0픽셀★ 단계가 막 넘어온 순간 고객을 꾸짖지 않는다', () => {
    for (const v of ['', '   ', '\t', ' \n ']) {
      expect(resetCodeFieldNotice(v), JSON.stringify(v)).toBeNull();
    }
  });

  it('★여섯 자 숫자는 0픽셀★ 종전과 같이 지나간다', () => {
    for (const v of ['123456', '000000', ' 123456 ']) {
      expect(resetCodeFieldNotice(v), v).toBeNull();
    }
  });

  it('★치는 도중의 회도 말한다 — 그것이 기회를 깎지 않는 유일한 길이다★', () => {
    for (const v of ['1', '12345', '1234567', '코드123456']) {
      expect(resetCodeFieldNotice(v), v).toBe(RESET_CODE_SHAPE_NOTICE);
    }
  });
});

describe('resetConfirmFault — 코드가 먼저다(종전 순서 0건 바뀜)', () => {
  it('★비운 회의 글자는 종전 그대로다★', () => {
    expect(resetConfirmFault('', 'abcd', 'abcd')).toBe(RESET_CODE_FAULT);
    expect(resetConfirmFault('   ', 'abcd', 'abcd')).toBe(RESET_CODE_FAULT);
  });

  it('★꼴이 어긋난 회는 칸 아래 줄과 같은 하나를 낸다★ 종전엔 그대로 서버로 나갔다', () => {
    expect(resetConfirmFault('12345', 'abcd', 'abcd')).toBe(RESET_CODE_SHAPE_NOTICE);
    expect(resetConfirmFault('코드123456', 'abcd', 'abcd')).toBe(RESET_CODE_SHAPE_NOTICE);
  });

  it('★여섯 자 숫자는 종전과 같이 비밀번호 두 칸의 몫으로 넘어간다★', () => {
    expect(resetConfirmFault('123456', 'ab', 'ab')).toBe(RESET_PASSWORD_SHORT);
    expect(resetConfirmFault('123456', 'abcd', 'abce')).toBe(RESET_PASSWORD_MISMATCH);
    expect(resetConfirmFault('123456', 'abcd', 'abcd')).toBeNull();
  });
});

// ── ⑵ 화면 배선 ─────────────────────────────────────────────────────────────
describe('화면이 그 한 벌을 실제로 쓴다', () => {
  it('칸 아래 한 줄을 그린다(종전 0곳) — 색은 이메일·번호 줄의 그 한 벌이다', () => {
    expect(SCREEN).toContain('const codeNotice = resetCodeFieldNotice(code);');
    expect(SCREEN).toContain(
      '{codeNotice ? <Text style={styles.emailNoticeText}>{codeNotice}</Text> : null}',
    );
  });

  it('[비밀번호 재설정](이메일②) 이 그 동안 잠긴다(종전 `disabled={loading}` 하나)', () => {
    expect(SCREEN).toContain('disabled={loading || !!codeNotice}');
    expect(SCREEN).toContain(
      'style={[styles.primaryBtn, (loading || !!codeNotice) && styles.primaryBtnDisabled]}',
    );
  });

  it('칸을 형제 탭처럼 손질한다 — 숫자만·여섯 자까지·숫자 자판', () => {
    const at = SCREEN.indexOf('{`이메일로 받은 코드 ${RESET_CODE_LEN}자리`}');
    expect(at).toBeGreaterThan(0);
    const field = SCREEN.slice(at, SCREEN.indexOf('/>', at));
    expect(field).toContain("onChangeText={(v) => setCode(v.replace(/[^0-9]/g, ''))}");
    expect(field).toContain('maxLength={RESET_CODE_LEN}');
    expect(field).toContain('keyboardType="number-pad"');
  });

  it('라벨이 자릿수를 적는다(종전 「이메일로 받은 코드」 하나)', () => {
    expect(SCREEN).toContain('이메일로 받은 코드 ({RESET_CODE_LEN}자리)');
  });

  it('수명·남은 기회를 적는 줄이 선다(종전 0곳) — 형제 휴대폰② 와 같은 한 벌 모양', () => {
    expect(SCREEN).toContain('{RESET_CODE_TTL_NOTE}');
    expect(SCREEN).toContain('<Text style={[styles.hintText, hintLH]}>{RESET_CODE_TTL_NOTE}</Text>');
    // 형제 휴대폰② 가 쓰는 그 자리와 같은 꼴이다 — 새 색·새 여백 0개.
    expect(SCREEN).toContain(
      '<Text style={[styles.hintText, hintLH]}>{RESET_SMS_CODE_TTL_NOTE}</Text>',
    );
  });

  it('★종전 것을 지우지 않았다★ 비운 회의 글자·휴대폰 갈래는 0줄 바뀜', () => {
    expect(SCREEN).toContain('const fault = resetConfirmFault(code, newPassword, confirmPw);');
    expect(SCREEN).toContain("onChangeText={(v) => setSmsCode(v.replace(/[^0-9]/g, ''))}");
    expect(SCREEN).toContain('maxLength={SMS_CODE_LEN}');
  });
});

// ── ⑶ 기기·서버 사이 어긋남 ──────────────────────────────────────────────────
describe('어긋나면 깨진다', () => {
  it('자릿수 셋은 백엔드 상수에서 왔다 — 화면이 서버보다 좁거나 넓어지면 깨진다', () => {
    expect(BACKEND).toContain('f"{secrets.randbelow(1_000_000):06d}"');
    expect(BACKEND).toContain(`RESET_CODE_TTL_MINUTES = ${RESET_CODE_TTL_MINUTES}`);
    expect(BACKEND).toContain(`MAX_RESET_ATTEMPTS = ${RESET_CODE_MAX_ATTEMPTS}`);
    expect(RESET_CODE_LEN).toBe(6);
  });

  it('PC 형제와 ★글자까지 같다★ — 같은 고객이 두 기기를 번갈아 쓴다', () => {
    expect(PC_RULE).toContain(`export const RESET_CODE_LEN = ${RESET_CODE_LEN}`);
    expect(PC_RULE).toContain('`이메일로 받은 코드 ${RESET_CODE_LEN}자리를 입력해주세요.`');
    expect(RESET_CODE_SHAPE_NOTICE).toBe('이메일로 받은 코드 6자리를 입력해주세요.');
    // 수명 줄도 PC 와 같은 값이다(글자 0건 다름).
    expect(PC_RULE).toContain('`코드는 ${RESET_CODE_TTL_MINUTES}분간 유효합니다. `');
    expect(PC_RULE).toContain('`${RESET_CODE_MAX_ATTEMPTS}회 실패 시 코드를 다시 요청해야 합니다.`');
    expect(RESET_CODE_TTL_NOTE).toBe(
      '코드는 15분간 유효합니다. 5회 실패 시 코드를 다시 요청해야 합니다.',
    );
  });

  it('★이메일 갈래에 시계 잠금은 없다 — 그래서 그 말을 적지 않았다(§178)★', () => {
    // `phone_reset_locked_until` 은 휴대폰 전용이다. 형제 휴대폰 줄은 「잠깁니다」 를
    // 적고 이 줄은 적지 않는다 — 적으면 거짓이 된다.
    expect(RESET_SMS_CODE_TTL_NOTE).toContain('잠깁니다');
    expect(RESET_CODE_TTL_NOTE).not.toContain('잠깁니다');
    expect(RESET_CODE_TTL_NOTE).toContain('다시 요청');
  });

  it('두 갈래가 같은 자릿수를 센다 — 서버가 둘 다 `:06d` 로 낸다', () => {
    expect(RESET_CODE_LEN).toBe(SMS_CODE_LEN);
  });

  it('★비운 회의 글자를 새로 짓지 않았다★ 종전 `RESET_CODE_FAULT` 그대로다', () => {
    expect(RESET_CODE_FAULT).toBe('이메일로 받은 코드를 입력해주세요.');
  });
});
