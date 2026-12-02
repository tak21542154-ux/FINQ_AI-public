/**
 * MyLogsPanel — 📜 내 기록 (본인 접속 로그 + 매매 로그 조회)
 *
 * 로그인한 회원이 자기 자신의 기록만 조회하는 READ-ONLY 화면.
 * 상단 서브탭 2개: [접속 기록] / [매매 로그]. 데이터는 전부 백엔드 실응답.
 *
 * ⚠️ 컴플라이언스 / §178 정직 원칙:
 *   - 실데이터만 표시. 가짜 로그 합성·낙관적 위장 없음.
 *   - 오류는 서버 detail 그대로 표기한다. ★404·네트워크 실패도 빈 상태로 접지 않는다★
 *     '조회를 못 했다' 를 '기록이 없다' 로 바꿔 말하지 않는다(갈래: `lib/logsFetchState.ts`).
 *   - '자동매매' 표기 금지 → '시스템 트레이딩'.
 *   - 색상: KRX 관례 — 매수 빨강(text-profit), 매도 파랑(text-loss).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  fetchMyAccessLogs, fetchMyTradeLogs, fetchMyTimeline, getAuthToken, TRADE_LOG_SEARCH_MAX,
  type AccessLogItem, type TradeLogItem, type TimelineItem,
} from '../../api/backend'
import { classifyLogsFailure, type LogsFailure } from '../../lib/logsFetchState'
import { logsMoreView, logsMoreRevealKey } from '../../lib/logsMoreView'
import { applyLogsPage } from '../../lib/logsPaging'
import {
  tradeEventLabel, tradeEventCls, tradeLogReason, tradeLogsEmptyState, tradeDaysLabel,
  appendTradeLogs, tradeLogAccountLine, tradeLogPartialFilledText,
  tradeAssetParam, tradeAssetFilters, tradeEventFilters,
  tradeSourceLabel, tradeEventTitle, tradeLogInstanceName,
} from '../../lib/tradeLogView'
import {
  accessEventLabel, accessLogsEmptyState, accessEventFilters, ACCESS_DAYS_OPTIONS,
  accessDeviceCellLabel, accessDeviceFilters, accessClientAppFilters,
  accessFilterVisible, appendAccessLogs, accessLogRowKey,
  ACCESS_LOG_INTRO_LINES, ACCESS_LOG_CHANGE_PW_LABEL,
} from '../../lib/accessLogView'
import {
  timelineEmptyView,
  timelineTypeCls,
  filterTimelineItems,
  timelineEventLabel,
  timelineEventFilters,
  timelineEventSelectVisible,
  timelineEventParam,
  TIMELINE_SEARCH_PLACEHOLDER,
  TIMELINE_DAYS_OPTIONS,
  timelineAssetFilters,
  timelineAssetChipsVisible,
  timelineAssetParam,
  timelineDetailRows,
  TIMELINE_DETAIL_RAW_LABEL,
  type TimelineAssetFilter,
} from '../../lib/timelineListState'
import { kstLogStampLabel } from '../../lib/scheduledFailAt'
import { marketAssetLabel } from '../../lib/assetClassLabel'
import ChangePasswordModal from '../modals/ChangePasswordModal'

// ── 공통 유틸 ────────────────────────────────────────────────────────────────
/**
 * 표의 「시각」 칸 — **KST 한 벌**로 적는다. 세 탭이 모두 이것을 쓴다.
 *
 * ★종전에 무엇이 틀렸나(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑵)★ 여기 있던 사본은
 * `new Date(iso).getHours()` 라 **기기 시간대**였고 시간대 표기가 **0글자**였다.
 * PC 가 KST 가 아닌 고객(해외 체류·기기 설정)은 폰과 **다른 시각**으로 같은 체결을
 * 읽으면서 어긋난 줄도 몰랐다 — 폰은 같은 타임라인을 `timelineTimeText`(KST 고정)로
 * 적는다. 산술은 새로 짓지 않고 `lib/scheduledFailAt` 한 벌을 부른다.
 *
 * ★§178 — 모르는 것은 지어내지 않는다★ 값이 없으면 `-`, 날짜로 **안 읽히면** 서버가
 * 준 글자를 그대로 내놓는다(종전과 같다 — 우리가 못 읽은 것을 «없다» 로 바꾸지 않는다).
 */
function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '-'
  return kstLogStampLabel(iso) || String(iso)
}

function fmtNum(n: number | null | undefined): string {
  if (n == null || isNaN(Number(n))) return '-'
  return Number(n).toLocaleString('ko-KR')
}

// 오류 갈래 판정·서버 detail 추출은 `lib/logsFetchState.ts` 로 옮겼다.
// ★종전에 있던 `isSilentEmptyError` 는 지웠다★ 404·네트워크 실패를 조용한 빈 상태로
// 접어 「기록이 없습니다」를 찍던 함수다 — 못 물어본 것을 '없다' 고 단정했다(§178).

// ★기간 목록을 이 파일이 더는 제 손으로 적지 않는다★ 세 탭이 각각 갖고 있었다 ::
// 접속 기록은 `lib/accessLogView.ACCESS_DAYS_OPTIONS`, 매매일지는 아래
// `TRADE_DAYS_OPTIONS`, 타임라인은 여기 있던 `DAYS_OPTIONS` `[7,30,90]` 이었다.
// 타임라인 것만 **폰과 갈라질 수 있는 목록**이라(폰 `app/timeline.tsx` 가 `[7,30,90]` 을
// 인라인으로 또 적고 있었다) `lib/timelineListState.TIMELINE_DAYS_OPTIONS` 한 벌로
// 옮겼다 — `check_qty_text_parity.py` 가 갈라지는 것을 막는다(조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢ²).
// 바를 쟀다(`_measure_tlbar3.cjs`) — 칩을 하나 늘려도 네 배율 전부 픽셀까지 같다.
// ★매매일지는 `1일` 을 따로 갖는다(조각 ᵈʳᵛ-ᵗˡᵈᵃʸˢ¹ ⓐ)★ 그때 매매일지 라우트를 셌다: `/api/trade-logs` 의
// `days: Query(None, ge=1, le=365)`(`api/routes/trade_logs.py:146`) — `1` 을 받는다.
// 폰은 이미 넷이다(`alpha-mobile/src/lib/tradeLogView.ts:141` TRADE_LOG_DAY_OPTIONS
// `[1, 7, 30, 90]`) — PC 에만 «오늘 난 주문만» 보는 손잡이가 0곳이었다.
// ★칩을 하나 더 세워도 필터 바는 두 줄 그대로다★ 오프스크린 실측(`_measure_tldays1pc.cjs`
// · 서랍 560px · 100/115/130/145%): 줄 수 2 → 2(네 배율 전부), 표에서 보이는 줄
// 8.25→7.98 · 7.90→7.65 · 8.36→8.11 · 8.09→7.85 (0.27줄 미만), 가로 넘침은
// 607/529px 그대로 안 바뀐다. 종목 검색 해제 칩이 이미 서 있는 회에는 **0줄**이다
// (`ship-x` 가 `asis-x` 와 픽셀까지 같다) — 좁혀 보는 중인 고객에겐 공짜다.
const TRADE_DAYS_OPTIONS = [1, 7, 30, 90] as const
const PAGE_SIZE = 50

// ── 접속 이벤트 표기 ─── `lib/accessLogView.ts` 로 옮겼다(빈 상태 문구가 같은 이름표를
//     되읊어야 해서 한 벌로 둔다). 갈래 표(ACCESS_EVENT_FILTERS)도 거기 있다.

// ── 기기 이름표 ─── `lib/accessLogView.ts` 의 accessDeviceLabel 로 옮겼다([기기] 로
//     좁힌 빈 상태 문구가 셀렉트와 같은 글자를 되읊어야 해서 한 벌로 둔다).

// 방향(매수/매도) — KRX 관례: 매수 빨강(profit), 매도 파랑(loss)
function sideLabel(side: string): { label: string; cls: string } {
  const s = (side || '').toLowerCase()
  if (s === 'buy' || s === '매수') return { label: '매수', cls: 'text-profit' }
  if (s === 'sell' || s === '매도') return { label: '매도', cls: 'text-loss' }
  return { label: side || '-', cls: 'text-slate-500' }
}

// 목록 상태(공통) — 로딩/오류/데이터 + 더보기 페이지네이션
interface ListState<T> {
  items: T[]
  total: number
  loading: boolean
  loadingMore: boolean
  /** null = 실패 없음. 실패는 **절대 빈 상태로 접지 않는다**(§178 — 갈래는 `LogsFailure`). */
  failure: LogsFailure | null
  /**
   * ★다음 쪽만★ 막혔을 때의 갈래. `failure` 와 갈라 두는 이유는 프레임이
   * `failure` 를 보면 표를 통째로 오류 화면으로 갈아타기 때문이다 — [더보기] 한 번이
   * 실패했다고 **이미 읽고 있던 줄을 지우면 안 된다**(폰 `tradeLogMoreView` 와 같은 규칙).
   */
  moreFailure: LogsFailure | null
  hasMore: boolean
  /**
   * ★다음 [더 보기] 가 보낼 `offset`★ = **서버가 우리에게 준 줄의 끝자리**.
   * 종전에는 이 칸이 없어 `items.length`(=겹친 줄을 거르고 «남은» 수)를 보냈다 —
   * 쪽을 넘길수록 어긋남이 쌓여 이미 받은 구간을 다시 받아 오다가 끝내 [더 보기] 가
   * 사라졌다. 세는 규칙은 `lib/logsPaging.ts` 에 한 벌로 둔다(두 탭이 같은 규칙이다).
   */
  served: number
}

const emptyListState = <T,>(): ListState<T> => ({
  items: [], total: 0, loading: true, loadingMore: false, failure: null, moreFailure: null, hasMore: false, served: 0,
})

/** 로그인 안 했을 때 — 조회한 적이 없으니 실패도 빈 상태도 아니다(프레임이 자물쇠 안내를 낸다). */
const notLoadedState = <T,>(): ListState<T> => ({
  items: [], total: 0, loading: false, loadingMore: false, failure: null, moreFailure: null, hasMore: false, served: 0,
})

// ── 접속 기록 서브탭 ─────────────────────────────────────────────────────────
function AccessLogsTab({ loggedIn }: { loggedIn: boolean }) {
  const [days, setDays] = useState<number>(30)
  const [event, setEvent] = useState<string>('')
  const [device, setDevice] = useState<string>('')
  /* ★앱으로 좁히기(2026-10-13 · 조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂)★ 표의 [기기] 칸은 어제부터
     「PC 프로그램」·「웹 브라우저」를 갈라 적는데(`accessDeviceCellLabel`), **그 줄만
     골라 보는 길이 0곳**이었다 — 서버는 `?client_app=` 과 `client_apps` 갈래를 이미
     같이 내려주고 있었다. 보안 화면에서 고객이 하려는 일이 정확히 그것이다. */
  const [clientApp, setClientApp] = useState<string>('')
  // 서버가 말해 준, 이 고객의 기록에 실제로 있는 기기 종류(좁히기 전 기준).
  const [deviceTypes, setDeviceTypes] = useState<string[]>([])
  // 같은 규칙으로 서버가 말해 준 «실제로 있는 앱». `undefined` 는 «서버가 안 말해 줬다»
  // (옛 백엔드) — 그때는 칸을 아예 안 그려 종전과 한 픽셀도 같다.
  const [clientApps, setClientApps] = useState<string[] | undefined>(undefined)
  // 서버가 말해 준, 이 고객의 기록에 실제로 있는 구분(좁히기 전 기준).
  // ★`undefined` 는 «서버가 안 말해 줬다» 다★ 빈 배열(«한 건도 없다»)과 다른 뜻이라
  //   갈라 둔다 — 옛 백엔드에서 갈래가 [전체] 하나로 줄면 좁힐 길이 통째로 사라진다.
  const [eventTypes, setEventTypes] = useState<string[] | undefined>(undefined)
  const [st, setSt] = useState<ListState<AccessLogItem>>(emptyListState<AccessLogItem>())
  /* ★안내가 시키는 일을 «이 화면에서» 할 수 있게 한다(2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ᵖʷᶜ⁾ᴾᶜ)★
     폰은 같은 표 위에 [비밀번호 변경] 손잡이를 이미 둔다(`app/access-logs.tsx:241`).
     PC 에서 그 창을 여는 자리는 `MyPageModal:190` 하나뿐이라, 모르는 기기의 로그인을
     본 고객은 이 서랍을 닫고 마이페이지를 찾아 들어가야 했다. 판정·문구는 0줄
     새로 짓지 않고 `lib/accessLogView` 한 벌을 부른다. */
  const [showPw, setShowPw] = useState(false)

  const load = useCallback(async (offset: number) => {
    if (!loggedIn) {
      setSt(notLoadedState())
      return
    }
    setSt((s) => offset === 0
      ? { ...s, loading: true, failure: null, moreFailure: null }
      : { ...s, loadingMore: true, moreFailure: null })
    try {
      // ★좁히는 일은 서버가 한다★ 손에 든 1페이지만 거르면 [더 보기] 뒤가 거짓이 된다.
      const resp = await fetchMyAccessLogs({
        days, event: event || undefined, device_type: device || undefined,
        client_app: clientApp || undefined,
        limit: PAGE_SIZE, offset,
      })
      // 서버는 좁히기 «전» 기준으로 준다 — 좁혔다고 되돌아갈 칸이 사라지면 안 된다.
      if (offset === 0) {
        setDeviceTypes(resp.device_types ?? [])
        setEventTypes(resp.events)
        setClientApps(resp.client_apps)
      }
      setSt((s) => {
        // ★그냥 잇지 않는다★ `offset` 페이징이라 읽는 도중 새 줄이 하나 생기면
        // (토큰 갱신은 앱이 알아서 낸다 — 이 표를 보는 동안에도 생긴다) 다음 페이지가
        // 앞 페이지의 마지막 줄을 다시 준다. 그대로 이으면 같은 접속이 두 번 그려진다.
        // ★그래서 다음 `offset` 은 «거른 뒤 남은 줄 수» 가 아니라 «서버가 준 줄의 끝자리» 다★
        // 세는 규칙은 `lib/logsPaging.ts` 에 한 벌로 둔다(매매 탭도 같은 규칙이다).
        const page = applyLogsPage({
          prev: s.items, offset, incoming: resp.items, total: resp.total, merge: appendAccessLogs,
        })
        return {
          items: page.items,
          total: resp.total,
          loading: false,
          loadingMore: false,
          failure: null,
          moreFailure: null,
          hasMore: page.hasMore,
          served: page.served,
        }
      })
    } catch (e) {
      // ★조용한 빈 상태로 접지 않는다★ 404·네트워크 실패도 '조회를 못 했다' 이지
      // '접속 기록이 없다' 가 아니다 — 여긴 보안 화면이라 그 차이가 특히 크다.
      // ★읽던 줄은 지우지 않는다★ [더보기] 가 막힌 것은 손에 든 줄과 상관없다.
      const f = classifyLogsFailure(e, '접속 기록')
      setSt((s) => s.items.length > 0 && offset > 0
        ? { ...s, loading: false, loadingMore: false, moreFailure: f }
        : { ...s, loading: false, loadingMore: false, failure: f })
    }
  }, [days, event, device, clientApp, loggedIn])

  useEffect(() => { load(0) }, [load])

  // ★0건의 «이유» 를 말한다★ 「로그인 실패」로 좁혀 0건인 것은 «아무도 안 두드렸다» 는
  // 답이고, 기간이 짧아 0건인 것과 뜻이 다르다. 되읊는 것은 서버로 실제 나간 `event` 다.
  // ★「기간을 넓혀 보세요」는 칩 상한(90일)에 선 회에는 못 지키는 말이다★ 상한을 지어내지
  // 않고 화면이 실제로 그리는 칩 표에서 뽑는다(표 순서에 안 기댄다 · 조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢᶠ).
  // ★[앱] 으로 좁혀 0건인 회도 그 칸을 되읊어야 한다★ 안 되읊으면 「접속 기록이
  //   없습니다 · 기간을 넓혀 보세요」가 떠서, 되돌릴 칸이 화면에 ⟪서 있는데도⟫
  //   그것을 가리키지 않는다(§178 — 0건의 «이유» 를 말한다).
  const empty = accessLogsEmptyState(
    event, device, { days, maxDays: Math.max(...ACCESS_DAYS_OPTIONS) }, clientApp,
  )

  // 고른 값이 목록에서 빠져도(기간을 좁혀 그 기기 기록이 사라진 경우) 칸은 남긴다 —
  // 안 그러면 셀렉트가 빈칸으로 보이고 「전체」로 되돌아갈 길이 없다.
  // ★그 판정은 `accessDeviceFilters` 한 벌이 든다★ 여기서 인자를 손으로 이어 붙이던
  //   동안 폰에는 같은 줄이 없어 칩이 실제로 사라졌다(2026-09-26, 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵃᵈᶠ).
  // ★그런데 «칸을 그릴 회인가» 는 아직 갈려 있었다(2026-09-30 · 조각 ᵈʳᵛ-ᵃᶜˡᵈᵛᵛⁱˢ)★
  //   아래 [기기] 셀렉트 조건이 `deviceOptions.length > 2` 뿐이라, 기기로 좁힌 뒤 기간을
  //   좁혀 그 기간에 기록이 0건이면 목록이 `[전체] + 고른 기기` 둘로 줄어 **셀렉트가
  //   사라진다** — 그런데 빈 상태 안내는 「기기를 「전체」로 되돌리거나」라고 적는다.
  //   되돌릴 칸이 화면에 없는데 되돌리라고 시킨 것이다(§178). 판정을 `accessFilterVisible`
  //   한 벌로 옮겨 [구분]·[기기] 가 다시 갈리지 않게 한다.
  const deviceOptions = accessDeviceFilters(deviceTypes, device)
  // [앱] 도 같은 한 벌·같은 규칙이다 — 서버가 「이 고객의 기록에 있다」고 말한 앱만.
  const appOptions = accessClientAppFilters(clientApps, clientApp)
  // [구분] 도 같은 규칙이다 — 서버가 「이 고객의 기록에 있다」고 말한 갈래만 세운다.
  const eventOptions = accessEventFilters(eventTypes, event)

  return (
    <div className="flex flex-col gap-1.5 h-full">
      {/* ★표가 무엇인지 말하고, 보고 나서 할 일을 그 자리에 둔다★ 폰과 같은 세 문장이고
          (`lib/accessLogView.ACCESS_LOG_INTRO_LINES`) 손잡이도 폰과 같은 글자다.
          ★세로를 최대한 안 먹는다★ 서랍은 h-80(320px) 뿐이라 세 문장을 세 줄로 세우면
          표가 그만큼 줄어든다 — 한 문단으로 흘리고 손잡이를 같은 줄 끝에 붙인다
          (`inline-flex` + `align-middle`). 넘치면 문단이 접히고, 그만큼 자란 세로는
          아래 표(flex-1 min-h-0 overflow-auto)가 흡수한다. */}
      <p className="shrink-0 text-[0.625rem] leading-relaxed text-slate-500">
        {ACCESS_LOG_INTRO_LINES.join(' ')}
        {/* ★로그인 전에는 손잡이를 안 그린다★ 눌러 봐야 401 이다 — 표도 그때는
            「로그인이 필요합니다」를 세운다. 없는 길을 가리키지 않는다(§178). */}
        {loggedIn && (
          <>
            {' '}
            <button
              type="button"
              onClick={() => setShowPw(true)}
              className="inline-flex items-center gap-1 align-middle px-1.5 py-0.5 rounded border border-navy-600 bg-navy-800 text-[0.625rem] font-semibold text-alpha-300 hover:bg-navy-700 transition-colors"
            >
              <span aria-hidden="true">🔒</span>
              {ACCESS_LOG_CHANGE_PW_LABEL}
            </button>
          </>
        )}
      </p>
      {showPw && loggedIn && <ChangePasswordModal onClose={() => setShowPw(false)} />}
      {/* 필터 바 — 기간 / 구분 */}
      {/* ★flex-wrap 은 배율 안전장치다★ 글자가 rem 이라 큰글씨에서 같이 커지는데, 이 줄만
          아래 '매매 로그' 탭(:264 부근)과 달리 wrap 이 없었다. 부모(:524)가 overflow-hidden
          이라 가로로 넘치면 '총 N건' 이 잘린다 — wrap 이면 아랫줄로 접히고, 그만큼 자란
          세로는 형제인 표(flex-1 min-h-0 overflow-auto)가 흡수한다. 100% 에서는 5칸이
          한 줄에 들어가므로 한 픽셀도 안 바뀐다. */}
      <div className="shrink-0 flex items-center gap-1.5 flex-wrap">
        <span className="text-[0.625rem] text-slate-500">기간</span>
        {/* ★여기는 칩 넷이다 — `1일` 을 세웠다(조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢ)★ 보안 화면에서
            「오늘 내 계정에 무슨 일이 있었나」를 보는 자리가 0곳이었다. 갈래·근거·오프스크린
            실측은 `lib/accessLogView.ACCESS_DAYS_OPTIONS` 한 곳에 둔다 — 타임라인 탭은
            제 목록(`lib/timelineListState.TIMELINE_DAYS_OPTIONS`)을 따로 갖는다(폰과
            사본이 갈리는 것이 그쪽뿐이라 그렇다 · 조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢ²). */}
        {ACCESS_DAYS_OPTIONS.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDays(d)}
            className={`px-2 py-0.5 rounded text-[0.625rem] font-semibold border transition-colors ${
              days === d
                ? 'bg-alpha-500/20 border-alpha-500/40 text-alpha-300'
                : 'bg-navy-800 border-navy-600 text-slate-500 hover:text-slate-300'
            }`}
          >
            {d}일
          </button>
        ))}
        {/* ★구분으로 좁히기★ 서버가 `event` 로 좁힌다(이미 받는 칸인데 화면이 안 채웠다).
            토큰 갱신은 앱이 알아서 내는 기록이라 가장 많고, 정작 봐야 할 「로그인 실패」를
            가린다 — 보안 화면에서 그 줄을 못 찾는 것이 이 탭의 실제 실패였다. */}
        {/* ★갈래는 서버가 준 것만★ 여덟 값을 박아 두면 비밀번호를 한 번도 안 바꾼
            고객에게 「비밀번호 재설정」·「이메일 변경」이 떠서 고를 때마다 반드시
            0건이 된다(§178) — 바로 아래 [기기] 칸이 이미 지키는 규칙이다.
            ★고를 것이 하나뿐이면 칸 자체를 안 그린다★ 좁혀도 [전체] 와 같은 목록이다.
            단 **지금 좁혀 둔 회에는 반드시 그린다** — 안 그리면 「전체」로 되돌아갈
            길이 사라진다(기간을 좁혀 그 구분만 남는 회에 실제로 일어난다). */}
        {accessFilterVisible(eventOptions, event) && (
          <>
            <span className="ml-1 text-[0.625rem] text-slate-500">구분</span>
            <select
              value={event}
              onChange={(e) => setEvent(e.target.value)}
              className="bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5 text-[0.625rem] text-slate-300"
            >
              {eventOptions.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </>
        )}
        {/* ★기기로 좁히기★ 보안 화면에서 고객이 가장 먼저 묻는 것은 「내가 안 쓰는
            기기에서 들어온 기록이 있나」다. 갈래는 **서버가 준 것만** 쓴다 —
            다섯 값을 박아 두면 폰을 안 쓰는 고객에게 「모바일」이 뜨고 고를 때마다
            반드시 0건이 된다(§178). 그래서 갈래가 하나뿐이면 칸 자체를 안 그린다 —
            좁힐 것이 없는데 칸만 늘면 좁은 창에서 필터 바만 한 줄 더 접힌다. */}
        {accessFilterVisible(deviceOptions, device) && (
          <>
            <span className="ml-1 text-[0.625rem] text-slate-500">기기</span>
            <select
              value={device}
              onChange={(e) => setDevice(e.target.value)}
              className="bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5 text-[0.625rem] text-slate-300"
            >
              {deviceOptions.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </>
        )}
        {/* ★앱으로 좁히기★ 표의 [기기] 칸이 「PC 프로그램」·「웹 브라우저」를 갈라
            적는데 그 줄만 골라 보는 길이 0곳이었다 — 서버는 `?client_app=` 과
            `client_apps` 갈래를 이미 같이 내려준다(`access_logs.py`).
            ★갈래는 서버가 준 것만★ 여섯 값을 박아 두면 브라우저로 들어온 적이 없는
            고객에게 「웹 브라우저」가 떠서 고를 때마다 반드시 0건이다(§178) —
            그래서 갈래가 하나뿐이거나 옛 백엔드면 **칸 자체를 안 그린다.**
            ★한 줄이 두 줄로 접히는 자리를 쟀다(`_measure_aclapp.cjs` · 4배율)★
            [기기] 가 안 선 흔한 계정에서는 **네 배율 전부 1줄 그대로**(표 7.19·6.93·
            7.34·7.12칸 — 종전과 한 픽셀도 같다) · [기기] 까지 선 계정에서만 2줄이
            되고 표가 6.33·6.06·6.47·6.24칸으로 ★0.86~0.88칸★ 줄어든다. 그 계정은
            폰·PC·브라우저를 섞어 쓰는 계정이라 **좁힐 것이 실제로 둘인 계정**이다. */}
        {accessFilterVisible(appOptions, clientApp) && (
          <>
            <span className="ml-1 text-[0.625rem] text-slate-500">앱</span>
            <select
              value={clientApp}
              onChange={(e) => setClientApp(e.target.value)}
              className="bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5 text-[0.625rem] text-slate-300"
            >
              {appOptions.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </>
        )}
        {!st.loading && !st.failure && st.total > 0 && (
          <span className="ml-auto text-[0.625rem] text-slate-500">총 {fmtNum(st.total)}건</span>
        )}
      </div>

      <LogTableFrame
        loggedIn={loggedIn}
        state={st}
        emptyIcon="🔐"
        emptyText={empty.text}
        emptyHint={empty.hint}
        onRetry={() => load(0)}
        onMore={() => load(st.served)}
        columns={['시각', '이벤트', '기기', 'IP']}
        colClass={['', '', '', 'text-right']}
      >
        {st.items.map((it, i) => {
          const ev = accessEventLabel(it.event)
          return (
            <tr key={accessLogRowKey(it, i)} className="border-t border-navy-800 hover:bg-navy-800/40">
              <td className="py-1 px-1.5 font-mono text-[0.625rem] text-slate-400 whitespace-nowrap">{fmtTime(it.created_at)}</td>
              <td className={`py-1 px-1.5 font-semibold whitespace-nowrap ${ev.cls}`}>{ev.label}</td>
              <td className="py-1 px-1.5 text-slate-400 whitespace-nowrap">{accessDeviceCellLabel(it.device_type, it.client_app)}</td>
              <td className="py-1 px-1.5 text-right font-mono text-[0.625rem] text-slate-500 whitespace-nowrap">{it.ip_prefix || '-'}</td>
            </tr>
          )
        })}
      </LogTableFrame>
    </div>
  )
}

// ── 매매 로그 서브탭 ─────────────────────────────────────────────────────────
function TradeLogsTab({ loggedIn }: { loggedIn: boolean }) {
  const [days, setDays] = useState<number>(30)
  const [event, setEvent] = useState<string>('')
  // ★자산군으로 좁히기(조각 ᵈʳᵛ-ᵗˡˢⁱᵈᵉ²²²)★ 빈 문자열이 「전체」다(파라미터를 안 보낸다).
  const [asset, setAsset] = useState<string>('')
  // ★이 고객의 기록에 실제로 있는 자산군(조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ)★ 서버가 준다. `undefined` 는
  // 「안 말해 줬다」(옛 백엔드)이고 `[]` 는 「한 건도 없다」다 — 둘을 안 섞는다(§178).
  const [assetClasses, setAssetClasses] = useState<string[] | undefined>(undefined)
  // ★이 고객의 기록에 실제로 있는 구분(조각 ᵈʳᵛ-ᵗˡᵉᵛᵖʳᵉˢ)★ 위 `assetClasses` 와 같은 잣대다 —
  // `undefined` 는 「안 말해 줬다」(옛 백엔드)이고 `[]` 는 「한 건도 없다」다(§178).
  const [eventTypes, setEventTypes] = useState<string[] | undefined>(undefined)
  const [searchInput, setSearchInput] = useState<string>('')
  const [search, setSearch] = useState<string>('')   // 실제 적용된 종목 필터
  const [st, setSt] = useState<ListState<TradeLogItem>>(emptyListState<TradeLogItem>())

  const load = useCallback(async (offset: number) => {
    if (!loggedIn) {
      setSt(notLoadedState())
      return
    }
    setSt((s) => offset === 0
      ? { ...s, loading: true, failure: null, moreFailure: null }
      : { ...s, loadingMore: true, moreFailure: null })
    try {
      const resp = await fetchMyTradeLogs({
        days, event: event || undefined, search: search || undefined,
        // 좁히는 일은 서버가 한다 — 손에 든 1페이지만 거르면 [더 보기] 뒤가 거짓이 된다.
        asset_class: tradeAssetParam(asset),
        limit: PAGE_SIZE, offset,
      })
      // 서버는 [자산군] 으로 좁히기 «전» 기준으로 준다 — 좁혔다고 되돌아갈 칸이 사라지면
      // 안 된다. 1페이지에서만 받는다([더 보기] 뒤 페이지는 같은 값이다).
      if (offset === 0) {
        setAssetClasses(resp.asset_classes)
        setEventTypes(resp.events)
      }
      setSt((s) => {
        // ★그냥 잇지 않는다★ 접속 탭과 같은 이유다 — `offset` 페이징이라 읽는 도중
        // 새 체결이 머리에 하나 붙으면 다음 페이지가 앞 페이지의 마지막 줄을 다시 준다.
        // 그대로 이으면 같은 체결이 두 줄로 그려지고 행 `key`(`it.id`)까지 겹친다.
        // 다음 `offset` 을 세는 규칙도 접속 탭과 한 벌이다(`lib/logsPaging.ts`).
        const page = applyLogsPage({
          prev: s.items, offset, incoming: resp.items, total: resp.total, merge: appendTradeLogs,
        })
        return {
          items: page.items,
          total: resp.total,
          loading: false,
          loadingMore: false,
          failure: null,
          moreFailure: null,
          hasMore: page.hasMore,
          served: page.served,
        }
      })
    } catch (e) {
      // ★같은 이유★ 못 물어본 것을 '체결 기록이 없다' 로 단정하면 고객이
      // 전략을 꺼다 켜거나 같은 주문을 수동으로 또 낸다.
      // ★읽던 줄은 지우지 않는다★ 거절 사유를 읽던 중에 [더보기] 가 막혔다고
      // 그 줄들을 화면에서 치우면, 고객은 방금 보던 자리를 처음부터 다시 찾아야 한다.
      const f = classifyLogsFailure(e, '매매 로그')
      setSt((s) => s.items.length > 0 && offset > 0
        ? { ...s, loading: false, loadingMore: false, moreFailure: f }
        : { ...s, loading: false, loadingMore: false, failure: f })
    }
  }, [days, event, asset, search, loggedIn])

  useEffect(() => { load(0) }, [load])

  // ★칠 때마다 부르지 않는다★ [적용]·Enter 에서만 다시 조회한다(저사양 PC — 이 폴더가
  // 지켜 온 선택). `search` 가 바뀌면 `load` 가 새로 만들어져 1페이지부터 다시 받는다.
  const applySearch = () => setSearch(searchInput.trim().slice(0, TRADE_LOG_SEARCH_MAX))

  // ★0건의 «이유» 를 말한다★ 검색어를 쳐서 0건이 된 것과 기간이 짧아 0건인 것을
  // 같은 문장으로 말하면, 오타 한 글자에 고객이 '내 전략이 안 돌았다' 로 읽는다.
  // 되읊는 것은 **서버로 실제 나간** `search` 다(`searchInput` 은 아직 안 보낸 글자).
  // ★「기간을 넓혀 보세요」는 넓힐 칩이 있을 때만 적는다★ 가장 긴 갈래(`최근 90일`)에
  //  서서 0건을 본 고객에게 그 말을 적으면 **없는 손잡이**를 찾게 만든다. 상한은 셀렉트가
  //  실제로 주는 값에서 뽑는다(`Math.max` — 표 순서에 안 기댄다).
  const empty = tradeLogsEmptyState(search, asset, { days, maxDays: Math.max(...TRADE_DAYS_OPTIONS) })

  // ★[자산군] 셀렉트는 «내 기록에 있는 것» 으로만 선다(조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ)★ 판정은 한 벌이
  // 든다 — 고른 갈래를 남기는 일은 `tradeAssetFilters`, 칸을 그릴지는 이웃 접속 탭과 **같은**
  // `accessFilterVisible` 이다(같은 규칙을 손으로 두 번 적으면 갈린다 — 그 주석 참고).
  const assetOptions = tradeAssetFilters(assetClasses, asset)
  // ★[구분] 도 같은 잣대다(조각 ᵈʳᵛ-ᵗˡᵉᵛᵖʳᵉˢ)★ 판정을 손으로 두 번 적지 않는다 —
  // 고른 갈래를 남기는 일은 `tradeEventFilters`, 칸을 그릴지는 `accessFilterVisible` 이다.
  const eventOptions = tradeEventFilters(eventTypes, event)

  return (
    <div className="flex flex-col gap-1.5 h-full">
      {/* 필터 바 — 기간 / 이벤트 / 종목 */}
      <div className="shrink-0 flex items-center gap-1.5 flex-wrap">
        {/* ★기간은 칩 넷이 아니라 셀렉트 하나다(조각 ᵈʳᵛ-ᵗˡᵈᵃʸˢ²)★ 이 바는 560px 서랍에서
            네 배율 전부 **2줄**이라 표에서 보이는 줄을 한 줄 넘게 먹고 있었다. 칩을
            남기는 길은 오프스크린 실측에서 하나도 1줄에 닿지 않았다(`_measure_tlbar2.cjs`
            — 라벨 빼기 · [적용] 아이콘화 · 「총 N건」 줄이기 전부 2줄). 칩을 뺀 줄에
            남는 폭은 12.6~18.4px 인데 「총 N건」은 34.2~47.7px 이 필요해 **둘은 같이 못
            선다** — 그래서 «세는 수»가 아니라 «누르는 칩»을 접었다(정보는 0개 잃었다).
            셀렉트로 접으니 바가 1줄(44→19px)이 되고 보이는 줄이 7.98→9.11 · 7.65→8.77 ·
            8.11→9.23 · 7.85→8.97 로 네 배율 전부 한 줄 넘게 늘었다.
            ★고른 값은 그대로 보인다★ 「최근 7일」이 셀렉트에 적힌다 — 앞에 라벨 글자를
            안 세우는 것은 이웃 [자산군] 셀렉트와 같은 수고, `aria-label` 은 둔다. */}
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value) as (typeof TRADE_DAYS_OPTIONS)[number])}
          aria-label="기간으로 좁히기"
          className="bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5 text-[0.625rem] text-slate-300"
        >
          {TRADE_DAYS_OPTIONS.map((d) => <option key={d} value={d}>{tradeDaysLabel(d)}</option>)}
        </select>
        {/* ★「구분」 글자도 뗐다★ 첫 갈래 「구분 전체」가 이름표 노릇을 한다(위와 같은 이유). */}
        {/* ★열넷을 통째로 박지 않는다(조각 ᵈʳᵛ-ᵗˡᵉᵛᵖʳᵉˢ)★ 라우트 머리의 실측대로 백엔드가
            실제로 적는 구분은 열뿐이고, 예약매매를 안 쓰고 부분체결·재시도·복구를 겪은 적
            없는 고객에게는 일곱이 **고를 때마다 반드시 0건**이었다(수동 주문만 내는 고객은
            열 갈래가 0건). 이제 서버 `events` 로 있는 것만 세운다. 좁힐 것이 하나뿐이면
            칸 자체를 안 그린다 — 이웃 [자산군]·[🔐 접속] 탭과 한 벌. */}
        {accessFilterVisible(eventOptions, event) && (
          <select
            value={event}
            onChange={(e) => setEvent(e.target.value)}
            aria-label="구분으로 좁히기"
            className="ml-1 bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5 text-[0.625rem] text-slate-300"
          >
            {eventOptions.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        )}
        {/* ★자산군으로 좁히기★ 이웃 [🕒 타임라인] 탭은 자산군 칩 여섯이 이미 서 있는데
            이 탭은 좁힐 칸이 0개였다 — 코인·국내주식·국내선물옵션을 같이 돌리는 고객이
            「코인 쪽 거절만 모아 보기」를 못 했다. 갈래·글자는 `lib/tradeLogView.
            TRADE_ASSET_FILTERS` 한 벌(PC `ASSET_CLASS_NAMES` 그대로 · 새 어휘 0글자)이고,
            **서버에 다시 묻는다**(라우트 `asset_class` — 일곱을 받는다).
            ★앞에 라벨 글자를 안 세운다★ 세우면 이 바가 두 줄로 접혀 표에서 보이는 줄이
            8.77 → 7.65 로 줄었다(오프스크린 실측 네 배율 전부 · `_measure_tradeassetbar.cjs`).
            첫 갈래 「자산군 전체」가 이름표 노릇을 하고, 보조기기용 `aria-label` 은 둔다. */}
        {/* ★일곱을 통째로 박지 않는다(조각 ᵈʳᵛ-ᵗˡᵃᶜᵖʳᵉˢ)★ 자산군은 고객이 «어떤 계좌를
            붙였는지» 로 정해져서, 코인만 돌리는 고객에게는 나머지 여섯이 **고를 때마다
            반드시 0건**이었다. 이제 서버 `asset_classes` 로 있는 것만 세운다. 좁힐 것이
            하나뿐이면 칸 자체를 안 그린다 — 이웃 [🔐 접속] 탭의 [구분]·[기기] 와 한 벌. */}
        {accessFilterVisible(assetOptions, asset) && (
          <select
            value={asset}
            onChange={(e) => setAsset(e.target.value)}
            aria-label="자산군으로 좁히기"
            className="ml-1 bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5 text-[0.625rem] text-slate-300"
          >
            {assetOptions.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        )}
        {/* ★종목으로 좁히기★ 서버가 코드·이름 **부분일치**로 좁힌다(`search`).
            종전엔 코드 **완전일치**(`symbol`)라 「삼성전자」로는 한 건도 안 걸리고
            「기록이 0건」 처럼 보였다 — 못 찾은 것을 '없다' 로 말하던 자리다(§178).
            좁히는 일은 서버가 한다 — 손에 든 1페이지만 거르면 [더 보기] 뒤가 거짓이 된다. */}
        <input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') applySearch() }}
          placeholder="종목명 또는 코드"
          maxLength={TRADE_LOG_SEARCH_MAX}
          className="w-28 bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5 text-[0.625rem] text-slate-300 placeholder:text-slate-600"
        />
        <button
          type="button"
          onClick={applySearch}
          className="px-2 py-0.5 rounded text-[0.625rem] font-semibold border border-navy-600 bg-navy-800 text-slate-400 hover:text-slate-200"
        >
          적용
        </button>
        {search && (
          <button
            type="button"
            onClick={() => { setSearchInput(''); setSearch('') }}
            className="px-1.5 py-0.5 rounded text-[0.625rem] border border-navy-600 bg-navy-800 text-slate-500 hover:text-loss"
            title="종목 검색 해제"
          >
            ✕ {search}
          </button>
        )}
        {!st.loading && !st.failure && st.total > 0 && (
          <span className="ml-auto text-[0.625rem] text-slate-500">총 {fmtNum(st.total)}건</span>
        )}
      </div>

      <LogTableFrame
        loggedIn={loggedIn}
        state={st}
        emptyIcon="📈"
        emptyText={empty.text}
        emptyHint={empty.hint}
        onRetry={() => load(0)}
        onMore={() => load(st.served)}
        columns={['시각', '구분', '종목', '자산군', '계좌', '방향', '수량', '가격', '체결가', '주문번호', '사유', '경로']}
        colClass={['', '', '', '', '', '', 'text-right', 'text-right', 'text-right', 'text-right', '', '']}
      >
        {st.items.map((it) => {
          const side = sideLabel(it.side)
          const reason = tradeLogReason(it)
          const account = tradeLogAccountLine(it)
          // 부분체결 줄의 «실제로 체결된 수량». `수량` 칸은 주문 수량이라 100주 중
          // 30주만 나간 줄도 「100」으로 선다 — 그 차이를 적는 자리가 표에 0곳이었다.
          const partial = tradeLogPartialFilledText(it)
          // 그 줄을 낸 전략의 «이름». 없는 줄(수동 주문·지운 인스턴스)은 null 이라
          // 낱말을 아예 안 세운다 — 종전 줄과 한 픽셀도 다르지 않다(§178).
          const instanceName = tradeLogInstanceName(it)
          return (
            <tr key={it.id} className="border-t border-navy-800 hover:bg-navy-800/40">
              <td className="py-1 px-1.5 font-mono text-[0.625rem] text-slate-400 whitespace-nowrap">{fmtTime(it.created_at)}</td>
              <td className="py-1 px-1.5 whitespace-nowrap">
                {/* ★알약에 마우스를 올리면 «누가 냈는지»도 말한다★ 「경로」 칸은 표 맨
                    끝이라 가로로 밀어야 보인다 — 고객이 경로를 가장 알고 싶은 순간은
                    「거절」을 본 그 자리다. 가로 0px 을 더 쓰는 tooltip 으로 같은 말을
                    한다(칸을 「구분」 뒤로 옮기면 「계좌」가 가려진다 — 아래 실측). */}
                <span
                  className={`px-1 rounded-sm border text-[0.5625rem] font-bold ${tradeEventCls(it.event)}`}
                  title={tradeEventTitle(it)}
                >
                  {tradeEventLabel(it.event)}
                </span>
              </td>
              <td className="py-1 px-1.5 whitespace-nowrap">
                <span className="text-slate-200">{it.symbol_name || it.symbol || '-'}</span>
                {it.is_mock && (
                  <span className="ml-1 px-1 rounded-sm border border-sky-500/30 bg-sky-500/15 text-[0.5rem] font-bold text-sky-300" title="모의계좌 주문">
                    모의
                  </span>
                )}
                {it.symbol_name && it.symbol && (
                  <span className="ml-1 font-mono text-[0.5625rem] text-slate-600">{it.symbol}</span>
                )}
              </td>
              {/* 자산군 — 서버가 종전부터 보내 주던 `asset_class` 를 이 표가 **한 건도**
                  안 그렸다(PC 타입에 칸 자체가 없었다). 국내주식과 코인을 같이 돌리는
                  고객은 거절된 줄이 어느 시장 것인지 종목 이름으로 짐작해야 했다 —
                  「한국투자증권」만 보고는 국내주식인지 국내선물옵션인지 가를 수 없다
                  (같은 `broker` 가 `STOCK_BROKERS`·`DERIVATIVES_BROKERS` 둘 다에 있다).
                  ★폰은 2026-09-28(`57352d74c`)에 이 자리를 메웠다 — PC 만 남아 있었다.★
                  ★이름은 새로 짓지 않는다★ 같은 패널의 타임라인 표·[자산군] 칩이 이미
                  쓰는 PC 한 벌(`marketAssetLabel`)이 정한다 — 두 탭이 한 말을 한다.
                  값이 없으면 그 함수가 `-` 를 돌려주고, 표 밖의 값은 원문을 그대로
                  적는다(§178 — '기타'로 뭉개지 않는다).
                  ★칼럼으로 세운 근거는 실측이다(`_measure_tlacpc.cjs` · 배율 4종)★
                  이 표는 자산군 없이도 이미 가로로 넘친다(560px 서랍 · 보이는 칸
                  516/512/508/503px 안에 708/814/919/1025px). 그래서 두 후보를 다 쟀다 ::
                  ⓐ 칼럼 추가(종목 다음) — 자산군 칸이 콘텐츠 264~313px 에 앉아
                    **네 배율 전부에서 100% 보인다**(49.09/56.44/63.81/71.16px 중 전부).
                    늘어난 넘침(49~71px)은 이미 0px 보이던 오른쪽 칼럼들 뒤에 붙는다 —
                    보이던 것을 가리지 않는다.
                  ⓑ 폰처럼 「계좌」 칸 윗줄에 붙이기 — 가로는 0px 이지만 줄 높이가
                    25.5 → 37.5px 로 자라 보이는 줄이 **5.57 → 3.79줄**로 줄었다.
                    자산군이 없는 줄까지 같이 낮아진다. 그래서 ⓐ 를 골랐다. */}
              <td className="py-1 px-1.5 text-[0.625rem] text-slate-500 whitespace-nowrap">
                {marketAssetLabel(it.asset_class)}
              </td>
              {/* 계좌 — 서버가 이미 보내 주던 `broker`·`account_no` 를 표가 안 그리고
                  있었다. 실계좌를 둘 이상 붙인 고객은 거절된 줄이 어느 계좌 것인지
                  알 수 없어, 엉뚱한 계좌를 껐다 켜던 자리다. 좁은 칸이라 잘리므로
                  전문은 title 로 남긴다(사유 칸과 같은 방식). */}
              <td className="py-1 px-1.5 text-[0.625rem] text-slate-400">
                {account
                  ? <div className="max-w-[9rem] truncate" title={account}>{account}</div>
                  : <span className="text-slate-600">-</span>}
              </td>
              <td className={`py-1 px-1.5 font-semibold whitespace-nowrap ${side.cls}`}>{side.label}</td>
              <td className="py-1 px-1.5 text-right font-mono text-slate-300 whitespace-nowrap">{fmtNum(it.qty)}</td>
              <td className="py-1 px-1.5 text-right font-mono text-slate-300 whitespace-nowrap">{fmtNum(it.price)}</td>
              <td className="py-1 px-1.5 text-right font-mono text-slate-300 whitespace-nowrap">
                {it.filled_qty > 0 || it.filled_price > 0 ? fmtNum(it.filled_price) : '-'}
                {partial && (
                  <div className="text-[0.5625rem] font-normal text-alpha-300" title="주문 수량 중 실제로 체결된 수량">
                    {partial}
                  </div>
                )}
              </td>
              <td className="py-1 px-1.5 text-right font-mono text-[0.625rem] text-slate-500 whitespace-nowrap">{it.order_no || '-'}</td>
              {/* 사유 — 서버가 이미 보내 주던 `message` 를 표가 안 그리고 있었다.
                  「거절」만 보이고 왜 거절인지 몰라 같은 주문을 또 내던 자리다.
                  길면 잘리므로 전문은 title(마우스를 올리면 뜬다)로 남긴다. */}
              <td className="py-1 px-1.5 text-[0.625rem] text-slate-400">
                {reason
                  ? <div className="max-w-[15rem] truncate" title={reason}>{reason}</div>
                  : <span className="text-slate-600">-</span>}
              </td>
              {/* 경로 — 그 줄을 **누가 냈는가**(`source`). 서버가 종전부터 보내 주던 칸을
                  두 기기가 **한 곳도** 읽지 않았다(PC 0 · 폰 0). 그래서 「거절 · 삼성전자 ·
                  매수」 한 줄을 보고 **제가 손으로 낸 주문인지, 전략이 물타기로 낸
                  주문인지**를 가릴 길이 없었다. [구분]이 이것을 대신하지 못한다 —
                  백엔드가 실제로 적는 이벤트는 reject(14)·fail(11)·submit(9)·fill(5) 가
                  대부분이고 그 값들은 경로를 한 글자도 말하지 않는다.
                  ★맨 끝에 세운 근거는 실측이다(`_measure_tlsrc.cjs` · 배율 4종)★
                  이 표는 이미 가로로 넘쳐 스크롤된다(보이는 칸 516/512/508/503px 안에
                  757/870/983/1096px). 두 후보를 다 쟀다 ::
                  ⓐ 「구분」 바로 뒤 — 경로 칸은 네 배율 전부 100% 보이지만 **이미 보이던
                    칸을 가린다** :: 계좌 129.39→88.87(115%) · 102.11→30.33(130%) ·
                    50.81→**0**(145%) · 자산군 71.16→41.92(145%) · 방향 22.97→0(115%).
                    지난 회차가 세운 「자산군」과 그 앞 회차가 세운 「계좌」를 되무른다.
                  ⓑ 맨 끝(「사유」 뒤) — 기존 열한 칸의 보이는 폭이 **1px도 안 줄었다**
                    (lost 0건 · 네 배율 전부). 줄 높이도 그대로다(25.5/29.17/32.92/36.52).
                  그래서 ⓑ 를 골랐다. 대신 「구분」 알약 tooltip 이 같은 말을 한 번 더
                  한다(위) — 가로 0px.
                  ★그 뒤에 «어느 전략이 냈는가»(`instance_name`)를 같은 줄로 붙였다★
                  「경로」는 길의 갈래만 말해서 같은 갈래의 전략 둘이 같은 낱말이 된다 —
                  폰은 2026-09-28(`0a832ad16`)에 이름을 세웠고 PC 만 0곳이었다.
                  ★자리는 오프스크린 실측으로 골랐다(`_measure_tlinstpc.cjs` ·
                  `_tlinstpc_measured.json` · 배율 4종 × 사유 길이 2종 = 여덟 자리 ·
                  이름은 고객이 짓는 값이라 14자 긴 꼴로 쟀다)★
                  · ⓐ 이 칸의 **둘째 줄** → 줄 높이가 24→34(100%) · 33.59→49.59px(145%)
                    로 자라 보이는 줄이 6.38→4.50 · 6.69→4.53 으로 **여덟 자리 전부**
                    2줄 가까이 줄었다. 탈락.
                  · ⓓ 폰처럼 「사유」 칸 머리 → 줄은 안 늘지만 그 칸이 `max-w-[15rem]
                    truncate` 라 **사유가 잘린다** :: 긴 사유에서 보이는 글자가 사유
                    본문 31자 → 12자(머리 18자가 이름). 고객이 찾아온 그 글자다. 탈락.
                  · ⓔ 이 자리(경로 뒤 같은 줄) → 여덟 자리 전부 줄 높이 **그대로**,
                    보이는 줄 그대로, 사유 글자 **1자도 안 줄었다**. 자라는 것은 이
                    마지막 칸의 폭뿐이고(52→161px @100%) 그 칸은 이미 네 배율 전부
                    0px 보이던 자리라 **보이던 칸 손실 0건**이다. 그래서 ⓔ 다. */}
              <td className="py-1 px-1.5 text-[0.625rem] text-slate-500 whitespace-nowrap">
                {tradeSourceLabel(it.source)}
                {instanceName && (
                  <span className="ml-1 text-[0.5625rem] text-slate-600">{instanceName}</span>
                )}
              </td>
            </tr>
          )
        })}
      </LogTableFrame>
    </div>
  )
}

// ── 표 프레임 (로딩/오류/빈/데이터 + 더보기) ─────────────────────────────────
// ── 전략 · 체결 타임라인 서브탭 ───────────────────────────────────────────────
/*
  ★왜 생겼나(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ)★ `GET /api/audit/my-timeline` 을 읽는 자리가
  **폰 2곳 · PC 0곳**이었다. 폰에는 화면(`app/timeline.tsx`)과 들어가는 문
  (`app/settings.tsx:1036` 「전략 · 체결 타임라인」)이 다 있는데, PC 로만 쓰는 고객은
  「내가 언제 이 예약매매를 걸었나 · 전략이 언제 멈췄나」 를 물을 자리가 0곳이었다.

  ★알림함이 이미 덮는 절반을 또 만들지 않았다★ PC 알림함(`/api/notifications`)은
  같은 감사 소스를 합쳐 주므로 BUY·SELL·CANCEL 은 PC 에도 이미 선다
  (`notifications.py:253`). 비어 있던 것은 **그 밖의 이벤트** — `UserActivityEvent`
  (예약매매 등록 `scheduled_strategy.py:1179` · AI 코파일럿 · 온보딩 · 라이선스)다.
  그 행은 PC 로만 쓰는 고객도 만들고 있는데 읽을 자리가 없었다.

  ★첫 조각이다★ 폰이 가진 자산군·유형 칩과 검색은 아직 없다(기간 셋만 둔다).
  제목·부제는 **서버가 한국어로 만들어 보낸 것**을 그대로 적는다 — 이 화면이 짓는
  문장은 0개다(`audit_service._event_title`·`_event_subtitle`).

  ★시각은 이 패널의 다른 두 탭과 같은 `fmtTime` 이고, 그 `fmtTime` 이 이제 **KST 한
  벌**이다(2026-09-27 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑵)★ 폰이 같은 목록을 `timelineTimeText`
  (KST 고정)로 적는데 여기만 기기 시간대였다 — 같은 체결이 두 기기에서 다른 시각으로
  섰고 PC 쪽에는 어긋난 줄을 알 방법이 0곳이었다(시간대가 한 글자도 없었다).
  이제 세 탭이 `lib/scheduledFailAt.kstLogStampLabel` 한 벌을 쓴다.
*/
function TimelineTab({ loggedIn }: { loggedIn: boolean }) {
  const [days, setDays] = useState<number>(7)
  const [st, setSt] = useState<ListState<TimelineItem>>(emptyListState<TimelineItem>())
  /** 첫 조회를 **끝냈는가** / **성공했는가** — '모른다' 를 '없다' 로 그리지 않기 위한 두 칸. */
  const [attempted, setAttempted] = useState(false)
  const [fetched, setFetched] = useState(false)
  /** 다음 쪽 cursor(ISO). 서버가 준 `next_cursor` 를 그대로 되돌려 보낸다. */
  const [cursor, setCursor] = useState<string | null>(null)
  /** 「종목/이벤트 검색」 — ★손에 든 목록 위에서만 거른다★ 서버에 다시 묻지 않으므로
      기간 칩과 달리 `load()` 를 다시 돌리지 않는다(폰과 같은 규칙이다). */
  const [query, setQuery] = useState('')
  /** 자산군 칩 — ★검색어와 달리 **서버에 다시 묻는다**★ 폰과 같은 규칙이다.
      손에 든 50건 위에서 거르면 「국내주식 3건」이라 적고도 90일 안에 40건이 있는
      회가 생긴다(§178). 그래서 `load()` 의 의존성 배열에 들어간다. */
  const [assetFilter, setAssetFilter] = useState<TimelineAssetFilter>('all')
  /** 서버가 말해 준 «이 고객의 기록에 있는 자산군». ★`undefined` 로 시작한다★
      — 안 물어본 회·이 칸을 안 주는 옛 백엔드를 「한 건도 없다」로 읽지 않는다(§178).
      첫 쪽에서만 갱신한다: [더 보기] 가 칩 줄을 손가락 밑에서 움직이지 않게. */
  const [assetPresent, setAssetPresent] = useState<string[] | undefined>(undefined)
  /** [구분] 셀렉트 — ★자산군 칩과 같은 규칙이다★ 서버에 **다시 묻는다**.
      손에 든 50건 위에서 거르면 「매수정지 0건」이라 적고도 90일 안에 그 줄이 있는
      회가 생긴다(§178) — 검색칸(`filterTimelineItems`)이 정확히 그 한계다. */
  const [eventFilter, setEventFilter] = useState('')
  /** 서버가 말해 준 «이 고객의 기록에 있는 구분». ★`undefined` 로 시작한다★
      — 안 물어본 회·이 칸을 안 주는 옛 백엔드를 「한 건도 없다」로 읽지 않는다(§178). */
  const [eventPresent, setEventPresent] = useState<string[] | undefined>(undefined)
  /** 세울 칩과 줄을 그릴지 — 두 번 세지 않는다(같은 인자로 두 번 부르면 갈릴 자리가 생긴다). */
  const assetChips = useMemo(
    () => timelineAssetFilters(assetPresent, assetFilter),
    [assetPresent, assetFilter],
  )
  const assetChipsVisible = useMemo(
    () => timelineAssetChipsVisible(assetChips, assetFilter),
    [assetChips, assetFilter],
  )
  /** 세울 갈래와 칸을 그릴지 — 위 칩과 같은 꼴로 두 번 세지 않는다. */
  const eventOptions = useMemo(
    () => timelineEventFilters(eventPresent, eventFilter),
    [eventPresent, eventFilter],
  )
  const eventSelectVisible = useMemo(
    () => timelineEventSelectVisible(eventOptions, eventFilter),
    [eventOptions, eventFilter],
  )
  /** 눌러서 여는 상세 — ★서버에 다시 묻지 않는다★ 손에 든 줄의 칸만 그린다(폰과 같다). */
  const [selectedItem, setSelectedItem] = useState<TimelineItem | null>(null)

  // ★Esc 로 닫는다★ 이 모달은 높이 20rem 짜리 하단 서랍 «위» 에 뜨는 fixed 판이라,
  //   서랍 밖을 눌러 닫으려 하면 서랍 자체가 먼저 닫힌다(BottomLogDrawer:30 의 배경판).
  //   닫는 길은 [✕] · 이 모달의 배경 · Esc 셋이다.
  useEffect(() => {
    if (!selectedItem) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelectedItem(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selectedItem])

  const load = useCallback(async (before: string | null) => {
    if (!loggedIn) { setSt(notLoadedState<TimelineItem>()); return }
    setSt((s) => before
      ? { ...s, loadingMore: true, moreFailure: null }
      : { ...s, loading: true, failure: null, moreFailure: null })
    try {
      const resp = await fetchMyTimeline({
        days, limit: PAGE_SIZE, before: before || undefined,
        asset_class: timelineAssetParam(assetFilter),
        event_types: timelineEventParam(eventFilter),
      })
      setSt((s) => {
        // ★cursor 페이징이다★ 서버가 `ts < before` 로 자르므로 offset 페이징(`applyLogsPage`)
        // 처럼 겹친 줄을 거를 일이 없다 — 이어 붙이면 된다.
        const items = before ? [...s.items, ...resp.items] : resp.items
        return {
          items,
          // ★총 건수는 서버가 말해 주지 않는다★ 0 으로 둔다 — `logsMoreView` 가 그 회에
          // 「기간 내 N건」 을 적지 않고 **본 줄 수만** 적는다(§178).
          total: 0,
          loading: false,
          loadingMore: false,
          failure: null,
          moreFailure: null,
          hasMore: resp.has_more,
          served: items.length,
        }
      })
      if (!before) setAssetPresent(resp.asset_classes)
      // ★첫 쪽에서만 갱신한다★ [더 보기] 가 칸의 갈래를 손가락 밑에서 바꾸지 않게.
      if (!before) setEventPresent(resp.events)
      setCursor(resp.next_cursor)
      setFetched(true)
    } catch (e) {
      // ★못 물어본 것을 '이력이 없다' 로 단정하지 않는다★ 그러면 고객은 제 기록이
      // 지워진 줄 알거나, 이미 걸어 둔 예약매매를 또 건다.
      // ★읽던 줄은 지우지 않는다★ [더보기] 한 번이 막혔다고 위 표를 치우지 않는다.
      const f = classifyLogsFailure(e, '타임라인')
      setSt((s) => s.items.length > 0 && before
        ? { ...s, loading: false, loadingMore: false, moreFailure: f }
        : { ...s, loading: false, loadingMore: false, failure: f })
      if (!before) setFetched(false)
    } finally {
      setAttempted(true)
    }
  }, [days, assetFilter, eventFilter, loggedIn])

  useEffect(() => { setCursor(null); load(null) }, [load])

  /* ★거르는 술어도 폰과 **같은 몸**이다★ `lib/timelineListState.ts` 사본
     (`check_qty_text_parity.py` 가 갈라지는 것을 막는다). */
  const shown = filterTimelineItems(st.items, query)

  /* ★빈 상태가 무엇을 사실로 말해도 되는지★ 폰과 **같은 몸**이 정한다.
     ★`searchQuery` 를 실제로 넘긴다★ 종전에는 빈 문자열을 넘겨 「"삼성" 검색 결과
     없음」 갈래(`noMatch`)가 한 번도 닿지 않는 죽은 판정이었다. 이제 받은 줄은 있는데
     검색어가 다 걸러낸 회와, 애초에 못 받은 회를 **다른 문장**으로 가른다(§178). */
  const emptyView = timelineEmptyView({
    attempted, fetched, received: st.items.length, visible: shown.length, searchQuery: query, days,
  })

  return (
    <div className="flex flex-col gap-1.5 h-full">
      <div className="shrink-0 flex items-center gap-1.5 flex-wrap">
        <span className="text-[0.625rem] text-slate-500">기간</span>
        {TIMELINE_DAYS_OPTIONS.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDays(d)}
            className={`px-2 py-0.5 rounded text-[0.625rem] font-semibold border transition-colors ${
              days === d
                ? 'bg-alpha-500/20 border-alpha-500/40 text-alpha-300'
                : 'bg-navy-800 border-navy-600 text-slate-500 hover:text-slate-300'
            }`}
          >
            {d}일
          </button>
        ))}
        {/* ★자산군 칩★ 표·차례·글자는 `lib/timelineListState.TIMELINE_ASSET_FILTERS` 한 벌이고
            폰과 같은 몸이다(`check_qty_text_parity.py` 가 갈라지는 것을 막는다).
            ★이름은 새로 짓지 않았다★ 「자산군」은 이 표의 열 이름이고, 칩의 툴팁·읽는 이름은
            PC 자산군 한 벌(`lib/assetClassLabel.marketAssetLabel`)이 정한다 — 깃발·기호만
            그려 두면 마우스 없이는 무엇인지 알 길이 0곳이다. */}
        {/* ★칩은 «내 기록에 있는 갈래» 만 선다★ (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ)
            표·차례·글자는 여전히 `TIMELINE_ASSET_FILTERS` 한 벌이고, 그중 무엇을
            세울지만 서버가 말해 준 `asset_classes` 가 고른다. 좁힐 것이 하나뿐이면
            줄 자체(이름표까지)를 안 그린다 — 판정은 이웃 [🔐 접속] 탭과 같은 함수다. */}
        {assetChipsVisible && (
          <span className="text-[0.625rem] text-slate-500">자산군</span>
        )}
        {assetChipsVisible && assetChips.map((f) => {
          const name = f.id === 'all' ? f.label : marketAssetLabel(f.id)
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setAssetFilter(f.id)}
              title={name}
              aria-label={name}
              aria-pressed={assetFilter === f.id}
              className={`px-2 py-0.5 rounded text-[0.625rem] font-semibold border transition-colors ${
                assetFilter === f.id
                  ? 'bg-alpha-500/20 border-alpha-500/40 text-alpha-300'
                  : 'bg-navy-800 border-navy-600 text-slate-500 hover:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          )
        })}
        {/* ★구분으로 좁히기★ 라우트 `event_types` 는 **처음부터 있었는데** 그 칸을 보내는
            화면이 두 기기에 0곳이었다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ · `git grep` 으로
            셌다). 그래서 「내가 언제 이 예약매매를 걸었나」·「전략이 언제 멈췄나」를 찾으려면
            90일 목록을 [더 보기] 로 훑어야 했다 — 옆 검색칸은 **손에 든 쪽** 위에서만 거르므로
            다음 쪽에 있는 줄은 「BUY」를 쳐도 안 나온다(§178).
            ★칩이 아니라 셀렉트다★ 이 바는 이미 2줄이고(`TIMELINE_DAYS_OPTIONS` 머리주석의
            오프스크린 실측) 갈래가 열일곱이라 칩으로는 접힌다 — 이웃 [📈 매매] 탭의
            [구분]·[자산군]이 같은 까닭으로 셀렉트다.
            ★앞에 라벨 글자를 안 세운다★ 첫 갈래 「구분 전체」가 이름표 노릇을 하고, 보조기기용
            `aria-label` 은 둔다(이웃 탭과 같은 수).
            ★열일곱을 통째로 박지 않는다★ 서버 `events` 로 **내 기록에 있는 것만** 세운다.
            좁힐 것이 하나뿐이면 칸 자체를 안 그린다 — 판정은 자산군 칩과 같은 함수다. */}
        {eventSelectVisible && (
          <select
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            aria-label="구분으로 좁히기"
            className="ml-1 bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5 text-[0.625rem] text-slate-300"
          >
            {eventOptions.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        )}
        {/* ★검색은 서랍 안에서 한 칸만 쓴다★ 기간 칩 줄에 같이 세운다 — 이 패널이 사는
            하단 서랍은 높이 20rem 이라 줄을 하나 더 만들면 표가 그만큼 짧아진다.
            줄이 넘치면 부모의 `flex-wrap` 이 아래로 떨어뜨린다(잘리지 않는다). */}
        <label className="flex items-center gap-1 bg-navy-800 border border-navy-600 rounded px-1.5 py-0.5">
          <span aria-hidden className="text-[0.625rem] text-slate-500">🔍</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={TIMELINE_SEARCH_PLACEHOLDER}
            aria-label={TIMELINE_SEARCH_PLACEHOLDER}
            className="bg-transparent outline-none text-[0.625rem] text-slate-200 placeholder:text-slate-600 w-[13rem]"
          />
          {!!query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="검색어 지우기"
              className="text-[0.625rem] text-slate-500 hover:text-slate-300"
            >
              ✕
            </button>
          )}
        </label>
        <span className="ml-auto text-[0.625rem] text-slate-500">
          주문 · 전략 일시정지 · 예약매매 등록 · AI 코파일럿 사용 기록
        </span>
      </div>

      {/* ★프레임에 «그릴 목록» 을 넘긴다★ 프레임은 `state.items.length === 0` 으로 빈 상태를
          가르고 `logsMoreView` 에 그 수를 넘겨 「N건을 보고 있습니다」를 적는다. 거른 뒤의
          수를 안 넘기면 두 가지가 동시에 틀린다 :: ⓐ 검색어가 다 걸러낸 회에 **표만 비고
          「"…" 검색 결과 없음」이 0픽셀**이다(위 `noMatch` 가 또 죽은 판정이 된다)
          ⓑ 두 줄만 그려 놓고 「50건을 보고 있습니다」라고 적는다(§178 — 안 그린 것을 셌다).
          ★`hasMore` 는 손대지 않는다★ 서버가 더 있다고 한 것은 검색어와 무관한 사실이고,
          고객은 [더보기] 로 다음 쪽을 받아 그 안에서 더 찾을 수 있어야 한다. */}
      <LogTableFrame
        loggedIn={loggedIn}
        state={{ ...st, items: shown }}
        emptyIcon="🕒"
        emptyText={emptyView.title ?? ''}
        emptyHint={emptyView.description ?? ''}
        onRetry={() => { setCursor(null); load(null) }}
        onMore={() => load(cursor)}
        columns={['시각', '내용', '종목', '자산군', '인스턴스']}
        colClass={['', '', '', '', 'text-right']}
      >
        {shown.map((it, i) => (
          /* ★줄을 눌러 상세를 연다★ 프레임(`LogTableFrame`)은 `children` 을 그대로 받으므로
             이 `onClick` 은 이 탭의 줄에만 붙는다 — 접속 기록·매매 로그 탭은 0줄 바뀐다.
             ★마우스가 없어도 열린다★ `tr` 은 기본 포커스 대상이 아니라 `tabIndex` 를 주고
             Enter·Space 를 같은 갈래로 보낸다(Space 는 스크롤을 먹으므로 막는다). */
          <tr
            key={`${it.ts ?? '-'}#${it.type}#${i}`}
            onClick={() => setSelectedItem(it)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedItem(it) }
            }}
            tabIndex={0}
            aria-label={`${it.title || '-'} 상세 보기`}
            className="border-t border-navy-800 hover:bg-navy-800/40 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-alpha-500/60"
          >
            <td className="py-1 px-1.5 whitespace-nowrap text-slate-400">{fmtTime(it.ts)}</td>
            <td className="py-1 px-1.5">
              <div className={`font-semibold ${timelineTypeCls(it.type, it.raw)}`}>{it.title || '-'}</div>
              {!!it.subtitle && <div className="text-[0.625rem] text-slate-500">{it.subtitle}</div>}
            </td>
            {/* ★「005930」 만 서던 칸(조각 ᵈʳᵛ-ᵗˡˢʸᵐⁿᵐ)★ 감사 기록의 `symbol` 은 종목
                **코드**다 — 국내주식 고객은 제 기록에서 무슨 종목을 샀는지 코드로
                외워야 알 수 있었다. 🔔 알림함은 이미 이름을 되찾아 적는데(서버
                `_symbol_text`) 이 표만 코드였다.
                ★꼴은 바로 위 「매매 로그」 탭의 같은 칸과 한 벌이다★ 이름을 앞에,
                코드를 작은 글씨로 뒤에 — 이 서랍은 560px 에 다섯 칸이라 「{이름}({코드})」
                한 줄로는 칸이 밀린다. 코드를 버리지 않는 까닭은 고객센터에 물을 때
                쓰는 값이 그것이기 때문이다.
                ★모르면 종전 그대로다(§178)★ 이름이 없거나 낡은 서버(칸 없음)면
                코드만, 코드도 없으면 `-` 다. */}
            <td className="py-1 px-1.5 text-slate-300">
              {it.symbol_name || it.symbol || '-'}
              {!!it.symbol_name && !!it.symbol && (
                <span className="ml-1 font-mono text-[0.5625rem] text-slate-600">{it.symbol}</span>
              )}
            </td>
            {/* ★영문 원문을 고객에게 내밀지 않는다(조각 ᵈʳᵛ-ᵗˡᵃᶜ)★ 종전에는 `it.asset_class` 를
                그대로 찍어 이 칸에 `us_stock`·`kr_futures`·`spot` 이 섰다 — 바로 위 [자산군] 칩이
                같은 값을 「해외주식」이라 부르는데 표는 영문이라, 같은 패널이 한 자산군을 두 말로
                불렀다. 이름은 이 패널이 이미 칩 툴팁에 쓰는 PC 자산군 한 벌(`marketAssetLabel`)이 정한다.
                ★모르는 값은 지어내지 않는다(§178)★ 표 밖의 값은 그 함수가 원문을 그대로 돌려주고,
                값이 아예 없으면 종전처럼 `-` 다. */}
            <td className="py-1 px-1.5 text-slate-500">{marketAssetLabel(it.asset_class)}</td>
            <td className="py-1 px-1.5 text-right text-slate-500">
              {it.instance_id != null ? `#${it.instance_id}` : '-'}
            </td>
          </tr>
        ))}
      </LogTableFrame>

      {/* ── 상세 모달 ──────────────────────────────────────────────────────────
          ★왜 표만으로는 안 되는가(조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶ⁱⁱⁱ)★ 이 표는 560px 서랍에 다섯
          칸을 눌러 담느라 보충 줄(`subtitle`)이 0.625rem 으로 접히고, 서버가 준
          **원본(`raw`)은 PC 에 0곳**이었다 — 고객센터가 「그때 무슨 값이 왔습니까」를
          물으면 PC 고객은 답할 자리가 없었다(폰 고객은 이 모달을 읽어 준다).
          ★`fixed` 여야 한다★ 이 패널은 `overflow-hidden` 인 20rem 서랍 안이라
          흐름 안에 그리면 잘린다. `z-[60]` 은 서랍(`z-[56]`)보다 위이고 이 앱의 다른
          모달들과 같은 층이다. */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="w-[30rem] max-w-[94vw] max-h-[80vh] bg-navy-950 border border-navy-600 rounded-xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={selectedItem.title || '타임라인 상세'}
          >
            <div className="shrink-0 flex items-start gap-2 px-3 py-2 border-b border-navy-800">
              <div className="flex-1 min-w-0">
                <div className={`text-xs font-semibold ${timelineTypeCls(selectedItem.type, selectedItem.raw)}`}>
                  {selectedItem.title || '-'}
                </div>
                {/* ★[구분]은 이 화면이 짓지 않는다★ 위의 [구분] 고르기가 이미
                    `timelineEventLabel` 한 벌로 한국어를 적는다 — 여태 이 줄만 영문
                    원문(`STRATEGY_...`)이어 고객이 상세의 구분을 고르기 글자와 맞출 수
                    없었다. ★모르는 유형은 원문 그대로★(§178) · 폰과 **같은 몸**이다. */}
                <div className="text-[0.625rem] text-slate-500">{timelineEventLabel(selectedItem.type)}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="닫기"
                className="shrink-0 text-slate-500 hover:text-slate-200 text-xs leading-none px-1"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2 flex flex-col gap-1">
              {/* ★줄 표는 이 화면이 짓지 않는다★ `lib/timelineListState.timelineDetailRows`
                  한 벌이고 폰 모달과 **같은 몸**이다(`check_qty_text_parity.py` 가 막는다).
                  ★시각만 이 화면 잣대다★ 위 표·옆 두 탭과 같은 `fmtTime`(KST)을 넘긴다 —
                  모달이 표와 다른 시각을 적으면 같은 줄을 두 번 다르게 말하는 것이다. */}
              {timelineDetailRows(selectedItem, fmtTime(selectedItem.ts)).map((r) => (
                <div key={r.label} className="flex items-start gap-2 py-0.5 border-b border-navy-900 last:border-b-0">
                  <span className="shrink-0 w-20 text-[0.625rem] text-slate-500">{r.label}</span>
                  <span className="flex-1 min-w-0 text-[0.6875rem] text-slate-200 break-all whitespace-pre-wrap">
                    {r.value}
                  </span>
                </div>
              ))}

              {/* ★없는 것을 빈 상자로 그리지 않는다(§178)★ 서버가 `raw` 를 싣는 갈래는
                  일부다(`audit_service.py:304`·`:343`) — 안 온 회에 「원본 데이터」라는
                  제목만 세우면 '원본이 비었다' 로 읽힌다. 온 회에만 상자를 세운다. */}
              {selectedItem.raw !== undefined && selectedItem.raw !== null && (
                <div className="mt-1 rounded bg-navy-900/60 border border-navy-800 p-2">
                  <div className="text-[0.625rem] text-slate-500 mb-1">{TIMELINE_DETAIL_RAW_LABEL}</div>
                  <pre className="text-[0.625rem] text-slate-400 whitespace-pre-wrap break-all font-mono">
                    {JSON.stringify(selectedItem.raw, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

interface LogTableFrameProps<T> {
  loggedIn: boolean
  state: ListState<T>
  emptyIcon: string
  emptyText: string
  emptyHint: string
  columns: string[]
  colClass: string[]
  onRetry: () => void
  onMore: () => void
  children: ReactNode
}

function LogTableFrame<T>({
  loggedIn, state, emptyIcon, emptyText, emptyHint, columns, colClass, onRetry, onMore, children,
}: LogTableFrameProps<T>) {
  // ── 목록 아래 한 줄 ── 갈래·문구는 `lib/logsMoreView.ts` 한 벌이 정한다.
  // ★갈래를 여기서 먼저 구한다★ 아래 훅이 이 값을 봐야 해서다(훅은 조기 return 앞에 와야 한다).
  const more = logsMoreView({
    shown: state.items.length,
    total: state.total,
    hasMore: state.hasMore,
    loadingMore: state.loadingMore,
    moreFailure: state.moreFailure,
  })

  // ★[다시 시도] 를 화면 안으로 끌어온다★ 고객은 [더보기] 를 누르려 이미 바닥에 있는데,
  // 실패줄(네 줄)이 버튼(한 줄) 자리를 밀어내 늘어난 만큼이 보이는 칸 아래로 나간다.
  // 실측(`_measure_mylogs_morerow.cjs` · 서랍 실물 복제 · 큰글씨 100·115·130·145%):
  // 목록이 75 / 86 / 97 / 108px 자라는데 보이는 칸은 152~184px 뿐이라 **네 배율 전부에서
  // [다시 시도] 가 0px** — 한 픽셀도 안 보였다. 붉은 제목 윗부분만 보이고 다시 시도할
  // 방법은 더 내려야 나왔다. 열쇠는 실패가 «새로» 붙을 때만 값이 된다(그 외에는 null).
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const revealKey = logsMoreRevealKey(more)
  useEffect(() => {
    if (!revealKey) return
    const el = scrollRef.current
    if (!el) return
    // 실패줄은 스크롤 칸의 **마지막** 요소다 — 바닥으로 보내면 네 줄이 다 들어온다.
    el.scrollTop = el.scrollHeight
  }, [revealKey])

  // 미로그인 정직 안내
  if (!loggedIn) {
    return (
      // ★넘침 안전장치★ 이 패널이 사는 곳은 h-80 짜리 하단 서랍(BottomLogDrawer:31)이고
      // 위아래가 전부 overflow-hidden 이다. justify-center 만 있으면 내용이 길어질 때
      // 위아래가 스크롤 없이 잘린다 — 아래 실패 갈래(:412)가 이미 쓰는 형태를 그대로 쓴다.
      // 내용이 짧으면 렌더가 한 픽셀도 안 바뀌고, 길면 잘리는 대신 스크롤이 생긴다.
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center [justify-content:safe_center] gap-1.5 text-center py-10">
        <div className="text-3xl">🔒</div>
        <div className="text-xs font-semibold text-slate-300">로그인이 필요합니다</div>
        <div className="text-[0.625rem] text-slate-500">내 기록은 회원 본인 계정에만 조회됩니다.</div>
      </div>
    )
  }

  // 로딩 스켈레톤 (최초 로드)
  if (state.loading) {
    return (
      <div className="flex-1 flex flex-col gap-1 overflow-hidden">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-6 bg-navy-900/60 rounded animate-pulse" />
        ))}
      </div>
    )
  }

  // 조회 실패 — 갈래별로 정직 표기. ★어느 갈래도 '없습니다' 라고 말하지 않는다★
  if (state.failure) {
    const f = state.failure
    const icon = f.kind === 'offline' ? '📡' : f.kind === 'unavailable' ? '🛠️' : '⚠️'
    return (
      // ★[다시 시도]는 접히지 않는 바닥칸에 둔다★ 이 패널이 사는 곳은 높이 20rem 짜리
      // 하단 서랍(BottomLogDrawer)이고 위아래가 전부 overflow-hidden 이라 스크롤이 없다.
      // 실측(Electron 오프스크린, 서랍 실물 복제): 사유·버튼이 서랍 밖으로 밀려
      // 100% 51px · 115% 41px · 130% 31px · 145% 22px 잘렸고 버튼은 통째로 사라졌다 —
      // 조회가 실패했는데 다시 시도할 방법이 없었다. 본문만 스크롤시키고 버튼은 고정한다.
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center [justify-content:safe_center] gap-2 text-center py-4 px-2">
          <div className="text-2xl">{icon}</div>
          <div className="text-xs font-semibold text-loss">{f.title}</div>
          {/* max-w-[360px] 는 그대로 둔다(안 잰 것을 바꾸지 않는다). 다만 글자는 이제 rem 이라
              배율을 따라가고, 360px 은 그대로이므로 줄 수가 늘어난다 — 부모(:412)가
              min-h-0 overflow-y-auto 라 세로는 스크롤이 먹는다(위 ① 증명). */}
          <div className="text-[0.625rem] text-slate-400 max-w-[360px] leading-relaxed">{f.hint}</div>
          {f.detail && (
            <div className="text-[0.625rem] text-slate-600 max-w-[80%] break-words">{f.detail}</div>
          )}
        </div>
        <div className="shrink-0 pt-1.5 flex justify-center">
          <button
            type="button"
            onClick={onRetry}
            className="px-3 py-1 rounded bg-navy-800 border border-navy-600 text-[0.625rem] text-slate-300 hover:bg-navy-700"
          >
            다시 시도
          </button>
        </div>
      </div>
    )
  }

  // 빈 상태
  if (state.items.length === 0) {
    return (
      // ★넘침 안전장치★ 위 미로그인 갈래와 같은 이유다(서랍 h-80 · overflow-hidden).
      // emptyHint 는 max-w-[360px](px) 안에서 줄이 늘어나므로 배율을 올리면 세로로 자란다.
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center [justify-content:safe_center] gap-1.5 text-center py-10">
        <div className="text-3xl">{emptyIcon}</div>
        <div className="text-xs font-semibold text-slate-300">{emptyText}</div>
        <div className="text-[0.625rem] text-slate-500 max-w-[360px] leading-relaxed">{emptyHint}</div>
      </div>
    )
  }

  // 데이터 표
  return (
    <div ref={scrollRef} className="flex-1 overflow-auto min-h-0 rounded-md border border-navy-800">
      <table className="w-full text-[0.6875rem] border-collapse">
        <thead className="sticky top-0 z-10 bg-navy-900">
          <tr className="text-[0.625rem] text-slate-500">
            {columns.map((c, i) => (
              <th key={c} className={`py-1.5 px-1.5 font-semibold whitespace-nowrap ${colClass[i] || 'text-left'}`}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {/* ── 목록 아래 한 줄 ── (갈래는 위에서 이미 구했다)
          ★다음 쪽이 막혀도 위의 표는 그대로 남는다★ 실패를 `moreFailure` 로 갈라
          뒀기 때문이다(프레임 위쪽 `state.failure` 갈래로 가면 표가 통째로 사라진다). */}
      {(() => {
        if (more.stage === 'hidden') return null
        if (more.stage === 'end') {
          // 「여기가 끝」을 말해 준다 — 버튼이 없어진 것과 다 본 것은 다른 말이다(§178).
          return (
            <div className="p-2 text-center text-[0.625rem] text-slate-600">{more.label}</div>
          )
        }
        return (
          <div className="p-2 flex flex-col items-center gap-1">
            {more.note && (
              <div className="text-[0.625rem] font-semibold text-loss text-center">{more.note}</div>
            )}
            {more.hint && (
              <div className="text-[0.625rem] text-slate-400 max-w-[360px] text-center leading-relaxed">{more.hint}</div>
            )}
            {more.detail && (
              <div className="text-[0.625rem] text-slate-600 max-w-[80%] break-words text-center">{more.detail}</div>
            )}
            <button
              type="button"
              disabled={more.stage === 'loading'}
              onClick={onMore}
              className="px-4 py-1 rounded bg-navy-800 border border-navy-600 text-[0.625rem] font-semibold text-slate-300 hover:bg-navy-700 disabled:opacity-50"
            >
              {more.label}
            </button>
          </div>
        )
      })()}
    </div>
  )
}

// ── 메인 패널 ────────────────────────────────────────────────────────────────
type SubTab = 'access' | 'trade' | 'timeline'

export default function MyLogsPanel() {
  const [sub, setSub] = useState<SubTab>('trade')
  const loggedIn = !!getAuthToken()

  return (
    <div className="panel h-full overflow-hidden flex flex-col p-2 gap-1.5">
      {/* ── 헤더 ── */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="leading-tight min-w-0">
          <div className="text-xs font-bold text-alpha-400">📜 내 기록</div>
          {/*
            큰글씨(접근성) 배율은 rem 에만 걸린다 — 종전의 9px 고정 클래스는 안 커졌다.
            (★그 클래스명을 이 주석에 그대로 적지 않는다★ 남은 자리를 세는 grep 에 잡히고,
             Tailwind 가 주석까지 훑어 쓰지도 않는 유틸을 CSS 에 다시 만든다.)
            바로 윗줄 제목(`text-xs`)은 이미 커지고 있어 배율을 올릴수록 부제만 제자리였다.
            `text-[0.5625rem]`(=9px, ㋿⁵⁰ 이 만든 유틸 재사용) 로 바꾼다.
            실측(㋿⁵⁵ · `_measure_mylogs.cjs` · Electron 오프스크린 + 빌드된 실제 CSS):
              · 칸 폭은 배율과 무관한 px 상수다 — `BottomLogDrawer.tsx:31 w-[560px] max-w-[94vw]`,
                `electron/main.ts:325 minWidth:1280` 이라 94vw=1203px > 560 → max-w 는 안 걸린다.
                즉 글자만 커지고 칸은 그대로인 최악의 조합인데도 아래대로 여유가 남는다.
              · 100% 에서 px 와 rem 이 소수점까지 동일(부제폭 260.53 · 높이 11.25) — 기본 화면 0픽셀 변화.
              · 9 → 10.35 / 11.7 / 13.05px, 부제폭 260.53 → 377.77px.
              · 잘림 8/8 케이스 중 0건. 최악(145%)에서도 헤더 칸 515.44px 중 137.67px 이 남는다.
                `truncate` 는 유지한다 — 실제로는 안 걸리는 안전망이지만 문구가 길어질 때를 위해 남긴다.
              · 패널 세로 넘침 0건(`panelOverflow` 전 케이스 0).
          */}
          <div className="text-[0.5625rem] text-slate-500 truncate">
            본인 접속 기록과 시스템 트레이딩 매매 로그를 조회합니다 (READ-ONLY)
          </div>
        </div>
      </div>

      {/* ── 서브탭 ── */}
      {/* ★탭이 셋이 되었다★ 서랍 폭은 `BottomLogDrawer:31` 의 `w-[560px]` 고정이고
          큰글씨 배율은 rem 글자만 키운다 — 넘칠 때 잘리는 대신 줄을 바꾸게 한다
          (세 탭이 한 줄에 들어가는 회에는 렌더가 한 픽셀도 안 바뀐다). */}
      <div className="shrink-0 flex items-center gap-0.5 flex-wrap">
        {([
          { id: 'access', label: '🔐 접속 기록' },
          { id: 'trade', label: '📈 매매 로그' },
          /* ★글자는 폰 원문 그대로다★ 폰 설정의 그 문(`app/settings.tsx:1036`)과
             화면 제목(`app/timeline.tsx:241`)이 쓰는 「전략 · 체결 타임라인」이다 —
             이 회차가 새로 지은 어휘는 0개다. */
          { id: 'timeline', label: '🕒 전략 · 체결 타임라인' },
        ] as { id: SubTab; label: string }[]).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSub(t.id)}
            className={`px-3 py-1 rounded-md text-[0.6875rem] font-semibold transition-colors ${
              sub === t.id
                ? 'bg-navy-800 text-slate-200 border border-navy-700'
                : 'text-slate-500 hover:text-slate-300 border border-transparent'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── 본문 ── */}
      <div className="flex-1 overflow-hidden min-h-0">
        {sub === 'access' && <AccessLogsTab loggedIn={loggedIn} />}
        {sub === 'trade' && <TradeLogsTab loggedIn={loggedIn} />}
        {sub === 'timeline' && <TimelineTab loggedIn={loggedIn} />}
      </div>
    </div>
  )
}
