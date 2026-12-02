/**
 * WILD_SNIPER 를 **켜기 전에** 화면이 말해야 하는 것 — 이 봇이 어떤 돈으로, 얼마씩,
 * 어떤 한도로 도는가. ★폰(`app/(tabs)/sniper.tsx`)용 한 벌★
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ⁸⁰) — 추측 0건, 소스로 셌다★
 * · PC 는 조각 24(`72a432ef3`)에서 이 블록을 [▶ 시작] 위에 붙였는데 **폰만 그대로**
 *   남아 있었다 — `alpha-mobile` 전체에 「테스트넷」·「모의」 문자열 **0건**,
 *   `getSniperConfig` 호출부 **0건**(선언만 `api/client.ts:687`).
 * · 폰의 [봇 시작] 도 같은 `POST /api/sniper/{id}/start` 를 부르고, 그 라우트는
 *   **DB 에 저장된 설정(없으면 기본값을 그 자리에서 만들어)** 으로 봇을 띄운다
 *   (`routes/sniper.py:185`).
 * · 그래서 폰 고객은 자기 돈이 **1회 얼마씩** 나가는지(`initial_position_usdt` 기본 50),
 *   **어디까지** 커지는지(`max_position_usdt` 500), 어디서 끊기는지
 *   (`take_profit_pct` 1.5 · `stop_loss_pct` 0.8 · `daily_loss_limit_usdt` 100 ·
 *   `daily_max_trades` 50) 를 한 글자도 못 본 채 시작 버튼을 눌렀다.
 *
 * ★가장 큰 구멍은 `is_testnet` 이다★ `SniperBotConfig.is_testnet` 의 DB 기본값은
 * **True**(`models.py:437`)다. 엔진은 그 값이 참이면 `ex.set_sandbox_mode(True)` 로
 * **바이낸스 테스트넷**에 붙는다(`wild_sniper.py:188`) — 고객이 등록한 실계좌가
 * 아니라 가상 자금이다. 체결도 손익도 거기서 난다(`record_trade(is_mock=…)`,
 * `:616`). 폰 화면은 그 손익을 「오늘 PnL」·「누적」·「승률」로 실적처럼 그린다(§178).
 *
 * ★PC 와 갈리지 않는다★ 판정 규칙과 문장은 `alpha-desktop/src/lib/sniperConfigSummary.ts`
 * 와 같은 한 벌이다 — 테스트가 PC 파일을 읽어 대조한다(조각 23 `sniperHaltNotice` 와
 * 같은 처방).
 *
 * ★모르면 지어내지 않는다(§178)★ 설정을 못 읽었으면 이 블록을 그리지 않는다 ·
 * `is_testnet` 이 참/거짓이 아니면 실거래인지 테스트넷인지 **말하지 않는다** ·
 * 값이 숫자가 아니거나 0 이하면 그 줄을 버린다(0 은 「한도 없음」이 아니라 미상이다) ·
 * 통화는 설정이 실제로 준 `quote_currency` 만 쓴다.
 */
import { sniperPriceText } from './sniperPriceText'

/** `GET /api/sniper/{id}/config` 응답 중 이 블록이 읽는 부분만. */
export interface SniperConfigLike {
  /** DB 에 저장된 설정이 있는가. `false` 면 아래 값은 백엔드 기본값이다. */
  exists?: boolean | null
  is_testnet?: boolean | null
  quote_currency?: string | null
  initial_position_usdt?: number | null
  max_position_usdt?: number | null
  take_profit_pct?: number | null
  stop_loss_pct?: number | null
  daily_loss_limit_usdt?: number | null
  daily_max_trades?: number | null
}

/** 가동 중인 봇이 실어 주는 값 — 저장된 설정과 어긋나는지 대조할 때만 쓴다. */
export interface SniperRunningLike {
  running?: boolean | null
  config?: {
    daily_loss_limit_usdt?: number | null
    daily_max_trades?: number | null
  } | null
}

export interface SniperConfigRow {
  label: string
  value: string
}

export interface SniperVenueNotice {
  /** `test` = 가상 자금(테스트넷) · `live` = 실제 자금. */
  tone: 'test' | 'live'
  title: string
  detail: string
}

export interface SniperConfigSummary {
  /** 실제 자금인지 가상 자금인지. ★모르면 `null`★ — 그 줄을 그리지 않는다. */
  venue: SniperVenueNotice | null
  rows: SniperConfigRow[]
  /** 저장된 설정이 없어 기본값으로 도는 경우의 한 줄. 아니면 `null`. */
  defaultsNote: string | null
  /** 가동 중인 봇의 한도가 저장된 값과 다를 때. 아니면 `null`. */
  driftNote: string | null
  /** 이 화면에서 바꿀 수 없다는 사실. 늘 적는다 — 못 바꾸는 것도 알아야 한다. */
  editNote: string
}

const EDIT_NOTE =
  '이 값은 아직 화면에서 바꿀 수 없습니다 — 바꾸려면 고객센터로 문의해 주세요.'

/** 0 이하·비유한수는 값이 아니다. 「0」을 한도로 적으면 「한도 없음」으로 읽힌다. */
function positive(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null
}

function quoteOf(cfg: SniperConfigLike): string | null {
  const raw = cfg.quote_currency
  if (typeof raw !== 'string') return null
  const q = raw.trim().toUpperCase()
  return q ? q : null
}

/** 금액 한 칸 — 통화를 모르면 숫자만 적는다(틀린 통화보다 안 적는 것이 낫다). */
function amountText(v: number, quote: string | null): string {
  const n = sniperPriceText(v)
  return quote ? `${n} ${quote}` : n
}

/** 퍼센트 한 칸 — 없는 자리를 채우지 않는다(`1.5%`, `0.8%`). */
function pctText(v: number): string {
  return `${v}%`
}

function venueOf(cfg: SniperConfigLike): SniperVenueNotice | null {
  if (cfg.is_testnet === true) {
    return {
      tone: 'test',
      title: '테스트넷(가상 자금)으로 돕니다 — 실제 자금이 움직이지 않습니다.',
      detail:
        '아래 통계와 최근 거래의 손익은 바이낸스 테스트넷의 가상 체결 결과입니다. ' +
        '실계좌 잔고는 바뀌지 않습니다.',
    }
  }
  if (cfg.is_testnet === false) {
    return {
      tone: 'live',
      title: '실거래입니다 — 등록한 거래소 계좌의 실제 자금으로 주문합니다.',
      detail:
        '시작하면 아래 금액과 한도대로 봇이 스스로 매수·매도합니다. ' +
        '정지 전까지 사람의 확인을 거치지 않습니다.',
    }
  }
  // ★참/거짓이 아니면 어느 쪽인지 말하지 않는다(§178)★
  return null
}

function rowsOf(cfg: SniperConfigLike): SniperConfigRow[] {
  const quote = quoteOf(cfg)
  const rows: SniperConfigRow[] = []

  const initial = positive(cfg.initial_position_usdt)
  if (initial != null) rows.push({ label: '1회 진입 금액', value: amountText(initial, quote) })

  const max = positive(cfg.max_position_usdt)
  if (max != null) rows.push({ label: '최대 포지션', value: amountText(max, quote) })

  const tp = positive(cfg.take_profit_pct)
  const sl = positive(cfg.stop_loss_pct)
  if (tp != null && sl != null) {
    rows.push({ label: '익절 / 손절', value: `+${pctText(tp)} / -${pctText(sl)}` })
  } else if (tp != null) {
    rows.push({ label: '익절', value: `+${pctText(tp)}` })
  } else if (sl != null) {
    rows.push({ label: '손절', value: `-${pctText(sl)}` })
  }

  const loss = positive(cfg.daily_loss_limit_usdt)
  if (loss != null) rows.push({ label: '일일 손실 한도', value: amountText(loss, quote) })

  const trades = positive(cfg.daily_max_trades)
  if (trades != null) {
    rows.push({ label: '일일 최대 거래', value: `${Math.trunc(trades).toLocaleString()}회` })
  }

  return rows
}

/**
 * ★가동 중인 봇은 «시작 시점» 설정으로 돈다★ `SniperRegistry.start()` 가
 * `_model_to_config(row, inst)` 로 그때의 DB 행을 떠서 봇에 넘긴다
 * (`routes/sniper.py:204`). 그 뒤 설정이 바뀌어도 도는 봇은 옛 값을 계속 쓴다.
 * 스냅샷이 실어 주는 한도 둘이 저장된 값과 어긋나면, 화면에 적힌 숫자가 지금
 * 도는 봇의 한도가 아니라는 뜻이다 — 그 사실만 밝힌다(어느 쪽이 맞다고 하지 않는다).
 */
function driftOf(cfg: SniperConfigLike, snap: SniperRunningLike | null | undefined): string | null {
  if (!snap?.running) return null
  const pairs: Array<[number | null, number | null]> = [
    [positive(cfg.daily_loss_limit_usdt), positive(snap.config?.daily_loss_limit_usdt)],
    [positive(cfg.daily_max_trades), positive(snap.config?.daily_max_trades)],
  ]
  const differs = pairs.some(([stored, live]) => stored != null && live != null && stored !== live)
  if (!differs) return null
  return (
    '지금 가동 중인 봇은 시작할 때의 설정으로 돌고 있습니다 — 아래 저장된 값과 다릅니다. ' +
    '바뀐 값은 봇을 정지했다가 다시 시작해야 적용됩니다.'
  )
}

/**
 * 설정 → 화면이 하는 말. 할 말이 하나도 없으면 `null`(빈 상자를 그리지 않는다).
 */
export function sniperConfigSummary(
  cfg: SniperConfigLike | null | undefined,
  snap?: SniperRunningLike | null,
): SniperConfigSummary | null {
  if (!cfg) return null
  const venue = venueOf(cfg)
  const rows = rowsOf(cfg)
  const defaultsNote =
    cfg.exists === false
      ? '아직 저장한 설정이 없습니다 — 시작하면 아래 기본값 그대로 돕니다.'
      : null
  if (!venue && rows.length === 0 && !defaultsNote) return null
  return { venue, rows, defaultsNote, driftNote: driftOf(cfg, snap), editNote: EDIT_NOTE }
}

/**
 * 설정을 못 읽었을 때 — ★숫자를 대신 적지 않는다(§178)★ 못 읽었다는 사실과 사유만.
 */
export function sniperConfigLoadNote(reason: string | null | undefined): string {
  const why = typeof reason === 'string' ? reason.trim() : ''
  const head = '이 봇이 어떤 금액·한도로 도는지 불러오지 못했습니다'
  return why ? `${head} — ${why}` : `${head}.`
}
