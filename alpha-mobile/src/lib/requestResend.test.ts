import { describe, it, expect } from 'vitest';
import { isResendSafe, pathOfUrl, noResendTimeoutText } from './requestResend';
import { orderErrorAlert, ORDER_TITLE_ERROR, ORDER_UNKNOWN_TAIL } from './orderResultWarning';
import { ORDER_TITLE_UNKNOWN } from './orderPlaceResult';
import { isServerNoAnswerMessage } from './orderSendReach';

const BASE = 'https://api.krai.co.kr';

describe('pathOfUrl', () => {
  it('스킴+호스트와 쿼리를 뗀다', () => {
    expect(pathOfUrl(`${BASE}/api/auth/login`)).toBe('/api/auth/login');
    expect(pathOfUrl(`${BASE}/api/quote?symbol=005930`)).toBe('/api/quote');
    expect(pathOfUrl('http://localhost:8000/api/auth/login')).toBe('/api/auth/login');
    expect(pathOfUrl('/api/auth/login')).toBe('/api/auth/login');
  });

  it('끝 슬래시는 하나로 본다 — 경로 하나가 두 판정이 되면 안 된다', () => {
    expect(pathOfUrl(`${BASE}/api/auth/login/`)).toBe('/api/auth/login');
    expect(pathOfUrl(`${BASE}/`)).toBe('/');
  });
});

describe('isResendSafe — 다시 보내면 같은 일이 두 번 일어나는가', () => {
  it('★주문 POST 는 다시 보내지 않는다★ (이 조각이 막으려는 바로 그 요청)', () => {
    expect(isResendSafe(`${BASE}/api/instances/12/order`, 'POST')).toBe(false);
  });

  it('정정·취소도 다시 보내지 않는다', () => {
    expect(isResendSafe(`${BASE}/api/orders/modify`, 'POST')).toBe(false);
    expect(isResendSafe(`${BASE}/api/orders/cancel`, 'POST')).toBe(false);
    expect(isResendSafe(`${BASE}/api/strategies/3`, 'PUT')).toBe(false);
    expect(isResendSafe(`${BASE}/api/strategies/3`, 'DELETE')).toBe(false);
  });

  it('조회는 그대로 다시 보낸다 — 2026-08-17 콜드스타트 재시도를 없애지 않는다', () => {
    expect(isResendSafe(`${BASE}/api/quote?symbol=005930`, 'GET')).toBe(true);
    expect(isResendSafe(`${BASE}/api/auth/me`, 'GET')).toBe(true);
    expect(isResendSafe(`${BASE}/api/quote`, 'head')).toBe(true);
    // 메서드를 안 준 회는 `fetch` 기본값과 같은 GET 이다.
    expect(isResendSafe(`${BASE}/api/quote`, undefined)).toBe(true);
    expect(isResendSafe(`${BASE}/api/quote`, null)).toBe(true);
  });

  it('앱에 들어가는 길 넷은 그대로 다시 보낸다 — 첫 고객이 항상 실패하면 안 된다', () => {
    expect(isResendSafe(`${BASE}/api/auth/login`, 'POST')).toBe(true);
    expect(isResendSafe(`${BASE}/api/auth/refresh`, 'POST')).toBe(true);
    expect(isResendSafe(`${BASE}/api/auth/register`, 'POST')).toBe(true);
    expect(isResendSafe(`${BASE}/api/auth/trial-signup`, 'POST')).toBe(true);
  });

  it('★같은 /api/auth/ 라도 회원 탈퇴는 다시 보내지 않는다★ 앞머리로 뭉뚱그리지 않는다', () => {
    expect(isResendSafe(`${BASE}/api/auth/me`, 'DELETE')).toBe(false);
  });

  it('허용 목록에 없는 새 POST 는 기본이 «안 보냄» 이다(deny by default)', () => {
    expect(isResendSafe(`${BASE}/api/auth/login-something-else`, 'POST')).toBe(false);
    expect(isResendSafe(`${BASE}/api/payment/manual-extend`, 'POST')).toBe(false);
  });

  it('메서드는 대소문자를 안 가린다', () => {
    expect(isResendSafe(`${BASE}/api/auth/login`, 'post')).toBe(true);
    expect(isResendSafe(`${BASE}/api/instances/12/order`, 'post')).toBe(false);
  });
});

describe('noResendTimeoutText — PC 와 같은 문장 한 벌', () => {
  it('★PC(alpha-desktop/src/api/backend.ts) 원문과 글자까지 같다★', () => {
    // 베낀 원문. PC 가 문장을 바꾼 날 이 줄이 먼저 깨진다.
    expect(noResendTimeoutText(20_000)).toBe(
      '서버가 20초 안에 응답하지 않았습니다. ' +
      '요청이 처리됐을 수도 있으니 다시 시도하기 전에 결과를 먼저 확인해 주세요.',
    );
  });

  it('상한을 바꾸면 초도 같이 바뀐다 — 숫자를 손으로 적어 두지 않는다', () => {
    expect(noResendTimeoutText(30_000)).toContain('30초 안에');
  });
});

describe('주문 결과 알림과 겹치지 않는다 (조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴ 와의 대조)', () => {
  const msg = noResendTimeoutText(20_000);

  it('제목이 「주문 오류」가 아니라 「주문 결과 확인 필요」다 — 실패가 아니라 모름이다', () => {
    const alert = orderErrorAlert(msg);
    expect(alert.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(alert.title).not.toBe(ORDER_TITLE_ERROR);
  });

  it('«확인하라» 가 본문에 묻히지 않고 마지막 줄로 선다', () => {
    const alert = orderErrorAlert(msg);
    expect(alert.body).toContain('\n\n⚠️ 다시 시도하기 전에 결과를 먼저 확인해 주세요.');
  });

  it('★같은 말을 두 번 적지 않는다★ 백엔드 꼬리가 덧붙지 않는다', () => {
    const alert = orderErrorAlert(msg);
    expect(alert.body).not.toContain(ORDER_UNKNOWN_TAIL);
    expect(alert.body.match(/다시 시도하기 전에/g)).toHaveLength(1);
  });

  it('관측한 사실은 한 글자도 안 버린다', () => {
    const alert = orderErrorAlert(msg);
    expect(alert.body).toContain('서버가 20초 안에 응답하지 않았습니다.');
    expect(alert.body).toContain('요청이 처리됐을 수도 있으니');
  });

  it('★조회 무응답과 «같은 뜻» 이다 — 둘 다 「서버가 받았는지 모른다」다★', () => {
    // ★2026-09-20 되쟀다(조각 ᵈʳᵛ-k)★ 여기는 종전에 `toBe(false)` 를 못박고 있었다.
    //   뜻은 「확인창(`orderSendReach`)의 갈래를 건드리지 않는다」였는데, 못박은 것은
    //   **함께 쓰는 자** 였다. 그 자를 쓰는 곳이 확인창만이 아니다 —
    //   모의투자 되돌리기(`mockResetThrown` ⑵)도 같은 자를 쓰고, 그쪽이 받는 문장은
    //   **오직 이 꼴** 이다(되돌리기는 POST 라 재전송 갈래에 닿지 않는다).
    //   그래서 좁은 자는 되돌리기의 타임아웃을 전부 「초기화 실패」로 단정하게 했다.
    expect(isServerNoAnswerMessage(msg)).toBe(true);
    expect(isServerNoAnswerMessage('서버가 응답하지 않습니다 (110초 대기).')).toBe(true);
  });

  it('★그래도 확인창이 보는 것은 여태 그대로다★ 조회는 이 꼴을 낼 수 없다', () => {
    // 확인창에 들어가는 실패는 넷 다 GET 이다(`getHoldings`·`getInstanceStockBalance`·
    // `getPending` — `app/order.tsx:817,462,532`). GET 은 `isResendSafe` 가 참이라
    // 재전송 갈래로 가고, 이 문장(`noResendTimeoutText`)은 구조적으로 나오지 않는다.
    expect(isResendSafe('/api/account/holdings', 'GET')).toBe(true);
    expect(isResendSafe('/api/account/pending', 'GET')).toBe(true);
    // 반대로 되돌리기·주문 POST 는 이 문장만 낸다.
    expect(isResendSafe('/api/instances/7/reset-mock', 'POST')).toBe(false);
    expect(isResendSafe('/api/instances/7/order', 'POST')).toBe(false);
  });
});
