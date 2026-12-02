/**
 * 관심종목·등락상위 목록의 「거래량·대금」 칸 (2026-09-07, 조각 ㉠-11)
 *
 * ★같은 규칙이 두 벌이었다(소스로 잰 것 — 추측 0건)★
 * 시세 탭(`app/(tabs)/market.tsx`)은 이 값을 `formatVolumeText(v, 통화)` 로 적는다.
 * 그 모듈은 2026-08-28 실측을 근거로 **USDT 거래대금에는 통화를 함께 적기로**
 * 정해 둔 자리다(`lib/volumeText`). 그런데 목록 화면(`app/(tabs)/info.tsx`)은
 * 제 안에 `fmtVolume` 을 따로 두고 그 결정을 몰랐다:
 *
 *   · 글로벌 선물 `BTC/USDT:USDT` quoteVolume **13,263,900,103 USDT**
 *     → 시세 탭 「132.6억 USDT」 / 관심종목 **「132.0억」**
 *   · 관심종목은 자산군이 **섞인다** — 바로 윗줄이 코인(원화) 거래대금이다.
 *     같은 칸의 「132.0억」이 원으로 읽힌다. 천 배 넘게 다른 값이다(§178).
 *   · 그 `fmtVolume` 에는 **`조` 자리가 없어** 코인(원화) 24h 거래대금
 *     1.3조원이 「13,091.8억」으로 칸을 넘겼다 — 시세 탭은 「1.3조」로 적는다.
 *
 * 이 모듈은 새 규칙을 만들지 않는다. **시세 탭이 쓰는 그 함수에 자산군의 통화를
 * 붙여 넘길 뿐이다** — 규칙을 두 벌 두면 같은 숫자를 두 화면이 다르게 적는다.
 */

import { coinPriceCurrency } from './coinPriceText';
import { formatVolumeText } from './volumeText';

/**
 * 목록 한 줄의 「거래량·대금」 칸에 적을 말.
 *
 * ★국내주식·해외주식은 종전과 한 글자도 다르지 않다★ 거래량(주)은 통화가 없고
 * (`coinPriceCurrency` 가 `null`), 화면에서 이미 옳게 읽힌다 — 바꿀 근거가 없다.
 * 값이 없거나 0 이하면 `'-'` 다. 0 을 '0' 으로 적으면 「거래가 없었다」가 된다.
 */
export function watchVolumeCellText(
  assetClass: string,
  volume: number | null | undefined,
): string {
  return formatVolumeText(volume, coinPriceCurrency(assetClass));
}
