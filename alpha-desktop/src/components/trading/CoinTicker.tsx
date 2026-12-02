import { useEffect, useState } from 'react'
import { fetchCoinTickersResult, type CoinTickersResult } from '../../api/backend'
import CoinChart from './CoinChart'
import { setVisibleInterval } from '../../lib/visibleInterval'
import { coinTickerBarState } from '../../lib/coinTickerBarState'
import { krExchangeFor, krExchangeLabel } from '../../api/coinmarket'
import { useAppStore } from '../../store/useAppStore'
import { brokerAssetClass } from '../../types'

const REFRESH_MS = 5_000  // 5초마다 갱신

/**
 * 코인 시세바.
 * @param limit 보여 줄 종목 수 상한. **주지 않으면 받은 것을 전부 그린다.**
 *   ★왜 상한이 «옵션» 인가(2026-09-11 실측 · BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹)★
 *   예전에는 이 자리가 `slice(0, 12)` 라는 **말 없는 상한**이었다. 백엔드가 8종을
 *   주던 동안에는 아무것도 안 잘렸으므로 아무도 몰랐는데, 백엔드가 `COIN_META`
 *   14종을 그대로 주게 되면서 그 상한이 **두 종목을 조용히 버리는 자리**가 된다.
 *   버릴 곳과 안 버릴 곳을 화면이 «말하고» 고르게 바꿨다.
 */
export default function CoinTicker({ limit }: { limit?: number } = {}) {
  // ★어느 거래소의 시세인가★ 예전에는 이 바가 **언제나 업비트**였다. 빗썸·코인원
  // 계좌로 접속한 고객은 같은 화면에서 바(업비트)와 호가창·차트(자기 거래소)가
  // 서로 다른 거래소를 말하는 것을 보고 있었다. 거래소를 고르는 규칙은
  // `krExchangeFor` 한 벌을 그대로 쓴다(차트가 쓰는 것과 같은 것) — 두 벌로 두면
  // 옆 패널과 다른 거래소를 그린다. 국내 코인이 아닌 인스턴스(주식·글로벌 코인)는
  // 종전대로 업비트다.
  const instances = useAppStore((s) => s.instances)
  const activeInstanceId = useAppStore((s) => s.activeInstanceId)
  const active = instances.find((i) => i.id === activeInstanceId)
  const assetClass = active?.assetClass ?? (active ? brokerAssetClass(active.brokerType) : undefined)
  const isGlobalCoin = assetClass === 'spot' || assetClass === 'futures'
  const exchange = isGlobalCoin ? 'upbit' : krExchangeFor(active?.brokerType)

  // ★`null` 은 '첫 응답 전' 이다★ 빈 배열과 구별해야 실패를 실패라고 말할 수 있다.
  const [result, setResult] = useState<CoinTickersResult | null>(null)
  const [selected, setSelected] = useState<{ symbol: string; name: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    const tick = async () => {
      const r = await fetchCoinTickersResult(exchange)
      if (cancelled) return
      setResult(r)
    }
    tick()
    // 저사양 PC 대응 — 창이 가려진 동안에는 폴링을 멈춘다
    const stop = setVisibleInterval(tick, REFRESH_MS)
    return () => { cancelled = true; stop() }
  }, [exchange])

  // ★실패 문구도 같은 거래소를 말해야 한다★ 위에서 고른 `exchange` 로 물어
  // 보고는, 못 받았을 때는 언제나 「업비트」를 탓하고 있었다. 이름은
  // `krExchangeLabel` 한 벌에서 온다 — 아래 호가창·차트가 쓰는 그것과 같아야
  // 한 화면이 같은 거래소를 다르게 부르지 않는다.
  const state = coinTickerBarState(result, krExchangeLabel(exchange))

  // 첫 응답 전에는 아직 아무것도 확인하지 못했다 — 실패라고 말하지 않고 자리를 비운다.
  if (state.kind === 'loading') return null

  // ★바를 지우지 않는다★ 예전에는 시세를 못 받으면 `return null` 로 바가 통째로
  // 사라져, 고객은 **원래 없는 자리인지 시세를 못 받은 것인지 구별할 수 없었다.**
  // 백엔드는 업비트 실패 시 빈 리스트를 200 으로 준다(`crypto.py:337`) — 그러니
  // 사라진 바가 곧 장애였다. 값을 지어내지 않고, 못 받았다고 적는다(§178).
  if (state.kind === 'fail') {
    return (
      <div className="panel flex items-center gap-2 px-3 py-1.5 overflow-hidden">
        <span className="text-xxs font-bold text-warn shrink-0">₿ 코인</span>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
          <span className="text-xxs text-slate-300">{state.text.title}</span>
          <span className="text-xxs text-slate-500">{state.text.detail}</span>
        </div>
      </div>
    )
  }

  const tickers = state.tickers

  return (
    <div className="panel flex items-center gap-2 px-3 py-1.5 overflow-hidden">
      <span className="text-xxs font-bold text-warn shrink-0">₿ 코인</span>
      {/* ★한 줄 가로 스크롤(2026-11-02 토니 지시)★ 종전엔 폭을 넘으면 `flex-wrap`
          으로 줄을 나눴다(두세 줄까지 늘어남 — 2026-09-11 주석 참고). 이제는 폭에
          맞춰 줄이 늘지 않고, 목록 전체가 띠처럼 왼쪽으로 흐른다 — 한 줄 높이로
          고정되고, 창이 좁아도(주식 인스턴스의 반폭 칸 등) 종목이 가려지지 않는다
          (몇 초 뒤 지나가며 전부 보인다). 루프를 매끄럽게 하려고 목록을 한 번
          이어붙이고(`[...items, ...items]`) 정확히 그 절반(-50%)만큼 옮긴다 —
          두 번째 벌이 화면에 들어올 때 첫 벌과 완전히 같아 이음새가 안 보인다.
          마우스를 올리면 멈춘다(종목을 읽거나 누르는 동안 흐르면 오클릭이 난다).
          `prefers-reduced-motion` 이면 멈춘다(index.css `.coin-ticker-track`). */}
      <div className="flex-1 min-w-0 overflow-hidden">
        <div className="coin-ticker-track flex items-center gap-x-4 whitespace-nowrap w-max">
          {[0, 1].map((dup) =>
            (limit === undefined ? tickers : tickers.slice(0, limit)).map((t) => {
              const up = (t.change24h || 0) >= 0
              return (
                <button
                  key={`${dup}-${t.symbol}`}
                  // 복제분(dup=1)은 화면에 보이기 전까지 안 눌리게 한다 — 같은 종목이
                  // 두 번 떠 있는 동안 어느 버튼을 눌렀는지 고객이 구별할 길이 없다.
                  tabIndex={dup === 0 ? 0 : -1}
                  aria-hidden={dup === 1}
                  onClick={() => { if (dup === 0) setSelected({ symbol: t.symbol, name: t.name }) }}
                  className="flex items-center gap-1.5 shrink-0 text-xxs hover:bg-navy-700 rounded px-1 transition"
                  title={`${t.name} 차트 열기`}
                >
                  <span className="text-slate-300 font-medium">{t.symbol}</span>
                  <span className="font-mono text-slate-200">
                    {t.price >= 1000
                      ? Math.round(t.price).toLocaleString()
                      : t.price.toFixed(2)}
                  </span>
                  <span className={`font-mono ${up ? 'text-profit' : 'text-loss'}`}>
                    {up ? '+' : ''}{(t.change24h || 0).toFixed(2)}%
                  </span>
                </button>
              )
            }),
          )}
        </div>
      </div>
      {selected && (
        <CoinChart
          symbol={selected.symbol}
          name={selected.name}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
