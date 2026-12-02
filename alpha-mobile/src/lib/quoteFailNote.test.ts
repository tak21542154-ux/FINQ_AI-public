import { describe, it, expect } from 'vitest';
import { NETWORK_FAIL_TEXT } from './apiErrorText';
import { quoteFailNote, DEFAULT_QUOTE_FAIL_HINT, type QuoteRoute } from './quoteFailNote';

const CRYPTO: QuoteRoute = { label: '코인 시세', path: '/api/crypto/ticker/KRW-BTT' };
const SPOT: QuoteRoute = { label: '글로벌 현물 시세', path: '/api/futures/ticker/BTC/USDT?exchange=okx' };

describe('quoteFailNote — 백엔드가 사유를 밝힌 경우', () => {
  it('503 detail 을 그대로 첫 줄에 적고 라우트를 잇는다', () => {
    const e = new Error('API Error: 503 — 코인 시세 연결 안 됨 (업비트) — 업비트에 KRW-BTT 종목이 없습니다 (상장 폐지·거래 지원 종료).');
    expect(quoteFailNote(CRYPTO, e)).toBe(
      '코인 시세 연결 안 됨 (업비트) — 업비트에 KRW-BTT 종목이 없습니다 (상장 폐지·거래 지원 종료).\n' +
      '요청: 코인 시세 /api/crypto/ticker/KRW-BTT',
    );
  });
});

describe('quoteFailNote — 우리 클라이언트가 지은 한국어 메시지', () => {
  it('인증 만료는 통신 문제가 아니다 — 그 말을 그대로 낸다', () => {
    expect(quoteFailNote(CRYPTO, new Error('인증 만료'))).toBe(
      '인증 만료\n요청: 코인 시세 /api/crypto/ticker/KRW-BTT',
    );
  });

  it('절전 깨어남 안내(client.ts)를 버리지 않는다', () => {
    const msg = '서버가 응답하지 않습니다 (110초 대기). 서버가 절전에서 깨어나는 중일 수 있습니다 — 잠시 후 다시 시도해 주세요.';
    expect(quoteFailNote(SPOT, new Error(msg))).toBe(
      `${msg}\n요청: 글로벌 현물 시세 /api/futures/ticker/BTC/USDT?exchange=okx`,
    );
  });

  it('거래소가 실시세를 안 줬다는 판정도 그대로 전한다', () => {
    expect(quoteFailNote(SPOT, new Error('okx: 실시세 아님'))).toBe(
      'okx: 실시세 아님\n요청: 글로벌 현물 시세 /api/futures/ticker/BTC/USDT?exchange=okx',
    );
  });

  it('라우트를 두드리기 전에 실패하면 둘째 줄이 없다 — 없는 요청을 지어내지 않는다', () => {
    expect(quoteFailNote(null, new Error('현물 심볼을 알 수 없음'))).toBe('현물 심볼을 알 수 없음');
  });
});

describe('quoteFailNote — 사람에게 보이라고 지은 말이 아닌 경우', () => {
  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  // 서버까지 가지도 못한 갈래는 **사유를 아는** 갈래다 — 런타임이 던진 영어를
  // 뒷줄에 얹지 않고, `apiErrorText` 와 같은 한국어 한 벌로 말한다.
  it('서버에 닿지도 못한 실패는 한국어로 말하고 영어를 남기지 않는다', () => {
    for (const raw of ['Network request failed', 'TypeError: Network request failed', 'Load failed']) {
      expect(quoteFailNote(CRYPTO, new Error(raw))).toBe(
        `${NETWORK_FAIL_TEXT}\n요청: 코인 시세 /api/crypto/ticker/KRW-BTT`,
      );
    }
  });

  // ★부분 일치로 잡지 않는다★ 서버가 준 사유 **안에** 그 영어가 들어 있으면
  // 그건 서버에 닿은 것이다 — 「연결하지 못했습니다」라고 하면 거짓말이 된다.
  it('서버가 준 사유 안에 같은 영어가 들어 있으면 그 사유를 그대로 전한다', () => {
    expect(quoteFailNote(CRYPTO, new Error('API Error: 502 — upstream: Network request failed'))).toBe(
      'upstream: Network request failed\n요청: 코인 시세 /api/crypto/ticker/KRW-BTT',
    );
  });

  it('사유 없이 상태코드만 온 응답도 상태코드는 남긴다', () => {
    expect(quoteFailNote(SPOT, new Error('API Error: 500'))).toBe(
      `${DEFAULT_QUOTE_FAIL_HINT}\n요청: 글로벌 현물 시세 /api/futures/ticker/BTC/USDT?exchange=okx · API Error: 500`,
    );
  });

  it('메시지가 아예 없으면 기존 문구 + 라우트뿐 — 지어내지 않는다', () => {
    expect(quoteFailNote(CRYPTO, undefined)).toBe(
      `${DEFAULT_QUOTE_FAIL_HINT}\n요청: 코인 시세 /api/crypto/ticker/KRW-BTT`,
    );
    expect(quoteFailNote(null, null)).toBe(DEFAULT_QUOTE_FAIL_HINT);
  });

  it('Error 가 아닌 문자열로 던져도 안전하다', () => {
    expect(quoteFailNote(null, 'API Error: 503 — 서버 점검 중')).toBe('서버 점검 중');
  });
});
