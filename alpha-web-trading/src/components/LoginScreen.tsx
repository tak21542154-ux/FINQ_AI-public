/**
 * LoginScreen.tsx — Step 1: 알파시스템 계정 로그인
 * 원본 디자인 재현: 노란색 로그인 버튼, 아이디저장, 자동로그인, 공용PC 옵션
 * v2.1 — 무료체험 신청 연동 (FreeTrialForm)
 */
import { useState, useEffect } from "react";
import {
  getSavedId,
  saveId,
  clearSavedId,
  isAutoLoginEnabled,
  setAutoLogin,
  loginApi,
  saveTokens,
  AuthTokens,
} from "@/lib/auth";
import FreeTrialForm from "./FreeTrialForm";
import { LOGIN_ID_BLANK_NOTE, LOGIN_ID_LABEL, LOGIN_ID_PLACEHOLDER } from "@/lib/loginIdInput";
import {
  loginRecoveryGuide,
  type RecoveryKind,
} from "@/lib/loginRecoveryGuide";

const ALPHA_YELLOW = "#f5c842";
const BG_DARK = "#0d0d1a";
const PANEL_BG = "#161628";
const BORDER = "#2a2a4a";
const TEXT_MUTED = "#7777aa";
const INPUT_BG = "#0d0d1a";

interface Props {
  onSuccess: (tokens: AuthTokens) => void;
}

export default function LoginScreen({ onSuccess }: Props) {
  const [showTrial, setShowTrial] = useState(false);
  // 「아이디 찾기」·「비밀번호 찾기」 — 눌렀을 때 읽을 것을 띄운다(종전엔 둘 다 href="#").
  const [recovery, setRecovery] = useState<RecoveryKind | null>(null);
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [saveIdChecked, setSaveIdChecked] = useState(false);
  const [autoLoginChecked, setAutoLoginChecked] = useState(false);
  const [publicPC, setPublicPC] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // 초기화: 저장된 아이디/자동로그인 설정 로드
  useEffect(() => {
    const savedId = getSavedId();
    if (savedId) {
      setUserId(savedId);
      setSaveIdChecked(true);
    }
    const autoLogin = isAutoLoginEnabled();
    setAutoLoginChecked(autoLogin);
  }, []);

  const handleLogin = async () => {
    if (!userId.trim()) {
      setError(LOGIN_ID_BLANK_NOTE);
      return;
    }
    if (!password.trim()) {
      setError("비밀번호를 입력하세요.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      // 항상 실제 백엔드 API로 로그인 (중앙 config API_BASE 사용, 우회 없음)
      const tokens = await loginApi(userId.trim(), password);

      // 아이디 저장 처리
      if (saveIdChecked && !publicPC) {
        saveId(userId.trim());
      } else {
        clearSavedId();
      }
      setAutoLogin(autoLoginChecked && !publicPC);

      // 토큰 저장
      saveTokens(tokens, publicPC);

      onSuccess(tokens);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "로그인 실패. 다시 시도하세요.");
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleLogin();
  };

  // 무료체험 폼 표시
  if (showTrial) {
    return <FreeTrialForm onBack={() => setShowTrial(false)} />;
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: BG_DARK,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "'Noto Sans KR', sans-serif",
      }}
    >
      <div
        style={{
          width: "340px",
          backgroundColor: PANEL_BG,
          border: `1px solid ${BORDER}`,
          borderRadius: "10px",
          padding: "0",
          boxShadow: "0 12px 40px rgba(0,0,0,0.65)",
          overflow: "hidden",
        }}
      >
        {/* 상단 브랜드 액센트 바 (알파 레드) */}
        <div style={{ height: "3px", background: "linear-gradient(90deg, #8e0a23, #c94060)" }} />

        <div style={{ padding: "32px 28px" }}>
        {/* 로고 */}
        <div style={{ textAlign: "center", marginBottom: "28px" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                width: "34px",
                height: "34px",
                borderRadius: "9px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "20px",
                fontWeight: 900,
                color: "#fff",
                background: "linear-gradient(135deg, #8e0a23, #c94060)",
                boxShadow: "0 4px 14px rgba(142,10,35,0.4)",
              }}
            >α</span>
            <span
              style={{
                fontSize: "26px",
                fontWeight: 900,
                color: ALPHA_YELLOW,
                letterSpacing: "2px",
              }}
            >
              ALPHA
            </span>
          </div>
          <div style={{ fontSize: "11px", color: TEXT_MUTED, marginTop: "6px", letterSpacing: "0.04em" }}>
            알파시스템 시스템트레이딩
          </div>
        </div>

        {/* 아이디 입력 */}
        <div style={{ marginBottom: "10px" }}>
          <label style={{ fontSize: "11px", color: TEXT_MUTED, display: "block", marginBottom: "4px" }}>
            {LOGIN_ID_LABEL}
          </label>
          <input
            type="text"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={LOGIN_ID_PLACEHOLDER}
            autoComplete="username"
            onFocus={(e) => { e.currentTarget.style.borderColor = "#8e0a23"; e.currentTarget.style.boxShadow = "0 0 0 1px rgba(142,10,35,0.3)"; }}
            onBlur={(e) => { e.currentTarget.style.borderColor = BORDER; e.currentTarget.style.boxShadow = "none"; }}
            style={{
              width: "100%",
              backgroundColor: INPUT_BG,
              border: `1px solid ${BORDER}`,
              borderRadius: "5px",
              color: "#e0e0ff",
              fontSize: "13px",
              padding: "9px 12px",
              outline: "none",
              boxSizing: "border-box",
              transition: "border-color 0.15s, box-shadow 0.15s",
            }}
          />
        </div>

        {/* 비밀번호 입력 */}
        <div style={{ marginBottom: "14px" }}>
          <label style={{ fontSize: "11px", color: TEXT_MUTED, display: "block", marginBottom: "4px" }}>
            비밀번호
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="비밀번호를 입력하세요"
            autoComplete="current-password"
            onFocus={(e) => { e.currentTarget.style.borderColor = "#8e0a23"; e.currentTarget.style.boxShadow = "0 0 0 1px rgba(142,10,35,0.3)"; }}
            onBlur={(e) => { e.currentTarget.style.borderColor = BORDER; e.currentTarget.style.boxShadow = "none"; }}
            style={{
              width: "100%",
              backgroundColor: INPUT_BG,
              border: `1px solid ${BORDER}`,
              borderRadius: "5px",
              color: "#e0e0ff",
              fontSize: "13px",
              padding: "9px 12px",
              outline: "none",
              boxSizing: "border-box",
              transition: "border-color 0.15s, box-shadow 0.15s",
            }}
          />
        </div>

        {/* 체크박스 행 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
            marginBottom: "10px",
            flexWrap: "wrap",
          }}
        >
          <CheckBox
            label="아이디 저장"
            checked={saveIdChecked}
            onChange={setSaveIdChecked}
            disabled={publicPC}
          />
          <CheckBox
            label="자동로그인"
            checked={autoLoginChecked}
            onChange={setAutoLoginChecked}
            disabled={publicPC}
          />
        </div>

        {/* 공용 PC */}
        <div style={{ marginBottom: "18px" }}>
          <CheckBox
            label="이 PC에서 실행하지 않음 (공용 PC)"
            checked={publicPC}
            onChange={(v) => {
              setPublicPC(v);
              if (v) {
                setSaveIdChecked(false);
                setAutoLoginChecked(false);
              }
            }}
          />
          {publicPC && (
            <div style={{ fontSize: "10px", color: TEXT_MUTED, marginTop: "4px", paddingLeft: "18px" }}>
              ※ 로그인 정보를 이 기기에 저장하지 않습니다
            </div>
          )}
        </div>

        {/* 에러 메시지 */}
        {error && (
          <div
            style={{
              fontSize: "11px",
              color: "#ff6b6b",
              backgroundColor: "rgba(255,60,60,0.1)",
              border: "1px solid rgba(255,60,60,0.2)",
              borderRadius: "4px",
              padding: "7px 10px",
              marginBottom: "12px",
            }}
          >
            {error}
          </div>
        )}

        {/* 로그인 버튼 */}
        <button
          onClick={handleLogin}
          disabled={loading}
          onMouseEnter={(e) => { if (!loading) e.currentTarget.style.backgroundColor = "#ffd75e"; }}
          onMouseLeave={(e) => { if (!loading) e.currentTarget.style.backgroundColor = ALPHA_YELLOW; }}
          style={{
            width: "100%",
            backgroundColor: loading ? "#a08620" : ALPHA_YELLOW,
            color: "#1a1a00",
            border: "none",
            borderRadius: "5px",
            fontSize: "14px",
            fontWeight: 700,
            padding: "11px 0",
            cursor: loading ? "not-allowed" : "pointer",
            transition: "background-color 0.15s",
            letterSpacing: "1px",
            boxShadow: loading ? "none" : "0 4px 14px rgba(245,200,66,0.25)",
          }}
        >
          {loading ? "로그인 중..." : "로그인"}
        </button>

        {/* 하단 링크 */}
        <div
          style={{
            marginTop: "16px",
            display: "flex",
            justifyContent: "center",
            gap: "14px",
            fontSize: "11px",
            color: TEXT_MUTED,
          }}
        >
          <a
            href="#"
            onClick={(e) => { e.preventDefault(); setRecovery("id"); }}
            style={{ color: TEXT_MUTED, textDecoration: "none", cursor: "pointer" }}
          >
            아이디 찾기
          </a>
          <span>|</span>
          <a
            href="#"
            onClick={(e) => { e.preventDefault(); setRecovery("password"); }}
            style={{ color: TEXT_MUTED, textDecoration: "none", cursor: "pointer" }}
          >
            비밀번호 찾기
          </a>
          <span>|</span>
          <a
            href="#"
            onClick={(e) => { e.preventDefault(); setShowTrial(true); }}
            style={{ color: ALPHA_YELLOW, textDecoration: "none", cursor: "pointer" }}
          >
            무료체험 신청
          </a>
        </div>

        {/* 버전 */}
        <div style={{ marginTop: "20px", textAlign: "center", fontSize: "10px", color: "#44446a" }}>
          Alpha System v2.0 — © 한국AI투자센터
        </div>
        </div>
      </div>

      {/* 아이디·비밀번호를 잊은 고객이 읽을 것 (종전: 두 손잡이 모두 침묵) */}
      {recovery && (
        <RecoveryNotice kind={recovery} onClose={() => setRecovery(null)} />
      )}
    </div>
  );
}

// ─── 아이디·비밀번호 찾기 안내 ──────────────────────────────────────
/**
 * 문구는 한 글자도 여기서 만들지 않는다 — `loginRecoveryGuide()` 한 벌만 그린다.
 * (같은 규약: `alpha-desktop/src/lib/findIdGuide.ts` · `alpha-mobile/.../findIdGuide.ts`)
 */
function RecoveryNotice({
  kind,
  onClose,
}: {
  kind: RecoveryKind;
  onClose: () => void;
}) {
  const g = loginRecoveryGuide(kind);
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
        backgroundColor: "rgba(0,0,0,0.6)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 10000,
        padding: "16px",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: PANEL_BG,
          border: `1px solid ${BORDER}`,
          borderRadius: "8px",
          padding: "22px",
          width: "100%",
          maxWidth: "420px",
          maxHeight: "86vh",
          overflowY: "auto",
          boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "14px",
          }}
        >
          <span style={{ color: ALPHA_YELLOW, fontSize: "14px", fontWeight: 700 }}>
            {g.heading}
          </span>
          <button
            onClick={onClose}
            aria-label="닫기"
            style={{
              background: "none",
              border: "none",
              color: TEXT_MUTED,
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
          }}
        >
          {g.title}
        </p>

        <ul style={{ margin: "0 0 16px", paddingLeft: "18px" }}>
          {g.lines.map((line) => (
            <li
              key={line}
              style={{
                color: TEXT_MUTED,
                fontSize: "12px",
                lineHeight: 1.75,
                marginBottom: "7px",
              }}
            >
              {line}
            </li>
          ))}
        </ul>

        <div style={{ display: "grid", gap: "8px" }}>
          <a
            href={g.cta.url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              ...linkStyle,
              backgroundColor: ALPHA_YELLOW,
              color: "#1a1a00",
            }}
          >
            {g.cta.label}
          </a>
          <a
            href={g.talk.url}
            target="_blank"
            rel="noopener noreferrer"
            style={{ ...linkStyle, backgroundColor: "#03C75A", color: "#ffffff" }}
          >
            {g.talk.label}
          </a>
          <a
            href={g.telHref}
            style={{
              ...linkStyle,
              border: `1px solid ${BORDER}`,
              color: "#e8e8f5",
            }}
          >
            {g.phoneText}
          </a>
        </div>
      </div>
    </div>
  );
}

// ─── 재사용 CheckBox ────────────────────────────────────────────────
function CheckBox({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      style={{
        display: "flex",
        alignItems: "center",
        gap: "5px",
        cursor: disabled ? "not-allowed" : "pointer",
        fontSize: "11px",
        color: disabled ? "#44446a" : "#9999bb",
        userSelect: "none",
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        style={{ accentColor: "#f5c842", cursor: disabled ? "not-allowed" : "pointer" }}
      />
      {label}
    </label>
  );
}
