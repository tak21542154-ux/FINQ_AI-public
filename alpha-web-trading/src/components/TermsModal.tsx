import { useState, useEffect } from "react";

const TERMS_STORAGE_KEY = "alpha_terms_agreed_v1";

interface TermsModalProps {
  /** 외부에서 강제로 열기/닫기 제어 (옵션) */
  forceOpen?: boolean;
  onAgreed?: () => void;
}

export function useTermsAgreed(): boolean {
  if (typeof window === "undefined") return true;
  return localStorage.getItem(TERMS_STORAGE_KEY) === "true";
}

export default function TermsModal({ forceOpen, onAgreed }: TermsModalProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (forceOpen !== undefined) {
      setIsOpen(forceOpen);
      return;
    }
    // 최초 방문 확인
    const agreed = localStorage.getItem(TERMS_STORAGE_KEY);
    if (!agreed) {
      setIsOpen(true);
    }
  }, [forceOpen]);

  const handleAgree = () => {
    if (!checked) return;
    localStorage.setItem(TERMS_STORAGE_KEY, "true");
    setIsOpen(false);
    onAgreed?.();
  };

  if (!isOpen) return null;

  const items = [
    "본 서비스는 투자 자동화 도구 SaaS입니다.",
    "AI 분석은 참고용이며 투자 결정은 고객 본인의 책임입니다.",
    "당사는 고객 자산을 보관하거나 거래를 중개하지 않습니다.",
    "고객 본인의 증권사/거래소 계정을 직접 이용합니다.",
    "과거 수익률이 미래 수익을 보장하지 않습니다.",
    "코인선물 등 고위험 상품 투자는 원금 초과 손실이 가능합니다.",
  ];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.85)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
      }}
    >
      <div
        style={{
          backgroundColor: "#1a1a1a",
          border: "1px solid #8e0a23",
          borderRadius: 10,
          width: "100%",
          maxWidth: 420,
          overflow: "hidden",
          boxShadow: "0 20px 60px rgba(0,0,0,0.8)",
        }}
      >
        {/* 헤더 */}
        <div
          style={{
            backgroundColor: "#8e0a23",
            padding: "14px 18px",
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>
            ⚠️ 서비스 이용 전 확인사항
          </div>
          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.7)", marginTop: 3 }}>
            알파시스템 — 투자 자동화 도구
          </div>
        </div>

        {/* 본문 */}
        <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
          {/* 항목 목록 */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {items.map((item, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  padding: "8px 10px",
                  backgroundColor: "#111",
                  borderRadius: 5,
                  border: "1px solid #2a2a2a",
                }}
              >
                <span style={{ color: "#30D158", fontSize: 13, flexShrink: 0, marginTop: 1 }}>✓</span>
                <span style={{ fontSize: 12, color: "#e0e0e0", lineHeight: 1.5 }}>{item}</span>
              </div>
            ))}
          </div>

          {/* 전체 동의 체크박스 */}
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              cursor: "pointer",
              marginTop: 4,
              padding: "10px 12px",
              backgroundColor: checked ? "rgba(142,10,35,0.1)" : "#0d0d0d",
              borderRadius: 6,
              border: `1px solid ${checked ? "#8e0a23" : "#2a2a2a"}`,
              transition: "all 0.2s",
            }}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              style={{ accentColor: "#8e0a23", width: 16, height: 16 }}
            />
            <span style={{ fontSize: 12, color: checked ? "#e8e8e8" : "#888899", fontWeight: checked ? 700 : 400 }}>
              위 내용을 모두 확인하였으며, 이에 동의합니다.
            </span>
          </label>

          {/* 동의 버튼 */}
          <button
            onClick={handleAgree}
            disabled={!checked}
            style={{
              width: "100%",
              padding: "12px 0",
              fontSize: 13,
              fontWeight: 700,
              color: checked ? "#fff" : "#555",
              backgroundColor: checked ? "#8e0a23" : "#1a1a1a",
              border: `1px solid ${checked ? "#8e0a23" : "#333"}`,
              borderRadius: 6,
              cursor: checked ? "pointer" : "not-allowed",
              transition: "all 0.2s",
            }}
          >
            동의하고 시작하기
          </button>

          <div style={{ fontSize: 9, color: "#444466", textAlign: "center", lineHeight: 1.5 }}>
            본 동의는 브라우저에 저장되며, 다음 방문 시 표시되지 않습니다.
          </div>
        </div>
      </div>
    </div>
  );
}
