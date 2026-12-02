import { useState } from "react";

export interface AIConfirmModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onSkip: () => void;
  onClose: () => void;
  stock: {
    code: string;
    name: string;
    changeRate: number;
    condition: string;  // "등락률 +3.2%, 거래량 급증"
    signal: string;     // "관심 조건 충족"
  };
}

export default function AIConfirmModal({
  isOpen,
  onConfirm,
  onSkip,
  onClose,
  stock,
}: AIConfirmModalProps) {
  const [doNotAskAgain, setDoNotAskAgain] = useState(false);

  if (!isOpen) return null;

  const handleConfirm = () => {
    if (doNotAskAgain) {
      const skipped = JSON.parse(localStorage.getItem("ai_skip_stocks") || "[]") as string[];
      if (!skipped.includes(stock.code)) {
        localStorage.setItem("ai_skip_stocks", JSON.stringify([...skipped, stock.code]));
      }
    }
    onConfirm();
  };

  const handleSkip = () => {
    if (doNotAskAgain) {
      const skipped = JSON.parse(localStorage.getItem("ai_skip_stocks") || "[]") as string[];
      if (!skipped.includes(stock.code)) {
        localStorage.setItem("ai_skip_stocks", JSON.stringify([...skipped, stock.code]));
      }
    }
    onSkip();
  };

  const isPositive = stock.changeRate >= 0;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.80)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 10000,
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          backgroundColor: "#1a1a1a",
          border: "1px solid #8e0a23",
          borderRadius: 10,
          width: "100%",
          maxWidth: 380,
          overflow: "hidden",
          boxShadow: "0 20px 60px rgba(0,0,0,0.7)",
        }}
      >
        {/* 헤더 — 버건디 */}
        <div
          style={{
            backgroundColor: "#8e0a23",
            padding: "12px 16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>
            🤖 AI 분석 결과
          </span>
          <button
            onClick={onClose}
            style={{
              background: "none",
              border: "none",
              color: "rgba(255,255,255,0.7)",
              fontSize: 16,
              cursor: "pointer",
              padding: "2px 6px",
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>

        {/* 본문 */}
        <div style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
          {/* 종목명 + 코드 */}
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#e8e8e8", marginBottom: 2 }}>
              {stock.name}
            </div>
            <div style={{ fontSize: 12, color: "#666688", fontFamily: "monospace" }}>
              {stock.code}
            </div>
          </div>

          {/* 신호 뱃지 */}
          <div style={{ textAlign: "center" }}>
            <span
              style={{
                display: "inline-block",
                backgroundColor: isPositive ? "rgba(48,209,88,0.15)" : "rgba(0,122,255,0.15)",
                border: `1px solid ${isPositive ? "#30D158" : "#007AFF"}`,
                borderRadius: 20,
                padding: "4px 14px",
                fontSize: 11,
                fontWeight: 700,
                color: isPositive ? "#30D158" : "#007AFF",
              }}
            >
              {stock.signal}
            </span>
          </div>

          {/* 조건 충족 내용 */}
          <div
            style={{
              backgroundColor: "#111",
              border: "1px solid #2a2a4a",
              borderRadius: 6,
              padding: "10px 12px",
            }}
          >
            <div style={{ fontSize: 10, color: "#888899", marginBottom: 4 }}>조건 충족 내용</div>
            <div style={{ fontSize: 12, color: "#e8e8e8", lineHeight: 1.6 }}>
              {stock.condition}
            </div>
            <div
              style={{
                marginTop: 6,
                fontSize: 13,
                fontWeight: 700,
                color: isPositive ? "#FF231F" : "#007AFF",
                fontFamily: "monospace",
              }}
            >
              {isPositive ? "+" : ""}{stock.changeRate.toFixed(2)}%
            </div>
          </div>

          {/* AI 분석 요약 */}
          <div style={{ fontSize: 11, color: "#9999bb", lineHeight: 1.6 }}>
            🤖 AI 분석: 설정된 조건을 충족하는 종목이 감지되었습니다. 매수 대기 목록에 추가하시겠습니까?
          </div>

          {/* 면책 경고 */}
          <div
            style={{
              backgroundColor: "rgba(142,10,35,0.1)",
              border: "1px solid rgba(142,10,35,0.4)",
              borderRadius: 5,
              padding: "8px 10px",
              fontSize: 10,
              color: "#c08080",
              lineHeight: 1.5,
            }}
          >
            ⚠️ 매매 결정은 고객 본인의 책임입니다. AI 분석은 참고용이며 투자를 권유하지 않습니다.
          </div>

          {/* 버튼 */}
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={handleConfirm}
              style={{
                flex: 1,
                padding: "10px 0",
                fontSize: 12,
                fontWeight: 700,
                color: "#000",
                backgroundColor: "#30D158",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              ✅ 예, 매수 대기 추가
            </button>
            <button
              onClick={handleSkip}
              style={{
                flex: 1,
                padding: "10px 0",
                fontSize: 12,
                fontWeight: 700,
                color: "#e8e8e8",
                backgroundColor: "#2a2a3a",
                border: "1px solid #444466",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              ❌ 아니오, 건너뜀
            </button>
          </div>

          {/* 다시 묻지 않기 체크박스 */}
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              cursor: "pointer",
              fontSize: 11,
              color: "#666688",
            }}
          >
            <input
              type="checkbox"
              checked={doNotAskAgain}
              onChange={(e) => setDoNotAskAgain(e.target.checked)}
              style={{ accentColor: "#8e0a23", width: 14, height: 14 }}
            />
            이 종목은 앞으로 묻지 않기
          </label>
        </div>
      </div>
    </div>
  );
}
