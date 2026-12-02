/**
 * BottomLogDrawer — '내 기록' 토글 버튼 + 오버레이 (#23 → #44 개편)
 *
 * #44: 별도 하단 줄을 차지하지 않도록, StatusBar(코스피/코스닥/휴장 칸)에 임베드되는
 *   작은 토글 버튼만 렌더한다. 펼치면 화면 하단에 오버레이(fixed)로 MyLogsPanel 이 뜬다.
 *   기본 접힘. 로그인/데이터/서브탭은 MyLogsPanel 이 자체 관리(props 불필요).
 */
import { useState } from 'react'
import MyLogsPanel from './MyLogsPanel'

export default function BottomLogDrawer() {
  const [open, setOpen] = useState(false)

  return (
    <>
      {/* StatusBar 에 들어가는 토글 버튼 */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="text-xxs text-slate-400 hover:text-alpha-400 transition-colors"
        aria-expanded={open}
        title="내 기록 (접속·매매 로그)"
      >
        📜 내 기록
      </button>

      {/* 펼침 오버레이 — 하단(상태바 위)에 뜬다. 바깥 클릭/✕ 로 닫힘. */}
      {open && (
        <>
          <div className="fixed inset-0 z-[55]" onClick={() => setOpen(false)} />
          <div className="fixed bottom-7 right-2 z-[56] w-[560px] max-w-[94vw] h-80 bg-navy-950 border border-navy-600 rounded-xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-navy-700 shrink-0">
              <span className="text-xxs font-semibold text-slate-300">📜 내 기록 — 접속·매매 로그</span>
              <button
                onClick={() => setOpen(false)}
                className="text-slate-500 hover:text-slate-200 w-6 h-6 flex items-center justify-center rounded"
                title="닫기"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 min-h-0 p-1.5">
              <MyLogsPanel />
            </div>
          </div>
        </>
      )}
    </>
  )
}
