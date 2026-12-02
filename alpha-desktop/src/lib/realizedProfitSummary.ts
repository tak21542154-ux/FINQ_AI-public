// 수익현황 탭의 **실현손익** — 체결내역이 아니라 백엔드 청산 집계에서 낸다.
//
// ★왜 재료를 갈아 끼웠나(2026-08-28)★
// 바로 위 타일 넷(`executionSummary`)은 키움 브리지 `/executions` 로 만든다. 그 재료에는
// **매입 평균단가가 없어** 실현손익을 낼 수 없다(`executionSummary.ts` 머리말 참고).
// 그래서 화면은 "실현손익은 [수익추이] 탭에서 보실 수 있습니다" 라고만 말하고 있었다.
// 그런데 그 탭이 보여주는 것은 **누적**과 **기간 수익**뿐이라, 고객이 제일 자주 묻는
// **'오늘 얼마 벌었나'** 는 화면 어디에도 숫자로 없었다.
//
// 재료는 이미 있다 — `GET /api/account/profit`(`fetchProfitHistory`)이 내려주는
// `ProfitRecord[]` 다. 백엔드(`profit_aggregator.compute_user_daily_profit`)가
// **KST 날짜**로 자른 일별 실현손익이고, 배열 길이는 항상 `days`(30)이며 **오늘을 포함**한다.
//
// ★이 재료로 낼 수 없는 것은 내지 않는다★
//  · **승률** — 이건 *일별* 집계라 거래 단위 승률이 아니다. '수익난 날 수' 를 승률이라
//    부르면 그게 새 거짓말이다.
//  · **미실현(평가) 손익** — 이 집계에 없다. 그건 잔고 탭 몫이다.
//
// ★2026-08-28 — '이번달 실현손익' 을 열었다★
// 종전에는 이 자리에 "이번달은 낼 수 없다" 고 적혀 있었다. 창이 30 고정이라
// '오늘 ~ 29일 전' 이었고, **31일인 달의 말일에는 그 달 1일이 창 밖으로 밀렸다**.
// 그 달에만 하루가 빠진 값을 '이번달' 이라 부르는 것이 거짓이라 아예 내지 않았다.
// → 백엔드 `GET /api/account/profit` 에 `days` 를 열었다. 화면이 '이번달 1일 ~ 오늘'
//   길이(`daysToCoverMonth`)를 계산해 요청하므로 창이 그 달 1일을 덮는다.
// ★그래도 요청한 길이를 믿지 않는다★ 구버전 백엔드는 `days` 를 무시하고 30 일을 주고,
//   서버 집계가 밀리면 창이 통째로 과거로 간다. 그래서 **받은 레코드의 날짜**로 1일을
//   덮었는지 판정하고, 못 덮었으면 숫자 대신 사유를 낸다(`monthToDateRealized`).
import type { ProfitRecord } from '../api/backend'
import { NETWORK_FAIL_RETRY_ADVICE } from './apiErrorText'

/** 이 집계가 무엇을 세는지 — 화면이 반드시 함께 말해야 하는 범위. */
export const REALIZED_SCOPE_NOTE =
  '예약매매 청산분만 집계한 값입니다 — 직접 넣은 주문의 손익은 들어 있지 않습니다.'

/**
 * 불러오지 못했을 때의 머리말. 0 원을 집계 결과처럼 보이지 않게 한다.
 *
 * ★원인을 여기서 «고르지» 않는다(2026-09-20, 조각 ᵈʳᵛ-g⁶ᵃ²′)★ 예전에는 뒤에
 * 「네트워크·로그인 상태를 확인해 주세요」가 붙어 있었는데, 그 자리는 무슨 일이
 * 있었는지 **모르는 자리**였다 — 세션이 만료된 날에도 고객은 공유기를 껐다 켰고,
 * 서버가 500 을 낸 날에도 멀쩡한 세션을 로그아웃했다. 이제 아는 회에는
 * {@link realizedUnloadedNote} 가 **그 사유를 그대로** 싣는다.
 */
export const REALIZED_UNLOADED_HEAD = '실현손익을 아직 불러오지 못했습니다.'

/**
 * 아무도 사유를 안 준 회에만 쓰는 한 벌.
 *
 * ★새 어휘를 짓지 않는다(§178)★ 꼬리말은 `apiErrorText` 가 이미 쓰는
 * `NETWORK_FAIL_RETRY_ADVICE` 그 말이다 — 한 짓을 두 말로 적지 않는다.
 */
export const REALIZED_UNLOADED_NOTE = `${REALIZED_UNLOADED_HEAD} ${NETWORK_FAIL_RETRY_ADVICE}`

/**
 * 불러오지 못한 회에 화면이 적을 한 줄 — **아는 만큼만** 말한다.
 *
 * `reason` 은 `fetchProfitHistory` 가 들고 온 `apiErrorText` 한 문장이다.
 * 모르는 회(`null`·빈 문자열)에는 원인을 고르지 않고 {@link REALIZED_UNLOADED_NOTE} 그대로다.
 */
export function realizedUnloadedNote(reason?: string | null): string {
  const r = (reason ?? '').trim()
  return r ? `${REALIZED_UNLOADED_HEAD} ${r}` : REALIZED_UNLOADED_NOTE
}

export interface RealizedProfitSummary {
  /** 'unloaded' 면 숫자를 그리지 않는다(없는 값을 0 으로 말하지 않는다). */
  state: 'unloaded' | 'ready'
  /**
   * 오늘(KST) 실현손익. 오늘 레코드를 못 찾으면 `null` —
   * ★0 으로 채우지 않는다★ 못 찾은 것과 '오늘 청산이 없어 0' 은 다른 말이다.
   */
  today: number | null
  /** 받은 창 전체의 실현손익 합. `days` 와 함께 읽어야 뜻이 산다. */
  window: number
  /** 창에 실제로 들어온 날 수(레코드 개수). 30 을 가정하지 않는다. */
  days: number
  /** 숫자를 못 낼 때 화면이 대신 띄울 한 줄. `ready` 면 빈 문자열. */
  note: string
  /**
   * `today` 가 `null` 일 때 그 칸에 그릴 한 줄. `today` 가 있으면 빈 문자열.
   * 창의 끝 날짜를 알면 거기까지 붙는다(`todayMissingNoteText`).
   */
  todayNote: string
  /**
   * '최근 N일 실현손익' 칸 아래에 그릴 **집계 구간** 한 줄(`coverageRangeText`).
   * 날짜를 하나도 못 읽으면 빈 문자열 — 그 자리는 예전과 한 글자도 같다.
   */
  windowNote: string
  /**
   * 이번달(1일 ~ 창의 끝) 실현손익. ★창이 그 달 1일을 못 덮으면 `null`★ —
   * 하루라도 빠진 값을 '이번달' 이라 부르지 않는다(§178).
   */
  month: number | null
  /** `month` 가 있을 때 그 칸 아래에 그릴 집계 구간 한 줄. 없으면 빈 문자열. */
  monthNote: string
  /** `month` 가 `null` 일 때 그 칸에 그릴 사유 한 줄. 있으면 빈 문자열. */
  monthMissingNote: string
  /**
   * 창 안에서 **외화 청산이 실제로 환산된 날**이 있을 때 그 사실과 적용 환율을
   * 밝히는 한 줄(`fxConversionNoteText`). 환산이 없었으면 **빈 문자열** —
   * 화면은 줄 자체를 안 그린다(§178: 없는 환산을 밝히는 것도 거짓이다).
   */
  fxNote: string
  /**
   * `today` 숫자 중 **모의투자(연습) 몫**을 갈라 밝히는 한 줄(`todayPaperNote`).
   * 연습분이 0건이거나·백엔드가 못 갈랐거나·오늘 레코드가 없으면 **빈 문자열** —
   * 실계좌만 굴린 고객(대다수)의 화면은 종전과 한 글자도 같다.
   */
  todayPaperNote: string
  /**
   * `window`(최근 N일 합계) 중 **모의투자(연습) 몫**을 갈라 밝히는 한 줄
   * (`windowPaperNote`). 오늘 칸과 같은 이유·같은 어휘이며, 한 날이라도 백엔드가
   * 계좌를 못 갈랐으면 **빈 문자열**이다 — 아는 날만 더해 «창 전체» 라 부르지
   * 않는다(§178).
   */
  windowPaperNote: string
  /**
   * `month`(이번달 1일 ~ 창의 끝) 중 **모의투자(연습) 몫**을 갈라 밝히는 한 줄
   * (`monthPaperNote`). 위 두 칸과 같은 이유·같은 어휘이며, `month` 가 `null`
   * (타일이 사유를 내는 갈래)이거나 그 달의 한 날이라도 백엔드가 계좌를 못
   * 갈랐으면 **빈 문자열**이다 — 없는 수를 두고 «그중 얼마» 를 말하지 않는다(§178).
   */
  monthPaperNote: string
  /**
   * `today` 숫자에 **증권사가 체결을 아직 확인해 주지 않은 청산**이 섞여 있을 때
   * 그 사실을 밝히는 한 줄(`todayUnconfirmedNote` · **서버가 지은 문장**).
   * 그런 청산이 0건이거나·구버전 백엔드거나·오늘 레코드가 없으면 **빈 문자열** —
   * 확정뿐인 고객(대다수)의 화면은 종전과 한 글자도 같다(§178).
   */
  todayUnconfirmedNote: string
  /**
   * `window`(최근 N일 합계)에 **증권사가 체결을 아직 확인해 주지 않은 청산**이
   * 섞여 있을 때 그 사실을 밝히는 한 줄(`windowUnconfirmedNote`). 오늘 칸과 같은
   * 이유·같은 어휘이며, 한 날이라도 백엔드가 그 건수를 안 줬으면 **빈 문자열**이다
   * — 아는 날만 더해 «창 전체» 라 부르지 않는다(§178).
   */
  windowUnconfirmedNote: string
  /**
   * `month`(이번달 1일 ~ 창의 끝)에 **확정 전 청산**이 섞여 있을 때 그 사실을
   * 밝히는 한 줄(`monthUnconfirmedNote`). `month` 가 `null`(타일이 사유를 내는
   * 갈래)이거나 그 달의 한 날이라도 건수를 모르면 **빈 문자열**이다(§178).
   */
  monthUnconfirmedNote: string
}

/** `Date` 를 KST 기준 'YYYY-MM-DD' 로. 백엔드가 자른 것과 같은 날짜여야 대조가 된다. */
export function kstDateKey(now: Date): string {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000)
  return kst.toISOString().slice(0, 10)
}

/**
 * 일별 실현손익 레코드를 수익현황 타일용으로 접는다.
 *
 * `rows` 가 `null`(불러오기 실패)이면 `unloaded` — 호출부는 숫자 대신 사유를 띄운다.
 * 빈 배열은 `unloaded` 가 아니다. 청산이 한 건도 없는 계좌도 백엔드가 30줄을 채워
 * 보내지만, 혹시 0줄이 오면 그건 **집계 결과가 없는 것**이므로 `today` 는 `null`,
 * 합계는 0 이다(무엇을 봤는지 `days` 가 말한다).
 */
export function realizedProfitSummary(
  rows: ProfitRecord[] | null,
  todayKey: string,
): RealizedProfitSummary {
  if (rows === null) {
    return {
      state: 'unloaded', today: null, window: 0, days: 0,
      note: REALIZED_UNLOADED_NOTE, todayNote: '', windowNote: '',
      month: null, monthNote: '', monthMissingNote: '', fxNote: '',
      todayPaperNote: '', windowPaperNote: '', monthPaperNote: '',
      todayUnconfirmedNote: '', windowUnconfirmedNote: '', monthUnconfirmedNote: '',
    }
  }
  const todayRow = rows.find((r) => r.date === todayKey)
  const mtd = monthToDateRealized(rows, todayKey)
  let window = 0
  for (const r of rows) window += r.profit || 0
  const today = todayRow ? todayRow.profit || 0 : null
  return {
    state: 'ready',
    today,
    window,
    days: rows.length,
    note: '',
    // 오늘 값이 있으면 붙일 사유가 없다 — 화면이 예전과 한 글자도 같다.
    todayNote: today === null
      ? todayMissingNoteText(realizedCoverageEndDate(rows, todayKey))
      : '',
    windowNote: coverageRangeText(realizedCoverageRange(rows)),
    month: mtd.amount,
    monthNote: mtd.rangeText,
    monthMissingNote: mtd.note,
    fxNote: fxConversionNoteText(rows),
    // ★숫자는 한 원도 안 바뀐다★ 위 `today` 에서 연습분을 빼지 않고, 아래 한 줄로
    //   그 안에 얼마가 섞여 있는지만 말한다(빼면 그 청산이 화면에서 통째로 사라진다).
    todayPaperNote: todayPaperNote(rows, todayKey),
    // 같은 이유로 창 합계도 갈라 적는다 — 오늘 연습분만 밝히고 어제 것을 안 밝히면
    // 한 화면 안에서 앞뒤가 다르다(§178). `window` 숫자는 한 원도 안 바뀐다.
    windowPaperNote: windowPaperNote(rows),
    // 가운데 칸만 섞인 채로 두지 않는다 — 위 두 줄과 같은 길·같은 어휘다.
    // `month` 가 `null` 인 갈래에서는 이 함수가 스스로 빈 문자열을 낸다.
    monthPaperNote: monthPaperNote(rows, todayKey),
    // ★같은 규약으로 ⟪확정 여부⟫ 도 갈라 적는다★ 위 세 줄이 「그중 연습분이 얼마」
    //   를 밝히듯, 이 줄은 「그중 아직 확정 안 된 것이 몇 건」 을 밝힌다.
    //   `today` 숫자는 한 원도 안 바뀐다 — 문장은 **서버가 지은 것**을 그대로 쓴다.
    todayUnconfirmedNote: todayUnconfirmedNote(rows, todayKey),
    // 같은 이유로 창 합계·이번달도 갈라 적는다 — 오늘 섞인 확정 전 청산만 밝히고
    // 어제 섞인 것을 안 밝히면 한 상자 안에서 앞뒤가 다르다(§178). 두 숫자는 한
    // 원도 안 바뀐다. 문장은 서버가 지은 오늘 줄과 **같은 꼴**이다(새 어휘 0단어).
    windowUnconfirmedNote: windowUnconfirmedNote(rows),
    // `month` 가 `null` 인 갈래에서는 이 함수가 스스로 빈 문자열을 낸다.
    monthUnconfirmedNote: monthUnconfirmedNote(rows, todayKey),
  }
}

// ── 이 원화가 «환산된 값» 이라는 것 ──────────────────────────────────────────
//
// ★왜 필요한가(2026-09-03)★ 바로 앞 회차(`cfd848796`)가 수익현황·수익추이의 실현손익
// 카드 여섯에 `원` 을 붙였다. 통화는 이제 말한다. 그런데 그 원화는 **미국주식·글로벌선물
// 청산을 백엔드가 환산한 값**이고(`profit_aggregator.py:30`·`:167`·`:255`), 환산 사실과
// 적용 환율은 「수익추이」 탭에만 있었다. 같은 숫자를 내는 「수익현황」 탭에는 없어서
// (`grep fx_usd_krw PortfolioPanel.tsx` → 0건) **고객이 증권사 명세와 검산할 수 없었다** —
// 명세의 달러 손익과 화면의 원화가 왜 다른지, 어느 환율로 곱해야 맞는지 알 방법이 없다.
//
// ★문구를 두 벌로 만들지 않는다★ 판정도 문구도 여기 한 벌에 두고 두 화면이 같이 부른다.
// (종전에는 `ProfitTrendChart` 안에 인라인 2줄로 있었다. 그 자리는 이 함수로 대체됐다.)
//
// ★환산이 없었으면 한 글자도 내지 않는다★ 국내주식만 굴린 고객에게 '환산했습니다' 는
// 그 자체가 거짓이다. 백엔드는 **환산이 실제로 일어난 날에만** `fx_usd_krw` 를 채운다.

/**
 * 창 안에 환산된 날이 있으면 그 사실과 **가장 최근 적용 환율**을 한 줄로.
 * 환산이 한 날도 없으면 빈 문자열.
 *
 * ★환율을 평균 내지 않는다★ 날마다 다른 환율이 적용됐고 우리는 날별 금액의 내역을
 * 갖고 있지 않다 — 가중평균을 낼 재료가 없다. 그래서 **가장 최근 날의 환율**을
 * 그대로 보이고, 며칠치가 섞였는지를 `N일치` 로 함께 말한다.
 */
export function fxConversionNoteText(rows: ProfitRecord[] | null): string {
  if (rows === null) return ''
  const days = rows.filter((r) => r.fx_usd_krw).length
  if (days === 0) return ''
  const latest = [...rows].reverse().find((r) => r.fx_usd_krw)
  const rate = fxRateText(latest?.fx_usd_krw)
  if (!rate) return ''
  // 환산은 실제로 일어났다(일수도 진짜다). 다만 그 환율이 시세가 아니면 숫자를
  // 말하지 않는다 — 사라져야 할 것은 곱한 숫자를 시세라고 부르는 조각뿐이다.
  const applied = fxIsQuoted(latest?.fx_source) ? rate : FX_UNKNOWN_NOTE
  return `${FX_CONVERTED_NOTE_HEAD} ${days}일치를 원화로 환산했습니다 · ${applied}`
}

// ── 그 환율이 «시세» 였는지 (2026-09-04 조각 ㋿¹⁰⁵) ──────────────────────────
//
// ★왜 여기 있나★ 전 기간 카드(`lifetimeRealizedCard`)가 ㋿¹⁰³ 에서 먼저 갖고 있던
// 어휘다. 그런데 **같은 화면의 창 고지**(위 함수)도 같은 사건을 말해야 해서, 리터럴을
// 두 벌로 두면 한쪽만 고쳐져 갈라진다 — 그래서 하위 모듈인 여기로 내리고 전 기간 카드는
// 이 값을 다시 내보낸다(`LIFETIME_FX_UNKNOWN_NOTE`). 폰도 `fxNote.ts` 에 같은 짝이 있다.
//
// 어휘는 ㋿¹⁰² 가 시장개요 스트립에 쓴 것과 같은 줄기다(`FALLBACK_TITLE` —
// "환율 시세를 받지 못했습니다 … 기본 상수는 시세가 아니므로").
export const FX_UNKNOWN_NOTE =
  '환율 시세를 받지 못해 적용 환율을 밝힐 수 없습니다 — 원화 금액은 정확하지 않을 수 있습니다'

/**
 * 백엔드가 싣는 환율 출처. `'fallback'` 만 «시세 아님» 이다.
 *
 * ★구버전 백엔드는 이 값을 안 준다 — 그때는 종전 그대로 환율을 낸다★ 판정할 근거가
 * 없는데 이미 보여 주던 것을 지우면, 그것도 없는 근거로 말하는 것이다.
 */
export function fxIsQuoted(source: string | null | undefined): boolean {
  return source !== 'fallback'
}

/** 위 문장의 머리 — 전 기간 카드도 같은 말로 시작한다(두 화면이 다른 말을 하지 않게). */
export const FX_CONVERTED_NOTE_HEAD = '해외 실현손익'

/**
 * 적용 환율 한 조각 — `1 USD=1,392.5원`.
 *
 * ★창 고지와 전 기간 카드가 같은 표기를 쓰게 하는 자리다★ 환율 표기를 두 곳에서
 * 각자 만들면 자릿수가 갈린다(한쪽만 `1392.5`, 다른 쪽은 `1,392.5`).
 *
 * ★`0`·`null` 은 환산이 아니라 **값이 빈 것**이다★ 그것으로 곱셈을 안내하면 거짓이라
 * 빈 문자열을 준다 — 호출부는 줄 자체를 안 그린다(§178).
 */
export function fxRateText(rate: number | null | undefined): string {
  if (!rate || !Number.isFinite(rate)) return ''
  return `1 USD=${rate.toLocaleString(undefined, { maximumFractionDigits: 2 })}원`
}

// ── 한 레코드에서 바로 환산 고지를 만드는 짝 (2026-10-08 · 조각 `ᵈʳᵛ-ᵖᶜˢᶜʰᶠˣⁿ`) ───────
//
// ★왜 여기 있나★ 위 `fxConversionNoteText` 는 «날별 레코드 여러 개» 를 받아
// 「N일치를 환산했습니다」 까지 말하는 창 고지다. 그런데 「📅 예약 매매」
// 성과 상자가 들고 있는 재료는 ★날짜가 없는 합계 한 덩어리★ 하나다
// (`ScheduledPerformance.fx_usd_krw`·`fx_source`) — 일수를 모른다. 그 자리에
// 「N일치」 를 적으면 지어내는 수가 된다(§178).
// 폰은 이 짝을 2026-09-04 부터 갖고 있었고(`alpha-mobile/src/lib/fxNote.ts`
// `pickFxNote`·`fxNoteTextToday`) 「예약매매」 탭 성과 카드에 그리고 있다 —
// ★PC 는 그 두 칸을 읽는 자리가 0곳이었다★.
//
// ★세 벌째를 만들지 않았다★ 머리말·환율 표기·사유·시세 판정은 바로 위에
// 이미 있는 넷을 그대로 쓴다(`FX_CONVERTED_NOTE_HEAD`·`fxRateText`·
// `FX_UNKNOWN_NOTE`·`fxIsQuoted`). 아래 셋은 `scripts/check_qty_text_parity.py` 가
// 폰 사본과 ★글자까지★ 견준다 — 고칠 때는 두 파일을 같이 고쳐라.

/** 환산 고지에 필요한 단 두 칸. 창 고지도 성과 합계도 이 짝을 갖는다. */
export interface FxAwareRecord {
  fx_usd_krw?: number | null
  /**
   * 그 환율이 «시세» 였는지 — `'fallback'` 만 시세가 아니다(백엔드 `ProfitRecord.fx_source`).
   * 구버전 백엔드는 안 싣는다. 그때는 `undefined` 라 종전 그대로 환율을 낸다.
   */
  fx_source?: string | null
}

export interface FxNote {
  /** 환산이 일어난 날 중 가장 최근 적용 환율 (1 USD = ? 원) */
  rate: number
  /** 환산이 일어난 날 수 */
  days: number
  /**
   * `rate` 를 낸 «바로 그 날»의 환율 출처. 다른 날의 것을 섞으면
   * 「상수인데 출처는 live」 짝이 난다 — 그래서 `rate` 와 함께 덮어쓴다.
   */
  source?: string | null
}

/**
 * 환산이 일어난 레코드만 골라 {가장 최근 환율, 환산 일수} 를 돌려준다.
 * 한 건도 없으면 null — 호출부는 문구를 붙이지 않는다.
 * 레코드는 백엔드가 날짜 오름차순으로 준다(뒤쪽이 최근).
 */
export function pickFxNote(rows: FxAwareRecord[] | null | undefined): FxNote | null {
  if (!rows || rows.length === 0) return null
  let rate: number | null = null
  let source: string | null | undefined
  let days = 0
  for (const r of rows) {
    const v = r?.fx_usd_krw
    // 0·음수·NaN 은 환율이 아니다 — 환산이 없었던 것으로 본다.
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      rate = v
      // ★`rate` 와 같은 줄에서 덮는다★ 출처만 따로 훑으면 환산이 없던 날(환율 null)의
      // 출처가 남아 「이 환율의 출처」가 아닌 것을 말하게 된다.
      source = r?.fx_source
      days += 1
    }
  }
  return rate === null ? null : { rate, days, source }
}

/**
 * 문장 꼬리 한 조각 — 시세면 환율, 시세가 아니면 사유.
 *
 * ★환산 사실·일수·금액을 지우지 않는다★ 정산은 실제로 있었고 원화도 실데이터다.
 * 사라져야 할 것은 **상수를 시세라고 부르는 조각**뿐이다(`fxConversionNoteText` 와 같은 판단).
 */
function fxAppliedText(note: FxNote): string {
  return fxIsQuoted(note.source) ? fxRateText(note.rate) : FX_UNKNOWN_NOTE
}

/** 요약 타일용(하루치) — "해외 실현손익 원화 환산 포함 · 1 USD=1,350원" */
export function fxNoteTextToday(note: FxNote): string {
  return `${FX_CONVERTED_NOTE_HEAD} 원화 환산 포함 · ${fxAppliedText(note)}`
}

/**
 * 오늘 값을 못 찾았을 때 그 자리에 쓸 문구.
 *
 * ★'오늘 거래가 없었다' 고 단정하지 않는다★ 우리가 아는 것은 받은 창에 오늘 날짜가
 * 없다는 것뿐이다(서버 시각이 밀렸거나 창이 다르게 잘렸을 수 있다).
 */
export const REALIZED_TODAY_MISSING_NOTE = '오늘 날짜가 집계에 없습니다'

// ── 못 찾았을 때, 집계가 어디까지였는지 ──────────────────────────────────────
//
// ★왜 한 줄 더 필요한가★ 위의 '오늘 날짜가 집계에 없습니다' 는 **사실이지만 거기서
// 끊긴다.** 고객이 그다음에 할 수 있는 일이 없다 — 서버가 이상한 건지, 아직 집계가
// 안 돈 건지, PC 날짜가 틀린 건지 알 방법이 없어서 프로그램을 껐다 켜는 것 말고는
// 없다. 그런데 우리는 이미 답의 재료를 손에 들고 있다: **받은 창의 마지막 날짜.**
// "집계는 2026-08-27 까지입니다" 를 덧붙이면, PC 가 8월 29일이라고 믿고 있는 고객은
// 그 두 줄만 보고 자기 PC 날짜를 의심할 수 있다.
//
// ★원인을 말하지 않는다★ 창이 다르게 잘렸을 수도, 서버 집계가 늦었을 수도,
// PC 날짜가 틀렸을 수도 있다. 우리는 그중 어느 것인지 모른다. 그러므로
// **받은 것만** 적는다 — 날짜 하나. 진단은 고객과 상담에 맡긴다.
//
// ★폰이 먼저 갔고 PC 가 따라간다★ 폰은 `227ba895` 로 이미 이 한 줄을 말한다
// (`alpha-mobile/src/lib/realizedScope.ts`). 같은 엔드포인트의 같은 숫자를 두고
// 한쪽만 더 말하면, 두 화면을 오가는 고객이 PC 쪽을 덜 만들어진 것으로 읽는다.
// ★덧붙는 꼬리말은 폰과 한 글자도 다르지 않다★ (`realizedProfitSummary.test.ts`
// 가 폰 소스를 직접 읽어 대조한다.)

/** ISO 일자 'YYYY-MM-DD' 인가. 형식이 아닌 값은 화면에 날짜라고 내지 않는다. */
function isIsoDay(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
}

/**
 * 받은 창이 **어느 날까지** 덮고 있는지.
 *
 * ★`rows[rows.length - 1]` 이 아니라 최댓값을 고른다★ 백엔드는 오래된 날부터
 * 채워 보내므로(`for i in range(days-1, -1, -1)`) 보통 둘이 같다. 하지만 순서를
 * 보장받은 적은 없고, 정렬이 다른 응답에서 마지막 원소를 집으면 **실제보다 이른
 * 날짜를 '집계 끝' 이라고 말하게 된다.** 최댓값은 어느 순서에서도 참이다.
 * (ISO 일자는 사전순 비교가 곧 날짜순 비교다.)
 *
 * @returns 덮고 있는 마지막 날짜. 받은 게 없거나 날짜 꼴이 하나도 없으면 `null`.
 */
export function realizedCoverageEndDate(
  rows: readonly { date?: unknown }[] | null | undefined,
  todayKey: string,
): string | null {
  if (!Array.isArray(rows)) return null
  let latest: string | null = null
  for (const r of rows) {
    if (!r || !isIsoDay(r.date)) continue
    if (latest === null || r.date > latest) latest = r.date
  }
  // ★스스로 모순되는 말을 하지 않는다★ 오늘이 창의 끝이라면 오늘 레코드가 있었다는
  // 뜻이고, 그러면 애초에 이 문구가 붙는 자리가 아니다. 그래도 방어로 막아 둔다 —
  // '오늘이 집계에 없다' 와 '집계는 오늘까지다' 를 나란히 내면 화면이 고장으로 읽힌다.
  if (latest === todayKey) return null
  return latest
}

/**
 * '오늘 실현손익' 칸의 사유 한 줄.
 *
 * @param coverageEnd `realizedCoverageEndDate()` 의 결과.
 * @returns 덮는 날짜를 알면 그것까지 붙인 문구, 모르면 **예전과 한 글자도 같은** 문구.
 *          ★모를 때 지어내지 않는다★ 창을 아예 못 받았으면(빈 배열) 덧붙일 사실이
 *          없으므로 아무 말도 더 하지 않는다.
 */
export function todayMissingNoteText(coverageEnd: string | null): string {
  if (!coverageEnd) return REALIZED_TODAY_MISSING_NOTE
  return `${REALIZED_TODAY_MISSING_NOTE} — 집계는 ${coverageEnd} 까지입니다`
}

// ── 그 합계가 **어느 날부터 어느 날까지**인가 ────────────────────────────────
//
// ★왜 필요한가★ 옆 칸('오늘 실현손익')은 위 두 함수로 창의 끝을 말하게 됐는데,
// 정작 **합계를 낸 칸**은 아직 아무 날짜도 말하지 않는다. 화면 문구는
// `최근 {days}일 실현손익` 하나뿐이고 `days` 는 **받은 레코드 개수**다.
// 그래서 두 가지가 고객에게 안 보인다:
//  · 증권사 명세와 맞춰 보려면 시작일이 필요한데 그 날짜가 화면 어디에도 없다.
//  · 서버 집계가 며칠 밀려 있으면 창이 통째로 과거로 밀린다. 그래도 문구는
//    `최근 30일` 그대로라 고객은 **오늘까지의 30일**을 더한 값으로 읽는다.
//    옆 칸은 그 사실을 말하는데(㊆·㊇) 이 칸만 침묵한다.
//
// ★받은 것만 적는다★ 창의 첫날·끝날은 응답에 들어 있는 사실이다. 우리가
// '오늘부터 30일 전' 이라고 **계산해서** 적으면, 집계가 밀린 순간 그게 거짓이 된다.
//
// ★연속이라고 단정하지 않는다★ 두 날짜만 적으면 그 사이가 빠짐없이 채워진 것처럼
// 읽힌다. 백엔드는 창의 모든 날을 채우지만(`for i in range(days-1, -1, -1)`)
// 우리가 그것을 보장받은 적은 없다. 그래서 **달력 일수와 받은 날 수가 다르면**
// 다르다고 밝힌다.

/** 받은 창의 양 끝과, 날짜를 읽을 수 있었던 레코드 수. */
export interface RealizedCoverageRange {
  /** 창의 첫날(최솟값). */
  start: string
  /** 창의 끝날(최댓값). */
  end: string
  /** 날짜 꼴을 갖춘 레코드 수. `rows.length` 가 아니다 — 못 읽은 줄은 안 센다. */
  count: number
}

/**
 * 받은 창이 덮는 구간.
 *
 * ★첫 원소·마지막 원소가 아니라 최솟값·최댓값이다★ `realizedCoverageEndDate` 와
 * 같은 이유다 — 정렬 순서를 보장받은 적이 없다. ISO 일자는 사전순=날짜순이라
 * 최솟값·최댓값은 어느 순서에서도 참이다.
 *
 * @returns 날짜 꼴 레코드가 하나도 없으면 `null`(그러면 화면은 아무 말도 안 한다).
 */
export function realizedCoverageRange(
  rows: readonly { date?: unknown }[] | null | undefined,
): RealizedCoverageRange | null {
  if (!Array.isArray(rows)) return null
  let start: string | null = null
  let end: string | null = null
  let count = 0
  for (const r of rows) {
    if (!r || !isIsoDay(r.date)) continue
    count += 1
    if (start === null || r.date < start) start = r.date
    if (end === null || r.date > end) end = r.date
  }
  if (start === null || end === null) return null
  return { start, end, count }
}

/** 두 ISO 일자 사이의 달력 일수(양 끝 포함). 같은 날이면 1. */
function inclusiveDaySpan(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00Z`)
  const b = Date.parse(`${end}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) return 0
  return Math.round((b - a) / 86_400_000) + 1
}

/**
 * '최근 N일 실현손익' 칸 아래에 붙는 집계 구간 한 줄.
 *
 * @returns 구간을 모르면 **빈 문자열** — 그 자리는 예전과 한 글자도 같다(§178).
 *          하루짜리 창이면 날짜 하나만 적는다('2026-08-28 ~ 2026-08-28' 은 읽기 나쁘다).
 *          달력 일수와 받은 날 수가 다르면 **'중 N일치'** 를 붙여 연속이라고
 *          말하지 않는다.
 */
export function coverageRangeText(range: RealizedCoverageRange | null): string {
  if (!range) return ''
  if (range.start === range.end) return `집계 구간 ${range.start} (1일)`
  const span = inclusiveDaySpan(range.start, range.end)
  const suffix = span > 0 && span !== range.count ? ` 중 ${range.count}일치` : ''
  return `집계 구간 ${range.start} ~ ${range.end}${suffix}`
}

// ── 이번달(1일 ~ 집계 끝) 실현손익 ───────────────────────────────────────────
//
// ★왜 이제야 낼 수 있나★ 이 파일 머리말에 적은 그대로다 — 창이 30 고정이던 동안은
// 31일인 달의 말일에 그 달 1일이 창 밖으로 밀려서, 그 달에만 하루가 빠진 값을
// '이번달' 이라 부르게 됐다. 백엔드에 `days` 가 열리면서 화면이 '1일 ~ 오늘' 길이를
// 요청할 수 있게 됐다(`daysToCoverMonth`).
//
// ★그래도 요청한 길이가 아니라 **받은 날짜**로 판정한다★ 이유가 둘 있다.
//  · 구버전 백엔드는 `days` 질의를 무시하고 30 일을 준다(고객 PC 는 최신인데 서버가
//    구버전인 조합이 실제로 있다). 그때 1일이 빠진 채로 '이번달' 이라고 부르면
//    처음 문제로 되돌아간다.
//  · 서버 집계가 며칠 밀리면 창이 통째로 과거로 간다. 길이는 맞는데 1일을 못 덮는다.
// → 두 경우 다 **숫자를 내지 않고 어디까지 덮었는지 말한다.**

/** `todayKey`('YYYY-MM-DD') 가 속한 달의 1일. 날짜 꼴이 아니면 `null`. */
export function monthStartKey(todayKey: string): string | null {
  if (!isIsoDay(todayKey)) return null
  return `${todayKey.slice(0, 7)}-01`
}

/**
 * 이번달 1일까지 덮으려면 창이 며칠이어야 하는가 — `fetchProfitHistory(days)` 에 쓴다.
 *
 * 창은 '오늘 ~ (days-1)일 전' 이므로(백엔드 `compute_user_daily_profit`) 오늘이
 * 그 달 N일이면 **N일**이면 1일까지 닿는다. 종전 화면이 쓰던 30 일보다 짧아지면
 * 옆 칸('최근 N일')이 좁아지므로 최소 30 은 지킨다.
 *
 * @returns 1~366(백엔드 상한). 날짜 꼴이 아니면 종전과 같은 `minDays`.
 */
export function daysToCoverMonth(todayKey: string, minDays = 30): number {
  if (!isIsoDay(todayKey)) return minDays
  const dom = Number(todayKey.slice(8, 10))
  if (!Number.isFinite(dom) || dom < 1) return minDays
  return Math.max(minDays, dom)
}

/** 이번달 실현손익 판정 결과. `amount` 가 `null` 이면 화면은 `note` 를 대신 그린다. */
export interface MonthToDateRealized {
  /** 이번달 1일 ~ 집계 끝 실현손익. 1일을 못 덮으면 `null`. */
  amount: number | null
  /** `amount` 가 있을 때 그 아래 붙는 집계 구간 한 줄. 없으면 빈 문자열. */
  rangeText: string
  /** `amount` 가 `null` 일 때의 사유 한 줄. 있으면 빈 문자열. */
  note: string
}

/**
 * 받은 창에서 이번달(1일 ~ 창의 끝) 실현손익을 접는다.
 *
 * ★합계를 0 으로 채우지 않는다★ 창이 그 달 1일을 못 덮었거나 창이 통째로 지난달에서
 * 끝났으면 `amount` 는 `null` 이고, **무엇까지 덮었는지**를 사유로 낸다.
 */
export function monthToDateRealized(
  rows: readonly { date?: unknown; profit?: unknown }[] | null | undefined,
  todayKey: string,
): MonthToDateRealized {
  const monthStart = monthStartKey(todayKey)
  const range = realizedCoverageRange(rows as readonly { date?: unknown }[] | null)
  // 날짜를 하나도 못 읽었으면 덧붙일 사실이 없다 — 아무 말도 하지 않는다(§178).
  if (!monthStart || !range) return { amount: null, rangeText: '', note: '' }
  if (range.end < monthStart) {
    return {
      amount: null, rangeText: '',
      note: `이번달 집계가 아직 없습니다 — 집계는 ${range.end} 까지입니다`,
    }
  }
  if (range.start > monthStart) {
    return {
      amount: null, rangeText: '',
      note: `이번달 1일까지 덮지 못했습니다 — 집계는 ${range.start} 부터입니다`,
    }
  }
  let amount = 0
  for (const r of rows as readonly { date?: unknown; profit?: unknown }[]) {
    if (!r || !isIsoDay(r.date) || r.date < monthStart) continue
    amount += typeof r.profit === 'number' && Number.isFinite(r.profit) ? r.profit : 0
  }
  const rangeText = monthStart === range.end
    ? `집계 구간 ${monthStart} (1일)`
    : `집계 구간 ${monthStart} ~ ${range.end}`
  return { amount, rangeText, note: '' }
}

/**
 * 실현손익 카드에 찍을 문자열 — 부호 + 천단위 콤마 + **`원`**.
 *
 * ★왜 필요했나(2026-09-03 실측)★ 「수익현황」 탭의 카드 셋(오늘·최근 N일·이번달)과
 * 「수익추이」 탭의 요약 카드 셋이 전부 맨몸 `{v.toLocaleString()}` 이라 **단위가 한
 * 글자도 없었다.** 「수익현황」 탭은 화면 어디에도 단위 단서가 없어, 미국주식·글로벌
 * 선물만 굴리는 고객은 `+45` 를 **달러로 읽는다.**
 *
 * ★그런데 그 값은 원화다★ 백엔드가 `detect_currency` → `to_krw` 로 외화 청산분을
 * 원으로 환산해 내려보낸다(`app/services/profit_aggregator.py:167`·`:255`). 즉 여기
 * `원` 은 지어낸 단위가 아니라 그 숫자의 실제 통화다 — 안 붙이면 화면이 **어느 통화인지
 * 말하지 않는 돈**을 내는 것이고, 그건 §178 자리다.
 *
 * ★자릿수는 종전 그대로다 — `Math.round` 를 태우지 않는다★ 환산값이라 소수가 실제로
 * 온다. 반올림하면 1원 미만 환산분이 `0원` 으로 사라진다(§178 — 있는 값을 없애지 않는다).
 * `donutLegendText.priceWonText` 가 같은 이유로 세운 규칙 그대로다.
 *
 * ★`0` 을 감추지 않는다★ 이 화면은 '못 찾음'(`null`)을 이미 위에서 갈라 사유로 내므로,
 * 여기 도달한 `0` 은 **집계된 0** 이다. `+0원` 이 정직한 답이다
 * (`donutLegendText.pnlWonText` 가 `0` 에 `null` 을 주는 것과 다른 자리다 — 거기는
 * 매수가 미상이라 손익을 모르는 경우다).
 */
export function realizedAmountText(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return `${value >= 0 ? '+' : ''}${value.toLocaleString()}원`
}

// ── 오늘 실현손익에 섞인 «연습으로 낸 돈» ────────────────────────────────────
//
// ★근거(2026-09-17 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᵃ)★ 폰은 앞 회차(`f684a4d66`)가 이 한 줄을
// 붙였는데 **PC 는 같은 엔드포인트의 같은 배열을 받으면서 한 글자도 밝히지 않았다.**
// 한쪽만 밝히면 밝히지 않은 쪽이 같은 숫자를 «전부 실계좌 실현손익» 이라고 말하는
// 셈이라, 폰을 고친 그 순간부터 PC 쪽이 **거짓**이 된다(§178).
//
// ★빼지 않고 갈라 적는다★ 타일의 숫자는 한 원도 바뀌지 않는다. 전 기간 카드
// (`lifetimeRealizedCard.lifetimePaperNote`)·장 마감 알림(`closing_pnl`)·폰
// (`realizedScope.todayPaperNote`)이 같은 이유로 같은 길을 골랐다 — 문구도 한 어휘다.
//
// ★폰과 한 글자도 같아야 한다★ `scripts/check_qty_text_parity.py` 가 이 아래 두
// 선언을 폰 사본(`alpha-mobile/src/lib/realizedScope.ts`)과 대조한다. 갈라지면 같은
// 계좌를 PC 와 폰이 다르게 센다 — 한쪽에만 「모의투자 0건」 같은 말이 뜬다.
export const TODAY_PAPER_NOTE_HEAD = '오늘 실현손익 중 모의투자 청산'

/** `paper_profit`·`paper_exit_count` 를 실은 일별 레코드. 구버전 백엔드는 둘 다 없다. */
export interface RealizedDayPaperLike {
  date: string
  paper_profit?: number | null
  paper_exit_count?: number | null
}

/**
 * 「오늘 실현손익 중 모의투자 청산 2건 · +500,000원 포함」 한 줄.
 *
 * @param rows     `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @param todayKey 기기가 정한 오늘(KST) 'YYYY-MM-DD'.
 * @returns 붙일 문구. 연습분이 없거나·못 갈랐거나·오늘 레코드를 못 찾았으면 빈 문자열.
 */
export function todayPaperNote(
  rows: readonly RealizedDayPaperLike[] | null | undefined,
  todayKey: string,
): string {
  if (!Array.isArray(rows)) return ''
  const rec = rows.find((r) => r && r.date === todayKey)
  if (!rec) return ''
  const n = rec.paper_exit_count
  // `null`(가르지 못함)·`undefined`(구버전 백엔드)·`0`(연습분 없음) 모두 말할 것이 없다.
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return ''
  const amount = rec.paper_profit
  const money =
    typeof amount === 'number' && Number.isFinite(amount)
      ? ` · ${amount > 0 ? '+' : ''}${Math.round(amount).toLocaleString()}원`
      : ''
  return `${TODAY_PAPER_NOTE_HEAD} ${n.toLocaleString()}건${money} 포함`
}

// ── 「오늘 실현손익」 이 ⟪확정된 수인가⟫ ─────────────────────────────────────
//
// ★근거(2026-10-08 · 조각 ᵈʳᵛ-ᵈʸᵘⁿᶜⁿᵒᵗᵉ)★ 실전 엔진은 매도 주문이 **접수(ack)만
// 된** 회에도 행을 청산으로 닫고 `exit_filled_at` 을 찍으며 `realized_pnl` 을
// ⟪그 시점 현재가⟫ 로 계산해 넣는다(`scheduled_strategy_engine` ·
// `exit_fill_confirmed = false`) — 그래서 그 행은 이 타일의 창에 **그대로 들어온다**.
// 뒤에 재폴링·대사가 **진짜 체결가로 되쓰면** 그 수가 말없이 바뀐다(§178).
// 같은 사실을 전 기간 카드(`lifetimeRealizedCard.lifetimeUnconfirmedNote`)·폰
// 「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·AI 코파일럿 ★다섯★ 이 이미 적는데
// 이 타일만 0글자였다 — 한 화면 안에서 앞뒤가 다르다.
//
// ★숫자는 한 원도 바꾸지 않는다★ 확정 전 손익을 빼 버리는 것도 거짓이다 —
// `todayPaperNote` 와 **같은 규약**으로 갈라 적기만 한다.
//
// ★문장은 ⟪서버가 지은 것⟫ 을 그대로 쓴다★ 아래 함수는 `unconfirmed_notice`
// **한 칸만** 본다. 건수를 보고 화면이 글자를 지으면 위 다섯 자리와 또 갈린다 —
// `lifetimeUnconfirmedNote`·`todayPnlUnconfirmedNote` 가 고른 그 규약이다.

/** `unconfirmed_notice` 를 실은 일별 레코드. 구버전 백엔드는 그 칸이 없다. */
export interface RealizedDayUnconfirmedLike {
  date: string
  unconfirmed_notice?: string | null
}

/**
 * 「⚠ 청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수
 * 있습니다.」 한 줄.
 *
 * ★글머리 `⚠ ` 는 전 기간 카드(`lifetimeUnconfirmedNote`)·폰·봇 셋과 같다★
 * 새 어휘 0단어 — 그 줄과 **한 글자도 달라서는 안 된다**.
 *
 * @param rows     `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @param todayKey 기기가 정한 오늘(KST) 'YYYY-MM-DD'.
 * @returns 서버가 지은 문장. 0건·구버전 백엔드·오늘 레코드를 못 찾았으면 빈 문자열.
 */
export function todayUnconfirmedNote(
  rows: readonly RealizedDayUnconfirmedLike[] | null | undefined,
  todayKey: string,
): string {
  if (!Array.isArray(rows)) return ''
  const rec = rows.find((r) => r && r.date === todayKey)
  if (!rec) return ''
  // 꼴을 모르는 값으로 「확인 중이다」 를 단정하지 않는다 — 모르면 침묵한다(§178).
  const note = typeof rec.unconfirmed_notice === 'string' ? rec.unconfirmed_notice.trim() : ''
  if (!note) return ''
  return `⚠ ${note}`
}

// ── 「최근 N일 실현손익」 에 섞인 «연습으로 낸 돈» ────────────────────────────
//
// ★근거(2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᶜ)★ 앞 회차들이 밝힌 것은 **오늘 한 칸**
// (`todayPaperNote`)과 **전 기간 카드**(`lifetimeRealizedCard.lifetimePaperNote`)
// 뿐이다. 그 사이에 있는 「최근 N일 실현손익」 은 창 전체의 합계인데, 그 합계에도
// 같은 연습분이 날마다 섞여 들어간다 — 백엔드는 날마다 `paper_profit` 을 실어
// 보내지만 **창 합계용 필드는 따로 없어서**(`compute_user_daily_profit`) 두 화면
// 다 날짜별 값을 더할 생각을 안 했다. 그래서 오늘 연습분은 밝히고 어제 연습분은
// 밝히지 않는, 같은 화면 안에서 앞뒤가 다른 상태였다(§178).
//
// ★빼지 않고 갈라 적는다★ 타일의 숫자는 한 원도 바뀌지 않는다 — 위 두 벌과 같은
// 길이고 문구도 한 어휘다('… 실현손익 중 모의투자 청산 N건 · ±X원 포함').
//
// ★폰과 한 글자도 같아야 한다★ `scripts/check_qty_text_parity.py` 가 이 아래 두
// 선언을 폰 사본(`alpha-mobile/src/lib/realizedScope.ts`)과 대조한다.
export const WINDOW_PAPER_NOTE_HEAD = '실현손익 중 모의투자 청산'

/**
 * 「최근 30일 실현손익 중 모의투자 청산 12건 · +500,000원 포함」 한 줄.
 *
 * ★한 날이라도 «가르지 못했다» 면 아무 말도 안 한다★ 아는 날만 더해 적으면 실제보다
 * 적은 수를 «창 전체» 라고 부르게 된다(§178). 구버전 백엔드는 모든 날이 그 경우다.
 *
 * @param rows `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @returns 붙일 문구. 연습분이 0건이거나·못 갈랐거나·창이 비었으면 빈 문자열.
 *          ★N 은 `rows.length` 다★ 바로 위 타일이 그 수로 '최근 N일' 을 적으므로
 *          다른 수를 쓰면 한 칸과 그 아래 줄이 서로 다른 창을 말하게 된다.
 */
export function windowPaperNote(
  rows: readonly RealizedDayPaperLike[] | null | undefined,
): string {
  if (!Array.isArray(rows) || rows.length === 0) return ''
  let count = 0
  let amount = 0
  let amountKnown = true
  for (const r of rows) {
    const n = r ? r.paper_exit_count : undefined
    if (typeof n !== 'number' || !Number.isFinite(n)) return ''
    count += n
    const p = r.paper_profit
    if (typeof p === 'number' && Number.isFinite(p)) amount += p
    else if (n > 0) amountKnown = false
  }
  if (count <= 0) return ''
  const money = amountKnown
    ? ` · ${amount > 0 ? '+' : ''}${Math.round(amount).toLocaleString()}원`
    : ''
  return `최근 ${rows.length.toLocaleString()}일 ${WINDOW_PAPER_NOTE_HEAD} ${count.toLocaleString()}건${money} 포함`
}

// ── 「이번달 실현손익」 에 섞인 «연습으로 낸 돈» ──────────────────────────────
//
// ★근거(2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᶜ²)★ 앞 회차까지 갈라 밝힌 칸은 **오늘**
// (`todayPaperNote`)·**최근 N일**(`windowPaperNote`)·**전 기간 카드**
// (`lifetimeRealizedCard.lifetimePaperNote`) 셋이다. 그 사이에 낀 「이번달
// 실현손익」 만 `r.profit` 을 그대로 더해(`monthToDateRealized`) 연습분을 섞은
// 채였다 — 한 화면 안에서 위아래 칸은 갈라 말하는데 가운데 칸만 안 밝히는,
// 앞뒤가 다른 상태다(§178).
//
// ★타일이 숫자를 못 내는 갈래에는 한 글자도 안 붙인다★ 그 칸은 사유를 내는 갈래가
// 셋이다(1일 못 덮음 · 창이 통째로 지난달 · 날짜 못 읽음). 거기엔 «그중 얼마» 를
// 말할 숫자 자체가 없으므로 판정을 `monthToDateRealized` 한 곳에 맡긴다 — 타일이
// 수를 내면 붙고, 사유를 내면 안 붙는다. 두 판정이 갈라질 자리가 없다.
//
// ★빼지 않고 갈라 적는다★ 타일의 숫자는 한 원도 바뀌지 않는다 — 위 세 벌과 같은
// 길이고 문구도 한 어휘다('… 실현손익 중 모의투자 청산 N건 · ±X원 포함').
//
// ★폰과 한 글자도 같아야 한다★ `scripts/check_qty_text_parity.py` 가 이 아래 두
// 선언을 폰 사본(`alpha-mobile/src/lib/realizedScope.ts`)과 대조한다.
export const MONTH_PAPER_NOTE_HEAD = '이번달 실현손익 중 모의투자 청산'

/**
 * 「이번달 실현손익 중 모의투자 청산 3건 · +500,000원 포함」 한 줄.
 *
 * ★그 달 안의 한 날이라도 «가르지 못했다» 면 아무 말도 안 한다★ 아는 날만 더해
 * 적으면 실제보다 적은 수를 «이번달 전부» 라고 부르게 된다(§178). 구버전 백엔드는
 * 모든 날이 그 경우라 화면이 예전과 한 글자도 같다.
 *
 * ★세는 날은 타일이 더한 날과 같다★ 그 달 1일부터 창의 끝까지 — `monthToDateRealized`
 * 의 합산 조건과 같은 줄이라, 한 칸과 그 아래 줄이 다른 구간을 말할 수 없다.
 *
 * @param rows     `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @param todayKey 기기가 정한 오늘(KST) 'YYYY-MM-DD'.
 * @returns 붙일 문구. 타일이 숫자를 못 냈거나·연습분이 0건이거나·못 갈랐으면 빈 문자열.
 */
export function monthPaperNote(
  rows: readonly RealizedDayPaperLike[] | null | undefined,
  todayKey: string,
): string {
  if (!Array.isArray(rows) || rows.length === 0) return ''
  // 타일이 사유를 내는 갈래면 붙일 숫자가 없다 — 판정을 여기서 다시 하지 않는다.
  if (monthToDateRealized(rows, todayKey).amount === null) return ''
  const monthStart = monthStartKey(todayKey)
  if (!monthStart) return ''
  let count = 0
  let amount = 0
  let amountKnown = true
  for (const r of rows) {
    if (!r || !isIsoDay(r.date) || r.date < monthStart) continue
    const n = r.paper_exit_count
    if (typeof n !== 'number' || !Number.isFinite(n)) return ''
    count += n
    const p = r.paper_profit
    if (typeof p === 'number' && Number.isFinite(p)) amount += p
    else if (n > 0) amountKnown = false
  }
  if (count <= 0) return ''
  const money = amountKnown
    ? ` · ${amount > 0 ? '+' : ''}${Math.round(amount).toLocaleString()}원`
    : ''
  return `${MONTH_PAPER_NOTE_HEAD} ${count.toLocaleString()}건${money} 포함`
}

// ── 「최근 N일」·「이번달」 합계가 ⟪확정된 수인가⟫ ────────────────────────────
//
// ★근거(2026-10-08 · 조각 ᵈʳᵛ-ʷⁿᵘⁿᶜˢᵘᵐ)★ 바로 앞 회차(`dbda0ff2a`)가 이 상자의
// **오늘 한 칸**에 ⚠ 를 세웠다. 그런데 같은 상자의 「최근 N일」·「이번달」 두 칸은
// **같은 창의 같은 행들을 더한 수**인데 0글자였다 — 오늘 섞인 확정 전 청산은 밝히고
// 어제 섞인 것은 안 밝히는, 한 상자 안에서 앞뒤가 다른 상태다(§178).
//
// ★문장은 ⟪서버가 지은 것⟫ 을 그대로 쓴다 — 이 파일의 시험이 그것을 못질한다★
//   「화면이 문장을 짓지 않는다」 는 바로 위 `todayUnconfirmedNote` 가 고른 규약이고
//   `realizedProfitSummary.test.ts` 가 **주석을 걷어낸 코드에 그 문구가 0건** 임을
//   시험한다. 그래서 이 두 줄도 글자를 짓지 않는다 — 백엔드
//   (`profit_aggregator.compute_user_daily_profit`)가 창 합계·이번달 건수를 **제가
//   더해** `window_unconfirmed_notice`·`month_unconfirmed_notice` 로 지어 보낸다.
//   짓는 한 벌은 오늘 칸과 **같은 함수**(`portfolio_pnl_text.today_pnl_unconfirmed_note`)
//   라 위아래 두 줄이 같은 사실을 다른 꼴로 적을 자리가 없다(★새 어휘 0단어★).
// ★왜 ⟪레코드마다⟫ 같은 값이 실리는가★ 이 응답은 `List[ProfitRecord]` **평면
//   배열**이라 ⟪창 수준의 문장⟫ 을 실을 봉투가 없고, 봉투로 감싸면 **지금 고객
//   손에 깔려 있는** PC·폰(폰은 1.0.6 APK)이 수익현황을 통째로 못 읽는다 — 그건
//   고치는 것이 아니라 깨는 것이다. 그래서 창 수준의 문장을 **창의 모든 레코드에
//   같은 값으로** 싣는다(자리와 무관하게 읽을 수 있다 · 아래 함수는 먼저 만나는
//   한 칸을 쓴다).
//
// ★PC 와 폰이 한 글자도 같아야 한다★ `scripts/check_qty_text_parity.py` 가 아래
// 판정 둘을 폰 사본(`alpha-mobile/src/lib/realizedScope.ts`)과 대조한다.

/** 창 수준의 고지를 실은 일별 레코드. 구버전 백엔드는 두 칸이 다 없다. */
export interface RealizedWindowUnconfirmedLike {
  date: string
  window_unconfirmed_notice?: string | null
  month_unconfirmed_notice?: string | null
}

/**
 * 창(최근 N일) 합계에 섞인 ⟪확정 전 청산⟫ 을 밝히는 한 줄 — **서버가 지은 문장**.
 *
 * ★글머리 `⚠ ` 는 오늘 칸·전 기간 카드·폰·봇과 같다★ 새 어휘 0단어.
 *
 * @param rows `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @returns 0건·구버전 백엔드(칸 없음)·창이 비었으면 **빈 문자열**(§178).
 */
export function windowUnconfirmedNote(
  rows: readonly RealizedWindowUnconfirmedLike[] | null | undefined,
): string {
  if (!Array.isArray(rows)) return ''
  for (const r of rows) {
    const raw = r ? r.window_unconfirmed_notice : undefined
    const note = typeof raw === 'string' ? raw.trim() : ''
    if (note) return `⚠ ${note}`
  }
  return ''
}

/**
 * 이번달(그 달 1일 ~ 창의 끝) 합계에 섞인 ⟪확정 전 청산⟫ 한 줄 — **서버가 지은 문장**.
 *
 * ★타일이 숫자를 못 내는 갈래에는 한 글자도 안 붙인다★ 판정을 `monthToDateRealized`
 * 한 곳에 맡긴다 — `monthPaperNote` 와 같은 줄이라 두 판정이 갈라질 자리가 없다.
 *
 * @param rows     `GET /api/account/profit` 의 배열.
 * @param todayKey 기기가 정한 오늘(KST) 'YYYY-MM-DD'.
 */
export function monthUnconfirmedNote(
  rows: readonly RealizedWindowUnconfirmedLike[] | null | undefined,
  todayKey: string,
): string {
  if (!Array.isArray(rows) || rows.length === 0) return ''
  if (monthToDateRealized(rows, todayKey).amount === null) return ''
  for (const r of rows) {
    const raw = r ? r.month_unconfirmed_notice : undefined
    const note = typeof raw === 'string' ? raw.trim() : ''
    if (note) return `⚠ ${note}`
  }
  return ''
}

// ── 「수익추이」 **곡선** 에 섞인 «연습으로 낸 돈» ────────────────────────────
//
// ★근거(2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᵇ · 소스로 셌다)★ 앞 회차들이 갈라 밝힌 것은
// **숫자 칸들**뿐이다 — 오늘(`todayPaperNote`)·최근 N일(`windowPaperNote`)·이번달
// (`monthPaperNote`)·전 기간 카드(`lifetimePaperNote`). 그런데 [수익추이] 탭에서
// 고객이 실제로 오래 보는 것은 그 아래 **곡선**이고, 그 곡선은 백엔드 `cumulative`
// 를 그대로 그린다. `cumulative` 는 `profit` 의 창 안 누계이고 `profit` 은 연습분을
// **빼지 않은** 값이다(`profit_aggregator.compute_user_daily_profit:263` — 연습분은
// 빼지 않고 `paper_profit` 으로 갈라 적기만 한다). 즉 카드는 「이 합계에 연습 3건이
// 섞여 있다」고 말하는데 **바로 아래 곡선은 같은 연습분을 그려 넣고도 한 글자도 말을
// 안 했다**(§178). 범례도 「실현손익 (원)」 한 마디였다.
//
// ★막대를 쪼개지 않는다 — 말만 붙인다★ 선을 «실계좌만» 과 «연습 포함» 둘로 가르면
// `cumulative` 가 무엇의 누계인지부터 다시 정해야 한다(화면 모양을 정하는 일이라
// 사람이 정할 자리다 — BACKLOG 에 그대로 남겨 둔다). 이 한 벌은 **그리는 값을 한
// 점도 바꾸지 않고** 곡선 옆에 사실 한 줄을 세운다.
//
// ★판정이 카드와 다른 이유(일부러 다르다)★ 카드의 `windowPaperNote` 는 «그중 얼마»
// 라는 **수**를 말하므로 한 날이라도 못 갈랐으면 침묵한다. 이 줄은 수를 말하지 않고
// 「섞여 있다」는 **사실**만 말한다 — 아는 날 중 한 날이라도 연습 청산이 있으면 그
// 곡선이 연습분을 품고 있는 것은 **확실하다.** 그래서 못 가른 날이 섞여 있어도 이
// 줄은 선다(카드는 안 서는데 이 줄만 서는 날이 있을 수 있고, 그것이 맞다).
// 반대로 아는 날이 하나도 없으면(구버전 백엔드) 아무 말도 안 한다 — 모르는 것을
// 「포함」이라고도 「없음」이라고도 말하지 않는다.
export const TREND_PAPER_LEGEND_NOTE = '이 선에는 모의투자 청산이 포함되어 있습니다'

/**
 * 수익추이 곡선 옆에 세울 한 줄.
 *
 * @param rows `GET /api/account/profit` 의 배열(= 곡선이 그리는 바로 그 창).
 * @returns 연습 청산이 **확실히 섞인** 창이면 고정 문구, 아니면 빈 문자열.
 */
export function trendPaperLegend(
  rows: readonly RealizedDayPaperLike[] | null | undefined,
): string {
  if (!Array.isArray(rows)) return ''
  for (const r of rows) {
    const n = r ? r.paper_exit_count : undefined
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) return TREND_PAPER_LEGEND_NOTE
  }
  return ''
}

// ── 「수익추이」 **곡선** 이 품은 ⟪확정 전 청산⟫ ─────────────────────────────
//
// ★근거(2026-10-08 · 조각 ᵈʳᵛ-ᵗʳⁿᵈᵘⁿᶜ · 소스로 셌다)★ 앞 두 회차(`dbda0ff2a`·
// `f502c1c90`)가 [수익현황] 탭의 **숫자 칸 셋**(오늘·최근 N일·이번달)에 ⚠ 를 세웠다.
// 그런데 바로 옆 [수익추이] 탭의 **곡선**은 같은 응답의 `cumulative` 를 그리는데,
// `cumulative` 는 `profit` 의 창 안 누계이고 `profit` 은 확정 전 손익을 **빼지 않은**
// 값이다(`profit_aggregator.compute_user_daily_profit` — 빼지 않고 `unconfirmed_exits`
// 로 갈라 적기만 한다). 즉 바로 위 카드는 「이 수에 확인 중인 N건이 섞여 있다」고
// 말하는데 **그 아래 곡선은 같은 N건을 그려 넣고도 한 글자도 말하지 않았다**(§178).
// 범례에는 「실현손익 (원)」 과 연습분 한 줄(`trendPaperLegend`)뿐이었다.
//
// ★막대·선을 쪼개지 않는다 — 말만 붙인다★ 확정 전 손익을 빼고 그리는 것도 거짓이다
// (재폴링·대사가 진짜 체결가로 되쓰면 그 날의 높이가 바뀐다 — 그 사실을 말할 뿐이다).
// 그리는 값은 한 점도 바뀌지 않는다.
//
// ★판정이 카드와 다른 이유(일부러 다르다 — `trendPaperLegend` 와 같은 규약)★
// 카드의 `windowUnconfirmedNote` 는 ⟪몇 건⟫ 이라는 **수**를 말하므로 서버가 창
// 합계를 지어 보냈을 때만 선다. 이 줄은 수를 말하지 않고 「섞여 있다」는 **사실**만
// 말한다 — 아는 날 중 한 날이라도 확정 전 청산이 있으면 그 곡선이 그것을 품은 것은
// 확실하다. 반대로 아는 날이 하나도 없으면(구버전 백엔드) 아무 말도 안 한다 —
// 모르는 것을 「포함」이라고도 「없음」이라고도 말하지 않는다.
//
// ★왜 이 줄만 ⟪화면의 고정 문구⟫ 인가 — 서버 문장과 하는 말이 다르다★
// 서버가 짓는 한 벌(`portfolio_pnl_text.today_pnl_unconfirmed_note`)은 ⟪건수가 든
// 수⟫ 를 가리키는 문장이라 숫자 칸의 몫이고, 이 자리는 **선**을 가리킨다. 바로 위
// `TREND_PAPER_LEGEND_NOTE` 가 고른 그 꼴(「이 선에는 … 포함되어 있습니다」)을 그대로
// 쓴다 — ★새 꼴 0개★. 그래서 숫자 칸의 규약(「화면이 문장을 짓지 않는다」)을 깨지
// 않는다: 이 상수에는 그 문장의 글자가 한 조각도 없다(시험이 못질한다).

/** 확정 전 청산 **건수**를 실은 일별 레코드. 구버전 백엔드는 그 칸이 없다. */
export interface RealizedDayUnconfirmedCountLike {
  unconfirmed_exits?: number | null
}

export const TREND_UNCONFIRMED_LEGEND_NOTE =
  '이 선에는 체결 확인 중인 청산이 포함되어 있습니다'

/**
 * 수익추이 곡선 옆에 세울 한 줄 — ⟪확정 전 청산⟫ 편.
 *
 * @param rows `GET /api/account/profit` 의 배열(= 곡선이 그리는 바로 그 창).
 * @returns 확정 전 청산이 **확실히 섞인** 창이면 고정 문구, 아니면 빈 문자열.
 */
export function trendUnconfirmedLegend(
  rows: readonly RealizedDayUnconfirmedCountLike[] | null | undefined,
): string {
  if (!Array.isArray(rows)) return ''
  for (const r of rows) {
    const n = r ? r.unconfirmed_exits : undefined
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) return TREND_UNCONFIRMED_LEGEND_NOTE
  }
  return ''
}

// ── 이 창에 «청산이 있었는가» ────────────────────────────────────────────────
//
// ★근거(2026-09-18 · BACKLOG ᶜᵖⁿ-b⁵ᵃ¹ᵇ′ᵇ · 소스로 셌다)★ [수익추이] 탭은
// `rows.some(r => r.profit !== 0 || r.cumulative !== 0)` **금액 하나**로 빈 상태를
//갈랐다. 그런데 0 원은 실제로 난다 — 본전에 청산했거나(수수료 0 인 모의 체결),
// 백엔드의 `realized_pnl` 이 아직 NULL 이라 `float(None or 0.0)` 로 접힌 행이다.
// 그런 창에서 화면은 「이 집계 구간에는 청산이 없습니다」라고 **단정**했다.
//
// ★바로 옆 탭은 이미 건수로 세고 있었다★ 같은 응답·같은 창을 놓고
// [수익현황] 탭의 `windowPaperNote` 는 `paper_exit_count` 로 「최근 30일 실현손익 중
// 모의투자 청산 2건 · +0원 포함」 이라 적는데, [수익추이] 탭은 같은 순간
// 「청산이 없습니다」 라고 적었다 — 한 화면의 두 탭이 같은 응답을 놓고 서로
// 반대되는 말을 했다(§178).
//
// ★모르는 것을 «있다» 고도 «없다» 고도 하지 않는다★ 판정 순서가 그대로 그 규칙이다.
//  ① 건수를 아는 날이 하나라도 «0 보다 크면» → 청산이 있다(확실하다).
//  ② 구버전 백엔드는 `exit_count` 를 안 준다 — 그때도 `paper_exit_count` 만은 아는
//     경우가 있고, 그 값이 0 보다 크면 청산이 있었던 것도 확실하다(부분집합이다).
//  ③ 둘 다 모르면 **종전 판정(금액)으로 돌아간다** — 화면이 한 글자도 안 바뀐다.
// 금액이 0 이 아닌데 건수가 전부 0 인 조합은 나올 수 없지만, 나오더라도 ③ 이
// «있다» 로 답한다 — 곡선을 그리는 쪽이 「없다」고 단정하는 것보다 정직하다.

/** 빈 상태 판정에 쓰는 일별 레코드 — 건수와 금액 둘 다 선택적이다. */
export interface RealizedDayExitLike {
  exit_count?: number | null
  paper_exit_count?: number | null
  profit?: number | null
  cumulative?: number | null
}

/** 유한한 양수인가. `null`(못 갈랐다)·`undefined`(구버전) 은 «모른다» 다. */
function knownPositive(v: unknown): boolean {
  return typeof v === 'number' && Number.isFinite(v) && v > 0
}

/**
 * 받은 창 안에 청산이 **있었는가**.
 *
 * @param rows `GET /api/account/profit` 의 배열. 못 받았으면 `null`/`undefined`.
 * @returns `false` 면 화면이 빈 상태(전 기간 카드 또는 '아직 실현손익이 없습니다')를
 *          낸다. 받은 게 없으면 `false` — 없는 창을 두고 「있다」고 하지 않는다.
 */
export function windowHasExits(
  rows: readonly RealizedDayExitLike[] | null | undefined,
): boolean {
  if (!Array.isArray(rows)) return false
  for (const r of rows) {
    if (!r) continue
    if (knownPositive(r.exit_count)) return true
    if (knownPositive(r.paper_exit_count)) return true
  }
  // 건수를 한 날도 모르는 창 — 종전 그대로 금액으로 가른다.
  for (const r of rows) {
    if (!r) continue
    if (typeof r.profit === 'number' && Number.isFinite(r.profit) && r.profit !== 0) return true
    if (
      typeof r.cumulative === 'number' && Number.isFinite(r.cumulative) && r.cumulative !== 0
    ) return true
  }
  return false
}
