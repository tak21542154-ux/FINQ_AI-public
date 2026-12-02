// PC — 과거 성과 미리보기가 **어느 거래소 캔들로** 돌아야 하는가 (2026-09-11)
//
// ★고친 자리★ 종전에는 아무도 거래소를 안 실었다. `BacktestSimRequest.exchange` 는
// 처음부터 있었고 백엔드도 받는데(`backtest_engine.BacktestRunRequest.exchange`),
// PC 의 세 요청 조립부가 전부 그 칸을 비워 보냈다 — 비면 백엔드는 `upbit` 로 둔다
// (`_fetch_crypto`: `ex = (exchange or "upbit")`). 즉 **빗썸·코인원 계좌 고객의 코인
// 백테스트가 언제나 업비트 캔들로 돌았다.**
//
// ★실측 2026-09-11 — 추측 0건, 실 API 를 직접 두드려 셌다★
//  · 업비트 KRW 마켓 288종 · 빗썸 KRW 마켓 482종 → **빗썸에만 있는 코인 197종**
//    (APE·ACE·AR·ALICE·ARPA·AUDIO … ).
//  · 그 197종을 업비트 캔들로 물으면 **404** 다(`KRW-APE` → `Code not found`).
//    `_fetch_upbit_candles` 는 던지지 않고 빈 리스트를 준다 → 0봉.
//  · 0봉이면 라우트가 `_shortfall_reason(bars=0, fetch_failed=False)` 을 붙인다:
//    「코인 심볼 'APE' 로 받아온 과거 봉이 한 건도 없습니다 … 오타가 없는지 확인해
//    주세요. 코드가 맞다면 상장 전이거나 상장폐지·거래정지된 종목일 수 있습니다.」
//    **APE 는 빗썸에 멀쩡히 상장돼 거래되고 있다.** 고객은 제 종목을 탓하며 코드를
//    고쳐 넣는다 — 무엇을 넣어도 같은 결과다(§178: 거짓 사유).
//  · 같은 요청에 `exchange` 만 실어 엔진까지 태워 본 결과(로컬 실행, 실 API):
//      upbit/APE  → 0봉 · insufficient_data
//      bithumb/APE→ 200봉 · ok · 거래 95건
//      coinone/BTC→ 180봉 · ok · 거래 51건
//    즉 **뒤는 이미 다 돼 있고 «어느 거래소인지» 한 칸만 안 실려 있었다.**
//
// 판정을 두 벌로 만들지 않는다 — 거래소 표는 `api/coinmarket` 한 벌
// (`KR_CRYPTO_EXCHANGES`)이고 여기서는 그것만 물어본다.

import type { BacktestSimAssetClass } from '../api/backend'
import { isKrCryptoExchange, krExchangeFor } from '../api/coinmarket'

/**
 * 이 백테스트 요청에 실을 `exchange` 값. 실을 게 없으면 `undefined`(칸을 비운다).
 *
 * @param backtestAsset 요청에 실을 `asset_class` 그대로(stock|us_stock|crypto|futures).
 *                      `BacktestSimAssetClass` 를 통째로 받는다 — 부르는 자리마다 접는
 *                      함수가 다르기 때문이다(`StrategyForm.backtestAssetClass` ·
 *                      `TemplateDetailModal.backtestAssetOf` · 조건검색 패널의 인라인 삼항).
 * @param brokerType    활성 계좌의 brokerType. KR 코인 계좌면 그 자체가 거래소 id 다.
 *
 * ★`crypto` 일 때만 싣는다★ `futures` 갈래는 백엔드가 ccxt 로 가고 기본이
 * `binance` 다(`_fetch_futures`) — 거기에 `upbit` 을 적어 보내면 ccxt 가 모르는
 * 거래소라 캔들이 통째로 0개가 된다. 국내 코인 거래소 이름은 코인 갈래에서만 뜻이 있다.
 *
 * ★모르는 거래소는 «모른다»로 둔다★ 바이낸스 현물(`binance_spot`)처럼 KR 표에 없는
 * 계좌는 `undefined` 를 돌려 **종전 동작 그대로** 백엔드 기본값에 맡긴다. 여기서
 * `upbit` 이라고 적어 보내면 화면이 모르는 사실을 단정하는 것이 된다.
 */
export function backtestExchange(
  backtestAsset: BacktestSimAssetClass,
  brokerType?: string,
): string | undefined {
  if (backtestAsset !== 'crypto') return undefined
  if (!isKrCryptoExchange(brokerType)) return undefined
  return krExchangeFor(brokerType)
}


// ── 결과 화면이 «어느 거래소 캔들인지» 를 적을 때 ────────────────────────────
//
// ★왜 필요해졌나★ 위 `backtestExchange` 가 계좌의 거래소를 싣기 시작하면서,
// **같은 종목·같은 전략인데 계좌에 따라 다른 숫자가 나오게 됐다**(실측:
// 빗썸 BTC 200봉 95거래 vs 업비트 BTC 180봉 47거래). 화면에 그 사실이 없으면
// 고객은 어느 쪽이 맞는지 모른 채 숫자를 의심한다.
//
// ★화면이 «제가 보낸 값» 을 적지 않는다★ 요청을 비운 회차는 백엔드가 기본값으로
// 돌고(코인=업비트·선물=바이낸스), 저장된 전략 갈래는 백엔드가 스스로
// `exchange=None` 을 박는다. 그래서 **응답이 에코한 값만** 적는다
// (`/api/backtest/simulate` → `result.exchange`, 백엔드 `_resolved_exchange` 한 벌).
// 응답에 칸이 없으면(구버전 백엔드) 지어내지 않고 `null` 을 돌려 줄을 안 그린다.

import { KR_EXCHANGE_LABEL } from '../api/coinmarket'

// 국내 셋은 `api/coinmarket` 의 표를 그대로 쓴다 — 이름을 두 벌로 두면 호가창과
// 결과 화면이 같은 거래소를 다르게 부른다. 여기에는 **선물 갈래**의 이름만 더한다
// (`_fetch_futures` 가 ccxt id 를 그대로 받는다 — `futures.py _PUBLIC_ID_MAP`).
const GLOBAL_EXCHANGE_LABEL: Record<string, string> = {
  binance: '바이낸스',
  bybit: '바이비트',
  okx: 'OKX',
  bitget: '비트겟',
  gateio: '게이트',
}

/**
 * 백테스트 결과에 붙일 캔들 출처 한 줄. 모르면 `null`(줄을 안 그린다).
 *
 * @param exchange 백엔드가 에코한 `result.exchange` 그대로.
 */
export function backtestSourceNote(exchange?: string | null): string | null {
  const e = (exchange ?? '').toLowerCase().trim()
  if (!e) return null
  const name = KR_EXCHANGE_LABEL[e] ?? GLOBAL_EXCHANGE_LABEL[e] ?? e
  return `${name} 캔들`
}


// ── 「데이터 부족」 화면 (조각 ᶜ⁴ᵃ¹) ──────────────────────────────────────────
//
// ★왜 여기에도 필요한가★ 위 `backtestSourceNote` 는 `status === 'ok'` 갈래의 기간
// 줄에만 붙었다. 그런데 «어느 거래소인지» 가 가장 필요한 회차는 **봉이 한 건도 안
// 온 회차**다. 실측(조각 ᶜ): 빗썸에만 있는 197종(APE·ACE·AR …)을 업비트 캔들로
// 물으면 0봉이 되고, 백엔드가 그 자리에 붙이는 사유는
// 「…에 오타가 없는지 확인해 주세요. 코드가 맞다면 상장 전이거나 상장폐지·거래정지된
// 종목일 수 있습니다.」(`_shortfall_reason` 의 `bars <= 0` 갈래)다.
// **그 코인은 빗썸에 멀쩡히 상장돼 거래되고 있다.** 고객은 멀쩡한 코드를 계속 고쳐
// 넣는다 — 무엇을 넣어도 같은 결과다.
//
// ★사유를 고치지 않는다★ 서버 문장은 한 글자도 안 건드린다(구버전 앱이 그대로 찍는
// 검증된 슬롯이다). 그 옆에 **빠져 있던 사실 하나**만 더한다.

/** 봉이 한 건도 안 왔을 때 붙는, 거래소를 모를 수 없게 하는 절. */
const SHORTFALL_SOURCE_CLAUSE =
  '이 종목이 다른 거래소에만 상장돼 있으면 봉이 한 건도 오지 않습니다.'

/**
 * 「데이터 부족」 화면에 붙일 «어느 거래소에 물었는지» 한 줄. 모르면 `null`.
 *
 * @param exchange 백엔드가 에코한 `result.exchange` 그대로(제가 보낸 값이 아니다).
 * @param bars     `result.period.bars` 그대로.
 *
 * ★0봉일 때만 절을 붙인다★ 봉이 몇 개라도 왔으면 그 거래소에 종목이 있다는 뜻이라
 * 「다른 거래소에만 상장」은 참말이 아니다. 그 회차의 거래소 이름은 기간 줄이
 * `backtestSourceNote` 로 그대로 적는다(`ok` 갈래와 같은 꼴).
 *
 * ★원인을 단정하지 않는다(§178)★ 0봉의 사유는 화면이 가를 수 없다(오타 · 상장 전 ·
 * 시세 소스 일시 장애 · 다른 거래소 상장 — 백엔드만 `fetch_failed` 를 안다). 그래서
 * 「거래소 때문입니다」라고 하지 않고 **물어본 거래소가 무엇인지**와 일반 사실만 적는다.
 */
export function backtestShortfallSourceNote(
  exchange?: string | null,
  bars?: number | null,
): string | null {
  const note = backtestSourceNote(exchange)
  if (!note) return null
  if (bars == null || bars > 0) return null
  return `${note}로 조회했습니다 — ${SHORTFALL_SOURCE_CLAUSE}`
}
