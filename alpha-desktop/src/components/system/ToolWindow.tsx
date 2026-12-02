/**
 * ToolWindow — 부가서비스 플로팅 창(#28)
 *
 * 제목바 드래그로 이동, 우하단 핸들로 크기조절, 최소화/최대화/닫기 버튼.
 * 앱 내부 오버레이 창(멀티프로세스 아님). 부가서비스 글씨가 작다는 지적(#28)을 반영해
 * 창 본문 기본 글자를 살짝 키운다(text-sm 베이스).
 */
import { useEffect, useRef } from 'react'
import { useToolWindowStore } from '../../store/useToolWindowStore'
import { keepToolWindowReachable } from '../../lib/toolWindowFit'

export default function ToolWindow({ title, children }: { title: string; children: React.ReactNode }) {
  const { minimized, maximized, x, y, w, h, close, setMinimized, toggleMaximized, setPos, setSize } = useToolWindowStore()
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)
  const resizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null)

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (dragRef.current) {
        const d = dragRef.current
        // 상한은 종전 그대로다(가로 120 · 세로 60 · 위 28) — 수를 여기 박아 두면
        // 앱 창이 줄었을 때 되잡는 쪽(`reclaimOpenWindow`)과 잣대가 갈려, 구석으로
        // 밀어 둔 창이 화면 한가운데로 되돌아온다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶‴ˣ¹⁗‴).
        const p = keepToolWindowReachable({
          x: d.origX + (e.clientX - d.startX),
          y: d.origY + (e.clientY - d.startY),
          viewportW: window.innerWidth,
          viewportH: window.innerHeight,
        })
        setPos(p.x, p.y)
      } else if (resizeRef.current) {
        const r = resizeRef.current
        setSize(
          Math.max(360, r.origW + (e.clientX - r.startX)),
          Math.max(220, r.origH + (e.clientY - r.startY)),
        )
      }
    }
    const onUp = () => { dragRef.current = null; resizeRef.current = null }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp) }
  }, [setPos, setSize])

  // 최소화 — 하단 작은 바만
  if (minimized) {
    return (
      <div className="fixed bottom-8 left-4 z-[95] flex items-center gap-2 bg-navy-900 border border-alpha-500/40 rounded-lg shadow-2xl px-3 py-1.5">
        <span className="text-xxs text-slate-200">🗔 {title}</span>
        <button onClick={() => setMinimized(false)} className="text-xxs text-alpha-300 hover:text-alpha-200" title="복원">▢</button>
        <button onClick={close} className="text-xxs text-slate-500 hover:text-loss" title="닫기">✕</button>
      </div>
    )
  }

  const style: React.CSSProperties = maximized
    ? { left: 4, top: 30, width: 'calc(100vw - 8px)', height: 'calc(100vh - 70px)' }
    : { left: x, top: y, width: w, height: h }

  return (
    <div
      className="fixed z-[95] flex flex-col bg-navy-900 border border-alpha-500/40 rounded-xl shadow-2xl overflow-hidden text-sm"
      style={style}
    >
      {/* 제목바 (드래그) */}
      <div
        className="shrink-0 flex items-center justify-between px-3 py-1.5 bg-navy-950 border-b border-navy-700 cursor-move select-none"
        onPointerDown={(e) => {
          if (maximized) return
          dragRef.current = { startX: e.clientX, startY: e.clientY, origX: x, origY: y }
        }}
      >
        <span className="text-xs font-semibold text-slate-200">🗔 {title}</span>
        <div className="flex items-center gap-1">
          <button onClick={() => setMinimized(true)} title="최소화"
            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-navy-700">─</button>
          <button onClick={toggleMaximized} title={maximized ? '이전 크기' : '최대화'}
            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-navy-700">{maximized ? '❐' : '▢'}</button>
          <button onClick={close} title="닫기"
            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-loss/70">✕</button>
        </div>
      </div>

      {/* 본문 */}
      <div className="flex-1 min-h-0 overflow-hidden">{children}</div>

      {/* 우하단 리사이즈 핸들 */}
      {!maximized && (
        <div
          className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize"
          onPointerDown={(e) => {
            resizeRef.current = { startX: e.clientX, startY: e.clientY, origW: w, origH: h }
          }}
          title="크기 조절"
        >
          <div className="absolute bottom-1 right-1 w-2 h-2 border-r-2 border-b-2 border-slate-500" />
        </div>
      )}
    </div>
  )
}
