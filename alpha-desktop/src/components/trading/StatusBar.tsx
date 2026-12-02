import { useState, useEffect } from 'react'
import { fetchMarketIndices, fetchMarketSession, indexQuoteFromResponse, type MarketSessionResponse } from '../../api/backend'
import HelpModal from '../modals/HelpModal'
import RemoteSupportModal from '../modals/RemoteSupportModal'
import BottomLogDrawer from '../logs/BottomLogDrawer'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { indexQuoteView } from '../../lib/indexQuoteState'
import { marketBadgeView, type BadgeMarket } from '../../lib/marketSessionBadge'
import { afterHoursWindowToday, isWithinAfterHours, type AfterHoursTodayField } from '../../lib/afterHoursWindow'
import { kstClockLabel } from '../../lib/scheduledFailAt'
import { statusBarVersionChip, type UpdaterPhase } from '../../lib/statusBarVersionChip'
import { UPDATE_CHECK_EVENT } from '../system/UpdateNotice'
import { isCoinAssetClass, type AssetClass } from '../../types'

type IndexQuote = { value: number; change: number } | null

// ★KRX 전용이다★ 아래 시간표(09:00~15:30 · 시간외 16:00~18:00)는 한국거래소의 것이다.
// 미국주식 인스턴스에서는 이 판정을 배지로 옮기지 않는다 — `marketBadgeView` 가
// `market` 을 보고 거른다(옮기면 우리 낮에 닫혀 있는 미국장을 '장중' 이라고 말한다).
// ★이것만으로는 휴장일을 모른다★ 여기는 **토·일만** 휴장으로 친다 — 평일 공휴일에는
// '장중' 이 된다. 휴장일 진실원본은 백엔드(`GET /api/market/session`)이고, 그것을 받으면
// 아래 `marketBadgeView` 가 이 판정을 덮는다. 못 받았을 때의 되돌아갈 자리로 남긴다.
// ★시간외 단일가 창만은 ⟪그 날만 다른 회⟫ 를 서버가 말해 준다★ 평소 16:00~18:00 은
// 여기 기본값으로 두고, 수능일처럼 그 창이 밀리는 날은 `after_hours_today` 를 쓴다
// (`lib/afterHoursWindow` 머리말 — 종전에는 수능일 **16:30~17:00** · 어느 장도 열려
//  있지 않은 30분에 「시간외」 를 붉게 적었다). 달력은 여기 베끼지 않는다.
function getKstMarketState(afterToday?: AfterHoursTodayField | null): { state: 'regular' | 'after' | 'closed'; label: string; color: 'profit' | 'loss' | 'muted' } {
  // Intl.DateTimeFormat 으로 OS timezone 무관하게 KST 시각 직접 추출
  // (이전 구현은 getTimezoneOffset + getUTCHours 조합에서 9시간 누락 버그 발생)
  const now = new Date()
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  const parts = fmt.formatToParts(now)
  const hour = parseInt(parts.find(p => p.type === 'hour')?.value ?? '0', 10)
  const minute = parseInt(parts.find(p => p.type === 'minute')?.value ?? '0', 10)
  const weekday = parts.find(p => p.type === 'weekday')?.value ?? ''

  if (weekday === 'Sat' || weekday === 'Sun') {
    return { state: 'closed', label: '휴장', color: 'muted' }
  }
  const minutes = hour * 60 + minute
  // 정규장 09:00-15:30 KST
  if (minutes >= 9 * 60 && minutes <= 15 * 60 + 30) {
    return { state: 'regular', label: '장중', color: 'profit' }
  }
  // 시간외 단일가 — 평소 16:00~18:00 · 그 날만 다르면 서버가 준 창(수능일 17:00~18:00).
  if (isWithinAfterHours(minutes, afterHoursWindowToday(afterToday))) {
    return { state: 'after', label: '시간외', color: 'loss' }
  }
  return { state: 'closed', label: '장 마감', color: 'muted' }
}

interface StatusBarProps {
  // 코인 인스턴스일 때 KOSPI/KOSDAQ 지수를 숨긴다 (코인엔 무의미). 기본 false=주식.
  hideIndices?: boolean
  // 지금 보고 있는 인스턴스의 자산군. 장 상태 배지가 **이 시장**을 말한다.
  // 미설정이면 종전대로 국내주식(KRX)으로 본다.
  assetClass?: AssetClass
}

/**
 * 자산군 → 장 상태를 물을 시장.
 * ★모르는 값을 `kr_stock` 으로 조용히 바꾸는 자리가 아니다★
 * 국내 선물·옵션(`kr_futures`·`kr_options`)은 KRX 파생 시간표(09:00~**15:45**)라
 * 주식과 다르다. 종전에는 그 둘도 `kr_stock` 으로 물었고, 그래서 **15:30~15:45 ·
 * 실제로 열려 있는 파생 정규장에 「장 마감」이라고 적었다.** 이제 서버가
 * 그 자산군을 답한다(`routes/market.py:_SESSION_MARKETS` ·
 * `services/market_hours.KR_DERIVATIVES`).
 * ★여기서 시간표를 계산하지 않는다★ 진실원본은 백엔드 하나다 — 물을 이름만 고른다.
 */
function badgeMarketOf(ac: AssetClass | undefined): BadgeMarket {
  if (ac === 'us_stock') return 'us_stock'
  if (ac === 'kr_futures') return 'kr_futures'
  if (ac === 'kr_options') return 'kr_options'
  return 'kr_stock'
}

export default function StatusBar({ hideIndices = false, assetClass }: StatusBarProps) {
  const [time, setTime] = useState(new Date())
  const [kospi, setKospi] = useState<IndexQuote>(null)
  const [kosdaq, setKosdaq] = useState<IndexQuote>(null)
  const [showHelp, setShowHelp] = useState(false)      // 궁금사항 모달
  const [showRemote, setShowRemote] = useState(false)  // 원격요청 모달
  // §178 — 지금 그리고 있는 지수가 '지금 값' 인지. 판정은 lib/indexQuoteState.ts.
  const [serverStale, setServerStale] = useState<boolean | null>(null)
  const [fetchFailed, setFetchFailed] = useState(false)
  // 거래시간 판정(휴장일 반영). 못 받으면 null — 그때는 PC 시각으로 그리고 그 사실을 밝힌다.
  const [session, setSession] = useState<MarketSessionResponse | null>(null)
  // ★서버가 준 ⟪그 날의 시간외 창⟫ 을 함께 넘긴다★ 없으면 평소 창이다(§178).
  const local = getKstMarketState(session?.after_hours_today)
  // 코인은 이 배지를 그리지 않는다(24시간). 그 밖에는 자산군이 시장을 정한다.
  const badgeMarket = badgeMarketOf(assetClass)
  const market = marketBadgeView(session, local, badgeMarket)

  // ── ★왼쪽 하단 버전 칩 (회장님 지시 2026-10-14)★ ──────────────────────────
  // "내 프로그램에도 버전 넘버가 왼쪽 하단에 뜨면 좋을것 같아. 항상 최신버전인지
  //  아닌지를 확인할수 있게끔." — 버전은 main(app.getVersion())만 안다:
  //  종전 오른쪽의 하드코딩 'v17.1' 은 사실이 아니었다 — 지우고 이 칸으로 옮겼다(§178).
  const [appVersion, setAppVersion] = useState<string | null>(null)
  // 업데이트 소식 — 자동 확인(30분 주기)·타이틀바 배지·이 칸의 클릭이 모두 같은 통로로 온다.
  const [updater, setUpdater] = useState<{ phase: UpdaterPhase; version?: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    // 못 받으면 아무것도 적지 않는다 — 버전을 지어내면 CS 가 엉뚱한 걸 확인한다(§178).
    void window.electronAPI?.getAppInfo?.()
      .then((i) => { if (!cancelled && i?.version) setAppVersion(i.version) })
      .catch(() => { /* 구버전 main 과 섞이면 답이 없다 */ })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    // 확인 결과는 우측 하단 UpdateNotice 가 팝업으로 말하고, 이 칸은 라벨만 바꾼다.
    const off = window.electronAPI?.onUpdater?.((e) => setUpdater({ phase: e.phase, version: e.version }))
    return off
  }, [])

  useEffect(() => {
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다 (가려진 동안 시계도 멈춘다 — 복귀 시 즉시 재동기화)
    return setVisibleInterval(() => setTime(new Date()), 1000)
  }, [])

  // KOSPI/KOSDAQ 실데이터 (backend /api/market/indices). 장 외 시간엔 polling 멈춤.
  // 코인 인스턴스(hideIndices)면 지수를 안 쓰므로 아예 조회하지 않는다(불필요 네트워크 절감).
  useEffect(() => {
    if (hideIndices) return
    let cancelled = false
    const load = async () => {
      try {
        const data = await fetchMarketIndices()
        if (cancelled) return
        // `fetchMarketIndices` 는 실패를 던지지 않고 null 을 준다 — 그것도 '못 받음' 이다.
        if (!data) { setFetchFailed(true); return }
        // ★`value` 를 읽는다(Q-179 후속 — 종전 `price` 는 백엔드에 없는 칸이라 화면이 죽었다)★
        const kq = indexQuoteFromResponse(data.kospi)
        const dq = indexQuoteFromResponse(data.kosdaq)
        if (kq) setKospi(kq)
        if (dq) setKosdaq(dq)
        // 서버가 마지막 정규장 스냅샷으로 답했는지를 그대로 들고 온다(만들지 않는다).
        setServerStale(data.stale ?? null)
        setFetchFailed(false)
      } catch {
        // backend 없거나 인증 실패 시 값을 지우지 않는다 — 지우면 아무것도 못 본다.
        // 대신 아래에서 '최종' 표식을 달아 지금 값이 아님을 밝힌다(§178).
        if (!cancelled) setFetchFailed(true)
      }
    }
    load()
    // 장중에만 5초 polling, 장외엔 60초
    const interval = local.state === 'regular' ? 5_000 : 60_000
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(load, interval)
    return () => { cancelled = true; stop() }
  }, [local.state, hideIndices])

  // 거래시간(휴장일 반영) — 코인 인스턴스는 이 배지를 안 그리므로 조회하지 않는다.
  // 1분이면 09:00 개장·15:30 마감 경계를 놓치지 않는다(계산만 하는 응답이라 가볍다).
  useEffect(() => {
    if (hideIndices) return
    let cancelled = false
    // ★인스턴스를 갈아탄 순간 낡은 시장의 판정을 남기지 않는다★ 새 응답이 오기 전
    // 한 프레임 동안 국내장 '장중' 이 미국주식 화면에 그대로 서 있게 된다.
    setSession(null)
    const load = async () => {
      const data = await fetchMarketSession(badgeMarket)
      // ★못 받으면 마지막 판정을 지운다★ 지수와 다르다. 지수는 값이 사라지면 볼 것이
      // 없어지지만, 장 상태는 지워도 PC 시각 판정이 남는다 — 낡은 서버 판정을 붙들면
      // 개장·마감이 지난 뒤에도 그대로 적힌다.
      if (!cancelled) setSession(data)
    }
    load()
    const stop = setVisibleInterval(load, 60_000)
    return () => { cancelled = true; stop() }
    // 인스턴스를 갈아타면 시장이 바뀐다 — 낡은 시장의 판정을 그대로 들고 있지 않는다.
  }, [hideIndices, badgeMarket])

  // ★낡은 값에는 등락 색을 쓰지 않는다★ 초록 ▲ 는 숫자보다 강하게 '방금 올랐다'
  // 고 말한다. 지금 움직임이 아닌 값에 그 색을 쓰면 화면이 거짓말을 한다(§178).
  const quote = indexQuoteView({
    hasQuote: kospi !== null || kosdaq !== null,
    serverStale,
    fetchFailed,
  })
  const indexColor = (chg?: number) =>
    chg === undefined || !quote.live ? 'text-slate-500' : chg >= 0 ? 'text-profit' : 'text-loss'
  const indexArrow = (chg?: number) => (chg === undefined ? '' : chg >= 0 ? '▲' : '▼')
  const indexValue = (q: IndexQuote) => (q && Number.isFinite(q.value) ? q.value.toFixed(2) : '--')
  const indexChange = (q: IndexQuote) => (q && Number.isFinite(q.change) ? Math.abs(q.change).toFixed(2) : '')

  return (
    <div className="flex items-center justify-between bg-navy-900 border-t border-navy-700 px-4 py-1 shrink-0">
      <div className="flex items-center gap-6">
        {/* ★왼쪽 하단 버전 칩 (회장님 지시 2026-10-14)★ — 항상 보이는 버전 넘버.
            누르면 타이틀바의 [v…] 배지와 같은 길로 «지금 바로» 업데이트를 확인한다.
            무슨 문구를 띄울지는 lib/statusBarVersionChip 한 곳이 정한다
            (아직 아무 소식도 없으면 버전만 적는다 — '최신'이라 지어내지 않는다, §178). */}
        {appVersion && (() => {
          const chip = statusBarVersionChip(appVersion, updater?.phase ?? null, updater?.version ?? null)
          return (
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent(UPDATE_CHECK_EVENT))}
              title={chip.title}
              className={`shrink-0 whitespace-nowrap font-mono text-xxs transition-colors hover:opacity-80 ${
                chip.tone === 'ok' ? 'text-profit' : chip.tone === 'alert' ? 'text-warn' : 'text-slate-500'
              }`}
            >
              {chip.label}
            </button>
          )
        })()}
        {/* 코인 인스턴스면 KOSPI/KOSDAQ·장중여부(KRX 기준)를 숨기고 코인 표시로 대체.
            주식 인스턴스면 기존대로 지수 + 장 상태 표시. */}
        {hideIndices ? (
          <div className="flex items-center gap-1.5">
            <span className="text-xxs font-bold text-warn">₿ 코인</span>
            <span className="text-xxs text-slate-500">24시간 거래</span>
          </div>
        ) : (
          <>
            {/* KOSPI */}
            <div className="flex items-center gap-2">
              <span className="text-xxs text-slate-500">KOSPI</span>
              <span className="text-xs font-mono text-slate-200">{indexValue(kospi)}</span>
              <span className={`text-xxs font-mono ${indexColor(kospi?.change)}`}>
                {indexArrow(kospi?.change)} {indexChange(kospi)}
              </span>
            </div>
            {/* KOSDAQ */}
            <div className="flex items-center gap-2">
              <span className="text-xxs text-slate-500">KOSDAQ</span>
              <span className="text-xs font-mono text-slate-200">{indexValue(kosdaq)}</span>
              <span className={`text-xxs font-mono ${indexColor(kosdaq?.change)}`}>
                {indexArrow(kosdaq?.change)} {indexChange(kosdaq)}
              </span>
            </div>
            {/* §178 — 지금 값이 아닌 지수에는 사유를 단다. 정상 수신 중엔 렌더되지 않는다. */}
            {quote.badge && (
              <span
                role="status"
                title={quote.title ?? undefined}
                className="text-xxs text-slate-500 border border-slate-700 rounded px-1 leading-tight"
              >
                {quote.badge}
              </span>
            )}
            {/* Market status — 휴장일은 백엔드 달력(`/api/market/session`), 시간외는 KST 시각. */}
            <div className="flex items-center gap-1.5" title={market.title}>
              <div className={`w-1.5 h-1.5 rounded-full ${market.color === 'profit' ? 'bg-profit animate-pulse' : market.color === 'loss' ? 'bg-loss' : 'bg-slate-500'}`} />
              <span className={`text-xxs ${market.color === 'profit' ? 'text-profit' : market.color === 'loss' ? 'text-loss' : 'text-slate-400'}`}>
                {market.label}
              </span>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center gap-4">
        {/* Time */}
        {/* ★바로 왼쪽 장 상태 배지와 **같은 시간대**여야 한다★ 그 배지는
            `getKstMarketState()`·`marketBadgeView` 둘 다 KST 로 못 박아 낸다.
            여기만 기기 시간대면 기기 시계가 KST 가 아닌 고객의 한 줄에 두 시간대가
            섞인다(「장중」 옆에 새벽 두 시). 규칙은 `lib/scheduledFailAt` 한 벌이다. */}
        <span className="text-xxs font-mono text-slate-500" title="한국거래소 시간(KST)">
          {kstClockLabel(time)}
        </span>

        {/* 고객지원 — 전화번호 + 원격요청 + 궁금사항 (회장님 지시: 전화 옆 원격요청·궁금사항) */}
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-xxs text-slate-500">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 11.9 19.79 19.79 0 01.07 3.29 2 2 0 012 1.11h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L6.09 8.9a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z"/>
            </svg>
            고객센터
          </span>
          <button
            onClick={() => setShowRemote(true)}
            title="원격 지원 요청 — 상담원이 원격으로 초기 설정을 도와드립니다"
            className="text-xxs text-slate-400 hover:text-alpha-400 transition-colors"
          >
            🖥️ 원격요청
          </button>
          <button
            onClick={() => setShowHelp(true)}
            title="궁금사항 · 도움말 (자주 묻는 질문, 기기 변경 시 데이터 이전)"
            className="text-xxs text-slate-400 hover:text-alpha-400 transition-colors"
          >
            ❓ 궁금사항
          </button>
          {/* #44: '내 기록'을 별도 줄 대신 이 상태바 칸에 포함 (펼치면 오버레이) */}
          <BottomLogDrawer />
        </div>

        {/* 종전 하드코딩 'v17.1' — 사실이 아니었다. 2026-10-14 회장님 지시로
            왼쪽 하단 진짜 버전 칩(lib/statusBarVersionChip)으로 옮겼다. */}
      </div>

      {showRemote && <RemoteSupportModal onClose={() => setShowRemote(false)} />}
      {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
    </div>
  )
}
