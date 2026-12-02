/**
 * 주문 결과 알림에 **계좌를 넘기는 폰 화면 둘**이 같은 값을 넘기는지 소스로 못박는다
 * (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ).
 *
 * ★지어낸 문제가 아니다 — 이 결함이 실제로 나 있었다★ 앞 회차(`209effaa6`)가
 * `MOCK_ORDER_CHECK_LEDGER`·`MOCK_STOPPED_ORDER_CHECK_LEDGER` 두 갈래를 만들고
 * 모의투자 화면(`app/mock-trading.tsx`)에 `running` 을 이었는데, **같은 모의 계좌로
 * 주문을 낼 수 있는 주문 화면**(`app/order.tsx`)은 못 셌다. 그 화면의 계좌 고르개
 * (`orderAccountPicker`)는 `is_mock` 계좌를 그대로 담는다 — 즉 같은 계좌·같은
 * 라우트(`POST /api/instances/{id}/order`)인데,
 *   · 모의투자 화면 → 「앱 「계좌 → 체결」 에서 확인해 주세요 …」(도는 회) /
 *                     「… 확인할 곳이 없습니다 … [시작] 한 뒤 …」(멎은 회)
 *   · 주문 화면     → 「미체결·체결 내역에서 확인해 주세요.」
 * 로 갈렸다. 뒤쪽의 「미체결」 은 모의 계좌에서도 **언제나 0건**이라(`Order(PENDING)`
 * 을 만드는 곳이 폰 경로에 0곳 — `pendingOrdersView` 의 실측) 고객은 빈 목록을 보고
 * 「안 나갔구나」로 읽고 한 번 더 낸다.
 *
 * ★왜 소스 대조인가★ 두 파일은 vitest 렌더 대상이 아니다(폰 화면 전부가 그렇다).
 * 문구·가름은 `orderPlaceResult.test.ts` 가 순수 함수로 이미 재고 있다 — 여기서 재는
 * 것은 **화면이 그 한 벌에 필요한 값을 실제로 넘기는가** 하나뿐이고, 그것이 갈라진
 * 자리였다. (`mockResetThrownSource.test.ts` 와 같은 모양이다.)
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';

import {
  ORDER_CHECK_LEDGER,
  MOCK_ORDER_CHECK_LEDGER,
  MOCK_STOPPED_ORDER_CHECK_LEDGER,
  orderCheckLedgerText,
} from './orderPlaceResult';

const APP = join(__dirname, '..', '..', 'app');

/** 주석을 벗긴 소스 — 설명 글이 규칙을 통과시키지 못하게. */
function codeOf(...parts: string[]): string {
  return readFileSync(join(APP, ...parts), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/**
 * `<fn>(` 부터 그 호출이 닫히는 `);` 까지. 두 화면 다 각 함수를 한 번씩만 부른다.
 *
 * ★계좌를 **변수로** 넘기는 화면도 센다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″¹)★ 호출 자리에 객체를
 * 통째로 쓰는 화면(`order.tsx` 의 접수 갈래)과, 한 벌을 위에 두고 이름으로 넘기는
 * 화면(`mock-trading.tsx` — 접수·예외가 **같은 한 벌**을 본다)이 둘 다 있다.
 * 이름으로 넘긴 회는 그 `const <이름> = { … };` 를 찾아 이어 붙인다 — 안 그러면
 * 한 벌로 합친 화면이 **규칙을 통과하지 못해** 합치는 쪽이 벌을 받는다.
 */
function callOf(code: string, fn: string): string {
  const at = code.indexOf(`${fn}(`);
  expect(at, `${fn} 를 부르는 자리`).toBeGreaterThan(-1);
  const end = code.indexOf(');', at);
  expect(end, `${fn} 호출이 닫히는 자리`).toBeGreaterThan(at);
  const call = code.slice(at, end);
  // 호출 자리에 객체가 그대로 있으면 그것으로 끝이다.
  if (call.includes('isMock:')) return call;
  // 없으면 인자로 넘어간 이름의 선언을 찾아 잇는다.
  for (const [name] of call.matchAll(/[A-Za-z_$][\w$]*/g)) {
    const decl = code.indexOf(`const ${name} = {`);
    if (decl < 0) continue;
    const declEnd = code.indexOf('};', decl);
    if (declEnd < 0) continue;
    const body = code.slice(decl, declEnd);
    if (body.includes('isMock:')) return `${call}
${body}`;
  }
  return call;
}

/** `orderPlaceAlert(` 호출 — 접수 갈래. */
function placeAlertCall(code: string): string {
  return callOf(code, 'orderPlaceAlert');
}

const SCREENS: Array<[string, string]> = [
  ['모의투자 화면', codeOf('mock-trading.tsx')],
  ['주문 화면', codeOf('order.tsx')],
];

describe('주문 결과 알림에 계좌를 넘기는 폰 화면 (소스 대조)', () => {
  it('★목록이 헛돌지 않는다★ — 두 화면이 정말 `orderPlaceAlert` 를 부른다', () => {
    // 재는 대상이 사라졌는데 통과하는 일이 없게 먼저 확인한다.
    for (const [name, code] of SCREENS) {
      expect(code, name).toContain('orderPlaceAlert(');
    }
  });

  it('★목록이 헛돌지 않는다★ — 두 화면이 정말 예외 갈래에서도 알림을 짓는다', () => {
    for (const [name, [code, thrownFn]] of SCREEN_THROWN) {
      expect(code, name).toContain(`${thrownFn}(`);
    }
  });

  it('두 화면 다 `isMock` 과 **`running`** 을 함께 넘긴다', () => {
    for (const [name, code] of SCREENS) {
      const call = placeAlertCall(code);
      expect(call, `${name} — isMock`).toContain('isMock:');
      // ★`running` 이 빠지면 모의 갈래 둘이 **둘 다** 안 걸린다★
      expect(call, `${name} — running`).toContain('running:');
      // 값의 근거도 같은 한 벌이어야 한다(`status === 'running'`).
      expect(call, `${name} — running 의 근거`).toContain("status === 'running'");
    }
  });
});

/* ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″¹ (2026-09-19) ─────────────────────────────────────────
 * ★접수 갈래만 재던 자리다 — 그래서 예외 갈래가 두 번 갈렸다★ 위 규칙은
 * `orderPlaceAlert`(=접수된 회)만 봤다. 접수됐는지 **가장 모르는** 예외 갈래는
 * 규칙 밖이었고, 실제로 두 번 갈렸다: 「주문」 탭이 `668e12940` 에서 계좌를 넘기게
 * 됐을 때 모의투자 화면은 `mockOrderThrownText(e)` 로 남아 한 줄도 못 했다.
 * 이제 두 화면의 **예외 갈래도** 같은 값을 넘기는지 소스로 못박는다.
 */
const SCREEN_THROWN: Array<[string, [string, string]]> = [
  ['모의투자 화면', [codeOf('mock-trading.tsx'), 'mockOrderThrownText']],
  ['주문 화면', [codeOf('order.tsx'), 'orderThrownText']],
];

describe('예외로 끝난 회에도 계좌를 넘기는가 (소스 대조)', () => {
  it('두 화면 다 예외 갈래에 `isMock`·`brokerType`·`running` 을 함께 넘긴다', () => {
    for (const [name, [code, thrownFn]] of SCREEN_THROWN) {
      const call = callOf(code, thrownFn);
      expect(call, `${name} — isMock`).toContain('isMock:');
      // ★`brokerType` 이 없으면 한투 모의 국내주식이 «제품 안 엔진» 으로 읽힌다★
      expect(call, `${name} — brokerType`).toContain('brokerType:');
      // ★`running` 이 없으면 도는 회·멎은 회가 둘 다 «모름» 으로 떨어진다★
      expect(call, `${name} — running`).toContain('running:');
      expect(call, `${name} — running 의 근거`).toContain("status === 'running'");
    }
  });

  it('★한쪽만 말하지 않는다★ 알림을 짓는 자리에도 같은 계좌가 간다', () => {
    for (const [name, [code, thrownFn]] of SCREEN_THROWN) {
      const alertFn = thrownFn === 'mockOrderThrownText' ? 'mockOrderErrorAlert' : 'orderErrorAlert';
      const call = callOf(code, alertFn);
      expect(call, `${name} — ${alertFn} 에 계좌`).toContain('isMock:');
    }
  });
});

/**
 * 위 소스 규칙이 «왜» 필요한지를 값으로 남긴다 — `running` 을 빼면 무엇이 되는가.
 * (규칙만 있으면 다음 회차가 「그냥 스타일이겠지」 하고 지운다.)
 */
describe('`running` 을 빼면 어디를 가리키나', () => {
  const mock = { assetClass: 'stock', isMock: true } as const;

  it('안 넘기면 **0건인 「미체결」** 을 가리킨다 — 고치려던 바로 그 문장이다', () => {
    expect(orderCheckLedgerText(mock)).toBe(ORDER_CHECK_LEDGER);
    expect(orderCheckLedgerText(mock)).toContain('미체결');
  });

  it('도는 회를 넘기면 실제로 뜨는 곳(「계좌 → 체결」)을 가리킨다', () => {
    expect(orderCheckLedgerText({ ...mock, running: true })).toBe(MOCK_ORDER_CHECK_LEDGER);
  });

  it('멎은 회를 넘기면 «이 앱에 확인할 곳이 없다» 고 말한다', () => {
    expect(orderCheckLedgerText({ ...mock, running: false })).toBe(
      MOCK_STOPPED_ORDER_CHECK_LEDGER,
    );
  });
});
