import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ORDER_TITLE_NOT_SENT,
  ORDER_NO_ACTIVE_ACCOUNT_REASON,
  orderNotSentNoAccountAlert,
} from './orderPlaceResult';
import { ORDER_NO_ACCOUNT_REASON, STOCK_ACCOUNT_CREATE_WHERE } from './phoneOrderAccount';
import { orderBlockReason, type OrderTarget } from './phoneOrderTarget';

/**
 * ★확인창을 다 밟았는데 보낼 계좌가 없어진 회(조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹³⁾)★
 *
 * `app/order.tsx` 의 `submitOrder` 마지막 문은
 * `Alert.alert('인스턴스 없음', '계좌를 먼저 선택하세요.')` 였다 — 고객이 **매수
 * 확인창에서 [확인] 을 누른 뒤**에 읽는 말인데 «주문이 나갔는가» 를 한 글자도 안
 * 말했고(§178 · 한 번 더 누르면 이중주문이다), 계좌가 0개가 된 회에는 고를 것이
 * 없는데 고르라고 하면서 갈 곳도 안 짚었다.
 */
const SCREEN = resolve(__dirname, '../../app/order.tsx');

function screen(): string {
  if (!existsSync(SCREEN)) throw new Error(`화면 소스를 못 찾았다: ${SCREEN}`);
  return readFileSync(SCREEN, 'utf8');
}

describe('보낼 계좌가 없어진 회 — 먼저 «안 나갔다» 를 말한다', () => {
  it('계좌가 0개면 만들러 갈 곳을 짚는다', () => {
    const a = orderNotSentNoAccountAlert(false);
    expect(a.title).toBe(ORDER_TITLE_NOT_SENT);
    expect(a.body).toBe(ORDER_NO_ACCOUNT_REASON);
    // 갈 곳이 실제로 문장 안에 있어야 한다 — 「없습니다」로 끝나면 종전과 같다.
    expect(a.body).toContain(STOCK_ACCOUNT_CREATE_WHERE);
  });

  it('계좌가 남아 있으면 고르라고 한다 — 그 글자는 종전 그대로다', () => {
    const a = orderNotSentNoAccountAlert(true);
    expect(a.title).toBe(ORDER_TITLE_NOT_SENT);
    expect(a.body).toBe(ORDER_NO_ACTIVE_ACCOUNT_REASON);
    expect(a.body).toBe('계좌를 먼저 선택하세요.');
  });

  it('어느 갈래든 제목이 «나가지 않았다» 를 말한다(§178)', () => {
    for (const has of [true, false]) {
      expect(orderNotSentNoAccountAlert(has).title).toBe('주문이 나가지 않았습니다');
    }
  });

  it('제목이 「인스턴스 없음」 이라는 내부 낱말을 안 낸다', () => {
    // ★본문은 재지 않는다★ 본문이 짚는 자리(`INSTANCE_ADD_WHERE`)에는 「새 인스턴스」
    //   가 들어 있는데 그것은 내부 낱말이 아니라 **「시스템」 탭이 실제로 그리는 카드
    //   제목**이다(`app/(tabs)/system.tsx:330` 이 `INSTANCE_ADD_CARD_TITLE` 을 그대로
    //   `title` 로 넘긴다). 화면에 그려지는 글자로 자리를 짚는 것이 이 저장소의 규약이라,
    //   그 낱말을 여기서 금지하면 고객이 못 찾는 이름으로 바꾸라는 말이 된다.
    for (const has of [true, false]) {
      expect(orderNotSentNoAccountAlert(has).title).not.toContain('인스턴스');
    }
  });
});

describe('누르기 «전» 자리와 같은 한 벌을 쓴다', () => {
  const target: OrderTarget = {
    code: '005930',
    name: '삼성전자',
    priceSeed: '70000',
    canOrder: true,
    note: null,
    priceNote: null,
    priceDelayed: false,
    // 칸이 하나 늘었다 — 이 폼이 «무엇으로 보고 주문을 받는가»(`lib/phoneOrderTarget`).
    assetClass: 'stock',
  };

  it('`orderBlockReason` 의 「계좌 0개」 문장이 같은 상수다 — 갈라질 수 없다', () => {
    const reason = orderBlockReason({
      target,
      qty: '1',
      price: '70000',
      isMarket: false,
      hasInstance: false,
    });
    expect(reason).toBe(ORDER_NO_ACCOUNT_REASON);
    expect(reason).toBe(orderNotSentNoAccountAlert(false).body);
  });
});

describe('배선 — 화면이 그 한 벌을 실제로 부른다', () => {
  it('종전 하드코딩 문구가 화면에서 사라졌다', () => {
    expect(screen()).not.toContain("'인스턴스 없음'");
  });

  it('화면이 `orderNotSentNoAccountAlert` 를 부르고, 계좌 수를 넘긴다', () => {
    const src = screen();
    expect(src).toContain('orderNotSentNoAccountAlert(instances.length > 0)');
    // 제목·본문을 화면에서 다시 짓지 않는다.
    expect(src).toContain('Alert.alert(notSent.title, notSent.body)');
  });
});
