/**
 * InstanceTabBar — 멀티 인스턴스 탭 바
 *
 * 화면 상단에 위치하여 [모의투자] [키움증권] [DB금투] [+ 추가] 탭을 렌더링.
 * 탭 전환 → activeInstanceId 변경 → TradingScreen이 해당 인스턴스 기준으로 렌더.
 */

import { useState, useRef, useLayoutEffect, useCallback, useEffect } from 'react'
import { useAppStore, getSortedInstances } from '../../store/useAppStore'
import { brokerAssetClass, isCoinAssetClass } from '../../types'
import { brokerBrand, brokerLabel } from '../../lib/brokerBrand'
import { deadInstanceNotice } from '../../lib/deadInstanceNotice'
import { liveOrderBlockedNotice } from '../../lib/liveOrderBlockedNotice'
import { tabStripFit, tabStripMustExpand } from '../../lib/tabStripFit'
import { instanceBarSummary, barPartialLabel, barAssetText, barProfitText, barProfitTone, assetMeasured } from '../../lib/instanceBarSummary'
import { coinBalanceAgeNote } from '../../lib/coinBalanceFreshness'
import { refreshCoinBalances } from '../../lib/refreshCoinBalances'
import { cryptoBalanceTargets } from '../../lib/cryptoBalanceTargets'
import { coinReReadFailNote } from '../../lib/coinReReadFailNote'
import { apiErrorText, NETWORK_FAIL_RETRY_ADVICE } from '../../lib/apiErrorText'
import { getCryptoBalance } from '../../api/backend'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { staleAssetRowCount, staleAssetBarNote, STALE_LINK_MARK } from '../../lib/instanceAssetNote'
import { tabProfitText, tabProfitTitle } from '../../lib/tabProfitText'
import { instanceTabLabel } from '../../lib/instanceTabLabel'
import type { TradingInstance, AssetClass } from '../../types'
import PaymentModal from '../modals/PaymentModal'
// 2026-07 #10: 부가서비스(📷 이미지 전략등록 · 💬 커뮤니티 · 도구탭 TOOL_TABS)는
//   ToolTabsBar 로 분리되어 상단 메인 탭줄에서 렌더된다. 여기(인스턴스줄)에서는 제거.

const ASSET_ICON: Record<AssetClass, string> = {
  stock: '₩',
  us_stock: '$',
  crypto: '₿',
  spot: '◎',
  futures: '⚡',
  kr_futures: '📊',   // 국내 선물
  kr_options: '📈',   // 국내 옵션
}
const ASSET_COLOR: Record<AssetClass, string> = {
  stock: 'text-blue-400',
  us_stock: 'text-indigo-400',
  crypto: 'text-warn',
  spot: 'text-amber-400',
  futures: 'text-purple-400',
  kr_futures: 'text-alpha-400',   // 브랜드 크림슨(선물옵션)
  kr_options: 'text-alpha-400',
}

const STATUS_DOT: Record<TradingInstance['status'], string> = {
  running: 'bg-profit',
  paused:  'bg-warn',
  stopped: 'bg-navy-600',
  error:   'bg-loss',
}

const STATUS_LABEL: Record<TradingInstance['status'], string> = {
  running: '실행중',
  paused:  '일시정지',
  stopped: '중지',
  error:   '오류',
}

export default function InstanceTabBar() {
  const instances           = useAppStore((s) => s.instances)
  const activeInstanceId    = useAppStore((s) => s.activeInstanceId)
  const setActiveInstance   = useAppStore((s) => s.setActiveInstance)
  // '+ 증권사 추가' → 상품 추가 결제화면(PaymentModal) 오픈.
  // (결제 완료 시 PaymentModal 내부에서 InstanceAddModal 을 여는 배선)
  const setShowPaymentModal = useAppStore((s) => s.setShowPaymentModal)
  const showPaymentModal    = useAppStore((s) => s.showPaymentModal)
  // ★'전체' 요약은 측정한 것만 말한다★ (§178 — 백로그 조각 ㉺″ 가 시킨 소비자 세기의 결과)
  // 종전에는 store 의 `unifiedDashboard`(=`_calcDashboard`)를 그대로 찍었다. 그 함수는
  // 인스턴스를 전부 더해 **못 받은 계좌를 0 으로 섞으므로**, 스냅샷 전 매매화면 맨 위에
  // `전체 0원 +0`(초록)이 집계 결과처럼 나갔다. 판정은 화면에서 떼어 순수 함수로 둔다.
  const summary             = instanceBarSummary(instances)
  // #2 드래그 정렬 / #3 즐겨찾기 상태 + 액션
  const favoriteInstanceIds = useAppStore((s) => s.favoriteInstanceIds)
  const instanceOrder       = useAppStore((s) => s.instanceOrder)
  const reorderInstances    = useAppStore((s) => s.reorderInstances)
  const toggleFavorite      = useAppStore((s) => s.toggleFavorite)

  // #2 드래그 중인 탭 id — 드롭 대상 위에서 시각 표시(왼쪽 크림슨 라인)에 사용.
  const [dragId, setDragId] = useState<string | null>(null)

  // 렌더 정렬: 즐겨찾기 그룹(사용자 순서) → 나머지. (store 헬퍼 재사용)
  const orderedInstances = getSortedInstances(instances, favoriteInstanceIds, instanceOrder)

  // 요약에 실제로 찍히는 문자열. 폭 측정(`measure`)의 의존값이기도 하다 — 객체를 그대로
  // 넣으면 매 렌더마다 새 참조라 다시 재게 된다.
  // ★통화를 판정에서 붙여 온다★ `totalAsset`·`todayProfit` 은 계좌 정산 통화 그대로다 —
  // 종전에는 합계에 `원` 을 붙이고 손익에는 단위를 안 붙였다(조각 ㋿¹⁷, 판정 파일 주석 참고).
  const assetText  = barAssetText(summary.asset)
  const profitText = barProfitText(summary.profit)
  const profitTone = barProfitTone(summary.profit)
  // 일부만 받았으면 몇 개 기준인지 밝힌다. 전부 받았으면 `null` — 그때 이 줄은 종전과 같다.
  const partialText = barPartialLabel(summary.asset) ?? barPartialLabel(summary.profit)
  // ★이 합이 «지금 값» 인가★ (2026-09-07 조각 ⓒ-2″ — BACKLOG 「실계좌 매매 최종 검증」)
  //   `assetMeasured` 의 첫 갈래가 `totalAsset !== 0` 이라, 거래소가 답을 끊어도 지난
  //   스냅샷이 남아 있는 계좌는 '측정됨' 으로 이 합에 들어간다. 통합 대시보드는 표의
  //   칸(조각 4)과 KPI(조각 5)에서 이미 그 사실을 말하는데 **탭줄만 말이 없었다** —
  //   고객이 매매화면에서 가장 먼저 보는 숫자가 그것이다(§178 — 지난 값을 지금 값처럼).
  //   ★판정을 새로 만들지 않는다★ 표의 칸이 쓰는 `instanceStaleLinkNote` 한 벌을
  //   `staleAssetRowCount` 가 그대로 태운다(모의 계좌 침묵·금액 0 이하 제외가 저절로 같다).
  //   ★숫자는 빼지 않는다★ 실제로 받았던 값이고, 빼면 총자산이 실제보다 작아 보인다.
  const staleNote = staleAssetBarNote(
    staleAssetRowCount(
      instances.map((i) => ({
        isCoin: isCoinAssetClass(i.assetClass ?? brokerAssetClass(i.brokerType)),
        shownAsset: i.totalAsset || 0,
        // 서버가 준 사유가 있을 때만 갈린다 — 없으면 `null` 이라 아무 말도 하지 않는다.
        fail: i.coinBalanceReason ? { kind: 'server' as const, reason: i.coinBalanceReason } : null,
        instanceId: i.backendId ?? null,
      })),
    ),
  )

  // ★이 합이 «언제» 읽은 값인가★ (2026-09-12 조각 ᵃ²ᵇ¹ᵇ)
  //   위 `staleNote` 는 서버가 «사유»를 줬을 때만 켜진다 — 즉 **못 읽은** 계좌다.
  //   그런데 한 번 잘 읽은 뒤로 아무도 다시 «안 물어본» 계좌에는 사유가 없다.
  //   거래소 잔고를 묻는 자리 넷 중 매매 화면에서 도는 것은 **하나도 없다**
  //   (하이드레이트=마운트 1회 · 30초 폴링=통합 대시보드가 떠 있을 때만 ·
  //   나머지 둘=계좌 생성 시 1회). 그래서 매매 화면을 켜 놓은 고객의 「전체」는
  //   앱을 켤 때 읽은 값 그대로 늙는다 — 그 나이를 말한다(§178).
  //   ★모르면 아무 말도 안 한다★ 읽은 시각이 없는 계좌는 세지 않는다.
  //
  //   ★주식 계좌도 이제 든다★ (2026-09-12 조각 ᵃ²ᵇ¹ᵇ²) 처음에는 거래소 잔고 갈래만
  //   시각이 있어 주식은 통째로 빠졌다 — 그래서 **주식만 쓰는 고객에게는 이 말이 영영
  //   안 나왔다.** 주식 금액은 백엔드 스냅샷(WS `instance_sync`)으로만 오는데, 그 엔진은
  //   `running`/`paused` 계좌만 돈다(`instance_sync_engine.py:620`). 연결이 끊기거나
  //   계좌가 멈추면 숫자는 그대로 선 채 늙는다.
  //   ★두 맵을 «섞지» 않는다★ 갈래마다 제 시각을 쓴다 — 한 맵에 합치면 코인 계좌가
  //   스냅샷을 받을 때마다 「방금 읽었다」가 되어, 거래소에 다시 묻지 않은 값의 나이를
  //   스냅샷 도착 시각이 덮는다(직전 조각의 판정이 그 순간 무력해진다).
  const coinBalanceReadAt = useAppStore((s) => s.coinBalanceReadAt)
  const instanceSyncAt    = useAppStore((s) => s.instanceSyncAt)
  // 경과를 말하려면 시계가 흘러야 한다. 1분 간격이고 **가려지면 멈춘다**(저사양 PC).
  const [nowMs, setNowMs] = useState(() => Date.now())
  useEffect(() => setVisibleInterval(() => setNowMs(Date.now()), 60_000), [])
  const ageRows = instances.map((i) => ({
    id: i.id,
    measured: assetMeasured(i),
    // 탭줄 버튼(`refreshCoinBalances`)이 실제로 다시 묻는 것은 거래소 잔고 갈래뿐이다.
    refreshable: isCoinAssetClass(i.assetClass ?? brokerAssetClass(i.brokerType)),
  }))
  const ageReadAt: Record<string, number> = {}
  for (const r of ageRows) {
    const at = r.refreshable ? coinBalanceReadAt[r.id] : instanceSyncAt[r.id]
    if (at != null) ageReadAt[r.id] = at
  }
  const ageNote = coinBalanceAgeNote({ rows: ageRows, readAt: ageReadAt, now: nowMs })

  // ★말만 하지 않고 «다시 읽을» 손잡이를 준다★ (2026-09-12 조각 ᵃ²ᵇ¹ᵇ¹)
  //   직전 조각은 「가장 오래된 값은 …시 …분 기준입니다」까지만 말하고, 고칠 방법으로는
  //   **다른 화면**(통합 대시보드)을 가리켰다. 매매 화면에서 그 자리에 다시 묻는 통로는
  //   0곳이었다 — 늙었다고 알려 주면서 고객이 할 수 있는 일은 화면을 떠나는 것뿐이었다.
  //   ★절차를 여기 적지 않는다★ 하이드레이트와 **같은 함수**(`refreshCoinBalances`)를
  //   부른다. 대상·해석·얹기·「읽었다」의 기준이 한 벌이라, 이 버튼으로 읽은 값과
  //   앱을 켤 때 읽은 값이 서로 다른 규칙을 타지 않는다.
  const setInstances        = useAppStore((s) => s.setInstances)
  const markCoinBalanceRead = useAppStore((s) => s.markCoinBalanceRead)
  const recomputeDashboard  = useAppStore((s) => s.recomputeDashboard)
  const [reReading, setReReading] = useState(false)
  // 방금 눌렀는데 한 건도 못 읽은 회차. ★지어내지 않는다★ — 못 읽었으면 못 읽었다고
  // 적고 숫자는 그대로 둔다(§178). 다음 시도에서 지운다.
  const [reReadFail, setReReadFail] = useState<string | null>(null)
  const reReadBalances = useCallback(async () => {
    if (reReading) return
    setReReading(true)
    setReReadFail(null)
    try {
      const r = await refreshCoinBalances({
        getInstances: () => useAppStore.getState().instances,
        setInstances,
        markCoinBalanceRead,
        fetchBalance: getCryptoBalance,
        now: () => Date.now(),
      })
      // 읽은 시각이 갱신됐으면 경과도 그 자리에서 다시 센다(1분 시계를 기다리지 않는다).
      setNowMs(Date.now())
      if (r.applied) recomputeDashboard()
      if (r.asked > 0 && r.read === 0) {
        // ★아는 것부터 말한다★ 거래소가 거절 사유를 준 회에는 그 한 줄이 이미
        //   계좌에 실려 있다(`applyCoinBalanceOutcomes`). 여기서 원인을 고르지 않고
        //   그것을 그대로 옮긴다 — 아무도 안 준 회에만 모른다고 적는다(§178).
        const after = cryptoBalanceTargets(useAppStore.getState().instances)
        setReReadFail(coinReReadFailNote(after.map((i) => i.coinBalanceReason)))
      }
    } catch (e) {
      // ★여기는 «닿지 못함» 이 아니다★ `refreshCoinBalances` 가 거래소 호출을
      //   `.catch(() => null)` 로 삼켜 위 `read === 0` 으로 세기 때문에, 이 갈래에
      //   떨어지는 것은 스토어를 얹다 난 실패뿐이다. 네트워크·로그인을 확인하라고
      //   단정하면 멀쩡한 세션을 끊게 만든다 — 사유가 있으면 그것을 적는다.
      setReReadFail(apiErrorText(e, `방금 거래소에 다시 묻지 못했습니다 — ${NETWORK_FAIL_RETRY_ADVICE}`))
    } finally {
      setReReading(false)
    }
  }, [reReading, setInstances, markCoinBalanceRead, recomputeDashboard])

  // ★탭줄 넘침 — 스크롤로 덮지 않고 줄을 나눈다★ (아래 return 위 주석에 근거)
  // 고객이 펼쳐 둔 상태. 기본은 접힘(한 줄) — 탭줄은 매매탭 위쪽 `shrink-0` 이라
  // 늘 펼쳐 두면 차트·호가 자리를 먹는다. 펼치는 것은 고객이 고른다.
  const [expanded, setExpanded] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ visible: 0, hidden: 0 })

  // ★폭은 상수로 못박지 않고 실제로 잰다★ 창 크기·대시보드 요약 유무·증권사 이름
  // 길이·오늘수익 자릿수마다 다르다. 탭은 접혀 있을 때도 **전부 DOM 에 남긴다**
  // (`invisible` 로 가릴 뿐) — 그래야 폭 측정이 접힘/펼침에 따라 흔들리지 않는다.
  const measure = useCallback(() => {
    const el = listRef.current
    if (!el) return
    const widths = Array.from(el.children).map((c) => (c as HTMLElement).offsetWidth)
    const next = tabStripFit(el.clientWidth, widths)
    setFit((prev) => (prev.visible === next.visible && prev.hidden === next.hidden ? prev : next))
  }, [])

  useLayoutEffect(() => {
    measure()
    const el = listRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
    // 탭 수·이름·상태가 바뀌면 폭도 바뀐다 — 다시 잰다.
  }, [measure, orderedInstances.length, assetText, profitText, partialText, staleNote, ageNote !== null, summary.allUnsynced])

  // 지금 보고 있는 계좌가 접힌 줄 밖으로 밀려났으면 접지 않는다(활성 탭은 늘 보인다).
  const activeIndex = orderedInstances.findIndex((i) => i.id === activeInstanceId)
  const mustExpand = tabStripMustExpand(fit, activeIndex)
  const showAll = expanded || mustExpand

  if (instances.length === 0) {
    // 인스턴스 없으면 단일 [+ 추가] 버튼만 표시
    return (
      <>
        <div className="flex items-center gap-2 px-3 py-1.5 bg-navy-950 border-b border-navy-700 shrink-0">
          <span className="text-xxs text-slate-500 mr-1">인스턴스</span>
          <button
            onClick={() => setShowPaymentModal(true)}
            className="flex items-center gap-1 px-3 py-1 text-xs text-alpha-400 hover:text-alpha-300 border border-blue-600/40 hover:border-blue-500 rounded transition-colors"
          >
            <span className="text-base leading-none">+</span>
            <span>증권사 추가</span>
          </button>
        </div>
        {/* 증권사 추가 결제화면 — 결제 완료 시 연동창(InstanceAddModal) 오픈 */}
        {showPaymentModal && <PaymentModal />}
      </>
    )
  }

  // ★가로 스크롤이 [+] 증권사 추가 버튼까지 함께 밀어냈다★
  // 종전에는 이 바깥 div 하나가 `overflow-x-auto` 였다. 대시보드 요약 · 인스턴스 탭 ·
  // [+] 버튼이 **모두 같은 스크롤 통** 안에 있어서, 탭이 창 폭을 넘기는 순간
  // 맨 오른쪽의 [+] 가 화면 밖으로 나갔다. 창 최소폭은 1280px(`electron/main.ts:268`)이고
  // `px-2` 16 을 빼면 1264px, 대시보드 요약이 약 235px 를 먼저 먹는다. 탭 하나는
  // `px-4` 32 + `border-r` 1 + `gap-2` 8×4 + ★ 9 + 도트 6 + 배지 24 + 이름(한글 4자
  // text-xs ≈ 48, `max-w-[120px]`) + 오늘수익 ≈ 35 = **약 187px** 다.
  // (1264 − 235) ÷ 187 ≈ **5.5** — 여섯 번째 증권사쯤부터 [+] 가 안 보였다.
  // ★이 개수는 위 폭 계산이지 스크린샷 실측이 아니다★ 이름 길이·오늘수익 자릿수·
  // 배지 유무로 탭 폭이 달라진다. 개수와 무관하게 확실한 것은 **[+] 가 이 통의
  // 마지막 flex 아이템이라, 줄이 넘치는 순간 가장 먼저 화면 밖으로 나간다**는 것이다.
  // `no-scrollbar` 는 이 프로젝트에 **정의가 없어**(`index.css`·`tailwind.config.js`
  // plugins: []) 실제로는 4px 스크롤바가 뜨지만, navy-950 위 navy-700 이라
  // 거기에 버튼이 숨어 있다는 것을 알 길이 없다.
  // → ★스크롤로 덮지 않는다★ 스크롤 통을 **탭 목록만** 감싸도록 좁히고,
  // 대시보드 요약은 왼쪽에 · [+] 는 오른쪽에 **고정**한다. 탭 목록에는
  // `flex-1` 을 주지 않았다 — 안 넘칠 때는 자기 콘텐츠 폭을 유지해 [+] 가
  // 마지막 탭 바로 옆에 붙고, **전과 픽셀 단위로 같다.**
  //
  // ★2026-08-28 — 남아 있던 절반을 마저 고친다(조각 ㉾)★
  // 위 고침으로 [+] 는 늘 보이게 됐지만 **탭 자체는 여전히 스크롤 통 안**이었다.
  // (1264 − 235 대시보드요약 − 36 [+]) ÷ 187 ≈ **5.3** — 여섯 번째 증권사부터
  // 탭이 화면 밖이고, 유일한 단서인 스크롤바는 4px · navy-950 위 navy-700 이라
  // 사실상 보이지 않는다. 고객은 뒤에 탭이 더 있다는 것조차 알 수 없었다.
  // 이제 넘치면 **[＋N]** 을 띄우고, 누르면 `flex-wrap` 으로 줄을 나눠 전부 보인다.
  // 접힌 탭은 DOM 에 남기고 `invisible` 로만 가린다 — 폭 측정(`tabStripFit`)이
  // 접힘/펼침에 따라 흔들리지 않게 하기 위해서다.
  // ★다 들어가는 창에서는 전과 픽셀 단위로 같다★ `hidden === 0` 이면 [＋N] 도 없고
  // `flex-nowrap` 한 줄 그대로다. ★못 쟀으면 아무것도 감추지 않는다★(§178)
  return (
    <div className="flex items-center gap-0 px-2 bg-navy-950 border-b border-navy-700 shrink-0">
      {/* 통합 대시보드 요약 — 탭이 넘쳐도 왼쪽에 고정(스크롤 통 밖) */}
      {instances.length > 0 && (
        <div className="flex items-center gap-3 px-3 border-r border-navy-700 shrink-0 text-xxs">
          <span className="text-slate-500">전체</span>
          {summary.allUnsynced ? (
            // 잔고도 손익도 한 건도 못 받았다 — 한 화면에서 같은 말을 두 번 하지 않는다.
            <span
              className="text-slate-500"
              title="연동된 계좌의 잔고·손익 스냅샷을 아직 한 건도 받지 못했습니다. 계좌가 연결되면 값이 채워집니다."
            >
              아직 받지 못했습니다
            </span>
          ) : (
            <>
              {assetText !== null ? (
                <span className="text-slate-200 font-mono font-semibold">
                  {assetText}
                  {/* 지금 값이 아닌 스냅샷이 섞였다 — 숫자를 가리지 않는 한 글자로만 적고
                      문장은 툴팁에 붙인다(탭줄 폭은 아래 픽셀 계산 주석 참고). */}
                  {staleNote !== null && (
                    <span className="text-warn ml-1 font-sans" title={staleNote}>
                      {STALE_LINK_MARK}
                    </span>
                  )}
                  {/* 못 읽은 것이 아니라 **안 읽은** 값이다 — 위 `⚠`(사유 있음)와 다른
                      사실이라 따로 적되, 탭줄 폭을 아끼려 한 글자 + 툴팁으로 둔다.
                      경고색이 아니다: 값 자체는 그때 실제로 읽은 것이라 틀리지 않았다. */}
                  {/* ★다시 읽을 수 있을 때만 «버튼»이다★ (2026-09-12 조각 ᵃ²ᵇ¹ᵇ²)
                      가장 오래된 값이 백엔드 스냅샷으로 오는 계좌(주식 등)면 이 버튼이
                      부르는 `refreshCoinBalances` 는 그 계좌를 한 건도 안 묻는다 —
                      눌러도 아무 일이 없는 손잡이를 주지 않고, 같은 한 글자로 «사실만»
                      적는다(툴팁이 왜 안 바뀌는지를 말한다). */}
                  {ageNote !== null && (ageNote.oldestRefreshable ? (
                    <button
                      type="button"
                      onClick={reReadBalances}
                      disabled={reReading}
                      className={
                        (reReadFail !== null ? 'text-warn' : 'text-slate-500 hover:text-slate-300')
                        + ' ml-1 font-sans disabled:opacity-60'
                      }
                      title={
                        reReadFail !== null
                          ? `${ageNote.text} ${reReadFail}`
                          : reReading
                            ? '거래소에 잔고를 다시 묻는 중입니다…'
                            : ageNote.text
                      }
                    >
                      {reReading ? '⏳' : '🕘'}
                    </button>
                  ) : (
                    <span className="text-slate-500 ml-1 font-sans" title={ageNote.text}>
                      🕘
                    </span>
                  ))}
                </span>
              ) : (
                <span className="text-slate-500" title="평가금액을 아직 받지 못했습니다.">
                  잔고 미수신
                </span>
              )}
              {profitText !== null ? (
                <span
                  className={
                    profitTone === 'up'
                      ? 'text-profit font-mono'
                      : profitTone === 'down'
                        ? 'text-loss font-mono'
                        : // 통화별로 부호가 갈렸다 — 한쪽 색을 고르면 거짓말이 된다.
                          'text-slate-200 font-mono'
                  }
                  title={profitTone === 'mixed' ? '통화마다 오늘 손익의 부호가 다릅니다 — 한 가지 색으로 표시하지 않습니다.' : undefined}
                >
                  {profitText}
                </span>
              ) : (
                <span className="text-slate-500" title="오늘 손익을 아직 받지 못했습니다.">
                  손익 미수신
                </span>
              )}
              {partialText !== null && (
                <span
                  className="text-slate-500"
                  title="연동된 계좌 중 일부에서만 값을 받았습니다 — 받은 계좌만 합산했습니다."
                >
                  {partialText}개 기준
                </span>
              )}
            </>
          )}
        </div>
      )}

      {/* 인스턴스 탭 목록 — 즐겨찾기 먼저(사용자 순서) → 나머지. HTML5 draggable 로 순서 변경.
          ★스크롤 통은 여기까지다★ 넘치는 것은 탭뿐이고, [+] 는 밖에 남는다. */}
      <div
        ref={listRef}
        className={[
          'flex items-center gap-0 min-w-0',
          // 펼침 = 줄을 나눠 전부 보인다. 접힘 = 한 줄, 넘치는 것은 아래에서 `invisible`.
          showAll ? 'flex-wrap' : 'flex-nowrap overflow-hidden',
        ].join(' ')}
      >
      {orderedInstances.map((inst, idx) => {
        const isActive = inst.id === activeInstanceId
        const isFav = favoriteInstanceIds.includes(inst.id)
        const isDragging = dragId === inst.id
        // 접힌 줄 밖으로 밀려난 탭 — DOM 에는 남기고(폭 측정용) 그리지만 않는다.
        const isClipped = !showAll && fit.hidden > 0 && idx >= fit.visible
        return (
          <div
            key={inst.id}
            draggable
            onClick={() => setActiveInstance(inst.id)}
            // #2 드래그 정렬 — 잡은 탭 id 기록.
            onDragStart={(e) => {
              setDragId(inst.id)
              e.dataTransfer.effectAllowed = 'move'
              // Firefox 호환: dataTransfer 에 값이 있어야 드래그가 시작됨.
              e.dataTransfer.setData('text/plain', inst.id)
            }}
            onDragEnd={() => setDragId(null)}
            // 드롭 허용(기본 동작 막아야 onDrop 발생).
            onDragOver={(e) => {
              if (dragId && dragId !== inst.id) e.preventDefault()
            }}
            // 이 탭 위에 놓으면 dragId 탭을 이 탭 앞으로 이동.
            onDrop={(e) => {
              e.preventDefault()
              const from = dragId ?? e.dataTransfer.getData('text/plain')
              if (from && from !== inst.id) reorderInstances(from, inst.id)
              setDragId(null)
            }}
            title="드래그하여 순서 변경"
            className={[
              'group flex items-center gap-2 px-4 py-2.5 text-xs border-r border-navy-700 transition-colors shrink-0 relative cursor-pointer select-none',
              isActive
                ? 'bg-navy-900 text-slate-100 font-semibold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-navy-900/50',
              isDragging ? 'opacity-50' : '',
              isClipped ? 'invisible pointer-events-none' : '',
            ].join(' ')}
            aria-hidden={isClipped || undefined}
          >
            {/* 활성 탭 하단 강조선 */}
            {isActive && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-500" />
            )}

            {/* #3 즐겨찾기 별(★) — 작게. 활성=크림슨 / 비활성=회색. */}
            {/* 탭 클릭(인스턴스 전환)과 분리 — stopPropagation 으로 별 클릭만 처리. */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                toggleFavorite(inst.id)
              }}
              // 드래그가 별에서 시작돼 정렬을 방해하지 않도록 별은 draggable 제외.
              draggable={false}
              onDragStart={(e) => e.preventDefault()}
              title={isFav ? '즐겨찾기 해제' : '즐겨찾기 (맨 왼쪽 고정)'}
              className={[
                'text-xs leading-none shrink-0 transition-colors',
                isFav ? 'text-alpha-400 hover:text-alpha-300' : 'text-slate-600 hover:text-slate-400',
              ].join(' ')}
            >
              {isFav ? '★' : '☆'}
            </button>

            {/* 상태 도트 */}
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT[inst.status]}`} title={STATUS_LABEL[inst.status]} />

            {/* 서버가 말없이 정정한 정지 — 탭줄은 폭이 좁아 문장을 못 펼친다.
                여기서는 ⚠ 로 '이 탭에 할 말이 있다' 만 알리고(툴팁에 전문),
                전문은 대시보드 인스턴스 표에 한 줄로 펼쳐 둔다(마우스 없이 읽힌다). */}
            {!!inst.stopNotice && (
              <span className="text-warn text-xxs leading-none shrink-0" title={inst.stopNotice}>⚠</span>
            )}

            {/* 붙을 수 없는 증권사로 만들어진 계좌 — 탭 배지는 「실행중」으로 초록인데
                실제로는 시세도 주문도 한 건이 없다(판정 근거는 `deadInstanceNotice`
                머리말). 탭줄은 폭이 좁아 문장을 못 펼치므로 여기서는 ⛔ 로 '이 탭에
                할 말이 있다' 만 알리고, 전문은 대시보드 인스턴스 표에 펼쳐 둔다. */}
            {(() => {
              const dead = deadInstanceNotice(inst)
              return dead ? (
                <span className="text-loss text-xxs leading-none shrink-0" title={dead.text}>{dead.mark}</span>
              ) : null
            })()}

            {/* ★주문이 아예 전송되지 않는 자산군★ (2026-09-07 조각 ⓐ-3ᵖ¹ — 판정 근거는
                `liveOrderBlockedNotice` 머리말) 국내 선물·옵션은 broker 가 «붙는다» —
                시세도 잔고도 오고 배지도 초록 「실행중」이라 `dead`(⛔) 와 겉모습이 같다.
                다른 것은 조건이 맞아도 주문이 증권사로 안 나간다는 것 하나뿐이라
                ★[시작] 도 막지 않고 색도 노랑으로 가른다★(§178 — 사실보다 넓게 말하지 않는다).
                탭줄은 폭이 좁아 문장을 못 펼치므로 여기서는 표식만, 전문은 통합 대시보드
                계좌 표에 한 줄로 펼친다. */}
            {(() => {
              const blocked = liveOrderBlockedNotice(inst.assetClass ?? brokerAssetClass(inst.brokerType))
              return blocked ? (
                <span className="text-warn text-xxs leading-none shrink-0" title={blocked.text}>{blocked.mark}</span>
              ) : null
            })()}

            {/* #12 증권사/거래소 브랜드 배지 — 색상+짧은 라벨로 구분(로고 PNG 대체). 미지정이면 자산군 아이콘 폴백.
                ★한 브랜드가 여러 시장에 계좌를 열면 라벨에 시장을 붙인다(조각 ㋑)★
                `한국투자 해외주식`·`한국투자 선물옵션`·`한국투자증권` 은 자동 생성 이름까지
                겹쳐(`한국투자 실계좌`) 예전엔 탭에서 셋을 구별할 방법이 아예 없었다.
                이제 `KIS국내`·`KIS해외`·`KIS선옵`(바이낸스는 `BN선물`·`BN현물`)로 갈리고,
                `title` 은 내부 id 대신 `BROKERS` 의 한글 이름을 띄운다.
                ★폴백으로 뭉치던 다섯을 마저 채웠다(조각 ㋒)★ `bybit_spot` 은 `bybit` 와
                자동 생성 이름까지 같은데 배지가 없어 `◎` 로 폴백했고, 그 `◎` 는
                `coinbase`·`kraken`·`kucoin` 과 넷이 나눠 쓰고 있었다. 이제 `BY선물`·`BY현물`·
                `CB`·`KRK`·`KUC`·`탭비트` 로 갈린다. 폴백 가지는 남겨 둔다 — 서버가
                `BROKERS` 에 없는 `brokerType` 을 돌려주면 여전히 여기로 온다.

                ★조각 ㋿⁵⁰ — 배지 글자를 px 에서 rem 으로 바꿨다(큰글씨 배율)★ 탭줄에서
                이름(`10rem`)·오늘수익(`text-xxs`)·모의 배지(`text-xxs`)는 전부 rem 이라 배율을
                따라 커지는데 이 배지만 9px 고정이었다 — 145% 에서 배지가 탭 안에서 가장 작은
                글자가 된다. 그런데 이 배지는 「이 탭이 **어느 계좌**인가」를 가르는 유일한
                표시다(바로 위 주석 — 자동 생성 이름까지 겹치는 세 계좌가 있다). 안 읽히면
                고객이 다른 계좌에서 주문한다.
                ★재고 나서 바꿨다(`_measure_tabbadge.cjs` — Electron 오프스크린 + 빌드된 실제 CSS)★
                배율 4종 × px/rem × 자동 생성 이름 6개 × 브랜드 라벨 8개.
                · 자기검증: `tabStripFit.ts:14~17` 주석의 100% 실측값 「배지 24px」을
                  그 주석이 말한 조건(2자 브랜드 `키움`)으로 **23.6px 로 재현**했다.
                · 100% 에서 px/rem 탭 폭이 **6개 전부 소수점까지 동일** — 기본 화면은 0픽셀 변화.
                · 115/130/145% 에서 배지가 **+4.4 / +8.8 / +13.3px** 만큼 넓어진다(최장 `KIS국내`).
                · 그래도 `tabStripFit` 이 한 줄에 놓는 탭 수는 **4배율 전부 그대로**였다
                  (창 최소폭 1280 기준 쓸 수 있는 폭 993/952.4/911.7/871px — `tabStripFit.ts:12~16`
                  의 근거에서 왼쪽 요약·[+] 가 rem 이라 같이 커지는 것까지 반영한 값).
                ★손해를 숨기지 않는다(§178)★ 폭을 500~1300px 로 쓸어 보면 탭 수가 하나 줄어드는
                폭이 115% 40개 · 130% 44개 · 145% 67개(801개 중 5~8%) 있다. 그때도 조용히
                사라지지는 않는다 — `tabStripFit` 이 `[＋N]` 으로 개수를 밝히고 누르면 전부 보인다.
                탭 하나를 더 보이는 것보다 「지금 보는 탭이 어느 계좌인가」를 읽히게 하는 쪽을 골랐다. */}
            {(() => {
              const brand = brokerBrand(inst.brokerType)
              if (brand) {
                return (
                  <span className={`text-[0.5625rem] font-bold shrink-0 px-1 py-0.5 rounded leading-none ${brand.cls}`} title={brokerLabel(inst.brokerType)}>
                    {brand.short}
                  </span>
                )
              }
              const ac = inst.assetClass ?? brokerAssetClass(inst.brokerType)
              return (
                <span className={`text-xs font-bold shrink-0 ${ASSET_COLOR[ac]}`} title={ac}>
                  {ASSET_ICON[ac]}
                </span>
              )
            })()}

            {/* 탭 이름.
                ★폭을 재고 넓혔다★ 탭은 `text-xs` = **14px**(`tailwind.config.js:101` — 회장님
                가독성 상향으로 13→14px). Pretendard 한글은 1em 이므로 옛 `max-w-[120px]` 은
                **8.5자**였고, PC 가 스스로 짓는 이름(`InstanceAddModal.tsx:53`)부터 넘쳤다:
                `한국투자증권 실계좌` 129.6px · `한국투자증권 모의투자` 143.6px ·
                `미래에셋증권 실계좌` 129.6px. 브로커 첫 낱말 중 가장 긴 것(`한국투자증권`·
                `미래에셋증권` 6자) + `모의투자` 4자 + 공백 = 143.6px 이라 **160px** 이면
                자동 생성 이름은 전부 들어간다.
                ★탭 폭을 넓혀도 뒤쪽 탭이 조용히 사라지지 않는다★ `tabStripFit` 이 상수가
                아니라 **실제로 잰 폭 배열**을 받고, 못 들어가는 개수를 `[＋N]` 으로 밝힌다.
                ★`title` 이 이 조각의 절반이다★ 탭 전체에 `title="드래그하여 순서 변경"` 이
                걸려 있어, 폰에서 고객이 직접 친 긴 이름이 잘리면 **hover 해도 이름 대신
                드래그 안내가 떴다**(자식 `title` 이 그 구간만 덮는다).

                ★조각 ㋸⁗³ʰ — 그 160px 을 rem 으로 바꿨다★ 상한을 px 로 박으면 글씨 배율
                (`useAccessibilityStore` 가 root font-size 를 % 로 키운다)을 안 따라가서,
                이름만 커지고 칸은 그대로라 **위에서 넣은 자동 생성 이름이 도로 잘렸다.**
                Electron 오프스크린 실측(배율 4개 × 이름 10개, `_preview_tabname.*`):
                px 였을 때 130% 2건 · 145% **6건**(`한국투자증권 모의투자`·`미래에셋증권
                모의투자` 각 -20px, `바이낸스 선물 실계좌`·`바이비트 현물 실계좌` 각 -8px).
                `10rem` 은 100% 에서 **같은 160px** 이라 기본 화면은 한 픽셀도 안 변하고,
                145% 에서 232px 로 늘어 4배율 전부 잘림 0 이 된다.
                ★넓어진 만큼 뒤쪽 탭이 밀려도 조용히 사라지지 않는다★ 바로 위에 적힌 대로
                `tabStripFit` 이 **실제로 잰 폭 배열**을 받아 못 들어간 개수를 `[＋N]` 으로
                밝힌다 — 그래서 상한만 늘려도 탭줄이 거짓말을 하지 않는다. */}
            <span className="max-w-[10rem] truncate" title={inst.name}>{instanceTabLabel(inst)}</span>

            {/* 오늘 수익 (실행중인 경우만) */}
            {inst.status === 'running' && (
              /* 좁은 탭줄이라 1,000원 이상은 `K`(100만 이상은 `M`)로 줄인다 — 줄인 값은
                 hover 로 원값이 읽혀야 한다(이름과 같은 이유로 탭 `title` 이 드래그 안내에
                 먹혀 있었다). 원값 `title` 은 `82a73403e` 가 붙인 문구 그대로이고, 축약본과
                 **같은 판정**을 쓰도록 `tabProfitTitle` 로만 옮겼다 — 화면은 `—` 인데
                 hover 가 `undefined.toLocaleString()` 로 터지면 탭줄이 통째로 죽는다.
                 ★축약은 `tabProfitText` 하나가 한다★ 여기 있던 삼항식은 두 가지가 틀렸다:
                 `toFixed(0)` 이 12,900원을 `+13K` 로 **올려** 찍었고(§178 — 실제보다 크게
                 읽힌다), 조건이 `>= 1000` 이라 **손실은 축약이 아예 안 걸려** `-1,234,567`
                 이 통째로 찍혀 좁은 탭줄을 밀어냈다. 이제 0 쪽으로 절사하고 음수도 줄인다. */
              <span
                className={`text-xxs font-mono ${inst.todayProfit >= 0 ? 'text-profit' : 'text-loss'}`}
                title={tabProfitTitle(inst.todayProfit)}
              >
                {tabProfitText(inst.todayProfit)}
              </span>
            )}

            {/* 모의투자 뱃지 */}
            {inst.isMock && (
              <span className="text-xxs px-1 py-0.5 bg-warn/20 text-warn rounded">모의</span>
            )}
          </div>
        )
      })}
      </div>

      {/* ★가려진 탭이 있으면 개수를 밝힌다★ 스크롤바(4px · navy-700/navy-950)로는
          뒤에 탭이 더 있다는 것을 알 수 없었다. 누르면 줄을 나눠 전부 보이고
          [접기] 로 한 줄로 돌아온다. 활성 탭이 밀려나 자동으로 펼쳐진 경우
          (`mustExpand`)에는 접어도 다시 펼쳐지므로 버튼을 띄우지 않는다. */}
      {/* ★이 칸은 `hidden > 0` 이면 형태와 무관하게 늘 자리를 차지한다★
          칸이 생겼다 없어졌다 하면 탭 목록의 폭이 흔들려 `fit` 이 진동한다.
          그래서 `min-w-[46px]` 로 폭을 고정하고, 접힘/펼침/자동펼침 세 경우 모두
          같은 자리를 쓴다. `hidden === 0` 이면 이 칸 자체가 없다 — 그때가
          '전과 픽셀 단위로 같은' 상태다. */}
      {fit.hidden > 0 && (
        mustExpand ? (
          // 활성 탭이 밀려나 자동으로 펼쳐진 상태 — 접어도 다시 펼쳐지므로
          // 누르면 아무 일도 안 하는 버튼 대신 안내로 둔다.
          <span
            className="shrink-0 ml-1 px-2 py-1 text-xxs rounded border border-navy-800 text-slate-500 min-w-[46px] text-center cursor-default"
            title="지금 보고 있는 계좌 탭이 한 줄에 들어가지 않아 탭줄을 모두 펼쳐 두었습니다."
          >
            전부
          </span>
        ) : (
          <button
            onClick={() => setExpanded((v) => !v)}
            className="shrink-0 ml-1 px-2 py-1 text-xxs rounded border border-navy-700 text-slate-400 hover:text-slate-100 hover:border-blue-500 transition-colors min-w-[46px] text-center"
            title={showAll ? '탭줄을 한 줄로 접기' : `한 줄에 못 들어간 증권사 ${fit.hidden}개 펼치기`}
          >
            {showAll ? '접기' : `＋${fit.hidden}`}
          </button>
        )
      )}

      {/* 추가 버튼 — 결제화면(PaymentModal) 오픈.
          ★스크롤 통 밖 · 오른쪽 고정★ 증권사를 몇 개 붙였든 늘 눌린다. */}
      <button
        onClick={() => setShowPaymentModal(true)}
        className="flex items-center gap-1 px-3 py-2.5 text-xs text-slate-500 hover:text-blue-400 hover:bg-navy-900/50 transition-colors shrink-0"
        title="증권사 추가 (결제)"
      >
        <span className="text-base leading-none font-light">+</span>
      </button>

      {/* 증권사 추가 결제화면 — 결제 완료 시 연동창(InstanceAddModal) 오픈 */}
      {showPaymentModal && <PaymentModal />}
    </div>
  )
}
