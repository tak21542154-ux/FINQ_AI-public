/**
 * MultiOrderBook — 멀티 호가창 (최대 8개 동시 호가창 그리드)
 * Bridge REST API 실데이터 사용 (localhost:5000)
 */
import { useState, useEffect, useCallback, useRef } from "react";
import { BRIDGE_URL } from "@/lib/config";
import { multiQuoteView } from "@/lib/multiOrderbookQuote";
import { orderbookRowsEmptyNote, NO_REACH_REASON } from "@/lib/orderbookCodeView";

const BG     = '#231815';
const BG2    = '#1a0f0f';
const BORDER = '#2e1f1f';
const TEXT   = '#ffffff';
const SUB    = '#858b92';
const RED    = '#c94060';
const BLUE   = '#4a9eff';
const GREEN  = '#30D158';
const RED_DK = '#8e0a23';
const DIM    = '#4a4a4a';

const DEFAULT_STOCKS = [
  { code: "005930", name: "삼성전자" },
  { code: "000660", name: "SK하이닉스" },
  { code: "035420", name: "NAVER" },
  { code: "051910", name: "LG화학" },
  { code: "207940", name: "삼성바이오로직스" },
  { code: "006400", name: "삼성SDI" },
  { code: "003550", name: "LG" },
  { code: "034730", name: "SK" },
];

interface OrderEntry {
  price: number;
  qty: number;
  ratio: number;
}

interface StockPanel {
  id: number;
  code: string;
  name: string;
  // ★모르는 값은 `0` 이 아니라 `null` 이다★ 종전엔 `0` 이라 화면이 그것을
  //   ⟪현재가 0원⟫ 으로 적었다(`lib/multiOrderbookQuote` 머리말의 실측).
  price: number | null;
  change: number | null;
  changeRate: number | null;
  /** 브릿지가 밝힌 사유(`/quote` 의 `error`). 없으면 null. */
  quoteReason: string | null;
  /**
   * 브릿지가 밝힌 ⟪호가⟫ 쪽 사유(`/orderbook` 의 `error`). 없으면 null.
   *
   * ★시세 사유와 ⟪따로⟫ 쥔다★ 이 패널은 `/quote` 와 `/orderbook` 을 따로
   * 두드리므로 한쪽만 실패하는 회가 있다. 호가 표가 빈 사유를 `quoteReason`
   * 으로 적으면 ⟪시세는 못 왔지만 호가는 멀쩡히 빈⟫ 회에 다른 거짓말이 된다.
   */
  obReason: string | null;
  asks: OrderEntry[];
  bids: OrderEntry[];
  loading: boolean;
  error: boolean;
}

function makeEmptyPanel(id: number): StockPanel {
  const stock = DEFAULT_STOCKS[id % DEFAULT_STOCKS.length];
  return {
    id,
    code: stock.code,
    name: stock.name,
    price: null,
    change: null,
    changeRate: null,
    quoteReason: null,
    obReason: null,
    asks: [],
    bids: [],
    loading: true,
    error: false,
  };
}

function SingleOrderBook({ panel, onClose }: { panel: StockPanel; onClose: () => void }) {
  const [data, setData] = useState(panel);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Bridge REST 폴링 — 5초마다 시세+호가
  useEffect(() => {
    const fetchData = async () => {
      if (!mountedRef.current) return;
      try {
        const [quoteRes, obRes] = await Promise.allSettled([
          fetch(`${BRIDGE_URL}/quote?code=${panel.code}`, { signal: AbortSignal.timeout(3000) }),
          fetch(`${BRIDGE_URL}/orderbook?code=${panel.code}`, { signal: AbortSignal.timeout(3000) }),
        ]);

        let quoteData: any = null;
        let obData: any = null;

        if (quoteRes.status === 'fulfilled' && quoteRes.value.ok) {
          quoteData = await quoteRes.value.json();
        }
        if (obRes.status === 'fulfilled' && obRes.value.ok) {
          obData = await obRes.value.json();
        }

        if (!mountedRef.current) return;

        setData(prev => {
          const maxQty = Math.max(
            ...(obData?.asks || []).map((e: any) => e.volume ?? e.qty ?? 0),
            ...(obData?.bids || []).map((e: any) => e.volume ?? e.qty ?? 0),
            1,
          );
          const mapEntries = (entries: any[]): OrderEntry[] =>
            (entries || []).map((e: any) => {
              const qty = e.volume ?? e.qty ?? 0;
              return { price: e.price, qty, ratio: Math.min(100, (qty / maxQty) * 100) };
            });

          // ★브릿지는 실패도 HTTP 200 으로 답한다★ `{"ok": false, "error": …}` 라
          //   `quoteData.price` 가 `undefined` 다. 종전엔 `?? prev.price` 로 씨앗값
          //   `0` 이 남아 화면이 ⟪현재가 0원⟫ 을 적었다 — `ok` 를 보고 갈라 담는다.
          const gotQuote = quoteData?.ok === true;
          const gotOb = obData?.ok === true;
          return {
            ...prev,
            price: gotQuote ? (quoteData.price ?? null) : prev.price,
            name: quoteData?.name ?? prev.name,
            change: gotQuote ? (quoteData.change ?? null) : prev.change,
            changeRate: gotQuote ? (quoteData.changeRate ?? quoteData.change_rate ?? null) : prev.changeRate,
            // ★사유를 버리지 않는다★ 수를 못 적는 회에 ⟪왜⟫ 를 적으려면 필요하다.
            quoteReason: gotQuote
              ? null
              : typeof quoteData?.error === "string"
                ? quoteData.error
                : quoteData === null
                  ? NO_REACH_REASON
                  : prev.quoteReason,
            asks: gotOb ? mapEntries(obData.asks) : prev.asks,
            bids: gotOb ? mapEntries(obData.bids) : prev.bids,
            // ★호가 사유도 버리지 않는다★ 종전엔 이 사유를 어디에도 담지 않아,
            //   호가 표가 빈 회에 화면이 ⟪잰 적 없는 「장 마감」⟫ 을 단정했다.
            obReason: gotOb
              ? null
              : typeof obData?.error === "string"
                ? obData.error
                : obData === null
                  ? NO_REACH_REASON
                  : prev.obReason,
            loading: false,
            error: !quoteData?.ok && !obData?.ok,
          };
        });
      } catch {
        if (mountedRef.current) {
          setData(prev => ({
            ...prev, loading: false, error: true,
            quoteReason: NO_REACH_REASON, obReason: NO_REACH_REASON,
          }));
        }
      }
    };

    fetchData();
    const timer = setInterval(fetchData, 5000);
    return () => clearInterval(timer);
  }, [panel.code]);

  // Sync when panel prop changes
  useEffect(() => {
    setData(prev => ({ ...prev, code: panel.code, name: panel.name, id: panel.id }));
  }, [panel.code, panel.name, panel.id]);

  const fmtPrice = (n: number) => n.toLocaleString();
  const fmtQty   = (n: number) => n.toLocaleString();

  // ★현재가·변동 글자는 이 한 벌만 짓는다★ 화면이 따로 지으면 또 `0` 을 적는다.
  const quote = multiQuoteView({
    loading: data.loading,
    price: data.price,
    change: data.change,
    changeRate: data.changeRate,
    reason: data.quoteReason,
  });
  // 모르는 회에는 ⟪상승 빨강⟫ 을 쓰지 않는다 — 중립색이다.
  const priceColor = quote.up === null ? SUB : quote.up ? RED : BLUE;

  return (
    <div style={{
      backgroundColor: BG2,
      border: `1px solid ${BORDER}`,
      borderRadius: "4px",
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
      height: "100%",
    }}>
      {/* 헤더 */}
      <div style={{
        padding: "4px 6px",
        backgroundColor: RED_DK,
        display: "flex",
        alignItems: "center",
        gap: "4px",
        flexShrink: 0,
      }}>
        <span style={{ fontSize: "11px", fontWeight: "bold", color: TEXT, flex: 1 }}>
          {data.name}
        </span>
        <span style={{ fontSize: "10px", color: "#ffcccc", fontFamily: "monospace" }}>
          {data.code}
        </span>
        {data.error && (
          <span style={{ fontSize: "9px", color: "#ff6666" }}>⚠</span>
        )}
        <button
          onClick={onClose}
          style={{
            background: "none", border: "none", color: "#ffcccc",
            fontSize: "12px", cursor: "pointer", padding: "0 2px",
          }}
        >✕</button>
      </div>

      {/* 현재가 */}
      <div style={{
        padding: "3px 6px",
        backgroundColor: BG,
        borderBottom: `1px solid ${BORDER}`,
        display: "flex",
        justifyContent: "space-between",
        flexShrink: 0,
      }}>
        {quote.kind === "loading" ? (
          <span style={{ fontSize: "11px", color: SUB }}>로딩 중...</span>
        ) : (
          <>
            <span style={{ fontSize: "13px", fontWeight: "bold", color: priceColor, fontFamily: "monospace" }}>
              {quote.priceText}
            </span>
            {/* ★모르는 회에는 변동을 적지 않고 ⟪사유⟫ 를 적는다★ 종전엔 `▲0 (0.00%)` 였다. */}
            {quote.changeText !== "" ? (
              <span style={{ fontSize: "10px", color: priceColor }}>{quote.changeText}</span>
            ) : quote.note !== "" ? (
              <span style={{ fontSize: "10px", color: SUB }}>{quote.note}</span>
            ) : null}
          </>
        )}
      </div>

      {/* 호가 테이블 */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        {data.loading ? (
          <div style={{ textAlign: "center", color: SUB, padding: 20, fontSize: 11 }}>
            브릿지 연결 중...
          </div>
        ) : data.asks.length === 0 && data.bids.length === 0 ? (
          <div style={{ textAlign: "center", color: SUB, padding: 20, fontSize: 11 }}>
            {/* ★⟪장 마감⟫ 은 잰 적이 0회인 단정이었다★ 브릿지 미연결·캐시에 아직
                없음·휴장이 모두 이 자리로 떨어지는데 화면은 ⟪휴장⟫ 이라고 단정했고,
                그 판정마저 `data.error`(=시세·호가가 ⟪둘 다⟫ 실패)였다 — 호가만
                실패한 회에는 그 단정이 그대로 섰다. 이제 ⟪호가가 밝힌 사유⟫ 만 적고,
                사유를 못 얻은 회에는 머리말(「호가 없음」)만 적는다(§178). */}
            {orderbookRowsEmptyNote(data.obReason)}
          </div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "10px" }}>
            <tbody>
              {/* 매도 호가 (역순) */}
              {[...data.asks].reverse().map((ask, i) => (
                <tr key={`ask-${i}`}>
                  <td style={{ padding: "1px 4px", textAlign: "right", color: BLUE, fontFamily: "monospace", position: "relative" }}>
                    <div style={{
                      position: "absolute", top: 0, right: 0, bottom: 0,
                      width: `${ask.ratio}%`, backgroundColor: "rgba(74,158,255,0.1)",
                    }} />
                    <span style={{ position: "relative" }}>{fmtQty(ask.qty)}</span>
                  </td>
                  <td style={{ padding: "1px 4px", textAlign: "right", color: BLUE, fontFamily: "monospace", fontWeight: "bold" }}>
                    {fmtPrice(ask.price)}
                  </td>
                </tr>
              ))}

              {/* 현재가 구분선 */}
              <tr>
                <td colSpan={2} style={{
                  padding: "2px 4px", textAlign: "center",
                  backgroundColor: quote.up === null
                    ? "rgba(133,139,146,0.2)"
                    : quote.up ? "rgba(201,64,96,0.2)" : "rgba(74,158,255,0.2)",
                  color: priceColor,
                  fontWeight: "bold", fontSize: "11px", fontFamily: "monospace",
                }}>
                  {quote.priceText}
                </td>
              </tr>

              {/* 매수 호가 */}
              {data.bids.map((bid, i) => (
                <tr key={`bid-${i}`}>
                  <td style={{ padding: "1px 4px", textAlign: "right", color: RED, fontFamily: "monospace", fontWeight: "bold" }}>
                    {fmtPrice(bid.price)}
                  </td>
                  <td style={{ padding: "1px 4px", textAlign: "right", color: RED, fontFamily: "monospace", position: "relative" }}>
                    <div style={{
                      position: "absolute", top: 0, left: 0, bottom: 0,
                      width: `${bid.ratio}%`, backgroundColor: "rgba(201,64,96,0.1)",
                    }} />
                    <span style={{ position: "relative" }}>{fmtQty(bid.qty)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default function MultiOrderBook() {
  const [panels, setPanels] = useState<StockPanel[]>(() =>
    Array.from({ length: 4 }, (_, i) => makeEmptyPanel(i))
  );

  const addPanel = useCallback(() => {
    if (panels.length >= 8) return;
    setPanels(prev => [...prev, makeEmptyPanel(prev.length)]);
  }, [panels.length]);

  const removePanel = useCallback((id: number) => {
    setPanels(prev => prev.filter(p => p.id !== id));
  }, []);

  const cols = Math.min(4, Math.ceil(panels.length / 2)) || 1;

  return (
    <div style={{
      backgroundColor: BG,
      height: "100%",
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
    }}>
      {/* 툴바 */}
      <div style={{
        padding: "4px 8px",
        backgroundColor: BG2,
        borderBottom: `1px solid ${BORDER}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexShrink: 0,
      }}>
        <span style={{ fontSize: "12px", fontWeight: "bold", color: TEXT }}>
          멀티 호가창 ({panels.length}/8)
        </span>
        <div style={{ display: "flex", gap: "4px" }}>
          <button
            onClick={addPanel}
            disabled={panels.length >= 8}
            style={{
              padding: "3px 10px",
              backgroundColor: panels.length >= 8 ? DIM : GREEN,
              border: "none",
              borderRadius: "3px",
              color: TEXT,
              fontSize: "12px",
              cursor: panels.length >= 8 ? "not-allowed" : "pointer",
              fontWeight: "bold",
            }}
          >+</button>
          <button
            onClick={() => panels.length > 1 && removePanel(panels[panels.length - 1].id)}
            disabled={panels.length <= 1}
            style={{
              padding: "3px 10px",
              backgroundColor: panels.length <= 1 ? DIM : RED_DK,
              border: "none",
              borderRadius: "3px",
              color: TEXT,
              fontSize: "12px",
              cursor: panels.length <= 1 ? "not-allowed" : "pointer",
              fontWeight: "bold",
            }}
          >−</button>
        </div>
      </div>

      {/* 호가창 그리드 */}
      <div style={{
        flex: 1,
        display: "grid",
        gridTemplateColumns: `repeat(${cols}, 1fr)`,
        gap: "4px",
        padding: "4px",
        overflow: "hidden",
      }}>
        {panels.map(panel => (
          <SingleOrderBook
            key={panel.id}
            panel={panel}
            onClose={() => removePanel(panel.id)}
          />
        ))}
      </div>
    </div>
  );
}
