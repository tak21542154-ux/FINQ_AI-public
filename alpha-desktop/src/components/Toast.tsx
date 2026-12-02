import { useEffect, useState } from 'react'
import { toastReadMs } from '../lib/toastReadMs'

export type ToastKind = 'success' | 'error' | 'info' | 'warn'

interface ToastItem {
  id: number
  kind: ToastKind
  text: string
  onClick?: () => void
  /** 본문과 **따로** 그릴 «행동» 한 줄. 없으면 아무것도 강조하지 않는다. */
  warning?: string | null
}

interface ToastDetail {
  kind?: ToastKind
  text: string
  durationMs?: number
  // 클릭 액션(선택) — 있으면 토스트가 클릭 가능해지고, 클릭 시 실행 후 닫힌다.
  // (Phase C3: 커뮤니티 '내 글에 새 댓글' 알림 → 해당 글로 이동)
  onClick?: () => void
  // ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗★ 토스트는 지금까지 문자열 **하나**만 받았다. 그래서
  // 미체결 표의 [정정]·[취소] 는 「접수됐는지 모른다 — 목록을 먼저 확인하라」를
  // 본문에 섞어 넣을 수밖에 없었고, 가장 중요한 한 줄이 가장 안 보였다.
  // 여기 실으면 본문 아래 별도 블록(⚠️ · role="alert")으로 그린다.
  warning?: string | null
}

let _idSeq = 0

// 외부에서 호출하는 헬퍼 — alert() 대체
export function toast(
  text: string,
  kind: ToastKind = 'info',
  durationMs = 4000,
  onClick?: () => void,
  warning?: string | null,
) {
  window.dispatchEvent(new CustomEvent<ToastDetail>('alpha:toast', {
    detail: { kind, text, durationMs, onClick, warning },
  }))
}

export const toastSuccess = (text: string) => toast(text, 'success', 3500)
/** `opts.warning` 을 주면 그 한 줄만 본문과 갈라 강조해 그린다(안 주면 종전과 같다). */
export const toastError   = (text: string, opts?: { warning?: string | null }) =>
  toast(text, 'error', 6000, undefined, opts?.warning ?? null)
export const toastInfo    = (text: string) => toast(text, 'info', 3500)
export const toastWarn    = (text: string) => toast(text, 'warn', 4500)

const KIND_STYLES: Record<ToastKind, { bg: string; border: string; text: string; icon: string }> = {
  success: { bg: 'bg-profit/10', border: 'border-profit/40', text: 'text-profit', icon: '✓' },
  error:   { bg: 'bg-loss/10',   border: 'border-loss/40',   text: 'text-loss',   icon: '✕' },
  info:    { bg: 'bg-blue-600/10', border: 'border-blue-500/40', text: 'text-blue-300', icon: 'ℹ' },
  warn:    { bg: 'bg-warn/10',   border: 'border-warn/40',   text: 'text-warn',   icon: '⚠' },
}

export default function ToastContainer() {
  const [items, setItems] = useState<ToastItem[]>([])

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<ToastDetail>).detail
      if (!detail?.text) return
      const id = ++_idSeq
      const item: ToastItem = {
        id, kind: detail.kind || 'info', text: detail.text,
        onClick: detail.onClick, warning: detail.warning ?? null,
      }
      setItems((prev) => [...prev, item])
      // 자동닫힘은 종류가 정한 시간을 **하한**으로 두고 글자 수에 맞춰 늘린다.
      // 마켓 복제 토스트가 「무엇이 안 들어갔는지」를 실으면서 107자·4줄까지 길어졌는데
      // success 는 3500ms 라 첫 줄과 조금밖에 못 읽혔다(조각 ㋿¹⁶ᵇ³²¹ 실측).
      // 강조 줄도 **읽어야 하는 글자**다 — 길이에서 빼면 그만큼 일찍 닫힌다.
      const ms = toastReadMs(`${item.text} ${item.warning ?? ''}`, detail.durationMs ?? 4000)
      window.setTimeout(() => {
        setItems((prev) => prev.filter((t) => t.id !== id))
      }, ms)
    }
    window.addEventListener('alpha:toast', handler as EventListener)
    return () => window.removeEventListener('alpha:toast', handler as EventListener)
  }, [])

  if (items.length === 0) return null

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none max-w-sm">
      {items.map((t) => {
        const s = KIND_STYLES[t.kind]
        return (
          <div
            key={t.id}
            // onClick 있으면 클릭 액션 실행 후 즉시 닫기 (커서로 클릭 가능함을 표시)
            onClick={
              t.onClick
                ? () => {
                    setItems((prev) => prev.filter((x) => x.id !== t.id))
                    t.onClick?.()
                  }
                : undefined
            }
            role={t.onClick ? 'button' : undefined}
            className={[
              `pointer-events-auto ${s.bg} ${s.border} border rounded-xl shadow-2xl px-4 py-3 flex items-start gap-3 backdrop-blur-md transition-all`,
              t.onClick ? 'cursor-pointer hover:brightness-125' : '',
            ].join(' ')}
            style={{ animation: 'alpha-slide-in 200ms ease-out' }}
          >
            <span className={`${s.text} text-base font-bold shrink-0`}>{s.icon}</span>
            <span className={`${s.text} text-xs leading-snug`}>
              {t.text}
              {/* 못 가른 회에는 이 블록 자체가 없다 — 결과가 분명한 실패에까지
                  「확인해 보라」를 씌우면 없는 불확실을 지어내는 것이다(§178). */}
              {t.warning && (
                <span
                  role="alert"
                  className="mt-1.5 flex items-start gap-1 rounded border border-warn/60 bg-warn/15 px-1.5 py-1 font-bold text-warn"
                >
                  <span aria-hidden="true">⚠️</span>
                  <span>{t.warning}</span>
                </span>
              )}
            </span>
            {/* 자동닫힘이 글자 수만큼 길어졌다(최대 10초) — 다 읽은 고객이 기다리지 않게 닫기를 준다.
                카드 onClick(있을 때)과 겹치지 않도록 전파를 막는다. */}
            <button
              type="button"
              aria-label="알림 닫기"
              title="닫기"
              onClick={(e) => {
                e.stopPropagation()
                setItems((prev) => prev.filter((x) => x.id !== t.id))
              }}
              className={`${s.text} shrink-0 -mr-1 -mt-0.5 px-1 text-xs leading-none opacity-60 hover:opacity-100`}
            >
              ✕
            </button>
          </div>
        )
      })}
    </div>
  )
}
