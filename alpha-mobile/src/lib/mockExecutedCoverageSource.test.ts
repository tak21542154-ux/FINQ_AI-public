/**
 * 「최근 체결」을 그리는 폰 화면 **둘**이 서버의 `X-Executed-Unreachable` 을 정말
 * 손에 쥐는지 소스로 못박는다 (2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³ᵃ¹).
 *
 * ★지어낸 문제가 아니다 — 이 결함이 실제로 나 있었다★ 앞 회차(`336e58727`·`ᵍ³`)가
 * 백엔드에 그 헤더를 실었고 계좌 탭(`app/(tabs)/account.tsx`)만 그것을 읽었다.
 * 같은 라우트를 부르는 모의투자 화면(`app/mock-trading.tsx`)은 **보유 헤더만 쥐고**
 * (`setHoldingsHeaders(hold.headers)`) 체결 헤더는 버렸다 — 그래서 서버가 계좌를
 * 물어보지도 못한 회에 「최근 체결 (0)」 아래에 「체결 없음」이라고 **단정**했다(§178).
 *
 * ★왜 소스 대조인가★ 두 파일은 vitest 렌더 대상이 아니다(폰 화면 전부가 그렇다).
 * 판정·문장은 `executedCoverage.test.ts` 가 순수 함수로 이미 재고 있다 — 여기서 재는
 * 것은 **화면이 그 한 벌에 넘길 값을 실제로 손에 쥐는가** 하나뿐이고, 그것이 갈라진
 * 자리였다. (`orderLedgerAccountSource.test.ts` 와 같은 모양이다.)
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';

import { EXECUTED_UNREACHABLE_HEADER } from './executedCoverage';

const APP = join(__dirname, '..', '..', 'app');

/** 주석을 벗긴 소스 — 설명 글이 규칙을 통과시키지 못하게. */
function codeOf(...parts: string[]): string {
  return readFileSync(join(APP, ...parts), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

const SCREENS: Array<[string, string]> = [
  ['계좌 탭', codeOf('(tabs)', 'account.tsx')],
  ['모의투자 화면', codeOf('mock-trading.tsx')],
];

describe('「최근 체결」 표의 «전부인가» 판정 (소스 대조)', () => {
  it('★목록이 헛돌지 않는다★ — 두 화면이 정말 체결 목록을 부른다', () => {
    // 재는 대상이 사라졌는데 통과하는 일이 없게 먼저 확인한다.
    for (const [name, code] of SCREENS) {
      expect(code, name).toContain('getExecuted()');
    }
  });

  it('두 화면 다 `executedCoverageNote` 한 벌을 부른다 — 문장을 새로 짓지 않는다', () => {
    for (const [name, code] of SCREENS) {
      expect(code, name).toContain('executedCoverageNote(');
    }
  });

  it('★헤더를 손에 쥔다★ — 체결 응답의 `headers` 를 담는 자리가 있다', () => {
    for (const [name, code] of SCREENS) {
      expect(code, name).toMatch(/setExecutedHeaders\(/);
    }
  });

  it('헤더 이름을 화면이 다시 적지 않는다 — 한 벌(`executedCoverage`)만 안다', () => {
    for (const [name, code] of SCREENS) {
      expect(code, name).not.toContain(EXECUTED_UNREACHABLE_HEADER);
    }
  });

  it('★0건인 회의 「체결 없음」을 이 사유가 대신한다★ — 모의투자 화면', () => {
    const code = codeOf('mock-trading.tsx');
    // `mockTradingSection` 의 체결 갈래가 `unknownEmptyNote` 를 넘기는지.
    const at = code.indexOf("emptyLabel: '체결 없음'");
    expect(at, '체결 카드의 `mockTradingSection` 호출').toBeGreaterThan(-1);
    const near = code.slice(at, at + 400);
    expect(near).toContain('unknownEmptyNote: executedCoverage');
  });
});
