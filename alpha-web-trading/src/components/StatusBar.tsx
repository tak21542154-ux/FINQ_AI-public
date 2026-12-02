/**
 * StatusBar — Alpha System 시그니처 하단 바
 * 얇고 정돈된 느낌 (28px 고정)
 */
import { useState, useEffect } from "react";
import { API_BASE } from "@/lib/config";
// 고객센터 번호는 제품 한 벌만 쓴다 — 이 자리에는 저장소 전체에서 여기 한 곳뿐이던
// `1588-`으로 시작하는 자리표시자 번호가 박혀 있었다(§178 — 없는 번호를 그리지 않는다).
// 그 숫자를 코멘트에도 다시 적지 않는다: 시험이 「이 앱 소스에 0곳」을 못 박는다.
import { SUPPORT_PHONE } from "@/lib/loginRecoveryGuide";
// 판정과 글자는 한 벌에서 낸다 — 갈라지면 이 바가 또 거짓을 말한다(§178).
import {
  bridgeLinkView,
  marketIndexView,
  type MarketIndex,
} from "@/lib/statusBarView";
// 지수는 ★앱 전체에서 한 번만★ 묻는다 — 상단 툴 바가 같은 두 칸을 그리기 때문이다.
// (묻는 쪽은 `lib/marketIndicesStore` 하나 · 토큰도 거기서 싣는다.)
import { useMarketIndices } from "@/hooks/useMarketIndices";
// 두 손잡이(원격지원·고객센터)가 눌렸을 때 읽을 것 — 글자는 한 벌에서만 난다.
import {
  statusBarSupportGuide,
  type SupportDeskKind,
} from "@/lib/statusBarSupport";

interface Props {
  bridgeReached: boolean;
  bridgeHealth: unknown;
}

export default function StatusBar({ bridgeReached, bridgeHealth }: Props) {
  const [timeStr, setTimeStr] = useState(() =>
    new Date().toLocaleTimeString("ko-KR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
  );
  // 실제 연결 상태 (가짜 "정상" 표시 금지 — 각각 구분)
  const [backendConnected, setBackendConnected] = useState(false);
  // 브리지 상태는 App.tsx에서 한 번 묻는 값을 받아 쓴다 — 위·아래 두 바가 서로 다른 말을 하지 않게 한다.
  const bridge = bridgeLinkView(bridgeReached, bridgeHealth);
  // ★상단 툴 바와 ⟪같은 답⟫ 을 본다★ 묻는 쪽은 앱에 하나뿐이다(§178).
  const indices = useMarketIndices();
  // ★두 손잡이는 종전에 `onClick` 이 0개였다★ 글자색만 흰색으로 밝아져 눌리는
  // 것처럼 보였고, 눌러도 아무 일이 없었다(BACKLOG 조각 `ᵈʳᵛ-ᑫᵏᵉˣᵈᵉᵃᵈ ㊁`).
  const [desk, setDesk] = useState<SupportDeskKind | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeStr(
        new Date().toLocaleTimeString("ko-KR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // 백엔드 헬스 폴림 — /api/health
  useEffect(() => {
    const checkBackend = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/health`, {
          signal: AbortSignal.timeout(4000),
        });
        setBackendConnected(res.ok);
      } catch {
        setBackendConnected(false);
      }
    };
    checkBackend();
    const timer = setInterval(checkBackend, 15_000);
    return () => clearInterval(timer);
  }, []);

  const divider = (
    <div
      className="flex-shrink-0"
      style={{ width: "1px", height: "12px", backgroundColor: "#2e1f1f" }}
    />
  );

  const renderIndex = (label: string, idx: MarketIndex | null, note: string) => {
    const v = marketIndexView(idx, note);
    return (
      <div
        className="flex items-center gap-1.5 text-[10px]"
        title={v.title || undefined}
      >
        <span style={{ color: "#858b92" }}>{label}</span>
        <span
          className="font-mono"
          style={{ color: v.known ? "#ffffff" : v.color }}
        >
          {v.valueText}
        </span>
        {/* 모르는 회에는 등락 두 칸이 ★0픽셀★ 이다 — 없는 수를 지어내지 않는다. */}
        {v.changeText && (
          <span className="font-mono" style={{ color: v.color }}>
            {v.changeText}
          </span>
        )}
        {v.rateText && (
          <span className="text-[9px]" style={{ color: v.color }}>
            {v.rateText}
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      className="flex items-center justify-between px-3 flex-shrink-0"
      style={{
        height: "26px",
        backgroundColor: "#1a0f0f",
        borderTop: "1px solid #2e1f1f",
      }}
    >
      {/* 좌측: 시장 지수 */}
      <div className="flex items-center gap-3">
        {/* ★이제 받는 경로가 있다★ `/api/market/indices` 가 내는 수를 그대로 그린다 —
            못 받은 회엔 지금처럼 `—` 와 ★갈래별 사유★ 만 남긴다(§178).
            서버가 `stale` 로 답한 회는 『직전 정규장 종가』 를 쪽지로 달아 둔다. */}
        {renderIndex("KOSPI", indices.kospi, indices.note)}
        {divider}
        {renderIndex("KOSDAQ", indices.kosdaq, indices.note)}
        {divider}

        {/* 백엔드 연결 상태 (가짜 "정상" 아님 — 실제 /api/health 결과) */}
        <div className="flex items-center gap-1 text-[10px]" title="알파시스템 백엔드 서버 연결 상태">
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${backendConnected ? "animate-pulse" : ""}`}
            style={{ backgroundColor: backendConnected ? "#00b43c" : "#c94060" }}
          />
          <span style={{ color: backendConnected ? "#00b43c" : "#c94060" }}>
            {backendConnected ? "서버 연결됨" : "서버 끊김"}
          </span>
        </div>

        {divider}

        {/* 브리지(키움 OCX) 연결 상태 — 백엔드와 별개 */}
        <div className="flex items-center gap-1 text-[10px]" title={bridge.title}>
          <span
            className={`inline-block w-1.5 h-1.5 rounded-full ${bridge.pulse ? "animate-pulse" : ""}`}
            style={{ backgroundColor: bridge.color }}
          />
          <span style={{ color: bridge.color }}>{bridge.label}</span>
        </div>

        {divider}

        {/* 시간 */}
        <span className="font-mono text-[10px]" style={{ color: "#4a4a4a" }}>
          {timeStr}
        </span>
      </div>

      {/* 우측: 링크 */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setDesk("remote")}
          title="원격 지원 요청 — 상담원이 원격으로 초기 설정을 도와드립니다"
          className="flex items-center gap-1 text-[10px] transition-colors"
          style={{ color: "#858b92" }}
          onMouseEnter={(e) =>
            ((e.currentTarget as HTMLButtonElement).style.color = "#ffffff")
          }
          onMouseLeave={(e) =>
            ((e.currentTarget as HTMLButtonElement).style.color = "#858b92")
          }
        >
          <svg
            width="9"
            height="9"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
            <line x1="8" y1="21" x2="16" y2="21" />
            <line x1="12" y1="17" x2="12" y2="21" />
          </svg>
          원격지원
        </button>

        {divider}

        <button
          onClick={() => setDesk("center")}
          title="고객센터 — 전화·네이버 톡톡·1:1 상담"
          className="flex items-center gap-1 text-[10px] transition-colors"
          style={{ color: "#858b92" }}
          onMouseEnter={(e) =>
            ((e.currentTarget as HTMLButtonElement).style.color = "#ffffff")
          }
          onMouseLeave={(e) =>
            ((e.currentTarget as HTMLButtonElement).style.color = "#858b92")
          }
        >
          <svg
            width="9"
            height="9"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
          고객센터
          <span style={{ color: "#c94060", fontWeight: 700 }}>{SUPPORT_PHONE}</span>
        </button>

        {divider}

        <span className="text-[9px]" style={{ color: "#4a4a4a" }}>
          v2.1.4
        </span>

        {/* α 뱃지 */}
        <div className="flex items-center gap-1">
          <div
            className="flex items-center justify-center text-[9px] font-black text-white rounded"
            style={{
              width: "14px",
              height: "14px",
              background: "linear-gradient(135deg, #8e0a23, #c94060)",
            }}
          >
            α
          </div>
          <span className="text-[9px]" style={{ color: "#4a4a4a" }}>
            Alpha System
          </span>
        </div>
      </div>

      {/* 두 손잡이가 눌리면 읽을 것이 뜬다 — 종전엔 눌러도 아무 일이 없었다. */}
      {desk && <SupportDeskNotice kind={desk} onClose={() => setDesk(null)} />}
    </div>
  );
}

// ─── 원격지원·고객센터 안내 ────────────────────────────────────────────
/**
 * 문구는 한 글자도 여기서 만들지 않는다 — `statusBarSupportGuide()` 한 벌만 그린다
 * (같은 규약: `LoginScreen.RecoveryNotice` · `loginRecoveryGuide`).
 * 색·테두리는 이 앱의 `TermsModal` 한 벌과 같다 — 새 색 0개.
 */
function SupportDeskNotice({
  kind,
  onClose,
}: {
  kind: SupportDeskKind;
  onClose: () => void;
}) {
  const g = statusBarSupportGuide(kind);
  const linkStyle: React.CSSProperties = {
    display: "block",
    textAlign: "center",
    padding: "9px 0",
    borderRadius: "5px",
    fontSize: "12px",
    fontWeight: 700,
    textDecoration: "none",
  };
  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.85)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 99999,
        padding: "16px",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: "#1a1a1a",
          border: "1px solid #8e0a23",
          borderRadius: "10px",
          padding: "20px",
          width: "100%",
          maxWidth: "420px",
          maxHeight: "86vh",
          overflowY: "auto",
          boxShadow: "0 20px 60px rgba(0,0,0,0.8)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "12px",
          }}
        >
          <span style={{ color: "#ffffff", fontSize: "14px", fontWeight: 700 }}>
            {g.heading}
          </span>
          <button
            onClick={onClose}
            aria-label="닫기"
            style={{
              background: "none",
              border: "none",
              color: "#858b92",
              fontSize: "18px",
              cursor: "pointer",
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>

        <p
          style={{
            color: "#e8e8f5",
            fontSize: "12.5px",
            fontWeight: 700,
            lineHeight: 1.6,
            margin: "0 0 12px",
            wordBreak: "keep-all",
          }}
        >
          {g.title}
        </p>

        <ol style={{ margin: "0 0 14px", paddingLeft: "18px" }}>
          {g.steps.map((step) => (
            <li
              key={step}
              style={{
                color: "#9a9aa8",
                fontSize: "12px",
                lineHeight: 1.65,
                marginBottom: "7px",
                wordBreak: "keep-all",
              }}
            >
              {step}
            </li>
          ))}
        </ol>

        <div
          style={{
            border: "1px solid #2e1f1f",
            borderRadius: "5px",
            padding: "9px 11px",
            marginBottom: "14px",
            color: "#858b92",
            fontSize: "11px",
            lineHeight: 1.6,
            wordBreak: "keep-all",
          }}
        >
          {g.hoursNote}
        </div>

        <a
          href={g.telHref}
          style={{
            ...linkStyle,
            backgroundColor: "#8e0a23",
            color: "#ffffff",
            marginBottom: "7px",
          }}
        >
          {g.phoneText}
        </a>
        <a
          href={g.talk.url}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            ...linkStyle,
            border: "1px solid #2e1f1f",
            color: "#c9c9d4",
            marginBottom: "7px",
          }}
        >
          {g.talk.label}
        </a>
        <a
          href={g.consult.url}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            ...linkStyle,
            border: "1px solid #2e1f1f",
            color: "#c9c9d4",
          }}
        >
          {g.consult.label}
        </a>
      </div>
    </div>
  );
}
