// WILD_SNIPER 시스템 트레이딩 봇 패널 (v9 — 2026-05-11)
//
// 활성 인스턴스(코인 자산군) 의 봇 상태/통계/포지션/거래 표시 + 시작/중지.
// 5초 폴링 — 인스턴스 sync 와 별도.

import { useEffect, useState, useCallback } from 'react'
import { useAppStore } from '../../store/useAppStore'
import {
  getSniperConfig,
  getSniperStatus,
  getSniperTrades,
  startSniper,
  stopSniper,
  type SniperConfigDto,
  type SniperSnapshot,
  type SniperTrade,
} from '../../api/backend'
import { brokerAssetClass } from '../../types'
import { toastSuccess, toastError, toastWarn } from '../Toast'
import { usePolling } from '../../hooks/usePolling'
import {
  sniperPanelState,
  sniperStaleNote,
  sniperStalePositionsNote,
  sniperStaleValuesNote,
} from '../../lib/sniperPanelState'
import {
  SNIPER_SYMBOL_CHIPS,
  SNIPER_TRADE_LIMIT_INITIAL,
  SNIPER_TRADE_ROWS,
  sniperSymbolMoreNote,
  sniperTradeMoreView,
} from '../../lib/sniperTradeList'
import { apiErrorText } from '../../lib/apiErrorText'
import { sniperPriceText, sniperQtyText, sniperQuoteCurrency, sniperSectionTitle } from '../../lib/sniperPriceText'
import { sniperExitReasonLabel } from '../../lib/sniperExitReasonLabel'
import { sniperTrailingTag, sniperHighLabel, sniperElapsedText } from '../../lib/sniperPositionTag'
import { sniperHaltNotice } from '../../lib/sniperHaltNotice'
import { sniperLastHaltView, type SniperLastHaltRecord } from '../../lib/sniperLastHalt'
import { sniperConfigLoadNote, sniperConfigSummary } from '../../lib/sniperConfigSummary'
import { sniperCumulativePnl, sniperCumulativePnlTile } from '../../lib/sniperCumulativePnl'
import { sniperTradeLedgerEmptyNote, sniperWinRateText, sniperWinRateTile } from '../../lib/sniperTradeLedgerNote'
import { sniperSignalsTodayNote } from '../../lib/sniperSignalsToday'
import { sniperTradeLoadView } from '../../lib/sniperTradeLoad'
import { sniperStopFailView, sniperStopSuccessView } from '../../lib/sniperStopResult'

export default function WildSniperPanel() {
  const instances = useAppStore((s) => s.instances)
  const activeId = useAppStore((s) => s.activeInstanceId)
  const active = instances.find((i) => i.id === activeId)
  const ac = active ? (active.assetClass ?? brokerAssetClass(active.brokerType)) : undefined
  const isCrypto = ac === 'crypto' || ac === 'futures' || ac === 'spot'

  const [snap, setSnap] = useState<SniperSnapshot | null>(null)
  // ★[▶ 시작] 은 저장된 설정(없으면 백엔드 기본값)으로 봇을 띄운다★ 그 설정을 보여 주는
  //   화면이 여태 0곳이었다 — 얼마씩·어떤 한도로 도는지, 실계좌인지 테스트넷인지를
  //   고객이 누르기 «전에» 알아야 한다. 못 읽었으면 숫자를 대신 적지 않는다(§178).
  const [cfg, setCfg] = useState<SniperConfigDto | null>(null)
  const [cfgFail, setCfgFail] = useState<string | null>(null)
  // ★가격 단위는 봇이 알려 준 값만 쓴다(§178)★ 스냅샷이 없으면 `null` → 단위를 안 적는다.
  const quote = sniperQuoteCurrency(snap)
  // ★정지 사유는 엔진 내부 토큰이다★ 그대로 찍지 않고 고객 말로 옮긴다(§178: 모르는 사유는 원문 그대로).
  const halt = sniperHaltNotice(snap)
  // ★서버가 재시작되면 «왜 멈췄는지» 가 함께 사라졌다★ 레지스트리는 프로세스
  //   메모리라 `snapshot` 이 `null` 이 된다. 백엔드가 설정 행에 남겨 둔 사유를
  //   그 자리에 세운다 — 스냅샷이 있으면 그쪽이 지금 상태라 이 배너는 그리지 않는다.
  const [lastHalt, setLastHalt] = useState<SniperLastHaltRecord | null>(null)
  const pastHalt = snap ? null : sniperLastHaltView(lastHalt)
  const [trades, setTrades] = useState<SniperTrade[]>([])
  // ★`pnlTotal`★ 봇 스냅샷의 `stats.pnl_total` 은 백엔드 메모리라 재시작마다 0 이 된다.
  //   재시작을 넘어 사는 누적 실현손익은 DB(`sniper_bot_trades`)에 있고 이 응답이 준다.
  //   ★못 쟀으면 `null`★ — 0 으로 채우지 않는다(§178). 규칙은 `sniperCumulativePnl` 한 곳.
  const [tradeStats, setTradeStats] = useState<{
    total: number; win: number; winRate: number
    pnlTotal: number | null; pnlMeasured: boolean
  }>({ total: 0, win: 0, winRate: 0, pnlTotal: null, pnlMeasured: false })
  // ★조각 ㋼′★ 지금까지 **몇 건을 달라고 했는지**. [더 보기] 가 이 값을 늘린다.
  //   폴링(`usePolling`)도 이 값을 그대로 다시 보내야 5초 뒤에 표가 도로 줄지 않는다.
  const [tradeLimit, setTradeLimit] = useState(SNIPER_TRADE_LIMIT_INITIAL)
  const [loadingMore, setLoadingMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [liquidateOnStop, setLiquidateOnStop] = useState(true)
  // 폴링이 한 번이라도 응답했는지 / 마지막 요청이 실패했는지 — 화면이 `0` 을 측정값처럼
  // 그리지 않게 하려면 '못 읽었다' 를 값과 따로 들고 있어야 한다.
  const [answered, setAnswered] = useState(false)
  const [failed, setFailed] = useState(false)
  // ★못 읽었다는 사실만으로는 고객이 할 일을 모른다★ 던져진 값을 그대로 들고 있다가
  //   화면이 «왜» 못 읽었는지 말한다(`sniperUnreachableNote`). 해석하지 않는다.
  const [failError, setFailError] = useState<unknown>(null)
  // ★조각 ㉻★ 폴링이 실패해도 `snap` 은 지우지 않는다(지우면 깜빡인다). 대신 **언제 받은
  // 값인지**를 들고 있다가, 못 읽는 동안 화면이 그 시각을 밝힌다 — 낡은 값을 지금 값처럼
  // 그리지 않기 위해서다(§178). `now` 는 폴링마다 갱신해 '몇 분 전' 이 멈추지 않게 한다.
  const [snapAt, setSnapAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  // ★장부는 봇 상태와 **다른 라우트**다★ 여태 둘을 `Promise.all` 로 묶어서, 장부만
  //   죽은 회에도 봇 스냅샷·진행 포지션·마지막 멈춤 사유까지 통째로 「못 읽었다」가
  //   됐다(반대로 스냅샷이 손에 남아 있으면 «지금 읽은» 값 위에 거짓 낡음 경고가
  //   붙었다). 갈라 받고 죽은 칸만 사유를 말한다 — 규칙은 `sniperTradeLoad` 한 곳.
  const [tradesAnswered, setTradesAnswered] = useState(false)
  const [tradesFailed, setTradesFailed] = useState(false)
  const [tradesFailError, setTradesFailError] = useState<unknown>(null)
  const [tradesAt, setTradesAt] = useState<number | null>(null)

  const poll = useCallback(async (limit?: number) => {
    const want = limit ?? tradeLimit
    setNow(Date.now())
    if (!active?.backendId || !isCrypto) {
      setSnap(null)
      setSnapAt(null)
      setLastHalt(null)
      setAnswered(false)
      setFailed(false)
      setFailError(null)
      setTrades([])
      setTradesAnswered(false)
      setTradesFailed(false)
      setTradesFailError(null)
      setTradesAt(null)
      return
    }
    // ★`allSettled` 다★ 하나가 터져도 다른 칸의 답은 버리지 않는다.
    const [sr, tr] = await Promise.allSettled([
      getSniperStatus(active.backendId),
      getSniperTrades(active.backendId, want),
    ])
    if (sr.status === 'fulfilled') {
      const s = sr.value
      setSnap(s.snapshot)
      setLastHalt(s.last_halt ?? null)
      // 스냅샷이 실제로 손에 들어온 시각만 적는다 — 응답은 왔는데 스냅샷이 없으면
      // (한 번도 안 돌린 봇) 낼 '기준 시각' 도 없다.
      setSnapAt(s.snapshot ? Date.now() : null)
      setAnswered(true)
      setFailed(false)
      setFailError(null)
    } else {
      // 백엔드 미인증/미연결. ★조용히 무시하지 않는다★ — 삼키면 화면이 `0` 과 '정지' 를
      // 측정 결과처럼 그린다(§178). 못 읽었다는 사실을 상태로 남겨 화면이 사유를 말한다.
      // ★사유도 버리지 않는다★ 서버가 404·400 으로 답한 회를 「연결을 확인하세요」라고
      //   말하면 고객이 영영 안 풀릴 일을 계속 다시 시도한다.
      setFailed(true)
      setFailError(sr.reason)
    }
    if (tr.status === 'fulfilled') {
      const t = tr.value
      setTrades(t.trades)
      setTradeLimit(want)
      setTradeStats({
        total: t.total, win: t.win_count, winRate: t.win_rate,
        pnlTotal: typeof t.pnl_total === 'number' ? t.pnl_total : null,
        pnlMeasured: t.pnl_total_measured === true,
      })
      setTradesAnswered(true)
      setTradesFailed(false)
      setTradesFailError(null)
      setTradesAt(Date.now())
    } else {
      // ★손에 남은 장부는 지우지 않는다★ 지우면 깜빡이고, 마지막으로 확인된 청산마저
      //   못 보게 된다. 대신 «언제 것인지» 를 화면이 밝힌다(`sniperTradeLoadView`).
      setTradesFailed(true)
      setTradesFailError(tr.reason)
    }
  }, [active, isCrypto, tradeLimit])

  // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
  usePolling(poll, 5000)

  // 설정은 5초마다 바뀌는 값이 아니다 — 인스턴스가 바뀔 때와 시작 직후에만 읽는다.
  const loadConfig = useCallback(async () => {
    if (!active?.backendId || !isCrypto) {
      setCfg(null)
      setCfgFail(null)
      return
    }
    try {
      setCfg(await getSniperConfig(active.backendId))
      setCfgFail(null)
    } catch (e) {
      // ★삼키지 않는다★ 못 읽은 채 블록을 비워 두면 '한도가 없다' 로 읽힌다.
      setCfg(null)
      setCfgFail(apiErrorText(e, '잠시 후 다시 시도해주세요'))
    }
  }, [active, isCrypto])

  useEffect(() => {
    void loadConfig()
  }, [loadConfig])

  // ★조각 ㋼′★ 두 표가 몇 건을 감추고 있는지는 순수 함수 한 벌이 센다
  //   (폰 SNIPER `bd5c416e`·입출금 내역 ㈞·㋟′ 와 같은 처방).
  const shownTrades = trades.slice(0, SNIPER_TRADE_ROWS)
  const tradeMore = sniperTradeMoreView({
    total: tradeStats.total,
    shown: shownTrades.length,
    limit: tradeLimit,
  })
  const symbols = snap?.tracked_symbols ?? []
  const shownSymbols = symbols.slice(0, SNIPER_SYMBOL_CHIPS)
  const symbolMore = sniperSymbolMoreNote(symbols.length, shownSymbols.length)

  // [더 보기] — 다음 `limit` 으로 **다시 조회**한다. 시작/정지 호출 경로는 안 건드린다.
  const loadMoreTrades = async () => {
    if (!tradeMore?.nextLimit || loadingMore) return
    setLoadingMore(true)
    await poll(tradeMore.nextLimit)
    setLoadingMore(false)
  }

  const onStart = async () => {
    if (!active?.backendId) return
    setBusy(true)
    try {
      await startSniper(active.backendId)
      await poll()
      // 시작은 설정 행이 없으면 **기본값으로 만들어 저장한다**(`routes/sniper.py`) —
      // 그러면 `exists` 가 false → true 로 바뀌므로 다시 읽어야 화면이 사실과 맞는다.
      await loadConfig()
      toastSuccess('WILD_SNIPER 가동')
    } catch (e) {
      toastError(`시작 실패: ${apiErrorText(e, '잠시 후 다시 시도해주세요')}`)
    } finally {
      setBusy(false)
    }
  }

  const onStop = async () => {
    if (!active?.backendId) return
    if (!confirm(liquidateOnStop ? '보유 포지션을 시장가로 청산하고 봇을 정지합니다. 계속할까요?' : '봇을 정지합니다 (포지션 유지)?')) return
    setBusy(true)
    try {
      const res = await stopSniper(active.backendId, liquidateOnStop)
      await poll()
      // ★서버가 싣는 두 칸을 읽는다★ 종전에는 본문을 버리고 늘 같은 한 줄만 띄웠다
      //   (판정·문구는 `lib/sniperStopResult` 한 벌 — 여기서 짓지 않는다).
      const v = sniperStopSuccessView(res)
      if (v.kind === 'warn') toastWarn(v.text)
      else toastSuccess(v.text)
    } catch (e) {
      // ★502 는 「정지 실패」가 아니다★ 그 회에는 봇이 이미 멈췄고 청산만 못 한 것이라
      //   ⑴ 화면을 다시 읽어 ⟪가동중⟫ 을 걷고(종전에는 이 갈래에서 `poll()` 이 0건이라
      //   패널이 돌고 있는 것처럼 보였다) ⑵ 서버 문장을 접두사 없이 그대로 적는다.
      const v = sniperStopFailView(e)
      if (v.stopped) {
        await poll()
        toastWarn(v.text)
      } else {
        toastError(v.text)
      }
    } finally {
      setBusy(false)
    }
  }

  if (!active) {
    return (
      <div className="panel h-full p-4 flex items-center justify-center text-xs text-slate-500">
        인스턴스를 선택하면 WILD_SNIPER 가 표시됩니다.
      </div>
    )
  }
  if (!isCrypto) {
    return (
      <div className="panel h-full p-4 flex flex-col items-center justify-center text-center">
        <span className="text-warn text-2xl mb-2">🚀</span>
        <div className="text-xs text-slate-200 font-semibold">WILD_SNIPER — 코인 전용</div>
        <div className="text-xxs text-slate-500 mt-1">
          이 봇은 Binance Spot 등 코인 거래소 인스턴스에서만 작동합니다.
        </div>
      </div>
    )
  }

  const st = sniperPanelState({
    hasBackend: !!active.backendId,
    answered,
    failed,
    hasSnapshot: !!snap,
    failError,
  })
  const running = snap?.running ?? false
  const stats = snap?.stats
  // 누적 PnL 은 봇 메모리가 아니라 DB 에 적힌 청산 거래의 합을 먼저 본다.
  // ★그리는 방식도 폰과 같은 한 벌이다★ 못 잰 회에 타일을 숨기지 않고 «—» 를 적는다
  //   — 숨기면 같은 계좌를 PC 에서 볼 때만 칸이 하나 없고, 왜 없는지도 못 알린다.
  const cumPnlTile = sniperCumulativePnlTile(
    sniperCumulativePnl(tradeStats.pnlTotal, tradeStats.pnlMeasured, stats?.pnl_total),
    quote,
  )
  // 못 읽는 동안 손에 남은 스냅샷을 계속 그리고 있는가 — 그렇다면 언제 것인지,
  // 그리고 **왜** 못 읽는지 말한다. 쥐고 있던 `failError` 를 이 줄에도 넘긴다
  // (아래 장부 칸이 이미 `failError` 를 넘기는 것과 같은 꼴 — 한 화면 두 잣대를 없앤다).
  const stale = sniperStaleNote({ failed, hasSnapshot: !!snap, snapAt, now, failError })
  // ★위의 한 줄은 스크롤과 같이 밀려 올라간다★ 수치 칸·포지션 칸까지 내려온 고객에게도
  //   낡았다는 사실이 보이도록 **그 값 바로 위**에 같은 꼴을 한 줄씩 더 세운다
  //   (판정·문구는 폰과 같은 한 벌 — `sniperPanelState` 머리말).
  const staleValuesNote = sniperStaleValuesNote({ failed, hasSnapshot: !!snap, snapAt })
  // ★세는 일을 화면에 두지 않는다★ 뒷말을 가르는 포지션 수는 화면이 그리는 그 목록에서
  //   센다 — 그리는 수와 줄이 말하는 뒷말이 갈릴 수 없다.
  const stalePositionsNote = sniperStalePositionsNote({
    failed,
    hasSnapshot: !!snap,
    snapAt,
    count: snap?.positions.length ?? 0,
  })
  // 가동 중이면 스냅샷도 같이 넘긴다 — 도는 봇의 한도가 저장값과 어긋나면 밝히기 위해서다.
  const cfgView = sniperConfigSummary(cfg, snap)
  // ★봇이 «실제로 한 일» 을 이 화면에서도 볼 수 있게 한다★ 위 수치 넷은 v9 LEGAL 에서
  //   구조적으로 영영 0 이다(주문을 안 낸다) — 이 봇이 하루에 하는 일은 「🔔 신호 포착」
  //   알림 하나인데, 그것을 말하는 자리가 이 화면에 0곳이었다. 문장은 아침 리포트가
  //   쓰는 그 글자다(`sniperSignalsTodayNote` 머리말). 못 읽은 회·옛 백엔드에서는
  //   `null` 이 와서 줄을 안 그린다 — «못 물어봤다» 를 «0회» 로 바꿔 말하지 않는다.
  const signalsNote = sniperSignalsTodayNote(stats)
  // 「승률」 타일 — 봇 스냅샷 기준. 셀 거래가 0 이면 숫자 대신 사유를 적는다(§178).
  const winRateTile = sniperWinRateTile(
    stats?.trades_total, stats?.win_rate, stats?.trades_win, stats?.trades_loss,
  )
  // 장부만 못 읽은 회 — 봇 상태는 멀쩡히 그리고 **그 칸만** 사유를 말한다.
  const tradeLoad = sniperTradeLoadView({
    failed: tradesFailed,
    answered: tradesAnswered,
    readAt: tradesAt,
    now,
    failError: tradesFailError,
  })
  // ★한 번도 못 읽었으면 건수를 사실로 말하지 않는다(§178)★ `0` 은 측정값이 아니다.
  const ledgerTotal = tradeLoad.counted ? tradeStats.total : undefined

  return (
    <div className="panel h-full flex flex-col overflow-hidden">
      {/* 헤더 */}
      <div className="panel-header shrink-0 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`text-base ${st.showRunState && running ? 'text-profit' : 'text-slate-500'}`}>🚀</span>
          <div>
            <div className="text-xs font-bold text-slate-200">WILD_SNIPER</div>
            <div className="text-xxs text-slate-500">{active.name} · {active.brokerType}</div>
          </div>
        </div>
        {/* ★상태를 못 읽었으면 '정지' 라고 단정하지 않는다★ 봇이 돌고 있을 수 있다. */}
        <div className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xxs border ${
          !st.showRunState
            ? 'bg-navy-800 text-slate-500 border-navy-600 border-dashed'
            : running
              ? 'bg-profit/20 text-profit border-profit/40'
              : 'bg-navy-800 text-slate-500 border-navy-600'
        } ${stale ? 'border-dashed opacity-70' : ''}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${st.showRunState && running ? 'bg-profit' : 'bg-slate-600'}`} />
          {!st.showRunState ? '상태 미확인' : running ? '가동' : '정지'}
          {/* ★단정하지 않는다★ 지금 읽지 못하는 동안의 '가동/정지' 는 마지막으로
              확인된 값이다. 배지를 지우면 고객이 아무것도 못 보므로 값은 남기고
              점선 + `(최종)` 으로 **언제 것인지**만 밝힌다. */}
          {stale && <span className="text-slate-500">(최종)</span>}
        </div>
      </div>

      <div className="flex-1 overflow-auto p-3 space-y-2">
        {halt && (
          <div className="text-xxs text-loss bg-loss/10 border border-loss/30 rounded px-2 py-1.5 leading-relaxed space-y-1">
            {/* ★제목이 이미 무슨 일인지 말한다★ 「자동 정지」를 앞에 붙이면 시작 실패
                (`start_error`)까지 정지라 부르게 된다 — 그건 뜬 적 없는 봇이다. */}
            <div>⚠️ {halt.title}</div>
            {halt.detail && <div className="text-slate-300">{halt.detail}</div>}
            {halt.raw && (
              <div className="text-slate-400 break-all">봇이 남긴 원문: {halt.raw}</div>
            )}
          </div>
        )}

        {/* ★봇이 사라져도 사유는 남는다★ 서버 재시작으로 스냅샷이 없어진 자리에
            지난 정지 사유를 세운다. 「지금 멈춘 상태」가 아니라 「마지막으로
            멈췄던 사유」임을 앞줄에서 분명히 한다 — 둘을 섞으면 안 된다. */}
        {pastHalt && (
          <div className="text-xxs text-loss bg-loss/10 border border-loss/30 border-dashed rounded px-2 py-1.5 leading-relaxed space-y-1">
            <div className="text-slate-400">
              🕘 마지막으로 멈췄던 사유{pastHalt.when ? ` (${pastHalt.when})` : ''} — 서버가 다시 시작되어 봇의 실시간 상태는 남아 있지 않습니다.
            </div>
            <div>⚠️ {pastHalt.notice.title}</div>
            {pastHalt.notice.detail && <div className="text-slate-300">{pastHalt.notice.detail}</div>}
            {/* ★「멈춘 시각」이 아니라 「켜진 시각」이다★ 돌던 중 서버가 내려간 자리는
                언제 내려갔는지를 모른다(`when` 이 없다). 아는 것은 언제부터 켜져
                있었는지뿐이라, 그 사실만 따로 적어 고객이 거래소에서 **어느 구간을**
                뒤져야 하는지 알게 한다 — 위 안내가 「거래소에서 직접 확인하세요」라고만
                하고 구간을 안 주면 확인할 방법이 없다. */}
            {pastHalt.startedAt && (
              <div className="text-slate-400">
                이 봇은 {pastHalt.startedAt} 부터 켜져 있었습니다 — 거래소에서 그 시각 뒤의 체결·포지션을 확인하세요.
              </div>
            )}
            {/* ★여기서 좁혀지는 것은 «구간의 시작» 이 아니라 «언제부터 방치됐는가» 다★
                포지션은 켠 첫날 열렸을 수도 있으니 훑을 시작점은 여전히 위 줄이다.
                이 줄이 말하는 것은 다른 사실이다 — 그 시각까지는 봇이 돌고 있었으므로
                손절·익절이 살아 있었고, 그 뒤로는 아무도 그 포지션을 보지 않았다.
                고객이 지금 얼마나 급한지를 정하는 값이라 따로 적는다.
                ★내려간 시각이라고 말하지 않는다(§178)★ 마지막으로 «확인된» 시각일 뿐,
                그 뒤 언제 내려갔는지는 서버도 모른다. */}
            {pastHalt.lastSeenAt && (
              <div className="text-slate-400">
                적어도 {pastHalt.lastSeenAt} 까지는 돌고 있었습니다 — 그 뒤로는 손절·익절이 동작하지 않았습니다(정확히 언제 내려갔는지는 서버도 모릅니다).
              </div>
            )}
            {pastHalt.tally && <div className="text-slate-400">{pastHalt.tally}</div>}
            {pastHalt.openPositions && (
              <div className="text-slate-400 break-all">
                멈출 때 남아 있던 포지션: {pastHalt.openPositions.join(', ')} — 거래소에서 직접 확인하세요.
              </div>
            )}
            {pastHalt.notice.raw && (
              <div className="text-slate-400 break-all">봇이 남긴 원문: {pastHalt.notice.raw}</div>
            )}
          </div>
        )}

        {/* ★값은 있는데 지금 값이 아닐 때★ 값을 지우지 않고 언제 것인지 밝힌다(조각 ㉻). */}
        {stale && (
          <div className="text-xxs text-warn bg-warn/10 border border-warn/30 border-dashed rounded px-2 py-1.5 leading-relaxed">
            ⏱ {stale}
          </div>
        )}

        {/* ★값이 없으면 무엇을 해야 값이 나오는지 한 줄로 말한다★ */}
        {st.note && (
          <div className="text-xxs text-slate-400 bg-navy-800 border border-navy-600 rounded px-2 py-1.5 leading-relaxed">
            {st.note}
          </div>
        )}

        {/* ★봇을 켜기 전에 「얼마씩·어떤 한도로·누구 돈으로」를 말한다★
            `is_testnet` 의 기본값은 참이라(가상 자금) 손익을 실적으로 읽으면 안 된다. */}
        {cfgFail && (
          <div className="text-xxs text-warn bg-warn/10 border border-warn/30 border-dashed rounded px-2 py-1.5 leading-relaxed">
            ⚠️ {sniperConfigLoadNote(cfgFail)}
          </div>
        )}
        {cfgView && (
          <div className="bg-navy-800 rounded p-2 space-y-1.5">
            <div className="text-xxs text-slate-500">⚙️ 봇 설정 (저장된 값)</div>
            {cfgView.venue && (
              <div
                className={`text-xxs rounded px-2 py-1.5 leading-relaxed border ${
                  cfgView.venue.tone === 'live'
                    ? 'text-loss bg-loss/10 border-loss/30'
                    : 'text-warn bg-warn/10 border-warn/30'
                }`}
              >
                <div>{cfgView.venue.tone === 'live' ? '⚠️' : '🧪'} {cfgView.venue.title}</div>
                <div className="text-slate-300">{cfgView.venue.detail}</div>
              </div>
            )}
            {cfgView.driftNote && (
              <div className="text-xxs text-warn leading-relaxed">⏱ {cfgView.driftNote}</div>
            )}
            {cfgView.defaultsNote && (
              <div className="text-xxs text-slate-400 leading-relaxed">{cfgView.defaultsNote}</div>
            )}
            {cfgView.rows.length > 0 && (
              <div className="space-y-0.5">
                {cfgView.rows.map((r) => (
                  <div key={r.label} className="flex justify-between text-xxs">
                    <span className="text-slate-500">{r.label}</span>
                    <span className="text-slate-200 font-mono">{r.value}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="text-xxs text-slate-500 leading-relaxed">{cfgView.editNote}</div>
          </div>
        )}

        {/* 컨트롤 */}
        <div className="flex items-center gap-2">
          {!running ? (
            <button
              onClick={onStart}
              disabled={busy || !st.canControl}
              className="flex-1 bg-profit hover:bg-profit-700 text-white text-xs font-bold py-2 rounded-lg disabled:opacity-50"
            >
              {busy ? '...' : '▶ 시작'}
            </button>
          ) : (
            <button
              onClick={onStop}
              disabled={busy || !st.canControl}
              className="flex-1 bg-loss hover:bg-blue-500 text-white text-xs font-bold py-2 rounded-lg disabled:opacity-50"
            >
              {busy ? '...' : '⏹ 정지'}
            </button>
          )}
          <label className="flex items-center gap-1 text-xxs text-slate-400">
            <input
              type="checkbox"
              checked={liquidateOnStop}
              onChange={(e) => setLiquidateOnStop(e.target.checked)}
            />
            정지 시 청산
          </label>
        </div>

        {/* 통계 — ★못 읽었으면 아예 그리지 않는다★ `?? 0` 은 측정값이 아니다(§178). */}
        {st.showStats && (
        <>
        {/* ★낡은 회에는 수치 바로 위에서 그 사실을 말한다★ 위의 한 줄은 이미 스크롤 밖이다. */}
        {staleValuesNote && (
          <div className="text-xxs text-warn bg-warn/10 border border-warn/30 border-dashed rounded px-2 py-1.5 leading-relaxed">
            ⏱ {staleValuesNote}
          </div>
        )}
        <div className="grid grid-cols-2 gap-1">
          <Stat label="오늘 거래" value={`${stats?.trades_total ?? 0}회`} />
          <Stat
            label="오늘 PnL"
            value={`${(stats?.pnl_today ?? 0) >= 0 ? '+' : ''}${(stats?.pnl_today ?? 0).toFixed(2)}`}
            sub={quote ?? undefined}
            color={(stats?.pnl_today ?? 0) >= 0 ? 'text-profit' : 'text-loss'}
          />
          {/* ★셀 거래가 없으면 승률을 안 적는다(§178)★ 「0.0%」는 «오늘 다 졌다» 로
              읽힌다 — 판정은 아래 「최근 거래」 머리와 **같은 한 벌**이다
              (`sniperTradeLedgerNote`). 타일은 자리를 지킨다(줄이 어긋나지 않는다). */}
          <Stat label="승률"
                value={winRateTile.value}
                sub={winRateTile.sub} />
          {/* ★못 쟀으면 «—» 를 적고 자리는 지킨다★ 숨기면 왜 없는지를 고객이 알 길이
              없고, 같은 계좌를 폰에서 열었을 때와 칸 수가 달라진다(BACKLOG ˢⁿᵖ-e¹ᵃ¹).
              판정·문구는 폰과 **같은 한 벌**(`sniperCumulativePnlTile`). */}
          <Stat
            label="누적 PnL"
            value={cumPnlTile.value}
            sub={cumPnlTile.sub}
            color={cumPnlTile.tone === 'profit' ? 'text-profit' : cumPnlTile.tone === 'loss' ? 'text-loss' : undefined}
          />
        </div>
        {/* ★이 봇이 오늘 «실제로» 한 일★ 위 넷과 달리 이 줄은 날마다 바뀐다. */}
        {signalsNote && (
          <div className="text-xxs text-slate-400 bg-navy-800 rounded px-2 py-1.5 leading-relaxed">
            🔔 {signalsNote}
          </div>
        )}
        </>
        )}

        {/* 추적종목·포지션·거래 — ★개수를 사실로 말해도 될 때만 그린다★
            못 읽은 채 「진행 포지션 없음」을 찍으면, TP/SL 을 걸고 도는 포지션을
            없다고 단정하게 된다. */}
        {st.showLists && (
        <>
        {/* 추적 종목 */}
        <div className="bg-navy-800 rounded p-2">
          <div className="text-xxs text-slate-500 mb-1">
            📡 추적 종목 ({snap?.tracked_symbols.length ?? 0})
          </div>
          {shownSymbols.length > 0 ? (
            <>
            <div className="flex flex-wrap gap-1">
              {shownSymbols.map((sym) => (
                <span key={sym} className="text-xxs font-mono bg-navy-900 text-slate-300 px-1.5 py-0.5 rounded">
                  {sym}
                </span>
              ))}
            </div>
            {/* ★칩이 잘렸으면 잘렸다고 말한다★ 헤더의 (n) 과 칩 개수가 어긋난 채 두지 않는다. */}
            {symbolMore && (
              <div className="text-xxs text-slate-500 mt-1">{symbolMore}</div>
            )}
            </>
          ) : (
            <div className="text-xxs text-slate-500 text-center py-2">스캐너 가동 후 자동 추적</div>
          )}
        </div>

        {/* 포지션 */}
        <div className="bg-navy-800 rounded p-2">
          <div className="text-xxs text-slate-500 mb-1">
            🎯 {sniperSectionTitle('진행 포지션', snap?.positions.length ?? 0, quote)}
          </div>
          {/* ★여기서 낡으면 가장 위험하다★ 낡은 TP·SL 을 지금 값으로 읽으면 고객은
              손절이 아직 살아 있다고 믿는다. 빈 회도 마찬가지다 — 「없음」 역시 몇 분
              전 근거로 지금을 단정하는 말이라, 뒷말만 갈라 같은 줄을 세운다. */}
          {stalePositionsNote && (
            <div className="text-xxs text-warn bg-warn/10 border border-warn/30 border-dashed rounded px-2 py-1.5 mb-1 leading-relaxed">
              ⏱ {stalePositionsNote}
            </div>
          )}
          {snap?.positions && snap.positions.length > 0 ? (
            snap.positions.map((p) => {
              // ★꼬리표 판정을 화면이 만들지 않는다★ 트레일링이 발동되지 않은 포지션에는
              //   빈 문자열이 와서 칸 자체를 안 그린다(`lib/sniperPositionTag.ts`).
              //   폰 `app/(tabs)/sniper.tsx` 와 같은 한 벌이다 — 갈라지면 같은 포지션을
              //   두 기기로 본 고객이 한쪽에서만 「추적 손절이 걸렸다」를 못 읽는다.
              const trailTag = sniperTrailingTag(p.trailing_armed)
              const elapsedText = sniperElapsedText(p.elapsed_sec)
              return (
              <div key={p.symbol} className="flex justify-between items-start text-xxs py-1 border-t border-navy-700">
                <div>
                  <div className="text-slate-200 font-semibold">
                    {p.symbol}
                    {!!trailTag && <span className="text-warn ml-1">{trailTag}</span>}
                  </div>
                  <div className="text-slate-500 font-mono">
                    {sniperQtyText(p.qty)} @ {sniperPriceText(p.entry_price)}
                  </div>
                  <div className="text-slate-500 font-mono">
                    TP {sniperPriceText(p.tp)} · SL {sniperPriceText(p.sl)}
                  </div>
                </div>
                <div className="text-right">
                  {/* ★경과 시간도 같은 한 벌이 적는다★ 모르는 회(`NaN`·음수)에는 빈
                      문자열이 와서 칸 자체를 안 그린다 — 「0분 0초」라 적으면 「막
                      들어왔다」는 거짓이 된다(`lib/sniperPositionTag.ts`). */}
                  {!!elapsedText && <div className="text-slate-400">{elapsedText}</div>}
                  <div className="text-slate-500 font-mono">{sniperHighLabel()} {sniperPriceText(p.high_price)}</div>
                </div>
              </div>
              )
            })
          ) : (
            <div className="text-xxs text-slate-500 text-center py-2">진행 포지션 없음</div>
          )}
        </div>

        {/* 거래 히스토리 */}
        <div className="bg-navy-800 rounded p-2">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xxs text-slate-500">📜 {sniperSectionTitle('최근 거래', ledgerTotal, quote, '가격·손익')}</span>
            {/* ★셀 거래가 없으면 승률을 안 적는다(§178)★ 「승률 0.0%」는 «다 졌다» 로
                읽힌다 — 이 장부는 구조적으로 0건이다(`sniperTradeLedgerNote` 주석). */}
            {sniperWinRateText(ledgerTotal, tradeStats.winRate) && (
              <span className="text-xxs text-slate-500">
                {sniperWinRateText(ledgerTotal, tradeStats.winRate)}
              </span>
            )}
          </div>
          {/* ★장부만 못 읽은 회는 **이 칸만** 사유를 말한다★ 봇 상태·진행 포지션은
              같은 폴링에서 멀쩡히 읽었으므로 가리지 않는다(`sniperTradeLoad` 머리말). */}
          {tradeLoad.note && (
            <div className="text-xxs text-warn bg-warn/10 border border-warn/30 border-dashed rounded px-2 py-1.5 mb-1 leading-relaxed">
              ⚠️ {tradeLoad.note}
            </div>
          )}
          {shownTrades.length > 0 ? (
            shownTrades.map((t) => (
              <div key={t.id} className="flex justify-between text-xxs py-0.5 border-t border-navy-700">
                <div className="flex-1">
                  <div className="text-slate-300">{t.symbol}</div>
                  <div className="text-slate-500 font-mono text-xxs">
                    {sniperPriceText(t.entry_price)} → {sniperPriceText(t.exit_price)}
                    {/* 사유가 비면(칸 기본값이 빈 문자열이다) 구분점째 뺀다 — `·` 만 남으면
                        고객은 빠진 말이 있는 줄 알거나 사유를 못 봤다고 여긴다(§178). */}
                    {sniperExitReasonLabel(t.exit_reason) ? ` · ${sniperExitReasonLabel(t.exit_reason)}` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className={`font-mono ${t.is_win ? 'text-profit' : 'text-loss'}`}>
                    {t.pnl_usdt >= 0 ? '+' : ''}{t.pnl_usdt.toFixed(2)}
                  </div>
                  <div className={`text-xxs ${t.is_win ? 'text-profit' : 'text-loss'}`}>
                    {t.pnl_pct >= 0 ? '+' : ''}{t.pnl_pct.toFixed(2)}%
                  </div>
                </div>
              </div>
            ))
          ) : tradeLoad.counted ? (
            <div className="text-xxs text-slate-500 text-center py-2 leading-relaxed">
              {sniperTradeLedgerEmptyNote(tradeStats.total) ?? '거래 없음'}
            </div>
          ) : null /* ★못 읽은 회에 「거래 없음」이라 적지 않는다(§178)★ 바로 위 줄이 사유를 말한다. */}
          {/* ★잘렸으면 잘렸다고 말하고, 볼 길도 준다★ 헤더는 서버가 센 전체 건수를
              찍는데 표는 일부만 그린다 — 그 차이를 사실로 밝히고 [더 보기] 를 붙인다.
              상한까지 왔으면 문구만 남기고 버튼은 내밀지 않는다(눌러도 안 늘어난다). */}
          {tradeMore && (
            <div className="mt-1 pt-1 border-t border-navy-700">
              <div className="text-xxs text-slate-500">{tradeMore.note}</div>
              {tradeMore.label && (
                <button
                  type="button"
                  onClick={loadMoreTrades}
                  disabled={loadingMore}
                  className="mt-1 w-full text-xxs text-slate-300 bg-navy-900 hover:bg-navy-700 disabled:opacity-50 rounded py-1"
                >
                  {loadingMore ? '불러오는 중…' : tradeMore.label}
                </button>
              )}
            </div>
          )}
        </div>
        </>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="bg-navy-800 rounded p-2">
      <div className="text-xxs text-slate-500">{label}</div>
      <div className={`text-sm font-bold font-mono ${color ?? 'text-slate-100'}`}>{value}</div>
      {sub && <div className="text-xxs text-slate-500 mt-0.5">{sub}</div>}
    </div>
  )
}
