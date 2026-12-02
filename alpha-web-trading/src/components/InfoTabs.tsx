import { useState, useEffect, useCallback } from "react";
import { API_BASE as HOMEPAGE_API_BASE } from "@/lib/config";
import {
  STOCK_MEMO_WHERE_NOTE,
  loadStockMemo,
  saveStockMemo,
} from "@/lib/stockMemo";
import {
  EMPTY_BOARD_TOTALS,
  boardTotalBadge,
  forgetBoardTotal,
  rememberBoardTotal,
} from "@/lib/boardTotalBadge";

// ─── 홈페이지 API 타입 ─────────────────────────────────────────────────────────

interface BoardPost {
  id: number;
  subject: string;
  content?: string;
  author?: string;
  views: number;
  created_at?: string;
  category?: string;
}

interface BoardListResponse {
  total: number;
  page: number;
  limit: number;
  items: BoardPost[];
}

type HomepageTab = "strategy" | "notice" | "review" | "profit";

// ─── 홈페이지 콘텐츠 패널 ───────────────────────────────────────────────────────

function HomepageContent() {
  const [activeHomeTab, setActiveHomeTab] = useState<HomepageTab>("strategy");
  const [data, setData] = useState<BoardListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // ★탭별로 ⟪잰 건수⟫ 만 쥔다★ 종전 이 자리의 「1,924건」 은 글자로 박힌 값이라
  //   못 받은 회에도 서 있었다 — 한 벌이 ⟪모르는 회⟫ 를 0픽셀로 만든다(§178).
  const [totals, setTotals] = useState(EMPTY_BOARD_TOTALS);

  const endpointMap: Record<HomepageTab, string> = {
    strategy: "/api/content/strategies",
    notice: "/api/content/notices",
    review: "/api/content/reviews",
    profit: "/api/content/profits",
  };

  const tabLabels: Record<HomepageTab, string> = {
    strategy: "📊 투자전략",
    notice: "📢 공지",
    review: "💬 후기",
    profit: "💰 수익공증",
  };

  const fetchContent = useCallback(
    async (tab: HomepageTab) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `${HOMEPAGE_API_BASE}${endpointMap[tab]}?limit=10`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }
        const json: BoardListResponse = await res.json();
        setData(json);
        setTotals((t) => rememberBoardTotal(t, tab, json?.total));
      } catch (err) {
        const message = err instanceof Error ? err.message : "알 수 없는 오류";
        setError(message);
        setData(null);
        // ★지금 확인할 수 없는 수는 말하지 않는다★ 전에 기억한 건수도 지운다.
        setTotals((t) => forgetBoardTotal(t, tab));
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    fetchContent(activeHomeTab);
  }, [activeHomeTab, fetchContent]);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "";
    return dateStr.slice(0, 10);
  };

  return (
    <div className="flex flex-col h-full">
      {/* 서브탭 */}
      <div className="flex border-b border-[#1e1e3a] overflow-x-auto">
        {(Object.keys(tabLabels) as HomepageTab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveHomeTab(tab)}
            className={`flex-shrink-0 px-3 py-1 text-[9px] font-bold whitespace-nowrap transition-all ${
              activeHomeTab === tab
                ? "text-[#e94560] border-b-2 border-[#e94560] bg-[#e9456010]"
                : "text-[#9999bb] hover:text-[#e8e8f0]"
            }`}
          >
            {tabLabels[tab]}
            {boardTotalBadge(totals[tab]) !== null && (
              <span className="ml-1 text-[8px] text-[#555577]">
                {boardTotalBadge(totals[tab])}
              </span>
            )}
          </button>
        ))}
        <button
          onClick={() => fetchContent(activeHomeTab)}
          className="ml-auto mr-1 flex items-center gap-0.5 text-[9px] text-[#555577] hover:text-[#9999bb] transition-all"
          title="새로고침"
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M23 4v6h-6"/>
            <path d="M1 20v-6h6"/>
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
          </svg>
        </button>
      </div>

      {/* 콘텐츠 */}
      <div className="flex-1 overflow-y-auto p-1">
        {loading && (
          <div className="flex flex-col gap-1 p-1">
            {[0, 1, 2].map((i) => (
              <div key={i} className="rounded border border-[#2a2a4a] bg-[#16213e] px-2 py-1.5 flex flex-col gap-1.5">
                <div className="skeleton" style={{ width: "72%", height: 9 }} />
                <div className="skeleton" style={{ width: "40%", height: 7 }} />
              </div>
            ))}
          </div>
        )}

        {error && !loading && (
          <div className="state-wrap state-error">
            <div className="state-icon">⚠️</div>
            <div className="state-title">연결 오류</div>
            <div className="state-hint">{error}</div>
            <button className="state-retry" onClick={() => fetchContent(activeHomeTab)}>
              다시 시도
            </button>
          </div>
        )}

        {!loading && !error && data && data.items.length === 0 && (
          <div className="state-wrap">
            <div className="state-icon">📄</div>
            <div className="state-title">데이터가 없습니다</div>
          </div>
        )}

        {!loading && !error && data && data.items.length > 0 && (
          <div className="flex flex-col gap-1">
            {data.items.map((post) => (
              <div
                key={post.id}
                className="bg-[#16213e] rounded border border-[#2a2a4a] px-2 py-1.5 hover:border-[#e94560] cursor-pointer transition-all"
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[11px] text-[#e8e8f0] leading-tight line-clamp-1">
                    {post.subject}
                  </span>
                  {post.category && (
                    <span className="flex-shrink-0 text-[8px] px-1 py-0.5 rounded bg-[#2a2a4a] text-[#9999bb]">
                      {post.category}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  {post.author && (
                    <span className="text-[9px] text-[#555577]">{post.author}</span>
                  )}
                  <span className="text-[9px] text-[#555577]">
                    {formatDate(post.created_at)}
                  </span>
                  <span className="text-[9px] text-[#3a3a5a]">조회 {post.views}</span>
                </div>
              </div>
            ))}
            {/* 페이지 정보 */}
            <div className="text-[9px] text-[#3a3a5a] text-right pr-1 mt-0.5">
              총 {data.total.toLocaleString("ko-KR")}건
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── 메인 InfoTabs ─────────────────────────────────────────────────────────────

type MainTab = "financial" | "news" | "disclosure" | "memo" | "homepage";

interface InfoTabsProps {
  code?: string;
}

const memoStore = () =>
  typeof window === "undefined" ? null : window.localStorage;

export default function InfoTabs({ code = "005930" }: InfoTabsProps) {
  const [activeTab, setActiveTab] = useState<MainTab>("financial");
  // ★손박음 노트를 기본값으로 세우지 않는다★ 종전에는 특정 종목의 매매 노트(목표·
  //   손절 수치까지)가 박혀 있어, 고객이 한 글자도 쓰지 않았는데 ⟪고객의 메모⟫ 칸에
  //   남의 매매 판단이 적혀 있었고, 보고 있는 종목이 바뀌어도 그대로였다.
  const [memo, setMemo] = useState("");
  const [memoNote, setMemoNote] = useState("");

  // ★종목이 바뀌면 그 종목의 메모를 되찾는다★ — 「종목별」 이라고 적어 둔 그대로.
  useEffect(() => {
    setMemo(loadStockMemo(memoStore(), code));
    setMemoNote("");
  }, [code]);

  const handleMemoSave = useCallback(() => {
    setMemoNote(saveStockMemo(memoStore(), code, memo).note);
  }, [code, memo]);

  const tabs: { key: MainTab; label: string }[] = [
    { key: "financial", label: "재무" },
    { key: "news", label: "뉴스" },
    { key: "disclosure", label: "공시" },
    { key: "memo", label: "메모" },
    { key: "homepage", label: "홈페이지" },
  ];

  return (
    <div className="panel h-full flex flex-col">
      {/* Tabs */}
      <div className="flex border-b border-[#2a2a4a]">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 py-1.5 text-[11px] font-bold transition-all ${
              activeTab === tab.key ? "tab-active" : "tab-inactive hover:text-[#e8e8f0]"
            }`}
          >
            {tab.label}
            {tab.key === "homepage" && (
              <span className="ml-0.5 text-[8px] align-super text-[#e94560]">●</span>
            )}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {/* ─── 재무정보 ─────────────────────────────────────────── */}
        {activeTab === "financial" && (
          <div className="flex flex-col gap-1 h-full">
            <a
              href={`https://finance.naver.com/item/main.naver?code=${code}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-[#4a9eff] hover:underline"
            >
              📊 네이버 금융 — {code} 재무정보 →
            </a>
            <iframe
              src={`https://navercomp.wisereport.co.kr/v2/company/c1010001.aspx?cmp_cd=${code}`}
              className="flex-1 rounded border border-[#2a2a4a]"
              style={{ minHeight: "200px", background: "#fff" }}
              title="재무정보"
            />
          </div>
        )}

        {/* ─── 뉴스 ─────────────────────────────────────────────── */}
        {activeTab === "news" && (
          <div className="flex flex-col gap-1 h-full">
            <a
              href={`https://finance.naver.com/item/news.naver?code=${code}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-[#4a9eff] hover:underline"
            >
              📰 네이버 금융 — {code} 뉴스 →
            </a>
            <iframe
              src={`https://finance.naver.com/item/news.naver?code=${code}`}
              className="flex-1 rounded border border-[#2a2a4a]"
              style={{ minHeight: "200px", background: "#fff" }}
              title="뉴스"
            />
          </div>
        )}

        {/* ─── 공시 ─────────────────────────────────────────────── */}
        {activeTab === "disclosure" && (
          <div className="flex flex-col gap-1 h-full">
            <a
              href={`https://dart.fss.or.kr/dsab007/main.do?option=corp&textCrpNm=${code}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-[#4a9eff] hover:underline"
            >
              📋 DART — {code} 공시 →
            </a>
            <iframe
              src={`https://dart.fss.or.kr/dsab007/main.do?option=corp&textCrpNm=${code}`}
              className="flex-1 rounded border border-[#2a2a4a]"
              style={{ minHeight: "200px", background: "#fff" }}
              title="공시"
            />
          </div>
        )}

        {/* ─── 메모 ─────────────────────────────────────────────── */}
        {activeTab === "memo" && (
          <div className="flex flex-col h-full gap-2">
            <div className="text-[10px] text-[#9999bb]">종목별 투자 노트 — {code}</div>
            <textarea
              value={memo}
              onChange={(e) => { setMemo(e.target.value); setMemoNote(""); }}
              className="input-dark text-[11px] p-2 rounded resize-none flex-1 leading-relaxed"
              style={{ minHeight: "120px" }}
              placeholder="종목에 대한 분석, 메모를 입력하세요..."
            />
            {/* ★어디에 적히는지 적는다★ 「저장했습니다」 만 적으면 다른 기기에서 찾는다. */}
            <div className="text-[9px] text-[#555577] leading-tight">
              {STOCK_MEMO_WHERE_NOTE}
            </div>
            {memoNote && (
              <div className="text-[10px] text-[#9999bb]">{memoNote}</div>
            )}
            <button
              onClick={handleMemoSave}
              className="py-1 rounded text-[11px] font-bold bg-[#e94560] text-white hover:bg-[#cc3a50] transition-all"
            >
              저장
            </button>
          </div>
        )}

        {/* ─── 홈페이지 연동 ────────────────────────────────────── */}
        {activeTab === "homepage" && (
          <div className="h-full -m-2">
            <HomepageContent />
          </div>
        )}
      </div>
    </div>
  );
}
