import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  cryptoKrQuotePath,
  cryptoKrRequeryVenue,
  cryptoKrVenueChanged,
  cryptoKrVenueName,
} from './cryptoKrVenue';

describe('cryptoKrQuotePath — 국내 코인 시세를 «고객의 거래소»에 묻는다', () => {
  it('기억해 둔 거래소를 쿼리로 싣는다', () => {
    expect(cryptoKrQuotePath('/api/crypto/ticker/KRW-BTC', 'bithumb'))
      .toBe('/api/crypto/ticker/KRW-BTC?exchange=bithumb');
    expect(cryptoKrQuotePath('/api/crypto/orderbook/BTC', 'coinone'))
      .toBe('/api/crypto/orderbook/BTC?exchange=coinone');
  });

  it('고른 적이 없으면 경로를 건드리지 않는다 — 종전 동작(서버가 업비트로 둠)', () => {
    // ★이것이 이 조각의 안전장치다★ 기억이 없는 고객(대다수)의 요청은 2026-09-11
    //   이전과 **바이트 단위로 같아야** 한다.
    for (const v of [null, undefined, '']) {
      expect(cryptoKrQuotePath('/api/crypto/ticker/KRW-BTC', v))
        .toBe('/api/crypto/ticker/KRW-BTC');
    }
  });

  it('깨진 글자는 URL 에 싣지 않는다', () => {
    // 기기에 남은 값은 예전 버전이 적었거나 손상된 것일 수 있다.
    for (const bad of ['빗썸', 'up bit', '../../etc', 'a', '1upbit', 'upbit?x=1']) {
      expect(cryptoKrQuotePath('/api/crypto/ticker/KRW-BTC', bad))
        .toBe('/api/crypto/ticker/KRW-BTC');
    }
  });

  it('대문자·공백은 코드로 눕혀 싣는다', () => {
    expect(cryptoKrQuotePath('/api/crypto/ticker/KRW-BTC', '  Bithumb '))
      .toBe('/api/crypto/ticker/KRW-BTC?exchange=bithumb');
  });

  it('이미 쿼리가 붙은 경로에는 & 로 잇는다 — ? 를 두 번 적어 라우트를 깨지 않는다', () => {
    expect(cryptoKrQuotePath('/api/crypto/ticker/KRW-BTC?x=1', 'upbit'))
      .toBe('/api/crypto/ticker/KRW-BTC?x=1&exchange=upbit');
  });
});

describe('cryptoKrVenueName — 「출처」 배지', () => {
  it('국내 세 거래소는 화면 다른 곳과 같은 한글 이름으로 적는다', () => {
    expect(cryptoKrVenueName('upbit')).toBe('업비트');
    expect(cryptoKrVenueName('bithumb')).toBe('빗썸');
    expect(cryptoKrVenueName('coinone')).toBe('코인원');
  });

  it('고른 적이 없으면 아무 말도 하지 않는다 — 업비트라고 단정하지 않는다(§178)', () => {
    expect(cryptoKrVenueName(null)).toBeNull();
    expect(cryptoKrVenueName(undefined)).toBeNull();
    expect(cryptoKrVenueName('')).toBeNull();
  });

  it('이름을 모르는 코드는 코드 그대로 배지에 적지 않는다', () => {
    // `brokerLabel` 은 모르는 코드를 코드 그대로 돌려준다(조각 ㋐ 가 센 그 성질).
    // 「출처 zzzex」 는 고객에게 아무 뜻이 없으므로 배지를 아예 안 그린다.
    expect(cryptoKrVenueName('zzzex')).toBeNull();
  });
});

describe('cryptoKrRequeryVenue — 목록 시세를 «내 거래소»에 다시 묻는다', () => {
  it('빗썸만 연결한 고객: 쿼리 없이 물었는데 잔고는 빗썸에서 왔다 → 빗썸으로 다시 묻는다', () => {
    // ★이 조각이 닫는 자리다★ 이 고객에게는 고를 칩조차 안 선다(옮겨 갈 곳이 없어서).
    //   그래서 종전에는 잔고=빗썸 · 시세=업비트 가 **영영** 한 화면에 함께 그려졌다.
    expect(cryptoKrRequeryVenue(null, 'bithumb')).toBe('bithumb');
    expect(cryptoKrRequeryVenue(null, 'coinone')).toBe('coinone');
  });

  it('업비트 고객에게는 추가 호출이 안 붙는다 — 안 실은 것과 upbit 은 같은 값을 받는다', () => {
    // ★대다수가 여기다★ 서버 기본값이 `upbit` 이므로 다시 물어 봐야 같은 답이다.
    expect(cryptoKrRequeryVenue(null, 'upbit')).toBeNull();
    expect(cryptoKrRequeryVenue(undefined, 'upbit')).toBeNull();
    expect(cryptoKrRequeryVenue('upbit', 'upbit')).toBeNull();
    expect(cryptoKrRequeryVenue('  UPBIT ', 'upbit')).toBeNull();
  });

  it('이미 그 거래소로 물었으면 다시 묻지 않는다 — 칩을 누른 고객', () => {
    expect(cryptoKrRequeryVenue('bithumb', 'bithumb')).toBeNull();
    expect(cryptoKrRequeryVenue('coinone', '  Coinone ')).toBeNull();
  });

  it('잔고가 거래소를 안 말하면 그대로 둔다 — 예전 서버·조회 실패(§178)', () => {
    for (const k of [null, undefined, '', '빗썸', 'not a code']) {
      expect(cryptoKrRequeryVenue(null, k)).toBeNull();
      expect(cryptoKrRequeryVenue('bithumb', k)).toBeNull();
    }
  });

  it('칩으로 고른 곳과 잔고가 온 곳이 갈리면 «잔고가 온 곳»으로 맞춘다', () => {
    // 화면의 잔고 숫자가 그 거래소 것이므로, 그 위 시세도 같은 곳이어야 한 화면이
    // 한 거래소를 말한다. (칩을 누른 직후 서버가 다른 곳을 읽어 답한 회차.)
    expect(cryptoKrRequeryVenue('bithumb', 'coinone')).toBe('coinone');
  });
});

describe('cryptoKrVenueChanged — 차트를 다시 받아야 하는가(조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹⁗ᵇ¹)', () => {
  it('코인 홈에서 거래소를 바꾸고 돌아오면 다시 받는다', () => {
    // 이 조각이 지우는 바로 그 자리 — 현재가·호가·배지는 코인원인데 차트만 빗썸이던 회차.
    expect(cryptoKrVenueChanged('bithumb', 'coinone')).toBe(true);
    expect(cryptoKrVenueChanged('upbit', 'bithumb')).toBe(true);
  });

  it('아직 한 번도 안 받았으면 아무것도 하지 않는다 — 첫 조회가 곧 온다', () => {
    // 마운트 직후 포커스가 true 라 이 판정이 먼저 돈다. 여기서 true 를 주면
    // 첫 화면마다 캔들을 두 번 받는다.
    for (const cur of [null, undefined, 'bithumb', 'upbit']) {
      expect(cryptoKrVenueChanged(undefined, cur)).toBe(false);
    }
  });

  it('«안 실었다» 와 «업비트» 는 같은 회차다 — 괜히 다시 받지 않는다', () => {
    // 서버는 쿼리가 없으면 upbit 로 둔다(`crypto.py get_candles`). 기억이 지워진
    // 회차(`forgetVenue`)에 업비트 고객의 차트가 깜빡이지 않아야 한다.
    expect(cryptoKrVenueChanged(null, 'upbit')).toBe(false);
    expect(cryptoKrVenueChanged('upbit', null)).toBe(false);
    expect(cryptoKrVenueChanged(null, null)).toBe(false);
    expect(cryptoKrVenueChanged('  UPBIT ', 'upbit')).toBe(false);
  });

  it('빗썸을 그려 둔 채 기억이 지워지면 다시 받는다 — 서버 기본값으로 돌아간다', () => {
    expect(cryptoKrVenueChanged('bithumb', null)).toBe(true);
  });

  it('같은 곳이면 조회가 0건이다 — 탭을 오갈 때마다 100봉을 다시 받지 않는다', () => {
    expect(cryptoKrVenueChanged('bithumb', 'bithumb')).toBe(false);
    expect(cryptoKrVenueChanged('coinone', '  Coinone ')).toBe(false);
  });

  it('깨진 글자는 «안 실었다»와 같이 본다 — `cryptoKrQuotePath` 와 같은 규칙', () => {
    // 경로를 짓는 자리가 생김새 검사를 통과 못 한 글자를 안 싣기 때문이다.
    expect(cryptoKrVenueChanged('빗썸', 'upbit')).toBe(false);
    expect(cryptoKrVenueChanged('upbit', 'not a code')).toBe(false);
    expect(cryptoKrVenueChanged('bithumb', '빗썸')).toBe(true);
  });
});

// ★소스 대조 — 「고객의 거래소」를 실을 자리가 또 새지 않게 못박는다★
// (조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹⁗ᵇ, 2026-09-11)
//
// 시세·호가는 진작 `cryptoKrQuotePath` 를 탔는데 **캔들만** 쿼리 없이 나갔다 —
// 그래서 헤더 배지가 「출처 빗썸」이라 적은 바로 아래에서 업비트 캔들이 그려졌다.
// 같은 화면에 국내 코인 라우트가 하나 더 늘 때 같은 일이 반복되므로, 이 파일이
// **경로를 손으로 짓는 자리**를 세어 둔다. 순수 함수만 보는 위 테스트로는 못 잡는다.
describe('폰 시세 탭 — 국내 코인 라우트는 «전부» 한 벌을 지나간다(소스 대조)', () => {
  const marketSrc = readFileSync(
    resolve(__dirname, '../../app/(tabs)/market.tsx'),
    'utf-8',
  );

  it('캔들 라우트는 `cryptoKrQuotePath` 를 지나간다', () => {
    // 실제로 «부르는» 자리만 센다 — 주석의 설명 줄은 라우트가 아니다.
    //   (템플릿 리터럴로 짓는 꼴 하나뿐이어야 한다.)
    const hits = marketSrc.match(/`\/api\/crypto\/candles\//g) ?? [];
    expect(hits.length).toBe(1);
    // 「경로를 짓는 표현식」이 통째로 감싸여 있는지 — 여는 자리와 라우트 사이에
    // 다른 호출이 끼면 이 검사가 깨진다.
    const i = marketSrc.indexOf('`/api/crypto/candles/');
    const before = marketSrc.slice(Math.max(0, i - 200), i);
    expect(before).toContain('cryptoKrQuotePath(');
  });

  it('기억을 읽는 한 벌만 쓴다 — 거래소를 손으로 적어 두지 않는다', () => {
    expect(marketSrc).toContain('getRememberedVenue');
    // 국내 거래소 코드를 화면이 직접 박아 넣으면 기억과 어긋난다(§178).
    expect(marketSrc).not.toMatch(/exchange=(upbit|bithumb|coinone)/);
  });

  it('차트가 «포커스에» 걸린다 — 거래소를 바꾸고 돌아온 회차(조각 ᵇ¹)', () => {
    // 시세·호가는 `useLivePrice` 가 deps 에 `isFocused` 를 두어 포커스마다 기억을
    // 새로 읽는데, 캔들 이펙트만 그러지 않아 차트가 옛 거래소에 멈춰 있었다.
    // deps 에서 `isFocused` 가 빠지면 그 병이 그대로 돌아온다.
    expect(marketSrc).toContain('useIsFocused');
    expect(marketSrc).toContain('cryptoKrVenueChanged(loadedVenueRef.current, venue)');
    expect(marketSrc).toContain('}, [isFocused, assetClass]);');
    // 판정을 화면이 직접 하지 않는다 — 순수 함수 한 벌이 한다.
    expect(marketSrc).not.toMatch(/loadedVenueRef\.current\s*!==/);
  });

  it('그려 둔 캔들이 «어느 거래소» 것인지 남긴다 — 판정의 왼쪽 값', () => {
    // 이 한 줄이 빠지면 `loadedVenueRef` 는 영영 `undefined` 라 판정이 늘 false 다
    // (= 조용히 종전 동작으로 되돌아간다).
    const i = marketSrc.indexOf('loadedVenueRef.current = venue;');
    expect(i).toBeGreaterThan(0);
    // 기억을 읽은 «바로 뒤»여야 한다 — 실어 보낸 값과 남기는 값이 갈리면 안 된다.
    expect(marketSrc.slice(Math.max(0, i - 120), i)).toContain('await getRememberedVenue();');
  });

  it('이 화면이 만드는 캔들 경로는 `?` 가 이미 있어 `&` 로 이어진다', () => {
    // 위 소스가 쓰는 그 꼴 그대로 — `?` 를 두 번 적어 라우트가 깨지지 않는다.
    expect(cryptoKrQuotePath('/api/crypto/candles/KRW-BTC?interval=15m&count=100', 'bithumb'))
      .toBe('/api/crypto/candles/KRW-BTC?interval=15m&count=100&exchange=bithumb');
    expect(cryptoKrQuotePath('/api/crypto/candles/KRW-BTC?interval=15m&count=100', null))
      .toBe('/api/crypto/candles/KRW-BTC?interval=15m&count=100');
  });
});
