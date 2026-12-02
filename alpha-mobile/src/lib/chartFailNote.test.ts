// 조각 ㊳⁹ — 폰 시세 탭 차트 서브탭이 실패 사유를 버리지 않는다.
import { describe, it, expect } from 'vitest';
import {
  chartFailNote,
  chartRoute,
  chartEmptyMeaning,
  chartNoSourceHint,
  CHART_FAIL_TITLE,
  CHART_NO_SOURCE_TITLE,
} from './chartFailNote';
import { NETWORK_FAIL_TEXT } from './apiErrorText';

describe('chartFailNote', () => {
  it('세션이 끊겼으면 그 말을 그대로 전한다 — 재시도만 반복하게 두지 않는다', () => {
    const note = chartFailNote('stock', '005930', '국내주식', new Error('인증 만료'));
    expect(note).toContain('인증 만료');
  });

  it('서버가 준 detail 을 버리지 않는다', () => {
    const note = chartFailNote(
      'crypto', 'KRW-BTC', '코인 KR',
      new Error('API Error: 503 — 캔들 서버 점검 중입니다'),
    );
    expect(note).toContain('캔들 서버 점검 중입니다');
  });

  it('콜드스타트(응답 없음)는 받은 말 그대로 전한다', () => {
    const note = chartFailNote(
      'us_stock', 'AAPL', '해외주식',
      new Error('서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다.'),
    );
    expect(note).toContain('절전에서 깨어나는 중');
  });

  it('어느 라우트가 막혔는지 한 줄로 남긴다 — 자산군마다 두드리는 곳이 다르다', () => {
    const stock = chartFailNote('stock', '005930', '국내주식', new Error('인증 만료'));
    expect(stock).toContain('요청: 국내주식 차트 /api/market/chart/005930');

    const coin = chartFailNote('crypto', 'KRW-BTC', '코인 KR', new Error('인증 만료'));
    expect(coin).toContain('요청: 코인 KR 차트 /api/crypto/candles/KRW-BTC');
  });

  it('해외주식도 국내와 같은 라우트를 쓴다(코인만 갈린다)', () => {
    expect(chartRoute('us_stock', 'AAPL', '해외주식').path).toBe('/api/market/chart/AAPL');
    expect(chartRoute('stock', '005930', '국내주식').path).toBe('/api/market/chart/005930');
    expect(chartRoute('crypto', 'KRW-BTC', '코인 KR').path).toBe('/api/crypto/candles/KRW-BTC');
  });

  it('사유를 한 마디도 못 얻으면 null — 화면은 종전 그대로다', () => {
    expect(chartFailNote('stock', '005930', '국내주식', undefined)).toBeNull();
    expect(chartFailNote('stock', '005930', '국내주식', new Error(''))).toBeNull();
    expect(chartFailNote('stock', '005930', '국내주식', {})).toBeNull();
  });

  // ── 조각 ㉠⁴ — 서버에 닿지도 못한 실패가 영어로 나가던 것 ──────────
  it('서버에 닿지도 못해도 라우트는 남기되, 영어는 싣지 않는다', () => {
    const note = chartFailNote('stock', '005930', '국내주식', new Error('Network request failed'));
    expect(note).toContain(NETWORK_FAIL_TEXT);
    expect(note).not.toContain('Network request failed');
    expect(note).toContain('/api/market/chart/005930');
  });

  it('그 밖의 기술 문자열뿐이어도 어느 라우트가 막혔는지는 남긴다', () => {
    const note = chartFailNote('stock', '005930', '국내주식', new Error('API Error: 500'));
    expect(note).toContain('API Error: 500');
    expect(note).toContain('/api/market/chart/005930');
  });

  it('제목은 안 바꾼다 — 어느 갈래에서도 참인 관측 사실이다', () => {
    expect(CHART_FAIL_TITLE).toBe('차트 데이터를 불러오지 못했습니다.');
  });
});

// ── 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹‴ — 200+0줄을 「없다」고 말하던 자리 ──────────
describe('chartEmptyMeaning — 0줄의 뜻은 자산군마다 다르다', () => {
  it('코인은 «못 받았다» 다 — 라우트가 실패를 200+[] 로 덮는다', () => {
    expect(chartEmptyMeaning('crypto')).toBe('no_source');
  });

  it('주식 둘은 종전 그대로 «없다» 다 — 이 회차가 재지 않은 자리는 안 바꾼다', () => {
    expect(chartEmptyMeaning('stock')).toBe('absent');
    expect(chartEmptyMeaning('us_stock')).toBe('absent');
  });
});

describe('chartNoSourceHint', () => {
  it('«없는 것이 아니라 받지 못한 것» 이라고 적고, 어느 라우트인지 남긴다', () => {
    const hint = chartNoSourceHint('crypto', 'KRW-BTC', '코인 KR');
    expect(hint).toContain('받지 못한 것입니다');
    expect(hint).toContain('/api/crypto/candles/KRW-BTC');
  });

  it('이 화면이 실제로 하는 일만 적는다 — 당기는 게 아니라 재시도 버튼이다', () => {
    const hint = chartNoSourceHint('crypto', 'KRW-BTC', '코인 KR');
    expect(hint).toContain('재시도');
    expect(hint).not.toContain('아래로 당겨');
  });

  it('거래소를 지목하지 않는다 — 폰이 exchange 를 안 실으므로 서버 기본값일 뿐이다', () => {
    const hint = chartNoSourceHint('crypto', 'KRW-BTC', '코인 KR');
    for (const venue of ['업비트', '빗썸', '코인원']) expect(hint).not.toContain(venue);
  });

  it('제목이 예외 회차와 갈린다 — 「불러오지 못했다」와 「받지 못했다」는 다른 말이다', () => {
    expect(CHART_NO_SOURCE_TITLE).toBe('차트 데이터를 받지 못했습니다.');
    expect(CHART_NO_SOURCE_TITLE).not.toBe(CHART_FAIL_TITLE);
  });
});
