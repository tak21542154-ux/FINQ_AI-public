import { useState } from "react";
import {
  QUICK_HELD_COUNT,
  QUICK_MULTI_WIRED,
  QUICK_ORDER_WIRED,
  QUICK_SLOT_ACTIVE,
  QUICK_WATCH_COUNT,
  quickBuyAction,
  quickCountView,
  quickMultiAction,
  quickSellAction,
  quickSlotView,
} from "@/lib/quickExecutionView";

export default function QuickExecution() {
  const [multiCount, setMultiCount] = useState(3);

  // ★판정·글자·색을 화면이 짓지 않는다★ — `lib/quickExecutionView` 한 벌이 낸다.
  //   세 단추는 ⟪부르는 자리가 0건⟫ 이라 못 누르고, 수 두 칸·계좌 칸은
  //   ⟪받는 길이 0개⟫ 라 `—`/`-` 와 사유다(§178 — 잰 적 없는 것을 적지 않는다).
  const buy = quickBuyAction(QUICK_ORDER_WIRED);
  const sell = quickSellAction(QUICK_ORDER_WIRED);
  const multi = quickMultiAction(QUICK_MULTI_WIRED);
  const watchCount = quickCountView(QUICK_WATCH_COUNT);
  const heldCount = quickCountView(QUICK_HELD_COUNT);
  const orderNote = buy.note || undefined;

  return (
    <div className="panel h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-2 py-1 border-b border-[#2a2a4a]">
        <span className="text-xs font-bold text-[#e8e8f0]">빠른실행</span>
      </div>

      <div className="flex-1 p-2 flex flex-col gap-2">
        {/* 동시매입 */}
        <div className="bg-[#16213e] rounded border border-[#2a2a4a] p-2">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] text-[#9999bb]">동시매입</span>
            <span
              className={`text-[10px] ${watchCount.known ? "text-[#FF231F]" : "text-[#555577]"}`}
              title={watchCount.title || undefined}
            >
              관심 {watchCount.text}종목
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 mb-1.5">
            <div>
              <label className="text-[10px] text-[#9999bb] block mb-0.5">투자금액</label>
              <input
                type="text"
                placeholder="1,000,000"
                disabled={!buy.enabled}
                title={orderNote}
                className="input-dark text-[11px] px-1.5 py-0.5 rounded w-full font-mono disabled:cursor-not-allowed"
              />
            </div>
            <div>
              <label className="text-[10px] text-[#9999bb] block mb-0.5">배분방식</label>
              <select
                disabled={!buy.enabled}
                title={orderNote}
                className="input-dark text-[11px] px-1.5 py-0.5 rounded w-full disabled:cursor-not-allowed"
              >
                <option>균등배분</option>
                <option>비율배분</option>
                <option>수동배분</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            disabled={!buy.enabled}
            title={buy.note || undefined}
            aria-label={buy.note ? `${buy.label} — ${buy.note}` : buy.label}
            className={`w-full py-1 rounded text-[11px] font-bold transition-all ${buy.className}`}
          >
            {buy.label}
          </button>
        </div>

        {/* 잔고매도 */}
        <div className="bg-[#16213e] rounded border border-[#2a2a4a] p-2">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] text-[#9999bb]">잔고매도</span>
            <span
              className={`text-[10px] ${heldCount.known ? "text-[#007AFF]" : "text-[#555577]"}`}
              title={heldCount.title || undefined}
            >
              보유 {heldCount.text}종목
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 mb-1.5">
            <div>
              <label className="text-[10px] text-[#9999bb] block mb-0.5">매도유형</label>
              <select
                disabled={!sell.enabled}
                title={orderNote}
                className="input-dark text-[11px] px-1.5 py-0.5 rounded w-full disabled:cursor-not-allowed"
              >
                <option>시장가</option>
                <option>지정가</option>
                <option>최우선</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-[#9999bb] block mb-0.5">비율</label>
              <select
                disabled={!sell.enabled}
                title={orderNote}
                className="input-dark text-[11px] px-1.5 py-0.5 rounded w-full disabled:cursor-not-allowed"
              >
                <option>100%</option>
                <option>50%</option>
                <option>25%</option>
              </select>
            </div>
          </div>
          <button
            type="button"
            disabled={!sell.enabled}
            title={sell.note || undefined}
            aria-label={sell.note ? `${sell.label} — ${sell.note}` : sell.label}
            className={`w-full py-1 rounded text-[11px] font-bold transition-all ${sell.className}`}
          >
            {sell.label}
          </button>
        </div>

        {/* 멀티설정 */}
        <div className="bg-[#16213e] rounded border border-[#2a2a4a] p-2">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] text-[#9999bb]">멀티설정</span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setMultiCount(Math.max(1, multiCount - 1))}
                className="w-4 h-4 rounded bg-[#2a2a4a] text-[#9999bb] text-[10px] flex items-center justify-center hover:bg-[#3a3a6a]"
              >-</button>
              <span className="text-[11px] text-white font-mono w-4 text-center">{multiCount}</span>
              <button
                onClick={() => setMultiCount(Math.min(10, multiCount + 1))}
                className="w-4 h-4 rounded bg-[#2a2a4a] text-[#9999bb] text-[10px] flex items-center justify-center hover:bg-[#3a3a6a]"
              >+</button>
              <span className="text-[10px] text-[#9999bb]">계좌</span>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1 mb-1.5">
            {Array.from({ length: multiCount }).map((_, i) => {
              const slot = quickSlotView(QUICK_SLOT_ACTIVE);
              return (
              <div key={i} className="bg-[#0f0f2a] rounded border border-[#2a2a4a] p-1 text-center">
                <div className="text-[9px] text-[#9999bb]">계좌{i + 1}</div>
                {/* ★종전엔 `i < 2` 라 앞의 두 칸이 ⟪늘 초록 「활성」⟫ 이었다★ —
                    ⟪돌고 있다⟫ 는 받은 적 없는 단정이다. 받는 길이 생기는 날
                    `quickSlotView(…)` 에 ★잰 값★ 을 넘기면 글자·색이 돌아온다. */}
                <div
                  className={`text-[9px] font-bold ${slot.className}`}
                  title={slot.title || undefined}
                >
                  {slot.text}
                </div>
              </div>
              );
            })}
          </div>
          <button
            type="button"
            disabled={!multi.enabled}
            title={multi.note || undefined}
            aria-label={multi.note ? `${multi.label} — ${multi.note}` : multi.label}
            className={`w-full py-1 rounded text-[11px] font-bold transition-all ${multi.className}`}
          >
            {multi.label}
          </button>
        </div>
      </div>
    </div>
  );
}
