// 폰 시세 탭의 **국내 코인(원화)** 갈래가 «어느 거래소»를 두드릴지 (2026-09-11, 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵)
//
// ★왜 필요한가 — 실측★ `useLivePrice.fetchCryptoQuote` 는
// `/api/crypto/ticker/{market}` 와 `/api/crypto/orderbook/{sym}` 을 **쿼리 없이**
// 부른다(2026-09-11 소스 확인 — 두 자리 모두 `exchange` 0건). 백엔드는 쿼리가
// 없으면 `_norm_exchange` 가 `"upbit"` 로 두고 업비트 공개 API 로 간다
// (`crypto.py` — `get_ticker`·`get_orderbook`). 즉 **빗썸·코인원만 연결한 고객도
// 폰 시세 탭에서는 언제나 업비트의 가격과 업비트의 호가를 본다.**
//
// ★이건 숫자가 조금 다른 정도의 일이 아니다★ 그 화면의 값은 주문 폼의 지정가 칸으로
// 그대로 넘어간다(`store/selected` 의 `price`·`priceSource` 주석이 같은 경로를 적는다).
// 국내 거래소끼리도 원화 호가는 갈리므로, 업비트 호가를 보고 넣은 지정가가 제 거래소
// 호가에서는 엉뚱한 자리에 선다. 게다가 화면은 그 값을 「실시세」라고만 말하고
// **어느 거래소인지는 한 마디도 하지 않았다** — 다른 거래소의 값을 제 것처럼
// 보여 주는 §178 위반이고, 이 백로그가 도넛·표·잔고에서 계속 지워 온 그 자리다.
//
// ★서버는 이미 받는다★ 두 라우트 모두 `exchange` 쿼리를 받고, 코인원·빗썸은
// 어댑터 공개 API 로 간다(`_ADAPTER_PUBLIC_EXCHANGES`). 폰에 그것을 실을 «칸»만
// 없었다 — 잔고가 겪은 것과 **같은 막다른 길**이다(조각 ᵇ·ᵇ²).
//
// ★어디서 아는가★ 고객이 코인 홈에서 고른 거래소를 기기가 이미 기억한다
// (`coinBalanceVenueMemory`). 잔고를 그곳에서 읽는데 시세만 업비트에서 읽을 이유가
// 없다. 기억이 없으면 **아무것도 싣지 않는다** — 종전 동작(서버가 업비트로 둠)
// 그대로다. 지어내지 않는다.
import { asVenueCode } from './coinBalanceVenueMemory';
import { brokerLabel } from './brokerLabel';

/**
 * 시세·호가 라우트에 실을 `?exchange=` 를 붙인 경로(순수).
 *
 * ★깨진 글자를 URL 에 싣지 않는다★ 기기에 남은 글자는 예전 버전이 적었거나 손상된
 * 것일 수 있어 `asVenueCode` 의 생김새 검사를 통과한 것만 싣는다 — 잔고가 쓰는
 * 그 함수 한 벌이다. 통과하지 못하면 **경로를 건드리지 않는다**(종전 동작).
 *
 * ★이미 쿼리가 붙은 경로는 건드리지 않는다★ 이 갈래의 두 라우트는 지금 쿼리가
 * 없지만, 나중에 누가 하나 붙이면 `?` 를 두 번 적어 라우트가 통째로 깨진다.
 */
export function cryptoKrQuotePath(path: string, venue: string | null | undefined): string {
  const code = asVenueCode(venue);
  if (code === null) return path;
  if (path.includes('?')) return `${path}&exchange=${code}`;
  return `${path}?exchange=${code}`;
}

/**
 * 화면의 「출처」 배지에 적을 이름(순수). 모르면 `null` — 배지를 안 그린다.
 *
 * ★값과 라벨이 같은 거래소를 가리키게 한다★ 글로벌 갈래(`quoteExchange.ts`)가
 * 세운 규칙과 같다. 다만 국내 거래소는 화면 다른 곳이 이미 한글 이름을 쓰므로
 * (`cryptoBalanceLabel`·도넛·자산군 막대 전부 `brokerLabel`) 어휘를 그쪽에 맞춘다 —
 * 한 회사를 한 화면에서 두 이름으로 부르지 않는다.
 *
 * ★기억이 없으면 말하지 않는다★ 그때는 서버가 업비트로 두는데, 그건 **우리가 고른
 * 것이 아니라 기본값**이다. 확인하지 않은 것을 「출처 업비트」라고 단정하지 않는다(§178).
 */
export function cryptoKrVenueName(venue: string | null | undefined): string | null {
  const code = asVenueCode(venue);
  if (code === null) return null;
  const name = brokerLabel(code);
  return name && name !== code ? name : null;
}

/**
 * 목록 시세(`/api/crypto/tickers`)를 **다시 물어야 하는가**(순수).
 * 다시 물 거래소 코드, 아니면 `null`(그대로 둔다).
 *
 * ★왜 이 판정이 따로 필요한가 — 실측 2026-09-11, 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²²★
 * 폰 코인 홈은 세 조회를 `Promise.allSettled` 로 **함께** 던진다. 그런데 「지금
 * 어느 거래소인가」의 답은 그중 잔고 응답 안에 있다(`exchange` — 서버의
 * `_resolve_balance_exchange` 가 고른 결과). 즉 던지는 시점에는 아직 모른다.
 *
 * 그래서 고객이 칩을 누른 적이 없으면(`venue === null`) 시세는 쿼리 없이 나가고
 * 서버는 기본값 `upbit` 로 답한다. **빗썸만 연결한 고객이 여기에 걸린다** — 그
 * 고객에게는 고를 칩조차 안 선다(`balanceVenueChoices` 는 «옮겨 갈 곳»이 없으면
 * 빈 배열이다). 그러니 잔고는 빗썸에서 읽어 그리면서 바로 위 시세 목록은
 * **영영 업비트 값**이다 — 한 화면이 두 거래소를 말한다.
 *
 * ★대다수의 요청은 한 바이트도 안 바뀐다★ 서버는 쿼리가 없으면 `upbit` 로 두므로
 * 「안 실었다」와 「`upbit` 을 실었다」는 **같은 값을 받는다**. 그 둘 사이에서는
 * `null` 을 돌려 다시 묻지 않는다 — 업비트 고객에게 추가 호출이 붙지 않는다.
 *
 * ★모르면 안 묻는다★ 예전 서버는 `exchange` 를 안 준다(`known === null`).
 * 그때는 종전 동작 그대로 둔다 — 확인하지 못한 것을 근거로 다시 부르지 않는다(§178).
 *
 * @param asked 이번에 실어 보낸 거래소(`null` 이면 안 실었다 = 서버 기본값)
 * @param known 잔고 응답이 말해 준, **실제로 읽은** 거래소
 */
export function cryptoKrRequeryVenue(
  asked: string | null | undefined,
  known: string | null | undefined,
): string | null {
  // 안 실어 보낸 것은 서버 기본값과 같다(`crypto.py get_tickers(exchange: str = "upbit")`).
  const a = asVenueCode(asked) ?? 'upbit';
  const k = asVenueCode(known);
  if (k === null || k === a) return null;
  return k;
}

/**
 * 이미 그린 차트를 **다시 받아야 하는가**(순수) — 기억해 둔 거래소가 바뀌었는가.
 *
 * ★왜 이 판정이 따로 필요한가 — 실측 2026-09-11, 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹⁗ᵇ¹★
 * 시세 탭의 현재가·호가는 포커스마다 이펙트가 다시 걸려 기억을 새로 읽는다
 * (`useLivePrice.ts` — deps 에 `isFocused` 가 있다). 그런데 캔들 이펙트의 deps 는
 * `[code, assetClass, tfIdx, supported, retryKey]` 뿐이라 **포커스에 안 걸린다.**
 * 탭 내비게이터는 다른 탭으로 옮겨도 이 화면을 언마운트하지 않으므로, 고객이
 * 코인 홈에서 빗썸→코인원으로 바꾸고 돌아오면 **현재가·호가·배지는 코인원인데
 * 차트만 빗썸**이다. 한 화면이 다시 두 거래소를 말한다(§178).
 *
 * ★포커스마다 무조건 다시 부르지 않는다★ 저사양 폰에서 탭을 오갈 때마다 캔들
 * 100봉을 다시 받는 것은 고객이 얻는 것 없이 배터리와 데이터만 먹는다. 기기 저장을
 * 한 번 읽어 **바뀌었을 때만** 다시 부른다.
 *
 * ★«안 실었다» 와 «업비트를 실었다» 는 같은 회차다★ 서버는 쿼리가 없으면 `upbit`
 * 로 둔다(`crypto.py get_candles`). 둘 사이에서는 다시 부르지 않는다 — 기억이
 * 지워진 회차(`forgetVenue`)에 업비트 고객의 차트가 괜히 깜빡이지 않는다.
 *
 * @param loaded 지금 그려 둔 캔들이 물어본 거래소. **`undefined` = 아직 한 번도
 *               안 받았다** — 그때는 곧 첫 조회가 오므로 아무것도 하지 않는다.
 * @param current 지금 기억에 남아 있는 거래소(`null` 이면 안 실는다 = 서버 기본값)
 */
export function cryptoKrVenueChanged(
  loaded: string | null | undefined,
  current: string | null | undefined,
): boolean {
  if (loaded === undefined) return false;
  return (asVenueCode(loaded) ?? 'upbit') !== (asVenueCode(current) ?? 'upbit');
}
