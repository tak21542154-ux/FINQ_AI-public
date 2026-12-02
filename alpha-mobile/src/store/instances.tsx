// 멀티 인스턴스 store (v9 — 2026-05-11)
// React Context + useReducer 기반 (외부 라이브러리 없이 Expo 호환)
//
// 책임:
//  - 백엔드 /api/instances 결과를 메모리에 캐싱
//  - instance_sync WS 메시지로 자산/수익 갱신
//  - 활성 인스턴스 선택 → 주식 vs 코인 화면 분기
//  - 인스턴스 시작/중지 액션

import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer } from 'react';
import api, {
  type InstanceDto,
  type InstanceSyncSnapshot,
  brokerAssetClass,
} from '../api/client';
import { alphaWs, type InstanceSyncData } from '../services/websocket';
import auth from './auth';
import {
  instanceStartVerdict,
  type InstanceStartVerdict,
} from '../lib/instanceStartResult';
import {
  instanceStopVerdict,
  type InstanceStopVerdict,
} from '../lib/instanceStopResult';
import {
  instancePauseVerdict,
  type InstancePauseVerdict,
} from '../lib/instancePauseResult';
import {
  accumulateAssetClasses,
  type AssetClassStat,
} from '../lib/assetClassBuckets';
import { mockCardAsset } from '../lib/mockPersistedAsset';
import {
  sharedPaperAccountDropped,
  sharedPaperAccountKeep,
  sharedPaperAccountKey,
} from '../lib/sharedPaperAccount';

export interface InstanceState extends InstanceDto {
  // sync 캐시에서 들어오는 런타임 잔고
  asset: number;
  pnl: number;
  pnl_rate: number;
  holdings: InstanceSyncSnapshot['holdings'];
  /** 스냅샷이 만들어진 **서버** 시각(초). 서버 시계다 — 폰 시계와 빼지 마라. */
  lastSyncTs: number;
  /**
   * 폰이 그 스냅샷을 **받은** 시각(초). 한 번도 못 받았으면 0.
   * ★`lastSyncTs` 와 뜻이 다르다★ 화면이 「몇 초 전 값인가」를 말할 때 쓰는 것은
   * 이쪽이다 — 서버 `ts` 로 재면 폰·서버 시계 오차가 그대로 문구에 실린다
   * (`src/lib/syncFreshness.ts`).
   */
  lastSyncAt: number;
  /**
   * ★멎은 모의투자 계좌가 «마지막으로 잰» 평가금액★ (2026-09-18 · BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵃ)
   * 백엔드 동기화 루프는 `running`·`paused` 만 돌아 [정지] 한 모의 계좌의 스냅샷은
   * 영영 안 온다 — 카드의 「평가」 칸은 늘 `asset = 0` 이었다. 서버가
   * `config['mock_state'].snapshots` 로 이미 보내 주던 값을 읽는다
   * (`src/lib/mockPersistedAsset.ts`).
   *
   * ★`asset` 과 섞지 않는다★ 이 값은 **지금 값이 아니다.** `asset` 에 넣으면
   * 화면 맨 위 「총 평가금액」·「자산군 배분」에 말없이 더해져, 탭 줄이 세지 않는
   * (멎은 계좌는 `aggregateSyncNote` 가 건너뛴다) 낡은 숫자가 합계에 섞인다(§178).
   * 그래서 카드 한 장에만 쓰고 합계는 **한 글자도 안 바뀐다.**
   */
  mockAsset?: number;
  /** 위 금액을 **잰 시각**(서버가 적은 ISO). 금액과 한 벌로만 들어간다 — 없으면 둘 다 없다. */
  mockAssetAsOf?: string;
}

interface State {
  instances: InstanceState[];
  activeId: number | null;
  loading: boolean;
  error: string | null;
}

type Action =
  | { type: 'SET_LOADING'; loading: boolean }
  | { type: 'SET_ERROR'; error: string | null }
  | { type: 'SET_INSTANCES'; instances: InstanceDto[] }
  | { type: 'APPLY_SYNC'; snap: InstanceSyncData }
  | { type: 'UPDATE_STATUS'; id: number; status: InstanceState['status'] }
  | { type: 'SET_ACTIVE'; id: number | null }
  | { type: 'REMOVE'; id: number };

const initialState: State = {
  instances: [],
  activeId: null,
  loading: false,
  error: null,
};

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'SET_LOADING':
      return { ...state, loading: action.loading };
    case 'SET_ERROR':
      return { ...state, error: action.error };
    case 'SET_INSTANCES': {
      const merged: InstanceState[] = action.instances.map((dto) => {
        const existing = state.instances.find((i) => i.id === dto.id);
        // ★멎은 모의 계좌도 «마지막으로 잰» 금액을 들고 온다★ 서버가 `config` 에
        //   실어 보내던 값이다(`mockCardAsset` 이 안 읽는 자리를 다 가른다 — 실계좌·
        //   원화가 아닐 수 있는 자산군·반쪽 봉·이미 더 최신을 쥔 계좌).
        const persisted = mockCardAsset(
          { is_mock: dto.is_mock, asset_class: dto.asset_class, config: dto.config },
          { asset: existing?.asset, lastSyncAt: existing?.lastSyncAt },
        );
        return {
          ...dto,
          asset_class: dto.asset_class ?? brokerAssetClass(dto.broker_type),
          asset: existing?.asset ?? 0,
          pnl: existing?.pnl ?? 0,
          pnl_rate: existing?.pnl_rate ?? 0,
          holdings: existing?.holdings ?? [],
          lastSyncTs: existing?.lastSyncTs ?? 0,
          lastSyncAt: existing?.lastSyncAt ?? 0,
          // 금액과 시각은 한 벌이다 — 시각을 못 읽으면 금액도 안 들어온다.
          mockAsset: persisted?.totalAsset,
          mockAssetAsOf: persisted?.asOf,
        };
      });
      // 활성 인스턴스 자동 선택: 첫 running > 첫 stopped
      let activeId = state.activeId;
      if (activeId === null || !merged.find((i) => i.id === activeId)) {
        const firstRunning = merged.find((i) => i.status === 'running');
        activeId = firstRunning?.id ?? merged[0]?.id ?? null;
      }
      return { ...state, instances: merged, activeId };
    }
    case 'APPLY_SYNC': {
      const { snap } = action;
      const instances = state.instances.map((i) =>
        i.id === snap.instance_id
          ? {
              ...i,
              asset: snap.asset ?? i.asset,
              pnl: snap.pnl ?? i.pnl,
              pnl_rate: snap.pnl_rate ?? i.pnl_rate,
              holdings: snap.holdings ?? i.holdings,
              lastSyncTs: snap.ts ?? Date.now() / 1000,
              lastSyncAt: Date.now() / 1000,
              // ★잰 값이 오면 옛 봉은 거둔다★ 안 거두면 방금 받은 지금 값 옆에
              //   「9월 17일에 마지막으로 잰 …」 한 줄이 그대로 남는다(§178).
              //   금액을 못 받은 회(`snap.asset == null`)는 아직 모르는 것이라 둔다.
              mockAsset: snap.asset != null ? undefined : i.mockAsset,
              mockAssetAsOf: snap.asset != null ? undefined : i.mockAssetAsOf,
            }
          : i,
      );
      return { ...state, instances };
    }
    case 'UPDATE_STATUS': {
      // ★고객이 버튼을 누른 순간 정정 안내를 지운다★ 서버도 start/stop 에서
      // 표시를 지우지만(clear_system_stop), 새로고침 전까지는 이 낙관적 갱신이
      // 화면이다 — 안 지우면 방금 켠 인스턴스에 "고객님이 멈춘 것이 아닙니다"
      // 가 그대로 붙어 있다.
      const instances = state.instances.map((i) =>
        i.id === action.id ? { ...i, status: action.status, stop_notice: '' } : i,
      );
      return { ...state, instances };
    }
    case 'SET_ACTIVE':
      return { ...state, activeId: action.id };
    case 'REMOVE': {
      const instances = state.instances.filter((i) => i.id !== action.id);
      let activeId = state.activeId;
      if (activeId === action.id) {
        activeId = instances[0]?.id ?? null;
      }
      return { ...state, instances, activeId };
    }
    default:
      return state;
  }
}

interface InstancesContextValue extends State {
  /**
   * ★다시 읽었는지를 돌려준다(2026-09-20, 조각 cpn-b6a4y2a''1a2)★ 실패는 여기서
   * 삼키고 `error` 로만 남는데, 그것을 모르는 화면은 「다시 읽었으니 이 칸을 보라」고
   * 말해 버린다 — 실패한 회에는 목록이 **비워지므로** 그 칸 자체가 없다(§178).
   */
  refresh: () => Promise<boolean>;
  /**
   * ★다시 읽고 **그 결과를 돌려준다**(2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ′)★ `refresh()` 는
   * 「됐는지」만 돌려주는데, 시작·중지·일시정지가 «모른다» 로 끝난 회의 화면은
   * **그 계좌가 지금 무슨 상태인지**를 알아야 고객에게 사실을 말할 수 있다. store 상태는
   * 같은 핸들러 안에서 바로 안 바뀌므로(React), 방금 받은 목록을 그대로 건넨다.
   * 실패하면 `error` 에 사유가 들어오고 `instances` 는 **빈 배열**이다 — 그 회에
   * 「목록에 없다」고 읽으면 거짓이라, 부르는 쪽은 `error` 를 먼저 봐야 한다(§178).
   */
  rereadInstances: () => Promise<{ error: string | null; instances: InstanceDto[] }>;
  /**
   * ★200 을 '켜졌다' 로 읽지 않는다★ 판정을 돌려주므로 화면이 그것을 띄운다.
   * 실패면 상태를 한 글자도 바꾸지 않는다(종전 그대로가 사실이다).
   */
  start: (id: number) => Promise<InstanceStartVerdict>;
  /**
   * ★200 을 '멈췄다' 로 읽지 않는다★ 판정을 돌려주므로 화면이 그것을 띄운다.
   * 실패면 상태를 한 글자도 바꾸지 않는다 — 엔진은 아직 돌고 있고, 게다가
   * `UPDATE_STATUS` 는 `stop_notice` 를 비우므로 부르면 서버가 방금 적어 준
   * 정지 실패 사유를 화면이 지운다.
   */
  stop: (id: number) => Promise<InstanceStopVerdict>;
  /**
   * ★200 을 '멈췄다' 로 읽지 않는다★ 정지와 같은 규칙이다 — 엔진을 세우지 못하면
   * 백엔드는 200 + `status:'pause_failed'` 를 주고 DB 를 'running' 인 채로 둔다.
   */
  pause: (id: number) => Promise<InstancePauseVerdict>;
  remove: (id: number) => Promise<void>;
  setActive: (id: number | null) => void;
  // 파생값
  activeInstance: InstanceState | null;
  totalAsset: number;
  totalPnl: number;
  totalPnlRate: number;
  runningCount: number;
  /** 백엔드 sync 루프가 도는 인스턴스 수(`running` + `paused`). 0 이면 값이 안 오는 것이 정상이다. */
  syncingCount: number;
  /** 폰이 **어느 인스턴스든** 마지막으로 스냅샷을 받은 시각(초). 한 번도 못 받았으면 0. */
  lastSyncAt: number;
  /**
   * 자산군별 집계. ★칸을 미리 못 박지 않는다★ 백엔드는 폰이 만들게 해 주는 다섯
   * (`stock·us_stock·crypto·spot·futures`) 말고도 `kr_futures`·`kr_options`(PC 에서
   * 만든 국내 선물·옵션)를 돌려준다(`app/api/routes/instances.py:216`). 예전엔 다섯
   * 칸짜리 객체 리터럴에 `byAssetClass[ac].count += 1` 을 해서, 여섯째가 오면
   * **TypeError 로 앱 전체가 죽었다**(이 provider 가 `app/_layout.tsx:61` 에서 앱을
   * 통째로 감싼다). 지금은 `accumulateAssetClasses` 가 본 것을 그대로 센다.
   */
  byAssetClass: Record<string, AssetClassStat>;
  /**
   * `totalAsset`·`totalPnl` 이 **실제로 센 계좌 수**. 인스턴스 수와 다를 수 있다 —
   * 한 계좌를 나눠 쓰는 줄(코인 모의)은 합에서 한 번만 세기 때문이다
   * (`src/lib/sharedPaperAccount.ts`). 타일의 분모로 쓴다.
   */
  countedCount: number;
  /** 위처럼 **합계에서 뺀** 줄 수. 0 이 아니면 화면이 사유 한 줄을 세운다. */
  sharedPaperDropped: number;
}

const InstancesContext = createContext<InstancesContextValue | null>(null);

export function InstancesProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  /**
   * 목록을 지금 다시 읽는 **한 벌**. `refresh()` 도 이것을 탄다 — 사본을 만들면 갈린다.
   * 돌려주는 `instances` 는 방금 받은 그것이고(store 상태가 아니다), 실패한 회에는
   * `error` 에 사유가 들어오고 `instances` 는 빈 배열이다(§178 — 「없다」와 「못 읽었다」는
   * 다른 사실이라 부르는 쪽이 갈라 읽는다).
   */
  const rereadInstances = useCallback(async (): Promise<{
    error: string | null;
    instances: InstanceDto[];
  }> => {
    dispatch({ type: 'SET_LOADING', loading: true });
    dispatch({ type: 'SET_ERROR', error: null });
    try {
      const res = await api.listInstances();
      const rows = res.data || [];
      dispatch({ type: 'SET_INSTANCES', instances: rows });
      try {
        const cache = await api.getInstanceSyncCache();
        Object.values(cache.data.instances || {}).forEach((snap) => {
          dispatch({ type: 'APPLY_SYNC', snap: snap as InstanceSyncData });
        });
      } catch {
        // sync_engine 미가동 — OK
      }
      // ★목록을 실제로 받은 회만 참이다★ 위 sync 캐시는 없어도 되는 것이라 세지 않는다.
      return { error: null, instances: rows };
    } catch (e: any) {
      // §178 — 백엔드 미연결/오프라인 시 가짜 인스턴스로 위장하지 않는다.
      // 실패는 정직하게 error 로 노출 → 화면이 "연결 실패"를 구분해 표시.
      const error = e?.message ?? '서버에 연결하지 못했습니다.';
      dispatch({ type: 'SET_INSTANCES', instances: [] });
      dispatch({ type: 'SET_ERROR', error });
      return { error, instances: [] };
    } finally {
      dispatch({ type: 'SET_LOADING', loading: false });
    }
  }, []);

  const refresh = useCallback(
    async (): Promise<boolean> => (await rereadInstances()).error === null,
    [rereadInstances],
  );

  // 최초 마운트 시 자동 refresh + WS 구독
  useEffect(() => {
    refresh();
    const unsub = alphaWs.onInstanceSync((snap) => {
      dispatch({ type: 'APPLY_SYNC', snap });
    });
    return () => {
      unsub();
    };
  }, [refresh]);

  /* ── 로그인/로그아웃하면 다시 부른다 ──────────────────────────────────────
     ★고친 것★ 2026-09-16 실측 — 로그인에 성공해도 홈의 「내 투자」는
     「자산을 불러오지 못했습니다 / 로그인하시면 볼 수 있습니다」를 그대로 달고
     있었다. 이 Provider 가 **로그인 화면보다 위**(`app/_layout.tsx`)에 있어
     로그인 **전에** 한 번 부르고 끝났기 때문이다. 고객이 「다시 시도」를 손으로
     눌러야만 제 모습(=「연결된 계좌 없음」)이 나왔다 — 가입 직후 첫 화면이
     고장난 것처럼 보였다.
     ★로그아웃 때는 부르지 않는다★ 토큰이 없으니 실패할 것이 뻔하고, 스스로
     나간 사람에게 「불러오지 못했습니다」를 보여 줄 이유가 없다. 들고 있던
     남의 인스턴스를 **비우는** 것이 할 일이다. */
  useEffect(() => auth.onSessionChange((hasSession) => {
    if (hasSession) {
      refresh();
    } else {
      dispatch({ type: 'SET_INSTANCES', instances: [] });
      dispatch({ type: 'SET_ERROR', error: null });
    }
  }), [refresh]);

  // ★200 을 '켜졌다' 로 읽지 않는다★ (2026-09-06) — 어댑터가 안 붙으면 백엔드는
  //   200 + `status:'error'` 를 주고 DB 를 'stopped' 로 둔 채 실패 사유를 남긴다
  //   (`instance_manager._mark_start_failure`). 예전에는 그때도 목록을 '가동중' 으로
  //   바꿨고, 게다가 `UPDATE_STATUS` 가 `stop_notice` 까지 비워 **서버가 방금 적어 준
  //   실패 사유를 화면이 지웠다** — 엔진이 뜨지도 않았는데 '가동중' 만 남았다(§178).
  const start = useCallback(async (id: number): Promise<InstanceStartVerdict> => {
    const res = await api.startInstance(id);
    const verdict = instanceStartVerdict(res?.data);
    if (verdict.running) {
      dispatch({ type: 'UPDATE_STATUS', id, status: 'running' });
    }
    return verdict;
  }, []);

  // ★200 을 '멈췄다' 로 읽지 않는다★ (2026-09-06) — 매매 엔진 실행이 취소 신호를
  //   받고도 끝나지 않으면 백엔드는 200 + `status:'stop_failed'` 를 주고 DB 를
  //   'running' 인 채로 두고 실패 사유를 남긴다(`instance_manager._mark_stop_failure`).
  //   예전에는 그때도 목록을 '중지' 로 바꿨고, 게다가 `UPDATE_STATUS` 가 `stop_notice`
  //   까지 비워 **서버가 방금 적어 준 사유를 화면이 지웠다** — 실계좌에서는 주문이
  //   계속 나가는데 폰에는 '중지' 만 남았다(§178).
  const stop = useCallback(async (id: number): Promise<InstanceStopVerdict> => {
    const res = await api.stopInstance(id);
    const verdict = instanceStopVerdict(res?.data);
    if (verdict.stopped) {
      dispatch({ type: 'UPDATE_STATUS', id, status: 'stopped' });
    }
    return verdict;
  }, []);

  // ★일시정지도 200 을 '멈췄다' 로 읽지 않는다★ (2026-09-06) — 백엔드는 매매 엔진을
  //   세우지 못하면 예외 없이 200 + `status:'pause_failed'` 를 주고 DB 를 'running'
  //   인 채로 둔다(`instance_manager.pause_instance`). 그때 목록만 '일시정지' 로
  //   바꾸면 실계좌에서는 계속 주문이 나가는데 폰에는 멈춘 것처럼 보인다(§178).
  const pause = useCallback(async (id: number): Promise<InstancePauseVerdict> => {
    const res = await api.pauseInstance(id);
    const verdict = instancePauseVerdict(res?.data);
    if (verdict.paused) {
      dispatch({ type: 'UPDATE_STATUS', id, status: 'paused' });
    }
    return verdict;
  }, []);

  const remove = useCallback(async (id: number) => {
    await api.deleteInstance(id);
    dispatch({ type: 'REMOVE', id });
  }, []);

  const setActive = useCallback((id: number | null) => {
    dispatch({ type: 'SET_ACTIVE', id });
  }, []);

  const value = useMemo<InstancesContextValue>(() => {
    const activeInstance = state.instances.find((i) => i.id === state.activeId) ?? null;
    // ★한 계좌를 나눠 쓰는 줄을 두 번 더하지 않는다★ (2026-09-19 · BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹ᵅ)
    //   코인 모의투자는 백엔드가 `PaperAccountState(user_id, market='crypto')` **한 행**으로
    //   쥔다(`unified_registry` 의 `crypto && is_mock` 갈래 → `PaperCryptoBroker(user_id)`).
    //   그래서 코인 모의 인스턴스가 둘이면 두 줄이 **같은 계좌의 같은 금액**을 들고 와,
    //   이 합이 연습 계좌 1,000만원을 2,000만원으로 적었다(§178 — 있지도 않은 돈).
    //   PC 가 먼저 닫은 자리와 **같은 한 벌**이다(`lib/sharedPaperAccount.ts`).
    //   ★줄은 지우지 않는다★ 아래 인스턴스 목록은 종전대로 두 줄 다 그 계좌의 금액을
    //   적는다 — 그 값은 그 인스턴스에서 맞다. 합에서만 한 번 센다.
    //   ★«잰 줄» 을 남긴다★ 같은 계좌라도 도는 인스턴스만 스냅샷을 받으므로
    //   (`running`·`paused` 만 돈다) 앞줄을 무조건 남기면 멎은 줄의 0 이 합계에 남는다.
    const sharedKeep = sharedPaperAccountKeep(
      state.instances.map((i) => ({
        isMock: i.is_mock,
        assetClass: i.asset_class,
        lastSyncAt: i.lastSyncAt,
      })),
      sharedPaperAccountKey,
      // 폰에서 «쟀다» 는 스냅샷을 한 번이라도 받았다는 뜻이다(`APPLY_SYNC` 가 적는다).
      (r: { lastSyncAt?: number }) => (r.lastSyncAt || 0) > 0,
    );
    const sharedPaperDropped = sharedPaperAccountDropped(sharedKeep);
    const countedCount = state.instances.length - sharedPaperDropped;
    const totalAsset = state.instances.reduce(
      (sum, i, idx) => (sharedKeep[idx] ? sum + (i.asset || 0) : sum),
      0,
    );
    const totalPnl = state.instances.reduce(
      (sum, i, idx) => (sharedKeep[idx] ? sum + (i.pnl || 0) : sum),
      0,
    );
    const totalPnlRate = totalAsset > 0 ? (totalPnl / totalAsset) * 100 : 0;
    const runningCount = state.instances.filter((i) => i.status === 'running').length;
    // 백엔드 sync 루프는 `running`·`paused` 둘 다 돈다
    // (`instance_sync_engine.run_instance_sync_loop`) — 정지·오류만 안 돈다.
    const syncingCount = state.instances.filter(
      (i) => i.status === 'running' || i.status === 'paused',
    ).length;
    const lastSyncAt = state.instances.reduce((m, i) => Math.max(m, i.lastSyncAt || 0), 0);
    // ★칸의 «금액» 은 합계와 같은 규칙으로 센다★ (2026-09-19 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹ᵅ)
    //   이 카드는 `stat.asset / totalAsset` 로 비율을 그린다 — 금액만 두 번 세면
    //   그 비율이 100% 를 넘어선다. `count`·`running` 은 **인스턴스 수**라 그대로
    //   전부 센다(칩의 수와 목록의 줄 수가 어긋나면 안 된다).
    const byAssetClass = accumulateAssetClasses(
      state.instances.map((inst, idx) => ({
        assetClass: inst.asset_class ?? brokerAssetClass(inst.broker_type),
        asset: sharedKeep[idx] ? inst.asset : 0,
        running: inst.status === 'running',
      })),
    );
    return {
      ...state,
      refresh,
      rereadInstances,
      start,
      stop,
      pause,
      remove,
      setActive,
      activeInstance,
      totalAsset,
      totalPnl,
      totalPnlRate,
      runningCount,
      syncingCount,
      lastSyncAt,
      byAssetClass,
      countedCount,
      sharedPaperDropped,
    };
  }, [state, refresh, rereadInstances, start, stop, pause, remove, setActive]);

  return <InstancesContext.Provider value={value}>{children}</InstancesContext.Provider>;
}

export function useInstances(): InstancesContextValue {
  const ctx = useContext(InstancesContext);
  if (!ctx) throw new Error('useInstances must be inside InstancesProvider');
  return ctx;
}
