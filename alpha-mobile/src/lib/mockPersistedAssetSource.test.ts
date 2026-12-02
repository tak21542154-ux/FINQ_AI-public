/**
 * 폰 계좌 카드가 «마지막으로 잰» 모의 평가금액을 **실제로 지나는지** 소스로 못박는다
 * (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵃ).
 *
 * ★지어낸 문제가 아니다 — 이 결함이 실제로 났다★ PC 가 이 값을 읽게 된 뒤
 * (`547178fef`) 폰은 **넉 달치 연습 결과를 「평가 0」으로** 그대로 두고 있었다.
 * 같은 계좌를 두 앱으로 보는 고객이 한쪽에서는 금액을, 한쪽에서는 0 을 봤다.
 *
 * ★왜 소스 대조인가★ 판정과 문구는 `mockPersistedAsset.test.ts` 가 순수 함수로
 * 이미 재고 있다. 여기서 재는 것은 **store 와 화면이 그 한 벌을 지나는가** 하나뿐이다
 * — 갈라지는 자리가 늘 거기였다(화면이 제 문장을 따로 짓거나, 배선만 빠지거나).
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';

const ROOT = join(__dirname, '..', '..');

/** 주석을 벗긴 소스 — 설명 글이 규칙을 통과시키지 못하게. */
function codeOf(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

const STORE = codeOf('src', 'store', 'instances.tsx');
const CARD = codeOf('app', '(tabs)', 'instances.tsx');

describe('멎은 모의 계좌의 평가금액 (소스 대조)', () => {
  it('★목록이 헛돌지 않는다★ — store 가 정말 서버 목록을 합치고, 카드가 정말 「평가」를 그린다', () => {
    // 재는 대상이 사라졌는데 통과하는 일이 없게 먼저 확인한다.
    expect(STORE).toContain("case 'SET_INSTANCES'");
    expect(CARD).toContain('label="평가"');
  });

  it('store 가 `mockCardAsset` 한 벌을 지난다 — 배선이 빠지면 카드는 다시 0 이다', () => {
    expect(STORE).toContain('mockCardAsset(');
  });

  it('그 값은 `asset` 에 섞이지 않는다 — 합계·자산군 배분은 한 글자도 안 바뀐다', () => {
    // `asset` 은 종전 그대로 «받은 스냅샷» 만 담는다. 여기에 옛 봉을 넣으면
    // 화면 맨 위 「총 평가금액」이 말없이 낡은 값을 더한다(§178).
    expect(STORE).toContain('asset: existing?.asset ?? 0');
    expect(STORE).toMatch(/mockAsset: persisted\?\.totalAsset/);
  });

  it('잰 값이 오면 옛 봉을 거둔다 — 지금 값 옆에 옛 시각이 남지 않는다', () => {
    expect(STORE).toMatch(/mockAssetAsOf: snap\.asset != null \? undefined/);
  });

  it('카드가 그 금액을 그린다', () => {
    expect(CARD).toContain('inst.mockAsset');
  });

  it('카드가 「지금 값이 아님」을 PC 와 같은 한 벌로 말한다', () => {
    expect(CARD).toContain('mockPersistedAssetNote(');
  });

  it('화면이 그 문장을 직접 짓지 않는다 — 두 앱이 다른 말을 하게 되는 자리다', () => {
    expect(CARD).not.toContain('마지막으로 잰');
    expect(CARD).not.toContain('지금 값이 아닙니다');
  });
});
