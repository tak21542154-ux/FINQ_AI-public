/**
 * mockOrderThrown — 모의투자 주문이 **예외로 끝난 회**의 문장 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ)
 *
 * ★한쪽만 고쳐졌던 자리다(2026-09-18 · 소스로 셌다 · 추측 0건)★ 앞 두 회차가
 * 실계좌 주문 화면의 기본 문장(`ᶜᵖⁿ-b⁶ᵃ⁴ˣ`)과 「답을 못 받은」 갈래(`ᶜᵖⁿ-b⁶ᵃ⁴ˣ²`)를
 * 닫는 동안, 모의투자 화면(`app/mock-trading.tsx:376`)은
 * `apiErrorText(e, '모의투자 주문을 넣지 못했습니다.')` 그대로였다 —
 *   ⑴ 서버가 사유를 한 글자도 못 준 회에 **실패로 단정**했고(§178),
 *   ⑵ `Network request failed` 갈래에서는 기본 문장을 아예 안 쓰고 공용
 *      `NETWORK_FAIL_TEXT`(끝이 「잠시 후 다시 시도해 주세요」)를 돌려줘 **재주문을
 *      권했다.** 그 갈래가 「요청이 기기를 못 떠났다」는 뜻이 아니라는 것은 앞 회차가
 *      RN 런타임 소스로 쟀다(`orderNetworkFail.test.ts` 머리말).
 * 모의투자라 실자금은 아니지만, 이중으로 채워진 잔고·체결내역이 그대로 고객의
 * 전략 판단이 되고 그 판단이 실계좌 설정이 된다.
 */
import { describe, it, expect } from 'vitest';
import {
  mockOrderThrownText,
  mockOrderThrownFallback,
  mockOrderNetworkFailText,
  mockOrderErrorAlert,
  orderThrownFallback,
  orderNetworkFailText,
  ORDER_THROWN_HEAD,
  MOCK_ORDER_UNKNOWN_TAIL,
  MOCK_ORDER_TITLE_ERROR,
  MOCK_ORDER_TITLE_UNKNOWN,
  ORDER_UNKNOWN_TAIL,
} from './orderResultWarning';
import { NETWORK_FAIL_REASON, NETWORK_FAIL_RETRY_ADVICE } from './apiErrorText';
import {
  orderCheckLedgerSaysWhere,
  orderCheckLedgerText,
  type OrderCheckAccount,
} from './orderPlaceResult';

/** RN 런타임이 실제로 던지는 값. */
const NETWORK_FAIL = new TypeError('Network request failed');

describe('★재주문을 권하지 않는다★ — 답을 못 받은 회', () => {
  it('「잠시 후 다시 시도해 주세요」 한 절이 한 글자도 없다', () => {
    expect(mockOrderNetworkFailText()).not.toContain(NETWORK_FAIL_RETRY_ADVICE);
    expect(mockOrderThrownText(NETWORK_FAIL)).not.toContain(NETWORK_FAIL_RETRY_ADVICE);
  });

  it('관측한 사실(연결이 서지 않았다)은 그대로 먼저 적는다', () => {
    expect(mockOrderNetworkFailText().startsWith(NETWORK_FAIL_REASON)).toBe(true);
  });

  it('던져진 `Network request failed` 가 이 갈래로 온다', () => {
    for (const err of [
      NETWORK_FAIL,
      new Error('Network request failed'),
      { message: 'TypeError: Network request failed' },
      'Failed to fetch',
    ]) {
      expect(mockOrderThrownText(err)).toBe(mockOrderNetworkFailText());
    }
  });
});

describe('★실패로 단정하지 않는다(§178)★ — 서버가 사유를 못 준 회', () => {
  it('기본 문장에 「넣지 못했습니다」가 없다', () => {
    expect(mockOrderThrownFallback()).not.toContain('넣지 못했');
    expect(mockOrderThrownFallback()).not.toContain('실패');
  });

  it('예외에 message 가 없는 회 — 기본 문장이 그대로 쓰인다', () => {
    expect(mockOrderThrownText(new Error(''))).toBe(mockOrderThrownFallback());
    expect(mockOrderThrownText({})).toBe(mockOrderThrownFallback());
    expect(mockOrderThrownText(null)).toBe(mockOrderThrownFallback());
  });

  it('`detail` 이 빈 HTTP 오류 — 백엔드까지 갔다는 뜻이라 코드만 덧붙는다', () => {
    expect(mockOrderThrownText(new Error('API Error: 500'))).toContain('(500)');
    expect(mockOrderThrownText(new Error('API Error: 500'))).toContain(MOCK_ORDER_UNKNOWN_TAIL);
  });
});

describe('★새 문구는 0개다★ — 이미 있는 조각만 잇는다', () => {
  it('머리말은 실계좌와 같은 한 벌이다', () => {
    expect(mockOrderThrownFallback().startsWith(ORDER_THROWN_HEAD)).toBe(true);
  });

  it('꼬리만 모의 갈래로 갈린다 — 증권사·거래소를 말하지 않는다', () => {
    for (const t of [mockOrderThrownFallback(), mockOrderNetworkFailText()]) {
      expect(t).toContain(MOCK_ORDER_UNKNOWN_TAIL);
      expect(t).not.toContain(ORDER_UNKNOWN_TAIL);
      expect(t).not.toContain('증권사');
      expect(t).not.toContain('거래소');
    }
  });

  it('계좌를 안 넘긴 회에는 «어디서 보나» 한 줄이 안 붙는다 — 여태 그대로다(§178)', () => {
    expect(mockOrderThrownFallback().split('\n')).toHaveLength(2);
    expect(mockOrderNetworkFailText().split('\n')).toHaveLength(2);
  });

  it('실계좌 문장과 섞이지 않는다', () => {
    expect(mockOrderThrownFallback()).not.toBe(orderThrownFallback({ assetClass: 'stock', isMock: false }));
    expect(mockOrderNetworkFailText()).not.toBe(orderNetworkFailText({ assetClass: 'stock', isMock: false }));
  });
});

describe('알림 제목 — 실패가 아니라 «모름»이다', () => {
  it('두 갈래 다 「모의주문 결과 확인 필요」로 선다', () => {
    for (const err of [NETWORK_FAIL, new Error('')]) {
      const alert = mockOrderErrorAlert(mockOrderThrownText(err));
      expect(alert.title).toBe(MOCK_ORDER_TITLE_UNKNOWN);
      expect(alert.title).not.toBe(MOCK_ORDER_TITLE_ERROR);
      expect(alert.body).toContain('⚠️');
    }
  });

  it('서버가 분명히 거절한 회는 여태 그대로다 — 없는 불확실을 지어내지 않는다', () => {
    const msg = 'API Error: 400 — 주문가능수량이 부족합니다.';
    expect(mockOrderThrownText(new Error(msg))).toBe('주문가능수량이 부족합니다.');
    expect(mockOrderErrorAlert(mockOrderThrownText(new Error(msg))).title).toBe(
      MOCK_ORDER_TITLE_ERROR,
    );
  });
});

/* ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″¹ (2026-09-19) ─────────────────────────────────────────
 * 모의투자 화면(`app/mock-trading.tsx`)의 예외 갈래는 계좌를 **아예 안 넘겼다** —
 * `mockOrderThrownText(e)`·`mockOrderErrorAlert(msg)` 둘 다 인자가 없었다. 같은
 * 모의 계좌인데 「주문」 탭은 `668e12940` 에서 «어디서 확인하나» 를 말하게 됐고
 * 이 화면만 입을 다물었다. 판정은 `orderCheckLedgerSaysWhere` **한 벌**이다.
 */

/** 도는 모의 국내주식(제품 안 엔진) — 「계좌 → 체결」 을 가리킬 수 있는 회. */
const MOCK_RUNNING: OrderCheckAccount = {
  assetClass: 'stock',
  isMock: true,
  brokerType: 'mock',
  running: true,
};
/** 멎은 모의 국내주식 — 「이 앱에는 확인할 곳이 없다」고 말할 수 있는 회. */
const MOCK_STOPPED: OrderCheckAccount = { ...MOCK_RUNNING, running: false };
/** 한투 모의투자 국내주식 — 실제 KIS 모의투자 서버라 미체결 칸을 가리킨다. */
const KIS_PAPER: OrderCheckAccount = {
  assetClass: 'stock',
  isMock: true,
  brokerType: 'kis',
  running: true,
};

describe('★모의 계좌도 «어디서 확인하나» 를 듣는다★ (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″¹)', () => {
  const ACCOUNTS = [
    ['도는 모의 계좌', MOCK_RUNNING],
    ['멎은 모의 계좌', MOCK_STOPPED],
    ['한투 모의투자', KIS_PAPER],
  ] as const;

  it('세 계좌 다 «말할 수 있는» 회다 — 전제를 먼저 잰다', () => {
    for (const [, account] of ACCOUNTS) {
      expect(orderCheckLedgerSaysWhere(account)).toBe(true);
    }
  });

  for (const [label, account] of ACCOUNTS) {
    it(`${label} — 기본 문장 가운데에 그 계좌의 칸이 선다`, () => {
      const lines = mockOrderThrownFallback(account).split('\n');
      expect(lines).toEqual([
        ORDER_THROWN_HEAD,
        orderCheckLedgerText(account),
        MOCK_ORDER_UNKNOWN_TAIL,
      ]);
    });

    it(`${label} — 답을 못 받은 회도 같은 자리에 선다`, () => {
      const lines = mockOrderNetworkFailText(account).split('\n');
      expect(lines).toEqual([
        NETWORK_FAIL_REASON,
        orderCheckLedgerText(account),
        MOCK_ORDER_UNKNOWN_TAIL,
      ]);
    });

    it(`${label} — 두 갈래 다 `+'`mockOrderThrownText`'+` 한 벌로 갈린다`, () => {
      expect(mockOrderThrownText(NETWORK_FAIL, account)).toBe(mockOrderNetworkFailText(account));
      expect(mockOrderThrownText(new Error(''), account)).toBe(mockOrderThrownFallback(account));
    });

    it(`${label} — 서버가 사유를 준 «모름» 회에도 한 줄이 는다`, () => {
      const msg = mockOrderThrownText(new Error('API Error: 500'), account);
      const body = mockOrderErrorAlert(msg, account).body;
      expect(body).toContain(orderCheckLedgerText(account));
      // ★같은 말을 두 번 하지 않는다★ 이미 그 줄을 가진 문장에 또 붙이지 않는다.
      expect(body.split(orderCheckLedgerText(account))).toHaveLength(2);
    });

    it(`${label} — 실계좌 꼬리를 쓰지 않는다`, () => {
      expect(mockOrderThrownFallback(account)).toContain(MOCK_ORDER_UNKNOWN_TAIL);
      expect(mockOrderThrownFallback(account)).not.toContain(ORDER_UNKNOWN_TAIL);
    });
  }

  it('★모르는 회는 0줄 바뀌지 않는다(§178)★ 계좌를 안 넘겼거나 `isMock` 이 모름이면', () => {
    const UNKNOWN: OrderCheckAccount = { assetClass: 'stock', isMock: null };
    for (const account of [undefined, null, UNKNOWN]) {
      expect(mockOrderThrownFallback(account)).toBe(mockOrderThrownFallback());
      expect(mockOrderNetworkFailText(account)).toBe(mockOrderNetworkFailText());
      expect(mockOrderThrownFallback(account).split('\n')).toHaveLength(2);
    }
  });

  it('★거절 사유가 분명한 회에는 안 붙는다★ 없는 불확실을 지어내지 않는다', () => {
    const rejected = mockOrderThrownText(
      new Error('API Error: 400 — 주문가능수량이 부족합니다.'),
      MOCK_RUNNING,
    );
    expect(mockOrderErrorAlert(rejected, MOCK_RUNNING)).toEqual({
      title: MOCK_ORDER_TITLE_ERROR,
      body: rejected,
    });
    expect(rejected).not.toContain(orderCheckLedgerText(MOCK_RUNNING));
  });
});
