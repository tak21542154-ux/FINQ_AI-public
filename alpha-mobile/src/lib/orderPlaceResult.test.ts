// 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ — 주문이 실제로 실패했을 때 화면이 무엇을 말하는가.
import { describe, it, expect } from 'vitest';
import {
  orderPlaceAlert,
  orderPlaceOutcome,
  ORDER_CHECK_LEDGER,
  MOCK_ORDER_CHECK_LEDGER,
  MOCK_STOPPED_ORDER_CHECK_LEDGER,
  orderCheckLedgerText,
  orderCheckLedgerPointsToPanel,
  mockOrderCheckLedgerPointsToExecuted,
  mockStoppedOrderHasNoLedger,
  paperEngineOrderHasNoLedger,
  paperEngineNoLedgerText,
  orderResponseSandbox,
  orderResponseFilled,
  orderResponseFilledPrice,
  measuredFilledQty,
  paperEngineCcxtFilledText,
  kisPaperOrderCheckPointsToPanel,
  kisPaperOrderCheckText,
  orderFilledCheckText,
  ORDER_NO_ORDER_NUMBER,
  NO_ORDER_NUMBER_HEAD,
  PAPER_ENGINE_SETTLED_TEXT,
  paperEngineSettledOrder,
  paperEngineSettledText,
  orderNoOrderNumberText,
  realAccountOpenOrdersWhereText,
  orderAcceptedWhereText,
  kisPaperNoOrderNumberText,
  MOCK_ORDER_UNKNOWN_HEAD,
  orderReasonSaysUnknown,
  LIVE_ORDER_UNKNOWN_HEAD,
  ORDER_UNKNOWN_TAIL,
  ORDER_OUTCOME_UNKNOWN,
  ORDER_REJECT_NO_REASON,
  ORDER_TITLE_ACCEPTED,
  ORDER_TITLE_NOT_SENT,
  MOCK_FALLBACK_MARKER,
  isOrderMockFallbackMessage,
  orderNotSentText,
  ORDER_TITLE_REJECTED,
  ORDER_TITLE_UNKNOWN,
  paperNoOpenOrdersPanelOrderCheck,
  paperNoOpenOrdersPanelText,
  liveOrderHasNoOpenOrdersPanel,
  liveNoOpenOrdersPanelText,
  liveNoOpenOrdersPanelAcceptedText,
  saysNoAppLedger,
  LIVE_OPEN_ORDERS_PANEL_BROKERS,
  LIVE_NO_APP_LEDGER_MARK,
} from './orderPlaceResult';
import { openOrdersReadonlyNote, openOrdersVenueLabel } from './coinOpenOrders';
import fs from 'fs';
import path from 'path';
import { fillQtyText } from './fillAmountText';
import {
  INSTANCE_START_WHERE,
  SYSTEM_TAB_LABEL,
  INSTANCES_SCREEN_TITLE,
} from './instanceStartGuide';

describe('orderPlaceOutcome — ok 를 있는 그대로 읽는다', () => {
  it('ok:true 만 접수다', () => {
    expect(orderPlaceOutcome({ ok: true })).toBe('accepted');
  });
  it('ok:false 는 거절이다', () => {
    expect(orderPlaceOutcome({ ok: false })).toBe('rejected');
  });
  it('★ok 가 없으면 성공으로 읽지 않는다★ 모의투자 화면이 하던 `ok !== false` 를 뒤집는다', () => {
    expect(orderPlaceOutcome({})).toBe('unknown');
    expect(orderPlaceOutcome(null)).toBe('unknown');
    expect(orderPlaceOutcome('ok')).toBe('unknown');
    expect(orderPlaceOutcome({ ok: 1 })).toBe('unknown');
  });
});

describe('거절 — 서버가 사유를 준 회', () => {
  it('모의투자 장 마감 사유가 그대로 실린다(예전엔 통째로 버려졌다)', () => {
    const a = orderPlaceAlert(
      { ok: false, message: '장 마감 — 정규장(09:00~15:30)에만 주문할 수 있습니다.' },
      '매수 005930 10주 @70,000',
    );
    expect(a.title).toBe(ORDER_TITLE_REJECTED);
    expect(a.body).toContain('매수 005930 10주 @70,000');
    expect(a.body).toContain('정규장(09:00~15:30)에만 주문할 수 있습니다');
  });

  it('★사유를 아는 회에는 「확인해 주세요」를 붙이지 않는다★ 답이 이미 나와 있다', () => {
    const a = orderPlaceAlert({ ok: false, message: '주문가능금액이 부족합니다.' });
    expect(a.body).not.toContain(ORDER_CHECK_LEDGER);
    expect(a.body).not.toContain(ORDER_REJECT_NO_REASON);
  });
});

describe('거절 — 사유가 빈 회(CCXT dict 갈래는 언제나 이쪽이다)', () => {
  it('「주문번호: -」 대신 사유가 없다는 사실과 확인 방법을 말한다', () => {
    const a = orderPlaceAlert({ ok: false, message: '', order_id: null });
    expect(a.title).toBe(ORDER_TITLE_REJECTED);
    expect(a.body).toContain(ORDER_REJECT_NO_REASON);
    expect(a.body).toContain(ORDER_CHECK_LEDGER);
    // 예전 문구를 되풀이하지 않는다.
    expect(a.body).not.toContain('주문번호: -');
  });

  it('message 칸 자체가 없어도 같다', () => {
    expect(orderPlaceAlert({ ok: false }).body).toContain(ORDER_REJECT_NO_REASON);
  });
});

describe('접수 — 사유와 주문번호를 `||` 로 고르지 않는다', () => {
  it('사유가 있어도 주문번호가 함께 남는다(정정·취소에 그 번호가 필요하다)', () => {
    const a = orderPlaceAlert({ ok: true, message: '접수되었습니다.', order_id: '0001234' });
    expect(a.title).toBe(ORDER_TITLE_ACCEPTED);
    expect(a.body).toContain('접수되었습니다.');
    expect(a.body).toContain('주문번호: 0001234');
  });

  it('사유가 없으면 주문번호만 적는다 — 없는 문장을 짓지 않는다', () => {
    const a = orderPlaceAlert({ ok: true, message: '', order_id: 55 });
    expect(a.body).toBe('주문번호: 55');
  });

  it('★접수됐다는데 번호가 없으면 그 사실을 말한다★ 번호 없이는 번호로 취소할 수 없다', () => {
    const a = orderPlaceAlert({ ok: true, order_id: null });
    expect(a.body).toContain(ORDER_NO_ORDER_NUMBER);
    expect(a.body).not.toContain('주문번호: -');
  });
});

// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ 와 같은 뿌리 — 번호 없는 «접수» 도 죽은 장부를 가리키고 있었다.
describe('접수 — 번호를 못 받은 회가 «있는 곳» 을 가리킨다', () => {
  const real = { assetClass: 'stock', isMock: false };

  it('★실계좌·물어볼 수 있는 자산군이면 그 주문이 실제로 들어 있는 칸을 가리킨다★', () => {
    const t = orderNoOrderNumberText(real);
    expect(t).toContain('주문번호를 받지 못했습니다');
    expect(t).toContain('「증권사 미체결 주문」');
    // 종전 문장이 보내던 죽은 표(DB `Order` 장부)를 더는 가리키지 않는다.
    expect(t).not.toContain('정정·취소는 미체결 목록에서');
  });

  it('★되돌리는 곳은 그 칸이 아니라는 말까지 한다 — 칸이 쓰는 문장 그대로★', () => {
    expect(orderNoOrderNumberText(real)).toContain(openOrdersReadonlyNote('stock'));
  });

  it('코인 계좌는 「거래소」라고 적는다 — 고객을 엉뚱한 앱으로 보내지 않는다', () => {
    const t = orderNoOrderNumberText({ assetClass: 'crypto', isMock: false });
    expect(t).toContain('「거래소 미체결 주문」');
    expect(t).toContain(openOrdersReadonlyNote('crypto'));
  });

  it('★가리킬 수 없는 회는 종전 문장 글자 그대로다(§178)★ 모의·모름·못 물어보는 자산군', () => {
    expect(orderNoOrderNumberText({ assetClass: 'stock', isMock: true })).toBe(ORDER_NO_ORDER_NUMBER);
    expect(orderNoOrderNumberText({ assetClass: 'stock', isMock: null })).toBe(ORDER_NO_ORDER_NUMBER);
    expect(orderNoOrderNumberText({ assetClass: 'kr_futures', isMock: false })).toBe(
      ORDER_NO_ORDER_NUMBER,
    );
    expect(orderNoOrderNumberText(null)).toBe(ORDER_NO_ORDER_NUMBER);
    expect(orderNoOrderNumberText()).toBe(ORDER_NO_ORDER_NUMBER);
  });

  it('★갈래 판정은 「어디서 보나」와 한 벌이다★ 둘이 갈리면 한 알림이 두 곳을 가리킨다', () => {
    for (const acct of [
      real,
      { assetClass: 'crypto', isMock: false },
      { assetClass: 'stock', isMock: true },
      { assetClass: 'kr_futures', isMock: false },
      // KIS 모의투자도 같은 규약이다 — 갈래를 늘렸으면 여기도 같이 늘어난다.
      { assetClass: 'us_stock', isMock: true },
      { assetClass: 'stock', isMock: true, brokerType: 'hantu' },
      { assetClass: 'crypto', isMock: true },
      // 제품 안 가상엔진(MockBroker 계열)도 같은 규약이다 — 갈래를 늘렸으면 여기도 는다.
      { assetClass: 'stock', isMock: true, brokerType: 'mock' },
      { assetClass: 'spot', isMock: true },
    ]) {
      const points =
        orderCheckLedgerPointsToPanel(acct) ||
        kisPaperOrderCheckPointsToPanel(acct) ||
        paperEngineSettledOrder(acct);
      expect(orderNoOrderNumberText(acct) === ORDER_NO_ORDER_NUMBER).toBe(!points);
    }
  });

  it('알림 본문에도 그대로 실린다 — 화면이 문장을 따로 짓지 않는다', () => {
    const a = orderPlaceAlert({ ok: true, order_id: '' }, undefined, real);
    expect(a.title).toBe(ORDER_TITLE_ACCEPTED);
    expect(a.body).toContain(orderNoOrderNumberText(real));
    expect(a.body).not.toContain('주문번호: ');
  });

  // ★번호를 받은 회도 이제 같은 칸을 가리킨다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ¹)★
  //   이 시험은 앞 회차까지 «번호만 적고 끝» 을 못박았던 자리다 — 바로 그 침묵이
  //   이번 조각이 고친 결함이다. 번호는 종전 그대로 서고, «어디서 보나» 한 줄이 붙는다.
  it('번호를 받은 회는 번호 아래에 «어디서 보나» 한 줄이 붙는다', () => {
    const a = orderPlaceAlert({ ok: true, order_id: '0001234' }, undefined, real);
    expect(a.body).toBe(`주문번호: 0001234\n${realAccountOpenOrdersWhereText(real.assetClass)}`);
  });
});

// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ — 번호 없는 «접수» 가 KIS 모의투자에서만 아직 안 갈려 있었다.
describe('접수 — 번호를 못 받은 KIS 모의투자 회', () => {
  const usMock = { assetClass: 'us_stock', isMock: true };
  const hantuMock = { assetClass: 'stock', isMock: true, brokerType: 'hantu' };
  const real = { assetClass: 'stock', isMock: false };

  it('★죽은 「미체결 목록」 으로 더는 보내지 않는다★ 그 장부엔 이 주문이 구조적으로 0건이다', () => {
    for (const acct of [usMock, hantuMock]) {
      const t = orderNoOrderNumberText(acct);
      expect(t).not.toBe(ORDER_NO_ORDER_NUMBER);
      expect(t).not.toContain('정정·취소는 미체결 목록에서');
    }
  });

  it('★가리키는 칸은 「어디서 보나」 와 같은 한 벌이다★ 한 알림이 두 곳을 가리키지 않게', () => {
    expect(orderNoOrderNumberText(usMock)).toContain(kisPaperOrderCheckText('us_stock'));
    expect(orderNoOrderNumberText(hantuMock)).toContain(kisPaperOrderCheckText('stock'));
    // 그 한 벌에 이미 들어 있는 사실들 — 여기서 새로 짓지 않았다.
    expect(orderNoOrderNumberText(usMock)).toContain('모의투자여도');
    expect(orderNoOrderNumberText(usMock)).toContain('「증권사 미체결 주문」');
    expect(orderNoOrderNumberText(usMock)).toContain('「계좌 → 체결」 에는 이 주문이 남지 않습니다');
  });

  it('★번호가 없다는 사실은 그대로 말한다★ 앞머리는 PC 와 글자가 같다', () => {
    expect(orderNoOrderNumberText(usMock)).toContain(
      '주문번호를 받지 못했습니다 — 번호로 정정·취소를 걸 수 없습니다.',
    );
    expect(kisPaperNoOrderNumberText('us_stock')).toBe(orderNoOrderNumberText(usMock));
  });

  it('★도는지(`running`)를 보지 않는다★ 그 칸은 멎은 인스턴스에도 증권사에 직접 묻는다', () => {
    for (const running of [true, false, null, undefined]) {
      expect(orderNoOrderNumberText({ ...usMock, running })).toBe(
        kisPaperNoOrderNumberText('us_stock'),
      );
    }
  });

  it('★제품 안 가상엔진은 «죽은 장부» 가 아니라 «정정할 주문이 없다» 를 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹)★', () => {
    for (const acct of [
      { assetClass: 'crypto', isMock: true },
      { assetClass: 'stock', isMock: true, brokerType: 'mock' },
    ]) {
      const t = orderNoOrderNumberText(acct);
      expect(t).toBe(`${NO_ORDER_NUMBER_HEAD} ${paperEngineSettledText(acct.assetClass)}`);
      // 고치려던 바로 그 거짓말 — 그 목록엔 이 주문이 구조적으로 0건이다.
      expect(t).not.toContain('미체결 목록에서');
    }
  });

  it('★모의라고 다 갈리지 않는다(§178)★ 모의 현물·증권사 모르는 모의 국내주식은 종전 그대로', () => {
    // 모의 현물·선물은 `MockBroker` 가 아니다 — 「정정할 주문이 없다」 가 거짓이다.
    expect(orderNoOrderNumberText({ assetClass: 'spot', isMock: true })).toBe(ORDER_NO_ORDER_NUMBER);
    expect(orderNoOrderNumberText({ assetClass: 'futures', isMock: true })).toBe(
      ORDER_NO_ORDER_NUMBER,
    );
    // 증권사를 안 받은 모의 국내주식 — 한투인지 `mock` 인지 모르므로 단정하지 않는다.
    expect(orderNoOrderNumberText({ assetClass: 'stock', isMock: true })).toBe(
      ORDER_NO_ORDER_NUMBER,
    );
    // 못 물어보는 자산군(파생)은 가리킬 칸이 없다.
    expect(orderNoOrderNumberText({ assetClass: 'kr_futures', isMock: true })).toBe(
      ORDER_NO_ORDER_NUMBER,
    );
  });

  it('실계좌는 한 글자도 안 바뀐다 — 앞 조각이 만든 문장 그대로', () => {
    expect(orderNoOrderNumberText(real)).toContain(openOrdersReadonlyNote('stock'));
    expect(orderNoOrderNumberText(real)).not.toContain('모의투자여도');
  });

  it('알림 본문에도 그대로 실린다 — 화면이 문장을 따로 짓지 않는다', () => {
    const a = orderPlaceAlert({ ok: true, order_id: '' }, undefined, usMock);
    expect(a.title).toBe(ORDER_TITLE_ACCEPTED);
    expect(a.body).toContain(orderNoOrderNumberText(usMock));
    expect(a.body).not.toContain('주문번호: ');
  });

  // ★KIS 모의투자도 마찬가지다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ¹)★ 모의투자여도 KIS
  //   모의투자 서버로 실제 주문이 나간 회라, 그 칸을 가리키는 말은 번호가 온 회에도 참말이다.
  it('번호를 받은 회는 번호 아래에 그 칸을 가리키는 한 벌이 붙는다', () => {
    const a = orderPlaceAlert({ ok: true, order_id: '0001234' }, undefined, usMock);
    expect(a.body).toBe(`주문번호: 0001234\n${kisPaperOrderCheckText('us_stock')}`);
  });
});

describe('불명 — 서버가 ok 를 말하지 않은 회', () => {
  it('성공이라 하지 않고, 실패라고도 하지 않는다', () => {
    const a = orderPlaceAlert({ order_id: 'A1' });
    expect(a.outcome).toBe('unknown');
    expect(a.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(a.body).toContain(ORDER_OUTCOME_UNKNOWN);
    expect(a.body).toContain('주문번호: A1');
    expect(a.body).toContain(ORDER_CHECK_LEDGER);
  });
});

describe('앞줄(prefix)', () => {
  it('빈 값이면 아무것도 안 붙는다 — 빈 줄로 시작하지 않는다', () => {
    expect(orderPlaceAlert({ ok: true, order_id: '7' }, '   ').body).toBe('주문번호: 7');
  });
  it('무엇을 주문했는지가 사유보다 먼저 온다', () => {
    const a = orderPlaceAlert({ ok: false, message: '거절' }, '매도 BTC 0.5개');
    expect(a.body.split('\n')[0]).toBe('매도 BTC 0.5개');
  });
});

// ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ — 「확인해 주세요」가 가리키는 곳 ──────────────────────────
//
// 이 문장이 뜨는 회는 «접수됐는지 모르는» 회다. 그때 고객이 잘못된 표를 보고
// 「없다」를 읽으면 같은 주문을 한 번 더 낸다(실자금 이중주문).

describe('어디서 확인하나 — 실계좌의 물어볼 수 있는 자산군이면 그 칸을 가리킨다', () => {
  it('국내주식 실계좌 — 「증권사 미체결 주문」 칸을 가리킨다', () => {
    const t = orderCheckLedgerText({ assetClass: 'stock', isMock: false });
    expect(t).toContain('「주문 → 정정/취소」');
    expect(t).toContain('「증권사 미체결 주문」');
    expect(t).not.toBe(ORDER_CHECK_LEDGER);
  });

  it('코인 실계좌 — 「거래소 미체결 주문」 이다(칸 제목과 같은 한 벌)', () => {
    expect(orderCheckLedgerText({ assetClass: 'crypto', isMock: false })).toContain(
      '「거래소 미체결 주문」',
    );
  });

  it('★바로 체결된 주문은 그 칸에 없다는 것까지 말한다★ 안 적으면 또 «안 나갔다» 로 읽는다', () => {
    const t = orderCheckLedgerText({ assetClass: 'crypto', isMock: false });
    expect(t).toContain('바로 체결된 주문은 그 칸에 없고');
  });
});

// ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ — 「체결 내역」 이 가리키는 곳 ─────────────────────────────
//
// 앞 회차는 「… 체결 내역에 있습니다」 로 끝났다. 그 이름의 화면은 앱에 **실제로 있고**
// (「계좌 → 체결」), 그런데 **실계좌** 주문은 그 표에 구조적으로 0건이다
// (`/api/account/executed` 가 읽는 둘 — DB `Order` 는 폰이 안 부르는 라우트만 채우고,
//  `broker.orders` 는 `mock_broker` 에만 있다). 즉 고객을 그 탭까지 걸어가게 해 놓고
// 「체결 내역이 없습니다」 를 읽히는 문장이었다 — 접수됐는지 모르는 회에 그걸 읽으면
// 같은 주문을 한 번 더 낸다(실자금 이중주문).

describe('★없는 곳으로 보내지 않는다(§178)★ 실계좌 체결은 앱 「계좌 → 체결」 에 없다', () => {
  it('앞 회차 문장(「체결 내역에 있습니다」)은 더 이상 나오지 않는다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'crypto_futures']) {
      const t = orderCheckLedgerText({ assetClass: ac, isMock: false });
      expect(t).not.toContain('체결 내역에 있습니다');
    }
  });

  it('그 탭에 «안 남는다» 고 먼저 말한다 — 이름만 대면 고객이 거기까지 간다', () => {
    const t = orderCheckLedgerText({ assetClass: 'stock', isMock: false });
    expect(t).toContain('「계좌 → 체결」');
    expect(t).toContain('남지 않습니다');
  });

  it('★있는 곳을 말한다★ 국내·해외주식은 증권사 앱, 코인은 거래소 앱이다', () => {
    expect(orderFilledCheckText('stock')).toContain('증권사 앱의 체결내역');
    expect(orderFilledCheckText('us_stock')).toContain('증권사 앱의 체결내역');
    expect(orderFilledCheckText('crypto')).toContain('거래소 앱의 체결내역');
    expect(orderFilledCheckText('crypto_futures')).toContain('거래소 앱의 체결내역');
  });

  it('★곳 이름이 한 문장 안에서 엇갈리지 않는다★ 칸 제목과 같은 한 벌을 쓴다', () => {
    // 「거래소 미체결 주문」 칸을 가리켜 놓고 「증권사 앱」 에서 보라고 하면 두 앱을 찾는다.
    const coin = orderCheckLedgerText({ assetClass: 'crypto', isMock: false });
    expect(coin).toContain('「거래소 미체결 주문」');
    expect(coin).not.toContain('증권사');
    const stock = orderCheckLedgerText({ assetClass: 'stock', isMock: false });
    expect(stock).toContain('「증권사 미체결 주문」');
    expect(stock).not.toContain('거래소');
  });

  it('가리킬 수 없는 회는 이 말을 안 한다 — 종전 문장 글자 그대로다', () => {
    // 모의 계좌는 **실계좌 칸**(증권사·거래소 미체결)을 가리키지 않는다. 도는 회의
    // 모의 갈래는 아래 `MOCK_ORDER_CHECK_LEDGER` 가 따로 말한다.
    expect(orderCheckLedgerText({ assetClass: 'crypto', isMock: true })).toBe(ORDER_CHECK_LEDGER);
    expect(ORDER_CHECK_LEDGER).not.toContain('「계좌 → 체결」');
  });
});

describe('★모의 주문은 «죽은 미체결» 로 보내지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²)★', () => {
  it('도는 모의 인스턴스 — 체결이 실제로 뜨는 곳(앱 「계좌 → 체결」)을 가리킨다', () => {
    const t = orderCheckLedgerText({ assetClass: 'stock', isMock: true, running: true });
    expect(t).toBe(MOCK_ORDER_CHECK_LEDGER);
    expect(t).toContain('「계좌 → 체결」');
    // ★죽은 장부로 보내지 않는다★ 「미체결」 은 모의 계좌에서도 언제나 0건이다.
    expect(t).not.toContain('미체결·체결');
    // ★«없다»가 «안 나갔다»가 아니라는 것까지 말한다(§178)★
    expect(t).toContain('안 나갔다는 뜻이 아닙니다');
    // 실계좌 칸(증권사·거래소 미체결)으로는 보내지 않는다 — 거긴 사유 문장이 선다.
    expect(t).not.toContain('「주문 → 정정/취소」');
  });

  it('★멎어 있는 모의 인스턴스는 그 탭을 가리키지 않는다★ 임시 broker 의 체결은 거기 안 뜬다', () => {
    const t = orderCheckLedgerText({ assetClass: 'stock', isMock: true, running: false });
    // 「계좌 → 체결」 을 «있는 곳» 으로 가리키지 않는다 — 멎은 계좌는 그 합산에서 빠진다.
    expect(t).not.toBe(MOCK_ORDER_CHECK_LEDGER);
    expect(t).toContain('「계좌 → 체결」 에도');
  });

  it('도는지 «모르는» 회도 가리키지 않는다 — 모르는 것으로 단정하지 않는다(§178)', () => {
    expect(orderCheckLedgerText({ assetClass: 'stock', isMock: true, running: null })).toBe(
      ORDER_CHECK_LEDGER,
    );
    expect(orderCheckLedgerText({ assetClass: 'stock', isMock: true })).toBe(ORDER_CHECK_LEDGER);
  });

  it('모의인지 «모르는» 회는 running 이 참이어도 모의 갈래로 말하지 않는다', () => {
    expect(orderCheckLedgerText({ assetClass: 'stock', isMock: null, running: true })).toBe(
      ORDER_CHECK_LEDGER,
    );
  });

  it('★실계좌 갈래는 running 을 보지 않는다★ 증권사 미체결은 멎어 있어도 그쪽에 있다', () => {
    const stopped = orderCheckLedgerText({ assetClass: 'crypto', isMock: false, running: false });
    expect(stopped).toBe(orderCheckLedgerText({ assetClass: 'crypto', isMock: false }));
    expect(stopped).toContain('「거래소 미체결 주문」');
  });

  it('★멎은 모의 계좌는 «확인할 곳이 없다» 고 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ)★', () => {
    const t = orderCheckLedgerText({ assetClass: 'stock', isMock: true, running: false });
    expect(t).toBe(MOCK_STOPPED_ORDER_CHECK_LEDGER);
    // ★0건인 장부 둘로 보내던 종전 문장이 아니다★ 이것이 고치려던 바로 그 자리다.
    expect(t).not.toBe(ORDER_CHECK_LEDGER);
    expect(t).not.toContain('미체결·체결 내역에서 확인해 주세요');
    // 「미체결」 을 낱말로 짚되, 거기에도 «없다» 고 한다.
    expect(t).toContain('「미체결」 목록에도 남지 않습니다');
    // ★«없다»가 «안 나갔다»가 아니다(§178)★ 임시 broker 가 받았을 수 있다.
    expect(t).toContain('안 나갔다는 뜻이 아닙니다');
    // 다음에 무엇을 하면 보이는지까지 말한다.
    expect(t).toContain('[시작]');
    // 실계좌 칸으로는 보내지 않는다 — 모의 계좌에는 그 칸이 아예 안 선다.
    expect(t).not.toContain('「주문 → 정정/취소」');
  });

  // ─ 조각 ᵈʳᵛ-o¹ᵇ⁴ᵃ² (2026-09-23) — 「[시작]」 이라 해 놓고 «어디서» 를 안 적던 자리.
  it('★[시작] 을 «어디서» 누르는지까지 말한다 — 이 문장이 뜨는 화면엔 그 버튼이 없다★', () => {
    const t = orderCheckLedgerText({ assetClass: 'stock', isMock: true, running: false });
    // 종전엔 「계좌를 [시작] 한 뒤」 로 끝나 자리를 한 글자도 안 알려 줬다.
    expect(t).not.toContain('계좌를 [시작] 한 뒤');
    // 이제 폰이 이미 들고 있는 그 자리 한 벌로 맺는다.
    expect(t).toContain(INSTANCE_START_WHERE);
    expect(t).toContain(`「${SYSTEM_TAB_LABEL}」 탭 › 「${INSTANCES_SCREEN_TITLE}」`);
    // 「그 뒤에 낸」 주문이라는 것은 종전 그대로다 — 이미 낸 이 주문이 뜬다고 하지 않는다(§178).
    expect(t).toContain('을 누른 뒤 낸 주문부터');
    expect(t).not.toContain('이 주문이 「계좌 → 체결」 에 뜹니다');
  });

  it('★전제 — 이 문장이 뜨는 주문판 둘에는 「시작」 이라는 글자가 0건이다★', () => {
    // 이 시험이 깨지는 날은 주문판에 시작 버튼이 생긴 날이다. 그때 위 안내를 다시 재라.
    for (const rel of ['../../app/order.tsx', '../../app/mock-trading.tsx']) {
      const src = fs.readFileSync(path.join(__dirname, rel), 'utf-8');
      // 주석은 뺀다 — 여기 「시작」 은 그려지는 글자가 아니라 지난 회차의 기록이다.
      const code = src.replace(/^\s*\/\/.*$/gm, '');
      expect(code).not.toContain('시작');
    }
  });

  it('★백엔드 꼬리와 갈리는 것은 일부러다★ 서버는 기기를 모르므로 화면 이름을 못 박는다', () => {
    // 서버 원문(`order_error_text.MOCK_STOPPED_ORDER_ERROR_TAIL`)은 **자리를 안 적는** 꼴
    // 그대로여야 한다 — PC·폰 둘 다에게 나가는 글이라 한쪽 기기의 화면 이름을 박으면 다른
    // 쪽에서 «없는 이름» 이 된다.
    //
    // ★«완성된 한 문장» 으로 묻지 않는다(2026-10-01 · 조각 ᵈʳᵛ-ᵒʳᵈᵗˣᵗᵈʳᶦᶠᵗ¹)★
    //   서버는 끝줄의 장부 이름을 `executed_ledger_place()` 로 **조립한다**(그 목록이
    //   PC 프로그램에 0곳이라 기기를 밝혀 적는다). 그래서 완성된 문장은 .py 소스에
    //   리터럴로 서 있지 않다 — 여기서 그것을 찾으면 서버가 조립 방식을 바꾼 날
    //   «글자가 변했다» 고 거짓 빨강이 난다(이 파일이 이미 한 번 겪은 병이다).
    //   이 시험이 지킬 약속은 둘이고, 둘 다 조립과 무관하다.
    const be = fs.readFileSync(
      path.join(__dirname, '../../../alpha-backend/app/services/order_error_text.py'),
      'utf-8',
    );
    // ⑴ 끝줄은 여태 그대로 «자리를 안 적고» 맺는다.
    expect(be).toContain('계좌를 [시작] 한 뒤 낸 주문부터');
    // ⑵ 폰 화면 이름(「시스템」 탭 › 「인스턴스」)을 서버가 박지 않았다.
    expect(be).not.toContain(SYSTEM_TAB_LABEL + '」 탭 › 「');
    expect(be).not.toContain(INSTANCE_START_WHERE);
  });

  it('★실계좌·모름은 이 갈래가 아니다★ 넓혀 말하지 않는다', () => {
    // 실계좌가 멎은 회는 종전 그대로 «증권사·거래소 미체결» 을 가리킨다.
    expect(orderCheckLedgerText({ assetClass: 'crypto', isMock: false, running: false })).not.toBe(
      MOCK_STOPPED_ORDER_CHECK_LEDGER,
    );
    // 모의인지 모르는 회는 멎었다고 단정하지 않는다.
    expect(orderCheckLedgerText({ assetClass: 'stock', isMock: null, running: false })).toBe(
      ORDER_CHECK_LEDGER,
    );
  });

  it('판정 한 벌(`mockStoppedOrderHasNoLedger`)이 문장과 같은 갈래를 본다', () => {
    expect(mockStoppedOrderHasNoLedger({ isMock: true, running: false })).toBe(true);
    expect(mockStoppedOrderHasNoLedger({ isMock: true, running: true })).toBe(false);
    // 모르는 회(`null`·생략)는 단정하지 않는다 — 종전 문장이 선다.
    expect(mockStoppedOrderHasNoLedger({ isMock: true, running: null })).toBe(false);
    expect(mockStoppedOrderHasNoLedger({ isMock: true })).toBe(false);
    expect(mockStoppedOrderHasNoLedger({ isMock: false, running: false })).toBe(false);
    expect(mockStoppedOrderHasNoLedger({ isMock: null, running: false })).toBe(false);
    expect(mockStoppedOrderHasNoLedger(null)).toBe(false);
    expect(mockStoppedOrderHasNoLedger()).toBe(false);
    // ★세 갈래는 서로 겹치지 않는다★ 한 문장이 두 곳을 가리키면 안 된다.
    const stopped = { assetClass: 'stock', isMock: true, running: false };
    expect(mockOrderCheckLedgerPointsToExecuted(stopped)).toBe(false);
    expect(orderCheckLedgerPointsToPanel(stopped)).toBe(false);
  });

  it('판정 한 벌(`mockOrderCheckLedgerPointsToExecuted`)이 문장과 같은 갈래를 본다', () => {
    expect(mockOrderCheckLedgerPointsToExecuted({ isMock: true, running: true })).toBe(true);
    expect(mockOrderCheckLedgerPointsToExecuted({ isMock: true, running: false })).toBe(false);
    expect(mockOrderCheckLedgerPointsToExecuted({ isMock: false, running: true })).toBe(false);
    expect(mockOrderCheckLedgerPointsToExecuted(null)).toBe(false);
    expect(mockOrderCheckLedgerPointsToExecuted()).toBe(false);
    // 두 판정은 겹치지 않는다 — 한 문장이 두 곳을 가리키면 안 된다.
    const acc = { assetClass: 'crypto', isMock: true, running: true };
    expect(orderCheckLedgerPointsToPanel(acc)).toBe(false);
  });
});

describe('★가리킬 수 없으면 가리키지 않는다(§178)★ 종전 문장 글자 그대로다', () => {
  it('모의투자 계좌 — 도는지 모르면 종전 그대로다', () => {
    expect(orderCheckLedgerText({ assetClass: 'stock', isMock: true })).toBe(ORDER_CHECK_LEDGER);
  });
  it('모의인지 모르는 회 — 모르는 것으로 가리키지 않는다', () => {
    expect(orderCheckLedgerText({ assetClass: 'stock', isMock: null })).toBe(ORDER_CHECK_LEDGER);
    expect(orderCheckLedgerText({ assetClass: 'stock' })).toBe(ORDER_CHECK_LEDGER);
  });
  it('물어볼 수 없는 자산군(선물옵션·빈 값) — 그 칸이 아예 안 선다', () => {
    expect(orderCheckLedgerText({ assetClass: 'futures_option', isMock: false })).toBe(
      ORDER_CHECK_LEDGER,
    );
    expect(orderCheckLedgerText({ assetClass: '', isMock: false })).toBe(ORDER_CHECK_LEDGER);
    expect(orderCheckLedgerText({ assetClass: null, isMock: false })).toBe(ORDER_CHECK_LEDGER);
  });
  it('계좌를 안 넘기면 종전 그대로다 — 모의투자 화면(mock-trading)이 그 길이다', () => {
    expect(orderCheckLedgerText()).toBe(ORDER_CHECK_LEDGER);
    expect(orderCheckLedgerText(null)).toBe(ORDER_CHECK_LEDGER);
  });
});

describe('★멎은 모의 계좌의 알림 본문에도 그 문장이 실린다★', () => {
  it('불명(ok 없음) — 0건인 장부로 보내지 않는다', () => {
    const a = orderPlaceAlert({ order_id: '' }, '매수 005930 1주 @70,000', {
      assetClass: 'stock',
      isMock: true,
      running: false,
    });
    expect(a.outcome).toBe('unknown');
    expect(a.body).toContain(MOCK_STOPPED_ORDER_CHECK_LEDGER);
    expect(a.body).not.toContain('미체결·체결 내역에서 확인해 주세요');
  });

  it('거절인데 사유가 빈 회 — 같은 문장이 선다', () => {
    const a = orderPlaceAlert({ ok: false, message: '' }, undefined, {
      assetClass: 'stock',
      isMock: true,
      running: false,
    });
    expect(a.outcome).toBe('rejected');
    expect(a.body).toContain(MOCK_STOPPED_ORDER_CHECK_LEDGER);
  });

  it('사유를 받은 회에는 확인을 권하지 않는다 — 답이 이미 위에 있다', () => {
    const a = orderPlaceAlert(
      { ok: false, message: '장 마감 — 정규장(09:00~15:30)에만 주문할 수 있습니다.' },
      undefined,
      { assetClass: 'stock', isMock: true, running: false },
    );
    expect(a.body).not.toContain(MOCK_STOPPED_ORDER_CHECK_LEDGER);
  });
});

describe('알림 본문에 실린다 — 두 갈래에만', () => {
  it('불명(ok 없음) — 그 칸을 가리킨다', () => {
    const a = orderPlaceAlert({ order_id: 'A1' }, undefined, {
      assetClass: 'crypto',
      isMock: false,
    });
    expect(a.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(a.body).toContain('「거래소 미체결 주문」');
    expect(a.body).not.toContain(ORDER_CHECK_LEDGER);
  });

  it('사유 없는 거절(CCXT 갈래) — 같다', () => {
    const a = orderPlaceAlert({ ok: false, message: '' }, undefined, {
      assetClass: 'spot',
      isMock: false,
    });
    expect(a.body).toContain(ORDER_REJECT_NO_REASON);
    expect(a.body).toContain('「거래소 미체결 주문」');
  });

  it('★사유를 아는 거절에는 여전히 안 붙는다★ 계좌를 넘겨도 마찬가지다', () => {
    const a = orderPlaceAlert({ ok: false, message: '주문가능금액이 부족합니다.' }, undefined, {
      assetClass: 'stock',
      isMock: false,
    });
    expect(a.body).not.toContain('「증권사 미체결 주문」');
    expect(a.body).not.toContain(ORDER_CHECK_LEDGER);
  });

  // ★접수 갈래에는 «모름» 을 말하는 문장이 서지 않는다★ 다만 «어디서 보나» 한 줄은
  //   이제 붙는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ¹) — 접수는 답이 나온 회지만, 그 주문을
  //   어디서 보는지는 여전히 고객이 모를 수 있다.
  it('접수 갈래에는 «모름» 문장이 서지 않는다', () => {
    const a = orderPlaceAlert({ ok: true, order_id: '7' }, undefined, {
      assetClass: 'stock',
      isMock: false,
    });
    expect(a.body).toBe(`주문번호: 7\n${realAccountOpenOrdersWhereText('stock')}`);
    expect(a.body).not.toContain(ORDER_CHECK_LEDGER);
  });
});

/* ── 서버가 «모른다» 고 적어 보낸 `ok:false` (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵃ) ─────
 *
 * 백엔드 `order_submit_failure_message()` 의 5xx·타임아웃 갈래는 `ok:false` 본문에
 * 「나갔는지는 확인되지 않았습니다」를 실어 보낸다. 제목이 「주문 실패」면 한 알림
 * 안에서 앞뒤가 어긋난다(§178) — 그 회는 «모름» 이다.
 */
describe('★`ok:false` 인데 사유가 「모른다」고 말하는 회★', () => {
  // 백엔드 원문 그대로(`app/services/order_error_text.py`). 글자가 달라지면 여기가 먼저 깨진다.
  const VENUE_5XX =
    '증권사·거래소가 요청을 처리하지 못했습니다. ' +
    '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
    '같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요. ' +
    '(HTTP 502, 오류 종류: HTTPStatusError)';

  it('꼬리를 그대로 물고 있는 문장만 «모름» 으로 읽는다', () => {
    expect(orderReasonSaysUnknown(VENUE_5XX)).toBe(true);
    expect(orderReasonSaysUnknown(ORDER_UNKNOWN_TAIL)).toBe(true);
    expect(orderReasonSaysUnknown('')).toBe(false);
    expect(orderReasonSaysUnknown(null)).toBe(false);
    expect(orderReasonSaysUnknown('주문가능금액이 부족합니다.')).toBe(false);
    // 4xx — 거래소가 분명히 거절했다. 이 꼬리가 붙지 않는다.
    expect(orderReasonSaysUnknown('증권사·거래소가 주문을 거절했습니다. (HTTP 400, 오류 종류: HTTPStatusError)')).toBe(
      false,
    );
  });

  // ★실계좌 코인 회의 꼬리는 «뒤 마디» 가 다르다(2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²′ᵃ¹)★
  //   백엔드 `live_order_error_tail('crypto')` 원문 그대로. 이 회를 못 물면 제목이
  //   다시 「주문 실패」로 단정되고 매수가능·보유도 다시 재지 않는다.
  const LIVE_COIN_5XX =
    '증권사·거래소가 요청을 처리하지 못했습니다. ' +
    '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
    '같은 주문을 다시 내기 전에 걸려 있는지를 ' +
    '「거래소 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요' +
    '(체결된 주문은 그 칸에 없습니다). ' +
    '앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다. ' +
    '(HTTP 502, 오류 종류: HTTPStatusError)';

  it('★칸을 짚는 새 꼬리도 «모름» 으로 읽는다★ 앞 마디 한 벌로 문다', () => {
    expect(orderReasonSaysUnknown(LIVE_COIN_5XX)).toBe(true);
    // 두 꼬리가 나눠 쓰는 앞 마디 — 백엔드 `LIVE_ORDER_UNKNOWN_HEAD` 그대로다.
    expect(ORDER_UNKNOWN_TAIL.startsWith(LIVE_ORDER_UNKNOWN_HEAD)).toBe(true);
    expect(LIVE_COIN_5XX).toContain(LIVE_ORDER_UNKNOWN_HEAD);
  });

  it('★그 회도 제목이 「주문 실패」가 아니고 outcome 이 «모름» 이다★', () => {
    const a = orderPlaceAlert({ ok: false, message: LIVE_COIN_5XX }, undefined, {
      assetClass: 'crypto',
    });
    expect(a.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(a.outcome).toBe('unknown');
    // 서버 문장은 한 글자도 안 고친다(§178).
    expect(a.body).toContain('「거래소 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요');
  });

  /* ── 모의투자 갈래 (2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽³⁾) ───────────────────────
   *
   * 주문 라우트는 실계좌와 모의투자가 **같이** 지나고, 모의 인스턴스면 서버가
   * 「증권사·거래소로 나갔는지」가 아니라 「모의투자 계좌에 접수됐는지」로 갈린
   * 꼬리를 보낸다. 폰은 실계좌 마디 하나만 보고 있어 그 넷을 **한 번도 못 물었다** —
   * 모의 주문이 예외로 끝난 회의 제목이 「주문 실패」로 단정됐다.
   * 아래 넷은 백엔드 `order_error_text.py` 원문 그대로다(글자가 달라지면 여기가 먼저 깨진다).
   */
  const MOCK_TAILS = [
    // MOCK_ORDER_ERROR_TAIL
    '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ' +
      '같은 주문을 다시 내기 전에 체결·미체결 내역과 잔고를 반드시 확인해 주세요.',
    // MOCK_RUNNING_ORDER_ERROR_TAIL — 도는 가상엔진
    '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ' +
      '같은 주문을 다시 내기 전에 「계좌 → 체결」(폰 앱에 있습니다 — PC 프로그램에는 이 목록이 없습니다)' +
      '에서 확인해 주세요. 아직 체결되지 않은 모의 주문은 그 목록에 없습니다(안 나갔다는 뜻이 아닙니다).',
    // MOCK_STOPPED_ORDER_ERROR_TAIL — 멎은 가상엔진(가리킬 곳이 없다)
    '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ' +
      '이 계좌가 멎어 있어 이 주문은 앱 「계좌 → 체결」 에도 「미체결」 목록에도 남지 않습니다' +
      '(안 나갔다는 뜻이 아닙니다). 같은 주문을 다시 내기 전에, 그 두 목록이 비어 있는 것이 ' +
      '«안 나갔다»는 뜻은 아니라는 점을 확인해 주세요. 계좌를 [시작] 한 뒤 낸 주문부터 ' +
      '「계좌 → 체결」(폰 앱에 있습니다 — PC 프로그램에는 이 목록이 없습니다) 에 뜹니다.',
    // KIS_PAPER_ORDER_ERROR_TAIL — 증권사 모의투자 서버로 실제로 나간다
    '이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ' +
      '이 계좌는 모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다. ' +
      '같은 주문을 다시 내기 전에 걸려 있는지를 「증권사 미체결 주문」 칸' +
      '(폰은 「주문 → 정정/취소」 탭 안)에서 확인해 주세요(체결된 주문은 그 칸에 없습니다). ' +
      '앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다.',
  ] as const;

  it('★모의 꼬리 넷 전부 «모름» 으로 읽는다★ 넷이 나눠 쓰는 앞 마디 한 벌로 문다', () => {
    expect(MOCK_ORDER_UNKNOWN_HEAD).toBe('이 주문이 모의투자 계좌에 접수됐는지는 확인되지 않았습니다 — ');
    for (const tail of MOCK_TAILS) {
      expect(tail.startsWith(MOCK_ORDER_UNKNOWN_HEAD)).toBe(true);
      expect(orderReasonSaysUnknown(tail)).toBe(true);
    }
    // 뒤 마디는 넷이 서로 다르다 — 꼬리 «한 벌» 로 물면 셋을 놓친다.
    expect(new Set(MOCK_TAILS.map((t) => t.slice(MOCK_ORDER_UNKNOWN_HEAD.length))).size).toBe(4);
    // 두 마디는 서로를 품지 않는다 — 실계좌 판정이 모의 문장에 걸리지 않는다.
    expect(MOCK_ORDER_UNKNOWN_HEAD.includes(LIVE_ORDER_UNKNOWN_HEAD)).toBe(false);
    expect(LIVE_ORDER_UNKNOWN_HEAD.includes(MOCK_ORDER_UNKNOWN_HEAD)).toBe(false);
  });

  it('★모의 주문이 예외로 끝난 회도 제목이 「주문 실패」가 아니다★', () => {
    for (const tail of MOCK_TAILS) {
      const a = orderPlaceAlert({ ok: false, message: `모의 주문 처리 중 오류가 발생했습니다. ${tail}` }, undefined, {
        assetClass: 'kr_stock',
        isMock: true,
      });
      expect(a.title).toBe(ORDER_TITLE_UNKNOWN);
      expect(a.outcome).toBe('unknown');
      // 서버 문장은 한 글자도 안 고친다(§178).
      expect(a.body).toContain(tail);
    }
  });

  // ★모의 거절이 «확실한» 회는 한 글자도 안 바뀐다★ 이 꼬리가 붙지 않는다.
  it('모의 갈래라도 사유에 그 마디가 없으면 종전대로 「주문 실패」다', () => {
    const a = orderPlaceAlert({ ok: false, message: '주문가능금액이 부족합니다.' }, undefined, {
      assetClass: 'kr_stock',
      isMock: true,
    });
    expect(a.title).toBe(ORDER_TITLE_REJECTED);
    expect(a.outcome).toBe('rejected');
  });

  it('제목이 「주문 실패」가 아니라 「주문 결과 확인 필요」다', () => {
    const a = orderPlaceAlert({ ok: false, message: VENUE_5XX }, undefined, {
      assetClass: 'crypto',
      isMock: false,
    });
    expect(a.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(a.title).not.toBe(ORDER_TITLE_REJECTED);
  });

  it('`outcome` 도 «모름» 이다 — 잔고·보유를 다시 재게 된다', () => {
    const a = orderPlaceAlert({ ok: false, message: VENUE_5XX }, undefined, {
      assetClass: 'crypto',
      isMock: false,
    });
    expect(a.outcome).toBe('unknown');
  });

  it('서버 문장은 한 글자도 안 고친다 — 그대로 실려 있다', () => {
    const a = orderPlaceAlert({ ok: false, message: VENUE_5XX }, undefined, {
      assetClass: 'crypto',
      isMock: false,
    });
    expect(a.body).toContain(VENUE_5XX);
  });

  it('가리킬 수 있는 계좌면 «어디서 보나» 한 줄이 선다', () => {
    const a = orderPlaceAlert({ ok: false, message: VENUE_5XX }, undefined, {
      assetClass: 'crypto',
      isMock: false,
    });
    expect(a.body).toContain(orderCheckLedgerText({ assetClass: 'crypto', isMock: false }));
    expect(a.body).toContain('「거래소 미체결 주문」');
  });

  it('못 가리키는 회(모의인지 모름)에는 종전 문장 그대로다', () => {
    const a = orderPlaceAlert({ ok: false, message: VENUE_5XX }, undefined, {
      assetClass: 'crypto',
      isMock: null,
    });
    expect(a.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(a.body).toContain(ORDER_CHECK_LEDGER);
    expect(a.body).not.toContain('「거래소 미체결 주문」');
  });

  it('★거절이 확실한 회는 0줄도 안 바뀐다★', () => {
    const rejected = '증권사·거래소가 주문을 거절했습니다. (HTTP 400, 오류 종류: HTTPStatusError)';
    const a = orderPlaceAlert({ ok: false, message: rejected }, undefined, {
      assetClass: 'crypto',
      isMock: false,
    });
    expect(a.title).toBe(ORDER_TITLE_REJECTED);
    expect(a.outcome).toBe('rejected');
    expect(a.body).toBe(rejected);
  });

  it('★접수 갈래는 이 판정을 타지 않는다★', () => {
    const a = orderPlaceAlert({ ok: true, order_id: '7', message: VENUE_5XX }, undefined, {
      assetClass: 'crypto',
      isMock: false,
    });
    expect(a.title).toBe(ORDER_TITLE_ACCEPTED);
    expect(a.outcome).toBe('accepted');
  });
});


// ─────────────────────────────────────────────────────────────────────────────
// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²² — KIS 모의투자는 «모의 한 덩어리» 가 아니다.
// ─────────────────────────────────────────────────────────────────────────────
describe('KIS 모의투자 — 없는 탭 대신 실제로 서 있는 칸을 가리킨다', () => {
  it('모의 해외주식은 「계좌 → 체결」 이 아니라 미체결 칸을 가리킨다', () => {
    const t = orderCheckLedgerText({ assetClass: 'us_stock', isMock: true, running: true });
    expect(t).not.toBe(MOCK_ORDER_CHECK_LEDGER);
    expect(t).toContain('증권사 미체결 주문');
    // ★없는 곳으로 보내지 않는다★ 그 탭은 이 계좌에 구조적으로 0건이다.
    expect(t).toContain('앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다');
  });

  it('한투 모의 국내주식도 같은 회다 — 실제 KIS 모의투자 서버다', () => {
    const t = orderCheckLedgerText({
      assetClass: 'stock',
      isMock: true,
      brokerType: 'hantu',
      running: true,
    });
    expect(t).toBe(kisPaperOrderCheckText('stock'));
    expect(t).toContain('모의투자 서버로 실제 주문이 나갑니다');
  });

  it('★도는지를 보지 않는다★ 그 칸은 멎은 인스턴스에도 답한다', () => {
    const stopped = orderCheckLedgerText({ assetClass: 'us_stock', isMock: true, running: false });
    expect(stopped).toBe(kisPaperOrderCheckText('us_stock'));
    expect(stopped).not.toBe(MOCK_STOPPED_ORDER_CHECK_LEDGER);
    // 「[시작] 한 뒤 낸 주문부터 뜬다」 는 이 계좌에서 거짓이다 — 시작해도 안 뜬다.
    expect(stopped).not.toContain('[시작]');
  });

  it('★«없다» 가 «안 나갔다» 가 아니라는 것까지 적는다★', () => {
    expect(kisPaperOrderCheckText('us_stock')).toContain('체결된 주문은 그 칸에 없습니다');
  });

  it('제품 안 가상엔진(모의 코인·mock 국내주식)은 한 글자도 안 바뀐다', () => {
    expect(orderCheckLedgerText({ assetClass: 'crypto', isMock: true, running: true })).toBe(
      MOCK_ORDER_CHECK_LEDGER,
    );
    expect(
      orderCheckLedgerText({ assetClass: 'stock', isMock: true, brokerType: 'mock', running: true }),
    ).toBe(MOCK_ORDER_CHECK_LEDGER);
    expect(
      orderCheckLedgerText({ assetClass: 'crypto', isMock: true, running: false }),
    ).toBe(MOCK_STOPPED_ORDER_CHECK_LEDGER);
  });

  it('★모르면 종전 그대로다(§178)★ 증권사를 안 넘긴 모의 국내주식은 안 바뀐다', () => {
    expect(orderCheckLedgerText({ assetClass: 'stock', isMock: true, running: true })).toBe(
      MOCK_ORDER_CHECK_LEDGER,
    );
    expect(orderCheckLedgerText({ assetClass: 'stock', isMock: true, running: false })).toBe(
      MOCK_STOPPED_ORDER_CHECK_LEDGER,
    );
    // 자산군을 모르는 회도 그대로다.
    expect(kisPaperOrderCheckPointsToPanel({ isMock: true, running: true })).toBe(false);
  });

  it('실계좌 갈래는 0줄 바뀌지 않는다', () => {
    expect(kisPaperOrderCheckPointsToPanel({ assetClass: 'us_stock', isMock: false })).toBe(false);
    expect(orderCheckLedgerText({ assetClass: 'us_stock', isMock: false })).toContain(
      '주문 → 정정/취소',
    );
  });

  it('★가리킬 수 있을 때만 가리킨다★ 못 물어보는 자산군은 종전 문장이다', () => {
    // 파생(`derivatives`)은 `SUPPORTED_ASSET_CLASSES` 에 없다.
    expect(
      kisPaperOrderCheckPointsToPanel({ assetClass: 'derivatives', isMock: true }),
    ).toBe(false);
    expect(orderCheckLedgerText({ assetClass: 'derivatives', isMock: true, running: true })).toBe(
      ORDER_CHECK_LEDGER,
    );
  });

  it('접수 불명 알림이 그 문장을 실제로 싣는다', () => {
    const a = orderPlaceAlert({}, undefined, {
      assetClass: 'us_stock',
      isMock: true,
      running: true,
    });
    expect(a.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(a.body).toContain('증권사 미체결 주문');
    expect(a.body).not.toContain('계좌 → 체결」 에서 확인해 주세요');
  });
});

describe('★모의 현물·선물은 «가리킬 곳이 아예 없다»(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ)★', () => {
  for (const ac of ['spot', 'futures']) {
    it(`${ac} — 도는 회에도 「계좌 → 체결」 을 가리키지 않는다`, () => {
      const t = orderCheckLedgerText({ assetClass: ac, isMock: true, running: true });
      expect(t).toBe(paperEngineNoLedgerText(ac));
      // ★고치려던 바로 그 거짓말★
      expect(t).not.toBe(MOCK_ORDER_CHECK_LEDGER);
      expect(t).toContain('「계좌 → 체결」 에 뜨지 않습니다');
      // 0건인 장부 둘로 보내던 종전 문장도 아니다.
      expect(t).not.toBe(ORDER_CHECK_LEDGER);
      expect(t).not.toContain('미체결·체결 내역에서 확인해 주세요');
      // ★«없다»가 «안 나갔다»가 아니다(§178)★ testnet 으로 나갔을 수 있다.
      expect(t).toContain('안 나갔다는 뜻이 아닙니다');
    });

    it(`${ac} — 멎은 회에 「[시작] 하면 뜹니다」 를 적지 않는다(시작해도 안 뜬다)`, () => {
      const t = orderCheckLedgerText({ assetClass: ac, isMock: true, running: false });
      expect(t).toBe(paperEngineNoLedgerText(ac));
      expect(t).not.toBe(MOCK_STOPPED_ORDER_CHECK_LEDGER);
      expect(t).not.toContain('[시작]');
    });

    it(`${ac} — 도는지 «모르는» 회도 같은 말이다(세 회가 모두 같다)`, () => {
      const unknown = orderCheckLedgerText({ assetClass: ac, isMock: true });
      expect(unknown).toBe(paperEngineNoLedgerText(ac));
      expect(unknown).toBe(orderCheckLedgerText({ assetClass: ac, isMock: true, running: null }));
    });
  }

  it('칸 이름을 새로 짓지 않는다 — `openOrdersTitle` 한 벌 그대로다', () => {
    expect(paperEngineNoLedgerText('spot')).toContain('「거래소 미체결 주문」');
    expect(paperEngineNoLedgerText('futures')).toContain('「거래소 미체결 주문」');
  });

  // ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ (2026-09-18) ────────────────────────────────
  // 이 문장이 「확인할 곳이 없다」 고 단정한 근거(라우트가 모의를 한 덩어리로 갈랐다)가
  // `edadc8918` 로 사라졌다. PC 는 `ef1e19293` 에서 고쳤고, 폰만 그 거짓말을 하고 있었다.
  describe('★모의 현물·선물도 볼 곳이 하나 있다 — 「없다」 고 단정하지 않는다★', () => {
    for (const ac of ['spot', 'futures']) {
      it(`${ac} — 고객을 내보내지 않고 그 칸이 서는 탭을 가리킨다`, () => {
        const t = paperEngineNoLedgerText(ac);
        expect(t).toContain('「주문 → 정정/취소」');
        expect(t).toContain('「거래소 미체결 주문」');
        // ★고치려던 바로 그 거짓말★ 이 계좌가 testnet 에 붙어 있으면 그 칸은
        //   진짜 목록을 받는다(`instances.py` 의 `adapter_is_sandbox` 문).
        expect(t).not.toContain('확인할 곳이 없습니다');
        expect(t).not.toContain('거래소에 묻지 않습니다');
      });

      it(`${ac} — 그렇다고 «볼 수 있다» 고도 단정하지 않는다(§178)`, () => {
        const t = paperEngineNoLedgerText(ac);
        // 매수·매도 탭에는 그 칸이 아예 없어 이 문장을 짓는 순간 답을 받은 적이 없다.
        expect(t).toContain('사유 문장으로 답할 수 있습니다');
        expect(t).toContain('안 나갔다는 뜻이 아닙니다');
        // 「계좌 → 체결」 은 종전 그대로 **없는** 것이 참이다(어댑터에 `orders` 가 없다).
        expect(t).toContain('「계좌 → 체결」 에 뜨지 않습니다');
        // 빈 칸을 「안 나갔다」 로 읽지 않게 한 줄 더 적는다.
        expect(t).toContain('체결된 주문은 그 칸에 없습니다');
      });
    }

    it('★알림 본문에 그대로 실린다★ 판정은 종전 한 벌 그대로다', () => {
      const a = orderPlaceAlert({ ok: false }, undefined, {
        assetClass: 'spot',
        isMock: true,
        running: false,
      });
      expect(a.body).toContain('「주문 → 정정/취소」');
      expect(a.body).not.toContain('확인할 곳이 없습니다');
    });

    it('★모의 코인·모의 국내주식·실계좌는 이 회차에 0줄 바뀌지 않는다★', () => {
      expect(orderCheckLedgerText({ assetClass: 'crypto', isMock: true, running: true })).toBe(
        MOCK_ORDER_CHECK_LEDGER,
      );
      expect(orderCheckLedgerText({ assetClass: 'crypto', isMock: true, running: false })).toBe(
        MOCK_STOPPED_ORDER_CHECK_LEDGER,
      );
      expect(orderCheckLedgerText({ assetClass: 'spot', isMock: null })).toBe(ORDER_CHECK_LEDGER);
      // 번호 없는 접수는 이 갈래로 오지 않는다 — 종전 문장 글자 그대로다.
      expect(orderNoOrderNumberText({ assetClass: 'spot', isMock: true })).toBe(
        ORDER_NO_ORDER_NUMBER,
      );
    });
  });

  it('★모의 코인·모의 국내주식은 한 글자도 안 바뀐다★ 거긴 정말로 뜬다', () => {
    expect(orderCheckLedgerText({ assetClass: 'crypto', isMock: true, running: true })).toBe(
      MOCK_ORDER_CHECK_LEDGER,
    );
    expect(
      orderCheckLedgerText({ assetClass: 'stock', isMock: true, brokerType: 'mock', running: true }),
    ).toBe(MOCK_ORDER_CHECK_LEDGER);
    expect(orderCheckLedgerText({ assetClass: 'crypto', isMock: true, running: false })).toBe(
      MOCK_STOPPED_ORDER_CHECK_LEDGER,
    );
  });

  it('★실계좌·모르는 회는 0줄 바뀌지 않는다(§178)★', () => {
    for (const ac of ['spot', 'futures']) {
      // 실계좌 현물·선물은 종전 그대로 «거래소 미체결 주문» 칸을 가리킨다.
      const real = orderCheckLedgerText({ assetClass: ac, isMock: false, running: true });
      expect(real).toContain('「주문 → 정정/취소」');
      expect(real).not.toBe(paperEngineNoLedgerText(ac));
      // 모의인지 모르는 회는 종전 문장 글자 그대로다.
      expect(orderCheckLedgerText({ assetClass: ac, isMock: null })).toBe(ORDER_CHECK_LEDGER);
    }
  });

  it('판정 한 벌(`paperEngineOrderHasNoLedger`)이 문장과 같은 갈래를 본다', () => {
    expect(paperEngineOrderHasNoLedger({ isMock: true, assetClass: 'spot' })).toBe(true);
    expect(paperEngineOrderHasNoLedger({ isMock: true, assetClass: 'futures' })).toBe(true);
    expect(paperEngineOrderHasNoLedger({ isMock: true, assetClass: 'crypto' })).toBe(false);
    expect(paperEngineOrderHasNoLedger({ isMock: null, assetClass: 'spot' })).toBe(false);
    expect(paperEngineOrderHasNoLedger(null)).toBe(false);
  });

  it('★번호 없는 «접수» 는 이 갈래로 오지 않는다 — CCXT dict 는 id 가 있어야 ok 가 선다★', () => {
    // 그래서 `orderNoOrderNumberText` 는 이 회차에 **0줄 바뀌지 않는다**(§178 — 안
    // 고친 자리를 적어 둔다). 종전 문장 글자 그대로인 것을 못박는다.
    expect(orderNoOrderNumberText({ assetClass: 'spot', isMock: true })).toBe(ORDER_NO_ORDER_NUMBER);
  });

  it('알림 본문에 그대로 실린다(«모른다» 로 끝난 회)', () => {
    const a = orderPlaceAlert({ ok: false }, undefined, {
      assetClass: 'futures',
      isMock: true,
      running: true,
    });
    expect(a.title).toBe(ORDER_TITLE_REJECTED);
    expect(a.body).toContain(paperEngineNoLedgerText('futures'));
  });
});

// ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ (2026-09-18) ──────────────────────────────────
// 앞 회차는 「폰은 접수 시점에 testnet 인지 알 길이 없다」고 적고 «둘 중 하나일 수
// 있다» 는 애매한 말을 남겼다. 그 전제가 틀렸다 — 주문을 **방금 받은 그 어댑터**가
// 백엔드 손에 있어, 한 번 더 묻지 않고 응답에 실어 보낼 수 있다(`"sandbox"`).
describe('★testnet 에 붙은 모의 현물·선물은 이제 «볼 수 있다» 고 말한다★', () => {
  for (const ac of ['spot', 'futures']) {
    it(`${ac} — testnet 이면 「모의투자여도 실제 주문이 나갑니다」 를 먼저 적는다`, () => {
      const t = paperEngineNoLedgerText(ac, true);
      expect(t).toContain('모의투자여도');
      expect(t).toContain('testnet 으로 실제 주문이 나갑니다');
      // ★애매한 말이 사라진다★ 이 회는 어느 쪽인지 «안다».
      expect(t).not.toContain('사유 문장으로 답할 수 있습니다');
      expect(t).not.toContain('확인할 곳이 없습니다');
      // 갈 곳을 가리키고, 없는 것이 «안 나간 것» 이 아님까지 적는다.
      expect(t).toContain('「주문 → 정정/취소」');
      expect(t).toContain('「거래소 미체결 주문」');
      expect(t).toContain('체결된 주문은 그 칸에 없습니다');
      // 종전 문장과 **다른 말**이어야 한다(안 그러면 이 회차가 한 일이 없다).
      expect(t).not.toBe(paperEngineNoLedgerText(ac));
    });

    it(`${ac} — 말의 뼈대를 KIS 모의 갈래와 맞춘다(낱말 하나만 다르다)`, () => {
      const testnet = paperEngineNoLedgerText(ac, true);
      const kis = kisPaperOrderCheckText(ac);
      expect(testnet).toBe(kis.replace('거래소 모의투자 서버로', '거래소 testnet 으로'));
    });

    it(`${ac} — 못 붙은 회는 「확인할 곳이 없다」 고 단정한다`, () => {
      const t = paperEngineNoLedgerText(ac, false);
      expect(t).toContain('확인할 곳이 없습니다');
      expect(t).toContain('사유 문장으로 답합니다');
      // ★그래도 «안 나갔다» 고는 안 한다(§178)★ 제품 안 엔진이 받았다.
      expect(t).toContain('안 나갔다는 뜻이 아닙니다');
      expect(t).not.toContain('testnet');
      expect(t).not.toBe(paperEngineNoLedgerText(ac));
    });

    it(`${ac} — 모르는 회는 한 글자도 안 바뀐다`, () => {
      const was = paperEngineNoLedgerText(ac);
      expect(paperEngineNoLedgerText(ac, null)).toBe(was);
      expect(paperEngineNoLedgerText(ac, undefined)).toBe(was);
      expect(was).toContain('사유 문장으로 답할 수 있습니다');
    });

    it(`${ac} — 「어디서 보나」 한 벌이 그 값을 그대로 넘긴다`, () => {
      expect(orderCheckLedgerText({ assetClass: ac, isMock: true, sandbox: true }))
        .toBe(paperEngineNoLedgerText(ac, true));
      expect(orderCheckLedgerText({ assetClass: ac, isMock: true, sandbox: false }))
        .toBe(paperEngineNoLedgerText(ac, false));
      expect(orderCheckLedgerText({ assetClass: ac, isMock: true }))
        .toBe(paperEngineNoLedgerText(ac));
    });
  }

  it('★실계좌·KIS 모의·모의 코인은 이 값을 봐도 0글자 바뀐다★', () => {
    for (const sandbox of [true, false, null]) {
      expect(orderCheckLedgerText({ assetClass: 'crypto', isMock: true, sandbox }))
        .toBe(orderCheckLedgerText({ assetClass: 'crypto', isMock: true }));
      expect(orderCheckLedgerText({ assetClass: 'us_stock', isMock: true, sandbox }))
        .toBe(kisPaperOrderCheckText('us_stock'));
      expect(orderCheckLedgerText({ assetClass: 'crypto', isMock: false, sandbox }))
        .toBe(orderCheckLedgerText({ assetClass: 'crypto', isMock: false }));
    }
  });
});

describe('★응답의 `sandbox` — 불리언이 아닌 것은 전부 «모른다»★', () => {
  it('true·false 만 읽는다', () => {
    expect(orderResponseSandbox({ sandbox: true })).toBe(true);
    expect(orderResponseSandbox({ sandbox: false })).toBe(false);
  });

  it('없거나 딴 값이면 null — 옛 백엔드·그 속성이 없는 어댑터', () => {
    expect(orderResponseSandbox({ ok: true })).toBeNull();
    expect(orderResponseSandbox({ sandbox: null })).toBeNull();
    expect(orderResponseSandbox({ sandbox: 'true' })).toBeNull();
    expect(orderResponseSandbox({ sandbox: 1 })).toBeNull();
    expect(orderResponseSandbox(null)).toBeNull();
    expect(orderResponseSandbox('x')).toBeNull();
  });

  it('★화면은 배선을 하나도 안 냈는데 문장이 바뀐다★ — 값이 응답 안에 있다', () => {
    const account = { assetClass: 'futures', isMock: true };
    const testnet = orderPlaceAlert(
      { ok: false, sandbox: true },
      undefined,
      account,
    );
    expect(testnet.body).toContain('testnet 으로 실제 주문이 나갑니다');

    const inMemory = orderPlaceAlert(
      { ok: false, sandbox: false },
      undefined,
      account,
    );
    expect(inMemory.body).toContain('확인할 곳이 없습니다');

    // 옛 백엔드(키 없음) → 종전 문장 글자 그대로.
    const unknown = orderPlaceAlert(
      { ok: false },
      undefined,
      account,
    );
    expect(unknown.body).toContain('사유 문장으로 답할 수 있습니다');
    expect(testnet.body).not.toBe(unknown.body);
    expect(inMemory.body).not.toBe(unknown.body);
  });

  it('계좌를 안 넘긴 화면은 0글자 바뀌지 않는다', () => {
    const a = orderPlaceAlert({ ok: true, order_id: 'X1', sandbox: true });
    expect(a.body).toBe(orderPlaceAlert({ ok: true, order_id: 'X1' }).body);
  });
});

// ────────────────────────────────────────────────────────────────────────────
// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵞ¹ᵃ¹ — 번호를 **받은** 접수 회도 «어디서 보나» 를 말한다.
// ★목록이 헛돌지 않게 먼저 «정말 안 적었는가» 를 잰다★ 아래 첫 describe 가 그것이다.
// ────────────────────────────────────────────────────────────────────────────
describe('orderAcceptedWhereText — 가리킬 수 있는 회에만 한 줄', () => {
  it('KIS 모의투자(해외주식)는 그 칸을 가리키는 한 벌을 그대로 쓴다 — 새 문장 0개', () => {
    const acc = { assetClass: 'us_stock', isMock: true, brokerType: 'kis_overseas' }
    expect(orderAcceptedWhereText(acc)).toBe(kisPaperOrderCheckText('us_stock'))
  })

  it('모의 선물이 testnet 에 붙은 회(sandbox true)는 그 한 벌을 그대로 쓴다', () => {
    const acc = { assetClass: 'futures', isMock: true, brokerType: 'binance', sandbox: true }
    expect(orderAcceptedWhereText(acc)).toBe(paperEngineNoLedgerText('futures', true))
  })

  it('실계좌는 번호 없는 접수와 **같은** 문장을 쓴다 — 두 벌로 갈라지지 않는다', () => {
    const acc = { assetClass: 'crypto', isMock: false }
    const where = orderAcceptedWhereText(acc)
    expect(where).toBe(realAccountOpenOrdersWhereText('crypto'))
    // 번호 없는 접수 문장이 이 조각을 통째로 품는다(한 벌 증명).
    expect(orderNoOrderNumberText(acc)).toContain(where as string)
  })

  it('testnet 에 못 붙은/붙었는지 모르는 모의 현물·선물에는 한 줄도 안 세운다', () => {
    expect(orderAcceptedWhereText({ assetClass: 'spot', isMock: true, brokerType: 'binance', sandbox: false })).toBeNull()
    expect(orderAcceptedWhereText({ assetClass: 'spot', isMock: true, brokerType: 'binance', sandbox: null })).toBeNull()
    expect(orderAcceptedWhereText({ assetClass: 'futures', isMock: true, brokerType: 'binance' })).toBeNull()
  })

  it('모의인지 모르는 계좌·안 넘긴 계좌는 침묵한다(그 문장들은 「접수됐는지」 를 묻는 말이다)', () => {
    expect(orderAcceptedWhereText({ assetClass: 'crypto', isMock: null })).toBeNull()
    expect(orderAcceptedWhereText(null)).toBeNull()
    expect(orderAcceptedWhereText(undefined)).toBeNull()
  })

  it('★모의 코인은 이제 침묵하지 않는다 — «도는지» 와 무관하다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵃ)★', () => {
    for (const running of [true, false, null, undefined]) {
      expect(orderAcceptedWhereText({ assetClass: 'crypto', isMock: true, running }))
        .toBe(paperEngineSettledText('crypto'))
    }
  })

  it('물어볼 수 없는 자산군(파생)은 실계좌여도 침묵한다', () => {
    expect(orderAcceptedWhereText({ assetClass: 'derivatives', isMock: false })).toBeNull()
  })
})

describe('orderPlaceAlert 접수 갈래 — 번호 옆에 «어디서 보나» 가 선다', () => {
  it('★고치기 전에는 없던 줄이다★ 모의 선물 testnet 접수가 이제 그 칸을 가리킨다', () => {
    const r = orderPlaceAlert(
      { ok: true, order_id: 'X1', sandbox: true },
      undefined,
      { assetClass: 'futures', isMock: true, brokerType: 'binance' },
    )
    expect(r.outcome).toBe('accepted')
    expect(r.body).toContain('주문번호: X1')
    expect(r.body).toContain(paperEngineNoLedgerText('futures', true))
    // 접수된 회에 「확인할 곳이 없습니다」 가 서면 안 된다.
    expect(r.body).not.toContain('확인할 곳이 없습니다')
  })

  it('실계좌 접수도 그 칸을 가리킨다 — 번호와 함께', () => {
    const r = orderPlaceAlert({ ok: true, order_id: 'A7' }, undefined, { assetClass: 'crypto', isMock: false })
    expect(r.body).toContain('주문번호: A7')
    expect(r.body).toContain(realAccountOpenOrdersWhereText('crypto'))
  })

  it('응답의 sandbox 가 계좌보다 세다 — 서버가 재서 보낸 값이다', () => {
    const r = orderPlaceAlert(
      { ok: true, order_id: 'X2', sandbox: false },
      undefined,
      { assetClass: 'spot', isMock: true, brokerType: 'binance', sandbox: true },
    )
    expect(r.body).toBe('주문번호: X2')
  })

  it('가리킬 곳이 없는 계좌는 종전 그대로 한 줄이다 — 한 글자도 안 바뀐다', () => {
    // 모의인지 모르는 계좌 — 여기서 단정하면 없는 사실을 주장하는 것이 된다.
    expect(orderPlaceAlert({ ok: true, order_id: 'B1' }, undefined, { assetClass: 'crypto', isMock: null }).body)
      .toBe('주문번호: B1')
    expect(orderPlaceAlert({ ok: true, order_id: 'B2' }).body).toBe('주문번호: B2')
    expect(orderPlaceAlert({ ok: true, order_id: 'B3' }, '매수 AAPL 1주').body).toBe('매수 AAPL 1주\n주문번호: B3')
  })

  it('번호 없는 접수·거절·불명 갈래는 0줄 바뀌지 않는다', () => {
    const acc = { assetClass: 'crypto', isMock: false }
    expect(orderPlaceAlert({ ok: true }, undefined, acc).body).toBe(orderNoOrderNumberText(acc))
    const rej = orderPlaceAlert({ ok: false, message: '잔고가 부족합니다' }, undefined, acc)
    expect(rej.body).toBe('잔고가 부족합니다')
    const unk = orderPlaceAlert({}, undefined, acc)
    expect(unk.body).toBe(`${ORDER_OUTCOME_UNKNOWN}\n${orderCheckLedgerText(acc)}`)
  })
})

// ────────────────────────────────────────────────────────────────────────────
// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ — 폰도 «인메모리 모의가 벌써 체결한» 주문을 안다.
// PC 는 앞 회차(`c199732ab`)가 같은 자리를 닫았고 폰만 0줄이었다. 재료(`filled`)는
// 그때 백엔드가 이미 실어 보내기 시작했다(`instances.py` 의 `"filled"`).
// ────────────────────────────────────────────────────────────────────────────
describe('★응답의 `filled` — 잰 수만 «체결» 로 읽는다★', () => {
  it('0 보다 큰 수만 읽는다', () => {
    expect(orderResponseFilled({ filled: 3 })).toBe(3);
    expect(orderResponseFilled({ filled: 0.01 })).toBe(0.01);
  });

  it('없거나 0·딴 값이면 null — 옛 백엔드·`filled` 를 안 내는 어댑터(모의 선물·KIS·업비트)', () => {
    expect(orderResponseFilled({ ok: true })).toBeNull();
    expect(orderResponseFilled({ filled: null })).toBeNull();
    expect(orderResponseFilled({ filled: 0 })).toBeNull();
    expect(orderResponseFilled({ filled: -1 })).toBeNull();
    expect(orderResponseFilled({ filled: '3' })).toBeNull();
    expect(orderResponseFilled({ filled: NaN })).toBeNull();
    expect(orderResponseFilled({ filled: Infinity })).toBeNull();
    expect(orderResponseFilled(null)).toBeNull();
    expect(orderResponseFilled('x')).toBeNull();
  });

  it('한 벌로 가른다 — 화면·응답이 같은 규칙을 쓴다', () => {
    expect(measuredFilledQty(2)).toBe(2);
    expect(measuredFilledQty(0)).toBeNull();
    expect(measuredFilledQty(undefined)).toBeNull();
  });
});

describe('paperEngineNoLedgerText — 이미 체결된 회는 «확인할 곳이 없다» 로 끝내지 않는다', () => {
  for (const ac of ['spot', 'futures']) {
    it(`${ac} — 체결 수량이 온 회는 그 수를 적고 «없다» 를 안 쓴다`, () => {
      const t = paperEngineNoLedgerText(ac, false, 0.5);
      expect(t).toBe(paperEngineCcxtFilledText(ac, 0.5));
      expect(t).toContain('접수 즉시 체결했습니다(체결 수량 0.5개)');
      expect(t).toContain('걸려 있는 주문이 아니라');
      expect(t).not.toContain('확인할 곳이 없습니다');
      // ★«안 나갔다» 로 읽히는 말이 한 줄도 없어야 한다 — 고치려던 바로 그 실패다.
      expect(t).not.toContain('사유 문장');
      expect(t).not.toBe(paperEngineNoLedgerText(ac, false));
    });

    it(`${ac} — 모르는 회(«키 없음»·0·testnet)는 한 글자도 안 바뀐다`, () => {
      expect(paperEngineNoLedgerText(ac, false, null)).toBe(paperEngineNoLedgerText(ac, false));
      expect(paperEngineNoLedgerText(ac, false, 0)).toBe(paperEngineNoLedgerText(ac, false));
      expect(paperEngineNoLedgerText(ac, false, undefined)).toBe(paperEngineNoLedgerText(ac, false));
      // testnet 에 붙은 회·모르는 회는 이 값을 봐도 종전 문장 그대로다.
      expect(paperEngineNoLedgerText(ac, true, 3)).toBe(paperEngineNoLedgerText(ac, true));
      expect(paperEngineNoLedgerText(ac, null, 3)).toBe(paperEngineNoLedgerText(ac));
    });

    it(`${ac} — 「어디서 보나」 한 벌이 그 값을 그대로 넘긴다`, () => {
      expect(orderCheckLedgerText({ assetClass: ac, isMock: true, sandbox: false, filled: 2 }))
        .toBe(paperEngineNoLedgerText(ac, false, 2));
    });
  }
});

describe('orderAcceptedWhereText·orderPlaceAlert — 번호가 온 회가 바로 그 고객이다', () => {
  // ★인메모리 모의 현물은 번호가 늘 온다★ `SpotCCXTAdapter` 의 모의 갈래는
  //   `id: "mock-spot-…"` 를 돌려준다 — 그래서 번호 갈래가 실제로 지나는 자리다.
  const spot = { assetClass: 'spot', isMock: true, brokerType: 'binance' };

  it('★고치기 전에는 없던 줄이다★ 체결까지 끝난 회를 그렇게 말한다', () => {
    expect(orderAcceptedWhereText({ ...spot, sandbox: false, filled: 0.01 }))
      .toBe(paperEngineCcxtFilledText('spot', 0.01));
    const r = orderPlaceAlert(
      { ok: true, order_id: 'mock-spot-buy-BTC/USDT', sandbox: false, filled: 0.01 },
      undefined,
      spot,
    );
    expect(r.outcome).toBe('accepted');
    expect(r.body).toContain('주문번호: mock-spot-buy-BTC/USDT');
    expect(r.body).toContain(paperEngineCcxtFilledText('spot', 0.01));
    expect(r.body).not.toContain('확인할 곳이 없습니다');
  });

  it('모의 선물(`filled` 키 없음)은 종전 그대로 한 줄이다 — 자산군으로 넘겨짚지 않는다', () => {
    const futures = { assetClass: 'futures', isMock: true, brokerType: 'binance' };
    expect(orderAcceptedWhereText({ ...futures, sandbox: false })).toBeNull();
    expect(orderPlaceAlert({ ok: true, order_id: 'F1', sandbox: false }, undefined, futures).body)
      .toBe('주문번호: F1');
  });

  it('testnet 에 붙은 회·모르는 회는 이 값을 봐도 0글자 바뀐다', () => {
    expect(orderAcceptedWhereText({ ...spot, sandbox: true, filled: 3 }))
      .toBe(paperEngineNoLedgerText('spot', true));
    expect(orderAcceptedWhereText({ ...spot, filled: 3 })).toBeNull();
    expect(orderAcceptedWhereText({ ...spot, sandbox: false, filled: 0 })).toBeNull();
  });

  it('★실계좌·KIS 모의·모의 코인은 이 값을 봐도 0글자 바뀐다★', () => {
    for (const filled of [3, 0, null]) {
      expect(orderPlaceAlert({ ok: true, order_id: 'R1', filled }, undefined, { assetClass: 'crypto', isMock: false }).body)
        .toBe(orderPlaceAlert({ ok: true, order_id: 'R1' }, undefined, { assetClass: 'crypto', isMock: false }).body);
      expect(orderAcceptedWhereText({ assetClass: 'us_stock', isMock: true, brokerType: 'kis_overseas', filled }))
        .toBe(kisPaperOrderCheckText('us_stock'));
      expect(orderAcceptedWhereText({ assetClass: 'crypto', isMock: null, filled })).toBeNull();
    }
  });

  it('★모의 코인은 그 값을 읽어 «얼마에 몇 개» 를 적는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵃ)★', () => {
    const r = orderPlaceAlert(
      { ok: true, order_id: 'P1A2', filled: 0.5, filled_price: 27123.45 },
      undefined,
      { assetClass: 'crypto', isMock: true, running: true },
    );
    expect(r.body).toContain('주문번호: P1A2');
    // 수량 단위 「개」는 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵇ 에서 붙었다 — 체결 카드와 같은 한 벌이다.
    expect(r.body).toContain('체결 수량 0.5개 · 체결단가 27,123.45 KRW');
    // 재지 못한 값은 한 글자도 안 적는다.
    expect(orderPlaceAlert({ ok: true, order_id: 'P1A3', filled: 0 }, undefined,
      { assetClass: 'crypto', isMock: true }).body)
      .toBe(`주문번호: P1A3
${PAPER_ENGINE_SETTLED_TEXT}.`);
  });

  it('계좌를 안 넘긴 화면은 0글자 바뀌지 않는다', () => {
    expect(orderPlaceAlert({ ok: true, order_id: 'X9', filled: 3 }).body)
      .toBe(orderPlaceAlert({ ok: true, order_id: 'X9' }).body);
  });
});

// ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ²ᵅ¹ᵃ²ᵃ¹ — 폰도 «얼마에» 를 말한다(PC 는 `b38758d63` 부터).
describe('paperEngineCcxtFilledText — 체결단가', () => {
  it('★고치기 전에는 없던 말이다★ 잰 단가가 온 회는 그 수를 적는다', () => {
    const t = paperEngineCcxtFilledText('spot', 0.5, 27123.45);
    expect(t).toContain('접수 즉시 체결했습니다(체결 수량 0.5개 · 체결단가 27,123.45 USDT)');
    // 종전 문장(수량만)과 **달라야** 한다 — 안 그러면 이 회차가 아무것도 안 한 것이다.
    expect(t).not.toBe(paperEngineCcxtFilledText('spot', 0.5));
    // 붙는 것은 단가 한 토막뿐이다 — 뒷말은 한 글자도 안 바뀐다.
    expect(t).toContain('걸려 있는 주문이 아니라 「주문 → 정정/취소」 탭의');
  });

  it('★0 을 «0 에 체결» 로 읽지 않는다(§178)★ 못 잰 회는 한 글자도 안 바뀐다', () => {
    const base = paperEngineCcxtFilledText('spot', 0.5);
    for (const px of [0, -1, NaN, Infinity, null, undefined]) {
      expect(paperEngineCcxtFilledText('spot', 0.5, px as number | null)).toBe(base);
    }
    expect(base).toContain('(체결 수량 0.5개)');
    expect(base).not.toContain('체결단가');
  });

  it('★단위를 넘겨짚지 않는다★ 모르는 자산군은 수만 적는다', () => {
    expect(paperEngineCcxtFilledText('futures', 1, 42.5)).toContain('체결단가 42.5 USDT');
    expect(paperEngineCcxtFilledText('crypto', 1, 95000000)).toContain('체결단가 95,000,000 KRW');
    // ★국내주식은 이제 「원」 을 적는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᶜ)★ 이 함수에 그
    //   자산군이 오지는 않지만(모의 현물·선물 전용) 단가 표기는 한 벌이라 같이 움직인다.
    const stock = paperEngineCcxtFilledText('stock', 1, 70000);
    expect(stock).toContain('체결단가 70,000원)');
    expect(stock).not.toContain('KRW');
    // 달러·빈 자산군은 여전히 수만 적는다 — 「185.32」 를 「원」 으로 읽게 두지 않는다.
    for (const ac of ['us_stock', 'derivatives', '']) {
      const t = paperEngineCcxtFilledText(ac, 1, 185.32);
      expect(t).toContain('체결단가 185.32)');
      expect(t).not.toContain('원');
      expect(t).not.toContain('USDT');
    }
  });

  it('★미세 단가를 「0」 으로 지우지 않는다★ 소수 8자리까지 버리지 않는다 — PC 와 같은 표다', () => {
    expect(paperEngineCcxtFilledText('spot', 100, 0.00001234)).toContain('체결단가 0.00001234 USDT');
    // 이 앱의 시세 표(유효숫자 6자리)였다면 반올림해 지웠을 자리다.
    expect(paperEngineCcxtFilledText('spot', 1, 27123.456789))
      .toContain('체결단가 27,123.456789 USDT');
  });
});

describe('orderResponseFilledPrice — 값은 우리가 짓지 않는다', () => {
  it('서버가 실어 보낸 `filled_price` 만 읽는다', () => {
    expect(orderResponseFilledPrice({ filled_price: 27123.45 })).toBe(27123.45);
    expect(orderResponseFilledPrice({ filled_price: 0.00001234 })).toBe(0.00001234);
  });

  it('수로 안 읽히는 것은 전부 «모른다» 다 — 요청가(`price`)를 보지 않는다', () => {
    expect(orderResponseFilledPrice({ ok: true })).toBeNull();
    expect(orderResponseFilledPrice({ filled_price: null })).toBeNull();
    expect(orderResponseFilledPrice({ filled_price: 0 })).toBeNull();
    expect(orderResponseFilledPrice({ filled_price: -1 })).toBeNull();
    expect(orderResponseFilledPrice({ filled_price: '27123' })).toBeNull();
    expect(orderResponseFilledPrice({ filled_price: NaN })).toBeNull();
    expect(orderResponseFilledPrice(null)).toBeNull();
    expect(orderResponseFilledPrice('x')).toBeNull();
    // 「요청한 가격」 은 체결단가가 아니다 — 그 키를 읽으면 시장가 회에 0 이 온다.
    expect(orderResponseFilledPrice({ price: 27123.45 })).toBeNull();
  });
});

describe('폰 접수 문구가 응답의 단가를 그대로 싣는다', () => {
  const spot = { assetClass: 'spot', isMock: true, brokerType: 'binance' };

  it('번호가 온 접수 회 — 「주문번호」 아래 줄이 단가까지 말한다', () => {
    const r = orderPlaceAlert(
      { ok: true, order_id: 'mock-spot-buy-BTC/USDT', sandbox: false, filled: 0.01, filled_price: 27123.45 },
      undefined,
      spot,
    );
    expect(r.outcome).toBe('accepted');
    expect(r.body).toContain('체결 수량 0.01개 · 체결단가 27,123.45 USDT');
    expect(r.body).toContain(paperEngineCcxtFilledText('spot', 0.01, 27123.45));
  });

  it('「어디서 보나」·「무슨 장부」 두 벌이 같은 단가를 적는다 — 한 화면이 갈라지지 않는다', () => {
    const acc = { ...spot, sandbox: false, filled: 0.01, filledPrice: 27123.45 };
    expect(orderAcceptedWhereText(acc)).toBe(paperEngineCcxtFilledText('spot', 0.01, 27123.45));
    expect(orderCheckLedgerText(acc)).toBe(paperEngineNoLedgerText('spot', false, 0.01, 27123.45));
    expect(orderCheckLedgerText(acc)).toContain('체결단가 27,123.45 USDT');
  });

  it('★안 바뀌는 자리★ 단가가 없는 응답은 앞 회차 글자 그대로다', () => {
    const noPx = { ok: true, order_id: 'M1', sandbox: false, filled: 0.01 };
    expect(orderPlaceAlert(noPx, undefined, spot).body)
      .toBe(orderPlaceAlert({ ...noPx, filled_price: 0 }, undefined, spot).body);
    expect(orderPlaceAlert(noPx, undefined, spot).body).not.toContain('체결단가');
    // testnet 갈래(실제 주문이 나간 회)는 단가가 와도 0줄 바뀌지 않는다.
    expect(orderPlaceAlert({ ok: true, order_id: 'T1', sandbox: true, filled_price: 9 }, undefined, spot).body)
      .toBe(orderPlaceAlert({ ok: true, order_id: 'T1', sandbox: true }, undefined, spot).body);
  });

  it('계좌를 안 넘긴 화면은 단가가 와도 0글자 바뀌지 않는다', () => {
    expect(orderPlaceAlert({ ok: true, order_id: 'X9', filled: 3, filled_price: 10 }).body)
      .toBe(orderPlaceAlert({ ok: true, order_id: 'X9' }).body);
  });
});

// ────────────────────────────────────────────────────────────────────────────
// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ · ᵇ¹ᵃ — 제품 안 가상엔진(MockBroker 계열)이 받은 주문.
// 여태 「주문번호: P1A2B3C4」 한 줄이었고, 번호를 못 받은 회는 0건인 장부를 가리켰다.
// ────────────────────────────────────────────────────────────────────────────
describe('★모의 코인·모의 국내주식(증권사 mock) — 접수 즉시 확정된 주문★', () => {
  it('갈래 판정은 «MockBroker 계열» 만 잡는다 — 모의 현물·선물은 아니다', () => {
    expect(paperEngineSettledOrder({ assetClass: 'crypto', isMock: true })).toBe(true);
    expect(paperEngineSettledOrder({ assetClass: 'stock', isMock: true, brokerType: 'mock' })).toBe(true);
    for (const acct of [
      { assetClass: 'spot', isMock: true },
      { assetClass: 'futures', isMock: true },
      // KIS 모의투자는 실제 서버라 정정·취소할 주문이 실재한다.
      { assetClass: 'us_stock', isMock: true },
      { assetClass: 'stock', isMock: true, brokerType: 'hantu' },
      // 모르는 회는 «아니다» 다(§178) — 증권사를 못 받은 모의 국내주식 포함.
      { assetClass: 'stock', isMock: true },
      { assetClass: 'crypto', isMock: null },
      { assetClass: 'crypto', isMock: false },
      { assetClass: '', isMock: true },
    ]) {
      expect(paperEngineSettledOrder(acct)).toBe(false);
    }
    expect(paperEngineSettledOrder(null)).toBe(false);
    expect(paperEngineSettledOrder(undefined)).toBe(false);
  });

  it('★재지 못한 값은 한 글자도 안 적는다(§178)★', () => {
    // 수량을 못 쟀으면 «확정된다» 는 사실만.
    for (const filled of [0, null, undefined, NaN, '3' as unknown as number]) {
      expect(paperEngineSettledText('crypto', filled)).toBe(`${PAPER_ENGINE_SETTLED_TEXT}.`);
    }
    // 단가를 못 쟀으면 수량만.
    for (const px of [0, null, undefined, NaN]) {
      expect(paperEngineSettledText('crypto', 3, px)).toBe(
        `이 주문은 접수 즉시 체결됐습니다(체결 수량 3개). ${PAPER_ENGINE_SETTLED_TEXT}.`,
      );
    }
  });

  it('★단위를 넘겨짚지 않는다★ 코인KR 은 KRW · 국내주식은 원(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᶜ)', () => {
    expect(paperEngineSettledText('crypto', 0.5, 27123.45)).toContain('체결단가 27,123.45 KRW');
    expect(paperEngineSettledText('stock', 10, 70000)).toContain('체결단가 70,000원');
    expect(paperEngineSettledText('stock', 10, 70000)).not.toContain('KRW');
    // ★반올림하지 않는다★ `scheduledPriceText`·`paperMoney` 는 1,000원 이상을
    //   `Math.round` 로 지운다 — 체결단가는 잰 값이라 자리를 버릴 수 없다.
    expect(paperEngineSettledText('stock', 1, 70000.5)).toContain('체결단가 70,000.5원');
  });

  it('★수량에 단위가 붙는다 — 3주와 3개가 같은 글자였다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵇ)★', () => {
    expect(paperEngineSettledText('stock', 3, 70000)).toContain('체결 수량 3주');
    expect(paperEngineSettledText('crypto', 0.5, 27123.45)).toContain('체결 수량 0.5개');
    // 체결 카드와 **같은 한 벌**이다 — 두 곳이 갈라지면 같은 체결을 다른 단위로 읽는다.
    expect(paperEngineSettledText('stock', 3)).toContain(`체결 수량 ${fillQtyText(3, 'stock')}`);
    expect(paperEngineSettledText('crypto', 0.5)).toContain(`체결 수량 ${fillQtyText(0.5, 'crypto')}`);
  });

  it('★모르는 자산군에 「개」 를 지어내지 않는다(§178)★', () => {
    // `scheduledQtyText` 의 기본값은 「개」 다 — 그대로 부르면 국내주식 3주가 「3개」 가
    // 된다. `fillQtyText` 를 쓰는 이유가 이 갈래다.
    for (const ac of [null, undefined, '']) {
      const t = paperEngineSettledText(ac, 3, 70000);
      expect(t).toContain('체결 수량 3 ·');
      expect(t).not.toContain('3개');
      expect(t).not.toContain('3주');
    }
  });

  it('★뒷문장은 서버가 이미 하는 말이다 — 새로 짓지 않았다★', () => {
    // `MockBroker.modify_order` 의 답과 같은 사실. 글자는 PC 와 한 벌이다.
    expect(PAPER_ENGINE_SETTLED_TEXT).toBe(
      '모의투자는 접수 즉시 체결/미체결이 확정되어 정정·취소할 주문이 없습니다',
    );
  });

  it('부분체결이 고객 눈에 보인다 — 요청 수량과 체결 수량이 갈린 회', () => {
    const r = orderPlaceAlert(
      { ok: true, order_id: 'P9', filled: 3, filled_price: 70100 },
      '매수 005930 10주 @70,000',
      { assetClass: 'stock', isMock: true, brokerType: 'mock', running: true },
    );
    expect(r.outcome).toBe('accepted');
    expect(r.body).toContain('매수 005930 10주 @70,000');
    expect(r.body).toContain('체결 수량 3주 · 체결단가 70,100원');
  });

  it('번호를 못 받은 회도 같은 말을 한다 — 죽은 「미체결 목록」 은 0글자다', () => {
    const acct = { assetClass: 'crypto', isMock: true, filled: 0.5, filled_price: null };
    const t = orderNoOrderNumberText(acct);
    expect(t).toContain(NO_ORDER_NUMBER_HEAD);
    expect(t).toContain('체결 수량 0.5');
    expect(t).not.toContain('미체결 목록에서');
  });
});

// ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵇ¹ᵇ¹ — 모의 현물·선물의 체결 «수량» 에도 단위가 붙는다.
describe('paperEngineCcxtFilledText — 체결 수량 단위', () => {
  // ★고객이 겪던 실패★ 앞 회차(`e16a3bd80`)가 단위를 붙인 곳은 바로 옆
  //   `paperEngineSettledText`(모의 코인·모의 국내주식)였고, **모의 현물·선물**이
  //   지나는 이 자리만 「체결 수량 0.5」 로 끝났다 — 한 앱 안에서 앞뒤가 달랐다.
  it('★고치기 전에는 없던 말이다★ 수량에 단위를 적는다', () => {
    expect(paperEngineCcxtFilledText('spot', 0.5)).toContain('체결 수량 0.5개');
    expect(paperEngineCcxtFilledText('futures', 1)).toContain('체결 수량 1개');
    expect(paperEngineCcxtFilledText('stock', 3)).toContain('체결 수량 3주');
    expect(paperEngineCcxtFilledText('kr_futures', 2)).toContain('체결 수량 2계약');
  });

  // ★모르면 지어내지 않는다(§178)★ 「개」 를 기본값으로 붙이면 미국주식 3주가
  //   「3개」 가 된다 — 그 갈래를 가르는 것이 `fillQtyText` 의 규약이다.
  it('자산군을 못 받은 회는 단위 없이 수만 적는다', () => {
    for (const ac of [null, undefined, '', '   ']) {
      const t = paperEngineCcxtFilledText(ac, 0.5);
      expect(t).toContain('체결 수량 0.5)');
      expect(t).not.toContain('0.5개');
    }
  });

  // ★표기를 새로 짓지 않는다★ 체결 카드가 쓰는 한 벌을 그대로 부른다.
  //   PC 사본과 갈라지지 않는지는 `scripts/check_qty_text_parity.py` 가 잰다.
  it('체결 카드와 같은 한 벌로 적는다 — 새 표기가 아니다', () => {
    for (const [ac, qty] of [['spot', 0.5], ['stock', 3], ['futures', 1]] as const) {
      expect(paperEngineCcxtFilledText(ac, qty)).toContain(`체결 수량 ${fillQtyText(qty, ac)}`);
    }
  });

  // ★배선★ 이 문구로 들어오는 입구는 `paperEngineNoLedgerText`(sandbox === false) 다.
  it('«확인할 곳이 없다» 를 대신하는 갈래도 같은 글자를 쓴다', () => {
    for (const ac of ['spot', 'futures']) {
      expect(paperEngineNoLedgerText(ac, false, 0.5)).toContain('체결 수량 0.5개');
    }
  });

  // ★안 바뀌는 자리★ 단가 갈래·뒷말은 앞 회차 글자 그대로다.
  it('단가와 뒷말은 한 글자도 안 바뀐다', () => {
    const t = paperEngineCcxtFilledText('spot', 0.5, 27123.45);
    expect(t).toContain('체결단가 27,123.45 USDT');
    expect(t).toContain('걸려 있는 주문이 아니라 「주문 → 정정/취소」 탭의');
  });
});

// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ² — 국내주식 HTS(OCX) 모의는 브리지에 닿지 않는다.
describe('OCX 모의 국내주식 — 세 마디가 다 거짓이던 문장이 사라진다', () => {
  const ocx = (running: boolean | null) => ({
    assetClass: 'stock', isMock: true, brokerType: 'kiwoom', connectionType: 'ocx', running,
  });

  it('더 이상 «증권사 모의투자 서버» 라고 말하지 않는다', () => {
    expect(kisPaperOrderCheckPointsToPanel(ocx(true))).toBe(false);
    const t = orderCheckLedgerText(ocx(true));
    expect(t).not.toContain('증권사 모의투자 서버');
    expect(t).not.toContain('증권사 미체결 주문');
  });

  it('도는 계좌는 「계좌 → 체결」 을 가리킨다 — 그 탭에 정말로 뜬다', () => {
    expect(orderCheckLedgerText(ocx(true))).toBe(MOCK_ORDER_CHECK_LEDGER);
  });

  it('멎은 계좌는 «이 앱에 확인할 곳이 없다» 고 말한다', () => {
    expect(orderCheckLedgerText(ocx(false))).toBe(MOCK_STOPPED_ORDER_CHECK_LEDGER);
  });

  it('접수된 회는 «접수 즉시 확정» 을 적는다 — 증권사 mock 계좌와 같은 말이다', () => {
    expect(paperEngineSettledOrder(ocx(true))).toBe(true);
    expect(orderAcceptedWhereText(ocx(true))).toContain(PAPER_ENGINE_SETTLED_TEXT);
  });

  it('OpenAPI 한투 모의는 한 글자도 안 바뀐다 — 그쪽은 실제 KIS 서버다', () => {
    const openapi = {
      assetClass: 'stock', isMock: true, brokerType: 'hantu', connectionType: 'openapi', running: true,
    };
    expect(kisPaperOrderCheckPointsToPanel(openapi)).toBe(true);
    expect(orderCheckLedgerText(openapi)).toBe(kisPaperOrderCheckText('stock'));
  });

  it('연결 방식을 못 받은 회도 한 글자도 안 바뀐다(§178 — 모르면 안 가른다)', () => {
    const unknown = { assetClass: 'stock', isMock: true, brokerType: 'kiwoom', running: true };
    expect(orderCheckLedgerText(unknown)).toBe(kisPaperOrderCheckText('stock'));
  });

  it('실계좌 OCX 는 브리지로 진짜 나가므로 종전 그대로다', () => {
    const live = { ...ocx(true), isMock: false };
    expect(orderCheckLedgerText(live)).not.toBe(MOCK_ORDER_CHECK_LEDGER);
  });
});

describe('★Alpaca 모의 — 실제로 나가는데 그 칸은 답하지 못한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ)★', () => {
  const alpaca = { isMock: true, assetClass: 'us_stock', brokerType: 'alpaca' };
  const kisUs = { isMock: true, assetClass: 'us_stock', brokerType: 'kis_us' };

  it('그 칸을 더는 짚지 않는다', () => {
    expect(kisPaperOrderCheckPointsToPanel(alpaca)).toBe(false);
    expect(paperNoOpenOrdersPanelOrderCheck(alpaca)).toBe(true);
  });

  it('`kis_us` 는 종전 그대로 그 칸을 짚는다 — 한 글자도 안 바뀐다', () => {
    expect(kisPaperOrderCheckPointsToPanel(kisUs)).toBe(true);
    expect(orderCheckLedgerText(kisUs)).toBe(kisPaperOrderCheckText('us_stock'));
  });

  it('★세 마디가 다 참이다★ 나간다 · 그 칸은 사유만 답한다 · 체결 탭에도 없다', () => {
    const t = orderCheckLedgerText(alpaca);
    expect(t).toBe(paperNoOpenOrdersPanelText('us_stock'));
    expect(t).toContain('모의투자여도 증권사 모의투자 서버로 실제 주문이 나갑니다');
    expect(t).toContain('미체결 조회가 없어');
    expect(t).toContain('사유 문장으로 답합니다');
    expect(t).toContain('앱 「계좌 → 체결」 에도 남지 않아');
    expect(t).toContain('안 나갔다는 뜻이 아닙니다');
  });

  it('★«확인해 주세요» 로 빈 칸에 보내지 않는다★ 고치려던 바로 그 실패다', () => {
    const t = orderCheckLedgerText(alpaca);
    expect(t).not.toContain('칸에서 확인해 주세요');
    expect(t).not.toContain('「계좌 → 체결」 에서 확인해 주세요');
  });

  it('★«안 나갔다» 고도 하지 않는다(§178)★ 그 주문은 정말로 나갔다', () => {
    expect(orderCheckLedgerText(alpaca)).not.toContain('나가지 않았습니다');
  });

  it('모의 한 덩어리(`MOCK_ORDER_CHECK_LEDGER`)로 떨어지지 않는다 — 그 탭도 0건이다', () => {
    expect(orderCheckLedgerText(alpaca)).not.toBe(MOCK_ORDER_CHECK_LEDGER);
    expect(orderCheckLedgerText({ ...alpaca, running: true })).toBe(paperNoOpenOrdersPanelText('us_stock'));
    expect(orderCheckLedgerText({ ...alpaca, running: false })).toBe(paperNoOpenOrdersPanelText('us_stock'));
    expect(orderCheckLedgerText({ ...alpaca, running: false })).not.toBe(MOCK_STOPPED_ORDER_CHECK_LEDGER);
  });

  it('번호를 못 받은 회도 같은 말을 한다 — 머리만 붙는다', () => {
    expect(orderNoOrderNumberText(alpaca)).toBe(
      `${NO_ORDER_NUMBER_HEAD} ` + paperNoOpenOrdersPanelText('us_stock'),
    );
    expect(orderNoOrderNumberText(alpaca)).not.toBe(kisPaperNoOrderNumberText('us_stock'));
  });

  it('★번호가 온 회엔 한 줄도 안 세운다★ 아는 사실을 모르는 사실로 덮지 않는다', () => {
    expect(orderAcceptedWhereText(alpaca)).toBeNull();
    // `kis_us` 는 종전 그대로 그 칸을 가리킨다.
    expect(orderAcceptedWhereText(kisUs)).toBe(kisPaperOrderCheckText('us_stock'));
  });

  it('★안 잰 id·증권사 모르는 회는 종전 문구 그대로다(§178)★', () => {
    const unknown = { isMock: true, assetClass: 'us_stock' };
    expect(paperNoOpenOrdersPanelOrderCheck(unknown)).toBe(false);
    expect(orderCheckLedgerText(unknown)).toBe(kisPaperOrderCheckText('us_stock'));
    for (const bt of ['tdameritrade', 'ibkr', 'schwab', 'kis_overseas']) {
      const acc = { isMock: true, assetClass: 'us_stock', brokerType: bt };
      expect(orderCheckLedgerText(acc)).toBe(kisPaperOrderCheckText('us_stock'));
    }
  });

  it('국내주식·코인은 0줄 바뀐다', () => {
    const hantu = { isMock: true, assetClass: 'stock', brokerType: 'hantu' };
    expect(orderCheckLedgerText(hantu)).toBe(kisPaperOrderCheckText('stock'));
    const coin = { isMock: true, assetClass: 'crypto', brokerType: 'upbit', running: true };
    expect(orderCheckLedgerText(coin)).toBe(MOCK_ORDER_CHECK_LEDGER);
  });

  it('실계좌 Alpaca 는 0줄 바뀐다 — 그 칸을 가리킨다', () => {
    const live = { ...alpaca, isMock: false };
    expect(paperNoOpenOrdersPanelOrderCheck(live)).toBe(false);
    expect(orderCheckLedgerPointsToPanel(live)).toBe(true);
  });
});


/* ── 그 칸이 답하지 «못하는» 실계좌 (2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵝ) ──────────
 *
 * ★재 보고 적는다 — 소스로 셌다★ 백엔드는 `a8d04884c` 부터 이 계좌에
 * 「이 앱의 「미체결」 목록과 「계좌 → 체결」 에는 이 주문이 남지 않습니다」 라는
 * 꼬리를 보내는데, 폰은 같은 계좌에 「「증권사 미체결 주문」 칸에서 확인해 주세요」
 * 를 이어 붙였다 — 한 알림 안에서 두 곳을 댔고, 그중 폰이 짚은 칸은 이 계좌에서
 * 답하지 못한다.
 */
describe('liveOrderHasNoOpenOrdersPanel — 증권사별로 가른다(백엔드와 같은 표)', () => {
  it('키움·대신·NH·이베스트 실계좌 국내주식은 그 칸이 답하지 못한다', () => {
    for (const bt of ['kiwoom', 'daishin', 'nh', 'ebest']) {
      expect(liveOrderHasNoOpenOrdersPanel({ isMock: false, assetClass: 'stock', brokerType: bt })).toBe(true);
    }
  });

  it('한투·KIS 계열은 그 칸이 답한다 — 0줄 바뀌지 않는다', () => {
    for (const bt of ['hantu', 'kis', 'korea', 'koreainvestment']) {
      const acc = { isMock: false, assetClass: 'stock', brokerType: bt };
      expect(liveOrderHasNoOpenOrdersPanel(acc)).toBe(false);
      expect(orderCheckLedgerText(acc)).toContain('「증권사 미체결 주문」 칸에서 확인해 주세요');
    }
    const kisUs = { isMock: false, assetClass: 'us_stock', brokerType: 'kis_us' };
    expect(liveOrderHasNoOpenOrdersPanel(kisUs)).toBe(false);
  });

  it('해외주식 Alpaca 실계좌도 그 칸이 답하지 못한다', () => {
    expect(
      liveOrderHasNoOpenOrdersPanel({ isMock: false, assetClass: 'us_stock', brokerType: 'alpaca' }),
    ).toBe(true);
  });

  it('★안 센 자산군은 한 글자도 안 바꾼다(§178)★ 코인·현물·선물은 백엔드가 따로 센다', () => {
    for (const ac of ['crypto', 'spot', 'futures']) {
      const acc = { isMock: false, assetClass: ac, brokerType: 'binance' };
      expect(liveOrderHasNoOpenOrdersPanel(acc)).toBe(false);
      expect(orderCheckLedgerText(acc)).toContain('칸에서 확인해 주세요');
    }
  });

  it('★증권사를 못 받은 회는 단정하지 않는다(§178)★ 종전 문장 글자 그대로다', () => {
    for (const brokerType of [undefined, null, '', '  ']) {
      const acc = { isMock: false, assetClass: 'stock', brokerType };
      expect(liveOrderHasNoOpenOrdersPanel(acc)).toBe(false);
      expect(orderCheckLedgerText(acc)).toContain('「증권사 미체결 주문」 칸에서 확인해 주세요');
    }
  });

  it('★모의 계좌는 여기 안 든다★ 그쪽은 갈래 넷이 따로 받는다', () => {
    for (const isMock of [true, null, undefined]) {
      expect(
        liveOrderHasNoOpenOrdersPanel({ isMock, assetClass: 'stock', brokerType: 'kiwoom' }),
      ).toBe(false);
    }
  });

  it('★키움 OCX 는 PC 앱 표까지 짚는 갈래가 먼저 받는다★ 더 많이 말하는 쪽을 남긴다', () => {
    const ocx = { isMock: false, assetClass: 'stock', brokerType: 'kiwoom', connectionType: 'ocx' };
    expect(orderCheckLedgerText(ocx)).toContain('키움 브리지');
    expect(orderCheckLedgerText(ocx)).not.toBe(liveNoOpenOrdersPanelText('stock'));
  });
});

describe('orderCheckLedgerText — 답 없는 칸으로 보내지 않고 있는 곳만 짚는다', () => {
  const kiwoom = { isMock: false, assetClass: 'stock', brokerType: 'kiwoom' } as const;

  it('키움 실계좌는 이제 그 칸을 가리키지 않는다', () => {
    const where = orderCheckLedgerText(kiwoom);
    expect(where).toBe(liveNoOpenOrdersPanelText('stock'));
    expect(where).not.toContain('「주문 → 정정/취소」 탭');
    expect(where).toContain(`${openOrdersVenueLabel('stock')} 앱에서 직접 확인해 주세요`);
    // «없다» 가 «안 나갔다» 가 아니라는 것까지 적는다.
    expect(where).toContain('안 나갔다는 뜻이 아닙니다');
    expect(saysNoAppLedger(where)).toBe(true);
  });

  it('그래도 «어디서 보나» 를 말하는 회다 — 0건인 장부 둘로 떨어지지 않는다', () => {
    expect(orderCheckLedgerText(kiwoom)).not.toBe(ORDER_CHECK_LEDGER);
  });
});

// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵝ¹ — 앞 조각은 «모름» 갈래 하나만 고쳤다. 접수 갈래 둘이 남아
// 같은 키움 실계좌가 접수된 회에는 여전히 답 없는 칸을 가리켰다.
describe('접수 갈래도 증권사를 본다 — 한 계좌가 두 말을 듣지 않게', () => {
  const kiwoom = { isMock: false, assetClass: 'stock', brokerType: 'kiwoom' } as const;
  const hantu = { isMock: false, assetClass: 'stock', brokerType: 'hantu' } as const;

  it('★번호를 «받은» 접수 — 그 칸 대신 증권사 앱을 짚는다★', () => {
    const where = orderAcceptedWhereText(kiwoom);
    expect(where).toBe(liveNoOpenOrdersPanelAcceptedText('stock'));
    expect(where).not.toContain('「주문 → 정정/취소」 탭');
    expect(saysNoAppLedger(where)).toBe(true);
  });

  it('★번호를 «못 받은» 접수도 같은 표로 갈린다★', () => {
    const t = orderNoOrderNumberText(kiwoom);
    expect(t).toContain('주문번호를 받지 못했습니다');
    expect(t).toContain(liveNoOpenOrdersPanelAcceptedText('stock'));
    expect(t).not.toContain('「주문 → 정정/취소」 탭');
    expect(t).not.toContain(realAccountOpenOrdersWhereText('stock'));
  });

  it('★«접수됐는지» 를 다시 묻지 않는다(§178) — 아는 사실을 모르는 사실로 덮지 않게★', () => {
    for (const t of [orderAcceptedWhereText(kiwoom)!, orderNoOrderNumberText(kiwoom)]) {
      expect(t).not.toContain('실제로 접수됐는지');
      expect(t).toContain('걸려 있는지');
    }
    // «모름» 갈래는 종전 그대로 «접수됐는지» 를 묻는다 — 두 문장이 갈라져 있어야 한다.
    expect(orderCheckLedgerText(kiwoom)).toContain('실제로 접수됐는지');
    expect(liveNoOpenOrdersPanelAcceptedText('stock')).not.toBe(liveNoOpenOrdersPanelText('stock'));
  });

  it('★그 칸이 «답하는» 증권사는 0글자도 안 바뀐다★ 한투·모의·증권사 모름', () => {
    expect(orderAcceptedWhereText(hantu)).toBe(realAccountOpenOrdersWhereText('stock'));
    expect(orderNoOrderNumberText(hantu)).toContain(realAccountOpenOrdersWhereText('stock'));
    const unknownBroker = { isMock: false, assetClass: 'stock' };
    expect(orderAcceptedWhereText(unknownBroker)).toBe(realAccountOpenOrdersWhereText('stock'));
    expect(orderNoOrderNumberText(unknownBroker)).toContain(realAccountOpenOrdersWhereText('stock'));
    expect(orderAcceptedWhereText({ ...kiwoom, isMock: true })).not.toBe(
      liveNoOpenOrdersPanelAcceptedText('stock'),
    );
  });

  it('해외주식 Alpaca 도 같이 갈린다 — 곳 이름은 한 벌이다', () => {
    const alpaca = { isMock: false, assetClass: 'us_stock', brokerType: 'alpaca' };
    expect(orderAcceptedWhereText(alpaca)).toBe(liveNoOpenOrdersPanelAcceptedText('us_stock'));
    expect(orderNoOrderNumberText(alpaca)).toContain(liveNoOpenOrdersPanelAcceptedText('us_stock'));
  });

  it('키움 OCX 는 PC 앱 표까지 짚는 갈래가 먼저 받는다 — 세 갈래가 같은 순서다', () => {
    const ocx = { ...kiwoom, connectionType: 'ocx' };
    expect(orderAcceptedWhereText(ocx)).toContain('키움 브리지');
    expect(orderNoOrderNumberText(ocx)).toContain('키움 브리지');
  });
});

describe('★이 표는 우리가 새로 정한 것이 아니다 — 백엔드 원문과 대조한다★', () => {
  const backendDir = path.join(__dirname, '../../../alpha-backend/app/services');
  const read = (rel: string) => fs.readFileSync(path.join(backendDir, rel), 'utf-8');

  it('`KIS_PAPER_OPEN_ORDERS_BROKERS` 와 같은 표다', () => {
    const src = read('instance_open_orders.py');
    const m = src.match(/KIS_PAPER_OPEN_ORDERS_BROKERS\s*=\s*\{([\s\S]*?)\}/);
    expect(m).not.toBeNull();
    for (const [ac, brokers] of Object.entries(LIVE_OPEN_ORDERS_PANEL_BROKERS)) {
      const row = m![1].match(new RegExp(`"${ac}":\\s*\\(([^)]*)\\)`));
      expect(row).not.toBeNull();
      const backendBrokers = (row![1].match(/"([a-z_]+)"/g) ?? []).map((q) => q.replace(/"/g, ''));
      expect([...backendBrokers].sort()).toEqual([...brokers].sort());
    }
  });

  it('「이 앱에는 남지 않는다」 는 서버가 이미 보내는 문장 그대로다', () => {
    expect(read('order_error_text.py')).toContain(LIVE_NO_APP_LEDGER_MARK);
  });

  it('그 꼬리를 가르는 판정도 증권사를 본다 — 표가 갈라지면 여기가 먼저 깨진다', () => {
    const src = read('instance_open_orders.py');
    expect(src).toContain('def live_open_orders_panel_answers');
    expect(src).toContain('if _text(broker_type).strip().lower() not in brokers:');
  });
});

// ── `ok:true` 인데 밖으로 나가지 않은 회 (2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽⁸⁾) ─────────
//
// PC(`orderAcceptedText.isOrderMockFallbackMessage` · 2026-09-07)와 백엔드
// (`broker_mock_result.is_mock_fallback_message` · 같은 날)는 이 표식을 보는데
// 폰만 안 봤다 — 「주문 접수」로 떴다(§178 성공 위장).
describe('밖으로 나가지 않은 주문 — `[mock]` 표식', () => {
  /** Alpaca 가 키 없이 돌려주는 답 그대로(`alpaca_broker.py:160~166` → 라우트 `:1164`). */
  const mockFallback = {
    ok: true,
    order_id: 'mock-buy-AAPL',
    message: '[mock] buy AAPL 10@mkt',
    filled: null,
    filled_price: null,
  };

  it('표식을 대소문자·앞뒤 공백과 무관하게 찾는다 — PC 규칙과 한 벌이다', () => {
    expect(isOrderMockFallbackMessage('[mock] buy AAPL 10@mkt')).toBe(true);
    expect(isOrderMockFallbackMessage('  [MOCK] cancelled  ')).toBe(true);
    expect(isOrderMockFallbackMessage('[Mock] modified')).toBe(true);
  });

  it('표식이 없는 사유는 한 글자도 안 건드린다', () => {
    expect(isOrderMockFallbackMessage('accepted')).toBe(false);
    expect(isOrderMockFallbackMessage('부분체결')).toBe(false);
    expect(isOrderMockFallbackMessage('모의투자 주문이 접수되었습니다')).toBe(false);
    expect(isOrderMockFallbackMessage('')).toBe(false);
    expect(isOrderMockFallbackMessage(null)).toBe(false);
    expect(isOrderMockFallbackMessage(undefined)).toBe(false);
  });

  it('★「주문 접수」라고 하지 않는다★ 제목·`outcome` 이 둘 다 갈린다', () => {
    const r = orderPlaceAlert(mockFallback, undefined, { assetClass: 'us_stock', isMock: false });
    expect(r.title).toBe(ORDER_TITLE_NOT_SENT);
    expect(r.title).not.toBe(ORDER_TITLE_ACCEPTED);
    expect(r.outcome).toBe('not_sent');
  });

  it('쓸모없는 번호(`mock-…`)와 영문 표식을 고객에게 적지 않는다', () => {
    const r = orderPlaceAlert(mockFallback, undefined, { assetClass: 'us_stock', isMock: false });
    expect(r.body).not.toContain('mock-buy-AAPL');
    expect(r.body).not.toContain('[mock]');
    expect(r.body).not.toContain('주문번호');
  });

  it('무슨 일이 있었는지·어디에 안 남는지를 말한다', () => {
    const r = orderPlaceAlert(mockFallback, undefined, { assetClass: 'us_stock', isMock: false });
    expect(r.body).toBe(orderNotSentText('us_stock'));
    expect(r.body).toContain('나가지 않았습니다');
    expect(r.body).toContain('연동 키가 없어');
    expect(r.body).toContain('체결내역에는 아무것도 남지 않습니다');
  });

  it('화면이 준 머리줄은 그대로 남는다', () => {
    const r = orderPlaceAlert(mockFallback, '매수 AAPL 10주 @시장가', {
      assetClass: 'us_stock', isMock: false,
    });
    expect(r.body.split('\n')[0]).toBe('매수 AAPL 10주 @시장가');
  });

  it('코인 고객에게 「증권사」라고 하지 않는다 — 자산군이 «어디» 를 가른다', () => {
    expect(orderNotSentText('us_stock')).toContain('증권사');
    expect(orderNotSentText('stock')).toContain('증권사');
    expect(orderNotSentText('crypto')).toContain('거래소');
    expect(orderNotSentText('spot')).toContain('거래소');
    expect(orderNotSentText('futures')).toContain('거래소');
    // 자산군을 못 받은 회는 「증권사」라고 단정하지 않는다(`openOrdersVenueLabel` 규약).
    expect(orderNotSentText(null)).toContain('거래소');
  });

  it('계좌를 안 넘긴 화면도 «접수» 라고는 하지 않는다', () => {
    const r = orderPlaceAlert(mockFallback);
    expect(r.outcome).toBe('not_sent');
    expect(r.title).toBe(ORDER_TITLE_NOT_SENT);
  });

  it('★종전 회의 판정은 한 글자도 안 바뀐다★ 표식 없는 접수는 그대로 「주문 접수」다', () => {
    const r = orderPlaceAlert(
      { ok: true, order_id: 'KRX-1', message: '부분체결' },
      undefined,
      { assetClass: 'stock', isMock: false },
    );
    expect(r.title).toBe(ORDER_TITLE_ACCEPTED);
    expect(r.outcome).toBe('accepted');
    expect(r.body).toContain('부분체결');
    expect(r.body).toContain('주문번호: KRX-1');
  });

  it('거절·«모름» 갈래도 그대로다 — 이 문은 접수 갈래에만 있다', () => {
    const rejected = orderPlaceAlert({ ok: false, message: '주문가능금액이 부족합니다' });
    expect(rejected.outcome).toBe('rejected');
    const unknown = orderPlaceAlert({ message: '[mock] buy AAPL 10@mkt' });
    // `ok` 가 없는 답은 접수가 아니다 — 여기서 「나가지 않았다」고 단정하지 않는다.
    expect(unknown.outcome).toBe('unknown');
  });
});

// ★표식이 세 쪽에서 같은 한 벌인지 — 갈라지면 여기가 먼저 깨진다★
describe('`[mock]` 표식은 PC·백엔드와 같은 한 벌이다', () => {
  const read = (rel: string) =>
    fs.readFileSync(path.join(__dirname, '../../..', rel), 'utf-8');

  it('백엔드가 같은 표식을 쓴다', () => {
    const src = read('alpha-backend/app/services/broker_mock_result.py');
    expect(src).toContain(`MOCK_FALLBACK_MARKER = "${MOCK_FALLBACK_MARKER}"`);
  });

  it('어댑터가 실제로 그 표식을 단다 — 없으면 이 판정은 죽은 코드다', () => {
    const src = read('alpha-backend/app/adapters/alpaca_broker.py');
    expect(src).toContain(`message=f"${MOCK_FALLBACK_MARKER} {body.get('side')}`);
  });

  it('PC 도 같은 표식을 본다', () => {
    const src = read('alpha-desktop/src/lib/orderAcceptedText.ts');
    expect(src).toContain(`m.includes('${MOCK_FALLBACK_MARKER}')`);
  });

  it('문장도 PC 원문 그대로다 — 새 어휘 0줄', () => {
    const src = read('alpha-desktop/src/lib/orderAcceptedText.ts');
    expect(src).toContain('연동 키가 없어 프로그램 안에서 ');
    expect(src).toContain('흉내만 낸 결과입니다. 실제 주문이 아니니 ');
    expect(src).toContain(' 체결내역에는 아무것도 남지 않습니다');
  });
});
