/**
 * PaperStrategyWatchOrders — 모의투자 「미체결」 탭에 **전략이 걸어 둔 감시 주문**을 보여 준다.
 *
 * ★왜 (2026-11-14 토니: "체결 전이면 미체결에 올라가 있어야")★
 * AI 포착 카드·전략 폼·조건검색으로 등록한 전략은 모의 인스턴스의 예약매매
 * (`/api/strategies/scheduled`)로 들어간다. 그런데 모의투자 미체결 탭은 회원
 * 모의계좌의 지정가 대기(`portfolio.pending_orders`)만 읽어, 전략이 «조건이 오면
 * 사겠다/팔겠다» 고 기다리는 동안 화면에는 아무것도 없었다 — 전략이 도는지 알 길이 0.
 *
 * ★지어내지 않는다(§178)★ 모의 엔진은 주문을 받으면 그 자리에서 체결/거절을 확정하므로
 * 거래소에 «걸린» 주문은 없다. 그래서 이 줄들은 «주문» 이 아니라 **감시** 라고 적고,
 * 가격은 전략이 가진 값(진입 조건·체결가×목표/손절 %)만 쓴다.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { listScheduled, scheduledPriceText, type ScheduledStrategyDto } from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import { scheduledEntryLabel } from '../../lib/scheduledEntry'
import { setVisibleInterval } from '../../lib/visibleInterval'

const WATCHING = new Set(['pending_entry', 'entered', 'entering', 'exiting'])

/** 진입가 × (1 + pct/100). 진입가를 모르면 null — 0원 목표가를 그리지 않는다. */
export function exitTargetPrice(entryPrice: number | null | undefined, pct: number | null | undefined): number | null {
  const p = Number(entryPrice ?? 0)
  const r = Number(pct)
  if (!(p > 0) || !Number.isFinite(r) || r === 0) return null
  return p * (1 + r / 100)
}

export default function PaperStrategyWatchOrders() {
  const instances = useAppStore((s) => s.instances)
  const [rows, setRows] = useState<ScheduledStrategyDto[] | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setRows((await listScheduled()) || [])
      setError('')
    } catch (e) {
      setError(apiErrorText(e, '전략 감시 주문을 불러오지 못했습니다.'))
    }
  }, [])

  useEffect(() => {
    void load()
    const stop = setVisibleInterval(() => { void load() }, 15_000)
    const onRefresh = () => { void load() }
    window.addEventListener('alpha:strategy-refresh', onRefresh)
    return () => { stop(); window.removeEventListener('alpha:strategy-refresh', onRefresh) }
  }, [load])

  // 모의 인스턴스에 걸린 것만 — 실계좌 전략을 모의 화면에 섞지 않는다.
  const mockIds = useMemo(
    () => new Set(instances.filter((i) => i.isMock && i.backendId != null).map((i) => i.backendId as number)),
    [instances],
  )
  const watching = (rows ?? []).filter((s) => WATCHING.has(s.status) && mockIds.has(s.instance_id))

  if (error && rows === null) {
    return <p role="alert" className="px-2 py-2 text-xxs text-loss">{error}</p>
  }
  if (watching.length === 0) return null

  return (
    <div className="px-2 pt-2">
      <div className="text-xxs text-slate-400 mb-1">전략 감시 주문 {watching.length}건</div>
      <div className="space-y-1">
        {watching.map((s) => {
          const name = s.symbol_name || s.symbol
          const isBuyWait = s.status === 'pending_entry'
          const tp = exitTargetPrice(s.entry_fill_price, s.take_profit_pct)
          // 엔진은 손절을 부호와 무관하게 `-abs(pct)` 로 판정한다(`_check_exit_condition`).
          const sl = exitTargetPrice(s.entry_fill_price, -Math.abs(Number(s.stop_loss_pct) || 0))
          return (
            <div key={s.id} className="rounded-lg bg-navy-800 px-3 py-2">
              <div className="flex items-center justify-between text-xxs">
                <span>
                  <span className={isBuyWait ? 'text-profit' : 'text-loss'}>{isBuyWait ? '매수 감시' : '매도 감시'}</span>{' '}
                  <span className="font-mono text-slate-200">{name}</span>
                </span>
                <span className="text-amber-300">조건 도달 시 주문</span>
              </div>
              <div className="text-xxs text-slate-500 font-mono mt-0.5">
                {isBuyWait
                  ? scheduledEntryLabel(s.entry_condition_type, s.entry_value, s.asset_class)
                  : [
                      tp != null ? `익절 ${scheduledPriceText(tp, s.asset_class)}` : `익절 ${s.take_profit_pct}%`,
                      sl != null ? `손절 ${scheduledPriceText(sl, s.asset_class)}` : `손절 -${Math.abs(Number(s.stop_loss_pct) || 0)}%`,
                    ].join(' · ')}
              </div>
              {s.last_check_note && (
                <div className="text-[0.625rem] text-slate-600 mt-0.5 whitespace-normal break-keep">{s.last_check_note}</div>
              )}
            </div>
          )
        })}
      </div>
      <p className="pt-1 text-[0.625rem] text-slate-600">
        모의 엔진은 거래소에 주문을 걸어 두지 않습니다 — 전략이 조건을 감시하다 도달하면 그 시세로 체결합니다.
      </p>
    </div>
  )
}
