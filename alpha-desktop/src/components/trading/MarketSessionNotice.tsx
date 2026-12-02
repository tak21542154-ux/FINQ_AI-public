import { useEffect, useState } from 'react'
import type { PaperMarketSession } from '../../api/backend'
import { openCountdown } from '../../lib/marketCountdown'
import { setVisibleInterval } from '../../lib/visibleInterval'

/**
 * MarketSessionNotice — 이 자산군이 지금 열려 있는지, 닫혔다면 **얼마나 남았는지** 알린다.
 *
 * ★왜 필요한가★ 거래시간 개념이 없을 때는 새벽에 넣은 국내주식 시장가가
 * 전일 종가로 체결되고 성공으로 보였다. 이제 백엔드가 거부하는데, **버튼을
 * 누르고 거부당하고 나서야 아는 것**은 여전히 나쁜 경험이다. 누르기 전에 안다.
 *
 * ★남은 시간을 함께 준다★ 백엔드 label 은 절대 시각뿐이라 연휴 중에는
 * "다음 개장 09/28 09:00" 이 나흘 뒤인지 내일인지 고객이 직접 셌다. 개장이
 * 코앞이면(30분 이내) 강조한다 — 5분 뒤 열리는 줄 모르고 창을 닫는 것이
 * 가장 아깝다.
 *
 * ★§178★ 휴장일 달력은 아는 해만 반영한다(`market_holidays`). 그 한계를
 * 백엔드가 `caveat` 로 보내오고 여기서 그대로 노출한다 — 화면이 실제보다
 * 더 아는 척하지 않는다. 남은 시간도 마찬가지다: 고객 PC 시계에 기대는
 * 값이라 절대 시각을 지우지 않고 덧붙이기만 하고, 이미 지난 시각이면
 * 숫자를 지어내지 않는다.
 *
 * 24시간 자산군(코인·현물·선물)은 아무것도 그리지 않는다. 늘 열려 있다는
 * 배지를 상시 띄우면 화면만 시끄럽다.
 */
export default function MarketSessionNotice({
  session,
}: {
  session?: PaperMarketSession | null
}) {
  const nextOpen = session?.next_open ?? null
  const [countdown, setCountdown] = useState(() => openCountdown(nextOpen))

  // 표시 단위가 '분' 이라 초 단위로 돌 이유가 없다. 개장이 코앞일 때만 촘촘히 본다.
  // 저사양 PC 대응: 창이 가려지면 멈추고, 다시 보이는 순간 곧바로 맞춘다.
  const periodMs = countdown?.kind === 'countdown' && countdown.imminent ? 15_000 : 60_000
  useEffect(() => {
    setCountdown(openCountdown(nextOpen))
    if (!nextOpen) return
    return setVisibleInterval(() => setCountdown(openCountdown(nextOpen)), periodMs)
  }, [nextOpen, periodMs])

  // 구버전 백엔드는 이 필드를 보내지 않는다 — 모르면 아무 말도 하지 않는다.
  if (!session) return null
  if (session.is_open && !session.next_open) return null   // 24시간 자산군

  if (session.is_open) {
    return (
      <div role="status" className="flex items-center gap-1.5 text-xxs text-slate-500">
        <span className="w-1.5 h-1.5 rounded-full bg-profit" aria-hidden />
        <span>{session.label}</span>
        <span className="text-slate-600">· {session.schedule}</span>
      </div>
    )
  }

  return (
    <div
      role="status"
      className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xxs text-amber-300 space-y-1"
    >
      <p className="font-semibold">{session.label}</p>
      {countdown?.kind === 'countdown' && (
        <p className={countdown.imminent ? 'font-semibold text-amber-100' : 'text-amber-200/80'}>
          {countdown.imminent ? '곧 개장 — ' : ''}{countdown.text}
        </p>
      )}
      {countdown?.kind === 'due' && (
        // 시각이 지났다고 장이 열린 것은 아니다 — 화면 데이터가 낡았을 뿐이다.
        <p className="text-amber-200/60">개장 시각이 지났습니다 — 장 상태를 갱신하는 중입니다.</p>
      )}
      <p className="text-amber-200/80">
        시장가는 장중에만 체결됩니다. <b>지정가로 넣으면 예약주문</b>으로 접수되어
        개장 후 가격에 닿으면 체결됩니다.
      </p>
      {session.caveat && (
        <p className="text-amber-200/50">{session.caveat}</p>
      )}
    </div>
  )
}
