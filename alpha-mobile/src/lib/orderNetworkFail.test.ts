/**
 * orderNetworkFail — 「답을 못 받은 회」의 주문 문장 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²)
 *
 * ★재고 나서 집었다(2026-09-18 · 이 PC 의 `node_modules` 소스 · 추측 0건)★
 * 항목은 「`Network request failed` 갈래가 정말로 «기기를 못 떠난» 회뿐인지를 재야
 * 집을 수 있다」였다. 재 보니 **아니다** —
 *   · `react-native/Libraries/Network/XMLHttpRequest.js:383` `__didCompleteResponse(
 *     requestId, error, timeOutError)` 는 **응답이 끝날 때** 불리고, `error` 가 있으면
 *     `_hasError = true` → `setReadyState(DONE)`(`:647`)에서 `error` 이벤트를 쏜다.
 *   · 그 앞에 `__didReceiveResponse`(`:304`)·`__didReceiveData`(`:332`, `LOADING`)가
 *     이미 지나갔을 수 있다 — **헤더·본문 일부를 받은 뒤 끊긴 회**가 같은 이벤트다.
 *   · `whatwg-fetch/dist/fetch.umd.js:565` `xhr.onerror` 가 그 모두를
 *     `TypeError('Network request failed')` **한 문자열**로 뭉친다.
 * 즉 서버가 주문을 받은 뒤 답만 못 온 회가 이 갈래로 온다. 그런데 화면은 그 회에
 * 「잠시 후 다시 시도해 주세요」라고 권했다 — 실자금 이중주문의 방아쇠다.
 */
import { describe, it, expect } from 'vitest';
import {
  orderNetworkFailText,
  orderThrownText,
  orderThrownFallback,
  orderErrorAlert,
  ORDER_UNKNOWN_TAIL,
} from './orderResultWarning';
import { ORDER_CHECK_LEDGER, ORDER_TITLE_UNKNOWN } from './orderPlaceResult';
import {
  NETWORK_FAIL_TEXT,
  NETWORK_FAIL_REASON,
  NETWORK_FAIL_RETRY_ADVICE,
} from './apiErrorText';

/** RN 런타임이 실제로 던지는 값(위 머리말의 `xhr.onerror`). */
const NETWORK_FAIL = new TypeError('Network request failed');

/** 실계좌·물어볼 수 있는 자산군 — 가리킬 수 있는 회. */
const REAL_STOCK = { assetClass: 'stock', isMock: false };

describe('다른 화면의 문장은 한 글자도 안 바뀐다', () => {
  // ★조각을 나눈 것뿐이다★ 시세·잔고 조회는 다시 눌러도 같은 일이 두 번 일어나지
  //   않아 그 권유가 옳다. 값이 달라지면 27개 화면이 조용히 따라 바뀐다.
  it('`NETWORK_FAIL_TEXT` 는 종전 문자열 그대로다', () => {
    expect(NETWORK_FAIL_TEXT).toBe(
      '서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.',
    );
    expect(`${NETWORK_FAIL_REASON} ${NETWORK_FAIL_RETRY_ADVICE}`).toBe(NETWORK_FAIL_TEXT);
  });
});

describe('주문 갈래 — 답을 못 받은 회', () => {
  it('★재주문을 권하지 않는다★ 「다시 시도」 한 절이 사라진다', () => {
    for (const account of [
      undefined,
      null,
      REAL_STOCK,
      { assetClass: 'crypto', isMock: false },
      { assetClass: 'stock', isMock: true },
      { assetClass: 'stock', isMock: null },
      { assetClass: 'futures_option', isMock: false },
    ]) {
      const t = orderNetworkFailText(account);
      expect(t).not.toContain(NETWORK_FAIL_RETRY_ADVICE);
      expect(t).not.toContain('다시 시도해');
    }
  });

  it('관측한 사실은 그대로 남긴다 — 앞머리는 공용 문장의 앞 조각이다(새 문구 0개)', () => {
    expect(orderNetworkFailText(REAL_STOCK).startsWith(NETWORK_FAIL_REASON)).toBe(true);
  });

  it('★「나갔는지 모른다」까지 말한다(§178)★ 꼬리는 백엔드 원문을 베낀 그 문장', () => {
    expect(orderNetworkFailText(REAL_STOCK)).toContain(ORDER_UNKNOWN_TAIL);
    // 실패로 단정하지도 않는다 — 우리가 아는 것은 「답을 못 받았다」 하나다.
    expect(orderNetworkFailText(REAL_STOCK)).not.toContain('주문이 실패');
  });

  it('서버가 답한 회와 **같은 모양**으로 갈라진다 — 제목 「주문 결과 확인 필요」 + ⚠️', () => {
    const alert = orderErrorAlert(orderNetworkFailText(REAL_STOCK));
    expect(alert.title).toBe(ORDER_TITLE_UNKNOWN);
    expect(alert.body).toContain('⚠️ 같은 주문을 다시 내기 전에');
  });

  it('★가리킬 수 있을 때만 가리킨다(§178)★ 실계좌·물어볼 수 있는 자산군만', () => {
    expect(orderNetworkFailText(REAL_STOCK)).toContain(
      '「증권사 미체결 주문」 칸에서 확인해 주세요',
    );
    expect(orderNetworkFailText({ assetClass: 'crypto', isMock: false })).toContain(
      '「거래소 미체결 주문」 칸에서',
    );
    for (const account of [
      undefined,
      null,
      { assetClass: 'stock', isMock: true },
      { assetClass: 'stock', isMock: null },
      { assetClass: 'futures_option', isMock: false },
    ]) {
      const t = orderNetworkFailText(account);
      expect(t).not.toContain('칸에서 확인해 주세요');
      expect(t).not.toContain(ORDER_CHECK_LEDGER);
      expect(t).toBe(`${NETWORK_FAIL_REASON}\n${ORDER_UNKNOWN_TAIL}`);
    }
  });
});

describe('가름은 `orderThrownText` 한 벌 — 화면에 `if` 를 두지 않는다', () => {
  it('`Network request failed` 갈래만 이 문장을 쓴다(접두사가 붙은 꼴도 같다)', () => {
    for (const err of [
      NETWORK_FAIL,
      new Error('Network request failed'),
      'TypeError: Network request failed',
      new Error('  Network request failed  '),
    ]) {
      expect(orderThrownText(err, REAL_STOCK)).toBe(orderNetworkFailText(REAL_STOCK));
    }
  });

  it('★서버가 사유를 준 회는 0글자도 안 바뀐다★ 그 문장만 그대로 싣는다', () => {
    expect(orderThrownText(new Error('API Error: 400 — 주문가능금액이 부족합니다.'), REAL_STOCK))
      .toBe('주문가능금액이 부족합니다.');
  });

  it('사유 안에 그 영어가 «들어 있는» 회는 서버에 닿은 것이다 — 뭉치지 않는다', () => {
    const msg = 'API Error: 502 — upstream Network request failed';
    expect(orderThrownText(new Error(msg), REAL_STOCK)).toBe('upstream Network request failed');
  });

  it('그 밖의 예외는 앞 회차 기본 문장 그대로다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ)', () => {
    expect(orderThrownText(new Error(''), REAL_STOCK)).toBe(orderThrownFallback(REAL_STOCK));
    expect(orderThrownText({}, REAL_STOCK)).toBe(orderThrownFallback(REAL_STOCK));
    expect(orderThrownText(new Error('API Error: 500'), REAL_STOCK)).toContain('(500)');
  });
});
