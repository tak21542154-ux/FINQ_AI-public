import { useEffect, useState } from 'react'
import { fetchPaperDisclosures, type PaperMarket } from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'

/**
 * PaperDisclosures — 모의투자가 실전과 **어디서 다른지**.
 *
 * ★왜 필요한가★ 모의투자의 목적은 "실제 프로그램을 체험" 하는 것이다. 그런데
 * 무엇이 실전과 다른지 어디에도 모여 있지 않았다. 모의에서 배운 것이 실전에서
 * 어긋나면 그건 체험이 아니라 오해다.
 *
 * ★컴플라이언스★ 차이만 보여준다. "그러니 실전에서는 이렇게 하세요" 를 붙이면
 * 투자자문이 된다. 해석은 고객이 한다.
 *
 * 기본은 접혀 있다 — 펼칠 때만 조회하므로 안 보는 사람에게 부담이 없다
 * (저사양 PC 대응).
 */
export default function PaperDisclosures({
  market,
  // ★전용 창에서 열 때는 곧바로 펼쳐 둔다(2026-11-02 — 토니 지시로 주문창 밖
  //   작은 버튼으로 옮김)★ 버튼을 눌러 이 창을 연 것 자체가 "펼치기"다 — 열어
  //   놓고 다시 "펼치기"를 누르게 하면 같은 요청을 두 번 하는 셈이다. 주문창
  //   안에 있던 종전 자리(접힌 아코디언)는 인자를 안 주면 그대로다.
  defaultOpen = false,
}: { market: PaperMarket; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const [items, setItems] = useState<{ title: string; detail: string }[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    // 자산군이 바뀌면 이전 안내를 지운다 — 코인 화면에 국내장 시간이 남으면 안 된다.
    setItems(null)
    setError('')
  }, [market])

  useEffect(() => {
    if (!open) return
    let alive = true
    void (async () => {
      try {
        const r = await fetchPaperDisclosures(market)
        if (alive) { setItems(r.items ?? []); setError('') }
      } catch (e) {
        // §178: 못 불러온 것을 '차이 없음' 처럼 보여주지 않는다.
        if (alive) {
          setItems(null)
          setError(apiErrorText(e, '안내를 불러오지 못했습니다.'))
        }
      }
    })()
    return () => { alive = false }
  }, [open, market])

  return (
    <div className="rounded-lg bg-navy-800">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-3 py-2 text-xxs text-slate-400 hover:text-slate-200 transition-colors"
      >
        <span>실전과 다른 점</span>
        <span className="text-slate-600">{open ? '접기' : '펼치기'}</span>
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-2">
          {error && <p role="alert" className="text-xxs text-loss">{error}</p>}
          {!error && !items && <p className="text-xxs text-slate-500">불러오는 중…</p>}
          {items?.map((it) => (
            <div key={it.title}>
              <p className="text-xxs text-slate-300">· {it.title}</p>
              <p className="text-[0.625rem] text-slate-500 leading-relaxed pl-2">{it.detail}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
