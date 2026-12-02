import { describe, it, expect } from 'vitest';
import {
  confirmWithSendReach,
  orderSendReachWarning,
  ORDER_SEND_UNREACHED_NOTE,
  ORDER_SEND_TIMEOUT_NOTE,
  ORDER_SEND_UNREACHED_ACTION,
  isServerNoAnswerMessage,
  orderSentUnknownText,
  ORDER_SENT_UNKNOWN_TITLE,
} from './orderSendReach';
import { cancelFailAlert, cancelFailText, CANCEL_FAIL_TITLE, CANCEL_ROUTE } from './cancelPendingOrder';
import { modifyFailAlert, MODIFY_FAIL_TITLE, MODIFY_ROUTE } from './modifyPendingOrder';
import { noResendTimeoutText } from './requestResend';

describe('orderSendReachWarning', () => {
  it('실패가 없으면 아무 말도 하지 않는다', () => {
    expect(orderSendReachWarning(null)).toBeNull();
    expect(orderSendReachWarning(undefined)).toBeNull();
  });

  it('서버까지 가지도 못한 회 — 나가지 않을 수 있다고 말한다', () => {
    const out = orderSendReachWarning(new Error('Network request failed'));
    expect(out).not.toBeNull();
    expect(out).toContain(ORDER_SEND_UNREACHED_NOTE);
    expect(out).toContain(ORDER_SEND_UNREACHED_ACTION);
  });

  it('서버가 응답하지 않은 회 — 초가 바뀌어도 같은 말을 한다', () => {
    const a = orderSendReachWarning(new Error('서버가 응답하지 않습니다 (110초 대기). 서버가 절전에서 깨어나는 중일 수 있습니다 — 잠시 후 다시 시도해 주세요.'));
    const b = orderSendReachWarning(new Error('서버가 응답하지 않습니다 (30초 대기).'));
    expect(a).toContain(ORDER_SEND_TIMEOUT_NOTE);
    expect(b).toContain(ORDER_SEND_TIMEOUT_NOTE);
  });

  it('★서버가 답을 준 회는 침묵한다★ 거절과 못 닿음을 섞지 않는다', () => {
    // 서버가 400/500 을 줬다는 것은 서버가 살아 있다는 뜻이다 — 잔고 조회만 막히고
    // 주문은 멀쩡히 나가는 계좌가 있다. 여기서 「안 나갈 수 있다」고 하면 거짓이다.
    expect(orderSendReachWarning(new Error('API Error: 400 — 인스턴스를 찾을 수 없습니다.'))).toBeNull();
    expect(orderSendReachWarning(new Error('API Error: 500'))).toBeNull();
    expect(orderSendReachWarning(new Error('인증 만료'))).toBeNull();
  });

  it('사유 안에 그 말이 섞여 있을 뿐이면 침묵한다(완전 일치·앞머리만 본다)', () => {
    expect(
      orderSendReachWarning(new Error('API Error: 500 — upstream said Network request failed')),
    ).toBeNull();
  });

  it('단언하지 않는다 — 「나가지 않습니다」라고 쓰지 않는다', () => {
    const out = orderSendReachWarning(new Error('Network request failed')) ?? '';
    expect(out).toContain('나가지 않을 수 있습니다');
    expect(out).not.toContain('나가지 않습니다.');
  });

  it('다시 누르라고 하지 않는다 — 이중 주문을 먼저 말한다', () => {
    const out = orderSendReachWarning(new Error('Network request failed')) ?? '';
    expect(out).toContain('이중 주문');
    expect(out).not.toContain('다시 시도');
  });

  it('문자열로 던져진 실패도 같은 갈래로 본다', () => {
    expect(orderSendReachWarning('Network request failed')).toContain(ORDER_SEND_UNREACHED_NOTE);
    expect(orderSendReachWarning('')).toBeNull();
  });

  it('사람이 읽을 말이 없는 값에는 아무 말도 만들지 않는다', () => {
    expect(orderSendReachWarning({})).toBeNull();
    expect(orderSendReachWarning(123)).toBeNull();
  });
});

describe('정정/취소 갈래 — 같은 사정, 다른 결과 (BACKLOG ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁶)', () => {
  const netFail = new Error('Network request failed');
  const noAnswer = new Error('서버가 응답하지 않습니다 (110초 대기).');

  it('취소 갈래는 ★주문이 그대로 살아 있어 체결된다★ 를 말한다', () => {
    const out = orderSendReachWarning(netFail, 'cancel') ?? '';
    expect(out).toContain('취소 요청도 같은 서버로 나갑니다');
    expect(out).toContain('그대로 살아 있어 체결될 수 있습니다');
  });

  it('★취소에 「이중 주문」이라고 적으면 정반대의 거짓말이다★', () => {
    // 취소가 안 나간 회의 위험은 «주문이 두 번 나가는 것» 이 아니라
    // «취소한 줄 알았던 주문이 그대로 체결되는 것» 이다.
    expect(orderSendReachWarning(netFail, 'cancel')).not.toContain('이중 주문');
    expect(orderSendReachWarning(noAnswer, 'cancel')).not.toContain('이중 주문');
  });

  it('정정 갈래는 ★원래 가격·수량 그대로 살아 있다★ 를 말한다', () => {
    const out = orderSendReachWarning(netFail, 'modify') ?? '';
    expect(out).toContain('정정 요청도 같은 서버로 나갑니다');
    expect(out).toContain('원래 가격·수량 그대로 살아 있습니다');
    expect(out).not.toContain('이중 주문');
  });

  it('세 갈래 모두 단언하지 않고, 다시 누르라고도 하지 않는다', () => {
    for (const kind of ['order', 'modify', 'cancel'] as const) {
      for (const err of [netFail, noAnswer]) {
        const out = orderSendReachWarning(err, kind) ?? '';
        expect(out).toContain('나가지 않을 수 있습니다');
        expect(out).not.toContain('다시 시도');
      }
    }
  });

  it('서버가 답을 준 회는 갈래와 무관하게 침묵한다', () => {
    const rejected = new Error('API Error: 400 — 미체결 주문이 없습니다.');
    expect(orderSendReachWarning(rejected, 'cancel')).toBeNull();
    expect(orderSendReachWarning(rejected, 'modify')).toBeNull();
  });

  it('기본 갈래는 주문이다 — 종전 부르는 곳의 말이 한 글자도 안 바뀐다', () => {
    expect(orderSendReachWarning(netFail)).toBe(orderSendReachWarning(netFail, 'order'));
    expect(orderSendReachWarning(netFail)).toContain(ORDER_SEND_UNREACHED_NOTE);
    expect(orderSendReachWarning(netFail)).toContain(ORDER_SEND_UNREACHED_ACTION);
    expect(orderSendReachWarning(noAnswer)).toContain(ORDER_SEND_TIMEOUT_NOTE);
  });
});

describe('confirmWithSendReach', () => {
  it('서버에 닿아 있었으면 본문이 한 글자도 안 바뀐다', () => {
    expect(confirmWithSendReach('주문번호 1 주문을 취소합니다.', null, 'cancel')).toBe(
      '주문번호 1 주문을 취소합니다.',
    );
    // 서버가 «거절» 한 회도 마찬가지다 — 서버는 살아 있다.
    expect(
      confirmWithSendReach('주문번호 1 주문을 취소합니다.', new Error('API Error: 400'), 'cancel'),
    ).toBe('주문번호 1 주문을 취소합니다.');
  });

  it('★무엇을 취소하는지가 먼저다★ 경고는 본문 뒤에 붙는다', () => {
    const out = confirmWithSendReach(
      '매수 삼성전자 · 주문량 10 (주문번호 1)\n이 주문을 취소합니다.',
      new Error('Network request failed'),
      'cancel',
    );
    expect(out.startsWith('매수 삼성전자')).toBe(true);
    expect(out).toContain('주문번호 1');
    expect(out.indexOf('주문번호 1')).toBeLessThan(out.indexOf('⚠'));
  });
});

// ── 타임아웃 판정이 «두 꼴» 을 다 가리는가 (2026-09-20, 조각 ᵈʳᵛ-k) ──
//
// ★글자를 베끼지 않는다★ 문장은 `requestResend.noResendTimeoutText` 와
// `client.ts` 가 짓는다. 여기서 문자열 리터럴을 다시 적으면 그쪽이 바뀐 날
// 판정이 조용히 갈라진다 — 그게 이 항목이 생긴 원인이다.
describe('isServerNoAnswerMessage — 우리 클라이언트가 짓는 두 꼴', () => {
  it('재전송하지 않고 끝낸 회(주문·되돌리기 POST)를 «모름» 으로 가른다', () => {
    expect(isServerNoAnswerMessage(noResendTimeoutText(20_000))).toBe(true);
  });

  it('콜드스타트 재시도까지 실패한 회도 그대로 «모름» 이다', () => {
    expect(isServerNoAnswerMessage('서버가 응답하지 않습니다 (110초 대기). 잠시 후 다시 시도해 주세요.')).toBe(true);
  });

  it('서버가 **사유로 준** 무응답은 «모름» 이 아니다 — 서버는 답을 했다', () => {
    // 백엔드 `app/api/routes/crypto.py` 가 짓는 말. 이걸 삼키면 없는 불확실을 만든다(§178).
    expect(isServerNoAnswerMessage('거래소가 제한 시간 안에 응답하지 않았습니다.')).toBe(false);
    expect(isServerNoAnswerMessage('API Error: 500 — 거래소가 제한 시간 안에 응답하지 않았습니다.')).toBe(false);
  });
});

// ── 보낸 **뒤** 던져진 회가 «실패» 인가 «모름» 인가 (2026-09-25, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐᶜ) ──
//
// ★이 항목이 생긴 까닭★ 화면이 갈래를 하나도 안 가르고 「주문 취소 실패」로 못 박아,
// 이미 취소된 주문을 살아 있다고 읽게 만들 수 있었다. 판정은 위의 두 자를 그대로 쓴다.
describe('orderSentUnknownText — 취소·정정을 보낸 뒤', () => {
  it('서버가 답을 준 회는 «실패» 그대로다(null)', () => {
    expect(orderSentUnknownText(new Error('API Error: 400 — 이미 체결된 주문입니다.'), 'cancel')).toBeNull();
    expect(orderSentUnknownText(new Error('API Error: 404 — 주문을 찾을 수 없습니다.'), 'modify')).toBeNull();
  });

  it('던져진 것에서 읽을 글자가 없으면 지어내지 않는다(null)', () => {
    expect(orderSentUnknownText(null, 'cancel')).toBeNull();
    expect(orderSentUnknownText({}, 'modify')).toBeNull();
  });

  it('서버까지 못 간 회는 «취소가 접수됐는지 알 수 없습니다» 로 말한다', () => {
    const out = orderSentUnknownText(new Error('Network request failed'), 'cancel');
    expect(out).toContain('취소가 접수됐는지 알 수 없습니다');
    // ★반대의 거짓말을 하지 않는다★ 취소가 안 나갔으면 주문은 살아 있다.
    expect(out).toContain('그대로 살아 있어 체결될 수 있습니다');
    expect(out).toContain('[다시 조회]');
    expect(out).not.toContain('이중 주문');
  });

  it('서버가 응답하지 않은 회도 «모름» 이다 — 두 꼴을 다 가린다', () => {
    expect(orderSentUnknownText(new Error(noResendTimeoutText(20_000)), 'cancel')).toContain(
      '취소가 접수됐는지 알 수 없습니다',
    );
    expect(
      orderSentUnknownText(
        new Error('서버가 응답하지 않습니다 (110초 대기). 잠시 후 다시 시도해 주세요.'),
        'modify',
      ),
    ).toContain('정정이 접수됐는지 알 수 없습니다');
  });

  it('정정은 «원래 주문이 그대로 살아 있다» 를 말한다 — 다시 누르라고 하지 않는다', () => {
    const out = orderSentUnknownText(new Error('Network request failed'), 'modify');
    expect(out).toContain('원래 가격·수량 그대로 살아 있습니다');
    expect(out).not.toContain('다시 시도');
  });
});

describe('cancelFailAlert / modifyFailAlert — 제목도 「실패」로 못 박지 않는다', () => {
  it('서버가 답을 준 회는 종전 제목·본문 그대로다', () => {
    const a = cancelFailAlert(new Error('API Error: 400 — 이미 체결된 주문입니다.'));
    expect(a.unknown).toBe(false);
    expect(a.title).toBe(CANCEL_FAIL_TITLE);
    expect(a.text).toBe(cancelFailText(new Error('API Error: 400 — 이미 체결된 주문입니다.')));

    const b = modifyFailAlert(new Error('API Error: 404 — 주문을 찾을 수 없습니다.'));
    expect(b.unknown).toBe(false);
    expect(b.title).toBe(MODIFY_FAIL_TITLE);
  });

  it('모르는 회는 제목이 「결과 확인 필요」 고, 라우트 한 줄은 그대로 남는다', () => {
    const a = cancelFailAlert(new Error('Network request failed'));
    expect(a.unknown).toBe(true);
    expect(a.title).toBe(ORDER_SENT_UNKNOWN_TITLE.cancel);
    expect(a.title).not.toContain('실패');
    expect(a.text).toContain(CANCEL_ROUTE.path);

    const b = modifyFailAlert(new Error('Network request failed'));
    expect(b.unknown).toBe(true);
    expect(b.title).toBe(ORDER_SENT_UNKNOWN_TITLE.modify);
    expect(b.text).toContain(MODIFY_ROUTE.path);
  });
});
