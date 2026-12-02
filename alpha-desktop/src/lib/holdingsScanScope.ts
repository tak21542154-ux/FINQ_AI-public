// 조건검색 '내 보유종목' 스캔 대상 — 모의투자 보유 + 실계좌(키움) 보유를 합친다.
//
// ★왜 합치는가★ 조건검색의 '내 보유종목'은 "지금 들고 있는 것 가운데 조건에
//   걸린 게 있나"(청산 판단)를 묻는 자리다. 그런데 여기까지는 모의투자 5자산군
//   보유만 셌다 — 정작 **실제 돈이 들어간 국내주식 보유**가 빠져 있어서,
//   실계좌로 거래하는 고객에게는 이 기능이 통째로 비어 있었다.
//
// ★합치되 섞지 않는다★ 숫자만 늘리면 고객은 모의 보유를 실계좌로 읽는다.
//   그래서 종목마다 **어느 계좌의 보유인지**(모의 / 실계좌 / 둘 다)를 함께
//   들고 다니다가 결과 행에 뱃지로 낸다. 같은 종목을 양쪽에서 들고 있으면
//   스캔은 한 번만 하되 뱃지는 '모의·실계좌' 가 된다.
//
// ★실계좌 보유는 추가 요청 없이 이미 스토어에 있다★ 키움 브리지 `/balance`
//   폴링이 `useAppStore.positions` 를 채운다(`useBridgePortfolio`). 브리지가
//   연결돼 있지 않으면 빈 배열이므로 **없는 보유를 지어내지 않는다**(§178).
import type { HoldingSymbol } from '../components/condition/conditionApi'
import type { Position } from '../types'
import { normalizeAccountNo, type BridgeServerKind } from './bridgeBalance'
import {
  balanceUnloadedActionNote, balanceUnloadedNote, MARKET_CLOSED_ACTION,
  type BalanceUnloadedReason,
} from './balanceSummaryState'
import { hhmm } from './dataFreshness'

/** 이 종목을 어느 계좌에서 들고 있나. */
export type HoldingSource = 'paper' | 'live' | 'both'

export const HOLDING_SOURCE_LABEL: Record<HoldingSource, string> = {
  paper: '모의',
  live: '실계좌',
  both: '모의·실계좌',
}

export interface ScanHolding {
  code: string
  name: string
  source: HoldingSource
}

/** 훑을 수 없는 실계좌 보유 — 빼지 않고 사유와 함께 낸다(§178). */
export interface LiveUnsupported {
  code: string
  name: string
  reason: string
}

export interface MergedHoldings {
  /** 스캔 요청에 실어 보낼 종목(코드 중복 없음). */
  symbols: ScanHolding[]
  /** 결과 행 뱃지용 — 코드 → 보유처. */
  sourceByCode: Record<string, HoldingSource>
  /** 훑을 수 있는 모의 보유 수(합치기 전 원본 수). */
  paperCount: number
  /** 훑을 수 있는 실계좌 보유 수(합치기 전 원본 수). */
  liveCount: number
  liveUnsupported: LiveUnsupported[]
}

// 키움 실계좌 보유 중 조건검색이 훑을 수 있는 것은 **국내주식 6자리 코드**뿐이다.
// 선물·옵션 종목코드(예: 101S3000)는 일봉 소스가 없어 보내면 '데이터 부족'으로
// 조용히 빠진다 — 보내지 말고 사유를 말한다.
const DOMESTIC_STOCK_CODE = /^\d{6}$/

/**
 * 모의 보유 + 실계좌 보유를 하나의 스캔 대상으로 합친다.
 *
 * @param paper  `/api/paper-trading/holdings-symbols` 의 `symbols`(이미 훑을 수 있는 것만).
 * @param live   `useAppStore.positions` — 키움 브리지 보유. 브리지 미연결이면 빈 배열.
 * @param nameOf 코드로 종목명을 찾는 함수(모의 보유는 코드만 오므로 필요).
 */
export function mergeHoldingScope(
  paper: HoldingSymbol[],
  live: Position[],
  nameOf: (code: string) => string,
): MergedHoldings {
  const symbols: ScanHolding[] = []
  const indexByCode = new Map<string, number>()
  const liveUnsupported: LiveUnsupported[] = []

  for (const h of paper) {
    if (indexByCode.has(h.code)) continue
    indexByCode.set(h.code, symbols.length)
    symbols.push({ code: h.code, name: nameOf(h.code), source: 'paper' })
  }
  const paperCount = symbols.length

  let liveCount = 0
  for (const p of live) {
    // 수량 0 은 보유가 아니다(청산된 종목이 잔고에 0으로 남아 오는 경우가 있다).
    if (!p.code || p.quantity === 0) continue
    if (!DOMESTIC_STOCK_CODE.test(p.code)) {
      liveUnsupported.push({
        code: p.code,
        name: p.name || p.code,
        reason: '국내주식 종목코드가 아니어서 조건검색 일봉 소스가 없습니다',
      })
      continue
    }
    liveCount += 1
    const at = indexByCode.get(p.code)
    if (at != null) {
      // 양쪽에서 들고 있는 종목 — 스캔은 한 번, 뱃지는 '모의·실계좌'.
      symbols[at].source = 'both'
      // 종목명은 증권사가 주는 실명을 우선한다(모의 쪽은 코드표 조회라 없을 수 있다).
      if (p.name) symbols[at].name = p.name
      continue
    }
    indexByCode.set(p.code, symbols.length)
    symbols.push({ code: p.code, name: p.name || nameOf(p.code), source: 'live' })
  }

  const sourceByCode: Record<string, HoldingSource> = {}
  for (const s of symbols) sourceByCode[s.code] = s.source

  return { symbols, sourceByCode, paperCount, liveCount, liveUnsupported }
}

/**
 * 칩 아래 안내 문구 — 무엇을 몇 개 훑는지 계좌별로 나눠 말한다.
 *
 * @param kind 브리지가 로그인해 있는 서버(`store.bridgeServerKind`). 생략하면
 *   종전대로 「실계좌」다 — 모르는 것과 실서버를 가르는 것은 아래
 *   `liveHoldingSourceWord` 의 몫이다(§178).
 */
export function holdingScopeBreakdown(m: MergedHoldings, kind: BridgeServerKind = null): string {
  const parts: string[] = []
  if (m.paperCount > 0) parts.push(`모의 ${m.paperCount}종목`)
  if (m.liveCount > 0) parts.push(`${liveHoldingSourceWord(kind)} ${m.liveCount}종목`)
  return parts.join(' · ')
}

// ── 모의 보유를 못 읽고 실계좌만 훑은 스캔 ───────────────────────────────────
//
// ★왜 결과칸에 남기나★ 이 갈래는 «실패» 가 아니라 «덜 훑었다» 라서 결과 표가
//   그대로 선다. 종전엔 토스트 한 번뿐이라 몇 초 뒤 사라졌고, 남은 화면은
//   「보유종목을 훑었는데 이만큼 걸렸다」로만 읽혔다. 모의 보유는 조건에 안 걸린
//   것이 아니라 **처음부터 대상에서 빠진 것**이다 — 그 차이를 적는다(§178).

/** 모의 보유가 이번 스캔에서 빠진 사실 — 결과칸 고지 한 덩이. */
export interface PaperHoldingsGap {
  title: string
  detail: string
}

/**
 * @param reason    모의 보유를 못 읽은 사유(서버·네트워크 문장 그대로 / 로그인 없음).
 * @param liveCount 그 대신 훑은 실계좌 보유 수.
 */
export function paperHoldingsGapNotice(reason: string, liveCount: number): PaperHoldingsGap {
  const why = reason.trim()
  // ★수를 지어내지 않는다★ 실계좌 보유 수를 모르는(0) 자리에서 「N종목만 훑었다」고
  //   적으면 없는 근거가 된다. 그때는 무엇이 빠졌는지만 말한다.
  const scanned = liveCount > 0
    ? `실계좌 보유 ${liveCount}종목만 훑었습니다.`
    : '실계좌 보유만 훑었습니다.'
  return {
    title: '모의투자 보유가 이번 스캔에서 빠졌습니다',
    detail: `${scanned} 모의 보유는 조건에 안 걸린 것이 아니라 처음부터 훑지 못했습니다`
      + (why ? ` — ${why}` : '.'),
  }
}

// ── 모의·실계좌 **양쪽** 을 못 읽어 스캔 자체를 못 돌린 회 ──────────────────
//
// ★종전엔 아는 사유를 버리고 「로그인 상태를 확인해 주세요」라고 단정했다★
//   `reloadHoldings()` 는 실패를 `{ ok:false, reason }` 으로 돌려주고 그 `reason` 은
//   `apiErrorText` 가 만든 문장이다(서버가 준 사유 · 「서버에 연결하지 못했습니다 …」 ·
//   「알 수 없는 오류 (500)」 · 로그인 없음). 그런데 이 갈래만 그 값을 **안 쓰고**
//   원인을 골라 단정해서, 백엔드가 500 이거나 서버가 내려간 날에도 고객은
//   **멀쩡한 세션을 로그아웃했다 다시 들어오기**를 반복했다(§178).
//
// ★새 어휘를 짓지 않는다★ 바로 위 `paperHoldingsGapNotice` 와 아래 같은 화면의
//   형제 갈래(「모의투자 보유가 없고, 실계좌 보유는 읽지 못해 이번 스캔을 실행하지
//   않았습니다 — …」)가 이미 쓰는 그 꼴(` — <사유>`)을 그대로 쓴다.

/**
 * @param paperReason 모의 보유를 못 읽은 사유(`reloadHoldings().reason`).
 *   빈 문자열이면 사유를 **지어내지 않고** 못 읽었다는 사실만 적는다.
 * @param liveUnread  실계좌 보유도 못 읽고 있으면 그 사유(`liveHoldingsUnreadReason`).
 */
export function bothHoldingsUnreadScanFail(paperReason: string, liveUnread: string | null): string {
  const why = paperReason.trim()
  const head = '보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다'
    + (why ? ` — ${why}` : '.')
  const live = liveUnread?.trim()
  return head + (live ? ` 실계좌 보유도 읽지 못했습니다 — ${live}` : '')
}

// ── 실계좌 보유를 못 읽고 모의만 훑은 스캔 ───────────────────────────────────
//
// ★위 모의 갈래의 반대쪽이다★ `mergeHoldingScope` 는 실계좌 보유를 `positions`
//   에서 읽는데, 브리지가 안 떠 있거나 키움에 로그인 전이거나 잔고 응답이 아직
//   안 온 회에도 그 값은 **빈 배열**이다. 그래서 「실계좌 보유 0종목」과
//   「실계좌 보유를 못 읽음」이 화면에서 한 글자도 구분되지 않았다 — 실계좌로
//   거래하는 고객은 자기 보유가 **조건에 안 걸린 것**으로 읽는다(§178).
//
// ★사정은 이미 스토어에 있다★ `useBridgePortfolio` 가 매 회 `balanceUnloadedReason`
//   에 갈래를 적어 둔다. 새 요청 0건 — 잔고 탭이 쓰는 그 값을 그대로 읽는다.
//   문장도 새로 짓지 않는다(`balanceUnloadedNote`) — 같은 원인이면 어디서나
//   같은 말을 해야 한다.

export interface LiveHoldingsReadInput {
  /**
   * 키움 실계좌 인스턴스가 등록돼 있는가.
   * ★없으면 아무 말도 하지 않는다★ 코인만 쓰는 고객에게 브리지가 안 떠 있다는
   * 말은 뜻이 없다 — 그 고객은 실계좌 보유가 애초에 없다.
   */
  hasLiveStockAccount: boolean
  /** `useAppStore.balanceUnloadedReason` — 브리지가 잔고를 못 준 사정. */
  reason: BalanceUnloadedReason | null
  /** `useAppStore.positionsLoaded` — 보유목록을 한 번이라도 받은 적이 있는가. */
  positionsLoaded: boolean
}

/**
 * 실계좌 보유를 지금 못 읽고 있으면 **그 사유 한 줄**, 읽고 있으면 `null`.
 *
 * ★`deposit_missing` 은 못 읽은 것이 아니다★ 그 갈래는 보유목록은 왔고 예수금
 *   칸만 빠진 회다(`balanceSummaryState` 주석). 보유는 읽었으므로 여기서는 침묵한다.
 * ★사정을 모르는데 이미 한 번 읽었으면 침묵한다★ `reason === null` 은 「사정 모름」
 *   이라 그것만으로 못 읽었다고 단정할 수 없다 — 한 번도 못 받았을 때만 말한다.
 */
export function liveHoldingsUnreadReason(input: LiveHoldingsReadInput): string | null {
  if (!input.hasLiveStockAccount) return null
  if (input.reason === 'deposit_missing') return null
  if (input.reason === null && input.positionsLoaded) return null
  return balanceUnloadedNote(input.reason)
}

/**
 * 실계좌 보유가 이번 스캔에서 빠진 사실 — 결과칸 고지 한 덩이.
 * 모의 갈래(`paperHoldingsGapNotice`)와 **같은 꼴**로 적는다.
 *
 * @param why         `liveHoldingsUnreadReason` 이 낸 사유 문장.
 * @param paperCount  그 대신 훑은 모의 보유 수.
 */
export function liveHoldingsGapNotice(why: string, paperCount: number): PaperHoldingsGap {
  const reason = why.trim()
  // ★수를 지어내지 않는다★ 모의 보유 수를 모르는(0) 자리에서 「N종목만 훑었다」고
  //   적으면 없는 근거가 된다.
  const scanned = paperCount > 0
    ? `모의투자 보유 ${paperCount}종목만 훑었습니다.`
    : '모의투자 보유만 훑었습니다.'
  return {
    title: '실계좌 보유가 이번 스캔에서 빠졌습니다',
    detail: `${scanned} 실계좌 보유는 조건에 안 걸린 것이 아니라 처음부터 훑지 못했습니다`
      + (reason ? ` — ${reason}` : '.'),
  }
}

// ── 실계좌 보유를 «한 번 읽어 둔 뒤» 잔고가 끊긴 회 ──────────────────────────
//
// ★바로 위 갈래와 다른 자리다★ 저쪽은 훑을 실계좌 보유가 **하나도 없는** 회다.
//   여기는 `positions` 에 **마지막으로 받은 보유가 그대로 남아 있는** 회다 —
//   `useBridgePortfolio` 는 `parsed.positions !== null` 일 때만 `setPositions` 를
//   부르므로(브리지 다운·미로그인·응답 없음 회에는 안 부른다) 스토어의 보유는
//   지워지지 않고, `mergeHoldingScope` 는 그 옛 보유를 그대로 스캔에 실어 보낸다.
//
// ★그래서 종전 문장이 두 번 거짓이었다(§178)★ 「실계좌 보유가 이번 스캔에서
//   빠졌습니다 · 모의투자 보유 N종목만 훑었습니다」 — 빠지지 않았고, 모의만 훑지도
//   않았다. 실제로 훑었으되 **그 보유가 지금 것이 아닐 뿐**이다. 잔고 탭이 같은
//   데이터를 두고 「읽었다」고 말하는 것(`balanceSummaryState` 는 `positionCount > 0`
//   이면 ready 다)과도 어긋나 있었다 — 한 화면에서 두 말이 갈렸다.
//
// ★그래서 예수금 쪽과 **같은 규칙**을 쓴다★ 값(=훑은 결과)은 지우지 않고
//   «언제 기준인지» 를 함께 말한다(`depositCarriedOverNote`). 시각 표기도 그 한 벌
//   (`dataFreshness.hhmm`)이고, 조치 문구도 새로 짓지 않고 잔고 탭이 쓰는 뒤 토막
//   (`balanceUnloadedActionNote`)을 그대로 받는다 — 앞 토막(「잔고를 아직 읽지
//   못했습니다」)까지 붙이면 이 자리에서는 같은 말이 두 번 나온다.

/**
 * 훑을 실계좌 보유가 남아 있는가로 갈린다. `'ok'` 는 **지금** 읽고 있는 회다.
 *
 * `'closed'` 는 폴링은 멀쩡한데 **브리지가 장 마감이라 증권사에 묻기를 멈춘** 회다
 * (조각 ⓐ-3…⁵ᵉ′¹ᵃ²²²²¹ᵃ). 아래 `liveHoldingsScanState` 주석이 근거를 적는다.
 */
export type LiveHoldingsScanState = 'ok' | 'unread' | 'stale' | 'closed'

/**
 * @param why          `liveHoldingsUnreadReason` 의 결과(null 이면 잔고를 받고 있다).
 * @param liveCount    이번 스캔에 실제로 실린 실계좌 보유 수.
 * @param marketClosed 브리지가 밝힌 장 마감 여부. ★`false` 로 채워 넘기지 마라★
 *                     표식을 안 싣는 옛 브리지는 `null` 이고, `false` 로 바꾸면
 *                     「장중이다」라고 단정하는 것이 된다
 *                     (`balanceFreshnessState` 와 같은 규칙).
 *
 * ★마감 갈래는 `stale` 과 다른 자리다★ `stale` 은 잔고를 **못 읽는** 회다(브리지 다운·
 *   미로그인). 여기는 `/balance` 가 매초 `ok:True` 로 답하고 `setPositions` 도 매초
 *   도는데, 브리지가 마감 신호를 받고 `opw00018` 을 단락시켜 **캐시를 그대로 주는**
 *   회다(`bridge_server.py:615`). 그래서 `balanceUnloadedReason` 은 `null` 이고
 *   (`positions !== null` 이라 `deposit_missing` 도 아니다) 여기까지는 `'ok'` 로 떨어져
 *   **화면이 아무 말도 하지 않았다** — 장중 마지막으로 읽은 보유를 훑고서 「지금 들고
 *   있는 N종목만 훑습니다」라고만 했다(§178).
 *
 * ★훑을 실계좌 보유가 없으면 마감을 말하지 않는다★ `liveCount === 0` 이고 사유도
 *   없다면 그것은 **정말로 실계좌 보유가 0** 이라는 뜻이다 — 마감이라고 해서 없는
 *   보유가 생기지는 않는다.
 */
export function liveHoldingsScanState(
  why: string | null,
  liveCount: number,
  marketClosed: boolean | null = null,
): LiveHoldingsScanState {
  if (why === null) return marketClosed === true && liveCount > 0 ? 'closed' : 'ok'
  return liveCount > 0 ? 'stale' : 'unread'
}

// ── 장이 마감되어 브리지가 증권사에 묻기를 멈춘 회 ──────────────────────────
//
// ★시각을 말하지 않는다(§178)★ 이 회에도 `/balance` 는 매초 `ok:True` 로 답하므로
//   `setPositions` 가 매초 돌고 `positionsUpdatedAt` 은 **지금으로 갱신된다** — 그 시각을
//   찍으면 「방금 읽은 보유」라는 거짓이 된다(`depositMarketClosedNote` 와 같은 이유).
//   그래서 위 `stale` 갈래(`staleWhen`)를 여기에 재활용하지 않는다.
// ★어휘를 새로 짓지 않는다★ 조치 문구는 잔고 탭이 쓰는 한 벌(`MARKET_CLOSED_ACTION`)을
//   그대로 받는다 — 같은 화면의 두 자리가 같은 사정을 다른 말로 하면 어느 쪽이 지금
//   사정인지 흐려진다.
// ★「이 결과가 틀렸다」로 넓히지 않는다★ 마감 뒤에 사고판 것이 없으면 결과는 그대로
//   옳다. 무엇이 반영되지 않았을 수 있는지만 적는다.

/** 마감 뒤 옛 보유로 훑었다는 사실 — 결과칸 고지 한 덩이. 다른 갈래와 **같은 꼴**이다. */
export function liveHoldingsClosedNotice(liveCount: number): PaperHoldingsGap {
  return {
    title: '실계좌 보유는 장중 마지막으로 읽은 것입니다',
    detail:
      `장이 마감되어 이번 스캔이 훑은 실계좌 보유 ${liveCount}종목은 장중 마지막으로 읽은`
      + ' 것입니다 — 그 뒤로 증권사에 다시 묻지 않아, 시간외거래나 다른 경로(HTS·MTS)에서'
      + ` 사고판 것은 이 결과에 반영되지 않았습니다. ${MARKET_CLOSED_ACTION}`,
  }
}

/** 같은 사정을 **스캔 전** 칩 아래 한 줄로. 결과칸 문장을 되풀이하지 않고 짧게 적는다. */
export function liveHoldingsClosedScopeNote(liveCount: number): string {
  return (
    `장이 마감되어 실계좌 보유 ${liveCount}종목은 장중 마지막으로 읽은 것입니다`
    + ` — 그 뒤로 증권사에 다시 묻지 않았습니다. ${MARKET_CLOSED_ACTION}`
  )
}

/** ★시각을 지어내지 않는다★ 모르면 시각 없이 「마지막으로 읽은」이라고만 한다. */
function staleWhen(updatedAt: number | null): string {
  return updatedAt === null ? '마지막으로 읽은' : `${hhmm(updatedAt)} 기준`
}

/**
 * 옛 보유로 훑었다는 사실 — 결과칸 고지 한 덩이. 모의 갈래와 **같은 꼴**이다.
 *
 * ★「주문이 막혔다」로 넓히지 않는다★ 우리가 아는 것은 잔고를 다시 못 읽는다는
 *   것뿐이다. ★「이 결과가 틀렸다」고도 하지 않는다★ 그 사이 매매가 없었으면
 *   결과는 그대로 옳다 — 무엇이 반영되지 않았는지만 적는다.
 */
export function liveHoldingsStaleNotice(
  reason: BalanceUnloadedReason | null,
  liveCount: number,
  updatedAt: number | null,
): PaperHoldingsGap {
  return {
    title: '실계좌 보유는 지금 시점의 보유가 아닙니다',
    detail:
      `이번 스캔이 훑은 실계좌 보유 ${liveCount}종목은 ${staleWhen(updatedAt)} 것입니다`
      + ' — 그 뒤로 증권사 잔고를 다시 읽지 못해, 그동안 사고팔았다면 이 결과에 반영되지'
      + ` 않았습니다. ${balanceUnloadedActionNote(reason)}`,
  }
}

/** 같은 사정을 **스캔 전** 칩 아래 한 줄로. 결과칸 문장을 되풀이하지 않고 짧게 적는다. */
export function liveHoldingsStaleScopeNote(
  reason: BalanceUnloadedReason | null,
  liveCount: number,
  updatedAt: number | null,
): string {
  return (
    `실계좌 보유 ${liveCount}종목은 ${staleWhen(updatedAt)} 것입니다`
    + ` — 그 뒤로 증권사 잔고를 다시 읽지 못했습니다. ${balanceUnloadedActionNote(reason)}`
  )
}

// ── 브리지가 «모의투자 서버» 에 로그인해 있는 회 ─────────────────────────────
//
// ★실측(조각 ᵃ²′, 2026-09-09)★ 폰 쪽 ᵃ² 는 「서버가 묻지도 않은 실계좌를 보유 없음
//   이라 말한다」였다. PC 는 실계좌 보유를 서버가 아니라 **키움 브리지에서 직접**
//   받으므로 그 규칙이 그대로 닿지 않는다 — 대신 PC 에만 있는 구멍이 하나 있었다.
//
//   `mergeHoldingScope` 가 `positions` 를 담는 칸 이름은 `live` 고, 화면은 그것을
//   **「실계좌」** 라고 부른다(뱃지·칩 아래 「실계좌 N종목」). 그런데 그 `positions`
//   는 브리지가 **지금 로그인해 있는 서버**의 잔고다 — 키움 **모의투자 서버**에
//   로그인해 있으면 그 보유는 실계좌 보유가 아니다. 브리지는 로그인 때 그 서버
//   종류를 읽어 `/balance` 에 실어 보내고(`server_kind`), 스토어도 이미 들고 있다
//   (`bridgeServerKind`). 「잔고」·「체결」·「미체결」 표는 그 값으로 이미 갈라 말한다
//   (`bridgeServerKindNote`). **조건검색만 그 값을 한 번도 읽지 않았다**(grep 0건) —
//   그래서 모의투자 보유에 빨간 「실계좌」 뱃지를 달고 있었다(§178).
//
// ★모르면 종전 그대로다★ `null`(옛 브리지·키움 원문이 빈 문자열)이면 한 글자도
//   바꾸지 않는다. 「실서버다」와 「못 읽었다」가 같은 값이라, 모른다고 해서 모의라고
//   부르면 이번엔 실계좌를 모의로 읽게 만든다.
// ★어휘를 새로 짓지 않는다★ 「지금/마지막으로 확인했을 때」의 갈림은 잔고 탭이 쓰는
//   그 판정(`bridgeLinkLost`)을 그대로 받는다 — 브리지가 끊기면 이 값도 «지금» 이 아니다.


/**
 * 브리지에서 온 보유를 화면에서 **뭐라고 부를지**.
 * `'mock'` 일 때만 바뀐다 — `'real'`·`null` 은 종전과 같은 「실계좌」다.
 */
export function liveHoldingSourceWord(kind: BridgeServerKind): string {
  return kind === 'mock' ? '키움 모의투자' : '실계좌'
}

/** 결과 행 뱃지 글자. `HOLDING_SOURCE_LABEL` 은 `'real'`·`null` 갈래 그대로다. */
export function holdingSourceLabel(source: HoldingSource, kind: BridgeServerKind): string {
  if (kind !== 'mock') return HOLDING_SOURCE_LABEL[source]
  if (source === 'paper') return HOLDING_SOURCE_LABEL.paper
  return source === 'both' ? '모의·키움모의' : '키움 모의'
}

/**
 * 뱃지 색을 실계좌(빨강)로 줄 근거가 있는가.
 * ★모의투자 보유에 빨간 뱃지를 달면 글자를 안 읽는 고객은 실거래로 본다★
 */
export function isLiveMoneyBadge(source: HoldingSource, kind: BridgeServerKind): boolean {
  return source !== 'paper' && kind !== 'mock'
}

/** 브리지가 모의투자 서버에 로그인해 있어 말해야 하는 회인가. */
export function bridgeMockHoldings(kind: BridgeServerKind, liveCount: number): boolean {
  // ★훑은 것이 없으면 말하지 않는다★ 이 고지는 「이번에 훑은 그 보유」에 대한 말이다.
  return kind === 'mock' && liveCount > 0
}

const MOCK_TITLE = '이 보유는 실계좌가 아니라 키움 모의투자 계좌의 것입니다'

/** 스캔 전 칩 아래 한 줄. */
export function bridgeMockScopeNote(liveCount: number, stale: boolean): string {
  return (
    (stale
      ? '마지막으로 확인했을 때 브리지는 키움 모의투자 서버에 로그인해 있었습니다'
      : '지금 브리지는 키움 모의투자 서버에 로그인해 있습니다')
    + ` — 여기서 훑는 ${liveCount}종목은 실계좌 보유가 아닙니다.`
    + (stale ? ' 지금은 브리지에 닿지 못해 서버가 바뀌었는지 알 수 없습니다.' : '')
  )
}

/** 같은 사정을 결과칸 고지 한 덩이로. 다른 갈래와 **같은 꼴**이다. */
export function bridgeMockScanNotice(liveCount: number, stale: boolean): PaperHoldingsGap {
  return {
    title: MOCK_TITLE,
    detail:
      `이번 스캔이 「실계좌」로 센 ${liveCount}종목은 브리지가 `
      + (stale ? '마지막으로 로그인해 있던 ' : '로그인해 있는 ')
      + '키움 모의투자 서버의 보유입니다 — 실제 돈이 들어간 보유가 아닙니다.'
      + (stale ? ' 지금은 브리지에 닿지 못해 서버가 바뀌었는지 알 수 없습니다.' : ''),
  }
}

// ── 키움 계좌를 «둘 이상» 들고 있는 회 ────────────────────────────────────────
//
// ★실측(조각 ᵃ²′², 2026-09-09)★ 브리지는 로그인한 키움 아이디에 딸린 계좌를 전부
//   읽어 두고(`GetLoginInfo("ACCNO")` → `accounts`), 그 중 **한 계좌만** 골라
//   쓴다(`bridge_server.py:334` — `PREFERRED_ACCOUNT` 가 있으면 그것, 없으면
//   `accounts[0]`). `/balance` 가 주는 보유는 그 한 계좌의 것이고, `positions` 도
//   그래서 한 계좌 몫이다.
//
//   그런데 조건검색 「내 보유종목」은 그것을 **「지금 들고 있는 N종목」** 이라 부르고
//   훑는다. 계좌를 둘 이상 들고 있는 고객은 나머지 계좌 보유가 **조용히 빠진 채**
//   「보유는 다 훑었다」로 읽는다 — 청산 판단을 하는 자리에서 안 걸렸다는 말이
//   「없다」가 아니라 「안 봤다」인 것이다(§178). 화면에 그 근거가 0건이었다.
//
// ★브리지 코드는 0줄 바꾸지 않는다★ 목록은 `/health` 가 이미 싣고 있다
//   (`bridge_server.py:1062`) — 고객 PC 에 이미 깔린 브리지가 그대로 답한다.
// ★모르면 아무 말도 하지 않는다★ 목록을 못 읽었거나(`null`) 로그인한 계좌번호를
//   모르면 종전 그대로다. 「하나뿐이다」와 「못 읽었다」는 다른 말이다.
// ★끊긴 회는 「지금」이라 단언하지 않는다★ 갈림은 다른 고지와 같은 `bridgeLinkLost`
//   판정을 그대로 받는다.

/**
 * 브리지가 로그인한 계좌 말고 **이번 스캔에서 빠진 키움 계좌가 몇 개인가**.
 * 모르면 0 — 화면은 0 일 때 한 글자도 바꾸지 않는다.
 */
export function unscannedKiwoomAccounts(
  accounts: string[] | null,
  accountNo: string | null,
): number {
  if (!accounts || accounts.length === 0) return 0
  const current = normalizeAccountNo(accountNo)
  if (current === null) return 0
  // 같은 계좌가 원문/하이픈 표기로 두 번 실릴 수 있다 — 번호로 셈해 중복을 지운다.
  const others = new Set<string>()
  for (const a of accounts) {
    const n = normalizeAccountNo(a)
    if (n !== null && n !== current) others.add(n)
  }
  return others.size
}

/** 이 고지를 말해야 하는 회인가. */
export function bridgeOtherAccountHoldings(
  accounts: string[] | null,
  accountNo: string | null,
): boolean {
  return unscannedKiwoomAccounts(accounts, accountNo) > 0
}

const OTHER_ACCOUNT_TITLE = '이 스캔은 키움 계좌 하나만 훑었습니다'

/** 스캔 전 칩 아래 한 줄. */
export function bridgeOtherAccountScopeNote(
  others: number,
  accountNo: string | null,
  stale: boolean,
): string {
  const no = normalizeAccountNo(accountNo)
  return (
    `키움 계좌가 ${others + 1}개인데 브리지는 ${stale ? '마지막으로 확인했을 때 ' : ''}`
    + `${no ? `${no} ` : ''}한 계좌에만 로그인해 있습니다`
    + ` — 나머지 ${others}개 계좌 보유는 여기서 훑지 않습니다.`
  )
}

/** 같은 사정을 결과칸 고지 한 덩이로. 다른 갈래와 **같은 꼴**이다. */
export function bridgeOtherAccountScanNotice(
  others: number,
  accountNo: string | null,
  stale: boolean,
): PaperHoldingsGap {
  const no = normalizeAccountNo(accountNo)
  return {
    title: OTHER_ACCOUNT_TITLE,
    detail:
      `브리지가 ${stale ? '마지막으로 ' : ''}로그인해 있는 `
      + `${no ? `${no} ` : ''}계좌의 보유만 훑었습니다`
      + ` — 나머지 ${others}개 키움 계좌의 보유는 이 결과에 없습니다.`
      + ' 조건에 걸리지 않았다는 뜻이 아니라, 아예 보지 않았다는 뜻입니다.'
      + ' 그 계좌를 훑으려면 브리지를 그 계좌로 로그인한 뒤 다시 스캔해 주세요.',
  }
}

// ── PC 가 «보유를 읽을 길 자체가 없는» 실계좌 ────────────────────────────────
//
// ★재 본 것(2026-09-20 · `git grep` · 추측 0건)★ 이 화면의 보유는 두 군데서만 온다 —
//   모의는 `GET /api/paper-trading/holdings-symbols`(모의투자 전용 경로다), 실계좌는
//   `useAppStore.positions`. 그런데 그 `positions` 를 채우는 `setPositions` 는 전 소스에
//   **호출부가 한 곳**(`hooks/useBridgePortfolio.ts`)이고, 그것은 고객 PC 의 **키움 HTS
//   브리지**다. 즉 키움이 아닌 실계좌(한국투자·LS·업비트·빗썸·바이낸스…)의 보유는
//   이 화면에 **들어올 길이 0개**다.
//
// ★그래서 무엇이 거짓이었나★ 위 `liveHoldingsUnreadReason` 는 그 사정을
//   **키움 실계좌를 가진 고객에게만** 말한다(`brokerType === 'kiwoom' && !isMock`).
//   키움 계좌가 없는 고객 — 예컨대 한국투자 실계좌 하나로 쓰는 고객 — 에게는
//   그 줄이 `null` 이라, 화면이 「모의투자·실계좌 모두 보유종목이 없습니다」라고
//   **단언**했다. 그 계좌에 보유가 있는지 없는지 우리는 물어본 적이 없다(§178).
//
// ★넓혀 말하지 않는다★ 아는 것은 「이 화면이 그 계좌를 읽지 못한다」는 것뿐이다.
//   「보유가 빠졌다」가 아니라 「알 수 없다」다.
//
// ★키움 실계좌는 여기서 세지 않는다★ 그쪽은 이미 두 줄이 말한다
//   (`liveHoldingsUnreadReason` · `bridgeOtherAccountScopeNote`). 두 벌로 말하면
//   같은 계좌가 두 줄에 실린다.

/** 이 판정이 인스턴스에서 읽는 칸만. `TradingInstance` 가 이 모양을 만족한다. */
export interface ScanInstanceBroker {
  id: string
  name?: string | null
  brokerType?: string | null
  brokerName?: string | null
  isMock?: boolean | null
}

export interface UnreadLiveAccount {
  id: string
  /** 이름이 비어 있으면 지어내지 않고 증권사 이름·계좌 번호로 부른다. */
  name: string
}

/**
 * 이 화면이 보유를 **읽을 수 없는** 실계좌 인스턴스.
 *
 * @param instances 계좌 목록. **아직 못 읽었으면 `null`** 을 넘긴다 — 그때는 빈
 *                  배열이다(모르는 것을 말하지 않는다, §178).
 */
export function unreadLiveAccounts(
  instances: ScanInstanceBroker[] | null | undefined,
): UnreadLiveAccount[] {
  if (!instances) return []
  const out: UnreadLiveAccount[] = []
  for (const inst of instances) {
    // 실계좌라고 **밝혀진** 것만. `null`/`undefined` 는 모르는 것이다 —
    // 실계좌라고 단정하면 모의 계좌만 쓰는 고객에게 없는 걱정을 만든다.
    if (inst.isMock !== false) continue
    // 키움은 브리지가 읽는다(못 읽는 회는 다른 줄이 이미 말한다).
    if ((inst.brokerType ?? '').trim() === 'kiwoom') continue
    const name = (inst.name ?? '').trim()
      || (inst.brokerName ?? '').trim()
      || `계좌 #${inst.id}`
    out.push({ id: inst.id, name })
  }
  return out
}

/** 「'A' · 'B'」 — 이름 목록 한 토막. */
function unreadNameList(rows: UnreadLiveAccount[]): string {
  return rows.map((r) => `'${r.name}'`).join(' · ')
}

/** 칩 아래 한 줄 — **스캔 전**. 없으면 `null`(0픽셀). */
export function unreadLiveScopeNote(rows: UnreadLiveAccount[]): string | null {
  if (rows.length === 0) return null
  const who = rows.length === 1
    ? `실계좌 ${unreadNameList(rows)}의`
    : `실계좌 ${rows.length}개(${unreadNameList(rows)})의`
  return (
    `${who} 보유는 이 화면이 읽지 못합니다 — 실계좌 보유는 이 PC 의 키움 HTS`
    + ' 브리지로만 읽습니다. 그 계좌에 보유가 있는지 없는지는 알 수 없습니다.'
  )
}

/** 같은 사정을 결과칸 고지 한 덩이로. 다른 갈래와 **같은 꼴**이다. */
export function unreadLiveScanNotice(rows: UnreadLiveAccount[]): PaperHoldingsGap | null {
  if (rows.length === 0) return null
  const who = rows.length === 1
    ? `실계좌 ${unreadNameList(rows)}`
    : `실계좌 ${rows.length}개(${unreadNameList(rows)})`
  return {
    title: '이 스캔이 훑지 못한 실계좌가 있습니다',
    detail:
      `${who}의 보유는 이 결과에 없습니다 — 실계좌 보유는 이 PC 의 키움 HTS`
      + ' 브리지로만 읽기 때문입니다.'
      + ' 조건에 걸리지 않았다는 뜻이 아니라, 아예 보지 않았다는 뜻입니다.',
  }
}

/**
 * 「모의투자·실계좌 어느 쪽에도 보유가 없다」고 **말해도 되는가**.
 *
 * 읽지 못한 실계좌가 하나라도 있으면 그 말은 거짓이다 — 없는 것이 아니라
 * 확인하지 않은 것이다(§178). 폰의 같은 이름 판정과 뜻이 같다
 * (`alpha-mobile/src/lib/holdingsScanScope.ts` — 그쪽은 「서버가 묻지 않은 계좌」다).
 *
 * @param accountsKnown 계좌 목록을 **한 번이라도 읽어 봤는가**. `false` 면 계좌가
 *   몇 개인지조차 모르는 회라 `rows` 가 비어 있는 것이 「없다」의 근거가 못 된다.
 *   넘기지 않으면 종전과 같은 판정이다(읽은 것으로 본다).
 * @param unscannedKiwoom **훑지 않은** 키움 계좌 수(`unscannedKiwoomAccounts`).
 *   ★2026-09-24 · 소스로 셌다 · 추측 0건★ 브리지는 키움 계좌 **하나**에만
 *   로그인하므로 나머지 계좌의 보유는 물어본 적조차 없다. 그 사정을 이 화면은
 *   `bridgeOtherAccountScopeNote` 한 줄로 이미 적으면서도, 바로 그 옆의 세 자리
 *   (칩 툴팁 · 칩 아래 한 줄 · 「아직 쓸 수 없습니다」 문단)는 그 수를 **안 봤다** —
 *   그래서 한 화면이 「나머지 N개 계좌는 훑지 않았다」와 「모의투자·실계좌 모두
 *   보유종목이 없다」를 **동시에** 말했다(§178). 스캔 실패 문구
 *   (`ConditionSearchPanel` 의 `failScan`)만 종전부터 이 수를 갈라 적고 있었다.
 *   판정을 여기 한 벌로 모은다 — 폰도 같은 꼴이다(그쪽은 「서버가 못 읽은 계좌」다:
 *   `alpha-mobile/src/lib/holdingsScanScope.ts` 의 `unreachable` 인자).
 */
export function canClaimNoHoldingsAnywhere(
  rows: UnreadLiveAccount[],
  accountsKnown: boolean = true,
  unscannedKiwoom: number = 0,
): boolean {
  if (!accountsKnown) return false
  if (unscannedKiwoom > 0) return false
  return rows.length === 0
}

// ── 계좌 목록 «자체» 를 못 읽은 회 ──────────────────────────────────────────
//
// ★재 본 것(2026-09-24 · 소스로 셌다 · 추측 0건)★ 바로 위 `unreadLiveAccounts` 는
//   「아직 못 읽었으면 `null` 을 넘긴다」고 적어 뒀는데, 부르는 자리 한 곳
//   (`components/condition/ConditionSearchPanel.tsx`)은 스토어의 `instances` 를
//   **그대로** 넘겼다. 그 값은 부팅 직후에도, `/api/instances` 가 재시도를 다 쓰고
//   실패한 뒤에도 똑같이 `[]` 다 — 스토어는 그 둘을 `instancesLoaded`·
//   `instancesLoadError` 로 이미 가르고 있었는데 이 화면만 안 읽었다.
//   그래서 `[]` → 「읽지 못하는 실계좌 0개」 → 화면이 「모의투자·실계좌 모두
//   보유종목이 없습니다」라고 **단언**했다. 계좌가 몇 개인지 물어본 적조차 없는
//   회에 한 말이다(§178 — 없는 것이 아니라 확인하지 않은 것이다).
//
// ★넓혀 말하지 않는다★ 아는 것은 「계좌 목록을 못 읽었다」는 것뿐이다. 실계좌가
//   있는지조차 모르므로 「실계좌 보유가 빠졌다」가 아니라 「알 수 없다」다.

/**
 * 계좌 목록을 못 읽은 회의 한 줄. 읽었으면 `null`(0픽셀).
 *
 * @param accountsKnown `instancesLoaded && !instancesLoadError`.
 * @param reason 스토어가 적어 둔 실패 사유(`instancesLoadError`). 없으면 생략한다 —
 *   부팅 직후처럼 «아직» 인 회에는 사유가 없다(§178 — 지어내지 않는다).
 */
export function liveAccountsUnknownNote(
  accountsKnown: boolean,
  reason: string | null | undefined,
): string | null {
  if (accountsKnown) return null
  const why = (reason ?? '').trim()
  return (
    `계좌 목록을 아직 읽지 못했습니다${why ? ` — ${why}` : ''}`
    + ' — 실계좌가 있는지, 그 계좌에 보유가 있는지 없는지는 알 수 없습니다.'
  )
}

/** 같은 사정을 결과칸 고지 한 덩이로. 다른 갈래와 **같은 꼴**이다. */
export function liveAccountsUnknownScanNotice(
  accountsKnown: boolean,
  reason: string | null | undefined,
): PaperHoldingsGap | null {
  if (accountsKnown) return null
  const why = (reason ?? '').trim()
  return {
    title: '계좌 목록을 읽지 못한 채 훑었습니다',
    detail:
      `이번 스캔은 계좌 목록을 읽지 못한 상태에서 돌았습니다${why ? ` — ${why}` : ''}.`
      + ' 실계좌 보유가 이 결과에 들어 있는지 없는지 알 수 없습니다 —'
      + ' 조건에 걸리지 않았다는 뜻이 아닙니다.',
  }
}
