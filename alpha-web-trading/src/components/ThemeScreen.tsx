/**
 * ThemeScreen — 실시간 테마 화면
 * 테마순위 + 관심테마 탭 / 테마별 종목 상세
 *
 * ★그릴 말은 전부 `lib/themeRankShape.ts` 한 벌에서 낸다★ 왜 그래야 하는지(그리고 이
 * 화면이 ⟪한 번도 테마를 보여 준 적이 없던⟫ 네 겹의 사유)는 그 파일 머리에 적어 두었다.
 */
import React, { useState, useEffect } from "react";
import { authFetch } from "@/lib/auth";
import {
  THEME_LIST_ROUTE,
  themeDetailRoute,
  themeInsightRoute,
  themeRankView,
  themeDetailView,
  themeInsightView,
  type ThemeLoad,
  type ThemeRankRow,
  type ThemeTone,
} from "@/lib/themeRankShape";
import { splitFactInterp, KIND_BADGE, type FactInterpKind } from "@/lib/factInterpBlocks";
import {
  THEME_TABS,
  loadThemeFavorites,
  saveThemeFavorites,
  themeTabView,
  toggleThemeFavorite,
  type ThemeTabKey,
} from "@/lib/themeWatchlist";

const BG      = '#231815';
const BG2     = '#1a0f0f';
const BORDER  = '#2e1f1f';
const TEXT    = '#ffffff';
const SUB     = '#858b92';
const RED      = '#c94060';
const BLUE     = '#4a9eff';
const GREEN    = '#30D158';
const GOLD     = '#fff000';
const RED_DK   = '#8e0a23';

/** 색은 ⟪잰 값⟫ 에만 붙인다 — 모르는 칸은 중립이다(종전은 `undefined` 도 빨강이었다). */
const toneColor = (t: ThemeTone): string =>
  t === "up" ? RED : t === "down" ? BLUE : t === "flat" ? TEXT : SUB;

export default function ThemeScreen() {
  const [tab, setTab]                     = useState<ThemeTabKey>("realtime");
  /** 관심 테마 ⟪번호⟫ — 서버에 담을 칸이 0개라 이 브라우저에 적는다(사유는 한 벌 머리에). */
  const [favNos, setFavNos]               = useState<number[]>(() =>
    loadThemeFavorites(typeof window === "undefined" ? null : window.localStorage));
  const [selected, setSelected]           = useState<ThemeRankRow | null>(null);
  const [listLoad, setListLoad]           = useState<ThemeLoad>({ kind: "loading" });
  const [detailLoad, setDetailLoad]       = useState<ThemeLoad>({ kind: "loading" });
  const [insightLoad, setInsightLoad]     = useState<ThemeLoad>({ kind: "loading" });

  // ── 테마 순위 (실재하는 주소 + 토큰) ─────────────────────────────────────
  useEffect(() => {
    let alive = true;
    const fetchThemes = async () => {
      try {
        const res = await authFetch(THEME_LIST_ROUTE, { signal: AbortSignal.timeout(5000) });
        if (!alive) return;
        if (!res.ok) { setListLoad({ kind: "failed", status: res.status }); return; }
        setListLoad({ kind: "ok", raw: await res.json() });
      } catch {
        if (alive) setListLoad({ kind: "failed" });
      }
    };
    fetchThemes();
    const id = setInterval(fetchThemes, 5000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  // ── 선택 테마 소속 종목 (★번호★ 로 부른다) ──────────────────────────────
  useEffect(() => {
    if (!selected) { setDetailLoad({ kind: "loading" }); return; }
    let alive = true;
    setDetailLoad({ kind: "loading" });
    (async () => {
      try {
        const res = await authFetch(themeDetailRoute(selected.no), {
          signal: AbortSignal.timeout(5000),
        });
        if (!alive) return;
        if (!res.ok) { setDetailLoad({ kind: "failed", status: res.status }); return; }
        setDetailLoad({ kind: "ok", raw: await res.json() });
      } catch {
        if (alive) setDetailLoad({ kind: "failed" });
      }
    })();
    return () => { alive = false; };
  }, [selected?.no]);

  // ── 선택 테마 AI 분석(왜 움직이나) — 실크롤링 근거만 쓴다(§178). 표와 독립 요청이다. ──
  useEffect(() => {
    if (!selected) { setInsightLoad({ kind: "loading" }); return; }
    let alive = true;
    setInsightLoad({ kind: "loading" });
    (async () => {
      try {
        const res = await authFetch(themeInsightRoute(selected.no), {
          signal: AbortSignal.timeout(5000),
        });
        if (!alive) return;
        if (!res.ok) { setInsightLoad({ kind: "failed", status: res.status }); return; }
        setInsightLoad({ kind: "ok", raw: await res.json() });
      } catch {
        if (alive) setInsightLoad({ kind: "failed" });
      }
    })();
    return () => { alive = false; };
  }, [selected?.no]);

  const list   = themeRankView(listLoad);
  const detail = themeDetailView(detailLoad);
  const insight = themeInsightView(insightLoad);
  /** ★고른 탭이 실제로 보여 줄 것★ — 「관심테마」 는 여기서 걸러진다(색칠이 아니다). */
  const shown  = themeTabView(tab, list, favNos);

  const toggleFav = (no: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setFavNos(prev => {
      const next = toggleThemeFavorite(prev, no);
      saveThemeFavorites(typeof window === "undefined" ? null : window.localStorage, next);
      return next;
    });
  };

  const cellStyle = (align: "left"|"right"|"center" = "right"): React.CSSProperties => ({
    padding: "3px 6px",
    fontSize: "11px",
    textAlign: align,
    borderBottom: `1px solid ${BORDER}`,
    borderRight: `1px solid ${BORDER}`,
    whiteSpace: "nowrap",
  });

  const noteBlock = (note: { title: string; hint: string }) => (
    <div style={{ padding: "14px 12px", textAlign: "center" }}>
      <div style={{ fontSize: "12px", color: TEXT, marginBottom: "4px" }}>{note.title}</div>
      <div style={{ fontSize: "10px", color: SUB, lineHeight: "1.6" }}>{note.hint}</div>
    </div>
  );

  /** `[사실]`/`[해석]` 라벨을 PC `FactInterpText`와 같은 규약으로 블록 배지로 가른다. */
  const factInterpBadgeStyle = (kind: FactInterpKind): React.CSSProperties => ({
    fontSize: "9px",
    padding: "1px 4px",
    borderRadius: "3px",
    border: `1px solid ${BORDER}`,
    color: kind === "interp" ? GOLD : SUB,
    flexShrink: 0,
    lineHeight: 1.4,
  });
  const factInterpBadgeTitle = (kind: FactInterpKind): string =>
    kind === "interp"
      ? "위 값을 근거로 핀큐AI 규칙이 내린 분류입니다 — 예측이나 투자자문이 아닙니다."
      : "보유 데이터에서 그대로 읽었거나 산수만 한 값입니다.";
  const renderFactInterp = (raw: string, keyPrefix: string) => {
    const blocks = splitFactInterp(raw);
    if (blocks.length === 0) return null;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
        {blocks.map((b, i) => (
          <div key={`${keyPrefix}-${i}`} style={{ display: "flex", alignItems: "flex-start", gap: "5px" }}>
            {b.kind !== "plain" && (
              <span style={factInterpBadgeStyle(b.kind)} title={factInterpBadgeTitle(b.kind)}>
                {KIND_BADGE[b.kind]}
              </span>
            )}
            <span style={{ fontSize: "10px", color: TEXT, lineHeight: "1.6", minWidth: 0 }}>{b.text}</span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div style={{ backgroundColor: BG, height: "100%", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* 탭 헤더 */}
      <div style={{ display: "flex", borderBottom: `1px solid ${BORDER}`, backgroundColor: BG2, flexShrink: 0 }}>
        {THEME_TABS.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            style={{
              padding: "6px 14px",
              fontSize: "11px",
              fontWeight: tab === key ? "bold" : "normal",
              backgroundColor: tab === key ? RED_DK : "transparent",
              color: tab === key ? "#fff" : SUB,
              border: "none",
              borderBottom: tab === key ? `2px solid ${RED}` : "2px solid transparent",
              cursor: "pointer",
            }}
          >
            {label}
            {/* ★담아 둔 개수를 적는다 — 0개면 수를 적지 않는다★ */}
            {key === "watchlist" && favNos.length > 0 && (
              <span style={{ marginLeft: "4px", color: GOLD }}>{favNos.length}</span>
            )}
          </button>
        ))}
        <div style={{ flex: 1 }} />
        {/* ★받은 회에만 LIVE 라고 적는다★ */}
        <span style={{ fontSize: "10px", color: list.live ? SUB : "#5a4040", padding: "6px 8px", alignSelf: "center" }}>
          {list.live ? "🔴 LIVE" : "연결 확인 중"}
        </span>
      </div>

      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
        {/* 왼쪽: 테마 목록 */}
        <div style={{ width: "55%", overflowY: "auto", borderRight: `1px solid ${BORDER}` }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead style={{ position: "sticky", top: 0, zIndex: 1 }}>
              <tr style={{ backgroundColor: "#1a0f0f" }}>
                {["★", "순위", "테마명", "등락률", "▲", "=", "▼"].map((h, i) => (
                  <th key={h} style={{
                    ...cellStyle(i === 2 ? "left" : "center"),
                    color: SUB,
                    fontWeight: "normal",
                    fontSize: "10px",
                    backgroundColor: "#1a0f0f",
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.rows.map(theme => (
                <tr
                  key={theme.no}
                  onClick={() => setSelected(theme)}
                  style={{
                    backgroundColor: selected?.no === theme.no ? "#2e1020" : (theme.rank % 2 === 0 ? BG2 : BG),
                    cursor: "pointer",
                  }}
                >
                  {/* ★관심 담기★ 누르면 「관심테마」 탭이 실제로 이 테마만 모은다 */}
                  <td
                    onClick={e => toggleFav(theme.no, e)}
                    title={favNos.includes(theme.no) ? "관심 테마에서 빼기" : "관심 테마에 담기"}
                    style={{
                      ...cellStyle("center"),
                      color: favNos.includes(theme.no) ? GOLD : "#5a4040",
                      cursor: "pointer",
                      width: "20px",
                    }}
                  >
                    {favNos.includes(theme.no) ? "★" : "☆"}
                  </td>
                  <td style={{ ...cellStyle("center"), color: theme.highlight ? GOLD : TEXT }}>
                    {theme.rank}
                  </td>
                  <td style={{ ...cellStyle("left"), color: TEXT, fontWeight: "bold" }}>
                    {theme.name}
                  </td>
                  <td style={{ ...cellStyle(), color: toneColor(theme.changeTone), fontWeight: "bold" }}>
                    {theme.changeText}
                  </td>
                  <td style={{ ...cellStyle("center"), color: RED }}>{theme.upText}</td>
                  <td style={{ ...cellStyle("center"), color: SUB }}>{theme.flatText}</td>
                  <td style={{ ...cellStyle("center"), color: BLUE }}>{theme.downText}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {/* ★행이 0개인 회는 ⟪왜 비었는지⟫ 를 적는다 — 빈 표를 세워 두지 않는다★ */}
          {shown.note && noteBlock(shown.note)}
        </div>

        {/* 오른쪽: 선택 테마 상세 */}
        <div style={{ width: "45%", display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {selected ? (
            <>
              {/* 테마 헤더 — 이름·등락률은 ★상세 응답이 준 값★ 이고, 종목수는 목록이 준 값이다 */}
              <div style={{
                padding: "8px 10px",
                backgroundColor: BG2,
                borderBottom: `1px solid ${BORDER}`,
                flexShrink: 0,
              }}>
                <div style={{ fontSize: "13px", fontWeight: "bold", color: TEXT }}>
                  {detail.name ?? selected.name}
                  <span style={{ fontSize: "10px", color: toneColor(detail.changeTone), marginLeft: "8px" }}>
                    {detail.changeText}
                  </span>
                </div>
                <div style={{ fontSize: "10px", color: SUB, marginTop: "2px" }}>
                  {selected.upText}종목 상승 | {selected.flatText}종목 보합 | {selected.downText}종목 하락
                </div>
              </div>

              {/* AI 분석 — 왜 이 테마가 움직이나. 실크롤링 결과만 근거로 쓴다(§178 · 지어낸 전망 금지).
                  PC `ThemePanel.tsx`와 같은 주소(`themeInsightRoute`)·같은 라벨 규약(`splitFactInterp`)이다. */}
              <div style={{
                padding: "8px 10px",
                borderBottom: `1px solid ${BORDER}`,
                flexShrink: 0,
                maxHeight: "42%",
                overflowY: "auto",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                  <span style={{ fontSize: "11px", fontWeight: "bold", color: TEXT }}>AI 분석</span>
                  {insight.source && (
                    <span
                      style={{
                        fontSize: "9px",
                        padding: "1px 5px",
                        borderRadius: "3px",
                        border: `1px solid ${BORDER}`,
                        color: insight.source === "ai" ? GOLD : SUB,
                      }}
                      title={insight.source === "ai" ? "LLM 자연어 분석" : "실데이터 규칙 요약"}
                    >
                      {insight.source === "ai" ? "AI 분석" : "실데이터 요약"}
                    </span>
                  )}
                </div>
                {insight.note ? (
                  <div style={{ fontSize: "10px", color: SUB, lineHeight: "1.6" }}>{insight.note.title}</div>
                ) : (
                  <>
                    {insight.summary && renderFactInterp(insight.summary, "s")}
                    {insight.reasons.length > 0 && (
                      <ul style={{ marginTop: "6px", paddingLeft: 0, listStyle: "none" }}>
                        {insight.reasons.map((r, i) => (
                          <li key={i} style={{ display: "flex", gap: "4px", marginTop: "3px" }}>
                            <span style={{ color: GOLD, fontSize: "10px", flexShrink: 0 }}>•</span>
                            <div style={{ flex: 1, minWidth: 0 }}>{renderFactInterp(r, `r${i}`)}</div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>

              {/* 종목 테이블 — 「등급」·「내용」 열은 서버에 없는 칸이라 세우지 않는다(§178) */}
              <div style={{ flex: 1, overflowY: "auto", padding: "0 4px" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead style={{ position: "sticky", top: 0 }}>
                    <tr style={{ backgroundColor: "#1a0f0f" }}>
                      {["종목명", "현재가", "등락률", "거래량"].map((h, i) => (
                        <th key={h} style={{
                          ...cellStyle(i === 0 ? "left" : "right"),
                          color: SUB,
                          fontWeight: "normal",
                          fontSize: "10px",
                          backgroundColor: "#1a0f0f",
                        }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {detail.rows.map((s, i) => (
                      <tr key={s.code} style={{ backgroundColor: i % 2 === 0 ? BG : BG2 }}>
                        <td style={{ ...cellStyle("left"), color: TEXT, fontWeight: "bold" }}>{s.name}</td>
                        <td style={{ ...cellStyle(), color: TEXT, fontFamily: "monospace" }}>
                          {s.priceText}
                        </td>
                        <td style={{ ...cellStyle(), color: toneColor(s.changeTone), fontFamily: "monospace" }}>
                          {s.changeText}
                        </td>
                        <td style={{ ...cellStyle(), color: SUB, fontFamily: "monospace" }}>
                          {s.volumeText}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {detail.note && noteBlock(detail.note)}
              </div>
            </>
          ) : (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: SUB, fontSize: "12px" }}>
              테마를 선택하세요
            </div>
          )}
        </div>
      </div>

      {/* 하단 상태바 — ★못 받은 회에 「실시간 업데이트 중」 이라고 적지 않는다★ */}
      <div style={{
        padding: "3px 8px",
        backgroundColor: BG2,
        borderTop: `1px solid ${BORDER}`,
        display: "flex",
        justifyContent: "space-between",
        flexShrink: 0,
      }}>
        <span style={{ fontSize: "10px", color: SUB }}>
          {shown.countText}
        </span>
        <span style={{ fontSize: "10px", color: list.live ? GREEN : SUB }}>
          {list.live ? "🟢 실시간 업데이트 중" : "⚪ 서버 응답 없음"}
        </span>
      </div>
    </div>
  );
}
