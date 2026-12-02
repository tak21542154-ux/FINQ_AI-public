import { useEffect, useState } from 'react'
import {
  fetchPaperAllMarkets,
  type PaperAllMarkets,
  type PaperMarket,
  type PaperMarketSummary,
} from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'

/**
 * PaperMarketCompare — 5자산군 계좌를 나란히 비교.
 *
 * ★왜 필요한가★ 자산군별로 계좌가 분리돼 있어 화면을 하나씩 옮겨다녀야 비교가
 * 됐다. 5개를 다 열어 놓고 "어디서 잘하는지" 볼 방법이 없으면 고객은 자기 강점을
 * 모른 채 연습하게 된다.
 *
 * ★§178 — 이 화면이 지키는 선★
 *   · **금액이 아니라 %로 비교한다.** 원화 1천만 계좌의 +10만원과 달러 7천 계좌의
 *     +100달러 중 어느 쪽이 나은지 금액으로는 알 수 없다.
 *   · **손대지 않은 자산군은 '미사용'으로 구분한다.** '수익률 0%'로 섞으면
 *     안 해본 것과 본전인 것이 같아 보인다.
 *   · 표본이 적으면 승률에 물음표를 붙인다 — 청산 2건으로 "승률 100%" 는
 *     거짓말에 가깝다.
 *
 * ★컴플라이언스★ 숫자만 보여준다. "이 자산군이 잘 맞으시네요" 같은 해석을 붙이면
 * 투자자문이 된다. 정렬조차 수익률 기준으로 하지 않는다 — 순위를 매기는 순간
 * 화면이 추천하는 것처럼 읽힌다.
 */
export default function PaperMarketCompare({
  onPick,
  // ★전용 창에서 열 때는 곧바로 펼쳐 둔다★ PaperDisclosures와 같은 이유
  // (2026-11-02, `PaperDisclosures.tsx` 머리말 참고).
  defaultOpen = false,
}: {
  /** 행을 누르면 해당 자산군으로 전환. */
  onPick?: (m: PaperMarket) => void
  defaultOpen?: boolean
}) {
  const [data, setData] = useState<PaperAllMarkets | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(defaultOpen)

  useEffect(() => {
    if (!open) return
    let alive = true
    void (async () => {
      try {
        const r = await fetchPaperAllMarkets()
        if (alive) { setData(r); setError('') }
      } catch (e) {
        // §178: 못 불러온 것을 '거래 없음'처럼 보여주지 않는다.
        if (alive) { setData(null); setError(apiErrorText(e, '비교 정보를 가져오지 못했습니다.')) }
      }
    })()
    return () => { alive = false }
  }, [open])

  return (
    <div className="rounded-lg bg-navy-800">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-3 py-2 text-xxs text-slate-400 hover:text-slate-200 transition-colors"
      >
        <span>자산군별 성과 비교</span>
        <span className="text-slate-600">{open ? '접기' : '펼치기'}</span>
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-1">
          {error && (
            <p role="alert" className="text-xxs text-loss">{error}</p>
          )}
          {!error && !data && (
            <p className="text-xxs text-slate-500">불러오는 중…</p>
          )}
          {data?.markets.map((r) => (
            <Row key={r.market} row={r} onPick={onPick} />
          ))}
          {data && data.notice && (
            <p className="text-xxs text-slate-600 border-t border-navy-700 pt-1.5">
              {data.notice}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function Row({
  row,
  onPick,
}: {
  row: PaperMarketSummary
  onPick?: (m: PaperMarket) => void
}) {
  const rate = row.total_return_pct
  const color =
    !row.started || rate === null
      ? 'text-slate-500'
      : rate > 0 ? 'text-profit' : rate < 0 ? 'text-loss' : 'text-slate-300'

  return (
    <button
      type="button"
      onClick={() => onPick?.(row.market)}
      /*
        ★한 줄에 다 안 들어가면 **넘치는 게 아니라 접힌다**★
        좌(자산군명+레버리지)·우(수익률·건수/승률·부분) 두 덩어리를 `justify-between`
        으로 양끝에 붙여 놨는데, 주문열은 고객이 220px(`useLayoutStore` COL_MIN_RIGHT)
        까지 좁힐 수 있다. `flex-wrap` 이 없으면 flex 가 대신 **좌측 덩어리를 찌부러뜨린다**
        — 한글은 아무 글자에서나 줄이 바뀌어 min-content 가 사실상 한 글자라서,
        「글로벌 코인 선물」이 폭 15.6px 짜리 세로 글자탑이 되고 행 높이가 267.7px 까지 솟았다
        (220px·130%). 그러고도 145% 에서는 14px 이 열 밖으로 나갔다.
        실측(`_measure_cmprow.cjs` — Electron 오프스크린, 열폭 220/260/420 × 배율 100/115/130/145
        × 내용 3종): 접게 하면 **가로 넘침 36/36 전부 0**, 위 자리는 267.7 → 93.8px 로 낮아지고
        자산군명은 136.8px 로 온전히 한 줄에 남는다.
        ★가로 간격은 일부러 안 준다★ `justify-between` 이 이미 둘을 양끝으로 민다.
        `gap-x` 를 주면 **들어가는 폭인데도 한 줄 일찍 접힌다** — 260px·130% 가 그 자리였다
        (필요 170.4 < 가용 177.2 인데 접혔다). 세로 간격만 준다.
        ★이 줄만으로는 부족했다(조각 ㋿⁶² 가 실측으로 닫았다)★ 이 `flex-wrap` 은 좌/우 두
        덩어리 **사이**만 접는다. 오른쪽 덩어리 안(수익률·건수/승률·부분)은 여전히 한 줄로
        묶여 있어서, 글자만 rem 으로 돌리면 220px·145% 에서 **14px 이 다시 넘쳤다**
        (그래서 그 회차가 rem 을 넣지 않고 남겼다). 아래 오른쪽 span 의 `flex-wrap` 이
        그 나머지다 — 그 둘이 같이 있어야 글자 rem 이 들어간다.
      */
      className="w-full flex flex-wrap gap-y-0.5 items-center justify-between rounded-md px-2 py-1.5 hover:bg-navy-700 transition-colors text-left"
    >
      <span className="text-xxs text-slate-300">
        {row.label}
        {row.leveraged && <span className="ml-1 text-[0.5625rem] text-amber-400">레버리지</span>}
      </span>

      {row.started ? (
        /*
          ★오른쪽 덩어리도 접혀야 0 이 된다★ 위 `flex-wrap` 은 좌/우 두 덩어리 **사이**만
          접는다. 이 덩어리(수익률·건수/승률·부분)는 한 줄로 묶여 있어, 열이 좁으면 flex 가
          세 칸을 **찌부러뜨린다.** 실측(`_measure_cmprow.cjs` — Electron 오프스크린, 열폭
          220/260/420 × 배율 100/115/130/145 × 내용 3종 = 36케이스):
          · 주문열 220px·145% 에서 `건수·승률` 칸이 폭 **30px**, `부분` 칸이 **10px** 로 눌린다.
            「1,234건 · 100%?」가 30px 칸에 갇힌다.
          · 글자만 rem 으로 돌리면 같은 자리에서 **가로 14px 넘침**(`ship2-rem`).
          · 이 덩어리까지 접게 하면 같은 자리에서 두 칸이 **106px·29px** 로 펴지고
            **넘침 0/36**(`ship3-rem`). 100% 에서는 73px·20px 이다.
          ★좌측 `min-width:0` 은 넣지 않았다★ 넣은 것과 안 넣은 것이 72케이스 전 필드
          **0픽셀 동일**이었다(`ship3` vs `ship4`) — 안 통하는 것을 부적처럼 달지 않는다.
          ★`gap-2` 를 `gap-x-2 gap-y-0.5` 로 쪼갠 이유★ `gap-2` 와 `gap-y-0.5` 를 같이 두면
          어느 쪽이 이기는지가 생성 CSS 순서에 달린다. 가로 0.5rem·세로 0.125rem 을 못박는다.
        */
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className={`font-mono text-xxs ${color}`}>
            {rate === null ? '—' : `${rate > 0 ? '+' : ''}${rate.toFixed(2)}%`}
          </span>
          <span className="text-[0.625rem] text-slate-600 tabular-nums">
            {row.closed_trades}건
            {/* ★표본이 적으면 승률을 단정하지 않는다★ */}
            {row.win_rate !== null && (
              <span className={row.reliable ? '' : 'opacity-60'}>
                {' · '}{row.win_rate.toFixed(0)}%{row.reliable ? '' : '?'}
              </span>
            )}
          </span>
          {/* 평가 못 한 종목이 있으면 총자산을 단정하지 않는다 */}
          {row.partial && (
            <span className="text-[0.625rem] text-amber-400" title="일부 종목의 현재가를 가져오지 못했습니다">
              부분
            </span>
          )}
        </span>
      ) : (
        <span className="text-[0.625rem] text-slate-600">미사용</span>
      )}
    </button>
  )
}
