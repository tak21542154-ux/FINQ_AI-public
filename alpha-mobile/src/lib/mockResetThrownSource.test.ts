/**
 * 모의투자 계좌 «되돌리기» 를 부르는 폰 화면이 **둘 다** 같은 가름을 지나는지
 * 소스로 못박는다 (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ).
 *
 * ★지어낸 문제가 아니다 — 이 결함이 실제로 났다★ 앞 회차(`37ef4a8e6`)가
 * `mockResetThrownAlert` 를 만들고 모의투자 화면(`app/mock-trading.tsx`)에 이었는데,
 * **같은 되돌리기를 부르는 인스턴스 탭**(`app/(tabs)/instances.tsx`)은 못 셌다.
 * 그래서 한쪽 화면은 「초기화 결과 / 서버에 연결하지 못했습니다 …」로 정직해졌고,
 * 다른 쪽은 그대로 「초기화 실패 / 모의투자 계좌를 초기화하지 못했습니다.」로
 * **단정**했다 — 같은 한 번의 통신 끊김에 두 화면이 서로 다른 말을 했다.
 *
 * ★왜 소스 대조인가★ 두 파일은 vitest 렌더 대상이 아니다(폰 화면 전부가 그렇다).
 * 문구·가름은 `mockResetThrown.test.ts` 가 순수 함수로 이미 재고 있다 — 여기서 재는
 * 것은 **화면이 그 한 벌을 실제로 지나는가** 하나뿐이고, 그것이 갈라진 자리였다.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';
import { MOCK_RESET_WHERE, type MockResetWhere } from './mockResetVerdict';

const APP = join(__dirname, '..', '..', 'app');

/** 주석을 벗긴 소스 — 설명 글이 규칙을 통과시키지 못하게. */
function codeOf(...parts: string[]): string {
  return readFileSync(join(APP, ...parts), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/** 결과를 안 보고 부르는 다시 읽기 — `load();` · `await refresh();` 꼴. */
const BARE_REREAD = /(?:^\s+|\)\s*)(await )?(load|refresh)\(\);\s*$/m;

const SCREENS: Array<[string, string]> = [
  ['모의투자 화면', codeOf('mock-trading.tsx')],
  ['인스턴스 탭', codeOf('(tabs)', 'instances.tsx')],
];

/**
 * 각 화면이 고를 «어디를 보나» 와, 그 말이 부르는 **칸 이름이 그 화면에 실제로
 * 서 있는지** (2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″¹ᵃ).
 *
 * ★이것이 그 결함이었다★ 종전 한 벌은 두 화면에 똑같이 「목록을 새로고침해 잔고를
 * 확인해 주세요」 라고 했다 — 모의투자 화면에는 「목록」이 없고, 인스턴스 탭 카드가
 * 쓰는 이름은 「잔고」가 아니라 「평가」다. 문구만 고치면 화면이 바뀐 날 다시
 * 어긋나므로, **문구가 부르는 이름이 그 화면 소스에 있는지** 를 여기서 잰다.
 */
const PLACES: Array<[string, MockResetWhere, string, string]> = [
  ['모의투자 화면', 'mockTrading', codeOf('mock-trading.tsx'), '총자산'],
  ['인스턴스 탭', 'instanceList', codeOf('(tabs)', 'instances.tsx'), '평가'],
];

describe('되돌리기를 부르는 폰 화면 (소스 대조)', () => {
  it('★목록이 헛돌지 않는다★ — 두 화면이 정말 `resetMockState` 를 부른다', () => {
    // 이 자가 재는 대상이 사라졌는데 통과하는 일이 없게 먼저 확인한다.
    for (const [name, code] of SCREENS) {
      expect(code, name).toContain('resetMockState(');
    }
  });

  it.each(SCREENS)('%s — 예외 갈래가 `mockResetThrownAlert` 한 벌을 지난다', (_n, code) => {
    expect(code).toContain('mockResetThrownAlert(');
  });

  it.each(SCREENS)('%s — 화면이 「초기화 실패」를 직접 짓지 않는다', (_n, code) => {
    // 제목은 `MOCK_RESET_TITLE_ERROR` 가 정한다 — 서버가 **사유를 준 회에만** 붙는다.
    // 화면이 직접 적으면 「모르는 회」에도 그 말이 붙는다(그것이 이 결함이었다).
    expect(code).not.toContain("'초기화 실패'");
    expect(code).not.toContain('초기화하지 못했습니다');
  });

  it.each(SCREENS)('%s — 모르는 회에는 화면을 다시 읽는다', (_n, code) => {
    // 낡은 잔고·평가가 남아 있으면 그것이 곧 「안 되돌아갔다」는 두 번째 거짓말이다.
    // 아는 회(서버가 사유를 준 회)에만 다시 읽기를 건너뛴다.
    expect(code).toMatch(/if \(\w+\.known\) \{/);
  });

  /**
   * ★다시 읽기를 «기다리고», 읽었는지를 알림에 넘긴다 (2026-09-20, 조각
   * cpn-b6a4y2a''1a2)★ 모의투자 화면은 `load()` 를 기다리지 않았고, 인스턴스 탭은
   * 기다리기는 했으나 **실패를 몰랐다** — 둘 다 낡았을 수 있는 칸을 가리켰다.
   */
  it.each(SCREENS)('%s — 다시 읽기를 기다려 그 결과를 문구로 넘긴다', (_n, code) => {
    expect(code).toMatch(/\(await (load|refresh)\(\)\) \? 'ok' : 'failed'/);
  });

  it.each(SCREENS)('%s — 기다리지 않는 다시 읽기가 되돌리기 갈래에 남아 있지 않다', (_n, code) => {
    // `load();` 처럼 결과를 안 보는 꼴이 이 갈래에 다시 생기면 알림은 또
    // 「읽었다」고 단정하게 된다.
    const reset = code.slice(code.indexOf('resetMockState('));
    const upto = reset.slice(0, reset.indexOf('Alert.alert(v.title'));
    expect(upto).not.toMatch(BARE_REREAD);
  });
});

describe('되돌리기 «모름» 이 가리키는 칸 (소스 대조)', () => {
  it.each(PLACES)('%s — 자기 화면의 자리를 넘긴다', (_n, where, code) => {
    expect(code).toContain(`'${where}'`);
  });

  it('두 화면이 같은 자리를 넘기지 않는다', () => {
    // 한쪽을 베끼면 없는 칸을 가리키는 옛 결함으로 그대로 돌아간다.
    const keys = PLACES.map(([, where]) => where);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(PLACES)('%s — 문구가 부르는 칸이 그 화면에 실제로 있다', (_n, where, code, label) => {
    expect(MOCK_RESET_WHERE[where]).toContain(label);
    expect(code).toContain(label);
  });

  it.each(PLACES)('%s — 그 화면에 없는 이름을 부르지 않는다', (_n, where, code) => {
    // 모의투자 화면에는 목록이 없고, 인스턴스 카드에는 「잔고」라는 이름이 없다.
    const said = MOCK_RESET_WHERE[where];
    for (const word of ['목록', '잔고', '평가', '총자산']) {
      if (said.includes(word)) expect(code, word).toContain(word);
    }
  });
});

/**
 * ★«모름» 갈래가 짚는 칸이 채워지는지 — 두 화면이 **둘 다** 계좌 상태를 넘기는가
 * (2026-09-25, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹)★
 *
 * 그 칸(「평가」·「총자산」)을 채우는 곳은 백엔드 스냅샷 하나뿐이고 그 엔진은
 * `status IN ('running','paused')` 만 돈다(`instance_sync_engine.py:620`).
 * 판정은 `mockResetVerdict.test.ts` 가 순수 함수로 재고 있다 — 여기서 재는 것은
 * **화면이 그 상태를 실제로 넘기는가** 하나뿐이다. 한 화면만 이으면 같은 멈춘
 * 계좌가 인스턴스 탭에서는 되는 길을 듣고 모의투자 화면에서는 못 듣는다.
 */
describe('되돌리기 «모름» 갈래 — 두 화면이 계좌 상태를 넘긴다', () => {
  for (const [name, code] of SCREENS) {
    it(`${name} — mockResetVerdict·mockResetThrownAlert 를 상태 없이 부르지 않는다`, () => {
      const calls = code.match(/mockReset(?:Verdict|ThrownAlert)\([^)]*\)/g) ?? [];
      expect(calls.length).toBeGreaterThan(0);
      for (const c of calls) expect(c).toMatch(/isRunning\s*\)/);
    });
  }
});
