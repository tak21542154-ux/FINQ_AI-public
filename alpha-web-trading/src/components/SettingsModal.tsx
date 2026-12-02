import { useState, useEffect, useCallback } from "react";
import {
  type RoundSetting,
  defaultRounds,
  settingsFromServer,
  settingsLoadFailText,
  settingsSaveFailText,
  settingsToServerPatch,
} from "../lib/settingsBridge";
// ★이 창은 서버에 물어본 적이 0회였다★ 종전엔 맨 `fetch` 에 상대주소 한 벌이었다 —
// 상대주소라 Electron(`file://`)·정적호스트에서 ⟪API 가 아닌 제 자신⟫ 에게 갔고,
// 토큰은 이 앱이 ★쓰지 않는 칸★(`localStorage["token"]`)에서 읽어 늘 빈 Bearer 였다.
// `authFetch` 가 `API_BASE` 와 ⟪실제 토큰 칸⟫(`alpha_access_token`)을 싣고
// 401 이면 refresh 후 1회 재시도한다.
import { authFetch } from "@/lib/auth";

/** ★주소는 한 곳에서만 적는다★ 조회·저장 두 자리가 갈라지면 또 어긋난다. */
const SETTINGS_PATH = "/api/settings";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}


interface SettingsData {
  // 매수금 제한설정
  maxBuyTotal: string;
  maxBuyPerStock: string;
  maxBuyCount: string;
  // 매수전략 설정
  defaultBuyRatio: string;
  defaultMultiplier: string;
  defaultRound: string;
  consecutiveBuyBlock: boolean;
  consecutiveBlockCount: string;
  aiMode: string;
  recommendLimit: string;
  // 시스템매매설정
  strategyMode: string;
  autoStart: boolean;
  autoPause: boolean;
  logEnabled: boolean;
  alarmSound: string;
  orderConfirm: boolean;
  // 회차별 매도전략
  roundSettings: RoundSetting[];
  // 기본설정
  theme: string;
  lang: string;
  fontMode: string;
  autoSave: boolean;
  // 넥스트레이드
  nextTradeEnabled: boolean;
  nextTradeHours: string;
}


const DEFAULT_SETTINGS: SettingsData = {
  maxBuyTotal: "",
  maxBuyPerStock: "",
  maxBuyCount: "",
  defaultBuyRatio: "-5%",
  defaultMultiplier: "4배수",
  defaultRound: "4차",
  consecutiveBuyBlock: false,
  consecutiveBlockCount: "2",
  aiMode: "정지",
  recommendLimit: "10",
  strategyMode: "정지",
  autoStart: true,
  autoPause: false,
  logEnabled: true,
  alarmSound: "소리",
  orderConfirm: true,
  roundSettings: defaultRounds(),
  theme: "다크",
  lang: "한국어",
  fontMode: "선명",
  autoSave: true,
  nextTradeEnabled: false,
  nextTradeHours: "08:00~20:00",
};

export default function SettingsModal({ open, onClose }: SettingsModalProps) {
  const [settings, setSettings] = useState<SettingsData>(DEFAULT_SETTINGS);
  const [activeSellRound, setActiveSellRound] = useState(1);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  // ★서버 값을 읽은 회인가★ — 못 읽은 회에 [적용] 을 누르면 다른 기기가 맞춰 둔
  // 칸이 이 창의 기본값 한 벌로 덮인다. 그래서 그 회에는 저장을 ★막는다★.
  const [loadFailed, setLoadFailed] = useState(false);
  // ★못 읽은 사유를 갈라 적는다(§178)★ ⟪로그인이 끊긴 것⟫ 과 ⟪서버가 죽은 것⟫ 은
  // 고객이 할 일이 다르다 — 종전엔 둘 다 「창을 닫고 다시 열어주세요」 였다.
  const [loadFailText, setLoadFailText] = useState("");

  // API 로드
  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(SETTINGS_PATH);
      if (!res.ok) {
        setLoadFailed(true);
        setLoadFailText(settingsLoadFailText(res.status));
        return;
      }
      const data = await res.json();
      // ★서버 레코드는 PC·폰이 같이 쓴다★ 꼴이 달라도(특히 `roundSettings` 가
      // `{"1차":…}` 객체인 회) 10개 배열로 번역해 얹는다 — 종전에는 그 객체가
      // 그대로 들어와 「매도전략」 칸을 그리는 순간 창이 하얗게 죽었다.
      setSettings(settingsFromServer(data, DEFAULT_SETTINGS));
      setLoadFailed(false);
      setLoadFailText("");
    } catch {
      // 네트워크·토큰 만료 — ⟪조용히 삼키지 않는다⟫. 저장을 막고 사유를 적는다.
      setLoadFailed(true);
      setLoadFailText(settingsLoadFailText(null));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setLoadFailed(false);
      loadSettings();
      setDirty(false);
      setSaveMsg("");
    }
  }, [open, loadSettings]);

  // API 저장
  const saveSettings = async () => {
    setSaving(true);
    setSaveMsg("");
    try {
      const res = await authFetch(SETTINGS_PATH, {
        // ★PUT 이 아니다★ PUT 은 서버가 제 입으로 「전체 교체」라 적어 둔 길이라
        // 이 창이 모르는 칸(PC·폰이 맞춰 둔 `holdLineMode`·`recursiveMode` 등)을
        // 지웠다. PATCH 는 보낸 칸만 병합한다.
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settingsToServerPatch(settings)),
      });
      if (res.ok) {
        setSaveMsg("✅ 저장 완료");
        setDirty(false);
        setTimeout(() => setSaveMsg(""), 2000);
      } else {
        setSaveMsg(settingsSaveFailText(res.status));
      }
    } catch {
      setSaveMsg(settingsSaveFailText(null));
    } finally {
      setSaving(false);
    }
  };

  const update = <K extends keyof SettingsData>(key: K, value: SettingsData[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const updateRound = (idx: number, field: keyof RoundSetting, value: string | boolean) => {
    setSettings((prev) => ({
      ...prev,
      roundSettings: prev.roundSettings.map((r, i) =>
        i === idx ? { ...r, [field]: value } : r
      ),
    }));
    setDirty(true);
  };

  const currentRound = settings.roundSettings[activeSellRound - 1];

  if (!open) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(0,0,0,0.7)",
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          if (dirty && !confirm("저장하지 않은 변경사항이 있습니다. 닫으시겠습니까?")) return;
          onClose();
        }
      }}
    >
      <div
        style={{
          backgroundColor: "#1a1a2e",
          border: "1px solid #3a3a6a",
          borderRadius: "8px",
          width: "880px",
          maxWidth: "95vw",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* 모달 헤더 */}
        <div
          style={{
            backgroundColor: "#2a2a4a",
            padding: "10px 16px",
            borderBottom: "1px solid #3a3a6a",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span style={{ color: "#fff", fontSize: "13px", fontWeight: "bold" }}>
            ⚙ 환경설정
            {dirty && <span style={{ color: "#FFD60A", marginLeft: "8px", fontSize: "10px" }}>● 변경됨</span>}
          </span>
          <button
            onClick={() => {
              if (dirty && !confirm("저장하지 않은 변경사항이 있습니다. 닫으시겠습니까?")) return;
              onClose();
            }}
            style={{
              backgroundColor: "transparent",
              border: "none",
              color: "#9999bb",
              fontSize: "16px",
              cursor: "pointer",
              lineHeight: 1,
            }}
          >
            ✕
          </button>
        </div>

        {loading ? (
          <div style={{ padding: "40px", textAlign: "center", color: "#9999bb" }}>설정 로드 중...</div>
        ) : (
          /* 본문 (좌우 2컬럼) */
          <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
            {/* 좌측 */}
            <div
              style={{
                width: "400px",
                minWidth: "320px",
                borderRight: "1px solid #2a2a4a",
                padding: "12px",
                display: "flex",
                flexDirection: "column",
                gap: "14px",
                overflowY: "auto",
              }}
            >
              {/* 매수금 제한설정 */}
              <section>
                <SectionTitle color="#30D158">매수금 제한설정</SectionTitle>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <SettingRow label="총 매수한도">
                    <input
                      value={settings.maxBuyTotal}
                      onChange={(e) => update("maxBuyTotal", e.target.value)}
                      placeholder="0"
                      style={inputStyle}
                    />
                    <span style={unitStyle}>원</span>
                  </SettingRow>
                  <SettingRow label="종목당 한도">
                    <input
                      value={settings.maxBuyPerStock}
                      onChange={(e) => update("maxBuyPerStock", e.target.value)}
                      placeholder="0"
                      style={inputStyle}
                    />
                    <span style={unitStyle}>원</span>
                  </SettingRow>
                  <SettingRow label="최대 종목수">
                    <input
                      value={settings.maxBuyCount}
                      onChange={(e) => update("maxBuyCount", e.target.value)}
                      placeholder="0"
                      style={{ ...inputStyle, width: "50px" }}
                    />
                    <span style={unitStyle}>종목</span>
                  </SettingRow>
                </div>
              </section>

              {/* 매수전략 설정 */}
              <section>
                <SectionTitle color="#30D158">매수전략 설정</SectionTitle>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <SettingRow label="하락폭">
                    <select
                      value={settings.defaultBuyRatio}
                      onChange={(e) => update("defaultBuyRatio", e.target.value)}
                      style={selectStyle}
                    >
                      {["-0.5%", "-1%", "-2%", "-3%", "-5%", "-7%", "-10%", "-15%", "-20%"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow label="배수">
                    <select
                      value={settings.defaultMultiplier}
                      onChange={(e) => update("defaultMultiplier", e.target.value)}
                      style={selectStyle}
                    >
                      {["1배수", "2배수", "3배수", "4배수", "5배수", "6배수", "7배수", "8배수"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow label="회차">
                    <select
                      value={settings.defaultRound}
                      onChange={(e) => update("defaultRound", e.target.value)}
                      style={selectStyle}
                    >
                      {["1차", "2차", "3차", "4차", "5차", "6차", "7차", "8차", "9차", "10차"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow label="연속차수 매수금지">
                    <ToggleSwitch
                      value={settings.consecutiveBuyBlock}
                      onChange={(v) => update("consecutiveBuyBlock", v)}
                    />
                    {settings.consecutiveBuyBlock && (
                      <>
                        <input
                          value={settings.consecutiveBlockCount}
                          onChange={(e) => update("consecutiveBlockCount", e.target.value)}
                          style={{ ...inputStyle, width: "35px" }}
                        />
                        <span style={unitStyle}>차 연속</span>
                      </>
                    )}
                  </SettingRow>
                  <SettingRow label="추천 종목수 제한">
                    <input
                      value={settings.recommendLimit}
                      onChange={(e) => update("recommendLimit", e.target.value)}
                      placeholder="10"
                      style={{ ...inputStyle, width: "50px" }}
                    />
                    <span style={unitStyle}>개</span>
                  </SettingRow>
                </div>
              </section>

              {/* 시스템매매설정 */}
              <section>
                <SectionTitle color="#30D158">시스템매매설정</SectionTitle>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <SettingRow label="전략 모드">
                    <select
                      value={settings.strategyMode}
                      onChange={(e) => update("strategyMode", e.target.value)}
                      style={selectStyle}
                    >
                      {["정지", "수동", "자동", "AI자동"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow label="AI 모드">
                    <select
                      value={settings.aiMode}
                      onChange={(e) => update("aiMode", e.target.value)}
                      style={selectStyle}
                    >
                      {["정지", "보수적", "균형", "공격적", "AI자동"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow label="자동 시작">
                    <ToggleSwitch value={settings.autoStart} onChange={(v) => update("autoStart", v)} />
                  </SettingRow>
                  <SettingRow label="장 종료 시 일시정지">
                    <ToggleSwitch value={settings.autoPause} onChange={(v) => update("autoPause", v)} />
                  </SettingRow>
                  <SettingRow label="거래 로그">
                    <ToggleSwitch value={settings.logEnabled} onChange={(v) => update("logEnabled", v)} />
                  </SettingRow>
                  <SettingRow label="주문확인">
                    <ToggleSwitch value={settings.orderConfirm} onChange={(v) => update("orderConfirm", v)} />
                  </SettingRow>
                </div>
              </section>

              {/* 넥스트레이드 설정 */}
              <section>
                <SectionTitle color="#FF9F0A">넥스트레이드 (NXT)</SectionTitle>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <SettingRow label="NXT 연장거래">
                    <ToggleSwitch
                      value={settings.nextTradeEnabled}
                      onChange={(v) => update("nextTradeEnabled", v)}
                    />
                  </SettingRow>
                  {settings.nextTradeEnabled && (
                    <SettingRow label="거래시간">
                      <select
                        value={settings.nextTradeHours}
                        onChange={(e) => update("nextTradeHours", e.target.value)}
                        style={selectStyle}
                      >
                        <option value="08:00~20:00" style={{ backgroundColor: "#1a1a2e" }}>08:00~20:00 (연장)</option>
                        <option value="09:00~15:30" style={{ backgroundColor: "#1a1a2e" }}>09:00~15:30 (정규)</option>
                      </select>
                    </SettingRow>
                  )}
                </div>
              </section>
            </div>

            {/* 우측 */}
            <div
              style={{
                flex: 1,
                padding: "12px",
                display: "flex",
                flexDirection: "column",
                gap: "14px",
                overflowY: "auto",
              }}
            >
              {/* 회차별 매도전략 설정 */}
              <section>
                <SectionTitle color="#007AFF">회차별 매도전략 설정</SectionTitle>

                {/* 1~10차 탭 */}
                <div style={{ display: "flex", gap: "3px", flexWrap: "wrap", marginBottom: "10px" }}>
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((r) => (
                    <button
                      key={r}
                      onClick={() => setActiveSellRound(r)}
                      style={{
                        padding: "3px 8px",
                        fontSize: "10px",
                        borderRadius: "3px",
                        border: "1px solid #3a3a6a",
                        backgroundColor: activeSellRound === r ? "#007AFF" : "#16213e",
                        color: activeSellRound === r ? "#fff" : "#9999bb",
                        cursor: "pointer",
                        fontWeight: activeSellRound === r ? "bold" : "normal",
                      }}
                    >
                      {r}차
                    </button>
                  ))}
                </div>

                {/* 해당 차 설정 */}
                <div
                  style={{
                    backgroundColor: "#16213e",
                    border: "1px solid #2a2a4a",
                    borderRadius: "6px",
                    padding: "10px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <SettingRow label="목표선">
                    <input
                      value={currentRound.targetPct}
                      onChange={(e) => updateRound(activeSellRound - 1, "targetPct", e.target.value)}
                      placeholder="__"
                      style={{ ...inputStyle, width: "50px", color: "#30D158" }}
                    />
                    <span style={unitStyle}>%</span>
                  </SettingRow>
                  <SettingRow label="보유수량">
                    <input
                      value={currentRound.holdQtyPct}
                      onChange={(e) => updateRound(activeSellRound - 1, "holdQtyPct", e.target.value)}
                      style={{ ...inputStyle, width: "50px" }}
                    />
                    <span style={unitStyle}>%</span>
                  </SettingRow>
                  <SettingRow label="보유선">
                    <select
                      value={currentRound.holdLine}
                      onChange={(e) => updateRound(activeSellRound - 1, "holdLine", e.target.value)}
                      style={{ ...selectStyle, flex: 1 }}
                    >
                      {["목표가보유선", "매수가보유선", "손익분기보유선"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                    <label style={{ display: "flex", alignItems: "center", gap: "3px", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={currentRound.complete}
                        onChange={(e) => updateRound(activeSellRound - 1, "complete", e.target.checked)}
                        style={{ accentColor: "#30D158" }}
                      />
                      <span style={{ fontSize: "10px", color: "#9999bb" }}>완</span>
                    </label>
                  </SettingRow>
                  <SettingRow label="분할매수">
                    <input
                      value={currentRound.splitBuyCount}
                      onChange={(e) => updateRound(activeSellRound - 1, "splitBuyCount", e.target.value)}
                      style={{ ...inputStyle, width: "40px" }}
                    />
                    <span style={unitStyle}>회</span>
                    <input
                      value={currentRound.splitBuySec}
                      onChange={(e) => updateRound(activeSellRound - 1, "splitBuySec", e.target.value)}
                      style={{ ...inputStyle, width: "40px" }}
                    />
                    <span style={unitStyle}>초</span>
                  </SettingRow>
                  <SettingRow label="분할매도">
                    <input
                      value={currentRound.splitSellCount}
                      onChange={(e) => updateRound(activeSellRound - 1, "splitSellCount", e.target.value)}
                      style={{ ...inputStyle, width: "40px" }}
                    />
                    <span style={unitStyle}>회</span>
                    <input
                      value={currentRound.splitSellSec}
                      onChange={(e) => updateRound(activeSellRound - 1, "splitSellSec", e.target.value)}
                      style={{ ...inputStyle, width: "40px" }}
                    />
                    <span style={unitStyle}>초</span>
                  </SettingRow>
                  <SettingRow label="손절선">
                    <input
                      value={currentRound.stopLossPct}
                      onChange={(e) => updateRound(activeSellRound - 1, "stopLossPct", e.target.value)}
                      placeholder="__"
                      style={{ ...inputStyle, width: "50px", color: "#FF453A" }}
                    />
                    <span style={unitStyle}>%</span>
                  </SettingRow>
                  <SettingRow label="반복매매">
                    <select
                      value={currentRound.repeatMode}
                      onChange={(e) => updateRound(activeSellRound - 1, "repeatMode", e.target.value)}
                      style={{ ...selectStyle, flex: 1 }}
                    >
                      {["사용안함", "무한반복", "1회반복", "2회반복", "3회반복", "5회반복"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                  </SettingRow>
                </div>
              </section>

              {/* 기본설정 */}
              <section>
                <SectionTitle color="#007AFF">기본설정</SectionTitle>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <SettingRow label="테마">
                    <select
                      value={settings.theme}
                      onChange={(e) => update("theme", e.target.value)}
                      style={selectStyle}
                    >
                      {["다크", "라이트"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow label="언어">
                    <select
                      value={settings.lang}
                      onChange={(e) => update("lang", e.target.value)}
                      style={selectStyle}
                    >
                      {["한국어", "English"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow label="글꼴">
                    <select
                      value={settings.fontMode}
                      onChange={(e) => update("fontMode", e.target.value)}
                      style={selectStyle}
                    >
                      {["선명", "부드럽게", "시스템"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow label="알림">
                    <select
                      value={settings.alarmSound}
                      onChange={(e) => update("alarmSound", e.target.value)}
                      style={selectStyle}
                    >
                      {["소리", "진동", "무음"].map((o) => (
                        <option key={o} value={o} style={{ backgroundColor: "#1a1a2e" }}>{o}</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow label="자동저장">
                    <ToggleSwitch value={settings.autoSave} onChange={(v) => update("autoSave", v)} />
                  </SettingRow>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* 하단 적용 버튼 */}
        <div
          style={{
            backgroundColor: "#2a2a4a",
            padding: "10px 16px",
            borderTop: "1px solid #3a3a6a",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: "11px", color: saveMsg.startsWith("✅") ? "#30D158" : "#FF453A" }}>
            {/* ★못 읽은 회를 조용히 넘기지 않는다★ 종전에는 `catch {}` 가 삼켜서
                고객은 ⟪기본값이 제 설정⟫ 이라고 믿은 채 [적용] 을 눌렀다. */}
            {saveMsg || (loadFailed ? loadFailText : "")}
          </span>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              onClick={() => {
                setSettings(DEFAULT_SETTINGS);
                setDirty(true);
              }}
              style={{
                backgroundColor: "#16213e",
                border: "1px solid #3a3a6a",
                borderRadius: "4px",
                color: "#FF9F0A",
                fontSize: "12px",
                padding: "7px 16px",
                cursor: "pointer",
              }}
            >
              초기화
            </button>
            <button
              onClick={() => {
                if (dirty && !confirm("저장하지 않은 변경사항이 있습니다. 닫으시겠습니까?")) return;
                onClose();
              }}
              style={{
                backgroundColor: "#16213e",
                border: "1px solid #3a3a6a",
                borderRadius: "4px",
                color: "#9999bb",
                fontSize: "12px",
                padding: "7px 20px",
                cursor: "pointer",
              }}
            >
              취소
            </button>
            <button
              onClick={saveSettings}
              // ★못 읽은 회·읽는 중에는 눌리지 않는다★ 그 회의 [적용] 은 고객이 고른
              // 적 없는 기본값 한 벌을 서버에 적는 일이다.
              disabled={saving || loading || loadFailed}
              title={loadFailed ? loadFailText : undefined}
              style={{
                backgroundColor: loadFailed ? "#3a3a6a" : dirty ? "#007AFF" : "#3a3a6a",
                border: "none",
                borderRadius: "4px",
                color: "#fff",
                fontSize: "12px",
                fontWeight: "bold",
                padding: "7px 24px",
                cursor: saving ? "wait" : loadFailed || loading ? "not-allowed" : "pointer",
                opacity: saving || loading || loadFailed ? 0.6 : 1,
              }}
            >
              {saving ? "저장 중..." : "적용"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── 공통 스타일 상수 ── */
const inputStyle: React.CSSProperties = {
  backgroundColor: "#1a1a2e",
  border: "1px solid #3a3a6a",
  borderRadius: "3px",
  color: "#fff",
  fontSize: "11px",
  padding: "3px 6px",
  fontFamily: "monospace",
  textAlign: "right",
  width: "80px",
};

const selectStyle: React.CSSProperties = {
  backgroundColor: "#1a1a2e",
  border: "1px solid #3a3a6a",
  borderRadius: "3px",
  color: "#fff",
  fontSize: "11px",
  padding: "3px 4px",
};

const unitStyle: React.CSSProperties = {
  fontSize: "10px",
  color: "#9999bb",
};

/* ── 헬퍼 컴포넌트 ── */
function SectionTitle({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <div
      style={{
        fontSize: "11px",
        fontWeight: "bold",
        color,
        borderBottom: "1px solid #2a2a4a",
        paddingBottom: "4px",
        marginBottom: "8px",
      }}
    >
      {children}
    </div>
  );
}

function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
      <span style={{ fontSize: "11px", color: "#9999bb", width: "115px", flexShrink: 0 }}>{label}</span>
      {children}
    </div>
  );
}

function ToggleSwitch({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!value)}
      style={{
        width: "40px",
        height: "20px",
        borderRadius: "10px",
        border: "none",
        cursor: "pointer",
        backgroundColor: value ? "#30D158" : "#3a3a6a",
        position: "relative",
        transition: "background-color 0.2s",
        flexShrink: 0,
      }}
    >
      <span
        style={{
          position: "absolute",
          top: "2px",
          left: value ? "22px" : "2px",
          width: "16px",
          height: "16px",
          borderRadius: "50%",
          backgroundColor: "#fff",
          transition: "left 0.2s",
        }}
      />
    </button>
  );
}
