/**
 * FillToast — 체결 알림 토스트 (우측 하단)
 *
 * 하이브리드 구조: 서버 엔진(ScheduledStrategy)이 실제로 매수/매도를 체결한다.
 * 클라이언트는 이 컴포넌트에서 최근 체결(GET /api/instances/fills/recent)을
 * 주기적으로 폴링해, 마지막 조회 이후 '새 체결'만 우측 하단에 작은 토스트로 띄운다.
 *
 * 정직 원칙:
 *   - 실제 체결(체결 시각이 DB에 기록된 것)만 표시 — 가짜 체결 절대 없음.
 *   - 미로그인/미연결(가동 인스턴스 없음)이면 폴링 자체를 건너뛴다.
 *   - 체결이 없으면 아무것도 렌더링하지 않는다.
 *
 * 색상(KRX 표준): 매수=빨강(profit) / 매도=파랑(loss), 강조는 크림슨(alpha).
 *
 * 어느 계좌인가: 종전에는 계좌 «이름» 만 적었다. 실계좌와 모의계좌를 둘 다 두고
 * 이름을 비슷하게 지은 고객에게 그 한 줄은 **돈이 실제로 나갔는지** 를 말해 주지
 * 못한다. 이제 `fillAccountTag` 로 「실계좌」/「모의」 배지를 함께 낸다 —
 * 모르면(구 백엔드·계좌 못 찾음) 아무 배지도 그리지 않는다(§178).
 *
 * 단위·통화: 계좌 「전략·봇 체결」 칸(`PortfolioPanel`)·폰 배너와 **같은 한 벌**
 * (`fillQtyText`/`fillPriceText`)을 쓴다. 종전에는 `주` 가 하드코딩돼 코인 체결이
 * '0.003주' 였고 가격에는 통화가 없어 $185.32 가 185.32(원)처럼 읽혔다.
 * 자산군을 알 수 없으면(구 백엔드) 단위를 지어내지 않는다.
 *
 * ★없는 수량을 0 이라 적지 않는다(§178 · 2026-09-18 · 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ)★
 * 이 화면은 제 사본(`formatQty`/`formatPrice`)을 써서 값이 없거나 0 인 자리에
 * **「0」을 찍었다.** 그 자리는 실재한다 — 분할매도로 전량 청산된 예약매매는
 * `entry_fill_qty` 를 0 으로 깎은 **뒤** `exit_filled_at`·`exit_fill_price` 를 채우고
 * (`scheduled_strategy_engine.py:3384`), 라우트의 청산 줄은 그 값을 그대로 싣는다
 * (`api/routes/instances.py:537` — 청산엔 수량 컬럼이 따로 없다). 그래서 토스트에
 * 「0 @ 71,500 매도」 가 떴다. 같은 순간 같은 앱의 계좌 「전략·봇 체결」 칸과
 * 폰 배너는 **「—」** 를 적는다 — 한 체결을 세 자리가 다르게 말하던 것을 모은다.
 */
import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../store/useAppStore'
import {
  fetchRecentFills, getAuthToken,
  type RecentFill,
} from '../../api/backend'
import { fillAssetClass } from '../../lib/fillAssetClass'
import { fillQtyText, fillPriceText } from '../../lib/fillAmountText'
import { resolveFillIsMock, fillAccountTag } from '../../lib/fillAccountTag'

// 폴링 간격 (5~8초 범위) — 6초로 고정
const POLL_INTERVAL_MS = 6000
// 개별 토스트 자동 소멸 시간 (3~5초) — 4.5초
const TOAST_TTL_MS = 4500
// 동시에 쌓이는 최대 토스트 수
const MAX_STACK = 4

interface ToastFill extends RecentFill {
  // 화면 표시용 로컬 고유 키 (fill_id 재등장 대비)
  key: string
}

export default function FillToast() {
  const instances = useAppStore((s) => s.instances)
  const [toasts, setToasts] = useState<ToastFill[]>([])

  // 마지막 조회 시각(서버 시각 기준) — 중복 방지. 렌더에 관여하지 않으므로 ref.
  const sinceRef = useRef<string | null>(null)
  // 이미 표시한 fill_id 집합 — 서버 시각 경계 재조회 시 중복 토스트 방지.
  const seenRef = useRef<Set<string>>(new Set())
  // 표시용 로컬 키 시퀀스
  const seqRef = useRef(0)

  // 가동 중인 인스턴스가 하나라도 있어야 폴링 (미연결이면 스킵)
  const hasRunning = instances.some((i) => i.status === 'running')

  useEffect(() => {
    // 미로그인이거나 가동 인스턴스 없으면 폴링하지 않음
    if (!hasRunning) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const poll = async () => {
      // 폴링 시점마다 인증 재확인 (세션 만료 시 조용히 중단)
      if (!getAuthToken()) return
      try {
        const since = sinceRef.current || undefined
        const resp = await fetchRecentFills(since)
        if (cancelled) return

        // 다음 조회 기준을 서버 시각으로 갱신 (클라이언트 시계 오차 회피)
        if (resp.server_time) sinceRef.current = resp.server_time

        // 첫 폴링(since 없음)은 '기존 누적 체결'을 토스트로 쏟지 않도록 seen 에만 등록.
        const isFirst = !since
        const fresh: ToastFill[] = []
        for (const f of resp.fills) {
          if (seenRef.current.has(f.fill_id)) continue
          seenRef.current.add(f.fill_id)
          if (!isFirst) {
            fresh.push({ ...f, key: `${f.fill_id}-${++seqRef.current}` })
          }
        }
        // seen 집합이 무한정 커지지 않게 상한 정리 (오래된 것부터 제거)
        if (seenRef.current.size > 500) {
          const arr = Array.from(seenRef.current).slice(-300)
          seenRef.current = new Set(arr)
        }

        if (fresh.length > 0) {
          setToasts((prev) => {
            const merged = [...prev, ...fresh]
            // 최대 스택 초과 시 오래된 것부터 잘라냄
            return merged.slice(-MAX_STACK)
          })
          // 각 토스트 TTL 후 제거
          for (const t of fresh) {
            window.setTimeout(() => {
              setToasts((prev) => prev.filter((x) => x.key !== t.key))
            }, TOAST_TTL_MS)
          }
        }
      } catch {
        // 네트워크/일시 오류는 조용히 무시 — 다음 폴링에서 재시도
      }
    }

    // 즉시 1회 실행 후 인터벌 반복 (setTimeout 체인 — 겹침 방지)
    const loop = async () => {
      await poll()
      if (!cancelled) timer = setTimeout(loop, POLL_INTERVAL_MS)
    }
    loop()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [hasRunning])

  if (toasts.length === 0) return null

  return (
    <>
      {/* 로컬 키프레임 — 전역 alpha-slide-in 정의가 없어 자체 정의(무해한 중복) */}
      <style>{`
        @keyframes fill-toast-in {
          0%   { opacity: 0; transform: translateX(16px); }
          100% { opacity: 1; transform: translateX(0); }
        }
      `}</style>
      {/* 기존 BootProgress(bottom-4)와 겹치지 않게 살짝 위(bottom-24)에 스택 */}
      <div className="fixed bottom-24 right-4 z-[90] flex flex-col gap-2 pointer-events-none max-w-xs">
        {toasts.map((t) => {
          const isBuy = t.side === 'buy'
          // 매수=빨강(profit), 매도=파랑(loss) — KRX 표준
          const sideColor = isBuy ? 'text-profit' : 'text-loss'
          const sideBorder = isBuy ? 'border-profit/40' : 'border-loss/40'
          const sideBg = isBuy ? 'bg-profit/10' : 'bg-loss/10'
          const sideLabel = isBuy ? '매수' : '매도'
          const name = t.symbol_name || t.symbol
          // 자산군을 알면 예약매매 패널과 **같은 표기 한 벌**을 쓴다
          // (0.0031 BTC = '0.0031개' · KOSPI200 선물 = '385.20pt' · 미국주식 = '$185.32').
          // 모르면 단위·통화를 지어내지 않고 숫자만 찍는다(§178). 값 자체가 없거나
          // 0 이면 「0」이 아니라 `—` 다 — 아는 쪽(가격)까지 지우지는 않는다.
          const ac = fillAssetClass(t.asset_class, t.symbol)
          const qtyText = fillQtyText(t.qty, ac)
          // 실계좌/모의 — 서버 값이 없으면 스토어의 같은 계좌로 대신 가른다.
          const acct = fillAccountTag(resolveFillIsMock(t.is_mock, t.instance_id, instances))
          const priceText = fillPriceText(t.price, ac)
          return (
            <div
              key={t.key}
              className={`pointer-events-auto ${sideBg} ${sideBorder} border rounded-xl shadow-2xl px-3.5 py-2.5 backdrop-blur-md`}
              style={{ animation: 'fill-toast-in 200ms ease-out' }}
            >
              {/* 이름이 두 줄이 되면 앞의 라벨들이 가운데로 밀리므로 items-start */}
              <div className="flex items-start gap-2">
                {/* 체결 체크 — 크림슨(브랜드) 강조 */}
                <span className="text-alpha-400 text-sm font-bold shrink-0">✅</span>
                <span className="text-slate-200 text-xxs font-semibold shrink-0">체결</span>
                <span className="text-slate-500 text-xxs shrink-0">·</span>
                {/* 토스트는 4.5초 뒤 사라진다 — title hover 로는 못 읽으므로 줄을 나눈다.
                    이름칸 ≈221px(text-xs 14px → 한글 15자)라 ETF 정식명이 한 줄에 안 든다. */}
                <span className="text-slate-100 text-xs font-semibold min-w-0 break-words line-clamp-2 leading-snug">{name}</span>
              </div>
              <div className="mt-1 flex items-baseline gap-1.5 pl-6">
                <span className="text-slate-300 text-xxs">{qtyText}</span>
                <span className="text-slate-500 text-xxs">@</span>
                <span className="text-slate-200 text-xxs font-mono">{priceText}</span>
                <span className={`${sideColor} text-xxs font-bold`}>{sideLabel}</span>
              </div>
              {(t.instance_name || acct.label) && (
                <div className="mt-0.5 pl-6 flex items-start gap-1">
                  {acct.label && (
                    <span
                      className={`shrink-0 px-1 rounded-sm border text-[0.5rem] font-bold ${
                        acct.live
                          ? 'border-alpha-500/40 bg-alpha-500/15 text-alpha-300'
                          : 'border-sky-500/30 bg-sky-500/15 text-sky-300'
                      }`}
                      title={acct.title ?? undefined}
                    >
                      {acct.label}
                    </span>
                  )}
                  <span className="text-slate-500 text-xxs break-words line-clamp-2 leading-snug">{t.instance_name}</span>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
