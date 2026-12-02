import { describe, it, expect } from 'vitest';
import {
  orderResultParts,
  orderErrorAlert,
  ORDER_TITLE_ERROR,
  ORDER_UNKNOWN_TAIL,
  orderThrownFallback,
  ORDER_THROWN_HEAD,
  mockOrderErrorAlert,
  MOCK_ORDER_UNKNOWN_TAIL,
  MOCK_ORDER_TITLE_ERROR,
  MOCK_ORDER_TITLE_UNKNOWN,
} from './orderResultWarning';
import {
  ORDER_CHECK_LEDGER,
  ORDER_TITLE_UNKNOWN,
  orderCheckLedgerText,
  liveNoOpenOrdersPanelText,
} from './orderPlaceResult';
import { apiErrorText } from './apiErrorText';

// 백엔드 `app/services/order_error_text.py` 의 `ORDER_ERROR_TAIL` 그대로.
// ★한 글자라도 달라지면 이 테스트가 먼저 깨진다★ 그래야 백엔드가 문장을 바꾼 날
// 화면이 조용히 강조를 잃지 않는다. (PC 쪽 같은 이름의 테스트와 한 벌이다.)
const BACKEND_TAIL =
  '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
  '같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.';

/** `client.ts:176` 이 실제로 던지는 꼴 — 폰은 이 문자열을 받아 `apiErrorText` 로 푼다. */
function thrownByClient(detail: string): Error {
  return new Error(`API Error: 500 — ${detail}`);
}

/** `app/order.tsx` 의 catch 가 실제로 넘기는 그 값 — 손으로 베끼지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ). */
const ORDER_FALLBACK = orderThrownFallback();

describe('orderResultParts — 폰이 실제로 받는 문장을 그 경로 그대로 받아 가른다', () => {
  it('백엔드 타임아웃(HTTP 500 detail) — 행동 절만 떼어 내고 글자는 잃지 않는다', () => {
    const detail = `주문을 보냈지만 증권사·거래소가 제한 시간 안에 답하지 않았습니다. ${BACKEND_TAIL} (오류 종류: ReadTimeout)`;
    const msg = apiErrorText(thrownByClient(detail), ORDER_FALLBACK);

    const parts = orderResultParts(msg);
    expect(parts.warning).toBe('같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.');
    // 운영자용 참조는 경고가 아니다 — 본문에 남는다.
    expect(parts.warning).not.toContain('오류 종류');
    expect(parts.body).toContain('오류 종류: ReadTimeout');
    expect(parts.body).toContain('나갔는지는 확인되지 않았습니다');
    // 경고를 뗀 자리에 토막(끊긴 줄표·겹친 공백)이 남지 않는다.
    expect(parts.body).not.toMatch(/[—–-]\s{2,}/);
    expect(parts.body).not.toMatch(/\s{2,}/);
  });

  it('연결 실패 갈래도 같은 꼬리를 달고 온다 — 같은 모양으로 갈린다', () => {
    const detail = `증권사·거래소에 연결하지 못했습니다. ${BACKEND_TAIL} (오류 종류: ConnectError)`;
    const parts = orderResultParts(apiErrorText(thrownByClient(detail), ORDER_FALLBACK));
    expect(parts.warning).toContain('다시 내기 전에');
    expect(parts.body).toContain('연결하지 못했습니다');
    expect(parts.body).not.toContain('다시 내기 전에');
  });

  it('갈라도 글자는 하나도 사라지지 않는다', () => {
    const detail = `주문을 처리하는 중 서버에서 오류가 발생했습니다. ${BACKEND_TAIL} (오류 종류: RuntimeError)`;
    const msg = apiErrorText(thrownByClient(detail), ORDER_FALLBACK);
    const parts = orderResultParts(msg);
    // 원문에서 «경고 절» 만 덜어 낸 것이 본문이다 — 낱말은 한 글자도 잃지 않고,
    // 더하지도 않았다. 경고를 이어 주던 줄표(—)만 토막으로 남지 않게 지운다
    // (`joinBody` 가 정리하는 것은 그 줄표와 겹친 공백뿐이다).
    const withoutWarning = msg.replace(parts.warning as string, '').replace(/[—–-]/g, '');
    expect(withoutWarning.replace(/\s+/g, '')).toBe(parts.body.replace(/[—–-]/g, '').replace(/\s+/g, ''));
  });
});

describe('orderResultParts — 모르면 아무것도 강조하지 않는다(§178)', () => {
  it('서버가 분명히 거절한 회(400 사유)에는 경고를 씌우지 않는다', () => {
    const msg = apiErrorText(new Error('API Error: 400 — 주문 수량은 1주 이상이어야 합니다.'), ORDER_FALLBACK);
    expect(orderResultParts(msg)).toEqual({ body: msg, warning: null });
  });

  it('서버에 닿지도 못한 회는 이 결과창의 경고 갈래가 아니다', () => {
    const msg = apiErrorText(new TypeError('Network request failed'), ORDER_FALLBACK);
    expect(orderResultParts(msg).warning).toBeNull();
  });

  it('빈 값·null 은 아무 말도 만들지 않는다', () => {
    expect(orderResultParts('')).toEqual({ body: '', warning: null });
    expect(orderResultParts(null)).toEqual({ body: '', warning: null });
    expect(orderResultParts(undefined)).toEqual({ body: '', warning: null });
  });

  it('경고밖에 없는 문장은 빈 본문을 만들지 않는다 — 본문으로 남긴다', () => {
    const only = '같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.';
    expect(orderResultParts(only)).toEqual({ body: only, warning: null });
  });
});

describe('orderErrorAlert — 폰 알림에 실을 제목·본문', () => {
  const detail = `주문을 보냈지만 증권사·거래소가 제한 시간 안에 답하지 않았습니다. ${BACKEND_TAIL} (오류 종류: ReadTimeout)`;

  it('경고가 있으면 마지막 줄로 떼어 세우고, 제목은 실패로 단정하지 않는다', () => {
    const alert = orderErrorAlert(apiErrorText(thrownByClient(detail), ORDER_FALLBACK));
    expect(alert.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(alert.title).not.toBe(ORDER_TITLE_ERROR);
    const lines = alert.body.split('\n');
    expect(lines[lines.length - 1]).toBe('⚠️ 같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.');
    // 본문과 경고 사이가 빈 줄로 갈린다 — 한 문단으로 붙어 있던 것이 이 조각의 문제였다.
    expect(alert.body).toContain('\n\n⚠️ ');
  });

  it('글자를 잃지도, 새로 만들지도 않는다 — 자리만 옮긴다', () => {
    const msg = apiErrorText(thrownByClient(detail), ORDER_FALLBACK);
    const parts = orderResultParts(msg);
    const alert = orderErrorAlert(msg);
    // 알림 본문은 «본문 + 빈 줄 + ⚠️ + 경고» 그 이상도 이하도 아니다.
    expect(alert.body).toBe(`${parts.body}

⚠️ ${parts.warning}`);
    // 그 두 조각을 합치면 원문의 모든 글자다(⚠️ 하나만 더 붙는다).
    expect(alert.body.replace('⚠️ ', '').replace(/\s+/g, ''))
      .toBe(`${parts.body}${parts.warning}`.replace(/\s+/g, ''));
  });

  it('못 가른 회에는 제목도 본문도 여태 그대로다', () => {
    const msg = apiErrorText(new Error('API Error: 400 — 주문 수량은 1주 이상이어야 합니다.'), ORDER_FALLBACK);
    expect(orderErrorAlert(msg)).toEqual({ title: ORDER_TITLE_ERROR, body: msg });
  });

  it('★사유가 아예 없는 회도 이제 «모름» 으로 선다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ)★', () => {
    const msg = apiErrorText(new Error(''), ORDER_FALLBACK);
    expect(msg).toBe(ORDER_FALLBACK);
    const alert = orderErrorAlert(msg);
    // 여태는 제목이 「주문 오류」라 실패로 단정됐고 ⚠️ 줄이 없었다.
    expect(alert.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(alert.body).toContain('⚠️ 같은 주문을 다시 내기 전에');
  });
});

describe('orderErrorAlert — 폰이 스스로 짓는 무응답 문장(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴¹)', () => {
  /** `src/api/client.ts:107` 이 실제로 던지는 꼴 그대로. 초는 상수라 값이 바뀔 수 있다. */
  const TIMEOUT_MSG =
    '서버가 응답하지 않습니다 (110초 대기). ' +
    '서버가 절전에서 깨어나는 중일 수 있습니다 — 잠시 후 다시 시도해 주세요.';

  it('폰이 잇는 꼬리는 백엔드 원문과 글자까지 같다 — 새 문구가 아니다', () => {
    expect(ORDER_UNKNOWN_TAIL).toBe(BACKEND_TAIL);
  });

  it('제목이 실패로 단정하지 않고, 이중주문 경고가 마지막 줄로 선다', () => {
    const alert = orderErrorAlert(apiErrorText(new Error(TIMEOUT_MSG), ORDER_FALLBACK));
    expect(alert.title).toBe(ORDER_TITLE_UNKNOWN);
    const lines = alert.body.split('\n');
    expect(lines[lines.length - 1]).toBe(
      '⚠️ 같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.',
    );
  });

  it('★주문에서 「다시 시도해 주세요」는 사라진다★ 이중주문의 방아쇠다', () => {
    const alert = orderErrorAlert(TIMEOUT_MSG);
    expect(alert.body).not.toContain('다시 시도해 주세요');
    expect(alert.body).toContain('다시 내기 전에');
  });

  it('관측 사실은 한 글자도 잃지 않는다 — 걷어내는 것은 권유 한 절뿐이다', () => {
    const alert = orderErrorAlert(TIMEOUT_MSG);
    expect(alert.body).toContain('서버가 응답하지 않습니다 (110초 대기)');
    expect(alert.body).toContain('절전에서 깨어나는 중일 수 있습니다');
    expect(alert.body).toContain('나갔는지는 확인되지 않았습니다');
    // 권유를 이어 주던 줄표가 토막으로 남지 않는다.
    expect(alert.body).not.toMatch(/[—–-]\s*\n/);
    expect(alert.body.split('\n')[0]).not.toMatch(/\s{2,}/);
  });

  it('초가 바뀌어도(상수 조정) 이 판정은 살아 있다 — 숫자를 못박지 않았다', () => {
    const other = '서버가 응답하지 않습니다 (30초 대기). 잠시 후 다시 시도해 주세요.';
    expect(orderErrorAlert(other).title).toBe(ORDER_TITLE_UNKNOWN);
    expect(orderErrorAlert(other).body).toContain('다시 내기 전에');
  });

  it('백엔드가 이미 그 말을 한 회에는 두 번 적지 않는다', () => {
    const detail = `주문을 보냈지만 증권사·거래소가 제한 시간 안에 답하지 않았습니다. ${BACKEND_TAIL}`;
    const alert = orderErrorAlert(apiErrorText(thrownByClient(detail), ORDER_FALLBACK));
    expect(alert.body.match(/나갔는지는 확인되지 않았습니다/g)?.length).toBe(1);
  });

  it('★없는 불확실을 지어내지 않는다(§178)★ 서버가 거절한 회·닿지 못한 회는 그대로다', () => {
    const rejected = apiErrorText(new Error('API Error: 400 — 주문 수량은 1주 이상이어야 합니다.'), ORDER_FALLBACK);
    expect(orderErrorAlert(rejected)).toEqual({ title: ORDER_TITLE_ERROR, body: rejected });

    const unreached = apiErrorText(new TypeError('Network request failed'), ORDER_FALLBACK);
    expect(orderErrorAlert(unreached)).toEqual({ title: ORDER_TITLE_ERROR, body: unreached });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴² — 모의투자 화면도 같은 라우트의 실패를 받는다
// ─────────────────────────────────────────────────────────────────────────────

describe('mockOrderErrorAlert — 모의투자 주문 실패 알림', () => {
  /** `src/api/client.ts:107` 이 실제로 던지는 꼴 그대로. */
  const TIMEOUT_MSG =
    '서버가 응답하지 않습니다 (110초 대기). ' +
    '서버가 절전에서 깨어나는 중일 수 있습니다 — 잠시 후 다시 시도해 주세요.';

  const MOCK_FALLBACK = '모의투자 주문을 넣지 못했습니다.';

  describe('백엔드가 꼬리를 붙여 준 회 — 같은 라우트라 이 화면에도 그대로 온다', () => {
    const detail = `주문을 보냈지만 증권사·거래소가 제한 시간 안에 답하지 않았습니다. ${BACKEND_TAIL} (오류 종류: ReadTimeout)`;
    const msg = apiErrorText(thrownByClient(detail), MOCK_FALLBACK);

    it('제목이 실패로 단정하지 않는다 — 예전엔 「모의주문 실패」였다', () => {
      const alert = mockOrderErrorAlert(msg);
      expect(alert.title).toBe(MOCK_ORDER_TITLE_UNKNOWN);
      expect(alert.title).not.toBe(MOCK_ORDER_TITLE_ERROR);
    });

    it('이중 주문 경고가 빈 줄로 떼여 마지막 줄로 선다', () => {
      const alert = mockOrderErrorAlert(msg);
      const lines = alert.body.split('\n');
      expect(lines[lines.length - 1]).toBe(
        '⚠️ 같은 주문을 다시 내기 전에 미체결 목록과 체결내역을 반드시 확인해 주세요.',
      );
      expect(alert.body).toContain('\n\n⚠️ ');
    });

    it('★서버가 보낸 낱말은 한 글자도 안 고친다★ 자리만 옮긴다', () => {
      const parts = orderResultParts(msg);
      const alert = mockOrderErrorAlert(msg);
      expect(alert.body).toBe(`${parts.body}\n\n⚠️ ${parts.warning}`);
      // 두 조각을 합치면 원문의 모든 글자다(⚠️ 하나만 더 붙는다).
      expect(alert.body.replace('⚠️ ', '').replace(/\s+/g, ''))
        .toBe(`${parts.body}${parts.warning}`.replace(/\s+/g, ''));
    });

    it('실계좌 화면과 같은 규칙 한 벌 — 본문은 글자까지 같고 제목의 낱말만 갈린다', () => {
      expect(mockOrderErrorAlert(msg).body).toBe(orderErrorAlert(msg).body);
      expect(mockOrderErrorAlert(msg).title).not.toBe(orderErrorAlert(msg).title);
    });
  });

  describe('폰이 스스로 짓는 무응답 문장 — 「다시 시도해 주세요」가 방아쇠다', () => {
    const msg = apiErrorText(new Error(TIMEOUT_MSG), MOCK_FALLBACK);

    it('★「다시 시도해 주세요」는 사라지고 「다시 내기 전에」가 선다★', () => {
      const alert = mockOrderErrorAlert(msg);
      expect(alert.body).not.toContain('다시 시도해 주세요');
      expect(alert.body).toContain('다시 내기 전에');
      expect(alert.title).toBe(MOCK_ORDER_TITLE_UNKNOWN);
    });

    it('관측 사실은 한 글자도 잃지 않는다', () => {
      const alert = mockOrderErrorAlert(msg);
      expect(alert.body).toContain('서버가 응답하지 않습니다 (110초 대기)');
      expect(alert.body).toContain('절전에서 깨어나는 중일 수 있습니다');
    });

    it('★모의 주문에 「증권사·거래소로 나갔다」고 지어내지 않는다(§178)★', () => {
      const alert = mockOrderErrorAlert(msg);
      expect(alert.body).not.toContain('증권사·거래소');
      expect(alert.body).toContain('모의투자 계좌에 접수됐는지는 확인되지 않았습니다');
      // 실계좌 화면은 같은 문장에 증권사·거래소 꼬리를 잇는다 — 둘이 갈리는 자리다.
      expect(orderErrorAlert(msg).body).toContain('증권사·거래소');
    });

    it('폰이 잇는 꼬리는 모의투자 갈래 전용이다 — 실계좌 꼬리를 베끼지 않았다', () => {
      expect(MOCK_ORDER_UNKNOWN_TAIL).not.toBe(ORDER_UNKNOWN_TAIL);
      expect(MOCK_ORDER_UNKNOWN_TAIL).not.toContain('증권사');
      expect(MOCK_ORDER_UNKNOWN_TAIL).not.toContain('거래소');
    });
  });

  describe('못 가른 회에는 제목도 본문도 여태 그대로다(§178)', () => {
    it('서버가 분명히 거절한 회 — 없는 불확실을 지어내지 않는다', () => {
      const msg = apiErrorText(
        new Error('API Error: 400 — 잔고가 부족합니다.'),
        MOCK_FALLBACK,
      );
      expect(mockOrderErrorAlert(msg)).toEqual({ title: MOCK_ORDER_TITLE_ERROR, body: msg });
      expect(MOCK_ORDER_TITLE_ERROR).toBe('모의주문 실패');
    });

    it('장 마감처럼 서버가 사유만 준 회도 그대로다', () => {
      const msg = apiErrorText(
        thrownByClient('장 마감 — 정규장(09:00~15:30)에만 주문할 수 있습니다.'),
        MOCK_FALLBACK,
      );
      expect(mockOrderErrorAlert(msg)).toEqual({ title: MOCK_ORDER_TITLE_ERROR, body: msg });
    });

    it('사유가 아예 없는 회의 화면 기본 문장도 건드리지 않는다', () => {
      const msg = apiErrorText(new Error(''), MOCK_FALLBACK);
      expect(msg).toBe(MOCK_FALLBACK);
      expect(mockOrderErrorAlert(msg)).toEqual({ title: MOCK_ORDER_TITLE_ERROR, body: MOCK_FALLBACK });
    });

    it('서버에 닿지도 못한 회 — 「나갔는지 모른다」를 씌우지 않는다', () => {
      const msg = apiErrorText(new Error('Network request failed'), MOCK_FALLBACK);
      expect(mockOrderErrorAlert(msg)).toEqual({ title: MOCK_ORDER_TITLE_ERROR, body: msg });
    });
  });
});


// ─────────────────────────────────────────────────────────────────────────────
// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ — 예외로 끝난 회의 **기본 문장**
//   `apiErrorText` 가 서버 사유를 못 찾는 회(⑴ message 없음 ⑵ detail 빈 HTTP 오류)에
//   주문 화면이 넘기는 값이다. 여태 그 값이 「다시 시도해 주세요」라고 권했다.
// ─────────────────────────────────────────────────────────────────────────────

describe('orderThrownFallback — 접수됐는지 모르는 자리에서 재주문을 권하지 않는다', () => {
  it('★「다시 시도해 주세요」가 한 글자도 없다★ 실자금 이중주문의 방아쇠다', () => {
    for (const account of [
      undefined,
      { assetClass: 'stock', isMock: false },
      { assetClass: 'crypto', isMock: false },
      { assetClass: 'stock', isMock: true },
      { assetClass: 'futures_option', isMock: false },
    ]) {
      expect(orderThrownFallback(account)).not.toContain('다시 시도해');
    }
  });

  it('실패로 단정하지 않는다 — 「끝나지 않았다」까지만 말한다(§178)', () => {
    expect(orderThrownFallback()).toContain(ORDER_THROWN_HEAD);
    expect(orderThrownFallback()).not.toContain('실패');
  });

  it('서버가 답한 회와 **같은 모양**으로 갈라진다 — 제목은 「주문 결과 확인 필요」', () => {
    const alert = orderErrorAlert(orderThrownFallback({ assetClass: 'stock', isMock: false }));
    expect(alert.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(alert.body).toContain('⚠️ 같은 주문을 다시 내기 전에');
    // 꼬리는 백엔드 원문 그대로다 — 새 문구를 짓지 않았다.
    expect(ORDER_UNKNOWN_TAIL).toBe(BACKEND_TAIL);
  });

  it('★실계좌·물어볼 수 있는 자산군이면 «그 주문이 실제로 있는 칸» 을 가리킨다★', () => {
    const stock = orderThrownFallback({ assetClass: 'stock', isMock: false });
    expect(stock).toContain('「증권사 미체결 주문」 칸에서 확인해 주세요');
    // 없다고 «안 나갔다» 가 아니라는 것까지 말한다.
    expect(stock).toContain('바로 체결된 주문은 그 칸에 없고');

    expect(orderThrownFallback({ assetClass: 'crypto', isMock: false })).toContain(
      '「거래소 미체결 주문」 칸에서',
    );
  });

  it('★가리킬 수 없는 회에는 그 줄을 더하지 않는다(§178)★ 없는 칸으로 보내지 않는다', () => {
    for (const account of [
      undefined,
      null,
      { assetClass: 'stock', isMock: true },
      { assetClass: 'stock', isMock: null },
      { assetClass: 'futures_option', isMock: false },
    ]) {
      const t = orderThrownFallback(account);
      expect(t).not.toContain('칸에서 확인해 주세요');
      // 꼬리가 이미 「미체결 목록과 체결내역을 확인하라」고 한다 — 두 번 적지 않는다.
      expect(t).not.toContain(ORDER_CHECK_LEDGER);
      expect(t).toBe(`${ORDER_THROWN_HEAD}\n${ORDER_UNKNOWN_TAIL}`);
    }
  });

  it('detail 이 빈 HTTP 오류에서도 상태코드를 잃지 않는다(`apiErrorText` 의 ⑵ 갈래)', () => {
    // ★`client.ts:242` 가 실제로 던지는 꼴★ 사유가 비면 줄표 없이 `API Error: 500` 이다.
    const msg = apiErrorText(new Error('API Error: 500'), orderThrownFallback({ assetClass: 'stock', isMock: false }));
    const alert = orderErrorAlert(msg);
    expect(alert.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(alert.body).toContain('(500)');
    expect(alert.body).toContain('「증권사 미체결 주문」 칸에서');
  });
});

/* ── 서버가 준 문장에도 «어디서 보나» (2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹) ─────────────── */
describe('orderErrorAlert(msg, account) — 서버 사유가 실려 온 회도 칸을 가리킨다', () => {
  /** 백엔드 `order_submit_failure_message` 5xx 갈래가 실제로 짓는 꼴. */
  const detail = `증권사·거래소가 요청을 처리하지 못했습니다. ${BACKEND_TAIL} (HTTP 502, 오류 종류: HTTPStatusError)`;
  const msg = apiErrorText(thrownByClient(detail), ORDER_FALLBACK);

  it('★여태 이 회는 «죽은 표» 만 가리켰다 — 이제 그 주문이 실제로 있는 칸을 말한다★', () => {
    // 계좌를 안 넘기면 여태 그대로다(이 줄이 이 조각 이전의 화면이다).
    expect(orderErrorAlert(msg).body).not.toContain('칸에서 확인해 주세요');

    const alert = orderErrorAlert(msg, { assetClass: 'stock', isMock: false });
    expect(alert.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(alert.body).toContain('「증권사 미체결 주문」 칸에서 확인해 주세요');
    // 없다고 «안 나갔다» 가 아니라는 것까지 말한다.
    expect(alert.body).toContain('바로 체결된 주문은 그 칸에 없고');
    // ⚠️ 한 줄은 여전히 마지막 줄이다 — 더한 줄이 그 위에 선다.
    expect(alert.body.split('\n').pop()).toBe(`⚠️ ${BACKEND_TAIL.split('— ')[1]}`);
  });

  it('코인 계좌는 거래소 칸을 가리킨다 — 판정은 «어디서 보나» 한 벌이다', () => {
    expect(orderErrorAlert(msg, { assetClass: 'crypto', isMock: false }).body).toContain(
      '「거래소 미체결 주문」 칸에서',
    );
  });

  it('★서버 문장은 한 글자도 안 고친다 — 줄을 더할 뿐이다★', () => {
    const plain = orderErrorAlert(msg).body;
    const withAccount = orderErrorAlert(msg, { assetClass: 'stock', isMock: false }).body;
    // 여태 본문이 새 본문 안에 그대로 있고, 는 것은 한 줄뿐이다.
    const added = withAccount.split('\n').filter((l) => !plain.split('\n').includes(l));
    expect(added).toHaveLength(1);
    expect(added[0]).toBe(orderCheckLedgerText({ assetClass: 'stock', isMock: false }));
  });

  it('★가리킬 수 없는 계좌에는 그 줄을 더하지 않는다(§178)★ 없는 칸으로 보내지 않는다', () => {
    for (const account of [
      undefined,
      null,
      { assetClass: 'stock', isMock: true },
      { assetClass: 'stock', isMock: null },
      { assetClass: 'futures_option', isMock: false },
    ]) {
      expect(orderErrorAlert(msg, account).body).toBe(orderErrorAlert(msg).body);
    }
  });

  it('★같은 말을 두 번 적지 않는다★ 폰이 스스로 지은 문장은 그 줄을 이미 갖고 있다', () => {
    const account = { assetClass: 'stock', isMock: false } as const;
    const thrown = orderThrownFallback(account);
    const body = orderErrorAlert(thrown, account).body;
    const where = orderCheckLedgerText(account);
    expect(body.split(where)).toHaveLength(2);
  });

  it('★사유가 분명한 회에는 안 붙는다(§178)★ 거절에 없는 불확실을 지어내지 않는다', () => {
    const rejected = apiErrorText(
      new Error('API Error: 400 — 주문 수량은 1주 이상이어야 합니다.'),
      ORDER_FALLBACK,
    );
    expect(orderErrorAlert(rejected, { assetClass: 'stock', isMock: false })).toEqual({
      title: ORDER_TITLE_ERROR,
      body: rejected,
    });
  });

  it('★계좌를 안 넘긴 모의 갈래는 여태 그대로다(§178)★ — 넘긴 회는 `mockOrderThrown.test.ts` 가 못질한다', () => {
    expect(mockOrderErrorAlert(msg).body).not.toContain('칸에서 확인해 주세요');
  });
});

/* ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″ (2026-09-19) ─────────────────────────────────────────
 * 모의 계좌는 «접수됐는지 모르는» 회에 한 줄도 못 듣고 있었다 — 접수된 회에는
 * 이미 듣고 있는 바로 그 말을. 게이트(`orderCheckLedgerPointsToPanel`)가 실계좌만
 * 참이라 그랬다. 이제 `orderCheckLedgerSaysWhere` 한 벌로 잰다.
 */
describe('예외로 끝난 회 — 모의 계좌도 «어디서 보나» 를 듣는다', () => {
  /** 도는 모의 코인 — 접수 갈래가 「앱 「계좌 → 체결」」 을 가리키는 바로 그 계좌. */
  const runningMockCrypto = {
    assetClass: 'crypto',
    isMock: true,
    brokerType: 'mock',
    running: true,
  };
  /** 한투 모의 국내주식 — 모의여도 KIS 모의투자 «실제 서버» 다. */
  const kisPaperStock = {
    assetClass: 'stock',
    isMock: true,
    brokerType: 'hantu',
    running: true,
  };
  /** 멎은 모의 코인 — 가리킬 곳이 없다는 것까지가 사실이다. */
  const stoppedMockCrypto = { ...runningMockCrypto, running: false };

  it('기본 문장이 그 계좌의 문장을 싣는다 — 예전엔 한 줄도 없었다', () => {
    for (const account of [runningMockCrypto, kisPaperStock, stoppedMockCrypto]) {
      const text = orderThrownFallback(account);
      expect(text).toContain(orderCheckLedgerText(account));
      // 일반 문장(0건인 장부를 가리키는 말)은 절대 실리지 않는다.
      expect(text).not.toContain(ORDER_CHECK_LEDGER);
    }
  });

  it('서버가 사유를 준 회에도 같은 한 줄이 붙는다', () => {
    const alert = orderErrorAlert(BACKEND_TAIL, runningMockCrypto);
    expect(alert.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(alert.body).toContain(orderCheckLedgerText(runningMockCrypto));
  });

  it('모의인지 «모르는» 회는 여태 그대로다 — 없는 칸을 가리키지 않는다(§178)', () => {
    const unknown = { assetClass: 'crypto', isMock: null };
    expect(orderThrownFallback(unknown)).not.toContain(ORDER_CHECK_LEDGER);
    expect(orderThrownFallback(unknown)).toBe(orderThrownFallback(null));
    expect(orderErrorAlert(BACKEND_TAIL, unknown).body).toBe(
      orderErrorAlert(BACKEND_TAIL, null).body,
    );
  });

  it('화면이 그 둘을 안 넘기면 모의 갈래가 통째로 안 걸린다 — 그래서 넘긴다', () => {
    // `app/order.tsx` 의 예외 갈래가 여태 넘기던 계좌(brokerType·running 없음).
    const halfAccount = { assetClass: 'crypto', isMock: true, connectionType: null };
    expect(orderThrownFallback(halfAccount)).not.toContain(orderCheckLedgerText(runningMockCrypto));
    // 그 회는 «모름» 과 같아 아무 말도 안 한다 — 지금 화면이 고친 바로 그 자리다.
    expect(orderThrownFallback(halfAccount)).toBe(orderThrownFallback(null));
  });
});


/* ── 한 알림이 두 곳을 대던 자리 (2026-09-19, 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ²″ᵝ) ──────────────
 *
 * 백엔드가 키움·대신·NH 실계좌에 보내는 꼬리(`LIVE_NO_LEDGER_ORDER_ERROR_TAIL`)와,
 * 폰이 그 아래 이어 붙이던 줄이 **서로 다른 곳**을 짚었다.
 */
describe('orderErrorAlert — 그 칸이 답하지 못하는 실계좌에는 칸을 안 짚는다', () => {
  /** 백엔드 `LIVE_NO_LEDGER_ORDER_ERROR_TAIL` 원문 그대로. 글자가 달라지면 여기가 먼저 깨진다. */
  const BACKEND_NO_LEDGER_TAIL =
    '이 주문이 증권사·거래소로 나갔는지는 확인되지 않았습니다 — ' +
    '같은 주문을 다시 내기 전에 증권사·거래소에서 직접 확인해 주세요. ' +
    '이 앱의 「미체결」 목록과 「계좌 → 체결」 에는 이 주문이 남지 않습니다' +
    '(안 나갔다는 뜻이 아닙니다).';

  const kiwoom = { assetClass: 'stock', isMock: false, brokerType: 'kiwoom' } as const;
  const detail = `주문을 보냈지만 증권사·거래소가 제한 시간 안에 답하지 않았습니다. ${BACKEND_NO_LEDGER_TAIL} (오류 종류: ReadTimeout)`;
  const msg = apiErrorText(thrownByClient(detail), ORDER_FALLBACK);

  it('★서버가 이미 말한 회에 같은 말을 한 번 더 적지 않는다★ 줄이 늘지 않는다', () => {
    const body = orderErrorAlert(msg, kiwoom).body;
    expect(body).toBe(orderErrorAlert(msg).body);
    expect(body).not.toContain('「증권사 미체결 주문」 칸에서 확인해 주세요');
    // 서버가 짚은 곳은 그대로 남는다.
    expect(body).toContain('이 앱의 「미체결」 목록과 「계좌 → 체결」 에는 이 주문이 남지 않습니다');
  });

  it('★제목과 ⚠️ 한 줄은 여태 그대로다★ 강조를 잃지 않는다', () => {
    const alert = orderErrorAlert(msg, kiwoom);
    expect(alert.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(alert.body.split('\n').pop()).toBe(
      '⚠️ 같은 주문을 다시 내기 전에 증권사·거래소에서 직접 확인해 주세요.',
    );
  });

  it('폰이 스스로 짓는 회도 같은 곳을 짚는다 — 두 벌로 갈라지지 않는다', () => {
    const thrown = orderThrownFallback(kiwoom);
    expect(thrown).toContain(liveNoOpenOrdersPanelText('stock'));
    expect(thrown).not.toContain('「증권사 미체결 주문」 칸에서 확인해 주세요');
    expect(orderErrorAlert(thrown, kiwoom).title).toBe(ORDER_TITLE_UNKNOWN);
  });

  it('★한투 실계좌는 0줄 바뀌지 않는다★ 그 계좌는 그 칸이 정말로 답한다', () => {
    const hantu = { assetClass: 'stock', isMock: false, brokerType: 'hantu' } as const;
    const plain = `주문을 보냈지만 증권사·거래소가 제한 시간 안에 답하지 않았습니다. ${BACKEND_TAIL} (오류 종류: ReadTimeout)`;
    const body = orderErrorAlert(apiErrorText(thrownByClient(plain), ORDER_FALLBACK), hantu).body;
    expect(body).toContain('「증권사 미체결 주문」 칸에서 확인해 주세요');
    expect(body).toContain(orderCheckLedgerText(hantu));
  });
});
