/**
 * App.tsx — 알파시스템 메인 진입점
 * 3단계 플로우: 로그인 → 증권사 API 설정 → 트레이딩 메인화면
 */
import { useState, useEffect } from "react";
import LoginScreen from "@/components/LoginScreen";
import BrokerSetup from "@/components/BrokerSetup";
import TopToolbar from "@/components/TopToolbar";
import OrderBook from "@/components/OrderBook";
import QuickExecution from "@/components/QuickExecution";
import StrategyPanel from "@/components/StrategyPanel";
import SettingsModal from "@/components/SettingsModal";
import CandleChart from "@/components/CandleChart";
import InfoTabs from "@/components/InfoTabs";
import Portfolio from "@/components/Portfolio";
import StatusBar from "@/components/StatusBar";
import OrderPanel from "@/components/OrderPanel";
import MultiInstancePanel from "@/components/MultiInstancePanel";
import SubStrategy from "@/components/SubStrategy";
import SystemStatusBanner from "@/components/SystemStatusBanner";
import { loadTokens, isTokenValid, clearTokens, AuthTokens } from "@/lib/auth";
import { BRIDGE_URL } from "@/lib/config";
import { bridgeGateView } from "@/lib/bridgeGateView";
import { BRIDGE_HEALTH_PATH } from "@/lib/statusBarView";

type AppStep = "login" | "broker-setup" | "trading";
type ActiveView = "trading" | "sub-strategy";
export type SectionTheme = "stock" | "crypto" | "futures";

export default function App() {
  // 인증 우회 금지: 항상 로그인부터 시작. 유효한 저장 토큰이 있으면 useEffect가 진입시킴.
  const [step, setStep] = useState<AppStep>("login");
  const [tokens, setTokens] = useState<AuthTokens | null>(null);
  const [connectedBroker, setConnectedBroker] = useState<string>("");

  const [showMultiPanel, setShowMultiPanel] = useState(false);
  const [selectedInstanceId, setSelectedInstanceId] = useState("inst_001");
  const [showSettings, setShowSettings] = useState(false);
  const [currentCode, setCurrentCode] = useState("005930");
  // 브릿지 `/health` 의 ⟪닿았는가 · 본문⟫ 을 그대로 쥔다 — 판정은 한 벌
  // (`bridgeGateView`)이 한다. 종전엔 여기서 `ok || connected` 로 ★잘못 판정★ 했다.
  const [bridgeReached, setBridgeReached] = useState(false);
  const [bridgeHealth, setBridgeHealth] = useState<unknown>(null);
  const [bridgeChecking, setBridgeChecking] = useState(true);
  // 안내막을 고객이 닫았는가. ⟪갈래가 바뀌면⟫ 다시 선다(아래 useEffect).
  const [gateDismissed, setGateDismissed] = useState(false);
  const [sectionTheme, setSectionTheme] = useState<SectionTheme>("stock");
  const [activeView, setActiveView] = useState<ActiveView>("trading");
  const [orderPrice, setOrderPrice] = useState<number>(0);

  // 자동로그인: 저장된 토큰이 유효할 때만 진입. (bridge 연결 여부와 무관)
  useEffect(() => {
    // 브리지(키움 OCX, 고객 PC) 연결 상태만 갱신 — 인증 step 은 절대 건드리지 않는다.
    const checkBridge = () => {
      fetch(`${BRIDGE_URL}${BRIDGE_HEALTH_PATH}`, { signal: AbortSignal.timeout(2000) }).then(r => r.json()).then(d => {
        setBridgeReached(true);
        setBridgeHealth(d);
        setBridgeChecking(false);
      }).catch(() => { setBridgeReached(false); setBridgeHealth(null); setBridgeChecking(false); });
    };
    checkBridge();
    const bridgeTimer = setInterval(checkBridge, 5000);

    // 인증: 저장 토큰이 유효할 때만 진입 허용 (우회 없음)
    const saved = loadTokens();
    if (saved && isTokenValid(saved)) {
      setTokens(saved);
      const savedBroker = localStorage.getItem("alpha_broker");
      if (savedBroker) {
        setConnectedBroker(savedBroker);
        setStep("trading");
      } else {
        setStep("broker-setup");
      }
    } else {
      setStep("login");
    }
    return () => clearInterval(bridgeTimer);
  }, []);

  // ★판정·글자는 한 벌에서 온다★ `ok && connected` 가 아니면 막이 선다.
  const bridgeGate = bridgeGateView(bridgeReached, bridgeHealth);
  // 갈래가 바뀌면(끊김 ↔ 로그인 전 ↔ 연결됨) 닫아 둔 막을 다시 세운다 —
  // 한 번 닫은 뒤 상태가 나빠진 것을 고객이 못 보고 지나치지 않게 한다.
  useEffect(() => { setGateDismissed(false); }, [bridgeGate.kind]);

  const handleLoginSuccess = (t: AuthTokens) => {
    setTokens(t);
    // 자동로그인 ON + 이전 증권사 있으면 바로 트레이딩
    const savedBroker = localStorage.getItem("alpha_broker");
    if (savedBroker) {
      setConnectedBroker(savedBroker);
      setStep("trading");
    } else {
      setStep("broker-setup");
    }
  };

  const handleBrokerConnect = (brokerId: string) => {
    localStorage.setItem("alpha_broker", brokerId);
    setConnectedBroker(brokerId);
    setStep("trading");
  };

  const handleLogout = () => {
    clearTokens();
    localStorage.removeItem("alpha_broker");
    setTokens(null);
    setConnectedBroker("");
    setStep("login");
  };

  // ── Step 1: 로그인 화면 ────────────────────────────────────────────
  if (step === "login") {
    return (
      <>
        <SystemStatusBanner />
        <LoginScreen onSuccess={handleLoginSuccess} />
      </>
    );
  }

  // ── Step 2: 증권사 API 설정 화면 ──────────────────────────────────
  if (step === "broker-setup") {
    return (
      <>
      <SystemStatusBanner />
      <div
        style={{
          minHeight: "100vh",
          backgroundColor: "#0d0d1a",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "20px",
        }}
      >
        {/* 헤더 */}
        <div style={{ marginBottom: "20px", textAlign: "center" }}>
          <span style={{ fontSize: "22px", fontWeight: 900, color: "#f5c842", letterSpacing: "2px" }}>
            α ALPHA
          </span>
          <div style={{ fontSize: "11px", color: "#7777aa", marginTop: "4px" }}>
            증권사 API 연동 설정 — 2/3 단계
          </div>
        </div>

        {/* 단계 인디케이터 */}
        <StepIndicator current={2} />

        {/* BrokerSetup 컴포넌트 */}
        <div style={{ width: "100%", maxWidth: "480px" }}>
          <BrokerSetup onConnect={handleBrokerConnect} />
        </div>

        {/* 로그아웃 링크 */}
        <button
          onClick={handleLogout}
          style={{
            marginTop: "16px",
            background: "none",
            border: "none",
            color: "#7777aa",
            fontSize: "11px",
            cursor: "pointer",
            textDecoration: "underline",
          }}
        >
          ← 로그아웃
        </button>
      </div>
      </>
    );
  }

  // ── Step 3: 메인 트레이딩 화면 ────────────────────────────────────
  const themeClass = `theme-${sectionTheme}`;
  // 각 테마의 배경은 globals.css 의 --theme-bg 토큰과 일치시킨다.
  const themeBg = sectionTheme === "stock" ? "#1e1e1e" : sectionTheme === "crypto" ? "#1a1500" : "#0f0a1a";

  return (
    <div
      className={`flex flex-col theme-transition ${themeClass}`}
      style={{
        backgroundColor: themeBg,
        height: "100vh",
        width: "100vw",
        overflow: "hidden",
      }}
    >
      {/* Zone 0: 시스템 상태 배너 — 백엔드 장애 시에만 표시(§178) */}
      <SystemStatusBanner />

      {/* Zone 1: Top Toolbar */}
      <TopToolbar onStockChange={(code: string) => { setCurrentCode(code); fetch(`${BRIDGE_URL}/switch?code=${code}`).catch(()=>{}); }}
        showMultiPanel={showMultiPanel}
        onMultiToggle={() => setShowMultiPanel((v) => !v)}
        selectedInstanceId={selectedInstanceId}
        username={tokens?.username}
        broker={connectedBroker}
        onLogout={handleLogout}
        sectionTheme={sectionTheme}
        bridgeReached={bridgeReached}
        bridgeHealth={bridgeHealth}
      />

      {/* 뷰 네비게이션 바 */}
      <div style={{
        display: 'flex',
        gap: '2px',
        alignItems: 'stretch',
        backgroundColor: '#1a0f0f',
        borderBottom: '1px solid #2e1f1f',
        padding: '0 4px',
        flexShrink: 0,
      }}>
        {[
          { key: "trading" as ActiveView, label: "⚡ 실시간매매", color: "#8e0a23" },
          { key: "sub-strategy" as ActiveView, label: "🔵 서브전략", color: "#4a9eff" },
        ].map(v => {
          const active = activeView === v.key;
          return (
          <button
            key={v.key}
            onClick={() => setActiveView(v.key)}
            style={{
              padding: '6px 18px',
              fontSize: '11px',
              letterSpacing: '0.01em',
              fontWeight: active ? 700 : 500,
              color: active ? '#fff' : '#858b92',
              backgroundColor: active ? `${v.color}` : 'transparent',
              border: 'none',
              borderBottom: active ? `2px solid ${v.color}` : '2px solid transparent',
              borderTopLeftRadius: 4,
              borderTopRightRadius: 4,
              cursor: 'pointer',
              transition: 'color 0.15s, background-color 0.15s',
            }}
            onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.color = '#ffffff'; }}
            onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLButtonElement).style.color = '#858b92'; }}
          >{v.label}</button>
          );
        })}
      </div>

      {/* 서브 전략 뷰 */}
      {activeView === "sub-strategy" && (
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <SubStrategy />
        </div>
      )}

      {/* Main Content Area — 실시간매매 */}
      {activeView === "trading" && (
      <div className="flex-1 flex overflow-hidden" style={{ gap: "2px", padding: "2px" }}>

        {/* 멀티 인스턴스 패널 (토글) */}
        {showMultiPanel && (
          <div
            className="flex flex-col"
            style={{
              width: "220px",
              minWidth: "220px",
              overflow: "hidden",
              borderRight: "1px solid #2a2a4a",
            }}
          >
            <MultiInstancePanel
              selectedInstanceId={selectedInstanceId}
              onSelectInstance={setSelectedInstanceId}
            />
          </div>
        )}

        {bridgeGate.show && !gateDismissed && (
        <div style={{position:"absolute",top:0,left:0,right:0,bottom:0,background:"rgba(26,15,15,0.94)",backdropFilter:"blur(2px)",
          display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",zIndex:9999,gap:14}}>
          <div style={{
            width:64,height:64,borderRadius:16,display:"flex",alignItems:"center",justifyContent:"center",
            fontSize:34,fontWeight:900,color:"#fff",
            background:"linear-gradient(135deg, #8e0a23, #c94060)",
            boxShadow:"0 8px 28px rgba(142,10,35,0.45)",
          }}>α</div>
          <div style={{color:"#ffffff",fontSize:17,fontWeight:700,display:"flex",alignItems:"center",gap:8}}>
            <span style={{width:8,height:8,borderRadius:"50%",backgroundColor:"#c94060",display:"inline-block"}} className="animate-pulse" />
            {bridgeGate.heading}
          </div>
          <div style={{color:"#858b92",fontSize:12,textAlign:"center",maxWidth:420,lineHeight:1.5}}>{bridgeGate.detail}</div>
          {bridgeGate.command && (
          <div style={{
            marginTop:6,padding:"5px 12px",borderRadius:6,
            backgroundColor:"#1a0f0f",border:"1px solid #2e1f1f",
            color:"#858b92",fontSize:11,fontFamily:"monospace",letterSpacing:"0.02em",
          }}>{bridgeGate.command}</div>
          )}
          {/* 막은 뷰포트를 통째로 덮는다 — 브릿지와 무관한 자리(전략·뉴스·서브전략)까지
              잠기지 않게 닫을 수 있게 둔다. 닫아도 하단 상태바가 계속 사실을 적는다. */}
          <button
            onClick={() => setGateDismissed(true)}
            style={{
              marginTop:10,padding:"6px 14px",borderRadius:6,
              backgroundColor:"transparent",border:"1px solid #2e1f1f",
              color:"#9aa0a6",fontSize:11,cursor:"pointer",
            }}
            title={bridgeGate.dismissNote}
          >{bridgeGate.dismissLabel}</button>
          <div style={{color:"#6b7076",fontSize:10,maxWidth:420,textAlign:"center"}}>{bridgeGate.dismissNote}</div>
        </div>
      )}
      {/* Left Column: OrderBook + OrderPanel */}
        <div className="flex flex-col" style={{ width: "195px", minWidth: "195px", gap: "2px" }}>
          {/* Zone 2: 호가창 */}
          <div style={{ flex: "1.2 1 0", minHeight: 0, overflow: "auto" }}>
            <OrderBook code={currentCode} onPriceClick={(p) => setOrderPrice(p)} />
          </div>
          {/* Zone 2b: 주문패널 */}
          <div style={{ flex: "1 1 0", minHeight: 0, overflow: "auto" }}>
            <OrderPanel code={currentCode} currentPrice={orderPrice} />
          </div>
        </div>

        {/* Center-Left: QuickExecution + StrategyPanel */}
        <div className="flex flex-col" style={{ width: "200px", minWidth: "180px", gap: "2px" }}>
          {/* Zone 3: 빠른실행 */}
          <div style={{ flex: "1 1 0", minHeight: 0, overflow: "auto" }}>
            <QuickExecution />
          </div>
          {/* Zone 4: 전략매매 */}
          <div style={{ flex: "1.8 1 0", minHeight: 0, overflow: "hidden" }}>
            <StrategyPanel onOpenSettings={() => setShowSettings(true)} />
          </div>
        </div>

        {/* Center: Chart + InfoTabs */}
        <div className="flex flex-col flex-1" style={{ minWidth: 0, gap: "2px" }}>
          {/* Zone 5: 차트 */}
          <div style={{ flex: "1.6 1 0", minHeight: 0, overflow: "hidden" }}>
            <CandleChart code={currentCode} />
          </div>
          {/* Zone 6: 재무/뉴스/공시/메모/홈페이지 */}
          <div style={{ flex: "1 1 0", minHeight: 0, overflow: "auto" }}>
            <InfoTabs code={currentCode} />
          </div>
        </div>

        {/* Right: Portfolio */}
        <div style={{ width: "360px", minWidth: "300px", overflow: "auto" }}>
          {/* Zone 7: 포트폴리오 */}
          <Portfolio onThemeChange={setSectionTheme} onStockSelect={(code) => { setCurrentCode(code); fetch(`${BRIDGE_URL}/switch?code=${code}`).catch(()=>{}); }} />
        </div>
      </div>
      )}

      {/* Zone 8: Status Bar */}
      <StatusBar bridgeReached={bridgeReached} bridgeHealth={bridgeHealth} />

      {/* 환경설정 모달 */}
      <SettingsModal open={showSettings} onClose={() => setShowSettings(false)} />

      {/* 네이버 톡톡 플로팅 버튼 — 무료 */}
      <a
        href="https://talk.naver.com/ct/w4p219"
        target="_blank"
        rel="noopener noreferrer"
        style={{
          position: 'fixed', bottom: '24px', right: '24px', zIndex: 9999,
          width: '56px', height: '56px', borderRadius: '50%',
          background: '#03C75A', display: 'flex', alignItems: 'center',
          justifyContent: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
          textDecoration: 'none', fontSize: '24px',
        }}
        title="네이버 톡톡 상담"
      >
        💬
      </a>
    </div>
  );
}

// ─── 단계 인디케이터 컴포넌트 ──────────────────────────────────────
function StepIndicator({ current }: { current: 1 | 2 | 3 }) {
  const steps = [
    { n: 1, label: "계정 로그인" },
    { n: 2, label: "증권사 연동" },
    { n: 3, label: "트레이딩 시작" },
  ];
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0", marginBottom: "20px" }}>
      {steps.map((s, i) => (
        <div key={s.n} style={{ display: "flex", alignItems: "center" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "4px",
            }}
          >
            <div
              style={{
                width: "28px",
                height: "28px",
                borderRadius: "50%",
                backgroundColor:
                  s.n < current
                    ? "#22c55e"
                    : s.n === current
                    ? "#f5c842"
                    : "#2a2a4a",
                color: s.n <= current ? "#000" : "#7777aa",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "12px",
                fontWeight: 700,
              }}
            >
              {s.n < current ? "✓" : s.n}
            </div>
            <span
              style={{
                fontSize: "10px",
                color: s.n === current ? "#f5c842" : s.n < current ? "#22c55e" : "#7777aa",
                whiteSpace: "nowrap",
              }}
            >
              {s.label}
            </span>
          </div>
          {i < steps.length - 1 && (
            <div
              style={{
                width: "40px",
                height: "1px",
                backgroundColor: s.n < current ? "#22c55e" : "#2a2a4a",
                margin: "0 4px",
                marginBottom: "16px",
              }}
            />
          )}
        </div>
      ))}
    </div>
  );
}
