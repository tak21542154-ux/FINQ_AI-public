/**
 * 폰 코인 홈 탭(`app/(tabs)/crypto-home.tsx`)의 '못 받았다' 갈래.
 *
 * 왜 필요한가(2026-08-28 실측, 수정 전 소스):
 * 이 화면은 세 개의 독립된 조회(`/api/crypto/tickers` · `/api/crypto/strategies`
 * · `/api/crypto/balance`)를 `Promise.allSettled` 로 함께 던진 뒤,
 * **셋 중 하나라도 실패하면 켜지는 플래그 하나(`loadError`)** 로 화면 전체를 그렸다.
 * 그래서 두 방향으로 동시에 틀렸다.
 *
 *  ① **실패를 계좌 사실로 단정했다.** '실행 전략' 타일은 `loadError` 를 아예 안 보고
 *     `strategies.filter(enabled).length` 를 그대로 찍었다. 전략 조회가 실패하면
 *     그 배열은 `[]` 이므로 화면은 **「실행 전략 0」** 이라고 말한다 — 서버에 물어보지
 *     못했을 뿐인데 "당신 전략은 하나도 안 돌고 있다" 로 읽힌다(§178). 코인 전략은
 *     실주문에 직결돼서, 이 오해는 고객이 멀쩡히 돌아가는 전략을 다시 만들게 한다.
 *  ② **성공한 조회 결과를 실패로 덮었다.** 시세 하나만 실패해도 `loadError` 가 켜져
 *     잔고 카드가 `—` + 「조회 실패」로 바뀐다. 서버가 정상으로 준 잔고를 안 보여준다.
 *
 * 게다가 시세 목록·전략 목록은 `array.map()` 뿐이라 배열이 비면 **제목만 남고 그 아래가
 * 통째로 빈칸**이었다 — 실패인지, 아직 0건인지, 화면이 깨진 건지 구별할 수 없었다.
 *
 * 이 파일은 **조회마다 성패를 따로 들고** 갈래를 갈라 주기만 한다. 새 서버 필드를
 * 만들지 않는다 — 입력은 이미 `Promise.allSettled` 가 주는 성패와 배열 길이뿐이다.
 *
 * ★2026-09-04 (조각 ㊳¹³ᵉ) — 왜 못 받았는지도 말한다★ 위 갈래는 옳게 갈렸지만,
 * 세 갈래 모두 **사유와 무관한 고정 문구**를 그렸다: 시세·전략은 「아래로 당겨 다시
 * 시도해 주세요」, 잔고 카드는 「조회 실패 · 아래로 당겨 다시 시도」. 그런데 사유는
 * `Promise.allSettled` 의 `reason` 에 이미 들어와 있었고 화면은 그것을 통째로 버렸다.
 * `src/api/client.ts` 가 던지는 값은 `인증 만료`(`:158`·`:161` — refresh 까지 실패한
 * 뒤라 **당겨도 안 풀린다**) · `API Error: {status} — {detail}`(`:173` — 백엔드가
 * 고객에게 하라고 지은 말) · `서버가 응답하지 않습니다 (110초 대기) … 절전에서
 * 깨어나는 중`(`:95` — 기다리면 풀린다) 이다. 어느 것도 「당겨 보라」가 아니다(§178).
 * ★사유 문장 규칙은 새로 짓지 않는다★ `quoteFailNote` 한 벌을 그대로 쓰고, 새로
 * 지은 글자는 라우트 세 줄뿐이다. 사유를 한 마디도 못 얻으면 **종전 문구 그대로**다.
 */

import { DEFAULT_QUOTE_FAIL_HINT, quoteFailNote, type QuoteRoute } from './quoteFailNote'
import { brokerLabel } from './brokerLabel'
// 401 갈래만 「당겨 보라」를 안 적는다 — 판정은 표식 한 칸으로 한다(문장을 안 읽는다).
import { isAuthExpiredError } from './authExpired'
// 「몇 분 전」 표기는 폰이 이미 쓰는 한 벌을 그대로 쓴다 — 어휘가 화면마다 갈리지 않게.
import { elapsedText } from './syncFreshness'

/** 문의가 오면 이 한 줄로 세 조회 중 어디가 막혔는지 바로 갈린다. */
export const CRYPTO_TICKER_ROUTE: QuoteRoute = { label: '코인 시세', path: '/api/crypto/tickers' }
export const CRYPTO_STRATEGY_ROUTE: QuoteRoute = { label: '코인 전략 목록', path: '/api/crypto/strategies' }
export const CRYPTO_BALANCE_ROUTE: QuoteRoute = { label: '코인 잔고', path: '/api/crypto/balance' }

/** 잔고 카드의 종전 한 줄 — 사유를 못 얻으면 이 글자 그대로 남는다. */
export const CRYPTO_BALANCE_FAIL_TEXT = '조회 실패 · 아래로 당겨 다시 시도'

/**
 * 이 화면에서 목록을 **새로 받는 유일한 길**. 폴링도 자동 재시도도 0건이라
 * 아래로 당기는 것(`onRefresh`→`loadData`) 말고는 고객이 할 수 있는 일이 없다.
 * ★한 벌로 둔다★ 조각 ᵇ¹²ᵃ¹ 에서 이 말을 쓰는 자리가 하나 늘었다(재조회 실패).
 * 문장부호는 자리마다 다르므로(뒤에 `— …` 가 이어지기도 한다) 여기엔 안 붙인다.
 */
export const PULL_TO_RETRY = '아래로 당겨 다시 시도해 주세요'

/**
 * 실패 갈래의 둘째 줄을 만든다.
 *
 * `err` 가 `undefined` 면 **사유가 애초에 없는 자리**다(예: 전략 조회는 성공했는데
 * 응답 모양을 못 알아본 경우 — 그때는 던져진 값이 없다). 종전 문구를 그대로 둔다.
 *
 * 사유를 얻었으면 §178 단정 방지 문구(`notAbsent`)를 먼저 두고 — 이 말은 어느
 * 갈래에서나 참이고, 코인 전략처럼 실주문에 직결되는 자리에서는 이것이 제일 중요하다 —
 * 그 아래에 받은 말과 라우트를 붙인다. 사유를 한 마디도 못 얻었으면(기술 문자열뿐)
 * 종전 문구를 앞세우고 라우트만 뒷줄로 내린다.
 */
function failHint(route: QuoteRoute, notAbsent: string, err: unknown): string {
  const legacy = `${PULL_TO_RETRY} — ${notAbsent}`
  if (err === undefined) return legacy
  const body = quoteFailNote(route, err)
  return body.startsWith(DEFAULT_QUOTE_FAIL_HINT)
    ? legacy + body.slice(DEFAULT_QUOTE_FAIL_HINT.length)
    : `${notAbsent}
${body}`
}

/**
 * 잔고 카드(`—` 아래 한 줄)에 적을 말. 여기는 제목이 따로 없어 「조회 실패」가
 * 곧 제목이라, 사유를 얻으면 그 말만 남기고 「당겨 다시 시도」는 뺀다
 * (인증이 만료된 고객에게 당기라고 하면 안 된다).
 */
export function cryptoBalanceFailText(err: unknown): string {
  if (err === undefined) return CRYPTO_BALANCE_FAIL_TEXT
  const body = quoteFailNote(CRYPTO_BALANCE_ROUTE, err)
  return body.startsWith(DEFAULT_QUOTE_FAIL_HINT)
    ? CRYPTO_BALANCE_FAIL_TEXT + body.slice(DEFAULT_QUOTE_FAIL_HINT.length)
    : `조회 실패
${body}`
}

/** 조회 하나의 성패. `Promise.allSettled` 의 `status` 를 그대로 옮긴 것이다. */
export type CryptoLoad = 'ok' | 'failed'

export type CryptoSection =
  /** 그릴 것이 있다 — 목록을 그대로 그린다 */
  | { kind: 'ok' }
  /** 못 물어봤다 — '없다' 고 말하면 안 되는 자리 */
  | { kind: 'failed'; note: string; hint: string }
  /** 물어봤고 정말로 0건이다 — 이때만 사실을 단정한다 */
  | { kind: 'empty'; note: string; hint: string }

function section(load: CryptoLoad, count: number, failed: { note: string; hint: string }, empty: { note: string; hint: string }): CryptoSection {
  if (load === 'failed') return { kind: 'failed', ...failed }
  if (count <= 0) return { kind: 'empty', ...empty }
  return { kind: 'ok' }
}

/** 시세 갈래의 §178 단정 방지 문구 — 실패 갈래와 「빈 응답」 갈래가 같은 말을 쓴다. */
const TICKER_NOT_ABSENT = '시세가 없는 것이 아니라 받지 못한 것입니다.'

/**
 * 조회는 **성공**했는데 목록이 0건인 회차의 둘째 줄.
 *
 * 꼴은 PC 시세바(`coinTickerBarState.ts` `no_source`)의 사유 줄을 그대로 따랐다 —
 * 「거래소 공개 시세가 비어 있습니다」. 다른 점은 뒷말뿐이다: PC 는 5초마다 스스로
 * 다시 물어 「자동 재시도됩니다」라고 적지만, 폰의 이 화면은 **당겨야 다시 묻는다**
 * (`onRefresh` → `loadData`). 안 하는 일을 한다고 적지 않는다.
 */
export const CRYPTO_TICKER_NO_SOURCE_HINT =
  `거래소 공개 시세가 비어 있습니다. 아래로 당겨 다시 시도해 주세요 — ${TICKER_NOT_ABSENT}`

/**
 * 「받지 못했다」의 첫 줄. **어느 거래소인지 아는 회차에만** 그 이름을 싣는다.
 *
 * ★지어내지 않는다(§178)★ 고른 적이 없는 고객에게는 폰이 쿼리를 안 실어 서버가
 * 기본값 `upbit` 로 두는데, 그건 «우리가 고른 것이 아니라 기본값»이다
 * (`cryptoKrVenueName` 머리말과 같은 판단). 그런 회차에는 거래소를 지목하지 않는다 —
 * 빗썸만 연결한 고객에게 업비트를 탓하면 그 고객은 엄한 공지를 보러 간다.
 */
export function cryptoTickerNoSourceNote(venueName: string | null): string {
  return venueName ? `코인 시세를 ${venueName} 에서 받지 못했습니다.` : '코인 시세를 받지 못했습니다.'
}

/**
 * 주요 코인 시세 목록. `err` 는 `Promise.allSettled` 가 준 `reason` 이다.
 *
 * ★2026-09-11 (BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹″) — 「없다」고 단정하던 자리를 걷어냈다★
 * 종전에는 조회가 성공(200)했는데 0건이면 `empty` 로 갈라 「표시할 코인 시세가
 * 없습니다」라고 적었다. 그런데 **백엔드는 조회가 실패해도 200 + 빈 리스트를 준다** —
 * 가짜 시세를 만들지 않기 위해서다(`crypto.py` `get_tickers`: 업비트 갈래는
 * `_fetch_upbit_tickers` 가 예외·비200 에 `[]`, 빗썸·코인원 갈래는
 * `_fetch_adapter_tickers` 가 어댑터 생성 실패·조회 실패에 `[]`). 즉 폰은
 * **'못 받은 것'을 '없는 것'으로 말하고 있었다.**
 * ★이 자리에 진짜 0건은 없다★ 종목은 서버에 박힌 표(`SUPPORTED_COINS`, 14종)이고
 * 어댑터가 값을 준 줄만 담기므로, 성공했는데 0건이 되는 길은 «거래소에서 한 줄도
 * 못 받았다» 하나뿐이다. 그래서 `empty` 갈래를 **없앴다** — 살려 두면 다시 거짓말을
 * 할 자리로 남는다. PC 가 같은 응답을 `no_source` 라는 **실패**로 가르는 것과 같다.
 *
 * @param venueName 목록을 **물어본** 거래소의 표시명(`cryptoKrVenueName` 이 준 값).
 *   모르면 `null` — 그때는 거래소를 지목하지 않는다. 옵션으로 두지 않은 이유는
 *   안 넘기는 호출부가 조용히 이름 없는 문구로 돌아가기 때문이다(tsc 가 잡게 한다).
 */
export function cryptoTickerSection(
  load: CryptoLoad,
  count: number,
  venueName: string | null,
  err?: unknown,
): CryptoSection {
  if (load === 'failed') {
    return {
      kind: 'failed',
      note: '코인 시세를 불러오지 못했습니다.',
      hint: failHint(CRYPTO_TICKER_ROUTE, TICKER_NOT_ABSENT, err),
    }
  }
  if (count <= 0) {
    return { kind: 'failed', note: cryptoTickerNoSourceNote(venueName), hint: CRYPTO_TICKER_NO_SOURCE_HINT }
  }
  return { kind: 'ok' }
}

/** 전략 현황 목록. `err` 는 `Promise.allSettled` 가 준 `reason` 이다. */
export function cryptoStrategySection(load: CryptoLoad, count: number, err?: unknown): CryptoSection {
  return section(
    load,
    count,
    {
      note: '전략 목록을 불러오지 못했습니다.',
      hint: failHint(CRYPTO_STRATEGY_ROUTE, '실행 중이던 전략이 멈춘 것이 아닙니다.', err),
    },
    { note: '등록된 코인 전략이 없습니다.', hint: '' },
  )
}

/** 재조회가 실패한 회차에 목록 위에 서는 첫 줄 — 사유를 못 얻어도 이 글자는 선다. */
export const CRYPTO_STRATEGY_RELOAD_STALE_NOTE =
  '전략 목록을 새로 받지 못했습니다 — 아래 상태는 최신이 아닐 수 있습니다.'

/**
 * 「다시 읽으려다 못 읽었다」 알림. `hint` 가 빈 문자열이면 둘째 줄이 없다.
 * 꼴은 이 화면의 다른 알림(`CryptoSection` 의 `note`/`hint`)과 **같은 한 벌**이다 —
 * 첫 줄은 경고색 사실, 둘째 줄은 muted 사유.
 */
export interface CryptoReloadStaleNotice {
  note: string
  hint: string
}

/**
 * 「다시 읽으려다 못 읽었다」 알림 (2026-09-14 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹²).
 *
 * ★왜 필요한가 — 재조회 실패가 «조용했다»★ 이 화면은 첫 조회 말고도 목록만 다시
 * 읽는 자리가 둘이다: 토글(실행/중지) 직후와, 탭을 떠났다 **돌아왔을 때**
 * (`cryptoStrategyFocusReload`). 그 재조회(`reloadStrategiesOnly`)의 `catch` 는
 * 비어 있었다 — 토글 뒤에 부르던 때의 규칙이었다. 그때는 토글 자체가 이미 성공했으니
 * 실패를 크게 말하면 고객이 「시작이 안 됐다」로 읽었다.
 * ★포커스 경로에는 그 전제가 없다★ 돌아온 고객은 누른 것이 없다. 그는 지금 보이는
 * 목록을 **방금 받은 것**으로 믿는다 — 실패하면 몇 분 전의 켜짐/꺼짐을 최신으로
 * 읽는다. 코인 전략의 켜짐/꺼짐은 실거래소에 주문이 나가는 상태다(§178 — 못 받은
 * 것을 받은 것처럼 두지 않는다).
 *
 * ★알림창이 아니다★ 탭을 옮길 때마다 뜨면 탭 자체를 못 쓴다. 목록 위에 서고,
 * 다음 재조회가 성공하면 사라진다.
 * ★첫 조회가 실패한 회차에는 안 적는다★ 그 자리는 이미 `cryptoStrategySection` 이
 * 「전략 목록을 불러오지 못했습니다」로 말한다 — 같은 말을 두 번 적지 않는다.
 *
 * ★2026-09-14 (조각 ᵇ¹²ᵃ) — «왜» 못 받았는지도 말한다★ 종전에는 사유와 무관하게
 * 같은 한 줄이었다(`catch {}` 가 `err` 를 버렸다). 그런데 이 자리의 사유는 **할 일이
 * 저마다 다른 말**이다: `인증 만료`(`api/client.ts:158`·`:161` — refresh 까지 실패한
 * 뒤라 **탭을 다시 오가도 영영 안 풀린다**) · 백엔드 `detail`(`:173`) · `서버가
 * 응답하지 않습니다 … 절전에서 깨어나는 중`(`:95` — 기다리면 풀린다). 인증이 만료된
 * 고객은 종전 문구만 보고 탭을 몇 번이고 오가며 목록이 새로 오기를 기다렸다.
 *
 * ★그래서 «두 줄»로 열었다 — 한 줄에 붙이지 않았다★ 이 항목이 정하라고 한 자리다.
 *   ① 사유는 **문장 하나**다(「서버가 응답하지 않습니다 (110초 대기). 절전에서
 *      깨어나는 중일 수 있습니다」). 첫 줄에 이어 붙이면 「낡았다」는 사실이 긴 문장
 *      뒤로 묻힌다 — 그 사실이 이 알림의 본문이다.
 *   ② 꼴을 새로 짓지 않는다: 이 화면은 이미 `note`(경고색) + `hint`(muted, 줄바꿈
 *      허용) 두 줄짜리 알림을 **두 자리**에서 쓴다(시세 실패 · 전략 첫 조회 실패).
 *      같은 스타일 한 벌을 그대로 쓰므로 새로 깨질 자리가 없다.
 *   ③ 무거워지는 것은 «사유를 얻은 회차»뿐이다 — 못 얻으면 `hint` 가 빈 문자열이라
 *      둘째 줄이 아예 없고, 화면은 직전 회차와 같은 한 줄이다.
 *
 * ★라우트 줄은 싣지 않는다★ `quoteFailNote(null, …)` 로 부른다. 같은 경로
 * (`/api/crypto/strategies`)를 첫 조회 실패 쪽이 이미 `요청: …` 으로 적고, 이 자리는
 * 목록이 **그려진 채로** 서는 한 줄이라 세 줄까지 가면 제목 아래가 카드를 덮는다.
 * ★사유 문장을 여기서 짓지 않는다(§178)★ 문구 규칙은 `quoteFailNote` 한 벌이고,
 * `err` 가 아예 없으면(`undefined`) 둘째 줄을 비운다 — 지어내지 않는다.
 *
 * ★2026-09-14 (조각 ᵇ¹²ᵃ¹) — «무엇을 하라»도 말한다★ 직전 회차는 사실과 사유까지만
 * 적었다. 그래서 절전에서 깨어나는 중이거나 `API Error: 500` 인 고객은 사유만 읽고
 * **당기면 다시 받는다**는 것을 몰랐다 — 이 화면에는 폴링도 자동 재시도도 0건이라
 * 아래로 당기는 것(`onRefresh`→`loadData`)이 목록을 새로 받는 **유일한 길**이다.
 *   ★그런데 인증 만료 갈래에는 적지 않는다★ 그쪽은 refresh 까지 실패한 뒤라 당겨도
 *   영영 안 풀린다. 몇 번이고 당기게 만드는 말이 된다.
 *   ★갈래는 문장을 읽어 가르지 않는다★ 사유 문자열의 뜻을 추측하는 것은
 *   `quoteFailNote` 가 일부러 안 하는 일이다. 던지는 쪽(`api/client.ts`)이 401 에
 *   표식을 실어 주고(`AuthExpiredError`), 여기서는 그 칸 하나만 본다
 *   (`isAuthExpiredError` — 판정도 한 벌이다).
 *   ★말은 새로 짓지 않았다★ 이 파일의 `failHint` 가 이미 쓰는 「아래로 당겨 다시
 *   시도해 주세요」 그대로다(`PULL_TO_RETRY` 한 벌로 모았다).
 */
export function cryptoStrategyReloadStaleNotice(
  load: CryptoLoad,
  reloadFailed: boolean,
  err?: unknown,
): CryptoReloadStaleNotice | null {
  if (!reloadFailed) return null
  if (load === 'failed') return null
  // 사유를 한 마디도 못 얻은 회차 — 당기면 풀리는지 **모른다**. 지어내지 않는다(§178).
  if (err === undefined) return { note: CRYPTO_STRATEGY_RELOAD_STALE_NOTE, hint: '' }
  const body = quoteFailNote(null, err)
  return {
    note: CRYPTO_STRATEGY_RELOAD_STALE_NOTE,
    hint: isAuthExpiredError(err) ? body : `${body}\n${PULL_TO_RETRY}.`,
  }
}

/** 시세 재조회가 실패한 회차에 목록 위에 서는 첫 줄 — 사유를 못 얻어도 이 글자는 선다. */
export const CRYPTO_TICKER_RELOAD_STALE_NOTE =
  '시세를 새로 받지 못했습니다 — 아래 가격은 최신이 아닐 수 있습니다.'

/**
 * 「시세를 다시 읽으려다 못 읽었다」 알림 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ¹).
 *
 * ★왜 필요한가★ 바로 앞 조각이 시세에 «나이 줄»을 붙이면서(`59b3ed133`), 탭에 돌아온
 * 회차에 시세를 **다시 받는** 길은 남겨 두었다 — 잔고와 달리 `/api/crypto/tickers` 는
 * 키를 쓰지 않는 공개 시세라 「비싸다」는 이유가 안 붙는다. 그 길을 열면 전략 목록이
 * 이미 겪은 것과 **같은 자리**가 생긴다: 돌아온 고객은 누른 것이 없어 지금 보이는
 * 가격을 «방금 받은 것»으로 믿는데, 재조회가 조용히 실패하면 몇 분 전 가격을 최신으로
 * 읽는다. 코인 가격은 그 사이 실제로 움직이고, 고객은 그 수를 보고 실거래소에 주문을
 * 내는 전략을 켤지 정한다(§178 — 못 받은 것을 받은 것처럼 두지 않는다).
 *
 * ★꼴·규칙을 새로 짓지 않는다★ 전략 쪽(`cryptoStrategyReloadStaleNotice`)과 **같은 한
 * 벌**이다 — 첫 줄은 경고색 사실, 둘째 줄은 muted 사유, 인증 만료에는 「당겨 주세요」를
 * 안 붙인다(당겨도 영영 안 풀린다).
 *
 * ★없는 것을 말하지 않는다(§178)★
 * · 첫 조회가 실패한 회차 → `null`. 그 자리는 `cryptoTickerSection` 이 이미 말한다.
 * · 그려 둔 행이 0건인 회차 → `null`. 낡을 값이 화면에 없다.
 */
export function cryptoTickerReloadStaleNotice(input: {
  load: CryptoLoad
  reloadFailed: boolean
  /** 지금 그려져 있는 시세 행 수. 0 이면 낡을 값이 없다. */
  count: number
  err?: unknown
}): CryptoReloadStaleNotice | null {
  const { load, reloadFailed, count, err } = input
  if (!reloadFailed) return null
  if (load === 'failed') return null
  if (count <= 0) return null
  // 사유를 한 마디도 못 얻은 회차 — 당기면 풀리는지 **모른다**. 지어내지 않는다(§178).
  if (err === undefined) return { note: CRYPTO_TICKER_RELOAD_STALE_NOTE, hint: '' }
  const body = quoteFailNote(null, err)
  return {
    note: CRYPTO_TICKER_RELOAD_STALE_NOTE,
    hint: isAuthExpiredError(err) ? body : `${body}
${PULL_TO_RETRY}.`,
  }
}

/**
 * 늦게 온 시세 답을 «채택할지» 정한다 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ¹).
 *
 * ★왜 있나★ 이 화면에서 시세를 쓰는 자리는 셋이다 — 첫 조회/당겨 새로 고침(`loadData`) ·
 * 거래소를 알고 난 뒤의 되묻기(`cryptoKrRequeryVenue`) · 탭 복귀 재조회. 답이 오는
 * 순서는 보낸 순서가 아니라서, 늦게 도착한 옛 회차의 답이 방금 받은 값을 덮으면
 * **다른 거래소의 가격**이나 더 낡은 가격이 화면에 선다. 번호가 어긋난 답은 버린다.
 *
 * ★모양을 못 알아본 응답은 «0건» 이 아니다★ 배열이 아니면 `unreadable` — 그려 둔
 * 목록을 지우지 않고 「새로 못 받았다」로 말한다(§178).
 */
export function cryptoTickerReloadAdopt(
  rows: unknown,
  reloadSeq: number,
  latestSeq: number,
): 'adopt' | 'unreadable' | 'superseded' {
  if (!Array.isArray(rows)) return 'unreadable'
  if (reloadSeq !== latestSeq) return 'superseded'
  return 'adopt'
}

/**
 * 숫자 타일(실행 전략 · 24h 수익률 · 보유코인)의 표기.
 *
 * ★못 받은 값은 0 으로 쓰지 않는다★ 0 은 "세어 봤더니 없었다" 는 뜻이라
 * "물어보지 못했다" 와 섞이면 안 된다. 못 받았으면 `—` 다.
 */
export function cryptoStatText(load: CryptoLoad, value: string): string {
  return load === 'failed' ? '—' : value
}

/** 잔고 카드 머리줄의 종전 글자 — 거래소를 모르면 이 글자 그대로다. */
export const CRYPTO_BALANCE_LABEL = '총 평가자산'

/**
 * 잔고 카드 머리줄 — **이 숫자가 어느 거래소 계좌 것인지** 함께 적는다.
 *
 * ★2026-09-10 실측(BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵃ)★ 추측 0건, 양쪽 소스로 셌다.
 *   직전 조각(`695b4d6ec`)이 `GET /api/crypto/balance` 의 「언제나 업비트」를
 *   걷어내면서, 응답이 **어느 계좌에서 읽었는지**를 함께 싣게 됐다
 *   (`Balance.exchange` — `app/api/routes/crypto.py`). 서버는 호출자가 거래소를
 *   말하지 않으면 `_resolve_balance_exchange` 로 «실제로 연결된» 것을 골라 읽는다.
 *   즉 **폰이 부르는 쪽에서는 어느 계좌인지 알 수 없고, 응답만이 안다.**
 *   그런데 폰의 `CryptoBalance` 타입에도 화면에도 그 칸은 **0건**이었다 —
 *   바로 아래 「전략 현황」 카드는 거래소를 적는데(`cryptoStrategyVenueLine`,
 *   조각 ᵐ¹ᶜ¹) 그 위의 총액만 어느 계좌인지 말하지 않아, 업비트와 빗썸을 함께
 *   쓰는 고객에게는 두 숫자가 갈리지 않았다.
 *
 * ★지어내지 않는다(§178)★ 서버가 `exchange` 를 안 주면(예전 서버·빈 문자열)
 * 거래소를 말하지 않고 종전 글자 그대로다. 조회가 **실패한** 회차에도 적지
 * 않는다 — 그 카드의 숫자는 `—` 이고, 읽지도 못한 계좌를 적으면 「그 계좌를
 * 읽어 봤다」는 거짓이 된다.
 *
 * ★이름은 새로 만들지 않는다★ 폰이 이미 쓰는 `brokerLabel()` 한 벌
 * (`BROKERS` 의 upbit=업비트 · bithumb=빗썸 · coinone=코인원)을 그대로 쓴다.
 * 모르는 코드는 `brokerLabel` 이 코드 그대로 돌려주므로 그 회차에는 코드가
 * 적힌다 — 틀린 이름을 적는 것보다 낫다. 바로 아랫 카드(`cryptoStrategyVenueLine`)
 * 와 **같은 꼴(`· 업비트`)** 이라 한 화면 안에서 어휘가 갈리지 않는다.
 */
export function cryptoBalanceLabel(load: CryptoLoad, exchange?: string | null): string {
  if (load === 'failed') return CRYPTO_BALANCE_LABEL
  const ex = (exchange ?? '').trim()
  if (!ex) return CRYPTO_BALANCE_LABEL
  return `${CRYPTO_BALANCE_LABEL} · ${brokerLabel(ex)}`
}

/**
 * 이 시간을 넘게 다시 안 받은 잔고는 **「그때 값」이라고 말한다**(초).
 *
 * ★왜 3분인가(실측)★ 이 화면이 잔고를 받는 길은 둘뿐이다 — 마운트 한 번과
 * 아래로 당겨 새로 고침(`loadData`). 폴링·포커스 재조회가 **0건**이다
 * (`setInterval` grep 0건 · 포커스 경로는 전략 목록 하나만 부른다,
 * `cryptoStrategyFocusReload`). expo-router 는 탭을 옮겨도 이 화면을 언마운트하지
 * 않으므로, 한 번 받은 총액은 고객이 당기기 전까지 **몇 시간이든** 그 자리에 선다.
 * 3분은 한 화면 안에서 오가는 동안에는 안 뜨고(잔고는 그 사이 거의 안 바뀐다),
 * 다른 탭을 쓰다 돌아온 회차에는 뜨는 길이다.
 */
export const CRYPTO_BALANCE_STALE_AFTER_SEC = 180

/**
 * 잔고 카드의 총액이 **언제 받은 값인가** 한 줄 — 할 말이 없으면 `null`.
 *
 * ★지어낸 문제가 아니다(2026-09-20 · BACKLOG ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ᵇ¹ᵃ¹ᵇ¹¹)★
 * 바로 앞 조각들이 「탭에 돌아오면 전략 목록을 다시 읽는다」(`6f2ad63cd`)와
 * 「다시 읽으려다 못 읽은 회차를 말한다」(`4f8fe4f88`)를 붙였다. 그런데 그 포커스
 * 경로가 부르는 것은 **목록 하나뿐**이라 같은 화면의 잔고는 그대로 낡는다 —
 * 고객은 다른 탭에서 코인을 사고 돌아와도 **옛 「총 평가자산」을 지금 값으로 읽는다.**
 * 잔고 조회는 서버가 거래소에 실제로 묻는 가장 비싼 호출이라 탭을 오갈 때마다
 * 다시 부르지 않는다(늘어나는 호출 0건) — 대신 **나이를 말한다.**
 *
 * ★없는 것을 말하지 않는다(§178)★
 * · 조회가 실패한 회차 → `null`. 그 카드의 숫자는 `—` 이고 실패는 그쪽이 말한다.
 * · 거래소 키가 없어 숫자가 아예 없는 회차 → `null`. 없는 값에 나이는 없다.
 * · 받은 시각을 모르면 → `null`. 「방금」이라고도 「오래됐다」고도 하지 않는다.
 * · 폰 시계가 되감겼으면(경과가 음수) → `null`. 음수 나이를 지어내지 않는다.
 *
 * ★문장 규칙을 새로 짓지 않는다★ 길이 표기는 폰이 이미 쓰는 `elapsedText()`
 * 한 벌(`syncFreshness`)이고, 「당겨서」는 이 파일의 `PULL_TO_RETRY` 와 같은 뜻의
 * 자리라 어휘가 갈리지 않는다.
 */
export function cryptoBalanceAgeNote(input: {
  load: CryptoLoad
  /** 거래소 API 키가 연결돼 있는가 — `false` 면 카드의 숫자는 `—` 다. */
  linked: boolean
  /** 폰이 이 잔고를 **받은** 시각(ms). 한 번도 못 받았으면 `null`. */
  loadedAtMs: number | null
  nowMs: number
}): string | null {
  const { load, linked, loadedAtMs, nowMs } = input
  if (load !== 'ok') return null
  if (!linked) return null
  if (loadedAtMs === null || !Number.isFinite(loadedAtMs)) return null
  if (!Number.isFinite(nowMs)) return null
  const sec = Math.floor((nowMs - loadedAtMs) / 1000)
  if (sec < CRYPTO_BALANCE_STALE_AFTER_SEC) return null
  return `${elapsedText(sec)} 전에 받은 값입니다 — ${PULL_TO_RETRY}.`
}

/**
 * 「주요 코인 시세」 목록이 **몇 초 지나면 낡은 것인가.**
 *
 * ★왜 잔고(3분)보다 짧은가(실측)★ 이 화면이 시세를 받는 길은 잔고와 **똑같이**
 * 마운트 한 번과 아래로 당겨 새로 고침(`loadData`)뿐이다 — 폴링·포커스 재조회가
 * 0건이다. 그런데 낡았을 때의 손해가 다르다: 잔고는 고객이 주문을 내지 않는 한
 * 그 사이 거의 안 움직이지만, **코인 가격은 1분이면 달라진다.** 그리고 고객이
 * 이 목록을 보는 이유는 실거래소에 주문을 내는 전략을 켤지 말지를 정하는 것이다.
 * 1분은 한 화면 안에서 훑어보는 동안에는 안 뜨고(막 받은 회차는 `null`), 그 뒤로도
 * 계속 머물러 있는 회차에 뜨는 길이다. ★탭 복귀는 이제 시세를 다시 받는다(조각
 * ᵇ¹¹ᵃ¹)★ 그래서 돌아온 회차에 이 줄이 서는 것은 **재조회가 실패했을 때**이고,
 * 그때는 `cryptoTickerReloadStaleNotice` 가 「새로 못 받았다」를 함께 말한다.
 */
export const CRYPTO_TICKER_STALE_AFTER_SEC = 60

/**
 * 시세 목록이 **언제 받은 값인가** 한 줄 — 할 말이 없으면 `null`.
 *
 * ★지어낸 문제가 아니다(2026-09-20 · BACKLOG ⓐ-2ᵐᵒᵇ²…ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ)★ 바로 앞 조각이
 * 같은 화면의 잔고에 나이를 붙이면서(`26c80f572`) **시세는 안 붙였다**고 적어 두었다
 * — 자리와 문턱을 같이 정해야 했기 때문이다. 둘 다 여기서 정한다: 문턱은 위
 * `CRYPTO_TICKER_STALE_AFTER_SEC`, 자리는 「출처 · …」 줄 **아래** 별도 한 줄이다
 * (출처는 중립 사실이라 muted 인데 나이는 경고라, 한 줄에 섞으면 색이 갈린다).
 *
 * ★없는 것을 말하지 않는다(§178)★
 * · 조회가 실패한 회차 → `null`. 그 자리는 `cryptoTickerSection` 이 말한다.
 * · 목록이 0건인 회차 → `null`. 없는 값에 나이는 없다.
 * · 받은 시각을 모르면 → `null`. 「방금」이라고도 「오래됐다」고도 하지 않는다.
 * · 폰 시계가 되감겼으면(경과가 음수) → `null`. 음수 나이를 지어내지 않는다.
 *
 * ★문장 규칙을 새로 짓지 않는다★ 길이 표기는 `elapsedText()` 한 벌(`syncFreshness`),
 * 「당겨서」는 이 파일의 `PULL_TO_RETRY` — 잔고 쪽(`cryptoBalanceAgeNote`)과 같은 어휘다.
 */
export function cryptoTickerAgeNote(input: {
  load: CryptoLoad
  /** 지금 그려져 있는 시세 행 수. 0 이면 카드 자체가 없다. */
  count: number
  /** 폰이 이 시세를 **받은** 시각(ms). 한 번도 못 받았으면 `null`. */
  loadedAtMs: number | null
  nowMs: number
}): string | null {
  const { load, count, loadedAtMs, nowMs } = input
  if (load !== 'ok') return null
  if (count <= 0) return null
  if (loadedAtMs === null || !Number.isFinite(loadedAtMs)) return null
  if (!Number.isFinite(nowMs)) return null
  const sec = Math.floor((nowMs - loadedAtMs) / 1000)
  if (sec < CRYPTO_TICKER_STALE_AFTER_SEC) return null
  return `${elapsedText(sec)} 전에 받은 시세입니다 — ${PULL_TO_RETRY}.`
}
