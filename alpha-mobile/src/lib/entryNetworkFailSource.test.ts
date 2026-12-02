/**
 * 고객이 **제품에 처음 닿는 폰 화면 둘**(로그인·가입)이 「닿지 못했다」를 제품 전체와
 * 같은 한 벌로 말하는지 소스로 못박는다 (2026-09-20, 조각 ᵈʳᵛ-g).
 *
 * ★지어낸 문제가 아니다 — 이 결함이 실제로 나 있었다★ `apiErrorText.NETWORK_FAIL_REASON`
 * 의 머리말이 **왜** 그 문장이 그렇게 생겼는지를 적어 두었다 — 「닿지 못한 이유를 런타임은
 * 구분해 주지 않는다. 「네트워크를 확인하세요」라고만 하면 서버가 죽은 날 고객이 자기
 * 데이터·와이파이만 붙잡는다」. 그런데 그 한 벌을 **안 타고 문장을 손수 베껴 둔** 자리가
 * 하필 로그인(`app/login.tsx`)과 가입(`app/signup.tsx`)이었다:
 *   「서버에 연결할 수 없습니다. **네트워크 상태를 확인한 뒤 다시 시도하세요.**」
 * PC 는 같은 병을 2026-09-20(조각 ᵈʳᵛ-d · `9e8dfc84b`)에 고쳤고, 폰 사본만 남아 있었다.
 *
 * ★왜 소스 대조인가★ 두 파일은 vitest 렌더 대상이 아니다(폰 화면 전부가 그렇다).
 * 문장 자체는 `apiErrorText.test.ts` 가 순수 함수로 이미 재고 있다 — 여기서 재는 것은
 * **화면이 그 한 벌을 실제로 쓰는가** 하나뿐이고, 그것이 갈라진 자리였다.
 * (`orderLedgerAccountSource.test.ts` 와 같은 모양이다.)
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';

import { apiErrorText, NETWORK_FAIL_TEXT, NETWORK_FAIL_REASON } from './apiErrorText';
import { loginFailNote } from './loginFailNote';

const APP = join(__dirname, '..', '..', 'app');

/** 주석을 벗긴 소스 — 설명 글이 규칙을 통과시키지 못하게. */
function codeOf(file: string): string {
  return readFileSync(join(APP, file), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

const SCREENS: Array<[string, string]> = [
  ['로그인 화면', 'login.tsx'],
  ['가입 화면', 'signup.tsx'],
];

/**
 * ★이 시험이 재는 것은 「화면이 그 한 벌을 **쓰는가**」이지 「어느 이름으로 쓰는가」가
 * 아니다(2026-09-24, 조각 ᵍᵃᵗᵉ-ᵉⁿᵗʳʸ¹)★
 *
 * 종전 이 자리는 `NETWORK_FAIL_TEXT` **글자 자체**를 두 화면에서 찾았다. 그런데
 * `1a8521965`(「DB 가 죽은 날, 폰 로그인 화면은 아무 말도 안 했다」)가 로그인 화면을
 * `loginFailNote`/`apiErrorText` 로 옮기자 — 고객이 읽는 문장은 **한 글자도 안 바뀌었는데**
 * 이 시험만 빨개졌다. 그 뒤로 폰 레인의 검증 게이트가 계속 빨갰다.
 *
 * ★그렇다고 「이 셋 중 하나를 import 하면 통과」로 굳히지 않는다★ 그러면 그 운반자가
 * 언젠가 다른 문장을 돌려주게 된 날 시험은 초록인 채로 거짓이 된다. 그래서 아래는
 * **운반자를 실제로 돌려 본다** — 닿지 못한 회의 오류를 넣어 돌아온 문장이
 * `NETWORK_FAIL_TEXT` 와 같은지 여기서 확인하고, 그 확인을 통과한 운반자만 «한 벌을
 * 쓰는 것»으로 센다.
 */
const REACH_FAIL = new Error('Network request failed');

/** 닿지 못한 회에 **그 한 벌을 돌려주는** 운반자들. 셋 다 아래에서 실제로 돌려 본다. */
const CARRIERS: Array<{ name: string; from: string; says: () => string }> = [
  { name: 'NETWORK_FAIL_TEXT', from: 'apiErrorText', says: () => NETWORK_FAIL_TEXT },
  { name: 'apiErrorText', from: 'apiErrorText', says: () => apiErrorText(REACH_FAIL, '알 수 없는 오류') },
  { name: 'loginFailNote', from: 'loginFailNote', says: () => loginFailNote(REACH_FAIL).body },
];

function importsCarrier(code: string, c: { name: string; from: string }): boolean {
  const imported = new RegExp(
    String.raw`import\s*\{[^}]*\b` + c.name + String.raw`\b[^}]*\}\s*from\s*'[^']*lib/` + c.from + "'",
  ).test(code);
  // import 만 해 두고 안 쓰는 회를 통과시키지 않는다 — 이름이 본문에도 서야 한다.
  const used = new RegExp(
    String.raw`\b` + c.name + String.raw`\b[\s\S]*\b` + c.name + String.raw`\b`,
  ).test(code);
  return imported && used;
}

describe('제품에 처음 닿는 화면이 «닿지 못했다» 를 한 벌로 말하는가 (소스 대조)', () => {
  it('★운반자 셋이 정말로 같은 한 벌을 돌려준다 — 그래야 아래 대조가 참이다★', () => {
    for (const c of CARRIERS) {
      expect(c.says(), `${c.name}`).toBe(NETWORK_FAIL_TEXT);
    }
  });

  it('두 화면 다 그 한 벌을 돌려주는 운반자를 import 해서 쓴다', () => {
    for (const [name, file] of SCREENS) {
      const code = codeOf(file);
      const used = CARRIERS.filter((c) => importsCarrier(code, c)).map((c) => c.name);
      expect(used, `${name} — 한 벌을 쓰는 자리가 0곳이다`).not.toHaveLength(0);
    }
  });

  it('★고객 탓으로 단정하던 옛 문장이 두 화면에 한 조각도 남아 있지 않다★', () => {
    for (const [name, file] of SCREENS) {
      // 상수를 되돌려 베끼면 이 줄이 실패한다.
      expect(codeOf(file), `${name}`).not.toContain('네트워크 상태를 확인');
    }
  });

  it('한 벌 자체가 고객 탓으로 단정하지 않는다 — 두 원인을 나란히 둔다', () => {
    expect(NETWORK_FAIL_TEXT.startsWith(NETWORK_FAIL_REASON)).toBe(true);
    expect(NETWORK_FAIL_TEXT).not.toContain('네트워크 상태를 확인');
    expect(NETWORK_FAIL_REASON).toContain('인터넷 연결이 끊겼거나');
    expect(NETWORK_FAIL_REASON).toContain('서버가 잠시 내려가 있습니다');
  });
});

/**
 * ★누르기 전에 말하는가 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁵¹⑵)★
 *
 * 위 둘은 **누른 뒤**의 말이다. 운영 DB 가 죽어 있던 회(2026-09-22 16:00~ · Neon
 * 쿼터 초과)에 고객이 버린 것은 그 앞이었다 — 가입 화면은 이름·아이디·휴대폰·
 * 비밀번호·약관을 **다 채우게 한 뒤에야** 실패를 말했다. 로그인 화면은 앞 조각이
 * 줄을 세웠고(`ᵈʳᵛ-h⁴ᵐ⁵¹⑴`) 가입 화면만 남아 있었다 — 「한쪽이 이미 고친 자국」 부류다.
 *
 * 여기서 재는 것은 **두 화면 다 누르기 전에 서버에 묻고, 그 답을 그릴 자리를
 * 두는가** 하나다. 판정 자체(`backendReadyVerdict`)는 `backendReadyNote.test.ts`
 * 가 이미 못 박는다 — 같은 규칙을 두 벌로 두지 않는다.
 */
describe('제품에 처음 닿는 화면이 «누르기 전에» 서버 상태를 묻는가 (소스 대조)', () => {
  it('두 화면 다 `checkBackendReady` 로 묻고 `backendReadyNote` 로 그린다', () => {
    for (const [name, file] of SCREENS) {
      const code = codeOf(file);
      expect(code, `${name} — 묻는 자리`).toContain('checkBackendReady(');
      expect(code, `${name} — 그리는 자리`).toContain('backendReadyNote(');
    }
  });

  it('★문구를 손수 베끼지 않는다 — 본문은 `backendReadyNote` 한 벌이다★', () => {
    for (const [name, file] of SCREENS) {
      // 상수를 화면에 되돌려 베끼면 이 줄이 실패한다.
      expect(codeOf(file), `${name}`).not.toContain('서버가 데이터베이스 작업을 끝내지 못했습니다');
    }
  });
});
