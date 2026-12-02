import { useEffect } from 'react'
import { useAppStore } from '../store/useAppStore'
import type { Order } from '../types'
import { bridgeFetch } from '../api/bridge'
import { parseBridgeBalance, parseBridgeAccounts } from '../lib/bridgeBalance'
import { getLiveOrders, mergeLiveOrders } from '../lib/chejanOrders'
import { setVisibleInterval } from '../lib/visibleInterval'
import { pickAccountStampTarget } from '../lib/bridgeAccountStamp'
import { updateInstance } from '../api/backend'

/** 브리지가 준 칸을 개수로. 못 읽었으면 `undefined` — 0 으로 채우지 않는다. */
function countOrUndefined(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : undefined
}

/**
 * 브리지가 `미체결수량` 은 못 읽고 `주문수량` 만 준 회를 위한 되짚기 — 주문수량 − 체결량.
 * ★둘 다 있을 때만★ 하나라도 모르면 빼기 자체가 거짓말이 된다.
 */
function remainderOf(orderQty: unknown, filled: unknown): number | undefined {
  const a = countOrUndefined(orderQty)
  const b = countOrUndefined(filled)
  if (a === undefined || b === undefined) return undefined
  return a >= b ? a - b : undefined
}

// 캐시 응답 폴링 — 1초마다 화면 갱신 (TR 호출 X, 부담 없음)
const POLL_MS = 1_000
// TR 강제 새로고침 — 30초마다 한 번만 ?refresh=1 (Kiwoom 핸들 보호)
const REFRESH_INTERVAL_MS = 30_000

export function useBridgePortfolio() {
  const setPositions = useAppStore((s) => s.setPositions)
  const setOrders    = useAppStore((s) => s.setOrders)
  const setOrdersHasMore = useAppStore((s) => s.setOrdersHasMore)
  const setDeposit   = useAppStore((s) => s.setDeposit)
  const setBalanceTotals = useAppStore((s) => s.setBalanceTotals)
  const setBalanceUnloadedReason = useAppStore((s) => s.setBalanceUnloadedReason)
  const setExecutionsUnloadedReason = useAppStore((s) => s.setExecutionsUnloadedReason)
  const setBridgeAccountNo = useAppStore((s) => s.setBridgeAccountNo)
  const setBridgeMarketClosed = useAppStore((s) => s.setBridgeMarketClosed)
  const setBridgeMarketSession = useAppStore((s) => s.setBridgeMarketSession)
  const setBridgeServerKind = useAppStore((s) => s.setBridgeServerKind)
  const setBridgeAccounts = useAppStore((s) => s.setBridgeAccounts)

  useEffect(() => {
    let cancelled = false
    let lastRefreshAt = 0

    const tick = async () => {
      // 30초마다 한 번만 TR 강제 새로고침 (Kiwoom 핸들 손실 방지)
      const now = Date.now()
      const shouldRefresh = (now - lastRefreshAt) >= REFRESH_INTERVAL_MS
      const balanceUrl = shouldRefresh ? '/balance?refresh=1' : '/balance'
      const execUrl    = shouldRefresh ? '/executions?refresh=1' : '/executions'
      if (shouldRefresh) lastRefreshAt = now

      // 0) 로그인한 키움 아이디에 딸린 «계좌 목록» — 30초에 한 번만 (조각 ᵃ²′²)
      //
      // ★왜 `/health` 인가★ 브리지가 이 목록을 싣는 곳은 `/health` 뿐이다
      // (`bridge_server.py:1062`). `/balance` 는 캐시 갈래도 `?refresh=1` 갈래도
      // `accounts` 를 안 싣는다 — 세어 봤다. 브리지는 고객 PC 의 exe 라 자동
      // 업데이트가 없으므로, **이미 깔려 있는 브리지가 그대로 답할 수 있는 칸**을
      // 읽는다(브리지 코드 0줄 변경).
      // ★TR 을 쓰지 않는다★ `/health` 는 키움에 아무것도 묻지 않고 메모리 값만
      // 돌려준다 — 키움 핸들 부담이 없다. 그래도 1초 폴링에는 얹지 않고 이미 있는
      // 30초 갈래에만 얹는다(계좌 목록은 로그인 때 한 번 정해진다).
      // ★못 읽으면 **덮지 않는다**★ 브리지가 잠깐 답을 못 하는 회에 `null` 로
      // 덮으면 화면 고지가 그때마다 사라졌다 나타난다. `serverKind` 와 같은 방향이다.
      if (shouldRefresh) {
        try {
          const hr = await bridgeFetch('/health')
          const health = await hr.json()
          if (cancelled) return
          const accounts = parseBridgeAccounts(health)
          if (accounts !== null) setBridgeAccounts(accounts)
        } catch {
          // 브리지에 못 닿았다 — 아는 목록을 지우지 않는다(§178: 모르는 것과 없는 것은 다르다).
        }
      }

      // 1) 잔고 + 보유종목 (캐시 응답)
      try {
        // 타임아웃 있는 공용 유틸 사용 — 직접 fetch 는 브리지 무응답 시 영원히 멈춘다.
        const r = await bridgeFetch(balanceUrl)
        const bal = await r.json()
        if (cancelled) return
        if (bal?.ok) {
          // ★키 이름을 여기서 맞추지 않는다★ 브리지는 `holdings`(snake_case)로 주고
          // 예전 이 자리는 `positions`(camelCase)만 봤다 — 겹치는 이름이 없어
          // `setPositions` 가 한 번도 안 불렸고, 브리지가 붙어 있어도 잔고 탭이
          // 영영 '읽지 못했습니다' 였다. 두 모양 다 받는 순수 함수로 옮겼다.
          const parsed = parseBridgeBalance(bal)
          // ★어느 계좌의 보유인지 함께 싣는다★ (조각 ㋿¹²³) 브리지는 한 번에 키움
          // 한 계좌에만 로그인하므로 이 번호가 곧 '지금 보이는 계좌' 다. 키움 인스턴스가
          // 둘 이상인 고객은 이 값이 있어야 `positions` 를 그 계좌 몫으로 가를 수 있다.
          // 응답에 없으면 null 로 덮지 않는다 — 캐시 응답이 한 번 비었다고 이미 아는
          // 계좌번호를 잃으면 조언 판정이 그때마다 뒤집힌다.
          if (parsed.accountNo !== null) {
            // ★채운 번호를 백엔드에도 남긴다★ (조각 ㋿¹²⁵ — BACKLOG 의 ㋿¹²⁴′)
            // 스토어 `partialize` 는 순서·즐겨찾기만 담고 인스턴스는 매번 백엔드
            // hydrate 로 `account_no: ''` 가 다시 온다. 그래서 브리지를 끄고 앱을
            // 다시 켠 고객은 확인창에서 또 「등록 계좌: 키움증권 (-)」 를 봤다.
            // 판정은 스토어가 쓰는 그 순수함수 그대로 — **새 가정 0개**. 스탬프가
            // 실제로 일어나는 회(조건 ①~④ 통과)에만 한 번 보낸다: 그 뒤로는 조건
            // ③(이미 번호가 있으면 안 덮는다)에 걸려 `null` 이라 1초 폴링이
            // 매번 PUT 하지 않는다.
            const stampTarget = pickAccountStampTarget(
              useAppStore.getState().instances,
              parsed.accountNo,
            )
            setBridgeAccountNo(parsed.accountNo)
            if (stampTarget?.backendId) {
              // 실패해도 화면은 이미 채워져 있다 — 다음 실행에서 다시 시도한다.
              // (로그아웃 상태면 여기서 401 이 난다. 조용히 넘긴다.)
              void updateInstance(stampTarget.backendId, { account_no: parsed.accountNo })
                .catch(() => {})
            }
          }
          // 이름표를 값과 **함께** 넘긴다 — 숫자만 받으면 그것이 주문가능금액인지
          // 계좌 총액인지 화면이 알 수 없다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹).
          // ★장 마감 뒤 응답은 「방금 읽은 값」이 아니다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗‴)★
          // 마감 신호를 받은 브리지는 `opw00001`·`opw00018` 을 아예 안 내보내고
          // (`bridge_server.py:615`) 캐시를 `ok: True` 로 그대로 준다. 예수금 키도 남아
          // 있어 아래 `setDeposit` 은 **매초 같은 옛 숫자로** 돌고 `depositUpdatedAt` 은
          // 지금으로 갱신된다 — 그래서 시각으로는 이 사정을 알 수 없고, 브리지가 밝힌
          // 이 표식만이 근거다. 없으면(`null`) 옛 브리지라 아무 말도 하지 않는다.
          setBridgeMarketClosed(parsed.marketClosed)
          // ★개장 **전**은 위 표식이 `false` 다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ)★ 그때는 TR 이
          // 그대로 나가지만 키움이 돌려주는 값은 **직전 정규장이 남긴 것**이다.
          // 구간은 브리지가 같은 응답에 따로 실어 준다 — 새 요청 0건.
          setBridgeMarketSession(parsed.marketSession)
          // ★이 장부가 어느 서버의 것인지도 같은 응답에 실려 온다(조각 ⓐ-3ᵖ³⁸ᵈ)★
          // 브리지는 한 번에 키움 한 계좌에만 로그인하므로, 이 값이 곧 「체결」 표에
          // 뜬 체결의 출처다. 없으면(`null`) 옛 브리지라 화면은 아무 말도 하지 않는다.
          setBridgeServerKind(parsed.serverKind)
          if (parsed.deposit !== null) setDeposit(parsed.deposit, parsed.depositField)
          setBalanceTotals(parsed.totals)
          // null 은 '보유목록 키가 아예 없음' — 빈 배열로 덮으면 '못 읽음'이
          // '보유 없음'으로 둔갑한다(`balanceSummaryState`).
          if (parsed.positions !== null) {
            setPositions(parsed.positions)
            // ★보유목록은 왔는데 예수금 칸만 빠진 응답이 실제로 있다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗′)★
            // `opw00001` 이 「주문가능금액」을 못 읽으면 브리지가 그 키를 **지우고**
            // (`bridge_server.py:330~333`), 뒤이은 `opw00018` 이 보유목록만 얹는다
            // (`balance_cache.py:69` 는 되살리지 않는다). 그때 사정을 `null` 로 두면
            // 매수 상자·% 버튼이 「잔고를 아직 읽지 못했습니다」라고 하는데,
            // **보유종목은 바로 옆에 떠 있다** — 잔고는 읽었다(§178).
            setBalanceUnloadedReason(parsed.deposit === null ? 'deposit_missing' : null)
          } else {
            // 브리지도 키움도 붙어 있는데 잔고 TR 응답만 아직 안 왔다 —
            // 이 경우 고객이 할 일은 '연결 확인' 이 아니라 '기다리기' 다.
            setBalanceUnloadedReason('no_data')
          }
        } else if (typeof bal?.error === 'string' && bal.error.includes('not connected')) {
          // 브리지 프로세스는 응답했다. 키움에 로그인이 안 돼 있다는 뜻이다
          // (`bridge_server.py:896`). 프로그램을 켜라고 말하면 틀린 안내다.
          setBalanceUnloadedReason('not_connected')
        } else {
          // ok:false 인데 사정을 모른다 — 없는 원인을 만들지 않는다(§178).
          setBalanceUnloadedReason(null)
        }
      } catch {
        // 요청 자체가 실패했다(연결 거부·타임아웃) — 브리지 프로그램이 안 떠 있다.
        // mock 은 그대로 유지한다.
        if (!cancelled) setBalanceUnloadedReason('bridge_down')
      }

      // 2) 당일 체결내역 (캐시 응답, 30초마다 1회 TR refresh)
      try {
        const r = await bridgeFetch(execUrl)
        const exec = await r.json()
        if (cancelled) return
        // ★사유를 버리지 않는다(조각 `ᵈʳᵛ-ᵉˣᵉᶜʳˢⁿ` · §178)★ 종전에는 아래 `catch {}` 와
        // 이 `if` 의 **없는 else** 가 사정을 통째로 버려서, 수익현황·체결·미체결 세
        // 자리가 사정을 모르는 한 마디(「키움 브리지 연결을 확인해주세요」)만 했다.
        // ★`/balance` 의 사정을 베끼지 않는다★ 이것은 다른 TR(opt10076)이라, 잔고는
        // 읽혔는데 체결내역만 못 온 회가 있다(그 회에 잔고의 사정은 `null` 이다).
        if (exec?.ok) {
          setExecutionsUnloadedReason(null)
        } else if (typeof exec?.error === 'string' && exec.error.includes('not connected')) {
          // 브리지 프로세스는 응답했다. 키움에 로그인이 안 돼 있다는 뜻이다
          // (`bridge_server.py:1100`). 프로그램을 켜라고 말하면 틀린 안내다.
          setExecutionsUnloadedReason('not_connected')
        } else {
          // ok:false 인데 사정을 모른다 — 없는 원인을 만들지 않는다(§178).
          setExecutionsUnloadedReason(null)
        }
        if (exec?.ok && Array.isArray(exec.executions)) {
          const orders: Order[] = exec.executions.map((e: {
            order_no?: string; code: string; name: string; type: string; qty: number; price: number; status: string; time: string
            order_qty?: number | null; unfilled_qty?: number | null; order_price?: number | null
          }, i: number) => ({
            id: e.order_no || `exec-${i}`,
            code: e.code,
            name: e.name,
            type: e.type === '매수' || e.type === 'buy' ? 'buy' : 'sell',
            quantity: e.qty,
            price: e.price,
            status: e.status === '체결' || e.status === 'filled' ? 'filled' : (e.status === '취소' ? 'cancelled' : 'pending'),
            time: e.time,
            // ★`qty`·`price` 는 키움 `체결량`·`체결가` 다 — 미체결 줄에서는 둘 다 0★
            // 미체결 탭이 쓰는 값은 따로 싣는다(`lib/pendingOrderRow`). 브리지가 그 칸을
            // 안 주면(옛 브리지) `undefined` 로 둔다 — 0 으로 채우면 「0주 남음」이라는
            // 없는 사실이 생기고, 그 0 이 그대로 실계좌 취소 요청에 실린다(§178).
            unfilledQty: countOrUndefined(e.unfilled_qty) ?? remainderOf(e.order_qty, e.qty),
            orderPrice: countOrUndefined(e.order_price),
            filledQty: countOrUndefined(e.qty),
          }))
          // ★실시간 통보를 폴링이 덮지 않게 한다★ `/executions` 캐시는 TR 이 돌아야
          // 갱신되고 TR 강제 새로고침은 30초에 한 번이다. WS 로 이미 받은 체결을
          // 그대로 setOrders 하면 방금 생긴 줄이 1초 만에 사라진다.
          // 같은 주문번호가 폴링 결과에 들어오면 증권사 값이 이긴다(`mergeLiveOrders`).
          setOrders(mergeLiveOrders(orders, getLiveOrders()))
          // ★증권사가 「더 있다」고 했는지를 그대로 옮긴다★ 값이 없는 응답(구버전
          // 브리지)은 `null` — '전부 받았다' 로 바꿔 읽지 않는다(§178).
          setOrdersHasMore(typeof exec.has_more === 'boolean' ? exec.has_more : null)
        }
      } catch {
        // 요청 자체가 실패했다(연결 거부·타임아웃) — 브리지 프로그램이 안 떠 있다.
        // 잔고 갈래와 같은 판정이고, 쥐는 칸만 다르다.
        if (!cancelled) setExecutionsUnloadedReason('bridge_down')
      }
    }

    tick()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(tick, POLL_MS)
    return () => { cancelled = true; stop() }
  }, [setPositions, setOrders, setOrdersHasMore, setDeposit, setBalanceTotals, setBalanceUnloadedReason, setExecutionsUnloadedReason, setBridgeAccountNo])
}
