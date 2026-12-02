import { useState, useEffect, useCallback, useRef } from "react";
import TradingViewChart from "./TradingViewChart";
import { API_BASE } from "@/lib/config";
import { authFetch } from "@/lib/auth";
import {
  ACCOUNT_FAIL_NOTE,
  accountHttpNote,
  futuresBalanceView,
  parseFuturesBalance,
  parseFuturesPositions,
  positionLeverageText,
  positionLiquidationView,
  POSITION_LEVERAGE_TITLE,
  POSITION_LIQ_TITLE,
  POSITION_PNL_TITLE,
  POSITION_PRICE_TITLE,
  positionMarginModeView,
  positionPnlView,
  positionPriceText,
  positionsEmptyNote,
  positionsPnlTotalView,
  type AccountAnswer,
  type FuturesBalance,
  type FuturesPositionRow,
} from "@/lib/futuresAccount";
import {
  futuresOrderGate,
  ORDER_GATE_DEFAULT,
  positionCloseGate,
  type FuturesOrderGate,
} from "@/lib/futuresOrderGate";
import { appendObserved, EMPTY_SPARKS, observedSpark, type ObservedSparks } from "@/lib/observedSpark";
import {
  autoLimitPrice,
  customerLimitPrice,
  limitPriceResetOffer,
  tickLimitPrice,
  EMPTY_LIMIT_PRICE,
} from "@/lib/limitPriceField";
import {
  FAV_EMPTY_NOTE,
  FUTURES_EXCHANGES,
  futuresChartNote,
  futuresLiquidationView,
  futuresListView,
  futuresMarkView,
  futuresPriceText,
  futuresQuoteNote,
  futuresQuoteView,
  LIQ_ESTIMATE_NOTE,
  LIQ_ESTIMATE_TITLE,
  parseFuturesTickers,
  tickersFailNote,
  UNKNOWN_TEXT,
  type FuturesLoadState,
  type FuturesTickerRow,
} from "@/lib/futuresTickers";

// ── 타입 ──────────────────────────────────────────────────────────────────────

interface FuturesTicker {
  symbol: string;
  display: string;
  last: number;
  change: number;
  fundingRate: number;
  /** 거래소가 준 ⟪마크가⟫·⟪인덱스가⟫. ★안 주는 거래소에서는 `null` 이다★
   *  (최종가로 메우지 않는다 — `lib/futuresTickers.ts` 의 `futuresMarkView` 참고). */
  markPrice: number | null;
  indexPrice: number | null;
  sparkline?: number[]; // 이 화면이 ⟪실제로 관측한⟫ 최근 가격들(난수가 아니다)
  favorited?: boolean;
}

// ★포지션 한 줄의 모양은 `lib/futuresAccount.ts` 한 벌이다★ 여기 사본을 두면
// ⟪응답을 읽는 곳⟫ 과 ⟪그리는 곳⟫ 이 갈라진다(그 파일의 시험이 읽기를 잠근다).

// ★난수 14점을 추이선으로 그리던 `makeSpark` 를 없앴다(§178)★
// 이 화면은 그 선을 ★첫 로드에 한 번만★ 만들고 그 뒤로 갱신하지 않았다 —
// 가격이 어떻게 움직여도 처음 그려진 난수 모양 그대로였다.
// 추이선은 `lib/observedSpark.ts` 가 모은 ⟪폴링으로 실제 받은 가격⟫ 으로만 세운다.

/** ★선물 지정가 칸의 숫자 꼴 — 종전 화면이 쓰던 그대로다(`last.toFixed(2)`)★
 *  이 꼴을 한 벌로 묶어 두지 않으면 ⟪화면이 채우는 자리⟫ 가 둘로 갈라진다. */
const FUTURES_PRICE_FORMAT = (price: number) => price.toFixed(2);

const DEFAULT_FUTURES_TICKER: FuturesTicker = {
  symbol: "BTC/USDT:USDT", display: "BTC-USDT", last: 0, change: 0, fundingRate: 0,
  markPrice: null, indexPrice: null, sparkline: [], favorited: false,
};

// ── 계산 ──────────────────────────────────────────────────────────────────────

function leverageColor(lev: number): string {
  if (lev >= 20) return "#ef4444";
  if (lev >= 10) return "#f59e0b";
  return "#10b981";
}

// ── 스파크라인 SVG ─────────────────────────────────────────────────────────────

function SparkLine({ data, up }: { data: number[]; up: boolean }) {
  if (!data || data.length < 2) return null;
  const W = 44, H = 16;
  const min = Math.min(...data), max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * W;
    const y = H - ((v - min) / range) * (H - 2) - 1;
    return `${x},${y}`;
  }).join(" ");
  const color = up ? "#7c3aed" : "#3b82f6";
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="flex-shrink-0">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

// ── 거래소 ────────────────────────────────────────────────────────────────────

// ★표는 `lib/futuresTickers.ts` 한 벌이다★ 여기 사본을 두면 「공개 시세가 없는
// 거래소」 목록·한글 이름과 갈라진다(그 목록은 백엔드 소스를 읽는 시험이 잠근다).

/** 시세 한 줄을 화면이 쓰는 모양으로. ⟪순수⟫ — 거래소·즐겨찾기 밖의 상태를 안 본다. */
function toFuturesTicker(r: FuturesTickerRow, sparks: ObservedSparks, favorited: boolean): FuturesTicker {
  return {
    symbol: r.symbol,
    display: r.symbol.replace("/USDT:USDT", "-USDT").replace("/USDT", "-USDT"),
    last: r.last,
    change: r.change,
    fundingRate: r.fundingRate,
    markPrice: r.markPrice,
    indexPrice: r.indexPrice,
    sparkline: observedSpark(sparks, r.symbol),
    favorited,
  };
}

// ── 메인 컴포넌트 ─────────────────────────────────────────────────────────────

export default function FuturesTrading() {
  const [selectedExchange, setSelectedExchange] = useState("tapbit");
  const [symbols, setSymbols]                   = useState<FuturesTicker[]>([]);
  // ★추이선의 재료 — 폴링이 실제로 가져온 가격만 쌓인다(난수 0점)★
  const sparksRef = useRef<ObservedSparks>(EMPTY_SPARKS);
  const [selectedSymbol, setSelectedSymbol]     = useState<FuturesTicker>(DEFAULT_FUTURES_TICKER);
  const [leverage, setLeverage]                 = useState(10);
  const [marginMode, setMarginMode]             = useState<"cross" | "isolated">("cross");
  const [orderSide, setOrderSide]               = useState<"buy" | "sell">("buy");
  const [orderType, setOrderType]               = useState<"limit" | "market">("limit");
  // ★칸에는 주인이 있다(`lib/limitPriceField`)★ 종전에는 폴링(5초)이 조건 없이
  //  덮어서, 고객이 지정가를 다 치기도 전에 시세로 되돌아갔다.
  const [priceField, setPriceField]             = useState(EMPTY_LIMIT_PRICE);
  const price = priceField.value;
  const [amount, setAmount]                     = useState<string>("");
  const [tp, setTp]                             = useState<string>("");
  const [sl, setSl]                             = useState<string>("");
  // ★계좌 두 질문의 ⟪답⟫ 을 그대로 담는다★ 종전에는 포지션이 `Position[]` 하나,
  //  잔고가 `... | null` 하나라서 ⟪못 물어본 회⟫ 가 ⟪0개⟫·⟪없음⟫ 과 같은 값이 됐다.
  const [positionsAns, setPositionsAns]         = useState<AccountAnswer<FuturesPositionRow[]> | null>(null);
  const [orderStatus, setOrderStatus]           = useState<string>("");
  const [filterFav, setFilterFav]               = useState(false);
  const [balanceAns, setBalanceAns]             = useState<AccountAnswer<FuturesBalance> | null>(null);
  // ★주문 자리를 ⟪열어 둘지⟫ — 지금은 ⟪어느 회에도 열리지 않는다⟫★
  //  종전에는 수량을 치고 [롱 ▲ 주문] 을 눌러야 비로소 ⟪왜 안 되는지⟫ 를 읽었다
  //  (그 전에는 영문 「Not authenticated」 였고, 그 문이 열리면 거래소에 닿지도 않은
  //   흉내 주문번호가 붙은 「✅ 롱 주문 완료」 가 ⟪성공⟫ 으로 적혔다).
  //  ★그 영문이 새던 자리를 2026-10-16 에 닫았다★ 아래 주문 `fetch` 는 토큰을 0건
  //  싣는데 그 라우트는 `Depends(get_current_user)` 다 ⇒ ⟪잔고 답을 못 얻은 회⟫
  //  (로그인 끊김·HTTP 실패·첫 응답 전)에도 주문은 한 건도 나가지 않는다.
  const [orderGate, setOrderGate]               = useState<FuturesOrderGate>(ORDER_GATE_DEFAULT);
  // ★청산 자리는 주문 자리와 ⟪같은 문⟫ 을 쓴다★ 같은 `_get_adapter(exchange)`·같은
  //   `get_current_user` 를 지나므로 한쪽만 열리는 회가 0개다(글자만 청산의 것이다).
  const closeGate = positionCloseGate(orderGate);
  // ★시세를 못 받은 회에 ⟪침묵⟫ 하지 않기 위한 두 칸 — 종전에는 0건이었다★
  const [tickerState, setTickerState]           = useState<FuturesLoadState>("loading");
  const [tickerNote, setTickerNote]             = useState<string>("");

  // ★주인이 화면인 회에만 시세를 따라간다★ 고객이 적은 값이면 ⟪같은 객체⟫ 가
  //  돌아와 React 가 다시 그리지도 않는다. 폴링은 매 회 `selectedSymbol` 을 ★새
  //  객체★ 로 세우므로 이 효과는 5초마다 돈다 — 종전에는 그때마다 칸을 덮었다.
  //  ⟪종목을 바꾼 회⟫ 에만 주인이 화면으로 돌아간다(목록 클릭이 그렇게 한다).
  useEffect(() => {
    setPriceField(f => tickLimitPrice(f, selectedSymbol.last, FUTURES_PRICE_FORMAT));
  }, [selectedSymbol]);

  // ── 실데이터: 선물 시세 + 포지션 폴링 ──────────────────────────────────
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [tickerRes, posRes] = await Promise.all([
          // 시세는 ★공개★ 라우트다 — 토큰이 필요 없다(종전과 같다).
          fetch(`${API_BASE}/api/futures/tickers?exchange=${selectedExchange}`),
          // ★포지션·잔고는 `Depends(get_current_user)` 다 — `authFetch` 가 토큰을 싣는다★
          //  종전에는 토큰이 0건이라 운영에서 ★HTTP 403 `Not authenticated`★ 였고,
          //  화면은 그 실패를 「포지션 없음」 으로 바꿔 적었다.
          authFetch(`/api/futures/positions?exchange=${selectedExchange}`),
        ]);
        // ★시세 — 한 벌(`parseFuturesTickers`)로 읽는다★
        //  종전에는 `tickerEntries.length > 0` 일 때만 움직이고 `source`·`reason` 을
        //  한 글자도 안 읽어서, 시세가 0건인 회(= 탭비트 탭의 ★모든 회★)에
        //  ⟪종목 0개 + 사유 0글자 + 현재가 0⟫ 인 화면이 됐다.
        const parsed = tickerRes.ok
          ? parseFuturesTickers(await tickerRes.json().catch(() => null))
          : { kind: "none" as const, reason: tickersFailNote(`선물 시세 조회 실패 (HTTP ${tickerRes.status})`) };
        if (parsed.kind === "rows") {
          const rows = parsed.rows;
          // ★관측을 먼저 쌓는다 — 추이선은 이 관측만 쓴다★
          sparksRef.current = appendObserved(
            sparksRef.current,
            selectedExchange,
            rows.map(r => ({ symbol: r.symbol, price: r.last })),
          );
          const sparks = sparksRef.current;
          setSymbols(prev => {
            // ★목록은 ⟪이번에 온 종목⟫ 그대로다★ 못 온 종목을 남기면 그 값은
            //  ⟪앞 거래소 것⟫ 이다(`if (!t) return s` 가 그걸 하고 있었다).
            const favs = new Set(prev.filter(s => s.favorited).map(s => s.symbol));
            return rows.map(r => toFuturesTicker(r, sparks, favs.has(r.symbol)));
          });
          setSelectedSymbol(prev => {
            const hit = rows.find(r => r.symbol === prev.symbol) ?? rows[0];
            return toFuturesTicker(hit, sparks, hit.symbol === prev.symbol ? !!prev.favorited : false);
          });
          setTickerState("ready");
          setTickerNote("");
        } else {
          // ★앞 거래소의 값을 ⟪이 거래소의 값⟫ 으로 보여 주지 않는다★
          setSymbols([]);
          setSelectedSymbol(DEFAULT_FUTURES_TICKER);
          setTickerState("failed");
          setTickerNote(futuresQuoteNote(selectedExchange, parsed.reason));
        }
        // ★포지션 — ⟪못 물어본 회⟫ 를 ⟪0개⟫ 로 바꾸지 않는다★
        const posHttp = accountHttpNote(posRes.status);
        setPositionsAns(posHttp
          ? { known: false, value: null, note: posHttp }
          : parseFuturesPositions(await posRes.json().catch(() => null)));

        // ★계좌 잔고 — 토큰을 싣고, 서버가 ⟪못 얻었다⟫ 고 말한 회는 그 사유를 적는다★
        //  (이 라우트의 어댑터는 키가 0개라 `source:"none"` 이 온다 — 종전에 이
        //   문을 토큰만으로 열었다면 ⟪가짜 5,000 USDT⟫ 가 고객의 잔고로 섰다.)
        const balRes = await authFetch(`/api/futures/balance?exchange=${selectedExchange}`);
        const balHttp = accountHttpNote(balRes.status);
        const balBody = balHttp ? null : await balRes.json().catch(() => null);
        setBalanceAns(balHttp
          ? { known: false, value: null, note: balHttp }
          : parseFuturesBalance(balBody));
        // ★주문 라우트는 ⟪같은⟫ `_get_adapter(exchange)` 를 쓴다★ 읽기가 ⟪키 없음⟫ 으로
        //  막힌 거래소는 쓰기도 반드시 막힌다(백엔드가 그 회에 503 + 같은 사유를 낸다).
        //  ⟪답을 못 얻은 회⟫ 에는 ⟪거래소별 사유⟫ 대신 ⟪로그인 정보가 안 실린다⟫ 를
        //  적는다 — 둘 다 ⟪주문이 접수되지 않는다⟫ 는 같은 사실이다.
        setOrderGate(futuresOrderGate(balHttp, balBody));
      } catch {
        // ★네트워크 자체가 안 된 회도 ⟪침묵⟫ 하지 않는다★ 종전에는 여기서 아무
        //  말도 않고 빈 상태를 남겨, 「포지션 없음」·「-」 이 그대로 보였다.
        setPositionsAns({ known: false, value: null, note: ACCOUNT_FAIL_NOTE });
        setBalanceAns({ known: false, value: null, note: ACCOUNT_FAIL_NOTE });
      }
    };
    // ★앞 거래소에서 내린 판단을 이 거래소에 물려 쓰지 않는다★ 이 거래소의 답을
    //  받기 전까지는 ⟪모른다⟫ 다(네트워크가 끊긴 회는 종전 판단을 그대로 둔다 —
    //  키가 있는지 없는지는 폴링 한 번에 바뀌는 사실이 아니다).
    setOrderGate(ORDER_GATE_DEFAULT);
    fetchData();
    const id = setInterval(fetchData, 5000);
    return () => clearInterval(id);
  }, [selectedExchange]);

  // ★몰래 지키지 않는다★ 고객이 적은 값이 현재가와 다른 회에만 ⟪현재가로⟫ 가 선다.
  const priceReset = limitPriceResetOffer(priceField, selectedSymbol.last);
  const entryPriceNum = parseFloat(price) || selectedSymbol.last;
  // ★0 을 청산가로 적지 않는다★ 진입가를 모르는 회(기본 탭은 시세가 구조적으로 0건이다)
  //  에는 `—` 와 ⟪무엇을 하면 값이 나오는지⟫ 를 이 한 벌이 함께 낸다.
  const liqView = futuresLiquidationView(
    entryPriceNum,
    leverage,
    orderSide === "buy" ? "long" : "short",
    selectedExchange,
    FUTURES_EXCHANGES.find(e => e.id === selectedExchange)?.label,
  );
  const levColor = leverageColor(leverage);

  const handleOrder = useCallback(async () => {
    // ★서버가 ⟪이 거래소에 키가 없다⟫ 고 말한 회에는 헛걸음을 보내지 않는다★
    if (!orderGate.open) {
      setOrderStatus(`❌ ${orderGate.note}`);
      setTimeout(() => setOrderStatus(""), 4000);
      return;
    }
    const amountNum = parseFloat(amount);
    if (!amountNum || amountNum <= 0) {
      setOrderStatus("❌ 수량을 입력하세요");
      return;
    }
    setOrderStatus("⏳ 주문 중...");
    try {
      const res = await fetch(`${API_BASE}/api/futures/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exchange: selectedExchange,
          symbol: selectedSymbol.symbol,
          side: orderSide,
          amount: amountNum,
          price: orderType === "limit" ? parseFloat(price) : null,
          order_type: orderType,
          leverage,
          margin_mode: marginMode,
          take_profit: tp ? parseFloat(tp) : null,
          stop_loss: sl ? parseFloat(sl) : null,
        }),
      });
      const data = await res.json();
      setOrderStatus(res.ok
        ? `✅ ${orderSide === "buy" ? "롱" : "숏"} 주문 완료 (${data.order?.id || data.order_id || "-"})`
        : `❌ ${data.detail || "주문 실패"}`
      );
    } catch {
      setOrderStatus("❌ 네트워크 오류");
    }
    setTimeout(() => setOrderStatus(""), 4000);
  }, [selectedExchange, selectedSymbol, orderSide, orderType, amount, price, leverage, marginMode, tp, sl, orderGate]);

  const toggleFav = (symbol: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSymbols(prev => prev.map(s => s.symbol === symbol ? { ...s, favorited: !s.favorited } : s));
  };

  // ★목록이 ⟪그릴 것⟫ 과 ⟪적을 사유⟫ 를 가른다★ 종전에는 `map` 하나뿐이어서
  //  시세가 0건인 회에 ⟪다 그린 것처럼 보이는 빈 칸⟫ 이 됐다.
  const quoteList = futuresListView(tickerState, symbols, tickerNote);
  const favRows = quoteList.kind === "rows" ? quoteList.rows.filter(s => s.favorited) : [];
  const listView = !filterFav || quoteList.kind === "empty"
    ? quoteList
    : favRows.length > 0
      ? { kind: "rows" as const, rows: favRows }
      : { kind: "empty" as const, reason: FAV_EMPTY_NOTE };
  // ★머리줄·정보바가 적을 글자 한 벌★ 현재가가 값이 아니면 세 칸 모두 `—` 다.
  const headQuote = futuresQuoteView(selectedSymbol);
  // ★차트가 ⟪누구 캔들⟫ 인지 적는다(§178)★ TradingView 가 주지 않는 거래소
  //  (지금은 「탭비트⭐」)의 탭에서는 ★바이비트 캔들★ 이 그려진다 — 그 사실을 화면이
  //  0글자로 두면 고객이 그 캔들을 ⟪이 거래소 캔들⟫ 로 읽는다. 판정·글자는 한 벌
  //  (`futuresChartNote`)이 내고, 제 거래소 캔들인 탭에서는 `''` 라 ★0픽셀★ 이다.
  const chartNote = futuresChartNote(
    selectedExchange,
    FUTURES_EXCHANGES.find(e => e.id === selectedExchange)?.label,
  );
  // ★「마크가」 라는 이름을 ⟪최종가⟫ 에 붙이지 않는다★ 거래소가 마크가를 주는 회
  //  (운영 실측: bybit)에만 그 이름을 쓰고, 안 주는 회(binance·okx)는 라벨 자체가
  //  「최종가」 가 된다 — 레버리지 화면에서 「마크가」 는 ⟪청산까지 남은 거리⟫ 를 읽는
  //  수라, 최종가에 그 이름을 붙이면 고객이 그 거리를 잘못 읽는다.
  const markInfo = futuresMarkView(selectedSymbol);

  // ★그릴 줄은 ⟪답을 얻은 회⟫ 의 것뿐이다★ 못 얻은 회는 0줄 + 사유 한 줄이다.
  const positions = positionsAns?.known ? (positionsAns.value ?? []) : [];
  const positionsNote = positionsEmptyNote(positionsAns);
  const balanceView = futuresBalanceView(balanceAns);

  // 전체 미실현 PnL — ★못 받은 줄의 0 을 더하지 않는다★ 종전 `reduce` 는
  //  ⟪모름⟫ 을 0 으로 더해 ⟪일부만 아는 회⟫ 를 ⟪전부 아는 수⟫ 처럼 적었다.
  const pnlTotal = positionsPnlTotalView(positions);

  return (
    <div className="flex flex-col h-full bg-[#0a0a14] text-[#e8e8f0] overflow-hidden" style={{ fontSize: 11 }}>

      {/* ⚠️ 경고 배너 */}
      <div className="bg-[#1a0505] border-b border-[#7c3aed]/30 px-3 py-1 flex items-center gap-2 flex-shrink-0 h-7">
        <span className="text-yellow-400 font-bold text-[10px]">⚠️</span>
        <span className="text-[#a78bfa] text-[9px] font-bold">
          선물거래는 원금 손실을 초과하는 손실이 발생할 수 있습니다. 고위험 투자임을 인지하세요.
        </span>
        {positions.length > 0 && (
          <>
            <div className="flex-1" />
            <span className="text-[9px] text-[#666688]">미실현 손익:</span>
            {/* 머리줄과 ★같은 한 벌★ 을 쓴다 — 두 자리가 다른 수를 적으면 그것이 거짓말이다 */}
            <span className="flex items-center gap-1" title={pnlTotal.title}>
              <span className={`text-[9px] font-bold font-mono ${
                !pnlTotal.known ? "text-[#666688]" : pnlTotal.positive ? "text-[#ef4444]" : "text-[#3b82f6]"
              }`} style={{ fontVariantNumeric: "tabular-nums" }}>
                {pnlTotal.text}
              </span>
              {pnlTotal.partialText && (
                <span className="text-[9px] font-bold text-[#f59e0b]">· {pnlTotal.partialText}</span>
              )}
            </span>
          </>
        )}
      </div>

      {/* ── 상단: 거래소 탭 + 코인 요약 ───────────────────────────────── */}
      <div className="flex items-center border-b border-[#1e1e3a] bg-[#0d0d1e] flex-shrink-0 h-8">
        {FUTURES_EXCHANGES.map(ex => (
          <button key={ex.id} onClick={() => {
              if (ex.id === selectedExchange) return;
              // ★비우고 바꾼다★ 비우지 않으면 응답이 오기 전까지(그리고 시세가
              //  0건인 거래소에서는 ⟪영원히⟫) 앞 거래소의 값이 이 탭의 값으로 보인다.
              setSymbols([]);
              setSelectedSymbol(DEFAULT_FUTURES_TICKER);
              setPositionsAns(null);
              setBalanceAns(null);
              setTickerState("loading");
              setTickerNote("");
              setSelectedExchange(ex.id);
            }}
            className={`px-3 h-full text-[10px] font-bold transition-all flex-shrink-0 border-r border-[#1e1e3a] ${
              selectedExchange === ex.id
                ? "border-b-2 border-b-[#7c3aed] bg-[#150d28]"
                : "text-[#666688] hover:text-[#e8e8f0]"
            }`}
            style={selectedExchange === ex.id ? { color: ex.color } : {}}>
            {ex.label}
          </button>
        ))}
        <div className="flex-1 px-3 flex items-center gap-3">
          <span className="font-bold text-[#e8e8f0]">{selectedSymbol.display}</span>
          <span className="font-bold font-mono text-[#a78bfa] text-[12px]" style={{ fontVariantNumeric: "tabular-nums" }}>
            {headQuote.priceText}
          </span>
          <span className={`text-[10px] font-bold font-mono ${
              headQuote.changeUp === null ? "text-[#666688]" : headQuote.changeUp ? "text-[#ef4444]" : "text-[#3b82f6]"
            }`}
            style={{ fontVariantNumeric: "tabular-nums" }}>
            {headQuote.changeText}
          </span>
          <span className={`text-[9px] font-mono ${
              headQuote.fundingUp === null ? "text-[#666688]" : headQuote.fundingUp ? "text-[#10b981]" : "text-[#ef4444]"
            }`}
            style={{ fontVariantNumeric: "tabular-nums" }}>
            펀딩비 {headQuote.fundingText}
          </span>
        </div>
        <div className="px-3 flex items-center gap-2 text-[9px]">
          <span className="text-[#666688]">레버리지</span>
          <span className="font-bold font-mono" style={{ color: levColor, fontVariantNumeric: "tabular-nums" }}>{leverage}x</span>
        </div>
      </div>

      {/* ── 메인 3분할 25/50/25 ──────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden min-h-0">

        {/* ── LEFT 25%: 종목 목록 ─────────────────────────────────────── */}
        <div className="flex flex-col border-r border-[#1e1e3a] overflow-hidden" style={{ width: "25%" }}>
          <div className="flex items-center gap-1 px-2 py-1 bg-[#0d0d1e] border-b border-[#1e1e3a] flex-shrink-0">
            <button onClick={() => setFilterFav(f => !f)}
              className={`text-[9px] px-1.5 py-0.5 rounded transition-colors ${
                filterFav ? "bg-[#7c3aed]/20 text-[#a78bfa]" : "text-[#666688] hover:text-[#a78bfa]"
              }`}>
              ★ 즐겨찾기
            </button>
            <div className="flex-1" />
            <span className="text-[8px] text-[#666688]">펀딩비</span>
          </div>

          <div className="flex-1 overflow-y-auto">
            {listView.kind === "empty" && (
              <div className="px-2 py-3 text-[9px] leading-relaxed text-[#999abb]">{listView.reason}</div>
            )}
            {listView.kind === "rows" && listView.rows.map(sym => (
              <div key={sym.symbol} onClick={() => {
                  setSelectedSymbol(sym);
                  // ★종목을 바꾸면 주인이 화면으로 돌아간다★ 다른 코인의 가격은
                  //  남길 값이 아니다(`lib/limitPriceField` 머리말과 같은 규칙).
                  setPriceField(autoLimitPrice(sym.last, FUTURES_PRICE_FORMAT));
                }}
                className={`px-2 py-1.5 cursor-pointer border-b border-[#12121e] hover:bg-[#161628] transition-colors ${
                  selectedSymbol.symbol === sym.symbol ? "bg-[#150d28] border-l-2 border-l-[#7c3aed]" : ""
                }`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <button onClick={e => toggleFav(sym.symbol, e)}
                      className={`text-[9px] leading-none ${sym.favorited ? "text-[#7c3aed]" : "text-[#333355] hover:text-[#7c3aed]"}`}>
                      ★
                    </button>
                    <span className="font-bold text-[10px] text-[#e8e8f0]">{sym.display}</span>
                  </div>
                  <span className={`text-[9px] font-mono ${sym.fundingRate >= 0 ? "text-[#10b981]" : "text-[#ef4444]"}`}
                    style={{ fontVariantNumeric: "tabular-nums" }}>
                    {sym.fundingRate >= 0 ? "+" : ""}{sym.fundingRate.toFixed(4)}%
                  </span>
                </div>
                <div className="flex items-center justify-between mt-0.5">
                  <div>
                    <span className={`text-[9px] font-bold font-mono ${sym.change >= 0 ? "text-[#ef4444]" : "text-[#3b82f6]"}`}
                      style={{ fontVariantNumeric: "tabular-nums" }}>
                      {sym.change >= 0 ? "▲" : "▼"}{Math.abs(sym.change).toFixed(2)}%
                    </span>
                  </div>
                  {sym.sparkline && <SparkLine data={sym.sparkline} up={sym.change >= 0} />}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── CENTER 50%: 차트 + 주문패널 ────────────────────────────── */}
        <div className="flex flex-col overflow-hidden min-w-0" style={{ width: "50%" }}>

          {/* ★이 차트의 캔들이 누구 것인지★ — 제 거래소 캔들인 탭에서는 0픽셀이다 */}
          {chartNote && (
            <div className="flex-shrink-0 px-3 py-1 bg-[#1a1408] border-b border-[#f59e0b]/40 text-[9px] text-[#f59e0b] leading-snug">
              ⚠ {chartNote}
            </div>
          )}

          {/* TradingView 차트 위젯 */}
          <div className="flex-1 bg-[#0a0a14] overflow-hidden relative min-h-0">
            <TradingViewChart
              exchange={selectedExchange}
              symbol={selectedSymbol.symbol}
              interval="1"
              height={280}
            />
          </div>

          {/* 하단 정보바 */}
          <div className="flex-shrink-0 flex gap-4 px-3 py-1 bg-[#0d0d1e] border-t border-[#1e1e3a] flex-wrap">
            {[
              { label: "펀딩비", value: headQuote.fundingText, title: "",
                cls: headQuote.fundingUp === null ? "text-[#999abb]" : headQuote.fundingUp ? "text-[#10b981]" : "text-[#ef4444]" },
              { label: markInfo.label, value: markInfo.value, title: markInfo.note,
                cls: markInfo.marked ? "text-[#e8e8f0]" : "text-[#999abb]" },
              // ★지어낸 수를 없앴다(§178)★ 종전 값은 현재가에 ⟪어디서도 받은 적 없는 상수⟫
              //  를 곱한 수였다. 이제는 ★거래소가 준 회에만★ 적는다(안 주면 그대로 `—`).
              { label: "인덱스가", value: futuresPriceText(selectedSymbol.indexPrice), title: "", cls: "text-[#999abb]" },
              { label: "미결제약정", value: UNKNOWN_TEXT, title: "", cls: "text-[#999abb]" },
            ].map(info => (
              <div key={info.label} className="text-[9px]" title={info.title || undefined}>
                <span className="text-[#666688]">{info.label}{info.title ? " ⓘ" : ""} </span>
                <span className={`font-mono font-bold ${info.cls}`} style={{ fontVariantNumeric: "tabular-nums" }}>{info.value}</span>
              </div>
            ))}
          </div>

          {/* 주문 패널 (center bottom) */}
          <div className="flex-shrink-0 border-t border-[#1e1e3a] bg-[#0d0d1e] p-2">
            {/* 롱/숏 + 마진모드 */}
            <div className="flex gap-1 mb-2">
              <button onClick={() => setOrderSide("buy")}
                className={`flex-1 py-1.5 rounded text-[10px] font-bold transition-all ${
                  orderSide === "buy"
                    ? "bg-[#ef4444] text-white shadow-lg shadow-red-900/30"
                    : "bg-[#12121e] text-[#ef4444] border border-[#ef4444]/40 hover:bg-[#ef4444]/10"
                }`}>
                롱 ▲
              </button>
              <button onClick={() => setOrderSide("sell")}
                className={`flex-1 py-1.5 rounded text-[10px] font-bold transition-all ${
                  orderSide === "sell"
                    ? "bg-[#3b82f6] text-white shadow-lg shadow-blue-900/30"
                    : "bg-[#12121e] text-[#3b82f6] border border-[#3b82f6]/40 hover:bg-[#3b82f6]/10"
                }`}>
                숏 ▼
              </button>
              <div className="flex bg-[#12121e] border border-[#1e1e3a] rounded overflow-hidden ml-1">
                {(["cross", "isolated"] as const).map(mode => (
                  <button key={mode} onClick={() => setMarginMode(mode)}
                    className={`px-2 py-1 text-[9px] transition-colors ${
                      marginMode === mode ? "bg-[#7c3aed]/30 text-[#a78bfa] font-bold" : "text-[#666688] hover:text-[#e8e8f0]"
                    }`}>
                    {mode === "cross" ? "교차" : "격리"}
                  </button>
                ))}
              </div>
            </div>

            {/* 레버리지 슬라이더 */}
            <div className="mb-2 px-1">
              <div className="flex justify-between mb-0.5">
                <span className="text-[9px] text-[#666688]">레버리지</span>
                <span className="text-[11px] font-bold font-mono" style={{ color: levColor, fontVariantNumeric: "tabular-nums" }}>
                  {leverage}x
                </span>
              </div>
              <input type="range" min={1} max={100} value={leverage}
                onChange={e => setLeverage(Number(e.target.value))}
                className="w-full h-1.5 rounded appearance-none cursor-pointer"
                style={{
                  accentColor: levColor,
                  background: `linear-gradient(to right, ${levColor} ${leverage}%, #1e1e3a ${leverage}%)`,
                }} />
              <div className="flex justify-between text-[8px] text-[#444466] mt-0.5">
                <span>1x</span><span>25x</span><span>50x</span><span>100x</span>
              </div>
              {leverage >= 20 && (
                <div className="text-[9px] text-[#ef4444] mt-0.5 font-bold">⚠️ 고위험 레버리지</div>
              )}
            </div>

            {/* 주문 유형 + 가격/수량 */}
            <div className="grid grid-cols-2 gap-2 mb-2">
              <div>
                <div className="flex gap-1 mb-1">
                  {(["limit", "market"] as const).map(t => (
                    <button key={t} onClick={() => setOrderType(t)}
                      className={`flex-1 py-0.5 rounded text-[9px] transition-colors ${
                        orderType === t ? "bg-[#7c3aed]/40 text-[#a78bfa] font-bold" : "text-[#666688] hover:text-[#e8e8f0]"
                      }`}>
                      {t === "limit" ? "지정가" : "시장가"}
                    </button>
                  ))}
                  {orderType === "limit" && priceReset.show && (
                    <button type="button"
                      onClick={() => setPriceField(autoLimitPrice(selectedSymbol.last, FUTURES_PRICE_FORMAT))}
                      className="flex-shrink-0 px-1 rounded border border-[#f59e0b]/40 text-[8px] text-[#f59e0b] hover:bg-[#f59e0b]/10 transition-colors">
                      {priceReset.label}
                    </button>
                  )}
                </div>
                {orderType === "limit" ? (
                  <input type="number" value={price} onChange={e => setPriceField(customerLimitPrice(e.target.value))}
                    className="w-full bg-[#12121e] border border-[#1e1e3a] rounded px-2 py-1 text-[10px] font-mono text-[#e8e8f0] focus:border-[#7c3aed] outline-none"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                    placeholder="가격 (USDT)" />
                ) : (
                  <div className="px-2 py-1 bg-[#12121e] border border-[#1e1e3a] rounded text-[9px] text-[#666688]">시장가</div>
                )}
              </div>
              <div>
                <div className="text-[9px] text-[#666688] mb-1">수량</div>
                <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
                  className="w-full bg-[#12121e] border border-[#1e1e3a] rounded px-2 py-1 text-[10px] font-mono text-[#e8e8f0] focus:border-[#7c3aed] outline-none"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                  placeholder="0.000" />
              </div>
            </div>

            {/* TP/SL */}
            <div className="grid grid-cols-2 gap-1 mb-2">
              <div>
                <div className="text-[9px] text-[#10b981] mb-0.5">TP (익절)</div>
                <input type="number" value={tp} onChange={e => setTp(e.target.value)}
                  className="w-full bg-[#12121e] border border-[#10b981]/30 rounded px-2 py-1 text-[9px] font-mono text-[#e8e8f0] focus:border-[#10b981] outline-none"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                  placeholder="0.00" />
              </div>
              <div>
                <div className="text-[9px] text-[#ef4444] mb-0.5">SL (손절)</div>
                <input type="number" value={sl} onChange={e => setSl(e.target.value)}
                  className="w-full bg-[#12121e] border border-[#ef4444]/30 rounded px-2 py-1 text-[9px] font-mono text-[#e8e8f0] focus:border-[#ef4444] outline-none"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                  placeholder="0.00" />
              </div>
            </div>

            {/* 주문 버튼 — ★닫힌 회에는 ⟪왜 못 내는지⟫ 를 누르기 전에 적는다★ */}
            {!orderGate.open && (
              <div className="mb-1 text-[9px] leading-snug px-2 py-1 rounded bg-[#1a1020] border border-[#f59e0b]/40 text-[#f59e0b]">
                {orderGate.note}
              </div>
            )}
            <button onClick={handleOrder} disabled={!orderGate.open}
              className={`w-full py-2 rounded font-bold text-[11px] transition-all ${
                !orderGate.open
                  ? "bg-[#1e1e3a] text-[#666688] cursor-not-allowed"
                  : orderSide === "buy"
                    ? "bg-[#ef4444] hover:bg-[#dc2626] text-white shadow-lg shadow-red-900/20 active:scale-95"
                    : "bg-[#3b82f6] hover:bg-[#2563eb] text-white shadow-lg shadow-blue-900/20 active:scale-95"
              }`}>
              {orderSide === "buy" ? "롱 ▲ 주문" : "숏 ▼ 주문"}
            </button>

            {orderStatus && (
              <div className="mt-1 text-[9px] text-center py-0.5 rounded bg-[#12121e] border border-[#1e1e3a] text-[#999abb]">
                {orderStatus}
              </div>
            )}
          </div>
        </div>

        {/* ── RIGHT 25%: 포지션 + 청산가 ──────────────────────────────── */}
        <div className="flex flex-col border-l border-[#1e1e3a] overflow-hidden" style={{ width: "25%" }}>

          {/* 예상 청산가 카드 (상단 고정) */}
          <div className="flex-shrink-0 p-2 bg-[#150d28] border-b border-[#7c3aed]/30">
            <div className="text-[9px] text-[#a78bfa] font-bold mb-1" title={LIQ_ESTIMATE_TITLE}>예상 청산가</div>
            <div className={`text-[18px] font-bold font-mono ${liqView.known ? "text-[#f59e0b]" : "text-[#666688]"}`}
              style={{ fontVariantNumeric: "tabular-nums" }}>
              {liqView.text}
            </div>
            {liqView.note && (
              <div className="text-[9px] leading-snug text-[#f59e0b] mt-0.5">{liqView.note}</div>
            )}
            <div className="text-[9px] text-[#666688] mt-0.5 font-mono" style={{ fontVariantNumeric: "tabular-nums" }}>
              레버리지 {leverage}x · {marginMode === "cross" ? "교차" : "격리"}
            </div>
            {liqView.known && (
              <div className="text-[9px] leading-snug text-[#666688] mt-0.5">{LIQ_ESTIMATE_NOTE}</div>
            )}
          </div>

          {/* 포지션 현황 헤더 */}
          <div className="flex items-center justify-between px-2 py-1 bg-[#0d0d1e] border-b border-[#1e1e3a] flex-shrink-0">
            <span className="text-[9px] text-[#666688] font-bold">포지션 현황</span>
            {/* 합계 — ⟪센 줄의 합⟫ 과 ⟪못 센 줄 수⟫ 를 같은 자리에 적는다 */}
            <span className="flex items-center gap-1 flex-wrap justify-end" title={pnlTotal.title}>
              <span className={`text-[9px] font-bold font-mono ${
                !pnlTotal.known ? "text-[#666688]" : pnlTotal.positive ? "text-[#ef4444]" : "text-[#3b82f6]"
              }`} style={{ fontVariantNumeric: "tabular-nums" }}>
                {pnlTotal.text}
              </span>
              {pnlTotal.partialText && (
                <span className="text-[9px] font-bold text-[#f59e0b]">· {pnlTotal.partialText}</span>
              )}
            </span>
          </div>

          {/* 포지션 목록 */}
          <div className="flex-1 overflow-y-auto">
            {positions.length === 0 ? (
              <div className="flex items-center justify-center h-16 px-2 text-[10px] text-[#666688] text-center leading-relaxed">
                {positionsNote}
              </div>
            ) : (
              positions.map((pos, i) => {
                const posPnl = positionPnlView(pos.unrealizedPnl);
                const pnlColor = !posPnl.known ? "#666688" : posPnl.positive ? "#ef4444" : "#3b82f6";
                const posLiq = positionLiquidationView(pos.liquidationPrice, pos.markPrice, pos.marginMode);
                const posMargin = positionMarginModeView(pos.marginMode);
                const posLev = positionLeverageText(pos.leverage);
                const posEntry = positionPriceText(pos.entryPrice);
                const posMark = positionPriceText(pos.markPrice);
                return (
                  <div key={i} className="px-2 py-2 border-b border-[#12121e]">
                    {/* 헤더 */}
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-bold text-[10px]">{pos.symbol.split("/")[0]}-USDT</span>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                        pos.side === "long" ? "bg-[#ef4444]/20 text-[#ef4444]" : "bg-[#3b82f6]/20 text-[#3b82f6]"
                      }`}>
                        {pos.side === "long" ? "롱 ▲" : "숏 ▼"}
                      </span>
                    </div>

                    {/* 레버리지 배지 — ★거래소가 안 준 회에 「0x · 격리」 라고 적지 않는다★ */}
                    <div className="flex items-center gap-1 mb-1.5 flex-wrap">
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                        posLev === UNKNOWN_TEXT ? "bg-[#1e1e3a] text-[#666688]" : "bg-[#7c3aed]/20 text-[#a78bfa]"
                      }`} title={POSITION_LEVERAGE_TITLE}>
                        {posLev}
                      </span>
                      <span className={`text-[9px] ${posMargin.known ? "text-[#666688]" : "text-[#f59e0b]"}`}
                        title={posMargin.title}>
                        {posMargin.text}
                      </span>
                    </div>

                    {/* 미실현 손익 (크게) */}
                    <div className="mb-1.5 p-1.5 rounded bg-[#12121e] border border-[#1e1e3a]">
                      <div className="text-[8px] text-[#666688]" title={POSITION_PNL_TITLE}>미실현 손익</div>
                      <div className="font-bold font-mono text-[14px]" style={{ color: pnlColor, fontVariantNumeric: "tabular-nums" }}>
                        {posPnl.text}
                      </div>
                      {posPnl.note && (
                        <div className="text-[8px] leading-snug text-[#f59e0b] mt-0.5">{posPnl.note}</div>
                      )}
                    </div>

                    {/* 상세 정보 */}
                    <div className="grid grid-cols-2 gap-x-1 text-[9px] mb-1.5">
                      <span className="text-[#666688]" title={POSITION_PRICE_TITLE}>진입가</span>
                      <span className={`font-mono text-right ${posEntry === UNKNOWN_TEXT ? "text-[#666688]" : ""}`}
                        style={{ fontVariantNumeric: "tabular-nums" }}>{posEntry}</span>
                      <span className="text-[#666688]" title={POSITION_PRICE_TITLE}>마크가</span>
                      <span className={`font-mono text-right ${posMark === UNKNOWN_TEXT ? "text-[#666688]" : ""}`}
                        style={{ fontVariantNumeric: "tabular-nums" }}>{posMark}</span>
                      <span className="text-[#666688]" title={POSITION_LIQ_TITLE}>청산가</span>
                      <span className={`font-mono text-right font-bold ${posLiq.known ? "text-[#f59e0b]" : "text-[#666688]"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
                        {posLiq.priceText}
                      </span>
                      <span className="text-[#666688]">청산까지</span>
                      <span className={`font-mono text-right ${posLiq.known ? "text-[#10b981]" : "text-[#666688]"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
                        {posLiq.distText}
                      </span>
                    </div>

                    {posLiq.note && (
                      <div className="text-[9px] leading-snug text-[#f59e0b] mb-1.5">{posLiq.note}</div>
                    )}

                    {/* 청산 버튼 — ★닫힌 회에는 ⟪왜 못 내리는지⟫ 를 누르기 전에 적는다★
                        종전에는 응답을 0번 읽고 ⟪무조건⟫ 이 줄을 목록에서 빼, 포지션이
                        거래소에 그대로 열려 있는데도 고객이 ⟪청산됐다⟫ 고 읽었다(§178). */}
                    {!closeGate.open && (
                      <div className="mb-1 text-[9px] leading-snug px-1.5 py-1 rounded bg-[#1a1020] border border-[#f59e0b]/40 text-[#f59e0b]">
                        {closeGate.note}
                      </div>
                    )}
                    <button
                      disabled={!closeGate.open}
                      onClick={async () => {
                        // ★열린 회에만 부른다★ 닫힌 회에는 버튼이 `disabled` 다.
                        let closed = false;
                        try {
                          const res = await fetch(`${API_BASE}/api/futures/position/${encodeURIComponent(pos.symbol)}?exchange=${selectedExchange}&side=${pos.side}`, { method: "DELETE" });
                          closed = res.ok;
                        } catch { closed = false; }
                        // ★서버가 ⟪내렸다⟫ 고 답한 회에만 줄을 뺀다★ 그 밖의 회는
                        //   다음 폴링(5초)이 거래소의 실제 포지션을 다시 그린다.
                        if (!closed) return;
                        setPositionsAns(prev => prev && prev.known && prev.value
                          ? { ...prev, value: prev.value.filter((_, idx) => idx !== i) }
                          : prev);
                      }}
                      className={`w-full text-[9px] py-1 rounded border transition-colors font-bold ${
                        !closeGate.open
                          ? "border-[#1e1e3a] text-[#666688] cursor-not-allowed"
                          : "border-[#ef4444]/50 text-[#ef4444] hover:bg-[#ef4444]/10"
                      }`}>
                      포지션 청산
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* 계좌 요약 */}
          <div className="flex-shrink-0 border-t border-[#1e1e3a] bg-[#0d0d1e] p-2">
            <div className="text-[9px] text-[#666688] font-bold mb-1">계좌 요약</div>
            {balanceView.known ? (
              <div className="grid grid-cols-2 gap-x-2 text-[9px]">
                <span className="text-[#666688]">잔고</span>
                <span className="font-mono text-right text-[#e8e8f0]" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {balanceView.totalText} USDT
                </span>
                <span className="text-[#666688]">사용중</span>
                <span className="font-mono text-right text-[#f59e0b]" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {balanceView.usedText} USDT
                </span>
                <span className="text-[#666688]">가용</span>
                <span className="font-mono text-right text-[#10b981]" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {balanceView.freeText} USDT
                </span>
              </div>
            ) : (
              /* ★수가 없으면 수 칸을 그리지 않는다★ 「- USDT」 셋은 ⟪0원⟫ 으로 읽힌다. */
              <div className="text-[9px] text-[#666688] leading-relaxed">{balanceView.note}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
