/**
 * 폰 코인 홈 탭(`app/(tabs)/crypto-home.tsx`) '전략 현황' 의 **서버 응답 계약**.
 *
 * 왜 필요한가(2026-08-28 실측, 수정 전 소스 대 실제 라우트):
 *
 *  ① **봉투를 배열로 받았다 — 화면이 죽는다.**
 *     `GET /api/crypto/strategies` 는 배열이 아니라
 *     `{"ok": true, "total": N, "strategies": [...]}` 봉투를 돌려준다
 *     (`alpha-backend/app/api/routes/crypto.py:615`). 그런데 화면은
 *     `api.get<CryptoStrategy[]>(...)` 로 받아 그대로 `setStrategies` 에 넣었고,
 *     바로 다음 렌더에서 `strategies.filter(...)` 를 부른다 — 객체에는 `filter` 가
 *     없으므로 **TypeError 로 코인 홈 탭 전체가 넘어간다.** 전략이 하나라도 있는
 *     고객은 탭을 열자마자 화면을 잃었다.
 *
 *  ② **없는 필드를 읽었다.** 카드가 그리는 `pnl24h` 는 서버 응답에 없다
 *     (`CryptoStrategyOut.pnl`). `undefined.toFixed(2)` 는 또 한 번의 크래시다.
 *
 *  ③ **유형 이름이 서로 다르다.** 서버는 `grid`·`dca`·`volatility_breakout`·
 *     `momentum_coin` 을 쓰는데(`crypto.py:623` `type_map`) 화면의 라벨표는
 *     `grid`·`dca`·`breakout` 뿐이다. 변동성돌파 전략은 배지가 **빈칸**으로 그려졌다.
 *     설정에 `coin_strategy` 가 없는 옛 전략은 `COIN_VB` 같은 DB 코드가 그대로 온다.
 *
 * 이 파일은 **서버가 실제로 보내는 모양을 그대로 받아** 화면이 쓰는 모양으로 옮기기만
 * 한다. 서버 계약은 0줄 변경이다.
 *
 * ★§178 — 모양을 모르면 0건이라고 말하지 않는다★ 봉투도 배열도 아닌 응답은
 * `null` 을 돌려준다. 화면은 그것을 '못 받았다'(`failed`)로 그려야 하고,
 * 「전략 0건」이라는 계좌 사실로 단정하면 안 된다.
 */

import { brokerLabel } from './brokerLabel'

/** 화면이 그리는 전략 한 줄. 서버 필드명이 아니라 **화면 필드명**이다. */
export interface CryptoStrategyRow {
  id: number
  name: string
  /** 라벨표가 아는 유형 키로 정규화된 값. 모르면 `unknown`. */
  type: CryptoStrategyType
  symbol: string
  /**
   * 서버의 `exchange` — **이 전략이 실제로 주문을 내는 거래소**
   * (`CryptoStrategyOut.exchange` = `settings["coinExchange"]`, 기본 `"upbit"`).
   * 시작 라우트가 바로 이 값으로 `ExchangeCredential` 을 찾아 실키를 복호화한다
   * (`crypto.py` — `settings.get("coinExchange", "upbit")` 한 벌).
   * ★서버가 안 주면 빈 문자열★ — 「업비트겠지」로 지어내지 않는다(§178).
   *   확인창은 그 회차에 거래소를 말하지 않는다.
   */
  exchange: string
  enabled: boolean
  /**
   * 서버의 `pnl`. 서버가 안 주면 `null` — 0% 로 지어내지 않는다(§178).
   *
   * ★서버가 «안 쟀다» 고 말한 회차도 `null` 이다★ 목록 라우트는 러너가 없고
   * DB 에도 기록이 없으면 `pnl: 0.0` 을 자리 채우기로 내보낸다. 그것은 「본전」이
   * 아니라 「아무도 안 쟀다」다. 그래서 서버가 함께 보내는 `pnl_measured` 가
   * **`false` 인 줄은 값이 없는 것으로 옮긴다** — 카드 한 줄도, 「전략 누적」
   * 합계도 이미 `null` 을 「모름」으로 다루므로 판정을 새로 만들지 않는다
   * (`cryptoStrategyPnlTotal` 의 `unknown` 갈래가 그대로 센다).
   */
  pnl: number | null
  /**
   * 서버의 `engine_lost` — **러너가 확실히 사라졌는가**.
   * `enabled` 는 「고객이 마지막으로 [시작] 을 누른 사실」(DB `is_active`)이라
   * 재시작 뒤에도 그대로 켜져 있다. 둘은 다른 사실이다.
   * ★`engine_running`(=이 워커에 러너가 있는가)이 아니라 이 칸을 쓴다★ 운영은
   * 워커를 둘 띄워(`Dockerfile`) 도는 전략에도 `engine_running=false` 가 올 수
   * 있다. 서버가 «증명되는 것만» True 로 준다(`crypto.py` `_engine_lost()`).
   * ★서버가 그 칸을 안 주면 `null`★ — 옛 백엔드에 대고 「멈췄다」고 단정하지
   * 않는다(§178). 판정은 `cryptoStrategyStaleRun` 한 벌이 한다.
   */
  engineLost: boolean | null
  /**
   * 서버의 `last_error` — **가장 최근 회차가 실패했는가, 그 사유 원문.**
   * 코인 러너의 틱 루프는 터져도 멈추지 않고 5초 뒤 다시 시도하므로
   * (`coin_strategy_engine._tick_loop`), 이 칸이 차 있는 줄은 「실행중」인데
   * **주문이 한 건도 안 나가는** 상태일 수 있다.
   * · `null` = 서버가 안 줬거나 이 워커에 러너가 없다 → **모른다**
   * · `''`   = 가장 최근 회차는 성공했다
   * 판정·문구는 `cryptoStrategyCycleError` 한 벌이 한다.
   */
  lastError: string | null
}

export type CryptoStrategyType = 'grid' | 'dca' | 'breakout' | 'momentum' | 'unknown'

/**
 * 서버 유형 이름 → 화면 유형 키.
 * 서버는 두 갈래로 보낸다 — `settings.coin_strategy`(생성 시 값)와,
 * 그것이 없으면 DB 컬럼 `strategy_type`(`COIN_*`).  둘 다 받는다.
 */
const TYPE_ALIASES: Record<string, CryptoStrategyType> = {
  grid: 'grid',
  coin_grid: 'grid',
  dca: 'dca',
  coin_dca: 'dca',
  volatility_breakout: 'breakout',
  breakout: 'breakout',
  coin_vb: 'breakout',
  momentum_coin: 'momentum',
  momentum: 'momentum',
  coin_momentum: 'momentum',
}

export function normalizeStrategyType(raw: unknown): CryptoStrategyType {
  if (typeof raw !== 'string') return 'unknown'
  return TYPE_ALIASES[raw.trim().toLowerCase()] ?? 'unknown'
}

function toFiniteNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  // 서버가 문자열로 보내는 경우(DB JSON 왕복)까지만 받는다. 그 밖은 값이 아니다.
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    if (Number.isFinite(n)) return n
  }
  return null
}

/**
 * `GET /api/crypto/strategies` 응답을 화면이 쓰는 줄 목록으로 옮긴다.
 *
 * 받는 모양 — 봉투 `{strategies: [...]}` 와 **맨 배열** 둘 다. 서버가 나중에
 * 봉투를 벗겨도 화면이 안 깨지게 두 쪽을 다 받는다(막는 쪽으로 틀리지 않는다).
 *
 * @returns 줄 목록. **모양을 못 알아본 응답은 `null`** — '0건' 이 아니라 '못 받았다'.
 */
export function parseCryptoStrategies(payload: unknown): CryptoStrategyRow[] | null {
  let list: unknown = payload
  if (payload && !Array.isArray(payload) && typeof payload === 'object') {
    list = (payload as { strategies?: unknown }).strategies
  }
  if (!Array.isArray(list)) return null

  const rows: CryptoStrategyRow[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const id = toFiniteNumber(o.id)
    if (id === null) continue // id 없는 줄은 토글도 못 하므로 그리지 않는다
    rows.push({
      id,
      name: typeof o.name === 'string' && o.name ? o.name : `전략 #${id}`,
      type: normalizeStrategyType(o.type),
      symbol: typeof o.symbol === 'string' ? o.symbol : '',
      exchange: typeof o.exchange === 'string' ? o.exchange.trim() : '',
      enabled: o.enabled === true,
      // 서버 필드는 `pnl` 이다. 예전 화면이 읽던 `pnl24h` 도 혹시 오면 받는다.
      // ★서버가 «안 쟀다»(`pnl_measured === false`) 고 말하면 숫자가 와도 버린다★
      //   그 회차의 숫자는 자리 채우기(`0.0`)다. 칸이 아예 없는 옛 백엔드는
      //   `undefined` 라 종전대로 숫자를 그대로 쓴다 — 단정하지 않는다(§178).
      pnl: o.pnl_measured === false ? null : toFiniteNumber(o.pnl ?? o.pnl24h),
      engineLost: typeof o.engine_lost === 'boolean' ? o.engine_lost : null,
      // 칸이 없는 옛 백엔드는 `null`(모름)이다 — 「오류 없음」으로 읽지 않는다(§178).
      lastError: typeof o.last_error === 'string' ? o.last_error : null,
    })
  }
  return rows
}

/**
 * 전략 시작/중지 라우트의 경로.
 *
 * ★실측★ 화면은 `/api/crypto/strategy/start` 에 `{strategy_id}` 를 실어 보냈는데
 * 그런 라우트는 **없다**. 실제 라우트는 경로 파라미터를 쓴다 —
 * `POST /api/crypto/strategy/{id}/start` · `.../stop`(`crypto.py:741`·`:802`).
 * 그래서 폰에서 누른 실행/중지는 **한 번도 서버에 닿은 적이 없다**(늘 404).
 *
 * @param enabled 지금 켜져 있는가. 켜져 있으면 중지, 아니면 시작.
 */
export function strategyToggleUrl(id: number, enabled: boolean): string {
  return `/api/crypto/strategy/${id}/${enabled ? 'stop' : 'start'}`
}

/**
 * '전략 현황' 카드 한 줄의 **종목 · 거래소** 문구.
 *
 * 왜 필요한가(2026-09-10 실측 · BACKLOG ᵃ⁴-①′ᵐ¹ᶜ¹):
 * 확인창은 이제 「어느 거래소 실계좌인지」를 말한다(`cryptoAccountPhrase`).
 * 그런데 **목록 카드는 `symbol` 만 그렸다** — 업비트·빗썸·코인원 계좌를 함께 쓰는
 * 고객은 「BTC/KRW」 가 둘 이상 늘어서면 어느 줄이 어느 계좌인지 **누르기 전에는**
 * 갈릴 수 없었다. 값은 이미 화면에 와 있다(`CryptoStrategyRow.exchange`).
 *
 * ★모르면 지어내지 않는다(§178)★ 서버가 `exchange` 를 안 주면(빈 문자열) 거래소를
 * 적지 않고 종전처럼 종목만 적는다 — 기본값이 `upbit` 라고 해서 폰이 그것을
 * 「사실」로 적으면 틀린 계좌를 말하게 된다. 이름표는 `brokerLabel` 한 벌을 그대로
 * 쓰고(새 표 0개), 그것이 모르는 코드는 코드 그대로 적힌다.
 *
 * @param symbol   종목(마켓). 없으면 빈 문자열.
 * @param exchange 거래소 코드(`upbit`·`bithumb`·`coinone`…). 없으면 빈 문자열.
 */
export function cryptoStrategyVenueLine(symbol: string, exchange?: string | null): string {
  const s = (symbol ?? '').trim()
  const label = brokerLabel(exchange)
  if (!label) return s
  return s ? `${s} · ${label}` : label
}

/**
 * 토글 직후 **다시 받아 온 목록을 화면에 들일지** 정한다.
 *
 * 왜 필요한가(2026-09-12 실측 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ):
 * 직전 조각(`f0a1b0da2`)이 [시작] 직후의 거짓 손익을 「모름」으로 되돌렸다. 거짓말은
 * 사라졌지만 **그 빈칸이 머무는 시간**이 남았다 — 코인 홈 화면에는 포커스 재조회도
 * 폴링도 **0건**이라(`useFocusEffect`·`setInterval` 둘 다 0건, grep 으로 셈) 고객이
 * 화면을 «당겨 새로 고칠» 때까지 카드 한 줄과 「전략 누적(원)」 타일이 「—」로 남았다.
 * 토글 성공 뒤 목록 **하나만** 다시 부르면 메워진다(`loadData` 는 시세·잔고까지 셋을
 * 부르고 `loading` 을 켜 스켈레톤을 깜빡이므로 그대로 재사용하면 안 된다).
 *
 * 그런데 그 답을 **무조건** 화면에 들이면 두 가지가 깨진다. 그 판정을 여기서 한다:
 *
 *  ① **모양을 못 알아본 답으로 화면을 비우지 않는다(§178).** `parseCryptoStrategies`
 *     가 `null` 을 주는 것은 「전략 0건」이 아니라 「못 받았다」다. 이미 그려져 있는
 *     줄을 지우면 고객은 방금 켠 전략이 사라진 것으로 본다.
 *  ② **늦게 온 옛 답이 새 토글을 덮어쓰지 않는다.** [시작] 을 누른 뒤 답이 오기 전에
 *     [중지] 를 누르면(느린 망에서는 흔하다) 첫 조회의 답에는 그 전략이 아직 「켜짐」
 *     이다. 그것을 들이면 카드가 스스로 되살아난다 — 실주문에 직결된 칸이다.
 *
 * @param rows      이번에 받아 온 줄 목록. `parseCryptoStrategies` 의 반환값 그대로.
 * @param reloadSeq 이 조회를 시작할 때의 토글 번호.
 * @param latestSeq 지금까지 누른 마지막 토글 번호.
 * @returns `'adopt'` 면 화면에 들인다. 그 밖이면 **지금 화면을 그대로 둔다**.
 */
export function cryptoStrategyReloadAdopt(
  rows: CryptoStrategyRow[] | null,
  reloadSeq: number,
  latestSeq: number,
): 'adopt' | 'unreadable' | 'superseded' {
  if (rows === null) return 'unreadable'
  if (reloadSeq !== latestSeq) return 'superseded'
  return 'adopt'
}

/**
 * 탭에 **돌아왔을 때** 전략 목록을 다시 읽을지 정한다.
 *
 * 왜 필요한가(2026-09-14 실측 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹):
 * 직전 조각(ᵇ³ᵇ¹ᵃ¹ᵇ)이 **토글 뒤**의 「모름」만 메웠다. 그런데 이 화면에는
 * 포커스 재조회도 폴링도 **0건**이라(`useFocusEffect`·`setInterval` 둘 다 0건, grep
 * 으로 셈), expo-router 가 탭을 옮겨도 화면을 언마운트하지 않는 탓에 **돌아오면
 * 마지막으로 받은 목록이 그대로 그려진다.** 그 목록의 `enabled`·⛔(러너 사라짐)·손익은
 * 몇 분 전 값이다 — 코인 전략의 켜짐/꺼짐은 **실거래소에 주문이 나가는 상태**라,
 * 다른 탭·PC·어드민에서 멈춘 전략이 폰에서는 「켜짐」으로 남아 있을 수 있다.
 *
 * ★폴링이 아니다★ 사람이 이 탭에 **들어온 순간에만** 한 번 묻는다(`useFocusEpoch`).
 * 그 대신 고객이 당겨 새로 고침을 한 번 덜 한다 — 그쪽은 시세·잔고까지 셋을 부른다.
 *
 * 두 자리를 여기서 막는다:
 *  ① **처음 들어온 회차는 안 부른다.** 마운트할 때 `loadData` 가 이미 목록을 받았다.
 *     (`useFocusEpoch` 가 첫 포커스를 안 세므로 그 값은 `0` 이다.)
 *  ② **첫 조회가 아직 도는 중이면 안 부른다.** 기기에 기억해 둔 거래소를 읽는 동안
 *     (`venueReady`) 탭을 옮겼다 돌아오면 같은 목록을 두 번 받는다 — 저사양 폰에서
 *     호출을 늘리지 않는다.
 *
 * @param epoch          `useFocusEpoch()` 의 값. 두 번째로 들어올 때부터 오른다.
 * @param initialLoading 첫 조회(`loadData`)가 아직 도는 중인가.
 * @returns `'reload'` 면 목록 **하나만** 다시 부른다. 그 밖이면 아무것도 안 한다.
 */
export function cryptoStrategyFocusReload(
  epoch: number,
  initialLoading: boolean,
): 'reload' | 'first-focus' | 'loading' {
  if (epoch <= 0) return 'first-focus'
  if (initialLoading) return 'loading'
  return 'reload'
}
