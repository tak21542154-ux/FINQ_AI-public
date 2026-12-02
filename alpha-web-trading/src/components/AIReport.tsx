import { useState, useEffect, useCallback } from "react";
import { API_BASE as API_URL } from "@/lib/config";
// ★서버가 실제로 보내는 칸 이름으로 읽는 한 벌★ 종전에 이 화면은 `market_outlook`·
//   `key_points`·`sentiment`·`recommendations` 넷을 읽었는데 운영 서버는 그 넷을
//   **보내지 않는다**(`summary`·`sector_highlights`·`market_sentiment`·
//   `top_recommendations` 다 — 운영 응답을 `lib/aiReportShape` 머리말에 그대로 적어 뒀다).
// ★「🔍 이상 감지 알림」 도 같은 병이었다(2026-10-15)★ 이 화면은 `code`·`description`
//   을 읽는데 `/api/ai/anomalies` 는 `stock_code`·`message` 를 보낸다 — 운영에
//   이상 9건(HIGH 4건)이 떠 있던 날 고객 화면에는 ⟪「HIGH」 라고만 적힌 빈 상자⟫ 가
//   섰다. 같은 응답을 공개 홈페이지(`finqai.php`)는 맞게 읽고 있었다.
import {
  aiMorningBriefingView,
  aiRecRows,
  aiAnomalyRows,
  aiOptimizerView,
  agreementPctLabel,
  voteFractionLabel,
  type AiMorningBriefingView,
  type AiRecRow,
  type AiAnomalyRow,
  type AiOptimizerView,
} from "@/lib/aiReportShape";
// ★「이상 없음」 은 ⟪살펴봤을 때⟫ 만 할 수 있는 말이다★ 종전에는 조회가 401·500·
//   타임아웃으로 끝난 회에도, 서버가 `source: "unavailable"` 로 ⟪한 종목도 못
//   살펴봤다⟫ 고 말한 회에도 초록 ✓ 「현재 이상 감지 없음」 이 떴다 — 그 다섯 갈래를
//   가르는 판정은 이 한 벌에 있다(사유·피해는 그 파일 머리말에).
import {
  aiAnomalyBoxView,
  type AiAnomalyLoad,
} from "@/lib/aiAnomalyBoxView";
// ★「데이터 없음」·「추천 종목 없음」 도 ⟪살펴봤을 때⟫ 만 할 수 있는 말이다★ 두 상자는
//   같은 한 번의 조회(`/api/ai/report/morning`)에서 나오는데, 종전에는 그 조회가
//   401·500·타임아웃으로 끝난 회에도, 서버가 `source: "unavailable"` 로 ⟪시세를 못 받아
//   한 종목도 못 살펴봤다⟫ 고 말한 회에도 같은 글자가 떴다 — 갈래는 이 한 벌에 있다.
import {
  aiBriefingBoxView,
  type AiBriefingLoad,
} from "@/lib/aiBriefingBoxView";

// ─── Types ────────────────────────────────────────────────────────────────────

interface EnsembleSignal {
  name: string;
  vote: string;
  /** ★모르면 `null`★ — 종전 `r.confidence || 0.5` 는 「데이터 부족(0.0)」 을 50% 로 지어냈다. */
  strength: number | null;
  reason: string;
}

interface EnsembleData {
  vote: string;
  /** 이 목록에서 다수 쪽이 몇 종목인가 — ★신뢰도가 아니라 동의율★ 이다(§178). */
  agreement: number;
  buy_votes: number;
  sell_votes: number;
  neutral_votes: number;
  signals: EnsembleSignal[];
  summary: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n: number) {
  return n.toLocaleString("ko-KR");
}

function actionColor(action: string) {
  if (action === "BUY") return "text-[#FF231F]";
  if (action === "SELL") return "text-[#007AFF]";
  return "text-[#888899]";
}

function actionLabel(action: string) {
  if (action === "BUY") return "관심 조건 충족";
  if (action === "SELL") return "청산 조건 충족";
  return "중립";
}

function severityColor(s: string) {
  if (s === "HIGH") return "text-[#FF231F] bg-[#FF231F]/10 border-[#FF231F]/30";
  if (s === "MEDIUM") return "text-[#ffcc00] bg-[#ffcc00]/10 border-[#ffcc00]/30";
  return "text-[#888899] bg-[#888899]/10 border-[#888899]/30";
}

function voteColor(vote: string) {
  if (vote === "BUY") return "#FF231F";
  if (vote === "SELL") return "#007AFF";
  return "#888899";
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function Card({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-[#16213e] border border-[#2a2a4a] rounded p-2 mb-2 ${className}`}>
      <div className="text-[10px] font-bold text-[#8e0a23] mb-1.5 border-b border-[#2a2a4a] pb-1">{title}</div>
      {children}
    </div>
  );
}

function Spinner() {
  return (
    <div className="flex items-center justify-center py-8">
      <div className="w-6 h-6 border-2 border-[#8e0a23] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

// ─── Main Component ────────────────────────────────────────────────────────────

export default function AIReport() {
  const [loading, setLoading] = useState(false);
  const [briefing, setBriefing] = useState<AiMorningBriefingView | null>(null);
  /** ★브리핑 조회의 사정을 쥔다★ 종전에는 실패가 통째로 버려져 ⟪데이터 없음⟫·
      ⟪추천 종목 없음⟫ 으로 나갔다(`allSettled` 라 빨강 띠도 안 떴다). */
  const [briefingLoad, setBriefingLoad] = useState<AiBriefingLoad>({ kind: "loading" });
  const [ensemble, setEnsemble] = useState<EnsembleData | null>(null);
  const [anomalies, setAnomalies] = useState<AiAnomalyRow[]>([]);
  /** ★이상 감지 조회의 사정을 쥔다★ 종전에는 실패가 통째로 버려져 빈 목록이 ⟪이상
      없음⟫ 으로 나갔다(`allSettled` 라 빨강 띠도 안 떴다). */
  const [anomalyLoad, setAnomalyLoad] = useState<AiAnomalyLoad>({ kind: "loading" });
  const [optimLog, setOptimLog] = useState<AiOptimizerView | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const getToken = () => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("auth_token") || sessionStorage.getItem("auth_token");
  };

  const apiFetch = useCallback(async (path: string) => {
    const token = getToken();
    const res = await fetch(`${API_URL}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      // ★상태코드를 ⟪버리지 않는다⟫★ 상자가 「(HTTP 401)」 처럼 아는 것만 적는다.
      const err = new Error(`${res.status} ${res.statusText}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return res.json();
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAnomalyLoad({ kind: "loading" });
    setBriefingLoad({ kind: "loading" });
    try {
      // 병렬 조회
      const [briefingData, anomalyData, ensData] = await Promise.allSettled([
        apiFetch("/api/ai/report/morning"),
        apiFetch("/api/ai/anomalies"),
        apiFetch("/api/ai/recommendations"),
      ]);

      if (briefingData.status === "fulfilled") {
        setBriefing(aiMorningBriefingView(briefingData.value));
        // ★본문을 그대로 넘긴다★ `source: "unavailable"`·`unavailable[]` 을 한 벌이
        //   읽어 ⟪살펴봤는가⟫ 와 ⟪어디까지 살펴봤는가⟫ 를 가른다.
        setBriefingLoad({ kind: "ok", raw: briefingData.value });
      } else {
        // ★못 받은 회에 ⟪직전 브리핑⟫ 을 지우지 않는다★ 지우면 ⟪오늘은 없다⟫ 로 읽힌다.
        const reason = briefingData.reason as { status?: number } | undefined;
        setBriefingLoad({
          kind: "failed",
          status: typeof reason?.status === "number" ? reason.status : null,
        });
      }
      if (anomalyData.status === "fulfilled") {
        // ★칸 이름은 한 벌이 맞춰 준다★ 종전에는 `anomalies` 배열을 ⟪그대로⟫ 담고
        //   화면이 `a.code`·`a.description` 을 읽었는데 서버는 `stock_code`·`message`
        //   를 보낸다 — 두 칸이 `undefined` 라 상자가 ⟪심각도 한 글자⟫ 만 보였다.
        setAnomalies(aiAnomalyRows(anomalyData.value));
        // ★본문을 그대로 넘긴다★ `source: "unavailable"`·`unavailable[]`·
        //   `total_anomalies` 를 한 벌이 읽어 ⟪살펴봤는가⟫ 를 가른다.
        setAnomalyLoad({ kind: "ok", raw: anomalyData.value });
      } else {
        // ★못 받은 회에 ⟪직전 줄⟫ 을 지우지 않는다★ 지우면 ⟪이상이 사라졌다⟫ 로 읽힌다.
        const reason = anomalyData.reason as { status?: number } | undefined;
        setAnomalyLoad({
          kind: "failed",
          status: typeof reason?.status === "number" ? reason.status : null,
        });
      }
      if (ensData.status === "fulfilled") {
        // 추천 결과에서 앙상블 구성 — ★칸 이름은 한 벌이 맞춰 준다★
        //   종전에는 `r.name || r.code` 를 읽어 **둘 다 없어** 시그널 이름이
        //   `undefined` 로 그려졌고(서버는 `stock_code` 를 보낸다),
        //   `r.confidence || 0.5` 가 「데이터 부족(0.0)」 을 50% 막대로 지어냈다.
        const recRows: AiRecRow[] = aiRecRows(ensData.value);
        const buys = recRows.filter((r) => r.action === "BUY").length;
        const sells = recRows.filter((r) => r.action === "SELL").length;
        const total = recRows.length;
        setEnsemble(
          total === 0
            ? null
            : {
                vote: buys > sells ? "BUY" : sells > buys ? "SELL" : "HOLD",
                // ★이 수는 «이 목록에서 다수 쪽이 몇 종목인가» 다 — 신뢰도가 아니다★
                agreement: Math.max(buys, sells) / total,
                buy_votes: buys,
                sell_votes: sells,
                neutral_votes: total - buys - sells,
                signals: recRows.slice(0, 6).map((r) => ({
                  name: r.code,
                  vote: r.action,
                  strength: r.agreement, // 모르면 null — 막대를 안 그린다
                  reason: r.reason || "-",
                })),
                summary: `${total}개 종목 중 매수 ${buys}개, 매도 ${sells}개`,
              },
        );
      }

      // 최적화 이력 (별도)
      //   ★`limit=1` 이 아니다★ 서버의 「이력」 은 ⟪파일명⟫ 역순이라 전략 이름이 먼저
      //   정렬된다(`strategy_optimizer.get_history`) — `limit=1` 은 ⟪가장 늦게 실행된
      //   기록⟫ 이 아니라 ⟪이름이 마지막인 전략의 기록⟫ 을 준다. 한 벌이 `run_at` 으로 고른다.
      try {
        const optData = await apiFetch("/api/ai/optimization/history?limit=20");
        setOptimLog(aiOptimizerView(optData));
      } catch {
        // 옵션이므로 무시
      }

      setLastUpdated(new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오기 실패");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  /** 「🔍 이상 감지 알림」 상자가 할 수 있는 말 — 다섯 갈래를 한 벌이 가른다. */
  const anomalyBox = aiAnomalyBoxView({ rowCount: anomalies.length, load: anomalyLoad });

  /** 「📊 오늘 시장 브리핑」·「📈 AI 분석 종목」 — ★같은 한 번의 조회★ 라 사정도 같다. */
  const briefingBox = aiBriefingBoxView({
    hasContent: !!briefing && (!!briefing.outlook || briefing.keyPoints.length > 0),
    load: briefingLoad,
    box: "briefing",
  });
  const stocksBox = aiBriefingBoxView({
    hasContent: !!briefing && briefing.recommendations.length > 0,
    load: briefingLoad,
    box: "stocks",
  });

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header bar */}
      <div className="flex items-center justify-between px-2 py-1 border-b border-[#2a2a4a] bg-[#16213e] flex-shrink-0">
        <span className="text-[10px] font-bold text-[#8e0a23]">🤖 AI 분석 리포트</span>
        <div className="flex items-center gap-2">
          {lastUpdated && (
            <span className="text-[9px] text-[#555577]">업데이트 {lastUpdated}</span>
          )}
          <button
            onClick={loadAll}
            disabled={loading}
            className="text-[9px] px-2 py-0.5 rounded border border-[#8e0a23] text-[#8e0a23] hover:bg-[#8e0a23]/20 disabled:opacity-40 transition-colors"
          >
            {loading ? "로딩중..." : "↻ 새로고침"}
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-2">
        {loading && !briefing && <Spinner />}
        {error && (
          <div className="text-[10px] text-[#FF231F] bg-[#FF231F]/10 border border-[#FF231F]/30 rounded p-2 mb-2">
            ⚠ {error}
          </div>
        )}

        {/* 1. 오늘 시장 브리핑 */}
        <Card title="📊 오늘 시장 브리핑">
          {briefing && briefingBox.kind === "rows" ? (
            <>
              {/* ★서버가 실제로 보내는 요약(`summary`)★ 줄바꿈을 품고 오므로 그대로 접는다.
                  종전에는 서버가 보내지 않는 `market_outlook` 을 읽어 ★이 상자가 통째로
                  비어 있었다★ — `briefing` 이 truthy 라 「데이터 없음」 조차 안 떴다.
                  감성은 아래 전용 상자가 적는다(두 자리가 같은 말을 하지 않는다). */}
              {briefing.outlook && (
                <div className="text-[10px] text-[#e8e8f0] mb-1.5 whitespace-pre-line">{briefing.outlook}</div>
              )}
              {briefing.keyPoints.length > 0 && (
                <ul className="space-y-0.5">
                  {briefing.keyPoints.map((pt, i) => (
                    <li key={i} className="text-[9px] text-[#9999bb] flex gap-1">
                      <span className="text-[#8e0a23]">•</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              )}
              {/* ⟪일부만 살펴본⟫ 회에 그 범위를 적는다 — 없으면 0픽셀이다. */}
              {briefingBox.note ? (
                <div className="text-[9px] text-[#555577] mt-0.5">{briefingBox.note}</div>
              ) : null}
            </>
          ) : (
            /* ★「데이터 없음」 은 ⟪살펴봤고 0개⟫ 인 회에만 적는다★ 못 받은 회·서버가
               못 살펴본 회는 그 사유를 적는다(§178 — 모르는 것을 ⟪없다⟫ 고 말하지
               않는다). 판정·글자는 전부 `aiBriefingBoxView` 한 벌에 있다. */
            <div>
              <div className="text-[9px] text-[#555577]">{briefingBox.text}</div>
              {briefingBox.note ? (
                <div className="text-[9px] text-[#555577] mt-0.5">{briefingBox.note}</div>
              ) : null}
            </div>
          )}
        </Card>

        {/* 2. 분석 종목 */}
        <Card title="📈 AI 분석 종목">
          {briefing && stocksBox.kind === "rows" ? (
            <>
            <table className="w-full text-[10px]">
              <thead>
                <tr className="border-b border-[#2a2a4a]">
                  {/* ★「신뢰도」 라고 적지 않는다★ 서버의 그 수는
                      `agreement = max(vote, 6-vote) / 6` — 지표 6개 중 다수 쪽 비율,
                      즉 ★동의율★ 이고 ★바닥이 50%★ 다. 「신뢰도」 로 적으면 ⟪AI 가
                      모든 종목을 최소 50% 확신한다⟫ 로 읽힌다(§178). */}
                  {["종목", "분석 신호", "지표 동의율", "근거"].map((h) => (
                    <th key={h} className="pb-1 text-[#9999bb] font-normal text-left pr-2 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {briefing.recommendations.slice(0, 15).map((rec, i) => (
                  <tr key={i} className="border-b border-[#2a2a4a]/50 hover:bg-[#252550] transition-colors">
                    <td className="py-0.5 pr-2">
                      {/* ★종목 이름은 지어내지 않는다★ 서버는 `name` 을 안 보낸다(§178). */}
                      <div className="text-[#e8e8f0] font-bold truncate max-w-[55px]">{rec.code}</div>
                    </td>
                    <td className="py-0.5 pr-2">
                      <span className={`font-bold text-[10px] ${actionColor(rec.action)}`}>
                        {actionLabel(rec.action)}
                      </span>
                    </td>
                    <td className="py-0.5 pr-2 font-mono text-[#e8e8f0] whitespace-nowrap">
                      {agreementPctLabel(rec.agreement)}
                      {voteFractionLabel(rec) && (
                        <span className="ml-1 font-sans text-[8px] text-[#555577]">
                          {voteFractionLabel(rec)}
                        </span>
                      )}
                    </td>
                    <td className="py-0.5 text-[9px] text-[#9999bb] truncate max-w-[80px]">
                      {rec.reason || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* ★이 표가 ⟪전부⟫ 가 아닌 회를 적는다★ 서버가 `unavailable` 에
                ⟪시세를 못 받아 빠진 종목⟫ 을 적어 보낸 회에만 선다(지어내지 않는다). */}
            {stocksBox.note ? (
              <div className="text-[9px] text-[#555577] mt-0.5">{stocksBox.note}</div>
            ) : null}
            </>
          ) : (
            /* ★「추천 종목 없음」 은 ⟪살펴봤고 0개⟫ 인 회에만 적는다★ 그 글자는
               ⟪오늘은 살 만한 것이 없다⟫ 는 판단으로 읽힌다 — 못 받은 회·서버가
               한 종목도 못 살펴본 회에 그렇게 적으면 거짓이다(§178). */
            <div>
              <div className="text-[9px] text-[#555577]">{stocksBox.text}</div>
              {stocksBox.note ? (
                <div className="text-[9px] text-[#555577] mt-0.5">{stocksBox.note}</div>
              ) : null}
            </div>
          )}
        </Card>

        {/* 3. 이상 감지 알림 */}
        <Card title="🔍 이상 감지 알림">
          {anomalyBox.kind === "rows" ? (
            <div className="space-y-1">
              {anomalies.slice(0, 8).map((a, i) => (
                <div key={i} className={`rounded border px-2 py-1 ${severityColor(a.severity ?? "")}`}>
                  <div className="flex items-center justify-between mb-0.5">
                    {/* ★모르면 0픽셀이다(§178)★ 종목코드를 지어내지 않는다. */}
                    {a.code ? <span className="text-[10px] font-bold">{a.code}</span> : null}
                    {a.severity ? <span className="text-[9px]">{a.severity}</span> : null}
                  </div>
                  {a.message ? <div className="text-[9px]">{a.message}</div> : null}
                </div>
              ))}
            </div>
          ) : (
            /* ★초록 ✓ 는 ⟪살펴봤고 0건⟫ 인 회에만 붙는다★ 못 받은 회·서버가 못
               살펴본 회는 회색 사유 한 줄이다(§178 — 모르는 것을 ⟪없다⟫ 고 말하지
               않는다). 판정·글자는 전부 `aiAnomalyBoxView` 한 벌에 있다. */
            <div>
              <div className={`text-[9px] ${anomalyBox.allClear ? "text-[#00cc88]" : "text-[#9999bb]"}`}>
                {anomalyBox.allClear ? "✓ " : ""}{anomalyBox.text}
              </div>
              {/* ⟪일부만 살펴본⟫ 회에 그 범위를 적는다 — 없으면 0픽셀이다. */}
              {anomalyBox.note ? (
                <div className="text-[9px] text-[#555577] mt-0.5">{anomalyBox.note}</div>
              ) : null}
            </div>
          )}
        </Card>

        {/* 4. 시장 감성 — ★「뉴스 감성 분석」 이 아니었다(§178)★
            서버가 보내는 `market_sentiment` 은 `_judge_market_sentiment()` 가
            ⟪우리 추천의 매수 비율 + 실제로 잰 코스피·코스닥 등락률⟫ 로 정하는 값이다
            (`app/ai/report_generator.py`) — 뉴스는 한 줄도 안 본다. 상자 이름이
            ⟪무엇을 잰 값인가⟫ 를 거짓으로 말하고 있었다. */}
        <Card title="🧭 시장 감성">
          {briefing?.sentimentLabel ? (
            <div>
              <div className="flex items-center gap-3 mb-1.5">
                <div className={`text-xl font-bold ${
                  briefing.sentimentLabel === "BULLISH" ? "text-[#FF231F]" :
                  briefing.sentimentLabel === "BEARISH" ? "text-[#007AFF]" :
                  "text-[#888899]"
                }`}>
                  {briefing.sentimentLabel === "BULLISH" ? "🐂" : briefing.sentimentLabel === "BEARISH" ? "🐻" : "➡"}
                </div>
                <div className="text-[10px] font-bold text-[#e8e8f0]">
                  {briefing.sentimentLabel === "BULLISH" ? "강세 (Bullish)" :
                   briefing.sentimentLabel === "BEARISH" ? "약세 (Bearish)" : "중립 (Neutral)"}
                </div>
              </div>
              {/* ★점수 칸과 게이지를 거뒀다★ 종전에는 `sentiment.score` 로
                  「감성 점수: NN/100」 과 막대를 그렸는데, 운영 응답을 직접 찔러
                  세니 그 칸은 ★없다★ — 없는 칸을 곱해 이 상자가 늘 「데이터 없음」
                  으로 떠 있었다. 지어내지 않고 ★서버가 정말로 보내는 근거 한 줄★ 로
                  대신한다(§178). */}
              {briefing.sentimentReason && (
                <div className="text-[9px] text-[#9999bb]">근거: {briefing.sentimentReason}</div>
              )}
            </div>
          ) : !loading ? (
            <div className="text-[9px] text-[#555577]">데이터 없음</div>
          ) : null}
        </Card>

        {/* 5. AI 분석 신호 (6시그널 앙상블) */}
        <Card title="💡 AI 분석 신호 (앙상블)">
          {ensemble ? (
            <>
              {/* 종합 신호 */}
              <div className="flex items-center gap-3 mb-2 p-1.5 bg-[#0d1526] rounded border border-[#2a2a4a]">
                <div
                  className="text-lg font-bold"
                  style={{ color: voteColor(ensemble.vote) }}
                >
                  {ensemble.vote === "BUY" ? "📈 관심 조건 충족" : ensemble.vote === "SELL" ? "📉 청산 조건 충족" : "➡ 중립"}
                </div>
                <div>
                  {/* ★이 수의 이름은 「동의율」 이다★ 매수·매도 중 다수 쪽이 몇 종목인가다. */}
                  <div className="text-[9px] text-[#9999bb]">동의율</div>
                  <div className="text-[10px] font-bold font-mono text-[#e8e8f0]">
                    {(ensemble.agreement * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="ml-auto flex gap-2 text-[9px]">
                  <span className="text-[#FF231F]">매수 {ensemble.buy_votes}</span>
                  <span className="text-[#007AFF]">매도 {ensemble.sell_votes}</span>
                  <span className="text-[#888899]">중립 {ensemble.neutral_votes}</span>
                </div>
              </div>
              {/* 개별 시그널 */}
              {ensemble.signals.length > 0 && (
                <div className="space-y-1">
                  {ensemble.signals.map((sig, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-[9px] text-[#9999bb] w-20 truncate">{sig.name}</span>
                      <span
                        className="text-[9px] font-bold w-8"
                        style={{ color: voteColor(sig.vote) }}
                      >
                        {actionLabel(sig.vote)}
                      </span>
                      <div className="flex-1 h-1 bg-[#2a2a4a] rounded overflow-hidden">
                        {/* ★모르면 막대를 안 그린다★ 종전 `|| 0.5` 가 ⟪못 잰 종목⟫ 을 절반으로 채웠다. */}
                        {sig.strength !== null && (
                          <div
                            className="h-full rounded"
                            style={{
                              width: `${sig.strength * 100}%`,
                              backgroundColor: voteColor(sig.vote),
                            }}
                          />
                        )}
                      </div>
                      <span className="text-[8px] text-[#555577] w-8 text-right">
                        {agreementPctLabel(sig.strength)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-1.5 text-[9px] text-[#555577]">{ensemble.summary}</div>
            </>
          ) : !loading ? (
            <div className="text-[9px] text-[#555577]">데이터 없음</div>
          ) : null}
        </Card>

        {/* 면책 문구 */}
        <div className="mt-2 mb-1 px-2 py-1.5 bg-[#1a0d10] border border-[#8e0a23]/40 rounded text-[9px] text-[#c08080]">
          ⚠️ 본 분석은 참고용입니다. 최종 매매 결정은 고객 본인의 책임입니다.
        </div>

        {/* 6. 전략 최적화 이력 */}
        {optimLog && (
          <Card title="⚙ AI 전략 최적화 결과">
            {/* ★이 기록이 ⟪언제·어느 전략⟫ 것인지부터 적는다★ — 종전에는 작은 회색 줄
                끝에만 있어, 7개월 묵은 기록이 ⟪오늘의 결과⟫ 처럼 읽혔다.
                ★전략은 ⟪고객이 부르는 이름⟫ 으로 적는다★ 종전에는 `전략 1`(옛 기록은
                `전략 default`)이라 전략이 여럿인 고객은 어느 것의 결과인지 고를 수
                없었다 — 짜임은 `aiOptimizerView` 가 쥔다(화면이 제 사본으로 적으면
                폰·PC 와 갈라진다). 이름이 없는 옛 기록은 종전 그대로 번호만 선다.
                ★`break-words` — 고객이 지은 이름은 ⟪접을 자리가 없을 수 있다⟫★ 전략
                이름은 100자까지 손으로 짓는 칸인데(`models.py:137`) 이 줄에는 줄바꿈
                제어가 0글자였다 — 공백 없는 라틴 이름이면 글자가 상자 밖으로 나가
                우측 패널에 가로 스크롤이 생기고, 뒤에 붙는 ⟪실행 시각⟫ 이 화면 밖으로
                밀려 ⟪언제 것인지⟫ 를 읽을 수 없었다(실측 ★최대 205px★ 삐짐 ·
                `_measure_optimhdr.cjs`). 한글 이름은 음절마다 접히므로 종전에도 0px
                이었고 이 한 칸을 넣어도 ★한 픽셀도 안 바뀐다★. */}
            <div className="mb-1.5 text-[9px] text-[#9999bb] break-words">
              {optimLog.strategyText ?? "전략 미표기"}
              {optimLog.runAt ? ` · ${new Date(optimLog.runAt).toLocaleString("ko-KR")} 실행` : ""}
              {/* ★시간대를 모르는 기록은 ⟪적힌 그대로⟫ 적고 그렇다고 말한다(§178)★
                  `toLocaleString` 에 넘기면 고객 지역 시간이라고 단정하게 된다. */}
              {optimLog.runAtPlain ? ` · ${optimLog.runAtPlain} 실행(시간대 미표기)` : ""}
            </div>
            {optimLog.runAtNote && (
              <div className="mb-1.5 text-[9px] text-[#9999bb]">※ 실행 시각 — {optimLog.runAtNote}</div>
            )}
            {optimLog.blockNote ? (
              /* ★숫자를 한 자도 적지 않는다(§178)★ 믿을 수 없는 기록이면 사유만 낸다. */
              <div className="px-2 py-1.5 bg-[#1a0d10] border border-[#8e0a23]/40 rounded text-[9px] text-[#c08080] leading-relaxed">
                ⚠ {optimLog.blockNote}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div className="bg-[#0d1526] rounded border border-[#2a2a4a] p-1.5 text-center">
                    <div className="text-[9px] text-[#9999bb]">샤프 비율</div>
                    <div className="font-bold font-mono text-[#e8e8f0]">{optimLog.sharpeText ?? "—"}</div>
                  </div>
                  <div className="bg-[#0d1526] rounded border border-[#2a2a4a] p-1.5 text-center">
                    <div className="text-[9px] text-[#9999bb]">총 수익률</div>
                    {/* ★부호는 값에서 나온다★ 종전 `+{…}%` 는 음수에 `+-12.34%` 를 적었다. */}
                    <div className="font-bold font-mono text-[#e8e8f0]">{optimLog.returnText ?? "—"}</div>
                  </div>
                  <div className="bg-[#0d1526] rounded border border-[#2a2a4a] p-1.5 text-center">
                    <div className="text-[9px] text-[#9999bb]">승률</div>
                    <div className="font-bold font-mono text-[#e8e8f0]">{optimLog.winRateText ?? "—"}</div>
                  </div>
                  <div className="bg-[#0d1526] rounded border border-[#2a2a4a] p-1.5 text-center">
                    <div className="text-[9px] text-[#9999bb]">최대 낙폭</div>
                    {/* ★안 잰 값은 `—` 다★ 종전 `-{0.00}%` 는 ⟪낙폭이 없었다⟫ 는 거짓이었다. */}
                    <div className="font-bold font-mono text-[#007AFF]">{optimLog.mddText ?? "—"}</div>
                  </div>
                </div>
                {optimLog.mddNote && (
                  <div className="mt-1 text-[9px] text-[#9999bb]">※ 최대 낙폭 — {optimLog.mddNote}</div>
                )}
                {(optimLog.improved !== null || optimLog.note) && (
                  <div className="mt-1.5 text-[9px] text-[#555577]">
                    {optimLog.improved !== null && (
                      <span className={optimLog.improved ? "text-[#00cc88]" : "text-[#FF231F]"}>
                        {optimLog.improved ? "▲ 개선됨" : "▼ 미개선"}
                      </span>
                    )}
                    {optimLog.improved !== null && optimLog.note ? " · " : ""}
                    {optimLog.note}
                  </div>
                )}
              </>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
