/**
 * FreeTrialForm.tsx — 무료체험 신청 폼
 * 
 * 알파시스템 7일 무료 체험 신청 UI
 * - 이름, 전화번호, 투자예정금액, 증권사 선택
 * - POST /api/v1/trial/register → 자동 계정 생성 + 라이센스 발급
 * - 성공 시 로그인 화면으로 전환 (발급된 계정 정보 표시)
 * 
 * v1.0 — 2026-03-28
 */
import { useState } from "react";
import { API_BASE } from "@/lib/config";
import { phoneFieldNotice, phoneOk } from "@/lib/phoneRule";
import { emailFieldNotice, emailOk } from "@/lib/emailRule";

const ALPHA_YELLOW = "#f5c842";
const ALPHA_YELLOW_HOVER = "#e6b836";
const BG_DARK = "#0d0d1a";
const PANEL_BG = "#161628";
const BORDER = "#2a2a4a";
const TEXT_MUTED = "#7777aa";
const INPUT_BG = "#0d0d1a";
const ERROR_RED = "#ff4466";
const SUCCESS_GREEN = "#22c55e";

const BROKERS = [
  "키움증권",
  "한국투자증권",
  "미래에셋증권",
  "NH투자증권",
  "삼성증권",
  "대신증권",
  "LS증권 (이베스트)",
  "토스증권",
  "DB증권 (DB금융투자)",
];

const INVESTMENT_OPTIONS = [
  "500만원 미만",
  "500만원 ~ 1,000만원",
  "1,000만원 ~ 3,000만원",
  "3,000만원 ~ 5,000만원",
  "5,000만원 ~ 1억원",
  "1억원 이상",
];

interface TrialResult {
  user_id: number;
  username: string;
  license_key: string;
  trial_end: string;
  message: string;
}

interface Props {
  onBack: () => void;
  onTrialSuccess?: (result: TrialResult) => void;
}

export default function FreeTrialForm({ onBack, onTrialSuccess }: Props) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [investmentAmount, setInvestmentAmount] = useState("");
  const [broker, setBroker] = useState("");
  const [email, setEmail] = useState("");
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [agreedPrivacy, setAgreedPrivacy] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<TrialResult | null>(null);

  // 전화번호 자동 포맷 (010-1234-5678)
  const formatPhone = (val: string) => {
    const digits = val.replace(/\D/g, "").slice(0, 11);
    if (digits.length <= 3) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhone(formatPhone(e.target.value));
  };

  // ★서버와 같은 규칙으로, 서버에 보내기 «전에» 알려 준다★
  //  종전에는 「하이픈 뺀 자릿수 ≥ 10」이라 10자리가 [신청] 을 열었고, 고객이 뒤의
  //  칸을 다 채워 누른 다음에야 서버가 422 를 냈다. 새로 막히는 번호는 0건이다.
  const phoneNotice = phoneFieldNotice(phone);

  // ★이메일도 같은 태도로★ 이 폼에는 `<form>` 이 0개라 `type="email"` 의 브라우저
  //  검사가 한 번도 안 돌았다. 그래서 `@` 를 빠뜨린 글자가 조용히 접수돼 **닿지 않는
  //  주소**가 계정에 박혔다(그 계정은 환영 메일·이메일 로그인·이메일 재설정이 전부
  //  막혀 돌아올 길이 0개다). 서버도 같은 규칙으로 막게 됐다 — 여기서는 누르기 «전에»
  //  알려 준다. 빈 칸은 종전 그대로 통과한다(선택 칸이다).
  const emailNotice = emailFieldNotice(email);

  const isValid =
    fullName.trim().length >= 2 &&
    phoneOk(phone) &&
    emailOk(email) &&
    investmentAmount &&
    broker &&
    agreedTerms &&
    agreedPrivacy;

  const handleSubmit = async () => {
    if (!isValid) return;
    setLoading(true);
    setError("");

    try {
      const res = await fetch(`${API_BASE}/api/v1/trial/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim(),
          investment_amount: investmentAmount,
          broker,
          email: email.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.detail || `서버 오류 (${res.status})`);
      }

      const data: TrialResult & { access_token: string; refresh_token: string } =
        await res.json();

      setResult({
        user_id: data.user_id,
        username: data.username,
        license_key: data.license_key,
        trial_end: data.trial_end,
        message: data.message,
      });

      onTrialSuccess?.(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "신청 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  // ─── 성공 화면 ───
  if (result) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: BG_DARK,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
        }}
      >
        <div
          style={{
            background: PANEL_BG,
            borderRadius: 16,
            border: `1px solid ${BORDER}`,
            padding: "48px 40px",
            maxWidth: 460,
            width: "100%",
            textAlign: "center",
          }}
        >
          {/* 체크 아이콘 */}
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: "50%",
              background: "rgba(34,197,94,0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 24px",
              fontSize: 36,
            }}
          >
            ✅
          </div>

          <h2 style={{ color: "#fff", fontSize: 22, margin: "0 0 8px" }}>
            무료체험이 시작되었습니다!
          </h2>
          <p style={{ color: TEXT_MUTED, fontSize: 14, margin: "0 0 32px" }}>
            7일간 알파시스템의 모든 기능을 무료로 사용하세요.
          </p>

          {/* 발급 정보 카드 */}
          <div
            style={{
              background: INPUT_BG,
              borderRadius: 12,
              border: `1px solid ${BORDER}`,
              padding: "20px 24px",
              textAlign: "left",
              marginBottom: 24,
            }}
          >
            <InfoRow label="아이디" value={result.username} highlight />
            <InfoRow label="라이센스" value={result.license_key} />
            <InfoRow label="체험 종료일" value={result.trial_end} />
          </div>

          <p
            style={{
              color: ALPHA_YELLOW,
              fontSize: 13,
              margin: "0 0 24px",
              lineHeight: 1.6,
            }}
          >
            ⚠️ 임시 비밀번호가 SMS로 발송됩니다.
            <br />
            로그인 후 반드시 비밀번호를 변경해주세요.
          </p>

          <button
            onClick={onBack}
            style={{
              width: "100%",
              padding: "14px 0",
              background: ALPHA_YELLOW,
              color: "#000",
              border: "none",
              borderRadius: 8,
              fontSize: 16,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            로그인하러 가기 →
          </button>
        </div>
      </div>
    );
  }

  // ─── 신청 폼 ───
  return (
    <div
      style={{
        minHeight: "100vh",
        background: BG_DARK,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div
        style={{
          background: PANEL_BG,
          borderRadius: 16,
          border: `1px solid ${BORDER}`,
          padding: "40px 36px",
          maxWidth: 460,
          width: "100%",
        }}
      >
        {/* 헤더 */}
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div
            style={{
              fontSize: 28,
              fontWeight: 800,
              color: ALPHA_YELLOW,
              letterSpacing: 2,
              marginBottom: 4,
            }}
          >
            α ALPHA
          </div>
          <h2 style={{ color: "#fff", fontSize: 20, margin: "0 0 4px" }}>
            7일 무료체험 신청
          </h2>
          <p style={{ color: TEXT_MUTED, fontSize: 13, margin: 0 }}>
            AI 시스템트레이딩의 새로운 경험을 시작하세요
          </p>
        </div>

        {/* 이름 */}
        <FormField label="이름" required>
          <input
            type="text"
            placeholder="홍길동"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            maxLength={20}
            style={inputStyle}
          />
        </FormField>

        {/* 전화번호 */}
        <FormField label="전화번호" required>
          <input
            type="tel"
            placeholder="010-1234-5678"
            value={phone}
            onChange={handlePhoneChange}
            style={inputStyle}
          />
          {phoneNotice && (
            <p
              style={{
                margin: "6px 0 0",
                fontSize: 12,
                lineHeight: 1.5,
                color: ALPHA_YELLOW,
              }}
            >
              {phoneNotice}
            </p>
          )}
        </FormField>

        {/* 이메일 (선택) */}
        <FormField label="이메일" optional>
          <input
            type="email"
            placeholder="example@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            style={inputStyle}
          />
          {emailNotice && (
            <p
              style={{
                margin: "6px 0 0",
                fontSize: 12,
                lineHeight: 1.5,
                color: ALPHA_YELLOW,
              }}
            >
              {emailNotice}
            </p>
          )}
        </FormField>

        {/* 투자예정금액 */}
        <FormField label="투자예정금액" required>
          <select
            value={investmentAmount}
            onChange={(e) => setInvestmentAmount(e.target.value)}
            style={{
              ...inputStyle,
              color: investmentAmount ? "#fff" : TEXT_MUTED,
              appearance: "none",
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%237777aa' fill='none' stroke-width='2'/%3E%3C/svg%3E")`,
              backgroundRepeat: "no-repeat",
              backgroundPosition: "right 14px center",
              paddingRight: 36,
            }}
          >
            <option value="" style={{ color: TEXT_MUTED }}>
              선택해주세요
            </option>
            {INVESTMENT_OPTIONS.map((opt) => (
              <option key={opt} value={opt} style={{ color: "#fff", background: INPUT_BG }}>
                {opt}
              </option>
            ))}
          </select>
        </FormField>

        {/* 증권사 */}
        <FormField label="이용 증권사" required>
          <select
            value={broker}
            onChange={(e) => setBroker(e.target.value)}
            style={{
              ...inputStyle,
              color: broker ? "#fff" : TEXT_MUTED,
              appearance: "none",
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%237777aa' fill='none' stroke-width='2'/%3E%3C/svg%3E")`,
              backgroundRepeat: "no-repeat",
              backgroundPosition: "right 14px center",
              paddingRight: 36,
            }}
          >
            <option value="" style={{ color: TEXT_MUTED }}>
              선택해주세요
            </option>
            {BROKERS.map((b) => (
              <option key={b} value={b} style={{ color: "#fff", background: INPUT_BG }}>
                {b}
              </option>
            ))}
          </select>
        </FormField>

        {/* 약관 동의 */}
        <div style={{ margin: "20px 0 8px" }}>
          <CheckboxRow
            checked={agreedTerms}
            onChange={setAgreedTerms}
            label="이용약관에 동의합니다"
            required
          />
          <CheckboxRow
            checked={agreedPrivacy}
            onChange={setAgreedPrivacy}
            label="개인정보 수집 및 이용에 동의합니다"
            required
          />
        </div>

        {/* 에러 메시지 */}
        {error && (
          <p style={{ color: ERROR_RED, fontSize: 13, margin: "12px 0 0", textAlign: "center" }}>
            {error}
          </p>
        )}

        {/* 제출 버튼 */}
        <button
          onClick={handleSubmit}
          disabled={!isValid || loading}
          style={{
            width: "100%",
            padding: "14px 0",
            marginTop: 20,
            background: isValid ? ALPHA_YELLOW : "#333",
            color: isValid ? "#000" : "#666",
            border: "none",
            borderRadius: 8,
            fontSize: 16,
            fontWeight: 700,
            cursor: isValid ? "pointer" : "not-allowed",
            opacity: loading ? 0.7 : 1,
            transition: "all 0.2s",
          }}
          onMouseEnter={(e) => {
            if (isValid) (e.target as HTMLButtonElement).style.background = ALPHA_YELLOW_HOVER;
          }}
          onMouseLeave={(e) => {
            if (isValid) (e.target as HTMLButtonElement).style.background = ALPHA_YELLOW;
          }}
        >
          {loading ? "신청 중..." : "무료체험 시작하기"}
        </button>

        {/* 뒤로가기 */}
        <button
          onClick={onBack}
          style={{
            width: "100%",
            padding: "12px 0",
            marginTop: 10,
            background: "transparent",
            color: TEXT_MUTED,
            border: `1px solid ${BORDER}`,
            borderRadius: 8,
            fontSize: 14,
            cursor: "pointer",
          }}
        >
          ← 로그인으로 돌아가기
        </button>

        {/* 안내 */}
        <p
          style={{
            color: TEXT_MUTED,
            fontSize: 11,
            textAlign: "center",
            marginTop: 16,
            lineHeight: 1.6,
          }}
        >
          체험 기간 중 자동 결제가 발생하지 않습니다.
          <br />
          체험 종료 후 정식 가입 여부를 선택하실 수 있습니다.
        </p>
      </div>
    </div>
  );
}

// ─── 하위 컴포넌트 ───

function FormField({
  label,
  required,
  optional,
  children,
}: {
  label: string;
  required?: boolean;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label
        style={{
          display: "block",
          fontSize: 13,
          color: "#ccc",
          marginBottom: 6,
          fontWeight: 500,
        }}
      >
        {label}
        {required && <span style={{ color: ERROR_RED, marginLeft: 4 }}>*</span>}
        {optional && (
          <span style={{ color: TEXT_MUTED, marginLeft: 6, fontSize: 11 }}>(선택)</span>
        )}
      </label>
      {children}
    </div>
  );
}

function CheckboxRow({
  checked,
  onChange,
  label,
  required,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  required?: boolean;
}) {
  return (
    <label
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        cursor: "pointer",
        padding: "6px 0",
        fontSize: 13,
        color: checked ? "#ccc" : TEXT_MUTED,
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ accentColor: ALPHA_YELLOW, width: 16, height: 16 }}
      />
      {label}
      {required && <span style={{ color: ERROR_RED }}>*</span>}
    </label>
  );
}

function InfoRow({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        padding: "8px 0",
        borderBottom: `1px solid ${BORDER}`,
      }}
    >
      <span style={{ color: TEXT_MUTED, fontSize: 13 }}>{label}</span>
      <span
        style={{
          color: highlight ? ALPHA_YELLOW : "#fff",
          fontSize: 14,
          fontWeight: highlight ? 700 : 500,
          fontFamily: "monospace",
        }}
      >
        {value}
      </span>
    </div>
  );
}

// ─── 스타일 ───

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "12px 14px",
  background: INPUT_BG,
  border: `1px solid ${BORDER}`,
  borderRadius: 8,
  color: "#fff",
  fontSize: 14,
  outline: "none",
  boxSizing: "border-box",
  transition: "border-color 0.2s",
};
