// 전 기간 누적 실현손익 카드가 **무엇을 말할지** 정하는 한 벌.
//
// ★왜 이 파일이 있나(2026-08-28)★ 수익추이 카드가 `ProfitRecord.cumulative[마지막]`
// 을 '누적 실현손익' 이라고 불렀다. 그 값은 백엔드가 **받은 창의 시작에서 0 으로
// 놓고** 누적한 값이라 전 기간 누계가 아니다 — 1년을 매매한 고객이 최근 한 달치를
// '누적' 으로 읽었다(§178). 앞 회차는 그 이름을 **뺐지 값을 만들지 않았다**(창 밖의
// 과거가 그 응답 어디에도 없었다). 이제 백엔드 `GET /api/account/profit/lifetime`
// 이 그 값을 내므로, 화면이 그것을 **어떻게 읽어야 하는가**를 여기서 정한다.
//
// 판정을 화면에서 뗀 이유는 앞 조각들과 같다 — 세 갈래(못 받음 / 청산 없음 / 값 있음)
// 를 JSX 안에서 삼항으로 가르면 조건이 하나 늘 때마다 갈래가 조용히 섞인다.
import {
  FX_CONVERTED_NOTE_HEAD,
  FX_UNKNOWN_NOTE,
  REALIZED_SCOPE_NOTE,
  fxIsQuoted,
  fxRateText,
} from './realizedProfitSummary'
import { apiErrorStatus, apiErrorText } from './apiErrorText'
import type { LifetimeRealized } from '../api/backend'

/**
 * `absent` 는 카드를 그리지 않는다 — **아직 안 물어봤거나**, 그 자리가 백엔드에
 * 아예 없는 회(구버전 404)다. 둘 다 말할 것이 없다.
 *
 * ★`failed` 를 `absent` 에서 떼어냈다(2026-09-27, 조각 `ᵈʳᵛ-h⁴ᵐ¹ˡᶠ`)★ 종전에는
 * 조회 실패까지 `absent` 라 카드가 **조용히 사라졌고**, 창 안에 청산이 없는 회에는
 * 화면이 「아직 실현손익이 없습니다.」라고 단언했다. 물어보지 못한 것을 「없다」로
 * 말한 것이라 §178 위반이다 — `BrokerPicker` 의 시세 열이 이미 같은 병을 고쳤다
 * (`assetSupportMatrix.quoteColumnNotice` 의 `failed` 갈래).
 */
export type LifetimeCardState = 'absent' | 'empty' | 'ready' | 'failed'

export interface LifetimeCardView {
  state: LifetimeCardState
  /** `state === 'ready'` 일 때만 의미가 있다. */
  amount: number
  /** 카드에 함께 적을 줄. 없으면 빈 문자열이라 줄이 안 그려진다. */
  note: string
  /** 「다시 시도」 손잡이를 낼 것인가 — `failed` 인 회에만 참이다. */
  retry: boolean
}

const EMPTY: LifetimeCardView = { state: 'absent', amount: 0, note: '', retry: false }

/**
 * 조회가 **실패로 끝난** 회에 할 말.
 *
 * ★「없다」고 말하지 않는다(§178)★ 못 물어본 것이지 청산이 없는 것이 아니다.
 * 그 둘을 가르는 것이 이 문장의 전부라, 「청산이 없다는 뜻이 아닙니다」를 못 박는다.
 */
export const LIFETIME_FAIL_NOTE =
  '전 기간 누적 실현손익을 불러오지 못했습니다 — 청산이 없다는 뜻이 아닙니다.'

/** 사유를 한 글자도 못 뽑은 회에 쓰는 자리표시자(`apiErrorText` 의 ⑵ 꼴). */
const LIFETIME_FAIL_NO_REASON = '사유를 알 수 없습니다.'

/**
 * 값을 못 받은 회가 **실패인가, 말할 것이 없는 회인가.**
 *
 * ★404 는 실패로 안 적는다★ 그 자리가 백엔드에 아예 없는 구버전이라, 「불러오지
 * 못했습니다 · 다시 시도」를 내면 다시 눌러도 영영 같은 말이 선다. 종전처럼
 * 조용히 카드를 안 그린다 — 이 갈래에서 잃는 것은 없다.
 *
 * ★서버에 닿지도 못한 회는 실패다★ 상태코드가 없어(`apiErrorStatus` → `null`)
 * 404 와 구별되고, 다시 시도하면 될 수 있는 회다.
 *
 * ★안 물어본 회를 실패로 적지 않는다★ `fetchError` 가 없으면 종전 그대로 `absent` 다.
 */
function lifetimeFetchFailView(fetchError: unknown): LifetimeCardView {
  if (fetchError === undefined || fetchError === null) return EMPTY
  if (apiErrorStatus(fetchError) === 404) return EMPTY
  const reason = apiErrorText(fetchError, LIFETIME_FAIL_NO_REASON)
  return { state: 'failed', amount: 0, note: `${LIFETIME_FAIL_NOTE} ${reason}`, retry: true }
}

/** 청산 없음 — '0원을 벌었다' 가 아니라 **아직 없다**고 말한다. */
export const LIFETIME_EMPTY_NOTE = '아직 청산된 예약매매가 없습니다.'

// ── 이 원화가 «환산된 값» 이라는 것 (2026-09-03) ─────────────────────────────
//
// ★왜 필요한가★ 앞 회차(`e42e2fe14`)가 「수익현황」·「수익추이」의 환산 고지를
// `realizedProfitSummary.fxConversionNoteText` 한 벌로 세웠다. 그런데 그 고지의 재료는
// `/api/account/profit` 의 **창(30일 안팎)** 이라 **창 밖의 과거를 못 덮는다.**
// 이 카드는 창을 두지 않은 별도 응답이고, 거기에도 적용 환율이 이미 와 있다
// (`LifetimeRealized.fx_usd_krw`). 그 필드를 이 파일이 한 번도 안 읽어서, 1년 전
// 미국주식 청산이 전부인 고객은 이 카드의 «원» 이 환산값인지도 어느 환율로 곱한
// 값인지도 읽을 수 없었다 — 증권사 명세와 검산이 안 된다.
//
// ★`N일치` 를 쓰지 않는다★ 창 고지는 '환산된 날이 며칠인지' 를 셀 수 있지만, 전 기간
// 합계는 날짜 없는 청산까지 포함하고(위 `undated_count`) 백엔드가 **한 환율**로 전부
// 환산한다(`profit_aggregator.py:275 get_usd_krw()`). 일수를 말하면 거짓이다.
//
// ★환산이 없으면 한 글자도 안 낸다★ 국내주식만 굴린 고객에게 '환산했습니다' 는 그
// 자체가 거짓이다. 백엔드는 외화 청산이 **실제로 있었을 때만** 이 필드를 채운다.
export const LIFETIME_FX_NOTE = `${FX_CONVERTED_NOTE_HEAD}을 원화로 환산했습니다`

// ── 그 환율이 «시세» 였는지 (2026-09-04 조각 ㋿¹⁰³) ──────────────────────────
//
// ★왜 필요한가★ 위 줄은 `fx_usd_krw` 를 그대로 「1 USD=N원」으로 찍는다. 그런데
// 백엔드 `get_usd_krw()` 는 원/달러를 **아무 데서도 못 구했을 때** 하드코딩 상수
// (`FALLBACK_RATES.USD_KRW = 1350.0`)를 실측치와 **같은 모양**으로 돌려준다. 그래서
// 이 카드는 시세가 없던 시간에도 「1 USD=1,350원 으로 환산했습니다」라고 말했다 —
// 고객은 바로 그 문구로 증권사 명세와 검산하는데, 상수를 시세라고 말한 것이라
// 검산이 어긋난 이유조차 알 수 없었다(§178).
//
// ★환산 금액을 지우지 않는다★ 폴백이어도 청산은 실제로 있었고 합계도 실데이터다.
// 사라져야 할 것은 **곱한 숫자를 시세라고 부르는 문장**뿐이다. 그래서 환율 조각만
// 빼고, 그 원화가 어디까지 믿을 수 있는 값인지를 대신 적는다.
//
// ★어휘는 ㋿¹⁰² 가 시장개요 스트립에 쓴 것과 같은 줄기다★ (`overviewPctText`
// `FALLBACK_TITLE` — "환율 시세를 받지 못했습니다 … 기본 상수는 시세가 아니므로").
// 두 화면이 같은 사건을 다르게 부르지 않게 한다.
//
// ★2026-09-04(㋿¹⁰⁵) — 이 문장과 판정은 `realizedProfitSummary` 로 내려갔다★ 같은 화면의
// **창 고지**(`fxConversionNoteText`)도 같은 사건을 말해야 하는데, 리터럴이 두 벌이면
// 한쪽만 고쳐져 두 줄이 다른 말을 한다. 이름은 그대로 둔다 — 화면·검사·폰 사본이 쓴다.
export const LIFETIME_FX_UNKNOWN_NOTE = FX_UNKNOWN_NOTE

// ── 그중 «연습으로 낸 돈» 이 얼마인가 (2026-09-17 · BACKLOG ᶜᵖⁿ-b⁵ᵃ) ──────────
//
// ★왜 필요한가★ 백엔드 `compute_user_lifetime_realized` 는 계좌를 한 번도 안 보고
// 예약매매 청산을 전부 더했다. 예약매매는 **모의 브로커에서도 그대로 돌기 때문에**
// (모의체결은 `paper_pending_scheduler` 가 채운다) 연습으로 낸 손익이 실계좌 손익과
// 한 수로 더해져 이 카드에 「누적 실현손익」 이라는 이름으로 찍혔다 — 모의투자로
// +125만원을 본 고객은 그 돈을 찾을 수 없다(§178).
//
// ★빼지 않고 갈라 적는다★ 합계는 한 원도 바뀌지 않는다(빼면 그 청산이 화면에서
// 통째로 사라진다). 장 마감 알림이 같은 이유로 같은 길을 골랐다(`closing_pnl`).
//
// ★연습분이 0건이면 한 글자도 안 낸다★ 실계좌만 굴린 고객(대다수)의 카드는
// 종전과 한 글자도 다르지 않다. 백엔드가 **가르지 못한** 경우(`null`)도 같다 —
// 0건이라고 말하지 않는다.
export const LIFETIME_PAPER_NOTE_HEAD = '이 중 모의투자 청산'

/** 날짜 문자열이 `YYYY-MM-DD` 꼴인가. 서버가 다른 꼴을 주면 구간을 말하지 않는다. */
function isDateKey(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
}

/** 「이 중 모의투자 청산 2건 · +1,250,000원」. 연습분이 없거나 못 갈랐으면 빈 문자열. */
export function lifetimePaperNote(res: LifetimeRealized | null | undefined): string {
  if (!res) return ''
  const n = res.paper_exit_count
  // `null`(가르지 못함)과 `0`(연습분 없음) 모두 말할 것이 없다.
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return ''
  const amount = res.paper_realized
  const money =
    typeof amount === 'number' && Number.isFinite(amount)
      ? ` · ${amount > 0 ? '+' : ''}${Math.round(amount).toLocaleString()}원`
      : ''
  return `${LIFETIME_PAPER_NOTE_HEAD} ${n.toLocaleString()}건${money} 포함`
}

/**
 * 「⚠ 청산 체결 확인 중인 2건이 포함된 수 — …」. 서버가 보낸 문장을 **글자 그대로**
 * 쓴다. 0건·구버전 백엔드면 빈 문자열이라 한 글자도 안 그려진다.
 *
 * ★왜 건수를 보고 화면이 짓지 않는가(2026-10-08)★ 같은 사실을 폰 「통합
 * 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI 코파일럿 넷이 **서버 문장**
 * (`summary.today_pnl_notice`)으로 적는다. 여기서 또 지으면 한 고객이 봇과 PC 에서
 * 다른 말을 읽는다 — 직전 조각들이 걷어낸 바로 그 꼴이다(`instance_notice` 규약).
 *
 * ★글머리 `⚠ ` 는 봇 셋·폰과 같다★ 새 어휘 0단어.
 */
export function lifetimeUnconfirmedNote(res: LifetimeRealized | null | undefined): string {
  const note = typeof res?.realized_notice === 'string' ? res.realized_notice.trim() : ''
  if (!note) return ''
  return `⚠ ${note}`
}

/**
 * 응답 한 벌을 카드가 읽을 형태로 바꾼다.
 *
 * ★없는 값을 0 으로 말하지 않는다★ `null`(못 받음)이면 `absent` 라 카드 자체가
 * 안 그려진다. 청산이 한 건도 없으면 `empty` 라 숫자 대신 사유를 낸다.
 *
 * ★범위를 반드시 함께 밝힌다★ 이 집계는 예약매매 청산분만이라, 값이 있을 때는
 * `REALIZED_SCOPE_NOTE` 를 항상 붙인다(수동 매매분이 빠진 값을 '전 기간 누적'
 * 이라고만 부르면 앞 회차가 걷어낸 것과 같은 오표기가 된다).
 *
 * ★날짜 없는 청산을 숨기지 않는다★ 서버는 청산 시각이 없는 건도 합계에 넣고
 * `undated_count` 로 몇 건인지 알려준다. 구간만 적고 그 건수를 감추면 고객은
 * 구간 밖의 돈이 어디서 왔는지 검산할 수 없다.
 *
 * ★연습으로 낸 돈이 섞여 있으면 얼마인지 밝힌다★ 합계에서 빼지는 않는다 —
 * 모의투자도 고객이 한 일이다. 연습분이 없거나 못 갈랐으면 한 글자도 안 낸다.
 *
 * ★증권사가 체결을 아직 확인해 주지 않은 청산이 섞여 있으면 그것도 밝힌다★
 * 이 합계는 그런 청산의 손익을 **그 시점 현재가로 계산한 값**으로 담고 있어
 * 확정되면 말없이 바뀐다(`lifetimeUnconfirmedNote`). 빼지는 않는다 — 빼는 것도 거짓이다.
 *
 * ★환산 사실과 적용 환율도 같이 밝힌다★ 이 합계는 외화 청산을 원으로 환산한 값이다.
 * 환산이 실제로 있었을 때만 `LIFETIME_FX_NOTE` + 환율을 덧붙인다(위 머리말 참고).
 */
export function lifetimeCardView(
  res: LifetimeRealized | null | undefined,
  fetchError?: unknown,
): LifetimeCardView {
  if (!res || typeof res.realized !== 'number' || !Number.isFinite(res.realized)) {
    return lifetimeFetchFailView(fetchError)
  }

  const count = Number.isFinite(res.exit_count) ? Number(res.exit_count) : 0
  if (count <= 0) return { state: 'empty', amount: 0, note: LIFETIME_EMPTY_NOTE, retry: false }

  const first = isDateKey(res.first_exit_date) ? res.first_exit_date : null
  const last = isDateKey(res.last_exit_date) ? res.last_exit_date : null
  const undated = Number.isFinite(res.undated_count) ? Number(res.undated_count) : 0

  const parts: string[] = []
  if (first && last) {
    parts.push(first === last ? `${first} 청산분` : `${first} ~ ${last} 청산분`)
  }
  if (undated > 0) {
    // 구간을 못 말하는 경우까지 자연스럽게 읽힌다("청산 시각이 없는 N건 포함").
    parts.push(`청산 시각이 없는 ${undated.toLocaleString()}건 포함`)
  }
  parts.push(REALIZED_SCOPE_NOTE)
  const paper = lifetimePaperNote(res)
  if (paper) parts.push(paper)
  // ★확정 전 청산이 섞였으면 그것을 말한다 — 합계는 한 원도 안 바꾼다★
  //   연습분과 같은 자리(합계 바로 아래 줄)에 선다.
  const unconfirmed = lifetimeUnconfirmedNote(res)
  if (unconfirmed) parts.push(unconfirmed)

  const rate = fxRateText(res.fx_usd_krw)
  if (rate) {
    // 환산은 실제로 일어났다. 다만 그 환율이 시세가 아니면 숫자를 말하지 않는다.
    parts.push(`${LIFETIME_FX_NOTE} · ${fxIsQuoted(res.fx_source) ? rate : LIFETIME_FX_UNKNOWN_NOTE}`)
  }

  return { state: 'ready', amount: res.realized, note: parts.join(' · '), retry: false }
}
