// 「아이디 찾기」가 **실제로 이어져 있는가**, 그리고 **없는 길을 가리키지 않는가**.
//
// ★왜 소스를 읽는가★ 이 조각이 고친 것은 «판정» 이 아니라 «배선» 이다. 순수 함수가
// 전부 통과해도 화면이 그 함수를 안 부르면 고객에게는 아무 일도 안 일어난다 —
// 정확히 그 상태가 이 회차 전까지의 폰이었다(`TouchableOpacity` 에 `onPress` 0곳).
//
// ★같이 못 박는 것 — 이 안내가 «있는 것만» 가리킨다★ 백엔드 아이디 찾기 라우트는
// 0곳이고, 이 화면이 그쪽을 부르는 자리가 생기면 이 시험이 먼저 깨진다.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  findIdGuide,
  FIND_ID_CONSULT_URL,
  FIND_ID_HEADLINE,
  FIND_ID_RESET_SCREEN_NAME,
} from './findIdGuide';
import { SUPPORT_PHONE } from './accountDeleteNotice';
import { PURCHASE_CONSULT_URL } from './licensePurchaseGuide';
import { RESET_PHONE_TAB_NAME, RESET_EMAIL_NO_MAIL_NOTE } from './passwordResetForm';
import { LOGIN_ID_PLACEHOLDER } from './loginIdInput';

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8');

const LOGIN = read('../../app/login.tsx');
/** 「비밀번호 재설정」 화면 — 아이디를 잊은 고객이 **곧장** 여기로 오는 자리다. */
const RESET = read('../../app/password-reset.tsx');

/** 로그인 화면이 그 흐린 글씨를 **상수로** 그리는가(`app/login.tsx:495`). 날글자면 갈린다. */
const LOGIN_SRC_PLACEHOLDER_USED =
  LOGIN.includes('placeholder={LOGIN_ID_PLACEHOLDER}');

/** `handleFindId` 의 **본문만** 잘라 낸다 — 옆 함수(`handleSnsLogin`)가 섞이면
 *  「서버를 안 부른다」 같은 셈이 거짓으로 깨진다. */
const FIND_ID_BODY = (() => {
  const from = LOGIN.indexOf('const handleFindId');
  const to = LOGIN.indexOf('const handleSnsLogin', from);
  return LOGIN.slice(from, to > from ? to : from + 1200);
})();

describe('배선 — 누르면 무슨 일이 일어난다', () => {
  it('손잡이에 onPress 가 있고, 그것이 이 판정 한 벌을 부른다', () => {
    // ★주석이 아니라 «그려지는 글자» 를 센다★ 이 화면의 주석들이 같은 낱말을
    // 여러 번 적고 있어 첫 `indexOf` 는 손잡이가 아닌 주석을 짚는다.
    const at = LOGIN.indexOf('>아이디 찾기<');
    expect(at).toBeGreaterThan(0);
    const open = LOGIN.lastIndexOf('<TouchableOpacity', at);
    expect(open).toBeGreaterThan(0);
    expect(LOGIN.slice(open, at)).toContain('onPress={handleFindId}');
    // ★글자 그대로 적지 않는다★ `import … from '…'` 을 리터럴로 두면
    // `scripts/check_all.py` 의 import 스사가 그것을 **진짜 import** 로 읽어
    // 「없는 경로」로 빨개진다(`ᵍᵃᵗᵉ-ᶜᵏ¹` 이 적어 둔 거짓 양성 부류다).
    expect(LOGIN).toMatch(/import \{ findIdGuide \}\s+from\s+'\.\.\/src\/lib\/findIdGuide'/);
    expect(LOGIN).toContain('const guide = findIdGuide()');
  });

  it('화면이 if 를 흩어 두지 않는다 — 문구를 손으로 적지 않는다', () => {
    // 제목·줄·창구 이름은 전부 lib 에서 온다. 화면에 같은 글자를 다시 적으면
    // 두 벌이 되어 곧 갈린다(`ᵈʳᵛ-n` 규약).
    expect(LOGIN).not.toContain(FIND_ID_HEADLINE);
    expect(LOGIN).toContain('guide.cta.label');
    expect(LOGIN).toContain('guide.phoneText');
  });

  it('★없는 길을 가리키지 않는다(§178)★ 백엔드 아이디 찾기 라우트는 0곳이다', () => {
    // 이 손잡이는 서버를 한 번도 안 부른다 — 부르는 자리가 생기면 여기가 먼저 깨진다.
    expect(FIND_ID_BODY).not.toContain('api.');
    expect(FIND_ID_BODY).not.toContain('/api/');
    expect(FIND_ID_CONSULT_URL).not.toMatch(/find.?id/i);
  });

  it('못 열린 회를 «열렸다» 고 두지 않는다', () => {
    // Linking 이 거절한 회에 주소를 그대로 보여 준다 — 침묵으로 끝내지 않는다.
    expect(FIND_ID_BODY).toContain('.catch(');
    expect(FIND_ID_BODY).toContain('guide.cta.url');
  });

  it('창을 막지 않는다 — [닫기] 가 있다', () => {
    expect(FIND_ID_BODY).toContain("text: '닫기'");
  });
});

describe('안내 한 벌 — 값을 하나도 지어내지 않는다', () => {
  it('고객센터 번호는 제품의 한 벌 그대로다', () => {
    const g = findIdGuide();
    expect(g.phoneText).toBe(`고객센터 ${SUPPORT_PHONE}`);
    expect(g.telHref).toBe(`tel:${SUPPORT_PHONE}`);
  });

  it('상담 창구는 제품이 이미 쓰는 그 페이지다 — 카테고리만 다르다', () => {
    // 2026-09-25 운영 실측(읽기 전용 GET): `consult.php?cat=other` → 200.
    expect(FIND_ID_CONSULT_URL).toBe(
      'https://alphakai.cafe24.com/consult.php?cat=other',
    );
    const host = (u: string) => u.split('?')[0];
    expect(host(FIND_ID_CONSULT_URL)).toBe(host(PURCHASE_CONSULT_URL));
    // 요금·결제 창구의 글자는 한 글자도 안 바꾼다.
    expect(PURCHASE_CONSULT_URL).toBe(
      'https://alphakai.cafe24.com/consult.php?cat=pricing',
    );
  });

  it('단정하지 않는다(§178) — 아이디를 «찾아 준다» 고 말하지 않는다', () => {
    const g = findIdGuide();
    expect(g.title).toContain('아직 없습니다');
    expect(g.lines.join(' ')).not.toContain('찾아 드립니다');
  });

  // ★셋 → 넷(2026-10-01 · 조각 `ᵈʳᵛ-ʳᶜᵛᵉᵐᵃⁱˡ`)★ 서버가 이메일 로그인을 받게 되어
  // (`eff8c4297`) «지금 실제로 되는 길» 이 하나 늘었다. ⑵ 로 들어왔다.
  it('지금 실제로 되는 넷을 말한다 · 값이 큰 것이 위다', () => {
    const g = findIdGuide();
    expect(g.lines).toHaveLength(4);
    // ⑴ 소셜 — 누를 손잡이가 **이 화면 안에** 있다.
    expect(g.lines[0]).toContain('소셜 로그인');
    for (const p of ['카카오', '네이버', 'Google']) {
      expect(g.lines[0]).toContain(p);
      expect(LOGIN).toContain(p); // 그 단추가 이 화면에 실재한다
    }
    // ⑵ 아이디를 몰라도 되는 길 — 로그인 칸이 이메일도 받는다(`eff8c4297`).
    //    ★단정하지 않는다(§178)★ 무료체험은 이메일이 **선택 항목**이라 «적으셨다면» 이다.
    expect(g.lines[1]).toContain('이메일');
    expect(g.lines[1]).toContain('아이디를 몰라도');
    expect(g.lines[1]).toContain('적으셨다면');
    // 칸에 실제로 그려진 흐린 글씨로 가리킨다(`loginIdInput.LOGIN_ID_PLACEHOLDER`).
    expect(g.lines[1]).toContain(`「${LOGIN_ID_PLACEHOLDER}」`);
    expect(LOGIN_SRC_PLACEHOLDER_USED).toBe(true);
    // ⑶ 비밀번호만 잊은 고객 — 그 화면이 무엇을 요구하는지 적는다.
    //    ★「아이디 입력이 필요합니다」는 더는 사실이 아니다★ 그 칸은 이메일도 받는다
    //    (`c64b6b93e` · `RESET_ID_LABEL`). 지우지 않고 **뒤집는다**.
    expect(g.lines[2]).toContain(FIND_ID_RESET_SCREEN_NAME);
    expect(g.lines[2]).toContain('「아이디 또는 이메일」 입력이 필요합니다');
    expect(g.lines[2]).not.toContain('(아이디 입력이 필요합니다)');
    expect(LOGIN).toContain(FIND_ID_RESET_SCREEN_NAME);
    // ⑷ 사람 — 본인확인이 필요해 앱이 못 한다.
    expect(g.lines[3]).toContain('본인확인');
    expect(g.cta.url).toBe(FIND_ID_CONSULT_URL);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// ★「비밀번호 재설정」 화면 안에도 이 말이 있어야 한다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺³` 의 폰 몫)★
//
// 로그인 화면의 안내를 **읽지 않고 곧장** 이 화면을 연 고객은 대뜸 「아이디」 칸을
// 마주한다(`:305`·`:308`). 그 화면에 `findIdGuide` 가 **0곳**이어서, 안내를 보려면
// 이 화면을 나가 로그인 화면으로 되돌아가야 했다. PC 가 같은 날 같은 모양으로 먼저
// 고쳤다(`alpha-desktop` · `21f991472`).
// ─────────────────────────────────────────────────────────────────────────────

/** 안내 블록 **본문만** 잘라 낸다 — 옆의 요청 핸들러가 섞이면 「서버를 안 부른다」가 거짓으로 깨진다. */
const RESET_FIND_ID_BLOCK = (() => {
  const from = RESET.indexOf("findIdGuide('passwordReset')");
  const to = RESET.indexOf("{method === 'phone' ? (", from);
  return from < 0 ? '' : RESET.slice(from, to > from ? to : from + 1800);
})();

describe('배선 — 재설정 화면 안에서도 읽을 수 있다', () => {
  it('화면이 이 판정 한 벌을 부른다 · 자리는 `passwordReset` 이다', () => {
    expect(RESET).toMatch(/import \{ findIdGuide \}\s+from\s+'\.\.\/src\/lib\/findIdGuide'/);
    expect(RESET).toContain("findIdGuide('passwordReset')");
  });

  it('누를 손잡이가 실재한다 — 접혀 있다가 펼쳐진다', () => {
    const at = RESET.indexOf('>아이디를 잊으셨나요?<');
    expect(at).toBeGreaterThan(0);
    const open = RESET.lastIndexOf('<TouchableOpacity', at);
    expect(RESET.slice(open, at)).toContain('setShowFindId');
    expect(RESET).toContain('const [showFindId, setShowFindId] = useState(false)');
  });

  it('★확인 단계에서는 안 그린다★ 인증번호를 이미 받은 회는 아이디를 아는 회다', () => {
    // 두 갈래 모두 **요청 단계**에서만 선다.
    expect(RESET).toContain(
      "{(method === 'phone' ? phoneStage === 'request' : stage === 'request') && (",
    );
  });

  it('화면이 문구를 손으로 적지 않는다 — 제목·줄은 전부 lib 에서 온다', () => {
    expect(RESET).not.toContain(FIND_ID_HEADLINE);
    expect(RESET).toContain('{guide.title}');
    expect(RESET).toContain('{guide.cta.label}');
    expect(RESET).toContain('{guide.phoneText}');
  });

  it('★없는 길을 가리키지 않는다(§178)★ 이 블록은 서버를 한 번도 안 부른다', () => {
    expect(RESET_FIND_ID_BLOCK.length).toBeGreaterThan(0);
    expect(RESET_FIND_ID_BLOCK).not.toContain('/api/');
    expect(RESET_FIND_ID_BLOCK).not.toContain('await request');
  });

  it('못 열린 회를 «열렸다» 고 두지 않는다 — 주소를 그대로 보여 준다', () => {
    expect(RESET_FIND_ID_BLOCK).toContain('.catch(');
    expect(RESET_FIND_ID_BLOCK).toContain('guide.cta.url');
  });
});

describe('자리에 따라 «가리키는 손잡이» 만 갈린다(`ᵈʳᵛ-n` 규약)', () => {
  it('인자를 안 주면 종전과 한 글자도 같다 — 로그인 화면은 0줄 변경이다', () => {
    const a = findIdGuide();
    const b = findIdGuide('login');
    expect(a).toEqual(b);
    expect(a.lines[0]).toContain('이 화면 아래의 소셜 로그인 버튼');
  });

  it('제목·마지막 줄·창구·번호는 자리와 무관하게 같다', () => {
    const login = findIdGuide('login');
    const reset = findIdGuide('passwordReset');
    expect(reset.title).toBe(login.title);
    expect(reset.lines[3]).toBe(login.lines[3]);
    expect(reset.cta).toEqual(login.cta);
    expect(reset.phoneText).toBe(login.phoneText);
    expect(reset.telHref).toBe(login.telHref);
    expect(reset.lines).toHaveLength(4);
  });

  it('⑴ 소셜 단추는 이 화면에 없다 — 「이 화면 아래」라고 적지 않는다', () => {
    const reset = findIdGuide('passwordReset');
    expect(reset.lines[0]).not.toContain('이 화면 아래');
    // 되돌아갈 손잡이가 이 화면에 실재한다(헤더의 뒤로가기).
    expect(RESET).toContain('onPress={() => router.back()}');
    expect(reset.lines[0]).toContain('로그인 화면으로 돌아가');
    // 소셜 단추 셋의 이름은 로그인 화면에 실재하는 그 글자다.
    for (const provider of ['카카오', '네이버', 'Google']) {
      expect(reset.lines[0]).toContain(provider);
      expect(LOGIN).toContain(provider);
    }
  });

  it('⑶ 제자리를 가리키지 않는다 — 지금 보고 있는 이 화면이 그것이라고 적는다', () => {
    const reset = findIdGuide('passwordReset');
    // ★⑵ 자리에 이메일 줄이 들어와 한 칸씩 밀렸다(`ᵈʳᵛ-ʳᶜᵛᵉᵐᵃⁱˡ`)★
    expect(reset.lines[2]).toContain(FIND_ID_RESET_SCREEN_NAME);
    expect(reset.lines[2]).toContain('지금 보고 계신 이 화면');
    // 「이용해 주세요」는 제자리를 맴돌게 만드는 말이라 이 자리에서는 안 쓴다.
    expect(reset.lines[2]).not.toContain('를 이용해 주세요');
    // 가리키는 탭 이름이 **이 화면에 실재한다**(이모지는 탭에만 붙는다).
    expect(reset.lines[2]).toContain(RESET_PHONE_TAB_NAME);
    expect(RESET).toContain(`📱 ${RESET_PHONE_TAB_NAME}`);
  });

  it('탭 이름 한 벌을 쓴다 — 이메일 갈래 안내의 글자는 한 자도 안 바뀌었다', () => {
    expect(RESET_EMAIL_NO_MAIL_NOTE).toBe(
      '가입 시 이메일을 입력하지 않으셨다면 코드를 받을 수 없습니다 — 위 「휴대폰 본인확인」 탭을 이용해주세요.',
    );
    expect(RESET_EMAIL_NO_MAIL_NOTE).toContain(RESET_PHONE_TAB_NAME);
  });
});
