import { useState, useEffect } from "react";
import { authFetch, loadTokens } from "@/lib/auth";
import {
  instanceDashboardView,
  instanceRowView,
  type InstanceDashboardRaw,
} from "@/lib/instanceDashboardView";
import { assetClassLabel, liveOrderBlockedNotice } from "@/lib/liveOrderBlockedNotice";
import { brokerConnectSupport, instanceStartLock } from "@/lib/brokerConnectSupport";
import { instanceStartVerdict } from "@/lib/instanceStartResult";
import { instanceStopVerdict } from "@/lib/instanceStopResult";
import { instanceBrokerName } from "@/lib/instanceBrokerName";
import { instanceStrategyCountView } from "@/lib/instanceStrategyCount";
import { SCHEDULED_STRATEGY_LIST_PATH } from "@/lib/scheduledStrategyList";
import { instanceAddGuide, INSTANCE_ADD_OPEN_BUTTON_LABEL } from "@/lib/instanceAddGuide";
import { instanceListEmptyView } from "@/lib/instanceListEmptyState";

interface Instance {
  id: string;
  name: string;
  broker_type: string;
  broker_label: string;
  account_no: string;
  is_mock: boolean;
  status: string;
  // ★모르면 `null`★ `GET /api/instances` 는 이 세 칸을 ⟪한 칸도 싣지 않고⟫,
  //   대시보드도 ⟪잔고를 읽지 못한 계좌⟫ 에는 `null` 을 싣는다(§178).
  total_asset: number | null;
  today_pnl: number | null;
  today_pnl_rate: number | null;
  // ★`strategies_count`·`strategies_running` 두 칸을 ⟪뺐다⟫(2026-10-17)★
  //   그 두 수의 뿌리인 `instance_strategies` 매핑표는 ⟪엔진이 0곳에서 읽고⟫
  //   ⟪고객 쪽에서 줄을 넣는 길도 0곳⟫ 이라 언제나 비어 있었다 — 그래서 이 카드는
  //   예약매매 전략을 열 개 돌리는 계좌에서도 「전략 0/0 실행중」 을 적었다.
  //   지금은 ⟪엔진이 실제로 쥔 목록⟫ 을 세는 한 벌(`lib/instanceStrategyCount`)이
  //   그 줄을 낸다(근거는 그 머리말).
  // 자산군 — 서버가 일곱 가지를 보낸다(`instances.py:207`). 국내 선물·옵션
  // (`kr_futures`·`kr_options`)은 PC 에서만 만들 수 있지만 목록에는 그대로 뜬다.
  asset_class?: string;
}

// 백엔드 GET /api/instances 응답 원형 (InstanceResponse — 필드 누락 대비 전부 옵셔널)
interface RawInstance {
  id: number | string;
  name?: string;
  broker_type?: string;
  broker_label?: string;
  asset_class?: string;
  account_no?: string;
  is_mock?: boolean;
  status?: string;
  runtime_status?: string | null;
  total_asset?: number | null;
  today_pnl?: number | null;
  today_pnl_rate?: number | null;
  // ★`strategies`·`strategies_count`·`strategies_running` 을 ⟪안 읽는다⟫★
  //   서버는 `strategies`(= `instance_strategies`)를 계속 싣지만 ⟪엔진이 0곳에서
  //   읽는 표⟫ 라 화면이 그것으로 ⟪몇 개가 돈다⟫ 를 말할 수 없다
  //   (까닭은 `lib/instanceStrategyCount` 머리말).
}

// 대시보드 응답의 인스턴스별 요약 (instance_manager.get_dashboard → instances[])
interface InstanceSummary {
  id: number | string;
  // ★`null` = 그 계좌의 잔고를 읽지 못했다★ (중지 중 · 조회 실패 · 코인 손익 없음)
  asset?: number | null;
  pnl?: number | null;
  pnl_rate?: number | null;
}

// 백엔드 응답 → 패널 표시 모델 정규화. 누락 필드는 0/빈값 — 가짜 데이터 생성 금지(정직 원칙).
function normalizeInstance(raw: RawInstance): Instance {
  const brokerType = raw.broker_type ?? "";
  return {
    id: String(raw.id),
    name: raw.name ?? "",
    broker_type: brokerType,
    broker_label: instanceBrokerName(brokerType, raw.broker_label),
    account_no: raw.account_no ?? "",
    is_mock: Boolean(raw.is_mock),
    status: raw.runtime_status ?? raw.status ?? "stopped",
    // ★수를 지어내지 않는다★ `_to_response` 에 이 세 칸이 ⟪없다⟫ — 종전 `?? 0` 은
    //   ⟪죽은 문⟫ 이 아니라 ★언제나 타는 문★ 이어서 모든 줄이 「0원 · +0원 (+0.00%)」
    //   을 ⟪상승 빨강⟫ 으로 적었다. 수는 대시보드 응답이 올 때만 들어온다.
    total_asset: raw.total_asset ?? null,
    today_pnl: raw.today_pnl ?? null,
    today_pnl_rate: raw.today_pnl_rate ?? null,
    asset_class: raw.asset_class,
  };
}

// ★자산군 이름표는 이 화면이 갖지 않는다★ 종전 이 자리의 표는 다섯 칸이라
//   서버가 보내는 `kr_futures`·`kr_options`(PC 에서 만든 KIS 선물옵션 계좌)가
//   뱃지에 **영문 코드 그대로** 찍혔다. 일곱 칸 한 벌은
//   `@/lib/liveOrderBlockedNotice` 의 `assetClassLabel` 이고 PC·폰·백엔드와
//   같은 글자다(§178 — 모르는 값은 지어내지 않고 받은 값을 그대로 적는다).

// ★증권사 이름표도 이 화면이 갖지 않는다(2026-10-17)★ 종전 이 자리의 표는 13줄이라
//   그 밖의 `broker_type` 으로 만들어진 계좌는 뱃지에 **영문 소문자 id 그대로** 찍혔다
//   — 「daishin」·「nh」·「mirae」·「binance_spot」·「nxt」 꼴이다. 백엔드
//   `GET /api/instances` 가 `broker_label` 칸을 ★0건★ 싣기 때문에 그 폴백은
//   ⟪죽은 문⟫ 이 아니라 ★언제나 타는 문★ 이다.
//   ★같은 값이 사유 상자의 머리말로도 쓰인다★ 아래 `brokerConnectSupport(id, name)` 이
//   「<이름> 는 …」 으로 문장 머리를 세우므로, 이름이 없으면 사유가 「nxt 는 …」 이었다.
//   한 벌은 `@/lib/instanceBrokerName` 이고 이름의 출처는 ★백엔드 두 표★ 다
//   (`public_candles.py` `_BROKER_LABEL` · `venues.py` `VENUES['nxt'].name`) —
//   ★종전 13줄은 한 글자도 바뀌지 않았다★(220px 열에서 지금 서 있는 줄은 0픽셀이다).

const BROKER_COLORS: Record<string, string> = {
  kiwoom: "#FF6B35",
  hantu: "#00AAFF",
  mock: "#9999bb",
  db: "#7B61FF",
  nhana: "#00CC88",
  samsung: "#1428A0",
  ebest: "#E94560",
  miraeasset: "#FF231F",
  toss: "#3182F6",
};

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  running: { label: "실행중", color: "#00CC88" },
  paused: { label: "일시정지", color: "#FFB800" },
  stopped: { label: "중지", color: "#9999bb" },
  error: { label: "오류", color: "#FF231F" },
};

interface Props {
  selectedInstanceId: string;
  onSelectInstance: (id: string) => void;
}

export default function MultiInstancePanel({ selectedInstanceId, onSelectInstance }: Props) {
  const [instances, setInstances] = useState<Instance[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  // 「새 인스턴스 추가」 창에 적을 전문 — 순수 한 벌이라 서버를 0회 부른다.
  const addGuide = instanceAddGuide();
  // ★씨앗값을 수로 두지 않는다(§178)★ 종전에는 `{ total_asset: 0, … }` 로 세워
  //   ⟪미로그인·조회 실패·첫 그림⟫ 회에도 「전체 자산 0원 · 오늘 +0원 · +0.00%」 가
  //   ★상승 빨강★ 으로 섰다. `null` = ⟪아직 받지 못했다⟫ 다 — 판정·글자·색은
  //   한 벌 `instanceDashboardView` 가 낸다.
  const [dashboard, setDashboard] = useState<InstanceDashboardRaw | null>(null);
  // ★⟪엔진이 실제로 쥔 전략 목록⟫★ 카드의 「전략 …」 한 줄은 이 답에서만 난다.
  //   `null` = 아직 받지 못했다 — 그 회에는 수를 적지 않는다(한 벌이 `—` 를 낸다).
  const [strategyRaw, setStrategyRaw] = useState<unknown>(null);
  const [strategyLoading, setStrategyLoading] = useState(true);
  const [strategyFailed, setStrategyFailed] = useState(false);
  const [loggedIn, setLoggedIn] = useState(true);
  // ★⟪못 읽은 회⟫ 와 ⟪정말 0건⟫ 을 가르는 두 깃발★ 종전에는 이 둘이 없어
  //   목록이 `[]` 인 까닭(미로그인·불러오는 중·조회 실패·정말 0건)이 화면에서
  //   ★전부 같은 빈 기둥★ 이었다. 판정·글자는 한 벌(`instanceListEmptyView`)이 낸다.
  const [instancesLoading, setInstancesLoading] = useState(true);
  const [instancesFailed, setInstancesFailed] = useState(false);
  // ★빈 자리의 판정·글자★ 네 갈래(미로그인·불러오는 중·못 받음·정말 0건)를 가른다 —
  //   화면은 문장을 짓지 않는다(계약시험이 센다).
  const listEmpty = instanceListEmptyView({
    count: instances.length,
    loggedIn,
    loading: instancesLoading,
    failed: instancesFailed,
  });

  // 백엔드(config.API_BASE)에서 인스턴스 목록 로드
  // ※ 이전에는 BRIDGE_URL(키움 브리지, localhost:5000)로 잘못 호출되어 항상 빈 목록이었음.
  //   인증은 auth.ts 표준 경로(authFetch: Bearer 자동 부착 + 401 시 refresh 후 1회 재시도).
  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!loadTokens()) {
        // 미로그인 — 빈 목록 유지 (가짜 데이터 노출 금지)
        if (!cancelled) {
          setLoggedIn(false);
          setStrategyLoading(false);
          setInstancesLoading(false);
        }
        return;
      }

      // 1) 인스턴스 목록
      // ★실패를 ⟪0건⟫ 으로 뭉개지 않는다(§178)★ 401·HTTP 실패·네트워크 끊김·배열이
      //   아닌 본문은 ⟪계좌가 없다⟫ 가 아니라 ⟪모른다⟫ 다 — 빈 자리가 그 사유를
      //   적고, 그 회에는 [새 인스턴스 추가] 단추를 내지 않는다(또 등록하러 가게 된다).
      try {
        const res = await authFetch("/api/instances");
        if (res.status === 401 || res.status === 403) {
          if (!cancelled) setLoggedIn(false);
        } else if (!res.ok) {
          if (!cancelled) setInstancesFailed(true);
        } else {
          const data = await res.json().catch(() => null);
          if (!cancelled) {
            if (Array.isArray(data)) setInstances((data as RawInstance[]).map(normalizeInstance));
            else setInstancesFailed(true);
          }
        }
      } catch {
        if (!cancelled) setInstancesFailed(true);
      } finally {
        if (!cancelled) setInstancesLoading(false);
      }

      // 2) 통합 대시보드 (합산 + 인스턴스별 자산/수익 요약 병합)
      try {
        const res = await authFetch("/api/instances/dashboard");
        const data = res.ok ? await res.json() : null;
        if (!cancelled && data) {
          // ★받은 것을 그대로 쥔다★ `?? 0` 으로 메우지 않는다 — 칸이 비면 한 벌이
          //   그 칸만 가리고 사유를 적는다(구명칭 폴백도 그 한 벌 안에 있다).
          setDashboard(data as InstanceDashboardRaw);
          const summaries: InstanceSummary[] = Array.isArray(data.instances) ? data.instances : [];
          if (summaries.length > 0) {
            setInstances((prev) =>
              prev.map((inst) => {
                const s = summaries.find((x) => String(x.id) === inst.id);
                if (!s) return inst;
                return {
                  ...inst,
                  total_asset: s.asset ?? inst.total_asset,
                  today_pnl: s.pnl ?? inst.today_pnl,
                  today_pnl_rate: s.pnl_rate ?? inst.today_pnl_rate,
                };
              })
            );
          }
        }
      } catch { /* 네트워크 실패 — 기본값 유지 */ }

      // 3) ★엔진이 실제로 쥔 전략 목록★ — 카드의 「전략 …」 줄은 여기서만 난다.
      //    종전 그 줄의 뿌리(`instance_strategies`)는 ⟪엔진이 0곳에서 읽는⟫ 표였다
      //    (까닭은 `lib/instanceStrategyCount` 머리말). 실패·401 을 ⟪0건⟫ 으로
      //    뭉개지 않는다 — 한 벌이 그 회에 `—` 와 사유를 낸다(§178).
      try {
        const res = await authFetch(SCHEDULED_STRATEGY_LIST_PATH);
        if (cancelled) return;
        if (res.status === 401 || res.status === 403) {
          setLoggedIn(false);
          setStrategyRaw(null);
        } else if (!res.ok) {
          setStrategyFailed(true);
          setStrategyRaw(null);
        } else {
          const data = await res.json().catch(() => null);
          if (cancelled) return;
          if (data === null) {
            setStrategyFailed(true);
            setStrategyRaw(null);
          } else {
            setStrategyRaw(data);
          }
        }
      } catch {
        if (!cancelled) {
          setStrategyFailed(true);
          setStrategyRaw(null);
        }
      } finally {
        if (!cancelled) setStrategyLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, []);

  // 2026-07: 이전엔 로컬 상태만 플립해 백엔드 호출 없이 '실행중'으로 표시됐음
  // (가짜 상태 노출). 실제 백엔드 start/stop API 를 호출하고 응답 후 상태 반영.
  const [togglingId, setTogglingId] = useState<string | null>(null);
  // ★[시작]·[정지] 결과 한 줄★ 서버가 HTTP 200 으로 내려보내는 ⟪안 켜졌다⟫·⟪키가
  //   거절됐다⟫·⟪곧 스스로 중지된다⟫·★⟪완전히 멈추지 않았다⟫★ 를 적는 자리.
  //   판정·글자는 한 벌(`instanceStartVerdict`·`instanceStopVerdict`)이 낸다
  //   (이 화면은 문장을 짓지 않는다 · 시험이 센다). `null` = 적을 말이 없다.
  const [startNote, setStartNote] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const toggleStatus = async (id: string) => {
    if (togglingId) return;
    const inst = instances.find((i) => i.id === id);
    if (!inst) return;
    const action = inst.status === "running" ? "stop" : "start";
    setTogglingId(id);
    // 앞 회의 쪽지는 지운다 — 새 요청의 답이 아닌 글자를 남겨 두지 않는다.
    setStartNote(null);
    try {
      const res = await authFetch(`/api/instances/${id}/${action}`, { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      // ★HTTP 200 이 ⟪시작됐다⟫ 가 아니다★ `start_instance` 는 실패해도 200 에
      //   `{status:'error', reason}` 을 싣고, 켜진 회에도 `auth_note`·`market_note`
      //   를 함께 싣는다. 그 본문을 ⟪읽고 그대로 옮긴다⟫ — 본문이 없거나 JSON 이
      //   아니면 한 벌이 ⟪모른다⟫ 로 받는다(§178 · 지어내지 않는다).
      // ★한 벌이 ⟪돌고 있는가⟫ 도 같이 낸다★ 목록 재조회가 실패한 회에 쓸 값이다.
      // ★[정지] 도 똑같다★ `stop_instance` 는 못 멈춰도 200 에
      //   `{status:'stop_failed', reason}` 을 싣고, 그 갈래 하나(코인 봇이 아직 도는
      //   회)는 DB 를 이미 'stopped' 로 커밋해 ★목록만 보면 멈춘 것처럼 보인다★.
      let startRunning: boolean | null = null;
      let stopStopped: boolean | null = null;
      let body: unknown = null;
      try { body = await res.json(); } catch { /* 본문 없음·JSON 아님 — ⟪모른다⟫ */ }
      if (action === "start") {
        const verdict = instanceStartVerdict(body as Parameters<typeof instanceStartVerdict>[0]);
        startRunning = verdict.running;
        if (!verdict.ok) setStartNote({ id, text: verdict.text, ok: verdict.ok });
      } else {
        const verdict = instanceStopVerdict(body as Parameters<typeof instanceStopVerdict>[0]);
        stopStopped = verdict.stopped;
        if (!verdict.ok) setStartNote({ id, text: verdict.text, ok: verdict.ok });
      }
      // 서버 판정 상태로 반영 (start 실패 시 서버가 error 상태를 주므로 재조회가 정확)
      const fresh = await authFetch("/api/instances");
      if (fresh.ok) {
        const data = await fresh.json();
        if (Array.isArray(data)) setInstances((data as RawInstance[]).map(normalizeInstance));
      } else if (action === "start") {
        // ★재조회가 실패한 회에 ⟪실행중⟫ 을 지어내지 않는다(§178)★ 종전에는 이 갈래가
        //   언제나 'running' 을 적어, 서버가 「안 켜졌다」 고 답한 계좌까지 초록으로
        //   세웠다. 한 벌이 ⟪돌고 있지 않다⟫ 고 판정한 회는 ★손대지 않는다★.
        if (startRunning) {
          setInstances((prev) => prev.map((i) => i.id === id ? { ...i, status: "running" } : i));
        }
      } else {
        // ★재조회가 실패한 회에 ⟪멈췄다⟫ 를 지어내지 않는다(§178)★ 종전에는 이 갈래가
        //   언제나 'paused' 를 적어, 서버가 「완전히 멈추지 않았다」 고 답한 계좌까지
        //   멈춘 것으로 세웠다. 한 벌이 ⟪안 멈췄다⟫ 고 판정한 회는 ★손대지 않는다★.
        if (stopStopped) {
          setInstances((prev) => prev.map((i) => i.id === id ? { ...i, status: "paused" } : i));
        }
      }
    } catch {
      // 실패 — 상태를 바꾸지 않는다 (성공 가정 금지)
      alert(`인스턴스 ${action === "start" ? "시작" : "정지"} 실패 — 로그인/백엔드 연결을 확인하세요.`);
    } finally {
      setTogglingId(null);
    }
  };
  void togglingId;

  // ★판정과 글자를 같은 한 벌에서 낸다★ 갈라지면 화면이 또 거짓을 말한다.
  const dash = instanceDashboardView(dashboard);

  return (
    <div className="flex flex-col h-full" style={{ background: "#13132a" }}>
      {/* 통합 대시보드 헤더 */}
      {/* ★모르는 것을 수로 적지 않는다(§178)★ 네 칸의 글자·색·사유는 한 벌
          `instanceDashboardView` 가 낸다 — 이 화면은 `fmt`·`toFixed`·`"+"`·색코드를
          제가 짓지 않는다(시험이 센다). ⟪초록 깜빡이는 점⟫ 도 ⟪실행 수를 받은 회⟫
          에만 그린다 — 종전에는 조건이 0개여서 「0/0 실행」 옆에서 깜빡였다. */}
      <div
        className="px-3 py-2 border-b border-[#2a2a4a]"
        style={{ background: "linear-gradient(135deg, #1a1a3e, #16213e)" }}
        title={dash.title || undefined}
      >
        <div className="text-[9px] text-[#9999bb] uppercase tracking-wider mb-1">통합 대시보드</div>
        <div className="flex items-baseline gap-3">
          <div>
            <div className="text-[10px] text-[#9999bb]">전체 자산</div>
            <div className="text-sm font-bold font-mono" style={{ color: dash.assetColor }}>
              {dash.assetText}
              {dash.assetKnown && <span className="text-[9px] text-[#9999bb] ml-0.5">원</span>}
            </div>
          </div>
          <div className="w-px h-6 bg-[#2a2a4a]" />
          <div>
            <div className="text-[10px] text-[#9999bb]">오늘 수익</div>
            <div className="text-sm font-bold font-mono" style={{ color: dash.pnlColor }}>
              {dash.pnlText}
              {dash.pnlKnown && <span className="text-[9px] ml-0.5">원</span>}
            </div>
          </div>
          <div className="w-px h-6 bg-[#2a2a4a]" />
          <div>
            <div className="text-[10px] text-[#9999bb]">수익률</div>
            <div className="text-sm font-bold font-mono" style={{ color: dash.rateColor }}>
              {dash.rateText}
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <span className="text-[9px] text-[#9999bb]">{dash.runText}</span>
            {dash.runKnown && (
              <div className="w-1.5 h-1.5 rounded-full bg-[#00CC88] animate-pulse" />
            )}
          </div>
        </div>
      </div>

      {/* 인스턴스 목록 */}
      <div className="flex-1 overflow-y-auto" style={{ minHeight: 0 }}>
        {/* ★빈 자리 — ⟪왜 비었는가⟫ 를 적는다★ 종전에는 이 자리가 `instances.map`
            ★하나★ 여서, 계좌가 0건인 고객도·목록을 못 받은 고객도 ⟪아무 글자 없는
            빈 기둥⟫ 을 봤다(무엇이 없는지도, 어디서 만드는지도 0글자였다).
            ★글자·판정은 한 벌(`instanceListEmptyView`)이 낸다★ — ⟪정말 0건⟫ 인 회에만
            `instanceAddGuide` 가 짚는 PC·폰의 그 자리를 그대로 적고, 못 읽은 회에는
            ⟪0건⟫ 이라 단정하지 않고 사유만 적는다(§178). 줄이 하나라도 있으면 0픽셀이다. */}
        {listEmpty.kind !== "ready" && (
          <div className="px-3 py-4">
            <div className="text-[10px] font-bold leading-relaxed text-[#e8e8f0] break-words">
              {listEmpty.text}
            </div>
            {listEmpty.steps.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {listEmpty.steps.map((step) => (
                  <div
                    key={step.device}
                    className="rounded px-2 py-1.5"
                    style={{ background: "#0d0d1e", border: "1px solid #2a2a4a" }}
                  >
                    <div className="text-[10px] font-bold text-[#e8e8f0]">{step.device}</div>
                    <div className="text-[10px] leading-relaxed text-[#9999bb] break-words">
                      {step.where}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {listEmpty.note && (
              <div className="mt-2 text-[9px] leading-relaxed text-[#7777a0] break-words">
                {listEmpty.note}
              </div>
            )}
          </div>
        )}
        {instances.map((inst) => {
          const isSelected = inst.id === selectedInstanceId;
          const status = STATUS_LABELS[inst.status] ?? { label: inst.status, color: "#9999bb" };
          const brokerColor = BROKER_COLORS[inst.broker_type] ?? "#9999bb";
          // ★판정과 글자를 같은 한 벌에서 낸다★ 갈라지면 줄이 또 거짓을 말한다.
          const row = instanceRowView({
            asset: inst.total_asset,
            pnl: inst.today_pnl,
            pnlRate: inst.today_pnl_rate,
          });
          // ★주문이 «전송되지 않는» 자산군★ 국내 선물·옵션은 `_LIVE_ORDER_ENABLED=False`
          //   라 조건이 맞아도 주문이 나가지 않는다(모의도 같다). broker 는 붙어서
          //   시세·잔고·전략 가동은 실제로 되므로 [시작] 은 막지 않고 사실만 적는다(§178).
          const noOrder = liveOrderBlockedNotice(inst.asset_class);
          // ★⟪증권사 자체에 닿을 곳이 없는⟫ 계좌★ 백엔드 `STOCK_NO_ENDPOINT` 에 걸리는
          //   국내주식 증권사(삼성·미래에셋·대신·NH)로 ⟪이미 만들어져 있는⟫ 행이다.
          //   그 계좌는 [시작] 이 HTTP 200 + `status:"running"` 으로 돌아오지만
          //   broker 가 `None` 이라 시세·잔고·주문이 ★한 건도★ 닿지 않는다(PC
          //   `deadInstanceNotice` 가 그 경로를 끝까지 따라가 적어 둔 그 자리다).
          //   ★판정·글자를 이 화면이 짓지 않는다★ 한 벌(`brokerConnectSupport`)이 낸다 —
          //   어댑터가 붙는 날 그 한 벌에서 빠지면 이 줄도 같이 ★0픽셀★ 이 된다.
          //   붙는 증권사에는 `note` 가 `''` 다(없는 경고를 만들지 않는다).
          const connect = brokerConnectSupport(inst.broker_type, inst.broker_label);
          // ★그 계좌의 [시작] 은 ⟪잠근다⟫ — 눌러 봐야 초록 「실행중」 이라는 거짓말이
          //   하나 느는 것이 전부다(PC 는 2026-09-06 부터 잠가 두었다).
          //   ★그런데 이 단추는 [시작]·[정지] ⟪겸용 토글⟫ 이다★ 통째로 잠그면 이미
          //   켜져 있는 계좌를 고객이 ⟪멈출 수 없다⟫ — 그래서 한 벌이 ⟪[정지] 로
          //   쓰이는 회⟫ 를 빼고 판정한다(`toggleStatus` 와 ★같은 문★ 이다).
          //   사유는 단추 `title` 에 단다 — 줄 아래 사유 상자가 ⟪왜 안 닿는가⟫ 를
          //   이미 적으므로 같은 자리에서 같은 말을 두 번 하지 않는다(PC 와 같은 길).
          const startLock = instanceStartLock({ brokerId: inst.broker_type, status: inst.status });
          // ★이 계좌에서 ⟪엔진이 쥔⟫ 전략이 몇인가★ 판정·글자는 한 벌이 낸다 —
          //   모르는 회(미로그인·불러오는 중·못 받은 회)는 수가 아니라 `—` 다.
          const stg = instanceStrategyCountView({
            loggedIn,
            loading: strategyLoading,
            failed: strategyFailed,
            raw: strategyRaw,
            instanceId: inst.id,
          });

          return (
            <div
              key={inst.id}
              onClick={() => onSelectInstance(inst.id)}
              className="px-3 py-2 border-b border-[#1e1e3a] cursor-pointer transition-all"
              style={{
                background: isSelected ? "#1e1e4a" : "transparent",
                borderLeft: isSelected ? `3px solid ${brokerColor}` : "3px solid transparent",
              }}
            >
              {/* 인스턴스 헤더 */}
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-1.5">
                  {/* 브로커 뱃지 */}
                  <div
                    className="text-[8px] font-bold px-1.5 py-0.5 rounded"
                    style={{ background: brokerColor + "22", color: brokerColor, border: `1px solid ${brokerColor}44` }}
                  >
                    {inst.broker_label}
                  </div>
                  {/* ★사유 꼬리표 — 증권사 뱃지 바로 옆★ 목록을 훑을 때
                      ⟪누르기 전에⟫ 보여야 뜻이 있다. ★글자를 이 화면이 짓지 않는다★
                      한 벌(`brokerConnectSupport`)이 ⟪사유마다⟫ 제 글자를 들고 온다 —
                      ⟪연동이 아직 안 된 증권사⟫ 는 「미연동」 이고, ⟪증권사가 아니라
                      거래소(ATS)⟫ 는 「거래소」 다(PC·폰 꼬리표와 글자가 같다).
                      거래소 줄에 「미연동」 을 달면 ⟪연동을 기다리면 되는 것⟫ 으로
                      읽힌다 — 기다릴 것이 0이다(§178).
                      색은 이 패널이 이미 쓰는 그 호박색이다(★새 색 0개★ — 아래
                      사유 상자·⊘ 자산군 뱃지와 같은 두 값). 붙는 증권사에는 0픽셀. */}
                  {connect.badge !== "" && (
                    <div
                      className="text-[8px] font-bold px-1 py-0.5 rounded"
                      style={{ background: "#3a2f0a", color: "#e5b94e" }}
                    >
                      {connect.badge}
                    </div>
                  )}
                  {/* 자산군 뱃지 — 일곱 칸 한 벌(`assetClassLabel`). 주문이 전송되지
                      않는 자산군이면 ⊘ 를 앞에 세워 목록을 훑을 때 눈에 걸리게 한다
                      (표식·색은 PC·폰과 같은 한 벌 · 아래 전문이 뜻을 적는다). */}
                  {inst.asset_class && (
                    <div
                      className="text-[8px] px-1 py-0.5 rounded"
                      style={
                        noOrder
                          ? { background: "#3a2f0a", color: "#e5b94e" }
                          : { background: "#2a2a4a", color: "#9999bb" }
                      }
                    >
                      {noOrder ? `${noOrder.mark} ` : ""}
                      {assetClassLabel(inst.asset_class)}
                    </div>
                  )}
                  {inst.is_mock && (
                    <div className="text-[8px] px-1 py-0.5 rounded bg-[#2a2a4a] text-[#9999bb]">
                      모의
                    </div>
                  )}
                </div>
                {/* 상태 토글 버튼 */}
                <button
                  onClick={(e) => { e.stopPropagation(); toggleStatus(inst.id); }}
                  disabled={startLock.locked}
                  title={startLock.title || undefined}
                  className={
                    "flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded transition-all "
                    + (startLock.locked ? "cursor-not-allowed" : "hover:opacity-80")
                  }
                  style={{
                    background: status.color + "22",
                    color: status.color,
                    opacity: startLock.locked ? 0.45 : 1,
                  }}
                >
                  <div
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      background: status.color,
                      animation: inst.status === "running" ? "pulse 2s infinite" : "none",
                    }}
                  />
                  {status.label}
                </button>
              </div>

              {/* 인스턴스 이름 + 계좌 */}
              <div className="flex items-baseline justify-between">
                <div>
                  <div className="text-[11px] text-white font-medium">{inst.name}</div>
                  <div className="text-[9px] text-[#9999bb]">계좌 {inst.account_no}</div>
                </div>
              </div>

              {/* 자산 + 수익 */}
              {/* ★모르는 것을 수로 적지 않는다(§178)★ 글자·색·사유는 한 벌
                  `instanceRowView` 가 낸다 — 이 화면은 `toFixed`·`"+"`·색코드를 제가
                  짓지 않는다(시험이 센다). 종전에는 ⟪중지 중인 계좌⟫·⟪잔고 조회가
                  실패한 계좌⟫ 도 「자산 0원 · +0원 (+0.00%)」 을 ★상승 빨강★ 으로
                  적었다. */}
              <div
                className="flex items-center justify-between mt-1.5"
                title={row.title || undefined}
              >
                <div className="text-[10px]">
                  <span className="text-[#9999bb] mr-1">자산</span>
                  <span className="font-mono" style={{ color: row.assetColor }}>
                    {row.assetText}
                  </span>
                </div>
                <div
                  className="text-[10px] font-bold font-mono"
                  style={{ color: row.pnlColor }}
                >
                  {row.pnlText}
                  <span className="text-[9px] ml-0.5">{row.rateText}</span>
                </div>
              </div>

              {/* 전략 현황 — ★엔진이 실제로 쥔 목록⟫ 에서 센다(한 벌 몫) */}
              <div className="flex items-center gap-2 mt-1">
                <div className="text-[9px] text-[#9999bb]" title={stg.reason || undefined}>
                  {stg.text}
                </div>
                {/* 진행 바 — ★모르는 회·0건에는 0픽셀★ 이다(빈 막대로 ⟪0개⟫ 를 말하지 않는다) */}
                {stg.barVisible && (
                  <div className="flex-1 h-1 rounded-full bg-[#2a2a4a]">
                    <div
                      className="h-1 rounded-full transition-all"
                      style={{
                        width: stg.barWidth,
                        background: inst.status === "running" ? "#00CC88" : "#9999bb",
                      }}
                    />
                  </div>
                )}
              </div>

              {/* ★왜 이 계좌에서는 아무것도 되지 않는가 — 줄 아래에 늘 펴 둔다★
                  마우스를 올려야만 보이면 못 본다(`noOrder` 상자가 선 그 까닭과 같다).
                  ★`noOrder` ⟪위⟫ 에 세운다★ 더 근본인 사실이다 — 그쪽은 ⟪주문만⟫
                  안 나가는 자리이고 이쪽은 ⟪시세·잔고·주문 전부⟫ 가 안 닿는다.
                  (실제로는 겹치지 않는다 — `noOrder` 는 국내 선물·옵션 자산군이고
                   그 계좌의 증권사는 KIS 한 벌이라 이 표의 넷에 0건이다.)
                  붙는 증권사에는 이 문단이 ★0픽셀★ 이다. */}
              {connect.note !== "" && (
                <div
                  className="mt-1.5 text-[9px] leading-relaxed rounded px-1.5 py-1"
                  style={{ background: "#2a230a", color: "#e5b94e", border: "1px solid #4a3b10" }}
                >
                  {connect.note}
                </div>
              )}

              {/* ★「실행중」 초록 옆에 «그래도 주문은 안 나간다» 를 적는다★
                  마우스를 올려야만 보이면 못 본다 — 줄 아래에 늘 펴 둔다.
                  주문이 나가는 계좌에는 이 문단이 **0픽셀**이다(없는 경고를 만들지 않는다). */}
              {noOrder && (
                <div
                  className="mt-1.5 text-[9px] leading-relaxed rounded px-1.5 py-1"
                  style={{ background: "#2a230a", color: "#e5b94e", border: "1px solid #4a3b10" }}
                >
                  {noOrder.text}
                </div>
              )}

              {/* ★[시작]·[정지] 의 답을 ⟪그 줄에서⟫ 적는다★ 서버는 실패해도 HTTP 200
                  이고, 켜진 회에도 ⟪키가 거절됐다⟫·⟪곧 스스로 중지된다⟫ 를, 멈춘 회에도
                  ⟪증권사에 미체결 주문이 남았다⟫ 를 함께 싣는다. 종전에는 그 전부가
                  0글자라 「오류」 뱃지에 사유가 없고, ★완전히 멈추지 않은 계좌가 멈춘
                  것으로★ 보였다. 깨끗이 끝난 회에는 ★0픽셀★ 이다. */}
              {startNote && startNote.id === inst.id && (
                <div
                  className="mt-1.5 text-[9px] leading-relaxed rounded px-1.5 py-1"
                  style={{ background: "#2a1212", color: "#ff9b9b", border: "1px solid #5a2020" }}
                >
                  {startNote.text}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 새 인스턴스 추가 버튼 — ★목록을 ⟪못 읽은⟫ 회에는 내지 않는다★
          그 회의 빈 기둥을 본 고객은 ⟪내 계좌가 지워졌다⟫ 로 읽고 ★또 등록하러
          간다★(PC 가 같은 피해를 겪고 고친 자리의 머리말이 그 행동을 적어 두었다).
          이 단추가 그것을 직접 유도하므로, 못 읽는 동안은 ⟪더할 것⟫ 이 아니라
          ⟪로그인·연결을 확인할 것⟫ 이다. 판정은 한 벌(`showAddButton`)이 낸다. */}
      {listEmpty.showAddButton && (
      <div className="p-2 border-t border-[#2a2a4a]">
        <button
          onClick={() => setShowAddModal(true)}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded text-[10px] font-bold text-[#9999bb] hover:text-white hover:bg-[#2a2a4a] transition-all border border-dashed border-[#2a2a4a] hover:border-[#4a4a7a]"
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          {INSTANCE_ADD_OPEN_BUTTON_LABEL}
        </button>
      </div>
      )}

      {/* 「새 인스턴스 추가」 ★안내★ 창 — ⟪여기서는 만들 수 없다⟫ 는 사실을 적는다.
          ★종전에는 ⟪가짜 성공 화면⟫ 이었다★ 증권사 `<select>` 하나와 `<input>` 셋을
          세워 두고 [추가] 가 `setShowAddModal(false)` **하나**였다(= [취소] 와 글자만
          다른 같은 동작). 웹 `src/` 전체에 `POST /api/instances` 가 ★0건★ 이라,
          고객이 칸을 다 채우고 눌러도 ⟪창만 닫히고⟫ 목록에 한 줄도 늘지 않았다.
          ★글자·짚는 자리는 `lib/instanceAddGuide` 한 벌이 낸다★ — PC·폰에 실재하는
          그 자리를 그 기기의 글자로 짚고, 계약시험이 두 기기의 소스를 읽어 견준다.
          ★계좌를 ⟪잇지⟫ 않은 까닭★ 생성은 실자금 경로의 입구다 — 어느 증권사를
          만들 수 있는지는 소유자 판단이라, 그 판단이 서기 전까지 되는 척을 두지 않는다. */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.7)" }}
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="rounded-lg border border-[#3a3a6a] p-4 w-80 max-w-full"
            style={{ background: "#1a1a3e" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-sm font-bold text-white mb-2">{addGuide.title}</div>
            <div className="text-[10px] leading-relaxed text-[#9999bb]">{addGuide.body}</div>
            <div className="mt-2.5 space-y-1.5">
              {addGuide.steps.map((step) => (
                <div
                  key={step.device}
                  className="rounded px-2 py-1.5"
                  style={{ background: "#0d0d1e", border: "1px solid #2a2a4a" }}
                >
                  <div className="text-[10px] font-bold text-[#e8e8f0]">{step.device}</div>
                  <div className="text-[10px] leading-relaxed text-[#9999bb]">{step.where}</div>
                </div>
              ))}
            </div>
            <div className="mt-2 text-[9px] leading-relaxed text-[#7777a0]">{addGuide.note}</div>
            {/* 단추는 ★하나★ 다 — 고르게 할 것이 없으면 [추가]/[취소] 둘을 두지 않는다. */}
            <button
              onClick={() => setShowAddModal(false)}
              className="w-full mt-3 py-1.5 rounded text-xs font-bold text-white transition-all"
              style={{ background: "#e94560" }}
            >
              {addGuide.confirmLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
