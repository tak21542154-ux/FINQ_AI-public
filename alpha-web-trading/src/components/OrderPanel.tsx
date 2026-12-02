import { useState, useEffect } from "react";
import { BRIDGE_URL } from "@/lib/config";
import { orderResetAction, ORDER_RESET_CLEARED } from "@/lib/orderInputReset";
import {
  ORDER_SYMBOL_LABEL,
  orderSymbolFieldView,
} from "@/lib/orderSymbolField";
import { authFetch, loadTokens } from "@/lib/auth";
import {
  bridgeOrderAccepted,
  bridgeOrderAcceptedText,
  bridgeOrderFailText,
  bridgeOrderNetworkText,
  type BridgeOrderBody,
  type BridgeOrderKind,
} from "@/lib/bridgeOrderResultText";
import {
  manualOrderTypeChoice,
  manualOrderTypeFallback,
  manualOrderTypeNote,
  type ManualOrderType,
} from "@/lib/manualOrderTypeGate";
import {
  SCHEDULED_STRATEGY_LIST_PATH,
  STRATEGY_ENTRY_CONDITION_LABEL,
  STRATEGY_EXIT_GATE_LABEL,
  STRATEGY_ENTRY_SIZE_LABEL,
  STRATEGY_EXPIRES_LABEL,
  STRATEGY_NOTICE_MARK,
  scheduledStrategyListView,
  strategyAddAction,
  strategyConfigAction,
  strategyToggleAction,
} from "@/lib/scheduledStrategyList";

/**
 * ★전략을 ⟪바꾸는⟫ 자리가 이 화면에 0건이다★ 중지·시작(`POST …/{id}/pause`·`/resume`)과
 * 설정·등록은 ⟪실자금이 걸린 소유자 판단⟫ 이라 이 조각이 열지 않는다. 그 자리가
 * 생기는 날 이 값을 참으로 바꾸면 단추 셋이 ★종전 모양 그대로★ 돌아온다.
 */
const STRATEGY_CONTROL_WIRED = false;

/**
 * ★⟪종목코드⟫ 칸이 ⟪고른 종목을 바꾸는 자리⟫ 에 닿아 있는가★ 지금은 거짓이다 —
 * 이 화면에서 고른 종목은 부모(`App.tsx`)의 `currentCode` 이고, 그것을 바꾸는 길은
 * 화면 맨 위 「종목 검색」 과 종목 클릭뿐이다. 이 칸에서도 바꿀 수 있게 할 것인가는
 * ⟪실자금이 걸린 소유자 판단⟫ 이라 이 조각이 열지 않는다. 그 자리가 생기는 날
 * ★이 한 칸만 참★ 으로 바꾸면 칸이 종전처럼 고칠 수 있게 돌아온다.
 */
const ORDER_SYMBOL_INPUT_WIRED = false;

/**
 * ★결과 한 줄은 ⟪한 벌⟫ 이 낸다★ [매수]·[매도] 가 같은 브리지 갈래를 쓰므로 판정도
 * 글자도 한 자리에서 낸다 — 갈라지면 화면이 또 거짓을 말한다(형제 한 벌들과 같은 꼴).
 * ★주문 요청은 이 함수에 0건이다★ 이미 받은 응답만 읽는다.
 */
async function orderResultLine(
  kind: BridgeOrderKind,
  res: Response,
  code: string,
  qty: number,
  price: number,
): Promise<string> {
  // 본문이 JSON 이 아닌 회(브릿지가 평문 오류를 내는 회)에 터지지 않는다.
  const body = (await res.json().catch(() => null)) as BridgeOrderBody | null;
  return bridgeOrderAccepted(res.ok, body)
    ? bridgeOrderAcceptedText({ kind, code, qty, price })
    : bridgeOrderFailText({ kind, httpStatus: res.status, body });
}

interface OrderPanelProps {
  code?: string;
  currentPrice?: number;
  onPriceSet?: (price: number) => void;
}

export default function OrderPanel({ code = "005930", currentPrice = 0 }: OrderPanelProps) {
  const [activeTab, setActiveTab] = useState<"normal" | "strategy">("normal");
  // ★막힌 유형이 상태에 남지 않게 한 벌이 고른다★ 브리지에 주문유형이 실리지 않는
  //  동안 「시장가」 는 ⟪지정가로 접수되는 선택⟫ 이라 고를 수 없다(`manualOrderTypeGate`).
  const [orderType, setOrderType] = useState<ManualOrderType>(manualOrderTypeFallback("limit"));
  const [qty, setQty] = useState("10");
  const [price, setPrice] = useState(currentPrice ? currentPrice.toLocaleString("ko-KR") : "0");
  const [stockName, setStockName] = useState<string>("");
  const [deposit, setDeposit] = useState<string>("-");
  const [orderable, setOrderable] = useState<string>("-");
  // 「전략」 탭 — 서버가 준 ⟪내 시스템 트레이딩 전략⟫ 날값. 손박음 목록 0건.
  const [strategyRaw, setStrategyRaw] = useState<unknown>(null);
  const [strategyLoading, setStrategyLoading] = useState(false);
  const [strategyFailed, setStrategyFailed] = useState(false);
  // ★`isTokenValid` 가 아니라 ⟪토큰을 쥐고 있는가⟫ 로 센다★ — access 가 만료 직전이어도
  // `authFetch` 가 refresh 로 되살린다. 되살리기까지 실패하면 그 401 을 받아 여기서 끈다.
  const [loggedIn, setLoggedIn] = useState<boolean>(() => loadTokens() !== null);

  // bridge에서 종목명 조회
  useEffect(() => {
    if (!code) return;
    fetch(`${BRIDGE_URL}/quote?code=${code}`)
      .then(r => r.json())
      .then(d => { if (d.ok && d.name) setStockName(d.name); })
      .catch(() => {});
  }, [code]);

  // bridge에서 예수금/주문가능금액 조회
  useEffect(() => {
    fetch(`${BRIDGE_URL}/balance`)
      .then(r => r.json())
      .then(d => {
        if (d.ok && d.deposit != null) {
          setDeposit(Number(d.deposit).toLocaleString("ko-KR"));
          const available = d.orderable ?? d.deposit;
          setOrderable(Number(available).toLocaleString("ko-KR"));
        }
      })
      .catch(() => {});
  }, []);

  // 호가 클릭 시 가격 자동 입력
  useEffect(() => {
    if (currentPrice && currentPrice > 0) {
      setPrice(currentPrice.toLocaleString("ko-KR"));
    }
  }, [currentPrice]);

  // 「전략」 탭을 펼친 회에만 ⟪내 전략 목록⟫ 을 받아 온다 — 안 보는 탭에 조회를 걸지 않는다.
  useEffect(() => {
    if (activeTab !== "strategy") return;
    const tokens = loadTokens();
    if (!tokens) {
      setLoggedIn(false);
      return;
    }
    let alive = true;
    setLoggedIn(true);
    setStrategyLoading(true);
    setStrategyFailed(false);
    authFetch(SCHEDULED_STRATEGY_LIST_PATH)
      .then(async (res) => {
        if (!alive) return;
        // refresh 까지 실패한 401 — ⟪못 받아 왔다⟫ 가 아니라 ⟪로그인이 필요하다⟫ 다.
        if (res.status === 401 || res.status === 403) {
          setLoggedIn(false);
          setStrategyRaw(null);
          return;
        }
        if (!res.ok) {
          setStrategyFailed(true);
          setStrategyRaw(null);
          return;
        }
        const data = await res.json().catch(() => null);
        if (!alive) return;
        if (data === null) {
          setStrategyFailed(true);
          setStrategyRaw(null);
          return;
        }
        setStrategyRaw(data);
      })
      .catch(() => {
        if (alive) {
          setStrategyFailed(true);
          setStrategyRaw(null);
        }
      })
      .finally(() => {
        if (alive) setStrategyLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [activeTab]);

  const resetAction = orderResetAction(qty, price);
  const orderTypeNote = manualOrderTypeNote();
  const symbolField = orderSymbolFieldView(code, ORDER_SYMBOL_INPUT_WIRED);
  const strategyView = scheduledStrategyListView({
    loggedIn,
    loading: strategyLoading,
    failed: strategyFailed,
    raw: strategyRaw,
  });
  const addAction = strategyAddAction(STRATEGY_CONTROL_WIRED);

  const tabs = [
    { key: "normal", label: "일반주문" },
    { key: "strategy", label: "전략" },
  ];

  return (
    <div className="panel h-full flex flex-col">
      {/* Tabs */}
      <div className="flex border-b border-[#2a2a4a]">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as "normal" | "strategy")}
            className={`flex-1 py-1.5 text-[11px] font-bold transition-all ${
              activeTab === tab.key ? "tab-active" : "tab-inactive hover:text-[#e8e8f0]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "normal" ? (
        <div className="flex-1 p-2 flex flex-col gap-2 overflow-y-auto">
          {/* Stock Code */}
          <div>
            <label className="text-[10px] text-[#9999bb] block mb-0.5">{ORDER_SYMBOL_LABEL}</label>
            <div className="flex gap-1">
              {/* ★이 칸은 ⟪주문이 나갈 종목⟫ 을 그대로 비춘다★ 종전 원문은
                  `defaultValue="005930"` 만 주고 `value`·`onChange` 가 ★0건★ 이었다 — 그래서
                  고객이 거기 `000660` 을 적어도 [매수] 는 부모가 넘긴 `code`(=`005930`)로
                  나갔고, 화면은 그 어긋남을 한 글자도 적지 않았다(§178).
                  ★보내는 값은 0글자 안 바꿨다★ — 고친 것은 ⟪칸이 그 값을 밝힌다⟫ 만이다. */}
              <input
                type="text"
                value={symbolField.value}
                readOnly={symbolField.readOnly}
                title={symbolField.note || undefined}
                aria-label={symbolField.note || undefined}
                className={`input-dark text-[11px] px-2 py-1 rounded flex-1 font-mono ${symbolField.className}`}
              />
              <div className="bg-[#16213e] border border-[#2a2a4a] rounded px-2 py-1 text-[11px] text-[#e8e8f0] flex-1 truncate">
                {stockName || code}
              </div>
            </div>
          </div>

          {/* Order Type */}
          <div>
            <label className="text-[10px] text-[#9999bb] block mb-0.5">주문유형</label>
            {/* ★고객의 「시장가」 선택이 브리지에 ⟪한 글자도⟫ 안 가고 있었다★ 아래
                [매수]·[매도] 의 본문은 `{code, qty, price}` 뿐이라 브리지가 그 요청을
                기본값 「00」(=지정가)으로 접수한다 — 그러면 ⟪고객이 끈 가격 칸⟫ 의 수로
                지정가 주문이 나가고, 화면은 그 어긋남을 0글자로 두었다(§178).
                ★보내는 본문은 0글자 안 바꿨다★ — 고친 것은 ⟪못 하는 선택을 닫고 사유를
                누르기 전에 적는 것⟫ 만이다(판정·글자·색은 `manualOrderTypeGate` 한 벌). */}
            <div className="grid grid-cols-2 gap-1">
              {(["market", "limit"] as const).map((t) => {
                const choice = manualOrderTypeChoice(t, orderType);
                return (
                  <button
                    key={t}
                    type="button"
                    disabled={!choice.enabled}
                    title={choice.note || undefined}
                    aria-label={choice.note ? `${choice.label} — ${choice.note}` : undefined}
                    onClick={() => setOrderType(t)}
                    className={`py-1 rounded text-[11px] font-bold transition-all ${choice.className}`}
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>
            {/* ★닫힌 선택의 사유를 ⟪누르기 전에⟫ 적는다★ 꺼진 단추의 `title` 만으로는
                마우스를 올려 본 고객에게만 닿는다. 색·틀은 이 앱이 이미 경고에 쓰는 그
                한 벌 그대로다(`CryptoTrading` 의 닫힌 주문 자리 · 새 색 0개).
                열리는 날에는 `''` 라 ★0픽셀★ 이다. */}
            {orderTypeNote && (
              <div className="mt-1 text-[9px] leading-relaxed px-1.5 py-1 rounded bg-[#2a1a0a] border border-[#f59e0b]/40 text-[#f59e0b]">
                ⚠ {orderTypeNote}
              </div>
            )}
          </div>

          {/* Quantity */}
          <div>
            <label className="text-[10px] text-[#9999bb] block mb-0.5">수량</label>
            <div className="flex gap-1">
              <input
                type="text"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="input-dark text-[11px] px-2 py-1 rounded flex-1 font-mono"
              />
              <span className="text-[10px] text-[#9999bb] self-center">주</span>
            </div>
            <div className="flex gap-1 mt-1">
              {["10", "20", "50", "100"].map((v) => (
                <button
                  key={v}
                  onClick={() => setQty(v)}
                  className="flex-1 py-0.5 rounded text-[10px] bg-[#16213e] border border-[#2a2a4a] text-[#9999bb] hover:border-[#e94560] hover:text-white transition-all"
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          {/* Price */}
          <div>
            <label className="text-[10px] text-[#9999bb] block mb-0.5">가격</label>
            <div className="flex gap-1">
              <input
                type="text"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                disabled={orderType === "market"}
                className={`input-dark text-[11px] px-2 py-1 rounded flex-1 font-mono ${
                  orderType === "market" ? "opacity-40 cursor-not-allowed" : ""
                }`}
              />
              <span className="text-[10px] text-[#9999bb] self-center">원</span>
            </div>
            {orderType === "limit" && (
              <div className="text-[10px] text-[#9999bb] mt-0.5">
                추정금액: <span className="text-[#e8e8f0] font-mono">
                  {(parseInt(qty || "0") * parseInt(price.replace(/,/g, "") || "0")).toLocaleString("ko-KR")}원
                </span>
              </div>
            )}
          </div>

          {/* Divider */}
          <div className="border-t border-[#2a2a4a]" />

          {/* Order Buttons */}
          <div className="grid grid-cols-3 gap-1.5">
            <button className="btn-buy py-2 rounded text-xs font-bold transition-all col-span-1" onClick={async () => {
              const p = parseInt(price.replace(/,/g, "") || "0");
              const q = parseInt(qty || "0");
              if (!p || !q) { alert("가격과 수량을 입력하세요"); return; }
              try {
                const r = await fetch(`${BRIDGE_URL}/order/buy`, {
                  method: "POST", headers: {"Content-Type":"application/json"},
                  body: JSON.stringify({code, qty: q, price: p})
                });
                alert(await orderResultLine("buy", r, code, q, p));
              } catch(e) { alert(bridgeOrderNetworkText("buy")); }
            }}>
              매수
            </button>
            <button className="btn-sell py-2 rounded text-xs font-bold transition-all col-span-1" onClick={async () => {
              const p = parseInt(price.replace(/,/g, "") || "0");
              const q = parseInt(qty || "0");
              if (!p || !q) { alert("가격과 수량을 입력하세요"); return; }
              try {
                const r = await fetch(`${BRIDGE_URL}/order/sell`, {
                  method: "POST", headers: {"Content-Type":"application/json"},
                  body: JSON.stringify({code, qty: q, price: p})
                });
                alert(await orderResultLine("sell", r, code, q, p));
              } catch(e) { alert(bridgeOrderNetworkText("sell")); }
            }}>
              매도
            </button>
            <button
              type="button"
              disabled={!resetAction.enabled}
              title={resetAction.note}
              aria-label={resetAction.note}
              onClick={() => { setQty(ORDER_RESET_CLEARED); setPrice(ORDER_RESET_CLEARED); }}
              className={`py-2 rounded text-xs font-bold transition-all col-span-1 ${resetAction.className}`}
            >
              {resetAction.label}
            </button>
          </div>

          {/* Account Info */}
          <div className="bg-[#16213e] rounded border border-[#2a2a4a] p-1.5 mt-auto">
            <div className="grid grid-cols-2 gap-1">
              {[
                { label: "예수금", value: deposit },
                { label: "주문가능", value: orderable },
              ].map(({ label, value }) => (
                <div key={label} className="text-[10px] flex justify-between">
                  <span className="text-[#9999bb]">{label}</span>
                  <span className="text-[#e8e8f0] font-mono">{value}원</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 p-2 flex flex-col gap-2 overflow-y-auto">
          <div className="text-[10px] text-[#9999bb] mb-1">내 시스템 트레이딩 전략</div>
          {strategyView.kind === "note" ? (
            <div className="bg-[#16213e] rounded border border-[#2a2a4a] p-2 text-[10px] text-[#9999bb]">
              {strategyView.note}
            </div>
          ) : (
            strategyView.rows.map((s) => {
              const config = strategyConfigAction(STRATEGY_CONTROL_WIRED);
              const toggle = strategyToggleAction(s.watching, STRATEGY_CONTROL_WIRED);
              return (
                <div key={s.id} className="bg-[#16213e] rounded border border-[#2a2a4a] p-2">
                  <div className="flex items-center justify-between">
                    {/* ★`min-w-0` — 고객이 지은 이름이 ⟪줄어들 수 있게⟫ 둔다★ flex 항목의
                        기본값 `min-width:auto` 는 ⟪가장 긴 토막⟫ 보다 좁아지지 않는다 —
                        공백 없는 라틴 이름이면 이 왼쪽 묶음이 카드보다 넓어져 오른쪽 두
                        단추(「설정」·「감시중단」)를 카드 밖으로 밀어냈다(실측 ★최대 551px
                        밖★ · `_measure_stgnamewrap.cjs`). */}
                    <div className="min-w-0">
                      {/* ★`break-words` — 전략 이름은 ⟪접을 자리가 없을 수 있다⟫★ 이름은
                          100자까지 고객이 손으로 짓는 칸인데(`models.py:137`) 이 줄에는
                          줄바꿈 제어가 0글자였다 — 한글 이름은 음절마다 접혀 종전에도
                          0px 이었고(그래서 이 한 칸을 넣어도 ★한 픽셀도 안 바뀐다★),
                          라틴·숫자·밑줄만으로 지은 이름이 카드 밖으로 나가 ⟪어느 전략
                          인지⟫ 를 읽을 수도, 그 옆 두 단추를 누를 수도 없었다.
                          ★감추는 쪽(`truncate`)을 고르지 않았다(§178)★ 덮으면 넘침은
                          사라지지만 고객은 여전히 제 전략 이름을 못 읽는다. */}
                      <div className="text-[11px] text-[#e8e8f0] font-bold break-words">{s.name}</div>
                      {/* ★서버가 준 상태를 그 말 그대로 적는다★ — 「실행중」 같은 단정 0건. */}
                      <div className={`text-[10px] mt-0.5 ${s.watching ? "text-[#00cc88]" : "text-[#9999bb]"}`}>
                        {s.statusLabel}
                        {/* ★⟪진입 완료⟫ 라 적힌 줄이 정말 산 줄인가★ 엔진은 접수(ack)만
                            된 회에도 행을 진입으로 적고 가격에 ⟪그 시점 현재가를 가정한
                            값⟫ 을 넣는다(`entry_fill_confirmed = False`) — 지정가가 안
                            닿았으면 ★한 주도 안 산★ 상태인데 이 줄은 초록 「진입 완료」
                            하나였다. ★판정·글자를 화면이 짓지 않는다★
                            (`strategyEntryFillHint` · 꼬리말은 PC `entryFillPending.ts`
                            의 그 글자) · 확정된 회·모르는 회는 ★0픽셀★ 이다. */}
                        {s.entryFillHint ? ` ${s.entryFillHint}` : ""}
                        {/* ★⟪청산 완료⟫ 라 적힌 줄이 정말 판 줄인가★ 엔진은 매도
                            주문이 접수(ack)만 된 회에도 행을 청산으로 닫고
                            `exit_fill_price` 에 ⟪그 시점 현재가를 가정한 값⟫ 을
                            넣는다(`exit_fill_confirmed = False`) — 지정가가 안
                            닿았으면 ★한 주도 안 판★ 상태인데 이 줄은 「청산 완료」
                            하나였다. ★판정·글자를 화면이 짓지 않는다★
                            (`strategyExitFillHint` · 꼬리말은 PC·폰
                            `scheduledExitPending.ts` 두 문장의 앞토막) · 확정된
                            회·모르는 회·끝나지 않은 줄은 ★0픽셀★ 이다. */}
                        {s.exitFillHint ? ` ${s.exitFillHint}` : ""}
                        {/* ★끝난 줄은 ⟪왜 끝났는지⟫ 까지 적는다★ — 문장을 화면이
                            지지 않는다(`strategyExitReasonText` · PC 표 그대로) ·
                            사유가 없으면 ★0픽셀★ 이다. */}
                        {s.exitReasonLabel ? ` · ${s.exitReasonLabel}` : ""}
                      </div>
                      {/* ★사유 이름만으로는 ⟪무엇을 해야 하는지⟫ 를 모른다★ PC 세 화면
                          (예약매매 패널·전략 목록·전략 상세)은 이미 "다시 등록해야 한다 ·
                          고객센터 번호" 를 적는데 이 탭에는 사유 이름 하나뿐이었다 —
                          문장을 화면이 짓지 않는다(`strategyExpiredDetailNote` · PC
                          `scheduledExpiredDetailNote` 와 한 글자도 같다) · 그 사유가
                          아니면 ★0픽셀★ 이다. */}
                      {!!s.expiredDetailNote && (
                        <div className="text-[9px] text-[#9999bb] leading-snug mt-0.5">
                          {s.expiredDetailNote}
                        </div>
                      )}
                      {/* ── ⟪이 전략이 언제 끝나는가⟫ — 서버가 조회마다 싣는 유효기간 ──
                          ★왜 필요한가★ 같은 전략을 PC 세 화면(「전략」 목록·전략 상세·
                          예약매매 패널)·폰 카드로 보면 「만료 09/30 15:30 KST」 가 서는데
                          이 탭은 ★0글자★ 였다 — 바로 위 줄이 ⟪왜 끝났는지⟫(「유효기간
                          만료」)를 ⟪끝난 뒤에⟫ 적으면서 ⟪그 날이 오기 전에⟫ 는 한 글자도
                          말하지 않았다.
                          ★판정·꼴을 화면이 짓지 않는다★ `strategyExpiresText` 가
                          ⟪살아 있는 다섯⟫ 에만 글자를 주고(PC `scheduledGroup` 과 같은
                          다섯) 꼴은 `lib/kstStamp` 한 벌 몫이다.
                          ★전폭 한 줄이라 픽셀을 새로 잴 것이 없다★ PC 목록은 반폭 격자
                          칸이라 ⟪원문 폴백⟫ 이 라벨을 쪼갠 적이 있는데(조각 ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊂),
                          이 줄은 PC 예약매매 패널·폰 카드와 같이 ★한 텍스트★ 라 라벨이
                          값과 따로 줄어들 자리가 없다.
                          적을 것이 없으면 ★0픽셀★ 이다. */}
                      {!!s.expiresLabel && (
                        <div className="text-[9px] text-[#9999bb] mt-0.5 leading-snug">
                          {STRATEGY_EXPIRES_LABEL} {s.expiresLabel}
                        </div>
                      )}
                    </div>
                    {/* ★`shrink-0` — 두 단추는 ⟪이름 때문에 줄어들지 않는다⟫★ */}
                    <div className="flex gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={!config.enabled}
                        title={config.note || undefined}
                        aria-label={config.note ? `${config.label} — ${config.note}` : config.label}
                        className={`px-2 py-0.5 rounded text-[10px] transition-all ${config.className}`}
                      >
                        {config.label}
                      </button>
                      <button
                        type="button"
                        disabled={!toggle.enabled}
                        title={toggle.note || undefined}
                        aria-label={toggle.note ? `${toggle.label} — ${toggle.note}` : toggle.label}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${toggle.className}`}
                      >
                        {toggle.label}
                      </button>
                    </div>
                  </div>
                  {/* ── ⟪만료됐는데 보유 중⟫ — 추가 매수는 더 나가지 않는다 ──
                      ★왜 필요한가★ 엔진의 자동 만료 문은 `status == "pending_entry"` 인 회에만
                      열린다(`scheduled_strategy_engine.py:4296`) — ★진입한 전략은 지나도
                      status 가 안 바뀐다★. 그러나 `_expired_blocks_buy`(`:2133`)가
                      진입·차수 추가매수·분할매수 세 자리를 전부 반려보내므로,
                      바로 위 「만료 09/30 15:30 KST」 한 줄은 ⟪지난 시각⟫ 을 업날처럼
                      적고 초록 「분할매수 중」 은 ★억연 나가지 않을 조각★ 을 약속했다.
                      ★판정·문장을 화면이 지지 않는다★ `strategyExpiredHoldingText` 한 벌이
                      ⟪엔진이 마는 그 집합⟫ 에만 글자를 주고, 낱말은 엔진이 제 점검
                      사유에 적는 그 문장·PC 세 화면·폰 네 자리와 ★한 글자도 같다★.
                      적을 것이 없으면 ★0픽셀★ 이다. */}
                  {!!s.expiredHoldingText && (
                    <div className="mt-1 text-[9px] text-[#f59e0b] leading-snug">
                      {s.expiredHoldingText}
                    </div>
                  )}
                  {/* ── ⟪그래서 얼마를 벌었는가⟫ — 끝난 줄의 실현손익 ──
                      ★어느 자리에 놓았는가★ 아래 줄들(진입조건·매도조건·1회 투입…)은
                      ⟪앞으로 어떻게 사고 파는가⟫ 라 ★살아 있는 줄⟫ 의 말이고, 이 줄은
                      ⟪끝난 줄이 무엇을 남겼는가⟫ 다 — 바로 위 상태 줄(「청산 완료 ·
                      목표가 도달」)의 ★다음 한 마디★ 라 그 바로 밑이다.
                      ★왜★ 서버는 조회마다 `realized_pnl`·`realized_pnl_pct` 를 줄마다
                      싣는데(`routes/scheduled_strategy.py:316`·`:317`) 이 탭은 그 둘을
                      ★0글자★ 로 두었다 — 끝난 전략이 ⟪얼마를 벌었는지⟫ 를 웹에서 가릴
                      길이 0곳이라 고객이 PC 를 켜야만 제 성과를 읽을 수 있었다.
                      PC 두 화면(`StrategyRunList`·`ScheduledStrategyPanel`)은 같은 칸을
                      진작부터 두 수로 찍는다.
                      ★판정·글자를 화면이 짓지 않는다★ `strategyRealizedPnlText` 한 벌이
                      PC 와 같은 자리(`status === 'exited'`)에만 글자를 주고, 금액 꼴은
                      이 파일 한 벌(PC `paperMoney` 의 그 규약 — 달러에 「원」 을 붙이지
                      않는다)이다. 확정 전인 회에는 PC·폰 두 문장의 ★뒷토막 그대로★ 가
                      붙는다(앞토막 「청산 체결 확인 중」 은 위 상태 줄이 이미 적는다 —
                      같은 말을 두 번 하지 않는다).
                      ★새 색 0개★ 「만료 …」·진입조건 줄과 같은 흐린색이다 — 수 자체에
                      부호(`+`/`-`)가 붙어 있어 색으로 다시 말하지 않는다.
                      끝나지 않은 줄·두 수가 다 0인 회(⟪진짜 본전⟫ 과 ⟪엔진이 아직 안
                      적음⟫ 을 가를 근거가 0개다)·구버전 서버는 ★0픽셀★ 이다(§178). */}
                  {!!s.realizedPnlText && (
                    <div className="mt-1 text-[9px] text-[#9999bb] leading-snug">
                      {s.realizedPnlText}
                    </div>
                  )}
                  {/* ── ⟪이 전략은 어떤 조건에서 사는가⟫ — 진입조건 ──
                      ★어느 자리에 놓았는가★ 아래 「⚠️ 청산 주문 …」 줄 ★바로 위★ 다 —
                      아래 줄들은 ⟪어떻게·언제 파는가⟫ 고 이 줄은 그보다 앞선
                      ⟪애초에 어떻게 사는가⟫ 다. PC 목록도 이 글자를 ⟪진입 현황⟫
                      자리에서 가장 먼저 그린다(`StrategyRunList.tsx:910`).
                      ★왜★ 엔진의 `_entry_met` 은 `entry_condition_type` 으로 갈라
                      `entry_value` 를 그대로 견준다 — ⟪지정가 70,000원 이하를
                      기다리는 전략⟫ 과 ⟪즉시 시장가로 사는 전략⟫ 과 ⟪RSI 30 을
                      기다리는 전략⟫ 은 ★나가는 주문이 서로 다른 전략★ 인데, 이
                      탭은 그 칸을 ★0글자★ 로 두어 셋이 초록 「진입 대기」 한 줄로
                      한 글자도 다르지 않았다. 영영 안 닿을 지정가를 적어 둔 전략을
                      웹에서 가려낼 길이 0곳이었다 — 같은 전략을 PC 목록은
                      「감시중 · 진입 ≤ 70,000」 으로, 폰 카드는 「진입조건」 칸으로
                      이미 그린다(`alpha-mobile/app/(tabs)/scheduled.tsx:1382`).
                      ★판정·글자를 화면이 짓지 않는다★ `strategyEntryConditionText`
                      한 벌이 ⟪살아 있는 다섯⟫ 가운데 ⟪아직 체결가가 없는 줄⟫ 에만
                      글자를 주고(PC 와 같은 문 — 이미 산 줄에는 체결 정보가 그
                      자리를 말한다) 글자는 PC·폰 한 벌(`scheduledEntryLabel`)의 그
                      글자다. 칸 이름 「진입조건」 도 폰 카드의 그 낱말이다.
                      ★새 색 0개★ 「만료 …」·차수 줄과 같은 흐린색이다 — 경고가
                      아니라 ⟪고객이 적어 둔 사실⟫ 이다.
                      이미 산 줄·끝난 줄·칸을 안 주는 회(구버전 서버)·표에 없는
                      조건 이름은 ★0픽셀★ 이다(§178). */}
                  {!!s.entryConditionText && (
                    <div className="mt-1 text-[9px] text-[#9999bb] leading-snug">
                      {STRATEGY_ENTRY_CONDITION_LABEL} {s.entryConditionText}
                    </div>
                  )}
                  {/* ── ⟪이 전략은 어디서 필리는가⟫ — 매도조건 ──
                      ★어느 자리에 놓았는가★ 바로 위 「진입조건 …」 줄 ★바로 아래★ 다 —
                      위는 ⟪어떤 조건에서 사는가⟫ 고 이 줄은 ⟪그런 다음 어디서 필리는가⟫ 다.
                      PC 「전략」 목록도 진입 현황 바로 다음에 「목표선」·「손절」 칸을
                      그린다(`StrategyRunList.tsx:1006~`) · 폰 카드는 「매도조건」 칸이다.
                      ★왜★ 엔진의 `_check_exit_condition` 은 이 세 칸으로 ★실제로 청산
                      주방을 낸다★ — `change_pct >= (take_profit_pct or 999)` 로 익절을 내고,
                      `hold_line > 0` 이면 손절선을 ⟪평가촜조 하지 않고⟫ 그 선에서 끕는다.
                      그런데 이 탭은 그 칸을 ★0글자★ 로 두어, ⟪+2% 에서 필는 전략⟫ 과
                      ⟪+50% 까지 안 필는 전략⟫ 이 초록 「진입 대기」 한 줄로 한 글자도
                      다르지 않았다 — 같은 전략을 PC 두 화면·폰 카드는 진작부터 그린다
                      (`ScheduledStrategyPanel.tsx:2040` · `scheduled.tsx:1898`).
                      ★항정·글자를 화면이 짓지 않는다★ `strategyExitGateText` 한 벌이
                      ⟪살아 있는 다섯⟫ 에만 글자를 주고(형제 줄들과 같은 다섯),
                      글자는 PC·폰 한 벌(`exitGate.ts` 의 `exitSavedTpText`·`exitSavedCutText`)의
                      그 글자다. 칸 이름 「매도조건」 도 폰 카드의 그 낱말이다.
                      ★새 색 0개★ 「진입조건 …」·「만료 …」 와 같은 헐린색이다 — 경고가
                      아니라 ⟪고객이 적어 둔 사심⟫ 이다.
                      끝난 줄·자동보유선을 피 회(엔진이 정귬 매도를 건너단다)·세 칸을
                      다 안 주는 회(구버전 서버)는 ★0피셀★ 이다(§178). */}
                  {!!s.exitGateText && (
                    <div className="mt-1 text-[9px] text-[#9999bb] leading-snug">
                      {STRATEGY_EXIT_GATE_LABEL} {s.exitGateText}
                    </div>
                  )}
                  {/* ── ⟪내 돈이 한 번에 얼마 나가는가⟫ — 1회 투입 ──
                      ★어느 자리에 놓았는가★ 바로 위 「매도조건 …」 줄 ★바로 아래★ 다 —
                      PC 「전략」 목록이 고른 그 차례 그대로다(「목표선」·「손절」 칸 다음이
                      「투입금」 칸이다 · `StrategyRunList.tsx:1008~1049`).
                      ★왜★ 엔진은 `_execute_entry` 에서 이 두 칸으로 ★실제 주문 수량·
                      금액★ 을 만들고, 차수 물타기는 같은 값에 배수를 곱해 ⟪추가로⟫
                      산다 — 그런데 이 탭은 그 칸을 ★0글자★ 로 두어, ⟪10만원 거는
                      전략⟫ 과 ⟪1,000만원 거는 전략⟫ 이 초록 「진입 대기」 한 줄로 한
                      글자도 다르지 않았다. 같은 전략을 PC 목록은 「투입금 100,000원」
                      으로 진작부터 그린다.
                      ★판정·글자를 화면이 짓지 않는다★ `strategyEntrySizeText` 한 벌이
                      ⟪살아 있는 다섯⟫ 에만 글자를 주고(형제 줄들과 같은 다섯) 단위
                      갈림은 PC 한 벌(`scheduledSizeText`)의 그 갈림이다 — 계약 수·
                      잔고 %에는 금액을 한 글자도 붙이지 않는다(승수·잔고를 이 탭이
                      쥐고 있지 않다 · §178). 칸 이름 「1회 투입」 은 PC 전략마켓 상세
                      표의 그 낱말이다(`TemplateDetailModal.tsx:106`).
                      ★새 색 0개★ 「진입조건 …」·「매도조건 …」 과 같은 흐린색이다 —
                      경고가 아니라 ⟪고객이 적어 둔 사실⟫ 이다.
                      끝난 줄·값이 0인 회(서버가 `or 0` 으로 내려주는 ⟪모른다⟫)는
                      ★0픽셀★ 이다(§178). */}
                  {!!s.entrySizeText && (
                    <div className="mt-1 text-[9px] text-[#9999bb] leading-snug">
                      {STRATEGY_ENTRY_SIZE_LABEL} {s.entrySizeText}
                    </div>
                  )}
                  {/* ── ⟪차수를 다 채우면 내 돈이 최대 얼마 들어가는가⟫ — 차수 총액 ──
                      ★어느 자리에 두었는가★ 바로 위 「1회 투입 …」 줄 ★바로 아래★ 다 — 이 줄은
                      ★그 줄이 태어낸 오해를 고치는 줄☆ 이다. 폰 카드도 같은 사슬을 진입 줄과
                      「물하기 n/m차」 줄 사이 그 자리에서 말한다(`scheduled.tsx:1524`).
                      ★왜★ 엔진은 차수마다 `entry_size_value × 배수^(차수-1)` 을 ★추가로★
                      산다(`_execute_dca_add:3134`·`:3135`) — 10만·3차·배수2 는 사슬
                      ★캜만원★(10만 + 20만 + 40만)이다. 그런데 이 탭은 `dca_multiplier` 를
                      읽는 자리가 ★0개★ 여서, 바로 위 줄만 읽은 고객은 ⟪이 전략에 10만원이
                      걸려 있다⟫ 고 읽었다. 폰은 이 문장을 진작부터 적고 PC 는 같은 셀을
                      `dcaPreview.dcaPlannedTotal` 로 진작부터 쥐고 있었다.
                      ★셀·문장을 화면이 짓지 않는다★ `strategyDcaPlanText` 한 벌이 ⟪살아 있는
                      다섯⟫ 에만 글자를 주고(폰이 이 줄에 쏰는 `isActive` 와 같은 갈래),
                      문장·클램프는 폰 한 벌(`dcaPlan.dcaPlanNote`)의 그것과 한 글자도 다를지
                      않다 — 갈라지면 같은 전략을 폰과 웹으로 보는 고객이 다른 금액을 읽는다.
                      ★새 색·새 표식 0개★ 폰이 이 문장을 경고색(`Colors.warning`)·⚠ 로 적는
                      그대로, 이 탭이 이미 쏰는 상아래 경고색(`#f59e0b`)·`STRATEGY_NOTICE_MARK` 다
                      — 이것은 ⟪고객이 적어 둔 사슬⟫ 이 아니고 ⟪바로 위 줄보다 돈이 더 나간다⟫
                      는 바로잡으므로 폰과 같은 무게로 서야 한다.
                      ★아래 「물하기 n/m차」 사유 줄과 배타적이다★ 하락 트리거가 0 인 회는
                      이 줄이 침못하고(엔진이 2차를 안 사니 총액을 적으면 없는 지출을 지어내는
                      일이다 · §178) 그 사유를 `strategyDcaDropGateText` 줄이 말한다.
                      단발 진입(회차 1)·금액이 아닌 회(계약 수·잔고 %)·끝난 줄·값이 0 인 회는
                      ★0픽셀★ 이다(§178). */}
                  {!!s.dcaPlanText && (
                    <div className="mt-1 text-[9px] text-[#f59e0b] leading-snug">
                      {STRATEGY_NOTICE_MARK} {s.dcaPlanText}
                    </div>
                  )}
                  {/* ── ⟪이 전략은 어떻게 파는가⟫ — 청산 주문이 지정가인 전략 ──
                      ★어느 자리에 놓았는가★ 아래 「⚠️ 신용융자 …」 줄 ★바로 위★ 다 —
                      PC 예약매매 패널이 고른 그 차례 그대로다(`ExitOrderTypeRowNote`
                      바로 아래가 `CreditRowNote` 다).
                      ★왜★ 엔진의 청산 네 자리가 ★전부★ 이 칸으로 주문 종류를 가른다
                      (`scheduled_strategy_engine.py:2582`·`:3295`·`:3437`·`:3847` —
                      `"market" if strategy.use_market_exit else "limit"`). 지정가 쪽은
                      한도가격이 ⟪그 시점의 조회가⟫ 라, 가격이 그 아래로 지나가면
                      ★체결되지 않고 보유가 그대로 남는다★ — 익절선에 닿았는데도 아직
                      보유 중인 회가 그래서 생긴다. 같은 전략을 PC 세 화면·폰 카드에서
                      보면 이 줄이 서는데 이 탭은 ★0글자★ 였다.
                      ★판정·문장을 화면이 짓지 않는다★ `strategyExitOrderTypeText` 한 벌이
                      ⟪살아 있는 다섯⟫ 에만 글자를 주고(PC·폰이 이 줄에 쓰는 그 다섯)
                      글자는 전략마켓 상세 표·PC·폰 한 벌의 그 글자다.
                      ★새 색 0개★ 아래 신용융자 줄과 같은 경고색이다.
                      시장가(기본값)·모르는 회(구버전 서버)·끝난 줄은 ★0픽셀★ 이다(§178). */}
                  {!!s.exitOrderTypeText && (
                    <div className="mt-1 text-[9px] text-[#f59e0b] leading-snug">
                      {s.exitOrderTypeText}
                    </div>
                  )}
                  {/* ── ⟪그 돈이 누구 돈인가⟫ — 신용융자로 사는 전략 ──
                      ★어느 자리에 놓았는가★ 아래 고지 묶음 ★바로 위★ 다 — 그 줄들은
                      「얼마가 나가는가」 고 이 줄은 「그 돈이 누구 돈인가」 다
                      (PC 예약매매 패널이 고른 그 자리다).
                      ★왜★ 엔진은 이 칸으로 ★실제 신용융자 매수 주문★ 을 낸다 — 이자가
                      붙고 반대매매가 걸린다. 같은 전략을 PC 세 화면·폰 카드에서 보면
                      그 사실이 한 줄로 서는데 이 탭은 ★0글자★ 였다.
                      ★판정·문장을 화면이 짓지 않는다★ `strategyCreditText` 한 벌이
                      ⟪살아 있는 다섯⟫ 에만 글자를 주고(PC `scheduledGroup` 과 같은
                      다섯) 낱말은 PC·폰 등록 폼 스위치의 그 글자다.
                      모르는 회는 ★0픽셀★ 이다(§178). */}
                  {!!s.creditText && (
                    <div className="mt-1 text-[9px] text-[#f59e0b] leading-snug">
                      {s.creditText}
                    </div>
                  )}
                  {/* ── ⟪저장된 진입조건이 아니라 마감 시각에 시장가로 산다⟫ — 종가매수 ──
                      ★어느 자리에 놓았는가★ 아래 「종가청산 …」 줄 ★바로 위★ 다 —
                      PC 「전략」 목록(`StrategyRunList.tsx:953` · `:1483`)·폰 카드
                      (`scheduled.tsx:1501` · `:2083`)가 고른 그 차례 그대로다(위는
                      ⟪언제·무엇으로 사는가⟫, 아래는 ⟪언제 전부 팔리는가⟫).
                      ★두 줄이 같은 회에 함께 서지 않는다★ 서버가 종가매수·종가청산을
                      400 으로 막는다(`scheduled_strategy.py:1628`) — 겹쳐 적을 자리가
                      애초에 없다(시험이 그 자리를 읽어 못 박는다).
                      ★왜★ 엔진은 이 칸이 참이면 ⟪저장된 진입조건을 한 번도 평가하지
                      않고⟫ 마감 시각 창(마감~+15분) 안에서 ★시장가로 산다★
                      (`scheduled_strategy_engine.py:4468` → `:4500` → `_execute_entry`).
                      진입 가격(지정가)도 보지 않는다(`:2355`). 그런데 이 탭의 그 줄은
                      초록 「진입 대기」 한 줄이라 ⟪내가 고른 조건에서 사 줄 것⟫ 으로
                      읽혔고, 서버는 이 전략에 조건식 고지를 ★일부러 끈다★
                      (`scheduled_strategy.py:456`) — 그래서 웹에는 그 사실을 알 자리가
                      ★한 군데도 없었다★. 같은 전략을 PC 목록·폰 카드로 보면 ⚠ 한 줄로
                      선다.
                      ★판정·문장을 화면이 짓지 않는다★ `strategyBuyAtCloseText` 한 벌이
                      ⟪진입 전⟫ 에만 글자를 주고(엔진의 그 분기가 서 있는 갈래 하나) 글자는
                      PC·폰 `buyAtCloseSaved.ts` 의 그 글자다 — 「위 진입조건」 의 「위」
                      한 낱말만 ★이 탭에 그 칸이 0개★ 라 「저장된」 이다(§178).
                      ★새 색 0개·새 표식 0개★ 아래 종가청산 줄과 같은 경고색이고 표식은
                      이 파일이 이미 쓰는 `STRATEGY_NOTICE_MARK` 다(PC·폰도 ⚠ 를 쓴다).
                      모르는 회(구버전 서버)·이미 산 줄·끝난 줄은 ★0픽셀★ 이다. */}
                  {!!s.buyAtCloseText && (
                    <div className="mt-1 text-[9px] text-[#f59e0b] leading-snug">
                      {STRATEGY_NOTICE_MARK} {s.buyAtCloseText}
                    </div>
                  )}
                  {/* ── ⟪마감 시각에 보유분 전량이 시장가로 나간다⟫ — 종가청산 ──
                      ★어느 자리에 놓았는가★ 바로 위 「⚠️ 신용융자 …」 줄 ★바로 아래★ ·
                      고지 묶음 위다 — 두 줄이 함께 ⟪이 전략이 내 돈에 무슨 일을
                      하는가⟫ 를 말한다(위는 「그 돈이 누구 돈인가」, 이것은 「그 돈이
                      언제 전부 빠지는가」).
                      ★왜★ 엔진은 이 칸으로 마감 시각이 지나면 ★보유분 전량을 시장가
                      청산★ 한다(`scheduled_strategy_engine.py:4767` →
                      `exit_reason = "close_time"`) — 익절·손절에 닿지 않아도 나간다.
                      같은 전략을 PC 두 화면·폰 카드에서 보면 그 사실이 한 줄로 서는데
                      이 탭은 ★0글자★ 였다. 밤을 넘겨 들고 가는 줄 알던 고객에게 이건
                      예고 없는 사건이다.
                      ★판정·문장을 화면이 짓지 않는다★ `strategySellAtCloseText` 한 벌이
                      ⟪살아 있는 둘⟫(`pending_entry`·`entered`)에만 글자를 주고, 문장은
                      PC·폰 한 벌의 그 글자다. 모르는 회(구버전 서버)·끝난 줄은
                      ★0픽셀★ 이다(§178). */}
                  {!!s.sellAtCloseText && (
                    <div className="mt-1 text-[9px] text-[#f59e0b] leading-snug">
                      {s.sellAtCloseText}
                    </div>
                  )}
                  {/* ── ⟪전량이 아니라 절반이 먼저 나간다⟫ — 절반익절 ──
                      ★어느 자리에 놓았는가★ 바로 위 「종가청산 …」 줄 ★바로 아래★ ·
                      아래 「↻ 반복매매 …」 줄 위다 — 위 두 줄은 ⟪보유분 전량이
                      어떻게·언제 나가는가⟫ 고, 이 줄은 ⟪그 전에 절반이 먼저
                      나간다⟫ 고, 아래 줄은 ⟪다 나간 뒤에 또 도는가⟫ 다.
                      ★왜★ 엔진은 평단보다 `half_sell_pct`% 오르면 ★보유의 절반을
                      먼저 팔고 나머지는 계속 들고 간다★
                      (`scheduled_strategy_engine.py:4823` → `_execute_half_sell`
                      `:3240`). 그 N% 는 ⟪파는 수량⟫ 이 아니라 ⟪나가는 자리⟫ 이고
                      수량은 엔진이 `int(total / 2)` 로 정해(`:3244`) ★언제나 절반★
                      이다 — 고객이 고를 칸이 0개다. 같은 전략을 PC 세 화면·폰
                      카드에서 보면 이 줄이 서는데 이 탭은 ★0글자★ 라, ⟪목표가에서
                      전량이 나가는 전략⟫ 과 ⟪절반이 먼저 나가는 전략⟫ 이 한 글자도
                      다르지 않았다.
                      ★판정·문장을 화면이 짓지 않는다★ `strategyHalfSellArmedText`
                      한 벌이 ⟪살아 있는 다섯⟫ 에만 글자를 주고(PC·폰
                      `PRE_HALF_SELL_STATUS` 의 그 다섯) 글자는 PC·폰 한 벌의 그
                      글자다 — 가리킬 칸이 이 탭에 없는 한 마디만 뺐다.
                      ★새 색 0개★ 바로 아래 반복매매 줄·분할 조각 줄이 쓰는 그
                      하늘색이다(경고가 아니라 ⟪앞으로 무엇이 나가는가⟫ 다).
                      안 걸어 둔 전략·이미 나간 회(`half_sold`)·자동보유선을 켠
                      회·모르는 회(구버전 서버)·끝난 줄은 ★0픽셀★ 이다(§178). */}
                  {!!s.halfSellArmedText && (
                    <div className="mt-1 text-[9px] text-[#38bdf8] leading-snug">
                      {s.halfSellArmedText}
                    </div>
                  )}
                  {/* ── ⟪어디서 끊는가⟫ — 손절선이 아니라 보유선에서 끊는 전략 ──
                      ★어느 자리에 놓았는가★ 바로 위 「절반익절 …」 줄 ★바로 아래★ ·
                      아래 「⚠ 트레일링 …」 줄 위다 — ★엔진이 보는 차례 그대로다★
                      (`_check_exit_condition` 은 익절 → ⟪보유선/손절⟫ → 트레일링
                      순으로 본다).
                      ★왜★ 엔진은 보유선이 0보다 크면 손절선을 ⟪평가조차 하지
                      않는다⟫ — `if hold_line and hold_line > 0: … elif change_pct
                      <= -abs(stop_loss_pct or 999)`. 폰 등록 폼은 보유선을 켜도
                      손절률을 ⟪같이⟫ 보내고 서버 기본값도 `stop_loss_pct = 1.5` 라,
                      ⟪보유선 -15% / 손절 1.5%⟫ 로 저장된 전략이 실제로 있다 —
                      고객은 1.5% 에서 끊긴다고 믿는데 엔진은 15% 까지 버틴다.
                      같은 전략을 PC 두 화면·폰 카드에서 보면 아래쪽 선이 「SL」 이
                      아니라 「보유선 -15%」 로 서는데 이 탭은 ★0글자★ 였다.
                      ★판정·낱말을 화면이 짓지 않는다★ `strategyHoldLineCutView`
                      한 벌이 ⟪살아 있는 다섯⟫ 에만 글자를 주고(형제 줄들과 같은
                      다섯) 「보유선」·「손절선 대체」·「-15%」 꼴은 PC 한 벌
                      (`exitGate.ts`·`StrategyForm` 도움말)의 그것이다.
                      ★새 색·새 표식 0개★ 위 「청산 주문 …」·아래 트레일링 줄과
                      같은 경고색 · 같은 ⚠ 다. 전문은 PC 목록과 같이 `title` 로 단다.
                      보유선을 안 쓴 전략·0·음수로 저장된 옛 행·자동보유선을 켠
                      회·모르는 회(구버전 서버)·끝난 줄은 ★0픽셀★ 이다(§178). */}
                  {s.holdLineCut && (
                    <div
                      className="mt-1 text-[9px] text-[#f59e0b] leading-snug"
                      title={s.holdLineCut.title}
                    >
                      {STRATEGY_NOTICE_MARK} {s.holdLineCut.text}
                    </div>
                  )}
                  {/* ── ⟪켰다고 믿는 트레일링이 안 돈다 · 거꾸로 돈다⟫ ──
                      ★어느 자리에 놓았는가★ 바로 위 「절반익절 …」 줄 ★바로 아래★ ·
                      아래 「↻ 반복매매 …」 줄 위다 — 위 줄들은 ⟪무엇이 언제
                      나가는가⟫ 고, 이 줄은 ⟪고객이 켠 보호 하나가 아예 안 돈다⟫ 다.
                      ★왜★ 엔진의 트레일링 문은 `and` 세 줄이다 —
                      `if strategy.trailing_arm_pct and strategy.trailing_distance_pct
                      and high_price > 0:` ⇒ ★발동·거리 중 한쪽이 0(빈칸 포함)이면
                      트레일링이 통째로 꺼져 익절·손절만 적용된다★. 거리가 음수면
                      거꾸로 돌아 `trail_floor` 가 고점보다 위라 ⟪발동 수익률에 닿는
                      첫 점검에 남은 전량이 나간다⟫. 백엔드 두 칸에는 `Field(ge=…)`
                      제약이 없어 그 값이 그대로 저장돼 있다. 같은 전략을 PC 두
                      화면·폰 카드에서 보면 이 ⚠ 줄이 서는데 이 탭은 ★0글자★ 였고,
                      트레일링을 ⟪숫자로도⟫ 찍지 않아 들을 자리가 0곳이었다.
                      ★판정·문장을 화면이 짓지 않는다★ `strategyTrailingGateView`
                      한 벌이 ⟪살아 있는 다섯⟫ 에만 글자를 주고(PC 목록의
                      `scheduledGroup === 'active'` 와 같은 다섯) 두 글자는 PC
                      한 벌(`trailingSavedGateShort`·`…Note`)의 그 글자다.
                      ★새 색·새 표식 0개★ 위 「청산 주문 …」·「신용융자 …」 줄과
                      같은 경고색 · 아래 사정 줄과 같은 ⚠ 다.
                      제대로 등록한 전략·트레일링을 안 쓴 전략·자동보유선을 켠
                      회·모르는 회(구버전 서버)·끝난 줄은 ★0픽셀★ 이다(§178). */}
                  {s.trailingGate && (
                    <div
                      className="mt-1 text-[9px] text-[#f59e0b] leading-snug"
                      title={s.trailingGate.title}
                    >
                      {STRATEGY_NOTICE_MARK} {s.trailingGate.text}
                    </div>
                  )}
                  {/* ── ⟪청산한 뒤 또 들어가는가⟫ — 반복매매의 진행·한도 ──
                      ★어느 자리에 놓았는가★ 바로 위 「종가청산 …」 줄 ★바로 아래★ 다 —
                      위는 「이 바퀴가 언제 끝나는가」, 이 줄은 「그 뒤에 또 도는가」 다.
                      ★왜★ 엔진은 청산 뒤 재무장할 때 `cycle_count` 를 1 올리고 그 값이
                      한도에 닿으면 ★다시 진입하지 않고 그대로 끝낸다★ — 그래서 한도 N 은
                      「N 번 더」 가 아니라 ⟪N 번째 청산에서 끝⟫ 이다. 같은 전략을 PC 두
                      화면·폰 카드에서 보면 이 줄이 서는데 이 탭은 ★0글자★ 라,
                      ⟪아직 도는 전략⟫ 과 ⟪한도를 다 채워 영영 안 도는 전략⟫ 이 초록
                      「진입 대기」 한 줄로 똑같이 서서 ⟪곧 또 사줄 것⟫ 으로 읽혔다.
                      ★판정·문장·글머리를 화면이 짓지 않는다★ `strategyRecursiveCycleView`
                      한 벌이 ⟪살아 있는 다섯⟫ 에만 글자를 주고(PC·폰이 이 줄에 쓰는 그
                      다섯) 세 문장·글머리 둘은 PC·폰 한 벌의 그것이다.
                      ★새 색 0개★ 두 색은 이 패널이 이미 쓰는 그 둘이다 — 도는 줄은
                      분할 조각 줄의 하늘색, 다 채운 줄은 「만료 …」 의 흐린색(그 줄은
                      ⟪앞으로 할 일⟫ 이 아니라 ⟪지난 사실⟫ 이다).
                      모르는 회(구버전 서버)·안 쓰는 전략·끝난 줄은 ★0픽셀★ 이다(§178). */}
                  {s.recursiveCycle && (
                    <div
                      className={`mt-1 text-[9px] leading-snug ${
                        s.recursiveCycle.exhausted ? "text-[#9999bb]" : "text-[#38bdf8]"
                      }`}
                    >
                      {s.recursiveCycle.mark} {s.recursiveCycle.text}
                    </div>
                  )}
                  {/* ── ⟪이 줄이 스스로 말해야 하는 사실⟫ — 서버가 조회마다 실어 보낸다 ──
                      ★문장을 화면에서 짓지 않는다★ `strategyRowNotices` 가 고르고 서버가 쓴다.
                      사정이 0건이면 ★0픽셀★ 이다 — 없는 경고를 띄우지 않는다. */}
                                    {/* ── ⟪분할매수·분할매도의 다음 조각이 언제 나가는가⟫ ──
                       ★판정·문장을 화면이 짓지 않는다★ `strategySplitNextAtText` 한 벌이
                       고르고, 분할이 도는 중이 아니거나 남은 조각이 없으면 ★0픽셀★ 이다.
                       ★왜 필요한가★ 종전에는 조각 수(1/3)만 있고 「그래서 다음은 언제」가
                       0곳이었다 — PC·폰은 이미 이 줄을 그린다. */}
                  {!!s.splitNextAtLabel && (
                    <div className="mt-1 text-[9px] text-[#38bdf8] leading-snug">
                      {s.splitNextAtLabel}
                    </div>
                  )}
                  {/* ── ⟪그 시각을 만든 수 — 조각 사이가 몇 초인가⟫ ──
                       ★어느 자리에 놓았는가★ 바로 위 「남은 분할매수 조각(2/3)은 …
                       부터 이어집니다.」 줄 ★바로 아래★ 다 — 위는 ⟪다음 조각이 언제⟫,
                       이 줄은 ⟪그 시각을 만든 수와 그래서 마지막 조각까지 얼마나⟫ 다.
                       ★왜★ 엔진은 조각마다 `split_next_at = now + 간격` 으로 다음
                       조각을 예약하고(`:3738`·`:3972`), 분할매수가 도는 동안
                       ★익절·손절을 평가조차 하지 않는다★(`entering` 갈래는 언제나
                       `return` 이다 `:4694`〜`:4696` · 청산은 `entered` 에서만 돈다
                       `:4727`). 서버 상한이 3600초 × 20회라 ⟪며칠에 걸친 분할매수⟫ 가
                       그대로 등록되는데, 이 탭은 간격을 ★0글자★ 로 두어 다음 시각이
                       멀리 찍힌 까닭도, 그 사이 손절선이 없다는 사실도 읽을 자리가
                       0곳이었다 — PC·폰 마켓 상세는 이 두 칸을 이미 그린다.
                       ★판정·문장·색을 화면이 짓지 않는다★ `strategySplitIntervalText`
                       한 벌이 ⟪위 줄이 선 회⟫ 에만 글자를 주고, 글자는 PC·폰의 그
                       글자다. ★새 색 0개★ 바로 위 줄과 같은 하늘색이다(같은 사실의
                       두 쪽이다). 간격 0·모르는 회(구버전 서버)는 ★0픽셀★ 이다(§178). */}
                  {!!s.splitIntervalLabel && (
                    <div className="mt-1 text-[9px] text-[#38bdf8] leading-snug">
                      {s.splitIntervalLabel}
                    </div>
                  )}
                  {/* ── ⟪내 돈이 몇 차까지 이밌 들어갔는가⟫ — 물하기 차수 진행 ──
                      ★어느 자리에 놓았는가★ 바로 위 「남은 분할매수 조각(2/3)은 …」 줄 ★바로
                      아래★ 다 — 폰 카드에서도 분할 조각 줄 다에 이 줄이 온다. 위는
                      ⟪다은 조각이 언제 나가는가⟫ 고 이 줄은 ⟪그 돈이 몇 차까지
                      들어간 것이고 돈이 더 들어올 여지가 있는가⟫ 다.
                      ★왜★ 엔진의 물하기 문은 이 두 칸을 그대로 견주는다 —
                      `(dca_current_tier or 0) >= (dca_max_tiers or 1)` 이면 ★더 사지
                      않고★, `(dca_drop_pct or 0) <= 0` 이면 ★2차 이후를 평가조차
                      않는다★(`_dca_should_add:3110`·`:3112`). 그런데 이 탭은 그 칸을
                      ★0글자★ 로 두어, 3차 물하기 전략이 ⟪1차만 산 상태⟫ 인지
                      ⟪3차까지 다 산 상태⟫ 인지 가릴 길이 0곳이었다 — PC 세 화면은
                      회차 점·`{tier}/{tiers}` 로, 폰 카드는 이 문장으로 이밌 그린다.
                      ★판정·문장을 화면이 짓지 않는다★ `strategyDcaTierView` 한 벌이
                      ⟪살아 있는 다섯⟫ 에만 글자를 주고(폰이 이 줄에 쓰는 그 다섯)
                      문장 넷은 폰 한 벌(`dcaPlan.dcaTierProgressNote`)의 그 글자다.
                      ★새 색·새 표식 0개★ 차수 줄은 폰이 쓰는 틀린색(이 판넬의
                      「만료 …」와 같은 `#9999bb`)이고 사유 줄은 이웃 ⚠ 줄들의 그
                      경고색·그 ⚠ 다. 하락 트리거가 0 인 회만 둘째 줄이 서고, 그 회엔
                      차수 줄이 꼬리를 ★일부러 떼★ 다 — 같은 자리에서 두 줄이 서로
                      다른 말을 하지 않게 한 벌이 갈라 쓴다(폰과 같은 까닭이다).
                      물하기를 안 쓰는 전략·아직 1차도 안 들어간 줄·못름는 회(구버전
                      서버)·끝난 줄은 ★0픽셀★ 이다(§178). */}
                  {s.dcaTier && (
                    <>
                      <div className="mt-1 text-[9px] text-[#9999bb] leading-snug">
                        {s.dcaTier.text}
                      </div>
                      {/* 하락 트리거가 0 이 아니면 ★줄째 0픽셀★ 이다(§178). */}
                      {!!s.dcaTier.gateText && (
                        <div className="mt-1 text-[9px] text-[#f59e0b] leading-snug">
                          {STRATEGY_NOTICE_MARK} {s.dcaTier.gateText}
                        </div>
                      )}
                    </>
                  )}
                  {/* ── ⟪그 다음 차수는 얼마에 들어오는가⟫ — 물타기 트리거 가격 ──
                      ★어느 자리에 놓았는가★ 바로 위 「물타기 2/3차 체결 — 1차가
                      남았습니다」 줄 ★바로 아래★ 다. 위는 ⟪몇 차까지 들어갔는가⟫ 고
                      이 줄은 ⟪그 남은 차수가 얼마에 들어오는가⟫ 다 — 같은 사실의 두 쪽
                      이라 ★같은 색★ 이다(새 색 0개).
                      ★왜★ 엔진의 물타기 문은 ⟪평단⟫ 이 아니라 ★직전 차수 체결가★ 에서
                      하락폭을 잰다 — `base = dca_last_fill_price or entry_fill_price` ·
                      `trigger = base * (1 - dca_drop_pct / 100.0)`
                      (`_dca_should_add:3114`·`:3117`). 2차가 체결되는 그 자리에서 엔진은
                      평단과 이 기준을 ★서로 다른 값으로★ 적어 두므로(`:3187`·`:3193`)
                      3차의 트리거는 평단보다 더 아래다. 그런데 이 탭은 그 칸을
                      ★0글자★ 로 두어, 고객이 ⟪다음 차수가 어디서 오는가⟫ 를 가릴
                      길이 0곳이었다 — PC 세 화면은 같은 칸을 진작부터 그린다.
                      ★판정·식·문장을 화면이 짓지 않는다★ `strategyDcaNextTriggerText`
                      한 벌이 엔진의 그 다섯 줄을 그대로 쓰고 문장은 PC 한 벌
                      (`dcaNextTriggerNote`)의 머리 문장이다. 엔진이 그 문을 ⟪지금⟫
                      평가하지 않는 회(진입 전·분할매수 중·청산 중·엔진이 그 회에 이
                      문을 건너뛰는 회·남은 차수 0·하락 트리거 0)와 기준가를 못 읽는
                      회(구버전 서버)는 ★0픽셀★ 이다(§178). */}
                  {!!s.dcaNextTriggerText && (
                    <div className="mt-1 text-[9px] text-[#9999bb] leading-snug">
                      {s.dcaNextTriggerText}
                    </div>
                  )}
{s.notices.map((n) => (
                    <div
                      key={n.kind}
                      className="mt-1 text-[9px] text-[#f59e0b] leading-snug"
                    >
                      {n.mark} {n.text}
                    </div>
                  ))}
                  {/* ── ⟪서킷브레이커가 세운 줄⟫ 은 ⟪왜⟫ 멈췄는지까지 말한다 ──
                      ★판정·글자를 화면이 짓지 않는다★ `strategyCircuitView` 가 고르고
                      사유 전문은 ⟪브로커가 쓴 것⟫ 이다. 서킷 줄이 아니면 ★0픽셀★ 이다.
                      ★왜 필요한가★ 종전에는 이 줄이 고객이 스스로 눌러 둔 「일시정지」 와
                      글자가 같았다 — ⟪자동 재개가 없다⟫ 도 ⟪주문이 왜 거절됐는지⟫ 도
                      화면 어디에도 없어 [재개] 를 눌러도 같은 사유로 또 멈췄다. */}
                  {s.circuit && (
                    <>
                      <div className="mt-1 text-[9px] text-[#f59e0b] leading-snug">
                        {s.circuit.hint}
                      </div>
                      {s.circuit.failText && (
                        <div className="mt-1 text-[9px] text-[#e94560] leading-snug">
                          {s.circuit.failText}
                          {/* 시각을 모르면 ★괄호째 0픽셀★ 이다(§178). */}
                          {s.circuit.failAtText && (
                            <span className="ml-1 opacity-70">{s.circuit.failAtText}</span>
                          )}
                        </div>
                      )}
                    </>
                  )}
                  {/* ── ⟪왜 아직 안 샀는지⟫ — 엔진이 마지막 점검에 적은 한 문장 ──
                      ★문장을 화면이 짓지 않는다★ 서버가 쓰고(`last_check_note`)
                      `strategyCheckNoteView` 가 ⟪적어도 되는 줄인지⟫ 만 고른다.
                      ★왜 필요한가★ 종전에는 초록 「진입 대기」 한 마디뿐이라
                      ⟪조건이 안 맞아 기다리는 중⟫ 인지 ⟪휴장⟫ 인지 ⟪엔진이 죽은 것⟫
                      인지 고를 길이 0개였다 — PC·폰은 이미 이 줄을 그린다.
                      적을 것이 없으면 ★0픽셀★ 이다. */}
                  {s.checkNote && (
                    <div className="mt-1 text-[9px] text-[#9999bb] leading-snug">
                      {s.checkNote.text}
                      {/* 시각을 모르면 ★괄호째 0픽셀★ 이다(§178). */}
                      {s.checkNote.atText && (
                        <span className="ml-1 opacity-70">{s.checkNote.atText}</span>
                      )}
                      {/* ★엔진 생존★ 바로 위의 시각은 throttle 때문에 장외에 최대
                          5분 뒤처진다 — 그것만 보면 ★30초마다 멀쩡히 도는 엔진★ 을
                          죽은 줄 알고 전략을 껐다 켠다(§178). 이 토막은 throttle 과
                          무관한 나이(초)로 ⟪지금 살아 있는가⟫ 에 답한다.
                          ★자리·이음말(· )·색 갈림이 PC `StrategyRunList.tsx:1665` 와
                          같다★ 서버가 나이를 모르면 ★0픽셀★ 이다. */}
                      {s.enginePulse && (
                        <span
                          className={
                            s.enginePulse.stale
                              ? "ml-1 text-[#f59e0b]"
                              : "ml-1 opacity-70"
                          }
                        >
                          · {s.enginePulse.text}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}

          <button
            type="button"
            disabled={!addAction.enabled}
            title={addAction.note || undefined}
            aria-label={addAction.note ? `${addAction.label} — ${addAction.note}` : addAction.label}
            className={`mt-auto py-2 rounded text-[11px] font-bold transition-all ${addAction.className}`}
          >
            {addAction.label}
          </button>
          {addAction.note && (
            <div className="text-[10px] text-[#9999bb] leading-snug">{addAction.note}</div>
          )}
        </div>
      )}
    </div>
  );
}
