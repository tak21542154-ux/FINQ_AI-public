/**
 * ★모의투자 매매 화면이 ⟪호가 단위⟫ 를 한 글자도 말하지 않았다 (조각 `ᵈʳᵛ-ᵐᵏᵗᵏⁿᵒᵗᵉ`)★
 *
 * ★무엇을 세었나 — 전부 소스·엔진이다(2026-10-16 · 추측 0건)★
 * ⑴ 폰에서 `api.placeInstanceOrder` 를 부르는 ⟪화면⟫ 은 ★둘★ 이다 —
 *   `app/order.tsx`(실계좌) · `app/mock-trading.tsx`(모의). 같은 라우트
 *   (`/api/instances/{id}/order`)를 쓴다(그 화면 제 주석이 적어 두었다).
 * ⑵ 그런데 앞 조각들이 세운 ⟪수량·가격 칸 한 벌⟫(`orderNumberField`)을 부르는 화면은
 *   ★첫째 하나★ 였다. 둘째는 `onChangeText={setPrice}`·`{setQty}` 날것이고
 *   호가 단위 줄이 ⟪0곳⟫ 이었다.
 * ⑶ ★이 화면은 국내주식 전용이고 늘 지정가다★ `splitMockTradingScope` 가
 *   `MOCK_TRADING_ASSET_CLASS='stock'` 만 담고, 주문 본문은 `order_type: 'limit'`
 *   하드코딩이다 ⇒ `krxTick` 표가 ★그대로★ 맞는다(새 표 0개).
 * ⑷ ★그래서 고객이 무엇을 잃었나 — 읽기 불편이 아니다★ 국내주식 지정가가 호가 단위에
 *   어긋나면 증권사가 ⟪반려⟫ 한다(`hantu_broker.py:341` — 2026-07 실주문에서 겪었다).
 *   그런데 ★모의 체결 엔진은 그 값을 몰래 호가에 맞춘다★
 *   (`app/engine/paper_fill.py:81 round_to_tick` — 매수 내림·매도 올림) ⇒ 70,010원을
 *   넣은 고객은 70,000원으로 체결된 결과만 보고 ⟪그 값이 실전에서 반려된다⟫ 는 사실을
 *   영영 못 듣는다. 모의가 실전보다 관대해지는 자리를 `mock_broker.py` 머리말이
 *   금하고 있다(「모의가 실전보다 관대해져, 체험에서 배운 것이 실전에서 통하지 않는다」).
 *
 * 이 파일은 ⟪새 판정·새 문장을 짓지 않았다⟫ 는 것과 ⟪배선이 실제로 붙었다⟫ 를 못 박는다.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  sanitizeQtyInput,
  sanitizePriceInput,
  priceTickHint,
  priceOffTickWarning,
} from './orderNumberField';
import { MOCK_TRADING_ASSET_CLASS } from './mockTradingScope';

const SCREEN = ['app', 'mock-trading.tsx'].join('/');
const REAL_SCREEN = ['app', 'order.tsx'].join('/');

function src(rel: string): string {
  const p = resolve(__dirname, '../..', rel);
  if (!existsSync(p)) throw new Error(`소스를 못 찾았다: ${p}`);
  return readFileSync(p, 'utf8');
}

describe('★두 화면이 같은 라우트를 쓴다 — 한 벌을 한쪽만 부르면 갈린다★', () => {
  it('`placeInstanceOrder` 를 부르는 화면이 둘이고, 둘 다 `orderNumberField` 를 부른다', () => {
    for (const rel of [SCREEN, REAL_SCREEN]) {
      const code = src(rel);
      expect(code, `${rel} 이 그 라우트를 안 부른다`).toContain('placeInstanceOrder');
      expect(code, `${rel} 이 한 벌을 안 부른다`).toContain('orderNumberField');
    }
  });

  it('이 화면은 ⟪국내주식 전용⟫ 이고 ⟪늘 지정가⟫ 다 — `krxTick` 표가 그대로 맞는 근거', () => {
    expect(MOCK_TRADING_ASSET_CLASS).toBe('stock');
    const code = src(SCREEN);
    expect(code).toContain('splitMockTradingScope');
    expect(code).toContain("order_type: 'limit'");
    // 시장가 갈래가 0곳이므로 `isMarket` 은 상수 `false` 다 — 지어낸 값이 아니다.
    expect(code).toContain('priceTickHint(price, false)');
    expect(code).toContain('priceOffTickWarning(price, false)');
  });
});

describe('★칸이 담는 글자를 거른다 — 날것 `setPrice`·`setQty` 가 0곳이다★', () => {
  it('두 칸 모두 한 벌을 거쳐서만 담긴다', () => {
    const code = src(SCREEN);
    expect(code).toContain('onChangeText={(t) => setPrice(sanitizePriceInput(t))}');
    expect(code).toContain('onChangeText={(t) => setQty(sanitizeQtyInput(t))}');
    expect(code).not.toContain('onChangeText={setPrice}');
    expect(code).not.toContain('onChangeText={setQty}');
  });

  it('종전에 통과하던 글자가 ⟪칸에서부터⟫ 걸러진다 — 서버 왕복이 사라진다', () => {
    // ⑴ 쉼표를 넣은 값 — 종전에는 그대로 담겨 `Number('70,010')` 이 `NaN` 이었고
    //   화면은 「주문금액: 0원」 만 서고 왜 0인지 0글자였다(앞문 `!p` 가 막긴 했으나
    //   「가격을 입력하세요」 라고 해서, ★쳐 넣은 고객에게 안 쳤다고 말했다★).
    expect(sanitizePriceInput('70,010')).toBe('70010');
    // ⑵ 음수 수량 — 종전에는 앞문(`!q`)을 ★통과★ 해서 라우트의 영문 코드 문장
    //   (`quantity > 0` · `instances.py:978`)을 그대로 받았다. 이제 칸에서 걸러진다.
    expect(sanitizeQtyInput('-5')).toBe('5');
    // ⑶ ★빈 칸은 그대로 둔다★ 안 고른 값을 0 으로 지어내지 않는다(§178).
    expect(sanitizeQtyInput('')).toBe('');
    expect(sanitizePriceInput('')).toBe('');
  });

  it('★소수 수량은 ⟪점이 안 눌리는 것⟫ 으로 끝난다 — 실계좌 화면과 같은 계약이다★', () => {
    // 이 한 벌은 수량 칸에서 `.` 을 ⟪글자로 받지 않는다⟫. 그래서 「1」 → 「.」 → 「5」 를
    // 치면 칸에 ★보이는 값이 `15`★ 이고, 보내는 값도 그 `15` 다 — ⟪칸에 보이는 것과
    // 보내는 것이 같다⟫ 는 계약이 유지된다(실계좌 `app/order.tsx` 가 2026-09-05 부터
    // 같은 한 벌로 그렇게 굴고 있다 · 새 규칙 0개).
    // ★«1.5 를 15 로 바꿔 준다» 고 적지 않는다(§178)★ 점이 눌리지 않는 것이지
    // 값을 고쳐 주는 것이 아니다 — 고객은 칸에서 그 사실을 바로 본다.
    expect(sanitizeQtyInput('1.5')).toBe('15');
    expect(sanitizeQtyInput('1')).toBe('1');
    // 종전 날것 경로는 `'1.5'` 를 그대로 실어 서버까지 갔고, `paper_account.place_order`
    // 가 「주 단위로만 주문할 수 있습니다」 로 ★왕복 뒤에★ 거절했다.
    expect(Number('1.5')).toBe(1.5);
  });
});

describe('★호가 줄이 실제로 설 값으로 센다 — 이 화면 빠른선택 종목의 가격대다★', () => {
  // 삼성전자대(70,000원대) 호가 단위는 100원 · SK하이닉스대(200,000원 이상)는 1,000원.
  it('호가 단위 줄이 가격대마다 다른 값을 적는다', () => {
    expect(priceTickHint('70000', false)).toBe('이 가격대의 호가 단위: 100원');
    expect(priceTickHint('1500', false)).toBe('이 가격대의 호가 단위: 1원');
    // 빈 칸에서는 아무 말도 하지 않는다 — 없는 가격대를 지어내지 않는다.
    expect(priceTickHint('', false)).toBeNull();
  });

  it('★모의 엔진이 몰래 맞추는 그 값에 경고가 선다★ 70,010원 — 가까운 호가를 둘 다 적는다', () => {
    const w = priceOffTickWarning('70010', false);
    expect(w).not.toBeNull();
    expect(w).toContain('70,010원');
    expect(w).toContain('70,000원');
    expect(w).toContain('70,100원');
    expect(w).toContain('증권사에서 반려될 수 있습니다');
    // 호가에 맞는 값에는 아무 말도 하지 않는다(없는 문제를 만들지 않는다).
    expect(priceOffTickWarning('70000', false)).toBeNull();
  });
});
