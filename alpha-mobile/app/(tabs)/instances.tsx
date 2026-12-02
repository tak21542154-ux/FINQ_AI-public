// 인스턴스 — ALPHA-LABEL 톤
//   < 인스턴스 헤더
//   상단 KPI 4박스 (총자산/오늘수익/운영중/자산군)
//   자산군별 카드 (주식/코인 현물/코인 선물)
//   인스턴스 리스트 (제어 + 활성 표시)
//   하단 [+ 인스턴스 추가]

import React, { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius, Elevation } from '@/constants/colors';
import { StatCard, Badge, EmptyState, Skeleton, PrimaryButton, type BadgeTone } from '@/src/ui';
import { useInstances } from '../../src/store/instances';
import api, { brokerAssetClass, fetchEngineWindow, fetchInstanceOpenOrders, type InstanceOpenOrdersResp } from '../../src/api/client';
import { isSniperAsset } from '../../src/lib/sniperAssetSupport';
import { apiErrorText } from '../../src/lib/apiErrorText';
import {
  INSTANCE_STATUS_LABEL,
  instanceStatusRereadNote,
} from '../../src/lib/instanceStatusReread';
import { instancesFailNote, INSTANCES_FAIL_TITLE } from '../../src/lib/instancesFailNote';
import { kisGateFailNote } from '../../src/lib/kisGateFailNote';
import { type ScheduledAction } from '../../src/lib/scheduledResumeGuide';
import { syncFreshness, instanceSyncNote, aggregateSyncNote } from '../../src/lib/syncFreshness';
import { deadInstanceNotice, deadInstanceLines } from '../../src/lib/deadInstanceNotice';
import { liveOrderBlockedNotice, liveOrderBlockedNames } from '../../src/lib/liveOrderBlockedNotice';
import { instanceBotRowNote, type InstanceBotStatusLike } from '../../src/lib/instanceBotRowNote';
import { engineWindowNotice, type EngineWindowLike } from '../../src/lib/engineWindowNotice';
import { INSTANCES_SUMMARY_LINE_HEIGHTS } from '../../src/lib/instancesSummaryLineHeight';
import { INSTANCES_CARD_NOTICE_LINE_HEIGHTS } from '../../src/lib/instancesCardNoticeLineHeight';
import { INSTANCES_OPEN_ORDERS_LINE_HEIGHTS } from '../../src/lib/instancesOpenOrdersLineHeight';
import { INSTANCES_CARD_STATE_LINE_HEIGHTS } from '../../src/lib/instancesCardStateLineHeight';
import { INSTANCES_SYNC_NOTE_LINE_HEIGHTS } from '../../src/lib/instancesSyncNoteLineHeight';
import { INSTANCES_LINK_NOTE_LINE_HEIGHTS } from '../../src/lib/instancesLinkNoteLineHeight';
import { scaledLineHeight } from '../../src/lib/scaledLineHeight';
import {
  openOrdersEmptyText,
  openOrdersReadonlyNote,
  openOrdersTitle,
  coinOpenOrdersAskable,
  coinOpenOrdersStateOf,
  openOrderPriceText,
  openOrderQtyText,
  openOrderSideLabel,
} from '../../src/lib/coinOpenOrders';
import { useFocusInterval } from '../../src/hooks/useFocusInterval';
import { useTabRefresh } from '../../src/hooks/useTabRefresh';
import { brokerLabel } from '../../src/lib/brokerLabel';
import { assetClassLabel } from '../../src/lib/assetClassLabel';
import {
  presentAssetClasses,
  assetClassFilterChips,
} from '../../src/lib/assetClassBuckets';
import {
  instanceDeepLinkId,
  instanceDeepLinkCount,
  instanceDeepLinkNote,
} from '../../src/lib/instanceDeepLink';
import {
  canRecheckConnection,
  recheckVerdictFromCryptoBalance,
  recheckVerdictFromCryptoBalanceError,
} from '../../src/lib/connectCheck';
import {
  canRecheckStockConnection,
  recheckVerdictFromStockBalance,
  recheckVerdictFromStockBalanceError,
} from '../../src/lib/stockConnectCheck';
import {
  canResetMockInstance,
  mockResetConfirmText,
  mockResetVerdict,
} from '../../src/lib/mockResetVerdict';
import { mockResetThrownAlert } from '../../src/lib/mockResetThrown';
import { mockPersistedAssetNote } from '../../src/lib/mockPersistedAsset';
import { sharedPaperAccountTotalNote } from '../../src/lib/sharedPaperAccount';
import { INSTANCES_SCREEN_TITLE } from '../../src/lib/instanceStartGuide';

// ★표에 없는 자산군이 와도 그림이 비지 않는다★ 백엔드는 `kr_futures`·`kr_options`
//   (PC 에서 만든 국내 선물·옵션)도 돌려준다. 이름은 `assetClassLabel` 이 내부 코드를
//   그대로 적고(§178), 아이콘·색은 여기서 중립값으로 받는다.
const ASSET_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  stock: 'trending-up',
  us_stock: 'globe',
  crypto: 'logo-bitcoin',
  spot: 'logo-bitcoin',
  futures: 'flash',
};
const ASSET_COLOR: Record<string, string> = {
  stock: Colors.info,
  us_stock: '#818CF8',
  crypto: Colors.warning,
  spot: '#FBBF24',
  futures: '#a78bfa',
};
const assetIcon = (ac: string): keyof typeof Ionicons.glyphMap =>
  ASSET_ICON[ac] ?? 'ellipse-outline';
const assetColor = (ac: string): string => ASSET_COLOR[ac] ?? Colors.textMuted;
const STATUS_COLOR: Record<string, string> = {
  running: Colors.success,
  paused: Colors.warning,
  stopped: Colors.textMuted,
  error: Colors.error,
};
// ★배지와 알림이 같은 글자를 쓴다★ (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ′) 모름 갈래에서
//   목록을 다시 읽고 「…상태는 「중지」 입니다」라고 말하는 그 문장이 이 배지를 가리키므로,
//   글자가 갈리면 고객이 둘을 다른 것으로 읽는다 — 한 벌은 `src/lib/instanceStatusReread` 다.
const STATUS_LABEL = INSTANCE_STATUS_LABEL;
// 상태 → Badge tone 매핑 (running=녹/paused=노랑/stopped=회색/error=빨강 브랜드)
const STATUS_TONE: Record<string, BadgeTone> = {
  running: 'success', paused: 'warn', stopped: 'neutral', error: 'brand',
};

export default function InstancesScreen() {
  const {
    instances, activeId, loading, error, totalAsset, totalPnl, totalPnlRate,
    runningCount, syncingCount, lastSyncAt, byAssetClass, countedCount, sharedPaperDropped,
    refresh, rereadInstances, start, stop, pause, remove, setActive,
  } = useInstances();

  // ★위 KPI 두 개는 sync 스냅샷에서만 나온다★ 스냅샷이 끊겨도 숫자는 그 자리에
  // 그대로 서 있어, 고객은 그것을 지금 값으로 읽는다(§178). 경과를 재려면
  // 화면이 스스로 시각을 다시 봐야 한다 — `useFocusInterval` 이라 화면을
  // 떠나거나 앱이 백그라운드로 가면 멈춘다(배터리).
  const [nowSec, setNowSec] = useState(() => Date.now() / 1000);
  useFocusInterval(() => setNowSec(Date.now() / 1000), 5000);
  const freshness = syncFreshness({ syncingCount, lastSyncAt, nowSec });
  // ★조각 ㋿¹⁸⁵″ — 카드가 낡음을 말해도 합계는 그 숫자를 그대로 더한다★
  // 위 KPI 두 개와 아래 「자산군 배분」은 인스턴스 전체를 reduce 한 값이라
  // (`src/store/instances.tsx`), 셋 중 하나만 끊겨도 합계에 그 낡은 값이
  // 그대로 섞인다. 빼지 않는다 — 빼면 총자산이 고객의 실제 자산보다 작아진다.
  // 무엇이 섞여 있는지만 세어 붙인다.
  const aggregateNote = aggregateSyncNote({ tabKind: freshness.kind, instances, nowSec });
  // 합계에서 뺀 줄이 없으면 `null` 이다 — 그때는 이 줄이 아예 안 선다.
  const sharedPaperNote = sharedPaperAccountTotalNote(sharedPaperDropped);

  const [filter, setFilter] = useState<string>('all');
  const [busy, setBusy] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // ★조회가 막힌 것과 '안 붙였다' 는 다른 사실이다★ 여태는 실패를
  // `{ configured: false, mode: 'mock' }` 으로 받아 배지에 「⚪ 미연결」을 찍었다.
  // 실전 계좌를 붙여 둔 고객에게도 미연결로 보였다 — 값이 없는 게 아니라
  // 계좌 사실을 **반대로** 말하는 자리다(§178). `unknown` 을 따로 둔다.
  const [kisGate, setKisGate] = useState<{ configured: boolean; mode: 'mock' | 'live'; note: string } | null>(null);
  const [kisGateFail, setKisGateFail] = useState<string | null>(null);

  useEffect(() => {
    api.getKisGateStatus()
      .then((r) => { setKisGate(r.data); setKisGateFail(null); })
      .catch((e: any) => {
        setKisGate(null);
        // ★손으로 적던 「요청: … /api/kis/gate」 는 ★없는 경로★ 였다(§178)★
        //   실제 요청은 `/api/brokers/kis/gate-status` 다 — 고객이 지원팀에 옮겨
        //   적을 값인데 아무 데도 닿지 않았다. 게다가 로그인 전 갈래에도 그 줄을
        //   붙였다. 둘 다 `kisGateFailNote` 한 벌이 처리한다
        //   (경로는 요청이 쓰는 `KIS_GATE_ROUTE.path` 그 값이라 사본이 0곳이다).
        setKisGateFail(kisGateFailNote(e));
      });
  }, []);

  /* ★자산군 칸을 하드코딩하지 않는다(2026-09-07 조각 41)★ 여태 세 자리가
     `['stock','crypto','futures']` 로 못박혀 있어, 폰이 만들게 해 주는 **해외주식·
     코인 현물** 계좌를 「자산군 N종」 KPI 도 「자산군 배분」 카드도 안 셌다(「전체」
     에는 나오니 계좌가 사라지진 않았지만, 숫자가 고객 계좌보다 적었다).
     지금은 **가진 계좌에서** 뽑는다 — PC 에서 만든 국내 선물·옵션도 함께 센다. */
  const assetClasses = useMemo(() => presentAssetClasses(byAssetClass), [byAssetClass]);
  const filterChips = useMemo(() => assetClassFilterChips(byAssetClass, filter), [byAssetClass, filter]);

  const filtered = useMemo(() => {
    if (filter === 'all') return instances;
    return instances.filter((i) => (i.asset_class ?? brokerAssetClass(i.broker_type)) === filter);
  }, [instances, filter]);

  // ★카드가 많으면 위쪽 고지는 스크롤 밖으로 밀린다★ 화면에 그려진 것 중 시작할 수
  //   없는 계좌를 같은 사유끼리 묶어 목록 끝에 한 줄로 다시 적는다. 없으면 0줄이다.
  // ★큰글씨 고객의 요약 상자 두 줄 높이★ RN 은 `fontSize` 만 배율로 곱하고
  //   StyleSheet 의 `lineHeight` 는 안 곱한다 — 둘 다 fs 11 / lh 16 이라 145% 에서
  //   환산비가 1.003 까지 떨어져 줄끼리 붙는다(`lib/instancesSummaryLineHeight`).
  const { fontScale } = useWindowDimensions();
  const deadSummaryTextLH = {
    lineHeight: scaledLineHeight(INSTANCES_SUMMARY_LINE_HEIGHTS.deadSummaryText, fontScale),
  };
  const noOrderSummaryTextLH = {
    lineHeight: scaledLineHeight(INSTANCES_SUMMARY_LINE_HEIGHTS.noOrderSummaryText, fontScale),
  };
  // ★카드 «안»의 고지 띠 셋★ 요약 상자와 폭도(294px) 문장을 짓는 곳도 다르다 —
  //   셋 다 fs 11 / lh 16 이라 145% 환산비가 1.003 까지 떨어진다
  //   (`lib/instancesCardNoticeLineHeight` · 거기 줄 수 실측이 있다).
  const deadTextLH = {
    lineHeight: scaledLineHeight(INSTANCES_CARD_NOTICE_LINE_HEIGHTS.deadText, fontScale),
  };
  const noOrderTextLH = {
    lineHeight: scaledLineHeight(INSTANCES_CARD_NOTICE_LINE_HEIGHTS.noOrderText, fontScale),
  };
  const botTextLH = {
    lineHeight: scaledLineHeight(INSTANCES_CARD_NOTICE_LINE_HEIGHTS.botText, fontScale),
  };
  // ★카드 안 「미체결 주문」 칸의 두 줄★ 고지 띠 셋과 같은 층이지만 테두리가 없어
  //   폭이 다르다(295px). 「없다」와 「못 물어봤다」가 **눈으로 갈려야** 하는 자리라
  //   (`lib/instancesOpenOrdersLineHeight` · 거기 줄 수 실측이 있다) 둘을 따로 든다.
  const openOrdersMutedLH = {
    lineHeight: scaledLineHeight(INSTANCES_OPEN_ORDERS_LINE_HEIGHTS.openOrdersMuted, fontScale),
  };
  const openOrdersWarnLH = {
    lineHeight: scaledLineHeight(INSTANCES_OPEN_ORDERS_LINE_HEIGHTS.openOrdersWarn, fontScale),
  };
  // ★카드 «안»에 남아 있던 마지막 두 줄★ 「⚠ 고객님이 멈춘 것이 아닙니다…」(서버가
  //   왜 끊었는지 · 전략 몇 건이 함께 멈췄는지)와 「이 수는 지금 값이 아니다」다.
  //   같은 카드 안인데 폭이 서로 21px 갈린다(294px / 273px — 뒤엣것은 앞에 아이콘이
  //   선다). 둘 다 fs 11 / lh 16 이라 145% 환산비가 1.003 까지 떨어진다
  //   (`lib/instancesCardStateLineHeight` · 거기 줄 수 실측이 있다).
  const sysStopTextLH = {
    lineHeight: scaledLineHeight(INSTANCES_CARD_STATE_LINE_HEIGHTS.sysStopText, fontScale),
  };
  const instSyncNoteTextLH = {
    lineHeight: scaledLineHeight(INSTANCES_CARD_STATE_LINE_HEIGHTS.instSyncNoteText, fontScale),
  };
  // ★카드 «밖» 안내 띠 — 「이 숫자가 무엇으로 이루어졌나」 한 줄★ 세 자리가 한
  //   이름을 쓴다(합계에서 뺀 계좌 · 탭 전체의 낡음 · 일부 계좌만 끊긴 회).
  //   이웃 넷과 달리 fs 11 / lh **17**(비 1.5455)이라 145% 환산비가 1.066 이다
  //   (`lib/instancesSyncNoteLineHeight` · 거기 폭 295px 와 줄 수 실측이 있다).
  const syncNoteTextLH = {
    lineHeight: scaledLineHeight(INSTANCES_SYNC_NOTE_LINE_HEIGHTS.syncNoteText, fontScale),
  };
  // ★카드 «밖» 주의 띠 둘 — 이 화면에서 가장 긴 문장이 서는 자리다★ 알림에서 들어온
  //   갈래(앞에 종 아이콘 · 폭 300px)와 목록 위 [시작] 전 고지(아이콘 없음 · 폭 320px)가
  //   한 이름을 쓴다. 뒤엣것은 배율 1 에 이미 7~11줄, 145% 에 열여섯 줄이다 —
  //   **누르기 전에** 읽혀야 예약매매가 함께 일시정지되는 일을 막는 줄이라 붙으면 안 된다.
  //   이웃 `syncNoteText`(lh 17)와 달리 lh 16 이라(환산 1.003) 이름을 따로 둔다
  //   (`lib/instancesLinkNoteLineHeight` · 거기 두 폭과 줄 수 실측이 있다).
  const linkNoteTextLH = {
    lineHeight: scaledLineHeight(INSTANCES_LINK_NOTE_LINE_HEIGHTS.linkNoteText, fontScale),
  };
  const deadLines = useMemo(() => deadInstanceLines(filtered), [filtered]);
  // ★목록 아래 한 줄로도 묶어 적는다★ 카드가 여러 장이면 훑다가 놓친다.
  //   막힌 계좌가 하나도 없으면 빈 배열이라 문단이 아예 안 그려진다.
  const noOrderNames = useMemo(() => liveOrderBlockedNames(filtered), [filtered]);

  /* ────────────────────────────────────────────────────────────────
     코인 봇(WILD_SNIPER) 상태 — READ-ONLY `GET /api/sniper/{id}/status`.

     ★왜(2026-09-07 조각 38 의 남은 자리 ⓐ)★ 봇은 계좌 런타임 «밖»에서 도는 별개의
     루프고, 계좌 [정지]·계정 잠금(만료·어드민 정지)·탈퇴로도 멈춘다. 그 사실이 닿는
     폰 화면은 「SNIPER 시그널」 하나뿐이라, 계좌 목록만 보는 고객은 봇이 꺼진 줄도
     몰랐다(계정 잠금 갈래는 고객이 누른 적이 없어 토스트조차 없다). 반대로 계좌를
     멈췄는데 봇을 못 멈춘 갈래(`still_running`)는 ★실계좌에서 주문이 계속 나간다★.

     ★묻는 대상★ 봇을 쓸 수 있는 자산군 한 벌(`sniperAssetSupport.isSniperAsset`)을
     그대로 쓴다 — 스나이퍼 화면이 여는 자산군과 **같은 규칙**이라, 여기 적어 놓고
     정작 그 화면이 안 열리는 일이 생기지 않는다. (조각 39 는 폰 스나이퍼가 `spot` 을
     안 열어서 코인 «현물» 계좌를 일부러 빼 뒀다. 조각 40 이 그 화면을 열었으므로
     이제 함께 묻는다.)

     ★실패는 값을 지어내지 않고 그 계좌를 빼는 것으로 끝난다★ 못 물어본 계좌는
     `instanceBotRowNote` 가 `null` 을 내 아무 말도 하지 않는다(§178).
     ──────────────────────────────────────────────────────────────── */
  const [botStatus, setBotStatus] = useState<Record<number, InstanceBotStatusLike>>({});
  const botTargets = useMemo(
    () => instances.filter((i) => {
      const ac = i.asset_class ?? brokerAssetClass(i.broker_type);
      return isSniperAsset(ac);
    }),
    [instances],
  );
  const botTargetKey = useMemo(() => botTargets.map((i) => i.id).join(','), [botTargets]);
  const loadBotStatus = useCallback(async () => {
    if (botTargets.length === 0) { setBotStatus({}); return; }
    const entries = await Promise.all(
      botTargets.map(async (inst) => {
        try {
          return [inst.id, (await api.getSniperStatus(inst.id)).data as InstanceBotStatusLike] as const;
        } catch {
          return [inst.id, null] as const; // 못 물었다 — 「멈춰 있다」고 하지 않는다
        }
      }),
    );
    const next: Record<number, InstanceBotStatusLike> = {};
    for (const [id, res] of entries) if (res) next[id] = res;
    setBotStatus(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botTargetKey]);
  useEffect(() => { void loadBotStatus(); }, [loadBotStatus]);
  // 화면을 떠나거나 앱이 백그라운드로 가면 멈춘다(배터리) — 잔고 폴링과 같은 규칙.
  useFocusInterval(() => { void loadBotStatus(); }, 30000);

  // ★[시작] 을 «누르기 전» 에 말한다★ (2026-09-17 · BACKLOG ①-1ᵇ²)
  //   누른 «뒤» Alert(`c96ff6273`)는 켜졌다 꺼지는 그 한 번을 못 막는다 — 그 한 번에
  //   이 계좌의 예약매매 전략이 함께 일시정지되고 자동으로 재개되지 않는다(실손해).
  //   PC 는 `9b72cd81b` 에서 같은 고지가 이미 섰고, 폰만 배선이 0줄이었다.
  //   ★판정·문장은 백엔드 한 벌★ 여기서 요일·시각을 다시 재지 않는다.
  //   ★1분마다 다시 묻는다★ 15:20·자정을 넘기면 답이 달라진다 — 한 번만 물으면
  //   자정 뒤에도 「오늘 장이 마감되어」가 남아 거짓이 된다(§178).
  //   화면을 떠나거나 앱이 백그라운드면 멈춘다(배터리) — 위 폴링과 같은 규칙.
  const [engineWindow, setEngineWindow] = useState<EngineWindowLike | null>(null);
  const loadEngineWindow = useCallback(async () => {
    // 못 받으면 `null` 이다(`fetchEngineWindow` 가 삼킨다) — 그때는 **아무 말도
    // 하지 않는다**. 종전 화면 그대로다(0픽셀).
    setEngineWindow(await fetchEngineWindow());
  }, []);
  useFocusInterval(() => { void loadEngineWindow(); }, 60000);

  /* ────────────────────────────────────────────────────────────────
     ★거래소에 «걸려 있는» 내 코인 주문 — 폰에는 이 칸이 0곳이었다★
     (2026-09-17 · BACKLOG ᵒᵐᶜ-b¹ᵇ³)

     폰 주문 화면(`app/order.tsx`)의 「미체결」 표는 국내주식 장부만 보고, 인스턴스
     주문(`POST /api/instances/{id}/order`)은 DB `Order` 표에 행을 안 남긴다 —
     즉 코인 지정가 주문은 폰 어디에서도 **구조적으로** 안 보였다. 폰만 쓰는 고객은
     업비트·빗썸 앱을 따로 열어 대조하는 수밖에 없었다. PC 는 `cb6b1d5a4` 로 주문
     패널 안에서 이미 본다 — 같은 라우트·같은 문구 한 벌을 폰에 붙인다.

     ★활성 계좌 하나만 묻는다★ 카드마다 두드리면 계좌 수만큼 거래소 조회가 나간다.
     고객이 지금 보고 있는 계좌는 «활성» 하나다.
     ★조회만 한다★ 취소·정정 버튼을 달지 않는다(되돌리는 곳은 거래소 앱이고,
     접수 문구가 그렇게 말한다).
     ★화면을 떠나거나 앱이 백그라운드면 멈춘다★ 위 폴링들과 같은 규칙(배터리).
     ──────────────────────────────────────────────────────────────── */
  // `thrown` — 조회가 **답을 못 받고 던진** 회의 예외. `resp` 가 `null` 인 것만으로는
  // 「오프라인이라 못 물었다」와 「몸통이 비었다」를 가를 수 없어 따로 들고 있는다.
  const [openOrders, setOpenOrders] = useState<
    { id: number; resp: InstanceOpenOrdersResp | null; thrown: unknown } | null
  >(null);
  const activeInst = useMemo(
    () => instances.find((i) => i.id === activeId) ?? null,
    [instances, activeId],
  );
  const openOrdersTargetId =
    activeInst && coinOpenOrdersAskable(activeInst.asset_class) ? activeInst.id : null;
  const loadOpenOrders = useCallback(async () => {
    if (openOrdersTargetId === null) { setOpenOrders(null); return; }
    // ★조회 실패를 삼키지 않는다(§178 · 조각 ᵝ¹ᵅ¹ᵃ¹ᵝ)★ 던져진 예외를 그대로 들고 가
    //   화면이 **왜** 못 봤는지 적는다 — PC 가 이미 하는 것과 같은 규약이다.
    let resp: InstanceOpenOrdersResp | null = null;
    let thrown: unknown = null;
    try {
      resp = await fetchInstanceOpenOrders(openOrdersTargetId);
    } catch (err) {
      thrown = err;
    }
    // ★낡은 회가 늦게 도착해 다른 계좌의 줄을 덮는 일을 막는다★ 어느 계좌의 답인지
    //   함께 들고 있다가, 그 사이 활성이 바뀌었으면 그리지 않는다.
    setOpenOrders({ id: openOrdersTargetId, resp, thrown });
  }, [openOrdersTargetId]);
  // 계좌를 바꾸면 곧바로 다시 묻는다 — 그 전까지는 앞 계좌의 줄을 그리지 않는다.
  useEffect(() => { setOpenOrders(null); void loadOpenOrders(); }, [loadOpenOrders]);
  useFocusInterval(() => { void loadOpenOrders(); }, 15000);

  /* ────────────────────────────────────────────────────────────────
     알림에서 들어온 갈래 — 「자동 시작 실패」 푸시가 짚어 준 계좌.

     ★실측(2026-09-06)★ 서버는 푸시에 번호와 개수를 싣는데
     (`instance_start_push.py:77`) 이 화면에는 그것을 받는 입구가 없어
     **목록까지만** 왔다. 계좌가 여러 개면 어느 카드가 못 떴는지 고객이
     하나씩 열어 보며 찾아야 했다. 사유는 이미 그 카드에 붙어 있다
     (백엔드 `start_failure_notice()` → `stop_notice`) — 짚어 주기만 하면 된다.
     ──────────────────────────────────────────────────────────────── */
  const { instanceId: instanceIdParam, failedCount: failedCountParam } =
    useLocalSearchParams<{ instanceId?: string | string[]; failedCount?: string | string[] }>();
  const linkedId = instanceDeepLinkId(instanceIdParam);
  const linkedCount = instanceDeepLinkCount(failedCountParam);
  // 한 번 짚은 번호는 다시 짚지 않는다 — 고객이 다른 카드를 보러 스크롤했는데
  // 화면이 다시 그려질 때마다 도로 끌고 가면 목록을 볼 수가 없다.
  const handledLinkId = useRef<number | null>(null);
  const [focusId, setFocusId] = useState<number | null>(null);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const cardY = useRef<Record<number, number>>({});
  const pendingScroll = useRef<number | null>(null);

  /** 그 카드까지 실제로 데려간다. 아직 그려지지 않았으면 그려질 때(onLayout) 간다. */
  const scrollToPending = useCallback(() => {
    const id = pendingScroll.current;
    if (id === null) return;
    const y = cardY.current[id];
    if (y === undefined) return;
    pendingScroll.current = null;
    // 카드 위쪽이 헤더에 가리지 않게 조금 남긴다.
    try { scrollRef.current?.scrollTo({ y: Math.max(0, y - Spacing.lg), animated: true }); } catch { /* 아직 준비 전 */ }
  }, []);

  useEffect(() => {
    if (linkedId === null) return;
    if (handledLinkId.current === linkedId) return;
    handledLinkId.current = linkedId;
    setFocusId(linkedId);
    pendingScroll.current = linkedId;
    // ★자산군 탭에 걸려 안 보이는 일을 막는다★ 고객이 「코인」만 보고 있는데
    //   못 뜬 것이 주식 계좌면 짚어 줄 카드가 화면에 아예 없다.
    setFilter('all');
    scrollToPending();
  }, [linkedId, scrollToPending]);

  // 목록을 읽고 난 뒤에야 「그 번호가 있는지」를 말할 수 있다. 읽는 중에는
  // 아무 말도 하지 않는다 — 아직 안 온 것을 '없다' 고 하면 거짓말이다(§178).
  useEffect(() => {
    if (focusId === null || loading) return;
    const found = instances.some((i) => i.id === focusId);
    setLinkNote(instanceDeepLinkNote({ id: focusId, count: linkedCount, found }));
  }, [focusId, instances, loading, linkedCount]);

  const onRefresh = async () => { setRefreshing(true); await refresh(); setRefreshing(false); };
  /* ★상단줄 [새로고침] 이 이 화면에서도 돈다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²³★
     이 화면은 탭바에 안 보이는 탭(`href: null`)이지만 헤더는 «탭바에 보이는 다섯»과
     똑같은 것을 쓴다(`app/(tabs)/_layout.tsx` 의 `screenOptions.header`). 걸어 두지
     않으면 그 아이콘이 회색으로 잠긴 채 남는다 — 당겨서-새로고침은 있는데 위 버튼만
     죽어 있는 꼴이다. ★새 조회를 짓지 않았다★ 거는 것은 바로 위 `RefreshControl` 이
     이미 쓰는 그 함수 그대로다. */
  useTabRefresh(onRefresh);
  /**
   * 시작·중지·일시정지가 «모른다» 로 끝난 회에 **그 자리에서 목록을 다시 읽고** 서버가
   * 말하는 상태 한 문장을 돌려준다. (2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ′)
   *
   * ★왜 화면이 하나★ 세 판정은 순수함수라 네트워크를 못 탄다. 다시 읽는 한 벌
   * (`rereadInstances`)도, 그 결과를 말로 옮기는 한 벌(`instanceStatusRereadNote`)도
   * 이미 있다 — 여기서는 둘을 잇기만 한다.
   * ★모르는 것을 단정하지 않는다★ 다시 읽기가 실패하면 상태를 짐작하지 않고 그 사실만 말한다.
   */
  const rereadInstanceStatusNote = async (id: number): Promise<string> => {
    const r = await rereadInstances();
    return instanceStatusRereadNote({
      error: r.error,
      status: r.instances.find((i) => i.id === id)?.status ?? null,
    });
  };
  /**
   * 「함께 멈췄습니다」를 말한 알림에 **갈 곳을 하나 더 단다**
   * (2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑻`).
   *
   * ★말만 있고 손잡이가 0개였다★ 본문은 「「시스템」 탭 › 「예약 매매」 에서 직접 켜
   *   주세요」로 맺는데, 폰에서 그 자리는 **탭바에 안 뜨는 화면**이다
   *   (`app/(tabs)/_layout.tsx` 에서 `href: null`). 조건검색 아래 줄은 같은 까닭으로
   *   이미 [예약 매매 열기] 를 함께 준다(`scheduledRegNote.regStateAction`) —
   *   계좌를 멈춘 바로 그 알림만 안 따라왔다.
   * ★보낼 곳을 여기서 짓지 않는다★ 라벨·경로는 판정이 들고 온 한 벌 그대로다.
   * ★없으면 종전 그대로다★ `null` 이면 `undefined` 를 넘겨 [확인] 한 칸으로 남는다.
   */
  const resumeAlertButtons = (action: ScheduledAction | null) =>
    action
      ? [
          { text: '닫기', style: 'cancel' as const },
          { text: action.label, onPress: () => router.push(action.route as any) },
        ]
      : undefined;
  const onToggle = async (id: number, isRunning: boolean) => {
    setBusy(id);
    try {
      if (isRunning) {
        // ★200 을 '멈췄다' 로 읽지 않는다★ (2026-09-06) — 백엔드는 매매 엔진 실행을
        //   못 끊으면 예외 없이 200 + `status:'stop_failed'` 를 준다. 판정은 store 가
        //   하고(`instanceStopVerdict`) 여기서는 그 말을 그대로 띄운다.
        const verdict = await stop(id);
        if (!verdict.stopped) {
          // ★모름 갈래는 «먼저» 다시 읽는다(2026-09-20 · BACKLOG ᵈʳᵛ-a⁵ᵃ′)★ 그래야 알림
          //   안에 서버가 말하는 지금 상태를 담을 수 있다. 종전에는 알림이 먼저 떠서
          //   「목록을 새로고침해 상태를 확인해 주세요」라 해 놓고, 그 뒤에 앱이 스스로
          //   같은 일을 했다 — 고객만 두 번 일했다.
          const note = verdict.unknown ? await rereadInstanceStatusNote(id) : '';
          Alert.alert(verdict.title, verdict.text + note, resumeAlertButtons(verdict.resumeAction));
          // 실패한 갈래에서 백엔드는 사유를 인스턴스에 남긴다(`stop_notice` 로 나온다).
          // 다시 읽어야 카드에 그 줄이 붙는다 — 알림은 닫으면 사라지기 때문이다.
          if (!verdict.unknown) await refresh();
        } else if (verdict.notice) {
          // ★멈춘 회에도 «함께 멈춘 것» 은 말해야 한다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑻`)★
          //   여태 폰은 [중지] 가 **성공하면 아무것도 안 띄웠다.** 그런데 판정이 성공
          //   갈래에 붙이는 말 셋은 전부 돈에 닿는다 — 함께 멈춘 예약매매 전략(재개는
          //   수동이다) · 증권사에 **남아 있는 미체결 주문** · 함께 선 코인 봇.
          //   PC 는 같은 회에 그 말을 그대로 띄운다
          //   (`components/trading/UnifiedDashboard.tsx` 의 `toastSuccess(verdict.text)`).
          // ★붙은 말이 없으면 종전처럼 조용하다★ `notice` 가 빈 문자열인 회
          //   (전략 0건 · 옛 서버)에는 모달을 세우지 않는다.
          Alert.alert(verdict.title, verdict.text, resumeAlertButtons(verdict.resumeAction));
        }
      } else {
        // ★200 을 '켜졌다' 로 읽지 않는다★ (2026-09-06) — 백엔드는 증권사에 붙지
        //   못하면 예외 없이 200 + `status:'error'` 를 준다. 판정은 store 가 하고
        //   (`instanceStartVerdict`) 여기서는 그 말을 그대로 띄운다.
        const verdict = await start(id);
        if (!verdict.running) {
          // ★모름 갈래는 «먼저» 다시 읽는다★ 위 [중지] 와 같은 규칙이다.
          const note = verdict.unknown ? await rereadInstanceStatusNote(id) : '';
          Alert.alert(verdict.title, verdict.text + note);
          // 실패한 갈래에서 백엔드는 사유를 인스턴스에 남긴다(`stop_notice` 로 나온다).
          // 다시 읽어야 카드에 그 줄이 붙는다 — 알림은 닫으면 사라지기 때문이다.
          if (!verdict.unknown) await refresh();
        } else if (!verdict.ok) {
          // ★켜졌는데도 말해야 하는 자리★ (2026-09-17) 장 마감 뒤·주말에 켜면 매매
          //   엔진 스케줄러가 첫 바퀴에 끝나 몇 초 뒤 서버가 '중지' 로 정정하고,
          //   이 인스턴스의 예약매매 전략도 함께 일시정지한다(자동 재개 없음).
          //   폰은 성공하면 여태 **아무것도 띄우지 않아**, 고객은 목록이 스스로
          //   '중지' 로 돌아가는 것만 보고 서버가 고장 난 줄 알았다(2026-09-16 실측).
          //   문장은 백엔드가 만들고(`scheduler.market_closed_start_note`) 여기서는
          //   그대로 띄우기만 한다 — PC 와 같은 말이 나가야 한다(`d90f34567`).
          Alert.alert(verdict.title, verdict.text);
        }
      }
    }
    catch (e: any) { Alert.alert(isRunning ? '정지 실패' : '시작 실패', apiErrorText(e, isRunning ? '인스턴스를 정지하지 못했습니다.' : '인스턴스를 시작하지 못했습니다.')); }
    setBusy(null);
  };
  // ★일시정지는 정지와 다른 일이다★ 런타임(브로커 연결·잔고 sync)은 살려 두고
  //   매매만 멈춘다 — 잠깐 쉬려는 고객이 [중지] 로 계좌를 통째로 내릴 필요가 없다.
  //   판정은 store 가 하고(`instancePauseVerdict`) 여기서는 그 말을 그대로 띄운다.
  const onPause = async (id: number) => {
    setBusy(id);
    try {
      const verdict = await pause(id);
      // ★모름 갈래는 «먼저» 다시 읽는다★ [시작]·[중지] 와 같은 규칙이다.
      const note = verdict.unknown ? await rereadInstanceStatusNote(id) : '';
      // 성공해도 알린다 — 예약매매 전략이 함께 멈췄고 **재개는 수동**이라는 것을
      // 지금 말하지 않으면, 고객은 다시 [시작] 만 누르고 켜진 줄 안다(§178).
      Alert.alert(verdict.title, verdict.text + note, resumeAlertButtons(verdict.resumeAction));
      if (!verdict.paused && !verdict.unknown) {
        // 실패한 갈래에서 백엔드는 상태를 바꾸지 않았다 — 목록을 다시 읽어야
        // 지금 실제 상태가 카드에 뜬다.
        await refresh();
      }
    }
    catch (e: any) { Alert.alert('일시정지 실패', apiErrorText(e, '인스턴스를 일시정지하지 못했습니다.')); }
    setBusy(null);
  };
  // ★2026-09-07 조각 ⓒ-2 (BACKLOG 「실계좌 매매 최종 검증」)★
  //   등록 화면에는 이미 있는 확인이 **목록에는 없었다.** 두 달 전에 넣은 API 키가
  //   거래소에서 폐기됐거나, 거래소가 IP 허용을 새로 걸었거나, 키 권한이 바뀌어도
  //   이 화면은 아무 말도 하지 않았다 — 알 수 있는 유일한 길이 전략을 켜고 주문이
  //   안 나가는 것을 보는 것이었다.
  //   ★새 백엔드 경로를 만들지 않았다★ 등록 화면이 부르는 READ-ONLY 라우트
  //   `GET /api/instances/{id}/crypto-balance` 하나를 그대로 부른다(주문·체결 0건).
  //   판정 문구도 순수 함수 한 벌(`connectCheck`)이고 여기서 만들지 않는다.
  //   ★2026-09-07 조각 ⓒ-2⁸★ 그 [연결 확인] 이 **코인 계좌에만** 있었다. 주식
  //   계좌는 「확인 경로가 백엔드에 없다」를 근거로 버튼이 0픽셀이었는데, PC 조각
  //   ⓒ-2⁗(`d109b6606`)가 실측한 대로 그렇지 않다 — 가동 중인 계좌는
  //   `GET /api/instances/{id}/stock-balance` 가 **주문이 실제로 갈 그 런타임
  //   broker** 에게 잔고를 묻는다. 여기서도 그 라우트 하나를 그대로 부른다.
  const [checking, setChecking] = useState<number | null>(null);
  const onRecheck = async (
    id: number,
    name: string,
    kind: 'coin' | 'stock',
    assetClass?: string,
  ) => {
    setChecking(id);
    try {
      if (kind === 'coin') {
        const bal = await api.getInstanceCryptoBalance(id);
        const verdict = recheckVerdictFromCryptoBalance(bal.data);
        Alert.alert(`'${name}' — ${verdict.title}`, verdict.detail);
      } else {
        const bal = await api.getInstanceStockBalance(id);
        const verdict = recheckVerdictFromStockBalance(bal.data, assetClass);
        Alert.alert(`'${name}' — ${verdict.title}`, verdict.detail);
      }
    } catch (e) {
      // ★못 물어본 것과 거절당한 것을 섞지 않는다★ 통신이 끊긴 것은 키가 틀린 것이
      //   아니다. 이 갈래는 '응답 없음' 으로만 말하고 계좌를 탓하지 않는다(§178).
      // ★다만 서버가 사유를 적어 보낸 회는 그 한 문장을 앞에 세운다(2026-09-24)★
      //   종전에는 예외를 인자로 받지도 않고 버려, 우리 서버가 못 한 회
      //   (503·404·400·인증 만료)에도 고객이 제 거래소 키를 뒤지게 했다.
      const verdict = kind === 'coin'
        ? recheckVerdictFromCryptoBalanceError(e)
        : recheckVerdictFromStockBalanceError(e, assetClass);
      Alert.alert(`'${name}' — ${verdict.title}`, verdict.detail);
    } finally {
      setChecking(null);
    }
  };
  // ★2026-09-10 조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ¹ + ᵐ³ᵃ²★ 모의투자 계좌를 처음 상태로 되돌리는
  //   길이 폰에는 **모의투자 매매 화면 안에만** 있었다(`app/mock-trading.tsx` 헤더).
  //   그 화면은 `i.is_mock && i.asset_class === 'stock'` 으로 거르므로
  //   **코인·해외주식 모의 계좌는 폰에서 되돌릴 길이 0곳**이었다 — PC 는 계좌 표
  //   행동칸에서 자산군을 가리지 않고 바로 누른다. 여기(계좌 카드)에 두면 그 둘이
  //   한꺼번에 풀린다: 깊이도 PC 와 같아지고, 자산군도 안 가린다.
  //   ★판정·문구는 PC 와 같은 한 벌이다★ 화면에서 만들지 않는다.
  const [resetting, setResetting] = useState<number | null>(null);
  // ★자산군을 실어 보낸다 (2026-09-20 조각 ᵈʳᵛ-a⁴)★ 코인 모의 계좌는 멈춰 있는
  //   동안 되돌릴 수 없어서(`instances.py:2052`), 가동 중일 때 「멈춘 뒤 되돌려라」고
  //   말하면 되돌릴 수 있는 유일한 상태를 고객이 스스로 없앤다. 이 탭은 자산군을
  //   안 가리고 카드를 세우므로 코인 계좌가 실제로 여기까지 온다.
  const onResetMock = (id: number, name: string, isRunning: boolean, assetClass?: string | null) => {
    Alert.alert(
      '모의투자 계좌 초기화',
      // 가리키는 [중지] 는 **이 카드의 같은 줄에 실제로 있는** 버튼이다 —
      // 매매 화면에서는 없어서 「인스턴스 화면의 [중지]」로 가리켰지만 여기서는
      // 손가락이 닿는 곳에 있다.
      mockResetConfirmText(name, isRunning, '[중지]', assetClass),
      [
        { text: '취소', style: 'cancel' },
        {
          text: '초기화',
          style: 'destructive',
          onPress: async () => {
            setResetting(id);
            try {
              const r = await api.resetMockState(id);
              // ★예외가 안 났다고 성공으로 읽지 않는다(§178)★ api 클라이언트는 HTTP
              //   상태만 보고 던지므로 `{ok:false}` 본문도 이 갈래로 온다.
              // 카드의 평가·손익 숫자는 되돌리기 전 값이다 — 다시 읽어야 따라온다.
              // ★못 읽은 회에는 그 칸을 가리키지 않는다(2026-09-20)★ `refresh()` 는
              //   실패하면 목록을 **비우므로** 가리킨 카드 자체가 사라진다.
              const fresh = (await refresh()) ? 'ok' : 'failed';
              const v = mockResetVerdict(r.data, 'instanceList', fresh, isRunning);
              Alert.alert(v.reset ? '초기화 완료' : '초기화 결과', v.text);
            } catch (e: any) {
              // ★실패를 단정하던 자리(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ)★ 앞 회차(`37ef4a8e6`)가
              //   모의투자 화면(`app/mock-trading.tsx`)의 **같은 한 줄**을 고치면서
              //   이 탭을 못 셌다 — 되돌리기를 부르는 폰 화면은 둘인데 한쪽만
              //   고쳐져 있었다. 답을 못 받은 회·타임아웃·사유 없는 500 은 서버가
              //   **이미 되돌린 뒤** 답만 못 온 회일 수 있다. 그 회에 「실패」라고
              //   단정하면 고객은 되돌아간 잔고를 «안 되돌아간 것»으로 읽는다(§178).
              //   가름은 `mockResetThrownAlert` 한 벌이다 — 여기서 짓지 않는다.
              const seen = mockResetThrownAlert(e, 'instanceList', 'unknown', isRunning);
              // ★모르면 다시 잰다★ 카드에 남은 평가·손익이 낡은 채로 있으면 그것이
              //   곧 「안 되돌아갔다」는 두 번째 거짓말이 된다. 아는 회(서버가 사유를
              //   준 회)는 되돌아가지 않은 것이 확실하므로 다시 읽지 않는다 —
              //   다시 읽은 회에는 **읽었는지까지** 알림이 말한다.
              if (seen.known) {
                Alert.alert(seen.title, seen.body);
              } else {
                const fresh = (await refresh()) ? 'ok' : 'failed';
                const v = mockResetThrownAlert(e, 'instanceList', fresh, isRunning);
                Alert.alert(v.title, v.body);
              }
            } finally {
              setResetting(null);
            }
          },
        },
      ]
    );
  };
  const onDelete = (id: number, name: string) => {
    Alert.alert('삭제', `${name} 인스턴스를 삭제할까요?`, [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: async () => {
          try { await remove(id); }
          catch (e: any) { Alert.alert('삭제 실패', apiErrorText(e, '인스턴스를 삭제하지 못했습니다.')); }
        } },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{INSTANCES_SCREEN_TITLE}</Text>
        <View style={{ width: 30 }} />
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        {/*
          ★알림에서 들어온 갈래★ 짚어 준 카드가 목록에 있고 그것 하나뿐이면
          여기는 0줄이다 — 카드에 「알림」 표식이 붙었으니 같은 말을 두 번 하지 않는다.
          할 말이 있을 때(못 찾았거나, 알림 시점에 여러 개였을 때)만 그린다.
        */}
        {!!linkNote && (
          <View style={styles.linkNote}>
            <Ionicons name="notifications-outline" size={14} color={Colors.warning} />
            <Text style={[styles.linkNoteText, linkNoteTextLH]}>{linkNote}</Text>
          </View>
        )}

        {/* KPI 4박스
            ★「총 평가금액」의 분모는 «합계가 세는 계좌 수» 다★ (2026-09-19 조각
            ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵇ¹ᵅ) 한 계좌를 나눠 쓰는 줄을 합에서 뺐으므로, 인스턴스
            수를 적으면 그 줄의 돈이 이 숫자에 들어 있는 것으로 읽힌다 — 뺀 사유는
            아래 줄이 말한다. */}
        <View style={styles.kpiGrid}>
          <StatCard
            label="총 평가금액"
            value={Math.round(totalAsset).toLocaleString()}
            unit="원"
            deltaLabel={`${countedCount}개 운영`}
            accent
            style={styles.kpiCard}
          />
          <StatCard
            label="오늘 손익"
            value={`${totalPnl >= 0 ? '+' : ''}${Math.round(totalPnl).toLocaleString()}`}
            unit="원"
            delta={totalPnlRate}
            deltaLabel={`${totalPnlRate >= 0 ? '+' : ''}${totalPnlRate.toFixed(2)}%`}
            style={styles.kpiCard}
          />
          <StatCard
            label="실행중"
            value={`${runningCount}/${instances.length}`}
            deltaLabel="활성 / 전체"
            style={styles.kpiCard}
          />
          <StatCard
            label="자산군"
            value={assetClasses.length.toString()}
            unit="종"
            deltaLabel="운영 중"
            style={styles.kpiCard}
          />
        </View>

        {/* ★몇 개를 왜 뺐는지 말한다★ 말하지 않으면 위 「N개 운영」이 목록의 줄 수와
            어긋나 보인다(집계가 빠진 것으로 읽힌다). 뺀 줄이 없으면 0줄이다. */}
        {!!sharedPaperNote && (
          <View style={styles.syncNoteBox}>
            <Ionicons name="information-circle-outline" size={15} color={Colors.warning} />
            <Text style={[styles.syncNoteText, syncNoteTextLH]}>{sharedPaperNote}</Text>
          </View>
        )}

        {/* ★숫자가 언제 받은 것인지 말한다★ sync 대상이 없으면(`idle`) 아무 말도
            하지 않는다 — 값이 안 오는 것이 정상이다. 방금 받은 값(`fresh`)에도
            줄을 붙이지 않는다(늘 떠 있으면 아무도 안 읽는다). */}
        {(freshness.kind === 'stale' || freshness.kind === 'never') && (
          <View style={styles.syncNoteBox}>
            <Ionicons name="time-outline" size={15} color={Colors.warning} />
            <Text style={[styles.syncNoteText, syncNoteTextLH]}>{freshness.note}</Text>
          </View>
        )}

        {/* ★탭 전체 줄이 조용한데 일부 계좌만 끊긴 자리★ 위 줄과 동시에 뜨지
            않는다(`aggregateSyncNote` 가 `stale`·`never` 에서 `null` 이다). */}
        {aggregateNote && (
          <View style={styles.syncNoteBox}>
            <Ionicons name="information-circle-outline" size={15} color={Colors.warning} />
            <Text style={[styles.syncNoteText, syncNoteTextLH]}>{aggregateNote}</Text>
          </View>
        )}

        {/* KIS 실거래 게이트 상태 (v9.4) */}
        {kisGate && (
          <View style={[styles.gateBox, kisGate.configured && kisGate.mode === 'live' && styles.gateLive]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.gateTitle}>
                🔌 KIS 실거래 게이트 — {kisGate.configured ? (kisGate.mode === 'live' ? '🔴 실전 활성' : '🔵 모의 활성') : '⚪ 미연결'}
              </Text>
              <Text style={styles.gateSub}>{kisGate.note}</Text>
            </View>
            <Ionicons
              name={kisGate.configured ? 'checkmark-circle' : 'ellipsis-horizontal-circle-outline'}
              size={22}
              color={kisGate.configured ? (kisGate.mode === 'live' ? Colors.profit : Colors.info) : Colors.textMuted}
            />
          </View>
        )}

        {/* 못 읽었을 때 — '미연결' 이라고 단정하지 않고 못 읽었다고 말한다 (§178) */}
        {!kisGate && kisGateFail && (
          <View style={styles.gateBox}>
            <View style={{ flex: 1 }}>
              <Text style={styles.gateTitle}>🔌 KIS 실거래 게이트 — 상태를 확인하지 못했습니다</Text>
              <Text style={styles.gateSub}>{kisGateFail}</Text>
            </View>
            <Ionicons name="alert-circle-outline" size={22} color={Colors.textMuted} />
          </View>
        )}

        {/* 자산군별 카드 */}
        <Text style={styles.sectionHeader}>자산군 배분</Text>
        <View style={styles.classRow}>
          {assetClasses.map((ac) => {
            const stat = byAssetClass[ac];
            if (!stat || stat.count === 0) return null;
            const pct = totalAsset > 0 ? (stat.asset / totalAsset) * 100 : 0;
            return (
              <View key={ac} style={styles.classCard}>
                <View style={styles.classHead}>
                  <Ionicons name={assetIcon(ac)} size={14} color={assetColor(ac)} />
                  <Text style={styles.className}>{assetClassLabel(ac)}</Text>
                </View>
                <Text style={styles.classCount}>{stat.count}개 · {stat.running}실행</Text>
                <Text style={styles.classAsset}>{Math.round(stat.asset).toLocaleString()}</Text>
                <Text style={styles.classPct}>{pct.toFixed(1)}%</Text>
              </View>
            );
          })}
          {assetClasses.length === 0 && (
            <Text style={styles.emptyHint}>아직 잔고 데이터가 없습니다.</Text>
          )}
        </View>

        {/* 필터 */}
        <View style={styles.filterRow}>
          {filterChips.map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.filterChip, filter === f && styles.filterChipActive]}
              onPress={() => setFilter(f)}
            >
              <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
                {f === 'all' ? '전체' : assetClassLabel(f)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* 인스턴스 리스트 */}
        <Text style={styles.sectionHeader}>인스턴스 ({filtered.length})</Text>

        {/* ★[시작] 을 누르기 «전» 에 읽는 자리★ (2026-09-17 · BACKLOG ①-1ᵇ²)
            목록 바로 위다 — 화면 맨 위에 두면 KPI·자산군 카드를 지나 내려온 고객이
            이미 지나쳐 버린다. 버튼과 같은 화면에 있어야 누르기 전에 읽는다.
            세는 것은 `filtered` 다 — 자산군 탭으로 걸러 카드가 한 장도 없으면 누를
            [시작] 버튼이 화면에 없어 할 말도 없다(PC 는 탭이 없어 전체를 센다).
            장중·구버전 백엔드·조회 실패면 `null` 이라 0픽셀이다. */}
        {(() => {
          const win = engineWindowNotice(engineWindow, filtered.length);
          if (!win) return null;
          return (
            <View style={styles.linkNote}>
              <Text style={[styles.linkNoteText, linkNoteTextLH]}>{win.mark} {win.text}</Text>
            </View>
          );
        })()}
        {loading && instances.length === 0 ? (
          <View style={styles.skeletonList}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={styles.skeletonCard}>
                <View style={styles.skeletonRow}>
                  <Skeleton width={120} height={14} />
                  <Skeleton width={48} height={18} radius={Radius.pill} />
                </View>
                <Skeleton width={80} height={10} style={{ marginTop: Spacing.md }} />
                <View style={[styles.skeletonRow, { marginTop: Spacing.lg }]}>
                  <Skeleton width="30%" height={24} />
                  <Skeleton width="30%" height={24} />
                  <Skeleton width="30%" height={24} />
                </View>
              </View>
            ))}
          </View>
        ) : error && instances.length === 0 ? (
          // ★사유를 손에 들고도 버리지 않는다★ 여태는 401(`인증 만료`)·404·500·
          // 콜드스타트 타임아웃이 전부 "네트워크 연결을 확인" 한 마디였다. 세션이
          // 끊긴 고객은 다시 눌러도 안 풀리는 버튼을 누르며 자기 통신만 들여다봤다.
          // 스토어(`src/store/instances.tsx:157`)가 이미 담아 둔 말을 그대로 싣는다.
          <EmptyState
            icon="cloud-offline-outline"
            title={INSTANCES_FAIL_TITLE}
            description={instancesFailNote(error)}
            actionLabel="다시 시도"
            onAction={() => refresh()}
            tone="brand"
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="layers-outline"
            title="등록된 인스턴스가 없습니다"
            description="하단 인스턴스 추가 버튼으로 첫 시스템트레이딩을 시작하세요."
            actionLabel="인스턴스 추가"
            onAction={() => router.push('/instance-add' as any)}
            tone="brand"
          />
        ) : (
          filtered.map((inst) => {
            const ac = inst.asset_class ?? brokerAssetClass(inst.broker_type);
            const isRunning = inst.status === 'running';
            const isActive = inst.id === activeId;
            const cardSyncNote = instanceSyncNote({
              tabKind: freshness.kind,
              status: inst.status,
              lastSyncAt: inst.lastSyncAt,
              nowSec,
            });
            // ★배지가 「실행중」이어도 매매가 한 건도 안 나가는 계좌★ 아래 고지를
            //   그리고 [시작] 을 잠근다. 붙을 수 있는 증권사면 null 이라 0줄이다.
            const dead = deadInstanceNotice(inst);
            // ★붙기는 하는데 주문만 안 나가는 계좌★ `dead` 와 다른 사실이다 —
            //   시세·잔고·전략 가동은 실제로 되므로 [시작] 을 막지 않는다.
            //   주문이 나가는 자산군이면 null 이라 0줄이다.
            const noOrder = liveOrderBlockedNotice({ asset_class: ac });
            // ★[연결 확인] 이 «물어볼 곳» 이 있는가★ (조각 ⓒ-2 · ⓒ-2⁸)
            //   코인은 저장된 키로 거래소에 직접 묻고, 주식은 가동 중인 런타임
            //   broker 에게 묻는다. 둘 다 아니면 `null` — 버튼이 0픽셀이다.
            //   `inst.asset_class` 가 비어 온 행도 빠지지 않게 위에서 채운 `ac` 를 준다.
            const recheckKind: 'coin' | 'stock' | null =
              canRecheckConnection(ac, !!inst.is_mock)
                ? 'coin'
                : canRecheckStockConnection({
                    assetClass: ac,
                    brokerType: inst.broker_type,
                    isMock: !!inst.is_mock,
                    status: inst.status,
                  })
                  ? 'stock'
                  : null;
            // 이 계좌의 코인 봇은 지금 어떤가 — 못 물었거나 사유를 모르면 `null`(0픽셀).
            const bot = instanceBotRowNote(botStatus[inst.id], inst.status);
            // 멎은 모의 계좌가 «마지막으로 잰» 금액을 세운 회에만 한 줄. 아니면 0픽셀.
            const mockAssetNote = inst.mockAssetAsOf
              ? mockPersistedAssetNote(inst.mockAssetAsOf)
              : null;
            // 알림이 짚어 준 그 카드인가. 아니면 종전과 한 픽셀도 다르지 않다.
            const isLinked = inst.id === focusId;
            return (
              <TouchableOpacity
                key={inst.id}
                onPress={() => setActive(inst.id)}
                onLayout={(e) => {
                  // 알림에서 들어오면 이 카드까지 데려가야 한다 — 위치는 그려진 뒤에야 안다.
                  cardY.current[inst.id] = e.nativeEvent.layout.y;
                  scrollToPending();
                }}
                style={[styles.instCard, isActive && styles.instCardActive, isLinked && styles.instCardLinked]}
              >
                <View style={[styles.instAccent, { backgroundColor: assetColor(ac) }]} />
                <View style={styles.instBody}>
                  <View style={styles.instHead}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexWrap: 'wrap' }}>
                        <Ionicons name={assetIcon(ac)} size={13} color={assetColor(ac)} />
                        <Text style={styles.instName} numberOfLines={1}>{inst.name}</Text>
                        {inst.is_mock && <Badge label="모의" tone="warn" size="sm" />}
                        {isActive && <Badge label="활성" tone="brand" size="sm" />}
                        {isLinked && <Badge label="알림" tone="warn" size="sm" />}
                        {!!dead && <Text style={styles.deadMark}>{dead.mark}</Text>}
                        {!!noOrder && <Text style={styles.deadMark}>{noOrder.mark}</Text>}
                        {!!bot && <Text style={styles.deadMark}>{bot.mark}</Text>}
                      </View>
                      <Text style={styles.instMeta}>{brokerLabel(inst.broker_type)} · {inst.account_no || '-'}</Text>
                    </View>
                    <Badge
                      label={STATUS_LABEL[inst.status]}
                      tone={STATUS_TONE[inst.status] ?? 'neutral'}
                      size="sm"
                      dot
                    />
                  </View>

                  {/*
                    ★고객이 자기가 껐다고 오해하던 자리★
                    백엔드가 재시작하면 런타임이 사라지는데 DB 는 '가동중' 으로
                    남는다. 서버는 그것을 '중지' 로 정정하지만(`767e0ee4`) 말없이
                    한다 — 고객 화면에는 '중지' 만 남아, 누른 적도 없는 정지를
                    자기가 눌렀다고 믿거나 원래 그런 줄 알고 며칠을 둔다.
                    서버가 준 문장을 그대로 띄운다(폰에서 만들지 않는다).
                  */}
                  {!!inst.stop_notice && (
                    <View style={styles.sysStop}>
                      <Text style={[styles.sysStopText, sysStopTextLH]}>⚠ {inst.stop_notice}</Text>
                    </View>
                  )}

                  {/*
                    ★서버가 정정해 주지 않는 거짓말★ 위 `stop_notice` 는 재시작으로
                    사라진 실행을 서버가 스스로 정정하는 자리다. 여기는 다르다 —
                    서버는 이 계좌를 「실행중」이라고 **끝까지 믿는다**
                    (`instance_manager.py:797` 이 broker 초기화 실패를 삼키고
                    `status='running'` 을 커밋한다). 화면이 말하지 않으면 아무도
                    말하지 않는다. 폰에는 툴팁이 없으니 전문을 그대로 적는다.
                  */}
                  {!!dead && (
                    <View style={styles.deadBox}>
                      <Text style={[styles.deadText, deadTextLH]}>{dead.mark} {dead.text}</Text>
                    </View>
                  )}

                  {/*
                    ★배지는 「실행중」인데 주문은 한 건도 안 나가는 계좌★
                    국내 선물·옵션은 어댑터가 POST 전에 막는다
                    (`kis_derivatives_broker._LIVE_ORDER_ENABLED=False`) — 모의로 켜도
                    같다. PC 는 계좌를 만들 때 이 사실을 말하지만(`brokerCatalog`),
                    폰 목록에는 한 곳도 없어서 [연결 확인] 을 눌러 볼 생각을 해야만
                    알 수 있었다. 위 `dead` 와 달리 **시작은 막지 않는다** — 조회와
                    전략 가동은 실제로 되기 때문이다(§178: 사실보다 넓게 말하지 않는다).
                  */}
                  {!!noOrder && (
                    <View style={styles.noOrderBox}>
                      <Text style={[styles.noOrderText, noOrderTextLH]}>{noOrder.mark} {noOrder.text}</Text>
                    </View>
                  )}

                  {/*
                    ★폰 계좌 화면에서 봇 얘기를 하는 유일한 자리★ (조각 38 의 ⓐ)
                    여기 없으면 계정이 잠겨 봇이 꺼진 고객은 「SNIPER 시그널」을 열기
                    전까지 모른다 — 그 갈래는 고객이 누른 적이 없어 토스트조차 없었다.
                    문구는 스나이퍼 화면이 쓰는 한 벌(`sniperHaltNotice`)을 그대로 부른다.
                  */}
                  {!!bot?.text && (
                    <View style={[styles.botBox, bot.tone === 'alert' && styles.botBoxAlert]}>
                      <Text style={[styles.botText, bot.tone === 'alert' && styles.botTextAlert, botTextLH]}>
                        {bot.mark} {bot.text}
                      </Text>
                    </View>
                  )}

                  <View style={styles.instStats}>
                    {/* ★멎은 모의 계좌는 «마지막으로 잰» 금액을 세운다★ (BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵃ)
                        스냅샷이 안 오는 계좌라 여기는 늘 「0」이었다 — 연습으로 며칠
                        굴린 계좌를 껐다 켜면 자기가 얼마를 만들었는지 볼 길이 0곳이었다.
                        지금 값이 아니라는 말은 아래 한 줄이 한다(`mockAssetNote`). */}
                    <Stat label="평가" value={Math.round(inst.mockAsset ?? inst.asset ?? 0).toLocaleString()} />
                    <Stat label="손익" value={`${(inst.pnl || 0) >= 0 ? '+' : ''}${Math.round(inst.pnl || 0).toLocaleString()}`} color={(inst.pnl || 0) >= 0 ? Colors.profit : Colors.loss} />
                    <Stat label="수익률" value={`${(inst.pnl_rate || 0) >= 0 ? '+' : ''}${(inst.pnl_rate || 0).toFixed(2)}%`} color={(inst.pnl_rate || 0) >= 0 ? Colors.profit : Colors.loss} />
                  </View>

                  {/* ★탭 위쪽 줄이 못 잡는 구멍★ 그 줄은 인스턴스 전체의
                      `Math.max(lastSyncAt)` 하나로 판정해, 셋 중 하나만 스냅샷이
                      끊기고 나머지가 최신이면 `fresh` 라 아무 말도 하지 않는다.
                      그 카드의 위 세 숫자는 낡았는데 화면은 조용했다(§178).
                      탭 줄이 이미 떠 있으면 여기는 0줄이다 — 같은 말을 두 번 하지 않는다. */}
                  {!!cardSyncNote && (
                    <View style={styles.instSyncNote}>
                      <Ionicons name="time-outline" size={13} color={Colors.warning} />
                      <Text style={[styles.instSyncNoteText, instSyncNoteTextLH]}>{cardSyncNote}</Text>
                    </View>
                  )}

                  {/* ★위 「평가」가 «지금 값이 아님»을 말하는 한 줄★ (BACKLOG ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹ᵃ′¹ᵃ)
                      금액과 시각은 한 벌로만 들어오므로(`mockAssetAsOf` 가 없으면 금액도
                      없다) 여기 한 곳만 보면 된다. 문장은 앱에서 짓지 않는다 — PC 와
                      **같은 한 벌**(`mockPersistedAssetNote`)이다. 위 `cardSyncNote` 와는
                      섞이지 않는다: 그 줄은 `running`·`paused` 에만 서고 이 줄은 스냅샷이
                      한 번도 안 온 멎은 계좌에만 선다. */}
                  {!!mockAssetNote && (
                    <View style={styles.instSyncNote}>
                      <Ionicons name="time-outline" size={13} color={Colors.warning} />
                      <Text style={[styles.instSyncNoteText, instSyncNoteTextLH]}>{mockAssetNote}</Text>
                    </View>
                  )}

                  {/* ★거래소·증권사에 걸려 있는 내 주문 — 폰에는 이 칸이 0곳이었다★
                      (BACKLOG ᵒᵐᶜ-b¹ᵇ³ · PC 는 `cb6b1d5a4` · 해외주식은 ᵒᵐᶜ-b¹ᵇ²ᵇ)
                      활성 코인·현물·글로벌선물·해외주식 계좌 하나에만 그린다(어느
                      자산군을 묻는가는 `coinOpenOrdersAskable` 한 벌이다). 다른 카드는
                      0픽셀이다. 곳 이름(거래소/증권사)도 화면이 정하지 않는다 —
                      `openOrdersVenueLabel` 한 벌이다.
                      ★`[]` 와 `null` 을 뭉치지 않는다(§178)★ 「걸린 주문이 없다」는
                      **물어본 뒤에만** 쓴다 — 못 물어본 회는 사유를 적는다. 뭉치면
                      거래소에 걸린 주문을 고객이 없는 것으로 읽고, 그대로 한 번 더
                      내면 실자금 이중주문이다. */}
                  {inst.id === openOrdersTargetId && (() => {
                    const oo =
                      openOrders && openOrders.id === inst.id
                        ? coinOpenOrdersStateOf(openOrders.resp, openOrders.thrown)
                        : ({ kind: 'loading' } as const);
                    return (
                      <View style={styles.openOrdersBox}>
                        <Text style={styles.openOrdersTitle}>{openOrdersTitle(inst.asset_class)}</Text>
                        {oo.kind === 'loading' ? (
                          <Text style={[styles.openOrdersMuted, openOrdersMutedLH]}>불러오는 중…</Text>
                        ) : oo.kind === 'unknown' ? (
                          <Text style={[styles.openOrdersWarn, openOrdersWarnLH]}>{oo.note}</Text>
                        ) : oo.rows.length === 0 ? (
                          <Text style={[styles.openOrdersMuted, openOrdersMutedLH]}>
                            {openOrdersEmptyText(inst.asset_class)}
                          </Text>
                        ) : (
                          <>
                            {oo.rows.map((r) => (
                              <View key={r.order_id} style={styles.openOrderRow}>
                                <Text style={[styles.openOrderCell, { flex: 0.7 }]}>
                                  {openOrderSideLabel(r.side)}
                                </Text>
                                <Text style={[styles.openOrderCell, { flex: 1.4 }]} numberOfLines={1}>
                                  {r.symbol}
                                </Text>
                                <Text style={[styles.openOrderCell, { flex: 1.3, textAlign: 'right' }]}>
                                  {openOrderPriceText(r)}
                                </Text>
                                <Text style={[styles.openOrderCell, { flex: 1.2, textAlign: 'right' }]}>
                                  {openOrderQtyText(r)}
                                </Text>
                              </View>
                            ))}
                            <Text style={[styles.openOrdersMuted, openOrdersMutedLH]}>
                              {openOrdersReadonlyNote(inst.asset_class)}
                            </Text>
                          </>
                        )}
                      </View>
                    );
                  })()}

                  <View style={styles.instActions}>
                    {/* ★[초기화] — 모의투자 계좌에만 있다★ (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ¹·ᵐ³ᵃ²)
                        종전에는 되돌리는 길이 모의투자 «매매» 화면 헤더에만 있었고,
                        그 화면은 국내주식만 담아 **코인·해외주식 모의 계좌는 폰에서
                        되돌릴 길이 0곳**이었다. 여기 두면 자산군을 안 가린다.
                        ★폭★ 모의 계좌에는 [연결 확인] 이 애초에 0픽셀이므로
                        (`canRecheckConnection`·`canRecheckStockConnection` 둘 다
                        `isMock` 이면 false) 이 줄의 최대는 [초기화]+[일시정지]+[중지]
                        +[🗑] — 실계좌 코인이 이미 쓰고 있는 넷과 같은 수이고 글자는
                        더 짧다. 새 줄이 생기지 않는다.
                        ★이름을 적는다★ 아이콘만 두면 새로고침으로 읽힌다 — 매매
                        화면에서 고쳤던 바로 그 함정이다. 색도 채우지 않고 테두리만
                        둬서 [일시정지](노랑 채움)와 눈으로 갈린다.
                        판정은 PC 와 같은 한 벌이 낸다 — 실계좌에는 그리지 않는다. */}
                    {canResetMockInstance({ isMock: inst.is_mock, backendId: inst.id }) && (
                      <TouchableOpacity
                        disabled={resetting === inst.id}
                        onPress={(e) => { e.stopPropagation(); onResetMock(inst.id, inst.name, isRunning, ac); }}
                        style={[styles.actionBtn, styles.resetBtn]}
                        accessibilityRole="button"
                        accessibilityLabel={`${inst.name} 모의투자 계좌 초기화`}
                      >
                        {resetting === inst.id ? (
                          <ActivityIndicator size="small" color={Colors.warning} />
                        ) : (
                          <>
                            <Ionicons name="refresh" size={11} color={Colors.warning} />
                            <Text style={[styles.actionText, styles.resetBtnText]}>초기화</Text>
                          </>
                        )}
                      </TouchableOpacity>
                    )}
                    {/* ★[연결 확인] — 물어볼 곳이 있는 계좌에만 있다★
                        코인(2026-09-07 조각 ⓒ-2)은 `crypto-balance` 가 저장된 키로
                        거래소에 직접 묻는다 — 중지된 계좌도 답한다.
                        주식·선물옵션(조각 ⓒ-2⁸)은 `stock-balance` 가 **가동 중인**
                        런타임 broker 만 읽으므로 실행중일 때만 묻는다. 중지된 계좌는
                        서버가 `not_running` 을 줄 것이 이미 정해져 있어 0픽셀이다 —
                        못 하는 일을 누를 수 있게 두고 눌러야 알려 주지 않는다.
                        판정·문구는 순수 함수 한 벌이고 여기서 만들지 않는다. */}
                    {recheckKind !== null && (
                      <TouchableOpacity
                        disabled={checking === inst.id}
                        onPress={(e) => { e.stopPropagation(); onRecheck(inst.id, inst.name, recheckKind, ac); }}
                        style={[styles.actionBtn, styles.checkBtn]}
                      >
                        {checking === inst.id ? (
                          <ActivityIndicator size="small" color={Colors.textPrimary} />
                        ) : (
                          <>
                            <Ionicons name="link-outline" size={11} color={Colors.textPrimary} />
                            <Text style={styles.actionText}>연결 확인</Text>
                          </>
                        )}
                      </TouchableOpacity>
                    )}
                    {/* ★실행중일 때만 [일시정지] 를 준다★ 멈춰 있는 계좌에 일시정지는
                        할 말이 없다. 백엔드는 이때 예약매매 전략도 함께 멈춘다
                        (`pause_strategies_for_instance`) — 그 전까지는 인스턴스만
                        'paused' 가 되고 전략은 계속 실주문을 냈다. */}
                    {isRunning && (
                      <TouchableOpacity
                        disabled={busy === inst.id}
                        onPress={(e) => { e.stopPropagation(); onPause(inst.id); }}
                        style={[styles.actionBtn, styles.pauseBtn]}
                      >
                        {busy === inst.id ? (
                          <ActivityIndicator size="small" color={Colors.textPrimary} />
                        ) : (
                          <>
                            <Ionicons name="pause" size={11} color={Colors.textPrimary} />
                            <Text style={styles.actionText}>일시정지</Text>
                          </>
                        )}
                      </TouchableOpacity>
                    )}
                    {/* ★시작만 막고 중지는 남긴다★ 이미 「실행중」으로 켜져 있는
                        계좌를 끄는 길까지 막으면 고객이 그 거짓 배지를 내릴 수 없다.
                        `stop_instance` 는 어댑터를 타지 않으므로 실제로 꺼진다. */}
                    <TouchableOpacity
                      disabled={busy === inst.id || (!!dead && !isRunning)}
                      onPress={(e) => { e.stopPropagation(); onToggle(inst.id, isRunning); }}
                      style={[
                        styles.actionBtn,
                        isRunning ? styles.stopBtn : styles.startBtn,
                        !!dead && !isRunning && styles.deadBtn,
                      ]}
                    >
                      {busy === inst.id ? (
                        <ActivityIndicator size="small" color={Colors.textPrimary} />
                      ) : !!dead && !isRunning ? (
                        <>
                          <Ionicons name="ban-outline" size={11} color={Colors.textMuted} />
                          <Text style={[styles.actionText, styles.deadBtnText]}>{dead.buttonLabel}</Text>
                        </>
                      ) : (
                        <>
                          <Ionicons name={isRunning ? 'stop' : 'play'} size={11} color={Colors.textPrimary} />
                          <Text style={styles.actionText}>{isRunning ? '중지' : '시작'}</Text>
                        </>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={(e) => { e.stopPropagation(); onDelete(inst.id, inst.name); }}
                      style={styles.deleteBtn}
                    >
                      <Ionicons name="trash-outline" size={13} color={Colors.error} />
                    </TouchableOpacity>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}

        {deadLines.length > 0 && (
          <View style={styles.deadSummary}>
            {deadLines.map((l) => (
              <Text key={l.text} style={[styles.deadSummaryText, deadSummaryTextLH]}>
                ⛔ 시작할 수 없는 계좌 — {l.names.join(' · ')}: {l.text}
              </Text>
            ))}
          </View>
        )}

        {noOrderNames.length > 0 && (
          <View style={styles.noOrderSummary}>
            <Text style={[styles.noOrderSummaryText, noOrderSummaryTextLH]}>
              ⚠ 주문이 전송되지 않는 계좌 — {noOrderNames.join(' · ')}: 국내 선물·옵션은
              지금 주문이 증권사로 나가지 않습니다(모의투자로 켜셔도 같습니다). 시세·잔고
              조회와 전략 가동은 됩니다.
            </Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton
          label="인스턴스 추가"
          variant="primary"
          size="lg"
          onPress={() => router.push('/instance-add' as any)}
          leading={<Ionicons name="add" size={18} color={Colors.textPrimary} />}
        />
      </View>
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Platform.OS === 'ios' ? 50 : 14,
    paddingBottom: 14,
  },
  backBtn: { paddingRight: 8 },
  headerTitle: { fontSize: FontSize.lg, color: Colors.textPrimary, fontWeight: FontWeight.semibold, flex: 1 },

  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
  kpiCard: {
    flexBasis: '47%',
    flexGrow: 1,
  },

  syncNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    borderLeftWidth: 3,
    borderLeftColor: Colors.warning,
  },
  syncNoteText: { flex: 1, color: Colors.textMuted, fontSize: FontSize.xs },

  gateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.xl,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    borderLeftWidth: 3,
    borderLeftColor: Colors.info,
  },
  gateLive: { borderLeftColor: Colors.profit },
  gateTitle: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  gateSub: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },

  sectionHeader: {
    color: Colors.textPrimary,
    fontSize: FontSize.lg,
    fontWeight: FontWeight.bold,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xxl,
    paddingBottom: Spacing.md,
    letterSpacing: -0.2,
  },
  classRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.md,
  },
  classCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    padding: Spacing.lg,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  classHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  className: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  classCount: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: Spacing.sm },
  classAsset: { color: Colors.textPrimary, fontSize: FontSize.base, fontWeight: FontWeight.bold, marginTop: Spacing.sm },
  classPct: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },

  filterRow: {
    flexDirection: 'row',
    // 칩 수가 계좌에 따라 늘어난다(전체 + 가진 자산군). 한 줄이면 밀려 나간다.
    flexWrap: 'wrap',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
  },
  filterChip: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  filterChipActive: { backgroundColor: Colors.errorBg, borderColor: Colors.primary },
  filterText: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.medium },
  filterTextActive: { color: Colors.primary, fontWeight: FontWeight.bold },

  emptyHint: { color: Colors.textMuted, fontSize: FontSize.sm },

  // 로딩 스켈레톤
  skeletonList: { paddingHorizontal: Spacing.lg, gap: Spacing.md, marginTop: Spacing.xs },
  skeletonCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    padding: Spacing.lg,
  },
  skeletonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

  instCard: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    marginVertical: Spacing.xs,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    overflow: 'hidden',
    ...Elevation.sm,
  },
  instCardActive: { borderColor: Colors.primary, borderWidth: 1 },
  // 알림이 짚어 준 카드 — '활성'(고객이 고른 계좌)과 다른 사실이라 색을 나눈다.
  instCardLinked: { borderColor: Colors.warning, borderWidth: 1 },
  instAccent: { width: 3 },
  instBody: { flex: 1, padding: Spacing.lg },
  instHead: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: Spacing.lg, gap: Spacing.sm },
  instName: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold, flexShrink: 1 },
  instMeta: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: Spacing.xs },

  sysStop: {
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.40)',
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    marginTop: Spacing.sm,
  },
  // ★줄 높이는 여기 없다★ 배율만큼 키운 값을 JSX 에서 덧입힌다(`sysStopTextLH`) —
  //   두 곳에 적으면 갈린다(`lib/instancesCardStateLineHeight`).
  sysStopText: { color: Colors.warning, fontSize: 11 },
  instSyncNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surfaceSunken,
    borderRadius: Radius.sm,
  },
  // ★줄 높이는 여기 없다★ 배율만큼 키운 값을 JSX 에서 덧입힌다(`instSyncNoteTextLH`).
  instSyncNoteText: { flex: 1, color: Colors.textMuted, fontSize: FontSize.xs },

  // ★거래소 미체결 칸★ 경고가 아니라 «읽는 표»다 — 카드 안 통계와 같은 가라앉은 톤.
  openOrdersBox: {
    backgroundColor: Colors.surfaceSunken,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    marginBottom: Spacing.lg,
    gap: 4,
  },
  openOrdersTitle: { color: Colors.textSecondary, fontSize: 11, fontWeight: FontWeight.semibold },
  // ★줄 높이는 `lib/instancesOpenOrdersLineHeight` 한 곳에만 있다★ 여기 다시 적으면
  //   두 곳이 갈린다 — JSX 에서 `openOrdersMutedLH` 로 배율만큼 키워 덧입힌다.
  openOrdersMuted: { color: Colors.textMuted, fontSize: 11 },
  // 못 물어본 회 — 「없다」와 눈으로 갈려야 한다(§178).
  // ★줄 높이는 `lib/instancesOpenOrdersLineHeight` 한 곳에만 있다★(`openOrdersWarnLH`)
  openOrdersWarn: { color: Colors.warning, fontSize: 11 },
  openOrderRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  openOrderCell: { color: Colors.textPrimary, fontSize: 11 },

  instStats: {
    flexDirection: 'row',
    marginBottom: Spacing.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.surfaceSunken,
    borderRadius: Radius.sm,
  },
  statLabel: { color: Colors.textMuted, fontSize: FontSize.xxs },
  statValue: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold, marginTop: 2 },

  instActions: { flexDirection: 'row', gap: 6 },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 7,
    borderRadius: Radius.xs,
  },
  startBtn: { backgroundColor: Colors.success },
  deadMark: { fontSize: 13 },
  deadBox: {
    backgroundColor: 'rgba(239,68,68,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.40)',
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    marginTop: Spacing.sm,
  },
  // ★줄 높이는 `lib/instancesCardNoticeLineHeight` 한 곳에만 있다★ 여기 다시 적으면
  //   두 곳이 갈린다 — 배율만큼 키운 값을 JSX 에서 덧입힌다(`deadTextLH`).
  deadText: { color: Colors.error, fontSize: 11 },
  // 봇이 멈춘 갈래는 노랑(주의), 계좌는 멈췄는데 봇이 도는 갈래는 빨강(실자금이 움직인다).
  botBox: {
    backgroundColor: 'rgba(255,214,10,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,214,10,0.35)',
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    marginTop: Spacing.sm,
  },
  botBoxAlert: {
    backgroundColor: 'rgba(239,68,68,0.10)',
    borderColor: 'rgba(239,68,68,0.40)',
  },
  // ★줄 높이는 `lib/instancesCardNoticeLineHeight` 한 곳에만 있다★(`botTextLH`)
  botText: { color: Colors.warning, fontSize: 11 },
  // ★주문 미전송 고지★ 빨강(`deadBox`)이 아니라 노랑이다 — 이 계좌는 시작되고
  //   조회·전략 가동도 된다. 못 하는 것은 주문 전송 하나뿐이다.
  noOrderBox: {
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    marginTop: Spacing.sm,
  },
  // ★줄 높이는 `lib/instancesCardNoticeLineHeight` 한 곳에만 있다★(`noOrderTextLH`)
  noOrderText: { color: Colors.warning, fontSize: 11 },
  noOrderSummary: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
    borderRadius: Radius.sm,
  },
  // ★줄 높이는 `lib/instancesSummaryLineHeight` 한 곳에만 있다★ 여기 다시 적으면
  //   두 곳이 갈린다 — 배율만큼 키운 값을 JSX 에서 덧입힌다(`noOrderSummaryTextLH`).
  noOrderSummaryText: { color: Colors.warning, fontSize: 11 },

  botTextAlert: { color: Colors.error },
  linkNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderRadius: Radius.sm,
  },
  // ★줄 높이는 `lib/instancesLinkNoteLineHeight` 한 곳에만 있다★ 여기 다시 적으면
  //   두 곳이 갈린다 — 배율만큼 키운 값을 JSX 에서 덧입힌다(`linkNoteTextLH`).
  linkNoteText: { color: Colors.warning, fontSize: 11, flex: 1 },
  deadSummary: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: 'rgba(239,68,68,0.08)',
    borderRadius: Radius.sm,
    gap: 4,
  },
  // ★줄 높이는 `lib/instancesSummaryLineHeight` 한 곳에만 있다★(`deadSummaryTextLH`)
  deadSummaryText: { color: Colors.error, fontSize: 11 },
  deadBtn: { backgroundColor: Colors.surfaceSunken },
  deadBtnText: { color: Colors.textMuted },
  stopBtn: { backgroundColor: Colors.error },
  pauseBtn: { backgroundColor: Colors.warning },
  checkBtn: { backgroundColor: Colors.info },
  // 되돌릴 수 없는 일이라 경고색이되, 채우지 않고 테두리만 — 옆의 [일시정지](노랑
  // 채움)·[중지](빨강 채움)와 한눈에 갈린다. 매매 화면 헤더의 [초기화] 와 같은 옷이다.
  resetBtn: { backgroundColor: 'transparent', borderWidth: 1, borderColor: Colors.warning },
  resetBtnText: { color: Colors.warning },
  actionText: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  deleteBtn: {
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.xs,
    backgroundColor: Colors.error + '15',
  },

  footer: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.borderDark,
    backgroundColor: Colors.background,
  },
});
