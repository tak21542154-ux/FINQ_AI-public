/**
 * SystemStatusBanner — 백엔드 장애 안내 배너 (§178 정직 원칙)
 * ============================================================
 * 백엔드 `/health` 를 60초 주기로 확인한다.
 *
 * - 정상(status=ok, db=ok)      → 아무것도 렌더하지 않음 (평소 UI 무간섭)
 * - degraded / db=error         → "서버 점검 중" 경고 배너 + 사유 + 마지막 확인 시각
 * - 응답 없음(네트워크/타임아웃) → "서버에 연결할 수 없음" 경고 배너
 *
 * 절대 가짜로 '정상'이라고 표시하지 않는다. 판정 전(unknown)에는
 * 정상 배지도 장애 배너도 띄우지 않고 조용히 첫 결과를 기다린다.
 */
import { useState, useEffect } from "react";
import { API_BASE } from "@/lib/config";

type HealthState = "unknown" | "ok" | "degraded" | "unreachable";

const CHECK_INTERVAL_MS = 60_000; // 운영 백엔드 부하 최소화 — 60초 간격
const FETCH_TIMEOUT_MS = 8_000; // 무한 대기 방지

export default function SystemStatusBanner() {
  const [health, setHealth] = useState<HealthState>("unknown");
  const [reason, setReason] = useState<string>("");
  const [lastChecked, setLastChecked] = useState<string>("");

  useEffect(() => {
    let cancelled = false; // 언마운트 후 setState 방지

    const check = async () => {
      const checkedAt = new Date().toLocaleTimeString("ko-KR", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      try {
        const res = await fetch(`${API_BASE}/health`, {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && data && data.status === "ok" && data.db === "ok") {
          setHealth("ok");
          setReason("");
        } else {
          // 서버는 응답했지만 degraded / db error — 사유를 그대로 전달
          setHealth("degraded");
          setReason(typeof data?.reason === "string" ? data.reason : "");
        }
      } catch {
        // 네트워크 실패 · 타임아웃 — 응답 자체가 없음
        if (cancelled) return;
        setHealth("unreachable");
        setReason("");
      }
      if (!cancelled) setLastChecked(checkedAt);
    };

    check();
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer); // 타이머 정리 (메모리 누수 방지)
    };
  }, []);

  // 정상이거나 아직 판정 전이면 아무것도 렌더하지 않음
  if (health === "ok" || health === "unknown") return null;

  const message =
    health === "unreachable"
      ? "서버에 연결할 수 없습니다 — 일부 데이터가 표시되지 않을 수 있습니다"
      : "서버 점검 중 — 일부 데이터가 표시되지 않을 수 있습니다";

  return (
    <div
      role="alert"
      className="flex items-center justify-center gap-2 flex-shrink-0 px-3"
      style={{
        // 경고 = 프로젝트 골드 액센트(#f5c842) 계열, 다크 배경 위 고대비
        minHeight: "30px",
        padding: "5px 12px",
        backgroundColor: "#2a1f05",
        borderBottom: "1px solid #f5c842",
        zIndex: 10000,
        position: "relative",
      }}
    >
      <span
        className="inline-block rounded-full animate-pulse flex-shrink-0"
        style={{ width: "8px", height: "8px", backgroundColor: "#f5c842" }}
      />
      <span style={{ color: "#f5c842", fontSize: "12px", fontWeight: 700 }}>
        {message}
      </span>
      {reason && (
        <span style={{ color: "#b89a4f", fontSize: "11px" }}>({reason})</span>
      )}
      {lastChecked && (
        <span
          className="font-mono"
          style={{ color: "#858b92", fontSize: "10px" }}
        >
          마지막 확인 {lastChecked}
        </span>
      )}
    </div>
  );
}
