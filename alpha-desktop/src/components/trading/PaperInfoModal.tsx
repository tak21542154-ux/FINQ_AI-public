/**
 * PaperInfoModal.tsx — 모의투자 안내 3종(실전과 다른 점 · 자산군별 성과 비교 ·
 * 실전 전환 준비 상태)을 주문창 밖, 타이틀바의 작은 버튼으로 연다
 * (2026-11-02 토니 지시).
 *
 * ★왜 옮겼나★ 종전엔 이 셋이 주문창(`PaperTradingPanel`) 안에 접힌 아코디언
 * 세 줄로 박혀 있었다 — 주문만 내려는 고객도 이 설명 줄들을 스크롤해서 지나쳐야
 * 했다. "주문창에는 이 버튼 설명들이 있으면 안 된다"는 지시대로 전부 빼고,
 * 타이틀바(라이선스 배지 옆)의 작은 버튼 셋이 각각 독립된 창으로 연다.
 *
 * ★내용은 한 글자도 안 바꿨다★ 실제 안내(`PaperDisclosures`)·비교
 * (`PaperMarketCompare`)·준비상태(`PaperGoLive`)는 기존 컴포넌트 그대로 쓴다 —
 * 여기는 그 셋을 담는 창(틀)과, `PaperDisclosures`가 필요로 하는 자산군 고르개만
 * 새로 짓는다. `defaultOpen`만 추가해 버튼을 눌러 창을 연 순간 바로 펼쳐 둔다
 * (접힌 아코디언을 또 펼치라고 하면 같은 요청을 두 번 하는 셈이다).
 *
 * ★자산군 전환 손잡이(`onPick`)는 여기서 비운다★ 주문창 안에서는 "비교표를
 * 보다가 바로 그 자산군으로 전환"이 자연스러웠지만(같은 주문 흐름 안), 여기는
 * 주문창과 분리된 별도 창이라 "전환"이 무엇을 바꾸는지 모호해진다(어느 계좌
 * 탭을 바꾸라는 것인가?). 전환은 여전히 주문창 안의 자산군 탭(국내주식/코인
 * (원화)/해외주식/글로벌 현물/글로벌 선물)에서 하면 된다 — 읽기 전용 참고
 * 자료로만 쓴다.
 */
import { useState } from 'react'
import { PAPER_MARKETS, type PaperMarket } from '../../api/backend'
import PaperDisclosures from './PaperDisclosures'
import PaperMarketCompare from './PaperMarketCompare'
import PaperGoLive from './PaperGoLive'

interface ShellProps {
  title: string
  onClose: () => void
  children: React.ReactNode
}

/** 세 창이 공유하는 틀 — 다른 모달들과 같은 꼴(`fixed inset-0 z-50 ...`). */
function PaperInfoShell({ title, onClose, children }: ShellProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[80vh] overflow-y-auto bg-navy-900 border border-navy-700 rounded-2xl p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-bright">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 hover:text-slate-300 transition-colors"
            aria-label="닫기"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/** 「실전과 다른 점」 — 자산군별로 다른 안내라 창 안에서 자산군을 고른다. */
export function PaperDiffersModal({ onClose }: { onClose: () => void }) {
  const [market, setMarket] = useState<PaperMarket>('kr_stock')
  return (
    <PaperInfoShell title="실전과 다른 점" onClose={onClose}>
      <div className="grid grid-cols-3 gap-1 bg-navy-800 rounded-lg p-1 mb-3">
        {(Object.keys(PAPER_MARKETS) as PaperMarket[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMarket(m)}
            className={`py-1.5 rounded-md text-xxs font-semibold transition-colors ${
              market === m ? 'bg-alpha-500 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {PAPER_MARKETS[m].label}
          </button>
        ))}
      </div>
      <PaperDisclosures market={market} defaultOpen />
    </PaperInfoShell>
  )
}

/** 「자산군별 성과 비교」 — 5자산군을 한 번에 비교하므로 자산군 고르개가 없다. */
export function PaperCompareModal({ onClose }: { onClose: () => void }) {
  return (
    <PaperInfoShell title="자산군별 성과 비교" onClose={onClose}>
      <PaperMarketCompare defaultOpen />
    </PaperInfoShell>
  )
}

/** 「실전 전환 준비 상태」 — 자산군별 준비 상태를 한 번에 보여준다. */
export function PaperGoLiveModal({ onClose }: { onClose: () => void }) {
  return (
    <PaperInfoShell title="실전 전환 준비 상태" onClose={onClose}>
      <PaperGoLive defaultOpen />
    </PaperInfoShell>
  )
}
