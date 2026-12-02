// 주문 — 기존 ALPHA-LABEL file_66/file_67/file_69 정밀 재현
//   상단: < 주문
//   3 탭: 매수 / 매도 / 정정취소
//   본문: 종목명 · 종류 · 수량 (- + 주 가) · 가격 (- + 원 ☐시장가) + 매수/매도 버튼

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { SESSION_CAVEAT_LINE_HEIGHTS } from '../src/lib/sessionCaveatLineHeight';
import { ORDER_PENDING_LINE_HEIGHTS } from '../src/lib/orderPendingLineHeight';
import { ORDER_NOTE_LINE_HEIGHTS } from '../src/lib/orderNoteLineHeights';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { BeigeBtn, StepBtn } from '../src/ui/FormRow';
import OrderConfirmModal from '../src/ui/OrderConfirmModal';
import { useInstances } from '../src/store/instances';
import { useSelectedStock } from '../src/store/selected';
import api, {
  fetchMarketSession,
  fetchInstanceOpenOrders,
  type MyPaperMarketSession,
  type InstanceOpenOrdersResp,
} from '../src/api/client';
import {
  orderTarget,
  orderBlockReason,
  initialPriceSeed,
  nextOrderPrice,
} from '../src/lib/phoneOrderTarget';
import { orderAccountLine } from '../src/lib/orderAccountLine';
import { orderReturnNotice, orderBackAction } from '../src/lib/orderReturnAfterLogin';
import { sessionMarketFor } from '../src/lib/marketSessionView';
import { orderTabClosedNotice } from '../src/lib/orderMarketClosed';
import { useFocusInterval } from '../src/hooks/useFocusInterval';
import {
  orderSendReachWarning,
  confirmWithSendReach as withSendReach,
} from '../src/lib/orderSendReach';
import {
  orderAccountPicker,
  PICKER_TITLE,
  PICKER_HINT,
} from '../src/lib/orderAccountPicker';
import { ORDER_ACCOUNT_CHANGE_LABEL } from '../src/lib/phoneOrderAccount';
import {
  pendingListState,
  pendingScopeNote,
  pendingRowFor,
  orderTabOpenOrdersTarget,
  pendingScopePanelFor,
} from '../src/lib/pendingOrdersView';
// ★인스턴스 탭·PC 코인 패널이 쓰는 그 한 벌★ 여기서 새 문구를 짓지 않는다.
import {
  coinOpenOrdersStateOf,
  openOrdersTitle,
  openOrdersEmptyText,
  openOrdersReadonlyNote,
  openOrderSideLabel,
  openOrderQtyText,
  openOrderPriceText,
} from '../src/lib/coinOpenOrders';
import { pendingMeasuredNote, openOrdersMeasuredNote } from '../src/lib/pendingMeasuredAt';
import {
  OPEN_ORDERS_REFRESH_MS,
  shouldAutoRefreshOpenOrders,
} from '../src/lib/openOrdersAutoRefresh';
import { orderTabAccountScope } from '../src/lib/orderTabAccountScope';
import {
  cancelDecision,
  cancelDoneText,
  cancelFailAlert,
} from '../src/lib/cancelPendingOrder';
import {
  modifyDecision,
  modifyDoneText,
  modifyFailAlert,
} from '../src/lib/modifyPendingOrder';
import { modifyRecheck } from '../src/lib/modifyRecheck';
import { modifyPrecheck } from '../src/lib/modifyPrecheck';
import { cancelRecheck } from '../src/lib/cancelRecheck';
import {
  INSTANCE_TAB_SUFFIX_MODIFY,
  cancelRequestFor,
  instancePendingState,
  manageFailAlert,
  manageOutcome,
  modifyRequestFor,
  pendingRawFromOpenOrders,
} from '../src/lib/instanceOrderManage';
import { allQtyFill, allQtyNote } from '../src/lib/allQtyFill';
import {
  orderPlaceAlert,
  bridgePanelPendingTableNote,
  orderNotSentNoAccountAlert,
} from '../src/lib/orderPlaceResult';
import { orderErrorAlert, orderThrownText } from '../src/lib/orderResultWarning';
import { sellableState } from '../src/lib/sellableQty';
import { sellableCoverageNote } from '../src/lib/holdingsCoverage';
import { orderAccountHoldings } from '../src/lib/orderAccountHoldings';
import { orderAccountCash, type AccountCashEntry } from '../src/lib/orderAccountCash';
import { sellAllQtyFill } from '../src/lib/sellAllQtyFill';
import { buyableState } from '../src/lib/buyableCash';
import { buyMaxQtyFill } from '../src/lib/buyMaxQtyFill';
import { orderConfirmCapacityWarning } from '../src/lib/orderConfirmCapacity';
import {
  filledQtyNoteText,
  filledQtyNoteTextFor,
  type FilledQtyNote,
  type FilledQtyNoteFor,
} from '../src/lib/filledQtyNote';
import { balanceReloadControl } from '../src/lib/balanceReloadControl';
import { afterOrderRefresh, type OrderOutcome } from '../src/lib/afterOrderRefresh';
import {
  QTY_UNIT_BUTTON,
  PRICE_UNIT_TEXT,
  qtyUnitActive,
  pressQtyUnit,
  type QtyUnit,
} from '../src/lib/orderQtyUnit';
import {
  LOAN_DATE_VALUE_TEXT,
  loanDateVisible,
  pressLoanDate,
} from '../src/lib/orderLoanDate';
import {
  sanitizeQtyInput,
  sanitizePriceInput,
  stepQty,
  stepPriceByTick,
  priceTickHint,
  priceOffTickWarning,
  pricePlaceholder,
} from '../src/lib/orderNumberField';
import {
  orderKindLabel,
  orderKindOptions,
  pickOrderKind,
} from '../src/lib/orderKindChoice';

type Side = 'buy' | 'sell' | 'modify';

export default function OrderScreen() {
  // 큰글씨 고객의 「장 마감」 단서 줄 높이를 배율만큼 같이 키운다(`lib/sessionCaveatLineHeight`).
  const { fontScale } = useWindowDimensions();
  // ★미체결 안내 네 줄도 같은 배율로 키운다(`lib/orderPendingLineHeight`)★ 넷 다
  //   fs 11 / lh 16 이라 145% 에서 환산비가 1.003 으로 떨어져 윗줄 받침과 아랫줄
  //   첫 획이 붙는다. 배율 1 인 고객 화면은 `scaledLineHeight` 가 그대로 돌려주므로
  //   **0픽셀 변경**이다.
  const acctScopeLH = {
    lineHeight: scaledLineHeight(ORDER_PENDING_LINE_HEIGHTS.pendingAccountScope, fontScale),
  };
  const scopeLH = {
    lineHeight: scaledLineHeight(ORDER_PENDING_LINE_HEIGHTS.pendingScope, fontScale),
  };
  const mutedLH = {
    lineHeight: scaledLineHeight(ORDER_PENDING_LINE_HEIGHTS.openOrdersMuted, fontScale),
  };
  const warnLH = {
    lineHeight: scaledLineHeight(ORDER_PENDING_LINE_HEIGHTS.openOrdersWarn, fontScale),
  };
  // ★사유 줄 다섯 자리도 같은 배율로 키운다(`lib/orderNoteLineHeights`)★ 다섯 다
  //   fs 11 / lh 17(비 1.5455)이라 **130% 부터** 한글 줄상자 1.3 아래로 떨어져
  //   윗줄 받침과 아랫줄 첫 획이 붙는다. 여기에는 ★주문을 막은 사유★ 와 「어느 계좌로
  //   나가는가」가 들어 있어, 붙어서 못 읽히면 고객이 사유를 모른 채 다시 누른다.
  //   배율 1 인 고객 화면은 `scaledLineHeight` 가 그대로 돌려주므로 **0픽셀 변경**이다.
  const noteLH = {
    lineHeight: scaledLineHeight(ORDER_NOTE_LINE_HEIGHTS.noteText, fontScale),
  };
  const acctLH = {
    lineHeight: scaledLineHeight(ORDER_NOTE_LINE_HEIGHTS.acctText, fontScale),
  };
  const pickerHintLH = {
    lineHeight: scaledLineHeight(ORDER_NOTE_LINE_HEIGHTS.pickerHint, fontScale),
  };
  const pickerNoteLH = {
    lineHeight: scaledLineHeight(ORDER_NOTE_LINE_HEIGHTS.pickerNote, fontScale),
  };
  const pickerRowReasonLH = {
    lineHeight: scaledLineHeight(ORDER_NOTE_LINE_HEIGHTS.pickerRowReason, fontScale),
  };
  const { activeInstance, instances, activeId, setActive } = useInstances();
  // 세션이 만료돼 로그인 화면에 밀려났다가 **이 화면으로 돌아온** 회인가.
  // 돌아온 회에는 수량·가격 칸이 비어 있는 이유를 한 줄 적는다(`lib/orderReturnAfterLogin`).
  const routeParams = useLocalSearchParams();
  // ★계좌가 온 «뒤» 에 다시 짓는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ)★ 종전에는 마운트 한 번만
  //   짓는 `useState` 초기값이었다 — 그 순간 `useInstances` 는 아직 계좌를 안 줬으므로
  //   문장이 **언제나** 계좌 모름 갈래로 굳었다. 닫혔는지만 상태로 들고, 말은 매 그리기
  //   때 그 한 벌(`orderReturnNotice`)에 계좌를 넘겨 짓는다.
  const [returnNoteClosed, setReturnNoteClosed] = useState(false);
  const returnNotice = returnNoteClosed
    ? null
    : orderReturnNotice(routeParams as Record<string, unknown>, {
        assetClass: activeInstance?.asset_class ?? null,
        isMock: activeInstance?.is_mock ?? null,
        brokerType: activeInstance?.broker_type ?? null,
        connectionType: activeInstance?.connection_type ?? null,
        running: activeInstance ? activeInstance.status === 'running' : undefined,
      });
  // 주문 대상은 시세 화면과 **같은 store** 를 따른다. 화면이 따로 기억하면
  // 두 화면이 다른 종목을 말하게 된다(그게 이 화면이 앓던 병이다).
  const { stock } = useSelectedStock();
  const target = orderTarget(stock);
  const stockName = target.name;
  const stockCode = target.code;

  // ── 장 상태 ────────────────────────────────────────────────────────────
  // ★누르기 전에 말한다★ 여태 이 화면은 장 상태를 한 글자도 몰랐고(`marketCountdown`·
  //   `is_open` grep 0건), 고객은 수량·가격을 다 채우고 확인창까지 지난 **뒤에야**
  //   서버가 준 「장 마감 — 정규장(…)에만 주문할 수 있습니다」를 받았다.
  //   판정은 시세 탭과 **같은 한 벌**을 쓴다(`lib/marketSessionView`) — 두 화면이
  //   장 상태를 다르게 말하면 안 된다. 못 받으면 null 그대로 두고 종전 화면 그대로다.
  // ★자산군은 이 폼이 정한 그 값을 읽는다(2026-10-01 · 소스로 셌다)★ 여태 여기는
  //   `stock?.assetClass ?? null` 로 읽어, 자산군이 비어 있으면 `sessionMarketFor` 가
  //   `null` 을 내고 **서버에 아예 묻지 않았다**. 그런데 바로 위 `orderTarget` 은 같은
  //   빈 값을 `?? 'stock'` 으로 보고 **국내주식 주문을 받고 있었다** — 한 화면이
  //   「주문할 수 있다」면서 「장 마감」은 한 글자도 안 했다(AI 브리핑에서 고른 종목이
  //   그 자리다 — `app/briefing.tsx` 가 자산군을 안 실었다). 기본값을 두 벌로 두지
  //   않는다 — `target.assetClass` 한 값만 읽는다.
  const [session, setSession] = useState<MyPaperMarketSession | null>(null);
  const sessionMarket = sessionMarketFor(target.assetClass);
  const loadSession = React.useCallback(() => {
    if (!sessionMarket) { setSession(null); return; }
    let alive = true;
    fetchMarketSession(sessionMarket).then((s) => { if (alive) setSession(s); });
    return () => { alive = false; };
  }, [sessionMarket]);
  React.useEffect(() => {
    setSession(null);   // 종목이 바뀌면 이전 시장의 판정을 그대로 쓰지 않는다
    return loadSession();
  }, [loadSession]);
  // 개폐장은 하루 두 번이라 촘촘히 볼 이유가 없다. 화면을 떠나면 멈춘다.
  useFocusInterval(loadSession, 60_000);
  const [side, setSide] = useState<Side>('buy');
  // ★탭마다 «다른 서버 경로»라 다른 말을 한다★ 매수·매도는 인스턴스 주문 라우트를
  //   타고 모의 어댑터가 장 시간으로 거절하지만, 정정·취소는 주문 엔진 라우트
  //   (`/api/order/modify`·`/cancel`)를 타고 거기엔 장 시간 게이트가 0줄이다.
  //   한 벌로 말하면 취소하러 온 고객이 「지금은 안 나간다」로 읽고 접는다
  //   (근거는 `lib/orderMarketClosed` 머리말).
  const closedNotice = orderTabClosedNotice(side, session);
  const [qty, setQty] = useState('1');
  // 가격 칸은 실시세가 있을 때만 채운다 — 받은 적 없는 숫자를 넣지 않는다(§178).
  const [price, setPrice] = useState(target.priceSeed);
  const [priceMemo, setPriceMemo] = useState(() => initialPriceSeed(target));
  // 주문 종류는 이 한 칸이 전부다 — 「종류」 라벨도 [시장가] 체크박스도 여기서 나온다.
  // 화면이 종류를 따로 기억하면 두 위젯이 어긋나고, 어긋난 쪽(폼)이 거짓이 된다.
  const [isMarket, setIsMarket] = useState(false);
  // 시장가로 바꿀 때 '친 가격은 안 쓰인다' 를 남기는 자리(할 말이 없으면 `null`).
  const [kindNoteText, setKindNoteText] = useState<string | null>(null);
  const [orderNo, setOrderNo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  // 계좌 고르개. 이 화면을 떠나지 않고 바꾸기 위한 것이라 화면 state 로 충분하다
  // (떠났다 오면 종목·수량·가격이 비는 것이 이 조각이 없애려는 바로 그 일이다).
  const [showAccounts, setShowAccounts] = useState(false);

  // 미체결 표 — 이 화면은 여태 조회를 한 적이 없는데 '없습니다' 라고 단정했다(§178).
  const [pendingRaw, setPendingRaw] = useState<unknown>(null);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingLoaded, setPendingLoaded] = useState(false);
  const [pendingError, setPendingError] = useState<unknown>(null);
  // ★이 표는 탭을 열 때 한 번만 잰다★ 그 뒤로 다시 묻는 코드가 이 화면에 0줄이다.
  // 그러니 고객이 보고 있는 줄이 «언제» 받은 것인지는 화면이 말해야 한다
  // (판정·문구는 `lib/pendingMeasuredAt` 한 벌). 폰이 응답을 받은 시각이다 —
  // 서버 시계를 쓰면 시계 오차가 그대로 거짓말이 된다.
  const [pendingMeasuredAt, setPendingMeasuredAt] = useState<number | null>(null);

  // ★WO-B5 (2026-10-28) 미체결 표의 출처★ 폰 주문은 `POST /api/instances/{id}/order` 로 나가고 그
  //   경로는 `Order` 표에 행을 안 남긴다 — `/api/account/pending` 은 앱에서 낸 주문을 못 본다.
  //   물어볼 수 있는 계좌면 `GET /api/instances/{id}/open-orders` 를 읽어 옛 표 줄 모양으로 옮기고
  //   (판정 함수들은 그대로), 그 밖(계좌 없음·미지원 자산군)은 종전 장부 그대로다.
  const instanceTargetId = orderTabOpenOrdersTarget(
    side,
    activeInstance?.id ?? null,
    activeInstance?.asset_class ?? null,
  );
  const fetchPendingRaw = React.useCallback(async (): Promise<{ data: unknown }> => {
    if (instanceTargetId === null) return api.getPending();
    const resp = await fetchInstanceOpenOrders(instanceTargetId);
    const st = coinOpenOrdersStateOf(resp, null);
    const bridge = bridgePanelPendingTableNote(resp?.reason ?? null, {
      assetClass: activeInstance?.asset_class ?? null,
      isMock: activeInstance?.is_mock ?? null,
      connectionType: activeInstance?.connection_type ?? null,
    });
    const base = st.kind === 'unknown' ? st.note : '미체결 주문을 조회하지 못했습니다.';
    return { data: pendingRawFromOpenOrders(resp, bridge ? `${base} ${bridge}` : base) };
  }, [instanceTargetId, activeInstance?.asset_class, activeInstance?.is_mock, activeInstance?.connection_type]);

  const loadPending = React.useCallback(async () => {
    setPendingLoading(true);
    setPendingError(null);
    try {
      const res = await fetchPendingRaw();
      setPendingRaw(res.data);
      setPendingLoaded(true);
      // ★받은 회에만 찍는다★ 실패한 조회에 시각을 남기면 낡은 표가 방금 받은 것이 된다.
      setPendingMeasuredAt(Date.now());
    } catch (e) {
      // 사유를 손에 쥔다 — 버리면 고객은 왜 못 봤는지 끝내 알 수 없다.
      setPendingError(e);
    } finally {
      setPendingLoading(false);
    }
  }, [fetchPendingRaw]);

  // 정정/취소 탭을 열 때 잰다. 매수·매도 탭에서는 두드리지 않는다(안 보이는 표다).
  useEffect(() => {
    if (side === 'modify') loadPending();
  }, [side, loadPending]);

  // ── 증권사·거래소에 «걸려 있는» 내 주문 (2026-09-18, 조각 ᶜᵖⁿ-b⁶ᵃ) ─────────────
  //
  // ★위 표가 말만 하던 자리다★ `PENDING_SCOPE_NOTE` 는 「이 앱에서 낸 주문은 이 장부에
  // 적히지 않는다」고 밝히고 고객을 증권사·거래소 앱으로 내보냈다. 그 주문을 물어볼 문은
  // 이미 있다 — `GET /api/instances/{id}/open-orders`(READ-ONLY). PC 코인 패널과 폰
  // 「인스턴스」 탭은 그것을 쓰는데 이 화면만 안 썼다.
  // ★위 표의 [취소]·[정정]·[전량] 은 0줄 바뀌지 않는다★ 이 칸은 **조회만** 한다
  //   (서버 라우트가 읽기 전용이고, 어댑터 줄에는 정정이 전제하는 `order_number` 가 없다).
  // ★`at` 은 «폰이 답을 받은 시각» 이다(조각 ᶜᵖⁿ-b⁶ᵃ³)★ 위 표와 같은 규약.
  // ★그리고 이제 스스로 다시 묻는다(조각 ᶜᵖⁿ-b⁶ᵃ³ˣ)★ 밝히기만 하면 값은 그대로라,
  //   고객은 낡은 「없습니다」를 지금 상태로 읽고 같은 지정가를 한 번 더 건다
  //   (실자금 이중주문). 주기·최소간격은 `lib/openOrdersAutoRefresh` 한 벌이다 —
  //   같은 엔드포인트를 부르는 다른 세 자리(인스턴스 탭 카드 · PC 주식·코인 패널)와
  //   **같은 15초**다. 위 「미체결」 표는 [취소]·[정정]·[전량] 이 고른 줄을 전제하므로
  //   **0줄 바뀌지 않는다**(손 아래에서 바뀌면 고른 줄이 다른 주문이 된다).
  // `thrown` — 조회가 **답을 못 받고 던진** 회의 예외. `resp` 가 `null` 인 것만으로는
  // 「오프라인이라 못 물었다」와 「몸통이 비었다」를 가를 수 없어 따로 들고 있는다.
  const [openOrders, setOpenOrders] = useState<
    { id: number; resp: InstanceOpenOrdersResp | null; thrown: unknown; at: number } | null
  >(null);
  const openOrdersTargetId = orderTabOpenOrdersTarget(
    side,
    activeInstance?.id ?? null,
    activeInstance?.asset_class ?? null,
  );
  // 마지막으로 **물어본** 시각. 화면이 뜨는 순간 아래 두 곳이 같이 부르는데,
  // 그대로 두면 주문 화면을 열 때마다 거래소 조회가 두 번 나간다.
  const openOrdersAskedAt = React.useRef<number | null>(null);
  const loadOpenOrders = React.useCallback(async () => {
    if (openOrdersTargetId === null) { setOpenOrders(null); return; }
    openOrdersAskedAt.current = Date.now();
    // ★조회 실패를 삼키지 않는다(§178 · 조각 ᵝ¹ᵅ¹ᵃ¹ᵝ)★ 던져진 예외를 그대로 들고 가
    //   화면이 **왜** 못 봤는지 적는다 — PC 가 이미 하는 것과 같은 규약이다.
    let resp: InstanceOpenOrdersResp | null = null;
    let thrown: unknown = null;
    try {
      resp = await fetchInstanceOpenOrders(openOrdersTargetId);
    } catch (err) {
      thrown = err;
    }
    // 어느 계좌에 물은 답인지 함께 담는다 — 늦게 온 답이 «다른 계좌» 의 주문으로
    // 그려지지 않게 렌더가 `id` 를 대조한다(인스턴스 탭과 같은 규약).
    setOpenOrders({ id: openOrdersTargetId, resp, thrown, at: Date.now() });
  }, [openOrdersTargetId]);
  useEffect(() => { loadOpenOrders(); }, [loadOpenOrders]);
  // 화면을 떠나거나 앱이 백그라운드로 가면 멈추고, 돌아오면 즉시 한 번 맞춘다
  // (`useFocusInterval` — 저사양 기기 배터리 규약. 새로 지은 규칙 0개).
  useFocusInterval(() => {
    if (!shouldAutoRefreshOpenOrders(openOrdersAskedAt.current, Date.now())) return;
    void loadOpenOrders();
  }, OPEN_ORDERS_REFRESH_MS);
  // ★위 표의 범위 고지가 «아래 칸» 을 가리킬 수 있는가(조각 ᶜᵖⁿ-b⁶ᵃ¹)★
  //   그 고지는 고객을 증권사·거래소 앱으로 내보내는 문장으로 끝나는데, 이제 바로
  //   아래 칸이 그 주문을 보여 준다 — 틀린 말은 아니지만 낡았다.
  //   ★받은 목록을 세울 때만 가리킨다(§178)★ 못 물어본 회(모의 계좌·키 없음·키움
  //   OCX 브리지·조회 실패)에 서 있는 것은 «사유 문장» 이다. 그때 「아래 칸에서
  //   확인하세요」라고 하면 고객은 빈손으로 그 칸을 보고, 진짜로 확인할 수 있는
  //   곳을 못 듣는다. 그 회는 종전 문장 그대로 둔다.
  const openOrdersState =
    openOrdersTargetId !== null && openOrders !== null && openOrders.id === openOrdersTargetId
      ? coinOpenOrdersStateOf(openOrders.resp, openOrders.thrown)
      : null;
  // 칸에 실제로 그려지는 상태 한 벌 — 아래 렌더와 위 범위 고지가 **같은 값**을 본다.
  // (칸이 아예 없으면 `null`, 첫 답이 오기 전이면 `loading`.)
  const openOrdersPanel =
    openOrdersTargetId !== null
      ? openOrdersState ?? ({ kind: 'loading' } as const)
      : null;
  // ★조회 중에 고객을 앱 밖으로 내보내지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ¹ˣ)★ 종전에는 답이 오기
  //   전까지 고지가 「증권사·거래소 앱에서 확인해 주세요」였다가 목록이 도착하면
  //   「아래 「…」 칸에서 확인하세요」로 **한 번 바뀌었다** — 먼저 읽고 나간 고객은
  //   바로 아래에 답이 서는 것을 못 본다. 제목은 `openOrdersTitle` 한 벌로 만든다.
  const openOrdersScopePanel = pendingScopePanelFor(
    openOrdersPanel,
    activeInstance?.asset_class ?? null,
  );

  // 보유 수량 — 매도 탭은 여태 「몇 주를 팔 수 있는지」를 한 줄도 안 보여줬다.
  // 조회하는 코드가 이 화면에 0줄이었다(조각 ㋿¹⁹⁵ᶠ).
  const [holdingsRaw, setHoldingsRaw] = useState<unknown>(null);
  const [holdingsLoading, setHoldingsLoading] = useState(false);
  const [holdingsLoaded, setHoldingsLoaded] = useState(false);
  const [holdingsError, setHoldingsError] = useState<unknown>(null);
  // 보유 응답의 헤더 — `X-Holdings-Unreachable` 하나를 읽으려고 둔다(계좌 탭과 한 벌).
  // 서버가 **물어보려다 터진** 계좌 수다. 못 받은 회는 `null` 이고 화면은 침묵한다(§178).
  const [holdingsHeaders, setHoldingsHeaders] = useState<Headers | null>(null);

  const loadHoldings = React.useCallback(async () => {
    setHoldingsLoading(true);
    setHoldingsError(null);
    try {
      const res = await api.getHoldings();
      setHoldingsRaw(res.data);
      // 이번 회의 헤더만 쥔다 — 못 받았으면 지난 것을 남기지 않는다(지난 사정을
      // 지금 일로 말하게 된다).
      setHoldingsHeaders(res.headers ?? null);
      setHoldingsLoaded(true);
    } catch (e) {
      // 사유를 손에 쥔다 — 버리면 고객은 왜 못 봤는지 끝내 알 수 없다.
      setHoldingsError(e);
      setHoldingsHeaders(null);
    } finally {
      setHoldingsLoading(false);
    }
  }, []);

  // 매도 탭에서만 두드린다. 매수·정정 탭에서는 안 보이는 줄이다.
  useEffect(() => {
    if (side === 'sell') loadHoldings();
  }, [side, loadHoldings]);

  const sellable = sellableState({
    loading: holdingsLoading,
    loaded: holdingsLoaded,
    error: holdingsError,
    raw: holdingsRaw,
    code: stockCode,
    instanceId: activeInstance?.id ?? null,
  });

  // 「이 계좌의 보유가 조회되지 않았다」의 **사유가 틀릴 수 있는** 회 — 서버가 그 계좌를
  // 물어보려다 터졌으면 「가동중이 아니다」가 아니라 「조회가 실패했다」다(고객이 할 일이
  // 정반대다). 판정·문구는 `lib/holdingsCoverage` 한 벌이 정한다 — 계좌 탭이 쓰는 그 헤더다.
  const sellableCoverage = sellableCoverageNote(holdingsHeaders, sellable.kind);

  // 매수가능 금액 — 매수 탭은 「얼마까지 살 수 있는지」를 한 줄도 안 보여줬다(조각 ㋿¹⁹⁵ᶠ′).
  // ★계좌 요약의 `cash_balance` 가 아니다★ 이 주문은 그 게이트를 타지 않는다.
  // 이 계좌 broker 가 말하는 현금을 그대로 묻는다.
  const [cashRaw, setCashRaw] = useState<unknown>(null);
  const [cashLoading, setCashLoading] = useState(false);
  const [cashLoaded, setCashLoaded] = useState(false);
  const [cashError, setCashError] = useState<unknown>(null);

  const activeInstanceId = activeInstance?.id ?? null;
  const loadStockBalance = React.useCallback(async () => {
    if (activeInstanceId == null) return;
    setCashLoading(true);
    setCashError(null);
    try {
      const res = await api.getInstanceStockBalance(activeInstanceId);
      setCashRaw(res.data);
      setCashLoaded(true);
    } catch (e) {
      // 사유를 손에 쥔다 — 버리면 고객은 왜 못 봤는지 끝내 알 수 없다.
      setCashError(e);
    } finally {
      setCashLoading(false);
    }
  }, [activeInstanceId]);

  // 매수 탭에서만 두드린다. 매도·정정 탭에서는 안 보이는 줄이다.
  useEffect(() => {
    if (side === 'buy') loadStockBalance();
  }, [side, loadStockBalance]);

  const buyable = buyableState({
    loading: cashLoading,
    loaded: cashLoaded,
    error: cashError,
    raw: cashRaw,
    instanceId: activeInstanceId,
  });

  // ★인스턴스 모드(WO-B5)★ 표가 이제 «이 계좌의 증권사·거래소 미체결» 이라 옛 장부 고지
  //   (「이 표는 …장부만 조회합니다」·「계좌를 가리지 않습니다」)는 거짓이다 — 말을 바꾸고,
  //   막는 말 뒤의 「증권사 앱에서 해 주세요」 꼬리도 붙이지 않는다(`decisionPanel` = null).
  const instanceMode = openOrdersTargetId !== null;
  const decisionPanel = instanceMode ? null : openOrdersScopePanel;
  const pending = instancePendingState(
    pendingListState({
      loading: pendingLoading,
      loaded: pendingLoaded,
      error: pendingError,
      raw: pendingRaw,
      openOrdersPanel: decisionPanel,
    }),
    instanceMode ? pendingError : null,
  );
  // 표에 줄이 있을 때만 값이 있다 — 0건일 때는 `pending.note` 가 같은 문장을 담는다.
  // 두 갈래에 **같은 값**을 넘긴다(한 화면이 서로 다른 곳을 가리키면 안 된다).
  const pendingScope = instanceMode ? null : pendingScopeNote(pending, openOrdersScopePanel);
  const pendingMeasured = pendingMeasuredNote(pending, pendingMeasuredAt);

  // ★고른 계좌가 이 탭에서 «실제로 쓰이나»★ 정정/취소는 주문번호로 처리되고 미체결
  // 표는 계좌로 걸러지지 않는다(서버에 거를 칸 자체가 없다 — 모듈 주석의 실측).
  // 그 사실을 화면이 그대로 적게 하는 판정 한 벌이다.
  const legacyTabScope = orderTabAccountScope({
    side,
    pendingKind: pending.kind,
    pendingQueried: pending.kind === 'empty' ? pending.queried : undefined,
  });
  const tabScope = instanceMode
    ? { accountSuffix: INSTANCE_TAB_SUFFIX_MODIFY, accountNote: null, pendingScopeNote: null }
    : legacyTabScope;

  // 종목이 바뀌거나 그 종목의 첫 실시세가 도착하면 한 번만 채운다.
  // 그 뒤로는 건드리지 않는다 — 고객이 입력한 값을 덮으면 안 된다.
  useEffect(() => {
    const r = nextOrderPrice(priceMemo, target);
    if (r.next !== null) {
      setPrice(r.next);
      setPriceMemo(r.memo);
    }
  }, [target.code, target.priceSeed, priceMemo]);

  // [취소] — 무엇을 취소할지는 순수 판정 한 벌이 정한다.
  // ★막는 말도 아래 칸을 가리킨다★ 아래 「…미체결 주문」 칸에 줄이 서 있는데
  // 「취소할 주문이 없습니다」로 끝나면, 고객은 방금 눈으로 본 줄을 두고 «없다»를
  // 읽는다(조각 ᶜᵖⁿ-b⁶ᵃ³ˣ¹). 범위 고지와 **같은 값**을 넘긴다 — 한 화면이 두 곳을
  // 가리키면 안 된다.
  const cancel = cancelDecision({ orderNo, list: pending, panel: decisionPanel });
  const [cancelling, setCancelling] = useState(false);

  const submitCancel = React.useCallback(async () => {
    if (cancel.kind !== 'ready') return;
    const orderNumber = cancel.orderNumber;
    // ★묻기 직전에 한 번 더 잰다★ 이 표는 폴링을 안 해서(`:158` — 탭을 열 때 한 번)
    // 확인창이 든 「주문량」은 그 사이 부분체결이 나도 그대로다. 취소는 보내는 값이
    // 틀리는 자리가 아니라 «설명» 이 틀리는 자리라, 막는 대신 **지금 값으로 묻는다**
    // (판정은 `lib/cancelRecheck`).
    setCancelling(true);
    let after: ReturnType<typeof pendingListState> | null = null;
    let recheckError: unknown = null;
    try {
      const fresh = await fetchPendingRaw();
      setPendingRaw(fresh.data);
      setPendingLoaded(true);
      setPendingError(null);
      setPendingMeasuredAt(Date.now());
      after = pendingListState({ loading: false, loaded: true, error: null, raw: fresh.data });
    } catch (e) {
      // 다시 재지 못했다. 재 보지 않은 것으로 막지 않는다(§178).
      recheckError = e;
      after = null;
    } finally {
      setCancelling(false);
    }
    const gate = cancelRecheck({ orderNumber, fallbackConfirm: cancel.confirm, after });
    if (gate.kind === 'stop') {
      // 이미 목록에 없다 — 확인창을 다 밟은 뒤 404 를 보게 하지 않는다.
      Alert.alert('취소하지 않았습니다', gate.note);
      return;
    }
    // 돈이 걸린 자리다 — 누른 즉시 보내지 않고 무엇을 취소하는지 보여 준다.
    // ★무엇을 취소하는지 말하면서 «이 취소가 나가기는 하는지» 는 안 말했었다★
    // 표를 받는 `api.getPending()` 과 보내는 `api.cancelOrder` 가 같은 클라이언트다.
    // 판정·문구는 `lib/orderSendReach` 한 벌(서버가 «거절» 한 회는 침묵한다).
    // ★근거는 방금 그 조회다★ 화면에 남은 옛 사유가 아니라 지금 잰 회로 판정한다.
    Alert.alert('주문 취소', withSendReach(gate.confirm, recheckError, 'cancel'), [
      { text: '아니오', style: 'cancel' },
      {
        text: '취소하기',
        style: 'destructive',
        onPress: async () => {
          setCancelling(true);
          try {
            if (instanceTargetId !== null) {
              // ★WO-B5★ 인스턴스 어댑터를 직접 부르는 새 라우트. 서버가 `ok:true` 라 한 회만 성공이다.
              const row = pendingRowFor(after ?? pending, orderNumber) ?? null;
              const res = await api.cancelInstanceOrder(instanceTargetId, cancelRequestFor(orderNumber, row));
              const o = manageOutcome(res.data, 'cancel');
              Alert.alert(o.title, o.text);
              if (o.ok) setOrderNo('');
              loadPending();
              return;
            }
            const res = await api.cancelOrder({ order_number: orderNumber });
            Alert.alert('주문 취소', cancelDoneText(res.data));
            setOrderNo('');
            // 취소했다고 말만 하지 않는다 — 표를 다시 받아 실제로 사라졌는지 보인다.
            loadPending();
          } catch (e) {
            // ★「실패」라고 못 박지 않는다★ 서버가 응답하지 않은 회·요청이 서버까지
            //   가지 못한 회는 **취소가 이미 처리됐을 수 있다**. 제목·본문을 가르는
            //   판정은 `lib/cancelPendingOrder.cancelFailAlert` 한 벌이다.
            const alert = instanceTargetId !== null ? manageFailAlert(e, 'cancel') : cancelFailAlert(e);
            Alert.alert(alert.title, alert.text);
          } finally {
            setCancelling(false);
          }
        },
      },
    ]);
  }, [cancel, pending, instanceTargetId, fetchPendingRaw, loadPending]);

  // [정정] — 무엇을 어떻게 바꿀지는 순수 판정 한 벌이 정한다.
  const modify = modifyDecision({ orderNo, list: pending, qty, price, isMarket, panel: decisionPanel });
  const [modifying, setModifying] = useState(false);

  const submitModify = React.useCallback(async () => {
    if (modify.kind !== 'ready') return;
    const body = modify.body;
    // ★묻기 직전에 한 번 더 잰다★ 이 표는 폴링을 안 해서(`:161` — 탭을 열 때 한 번)
    // 확인창이 든 '전' 값은 그 사이 부분체결이 나도 그대로다. 여태는 [정정하기] 를
    // 누른 **뒤에야** `modifyRecheck` 가 막았다 — 옳은 판단이었지만 고객은 확인창을
    // 다 밟고 나서야 알았다. 지금 값으로 먼저 묻는다(판정은 `lib/modifyPrecheck`).
    // ★보내는 값은 이 재측정으로 바뀌지 않는다★ `body` 는 표가 아니라 칸에서 나온다.
    setModifying(true);
    let asked: ReturnType<typeof pendingListState> | null = null;
    let precheckError: unknown = null;
    try {
      const fresh = await fetchPendingRaw();
      setPendingRaw(fresh.data);
      setPendingLoaded(true);
      setPendingError(null);
      setPendingMeasuredAt(Date.now());
      asked = pendingListState({ loading: false, loaded: true, error: null, raw: fresh.data });
    } catch (e) {
      // 다시 재지 못했다. 재 보지 않은 것으로 막지 않는다(§178).
      precheckError = e;
      asked = null;
    } finally {
      setModifying(false);
    }

    const gate = modifyPrecheck({
      fallbackConfirm: modify.confirm,
      fields: { orderNo, qty, price, isMarket },
      after: asked,
    });
    if (gate.kind === 'stop') {
      // 아무것도 보내지 않았다 — 확인창을 다 밟은 뒤에 알게 하지 않는다.
      Alert.alert('정정하지 않았습니다', gate.note);
      return;
    }
    // 돈이 걸린 자리다 — 서버는 5단계 재검증과 예수금 차액 조정을 한다.
    // 무엇이 얼마에서 얼마로 바뀌는지 보여 준 뒤에만 보낸다.
    // 무엇이 바뀌는지 말하면서 «이 정정이 나가기는 하는지» 는 안 말했었다 — 위와 같다.
    // ★근거는 방금 그 조회다★ 화면에 남은 옛 사유가 아니라 지금 잰 회로 판정한다.
    // 확인창이 떠 있는 동안 견줄 '전' 값 — **고객이 방금 본 그 값**이다
    // (다시 못 쟀으면 화면이 들고 있던 값. 못 찾았으면 null — 그때는 견줄 것이 없다).
    const before = pendingRowFor(asked ?? pending, body.order_number) ?? null;
    Alert.alert('주문 정정', withSendReach(gate.confirm, precheckError, 'modify'), [
      { text: '아니오', style: 'cancel' },
      {
        text: '정정하기',
        onPress: async () => {
          setModifying(true);
          try {
            // ★보내기 직전에 한 번 더 묻는다★ 이 표는 스스로 갱신되지 않아, 확인창을
            // 보는 사이 일부가 체결돼도 화면은 옛 숫자를 든 채다. 그 값을 그대로 보내면
            // 서버가 `order_quantity` 를 통째로 갈아끼운다(판정은 `lib/modifyRecheck`).
            let after = null;
            try {
              const fresh = await fetchPendingRaw();
              setPendingRaw(fresh.data);
              setPendingLoaded(true);
              setPendingError(null);
              setPendingMeasuredAt(Date.now());
              after = pendingListState({
                loading: false,
                loaded: true,
                error: null,
                raw: fresh.data,
              });
            } catch {
              // 다시 재지 못했다. 재 보지 않은 것으로 막지 않는다(§178) — 서버가 판정한다.
              after = null;
            }
            const guard = modifyRecheck({ before, body, after });
            if (guard.kind === 'stop') {
              // ★새 값으로 대신 고쳐 보내지 않는다★ 고객이 확인창에서 본 것과 다른
              // 주문이 나가면 안 된다. 보내지 않았다는 사실만 말한다.
              Alert.alert('정정하지 않았습니다', guard.note);
              return;
            }
            if (instanceTargetId !== null) {
              // ★WO-B5★ 정정 수량은 증권사가 «미체결 잔량» 기준으로 받는다 — 체결분을 뺀다.
              const req = modifyRequestFor(body, before);
              if (req === null) {
                Alert.alert(
                  '정정하지 않았습니다',
                  '정정할 주문의 종목·잔량을 확인하지 못했습니다. [다시 조회] 로 목록을 받은 뒤 다시 시도해 주세요.',
                );
                return;
              }
              const res = await api.modifyInstanceOrder(instanceTargetId, req);
              const o = manageOutcome(res.data, 'modify');
              Alert.alert(o.title, o.text);
              if (o.ok) setOrderNo('');   // 정정하면 주문번호가 바뀔 수 있다
              loadPending();
              return;
            }
            const res = await api.modifyOrder(body);
            Alert.alert('주문 정정', modifyDoneText(res.data));
            // 정정했다고 말만 하지 않는다 — 표를 다시 받아 실제로 바뀌었는지 보인다.
            loadPending();
          } catch (e) {
            // ★「실패」라고 못 박지 않는다★ 위 [취소] 와 같은 까닭 — 정정이 이미
            //   처리됐는데 「실패」로 읽으면 고객이 **두 번 정정**을 넣는다.
            const alert = instanceTargetId !== null ? manageFailAlert(e, 'modify') : modifyFailAlert(e);
            Alert.alert(alert.title, alert.text);
          } finally {
            setModifying(false);
          }
        },
      },
    ]);
  }, [modify, pending, orderNo, qty, price, isMarket, instanceTargetId, fetchPendingRaw, loadPending]);

  // [전량] — 무엇을 채울지(또는 왜 못 채우는지)는 순수 판정 한 벌이 정한다.
  // ★백엔드가 `order_quantity` 를 통째로 갈아끼운다★ 그래서 '전량' 은 미체결이 아니라
  // **주문량**이다(`order.py:164`). 미체결로 채우면 부분체결 주문이 조용히 쪼그라든다.
  // ★막는 말도 [취소]·[정정] 과 같은 곳을 가리킨다(조각 ᶜᵖⁿ-b⁶ᵃ³ˣ¹ᵇ)★ 셋이 한 화면에
  // 나란히 서 있는데 한 버튼만 갈 곳을 말하면, 나머지 둘은 「없습니다」로 끝난다.
  const allQty = allQtyFill({ orderNo, list: pending, panel: decisionPanel });
  // 부분체결 줄에서만 남는 말 — 표의 「미체결」 칸과 채운 값이 다르다는 사실이다.
  // ★채운 주수와 함께 쥔다★ 수량 칸이 그 뒤에 바뀌면 이 문장은 지금 수량의 설명이 아니다.
  // ★어느 주문에 대해 한 말인지까지 함께 쥔다★ 이 탭은 수량을 채우는 자리가 둘이고
  // 그중 표 줄 `onPress` 는 **주문번호도 같이** 갈아끼운다. 「주문번호가 바뀌면 지운다」를
  // effect 로 두면 줄을 눌러 세운 설명을 그 effect 가 곧바로 도로 지운다 — 판정을
  // `lib/filledQtyNote` 한 벌에 맡기고 그릴 때 견준다.
  const [allQtyFilled, setAllQtyFilled] = useState<FilledQtyNoteFor>(null);

  const pressAllQty = React.useCallback(() => {
    if (allQty.kind !== 'ready') {
      // 죽은 버튼을 다시 만들지 않는다 — 못 채우면 왜 못 채우는지 말한다.
      Alert.alert('전량', allQty.note);
      return;
    }
    setQty(allQty.qty);
    // 부분체결 줄에서만 말이 있다 — 없으면 담아 둘 것도 없다.
    setAllQtyFilled(
      allQty.note === null
        ? null
        : { qty: allQty.qty, note: allQty.note, orderNo: orderNo.trim() },
    );
  }, [allQty, orderNo]);

  // 탭을 옮기면 이전 탭에서 한 말은 지운다. ★주문번호는 여기서 안 본다★ 그 견줌은
  // `filledQtyNoteTextFor` 가 그릴 때 한다(위 주석).
  useEffect(() => {
    setAllQtyFilled(null);
  }, [side]);
  const allQtyNoteText = filledQtyNoteTextFor(allQtyFilled, qty, orderNo);

  // 매도 탭의 [전량] — 근거가 다르다(미체결 주문량이 아니라 **보유 수량**)라
  // 판정도 따로다. 화면이 이미 만든 `sellable` 을 그대로 넘긴다 — 안내줄에 적힌 수와
  // 채워지는 수가 갈라지면 안 된다.
  const sellAllQty = sellAllQtyFill(sellable);
  const [sellAllQtyFilled, setSellAllQtyFilled] = useState<FilledQtyNote>(null);

  const pressSellAllQty = React.useCallback(() => {
    if (sellAllQty.kind !== 'ready') {
      Alert.alert('전량', sellAllQty.note);
      return;
    }
    setQty(sellAllQty.qty);
    setSellAllQtyFilled({ qty: sellAllQty.qty, note: sellAllQty.note });
  }, [sellAllQty]);

  // 종목·탭·계좌가 바뀌면 이전 보유에 대해 한 말은 지운다 — 다른 종목의 수를
  // 설명하는 문장이 남아 있으면 그 자체가 거짓이 된다.
  useEffect(() => {
    setSellAllQtyFilled(null);
  }, [side, stockCode, activeInstance?.id]);
  const sellAllQtyNoteText = filledQtyNoteText(sellAllQtyFilled, qty);

  // 매수 탭의 [최대] — 근거가 또 다르다(보유 수량이 아니라 **매수가능 현금 ÷ 주문가**)라
  // 판정도 따로다(조각 ㋿¹⁹⁵ᶠ′²). 화면이 이미 만든 `buyable` 을 그대로 넘긴다 —
  // 안내줄의 금액과 채워지는 주수가 다른 현금에서 나오면 안 된다.
  const buyMaxQty = buyMaxQtyFill({ state: buyable, price: Number(price), isMarket });
  const [buyMaxQtyFilled, setBuyMaxQtyFilled] = useState<FilledQtyNote>(null);

  const pressBuyMaxQty = React.useCallback(() => {
    if (buyMaxQty.kind !== 'ready') {
      Alert.alert('최대', buyMaxQty.note);
      return;
    }
    setQty(buyMaxQty.qty);
    setBuyMaxQtyFilled({ qty: buyMaxQty.qty, note: buyMaxQty.note });
  }, [buyMaxQty]);

  // ★주문가가 바뀌면 그 문장은 거짓이 된다★ 채운 주수는 그때의 가격으로 셈한 것이라,
  // 가격·탭·종목·계좌가 바뀌면 근거를 설명하던 줄을 지운다(수량 칸은 고객 것이라 두고,
  // 설명만 거둔다 — 지우지 않으면 화면이 지금 수량의 근거인 척한다).
  useEffect(() => {
    setBuyMaxQtyFilled(null);
  }, [side, stockCode, activeInstance?.id, price, isMarket]);
  // ★수량 칸을 고치면 이 줄은 사라진다★ 채운 수와 화면의 수가 다르면 틀린 말이 된다.
  const buyMaxQtyNoteText = filledQtyNoteText(buyMaxQtyFilled, qty);

  // ── [다시 조회] (조각 ㋿¹⁹⁵ᶠ′²ᵃ) ────────────────────────────────────────────────
  // 매수가능 금액도 보유 수량도 **탭에 들어올 때 한 번**만 쟀다(위 두 `useEffect` 의
  // 의존값이 `side` 뿐이다). 다른 화면에서 주문을 내고 돌아와도 화면의 수는 낡은 채였고,
  // [최대]·[전량] 은 그 낡은 수로 채웠다 — 앱을 껐다 켜는 것 말고는 고칠 방법이 없었다.
  // 두드리는 라우트는 다르지만 판정은 한 벌이다(둘 중 하나만 고쳐지지 않게).
  const buyReload = balanceReloadControl({
    loading: buyable.kind === 'loading',
    instanceId: activeInstanceId,
  });
  const sellReload = balanceReloadControl({
    loading: sellable.kind === 'loading',
    instanceId: activeInstanceId,
  });

  // ★다시 재면 [최대]·[전량] 이 남긴 설명줄은 지운다★ 그 문장은 **이전 조회의 수**로 셈한
  // 것이라 새로 잰 금액·보유가 다르면 그 자리에서 거짓이 된다. 수량 칸은 고객 것이라 두고
  // 설명만 거둔다 — 주문가가 바뀔 때 이 화면이 이미 하는 그 규칙 그대로다.
  // ── 주문 직후 다시 재기 (조각 ㋿¹⁹⁵ᶠ′²ᵃ¹) ───────────────────────────────────
  // 직전 조각은 버튼만 놓았다 — 전송 성공 갈래에 `loadStockBalance`·`loadHoldings` 를
  // 부르는 줄이 0줄이라, 100주를 낸 직후에도 화면의 금액·보유는 주문 전 수 그대로였고
  // [최대]·[전량] 이 그 낡은 수로 채웠다. 고객이 스스로 [다시 조회] 를 눌러야만 풀렸다.
  const [afterOrderNoteText, setAfterOrderNoteText] = useState<string | null>(null);

  const pressBuyReload = React.useCallback(() => {
    setBuyMaxQtyFilled(null);
    // 손으로 다시 재면 「주문 직후에 쟀다」는 설명은 그 자리에서 낡는다 — 거둔다.
    setAfterOrderNoteText(null);
    loadStockBalance();
  }, [loadStockBalance]);

  const pressSellReload = React.useCallback(() => {
    setSellAllQtyFilled(null);
    setAfterOrderNoteText(null);
    loadHoldings();
  }, [loadHoldings]);

  // ★탭·종목·계좌가 바뀌면 그 문장은 다른 수를 가리킨다★ 주문가는 여기 안 넣는다 —
  // 이 줄은 채운 주수의 근거가 아니라 **잔고를 언제 쟀는지**를 말하기 때문이다.
  useEffect(() => {
    setAfterOrderNoteText(null);
  }, [side, stockCode, activeInstanceId]);

  // 전송이 끝난 직후. **다시 재기만 하고, 그 수가 방금 낸 주문을 반영했는지는 단정하지
  // 않는다**(§178 — 증권사마다 다르고 이 회차는 그것을 재지 못했다).
  const runAfterOrderRefresh = React.useCallback(
    // ★갈래를 여기서 다시 적지 않는다★ `OrderOutcome` 한 벌을 그대로 받는다 —
    //   손으로 적은 유니온에 새 갈래(`not_sent`)가 빠져 tsc 가 먼저 걸렸다.
    (outcome: OrderOutcome) => {
      const action = afterOrderRefresh({ outcome, side, instanceId: activeInstanceId });
      if (action.kind !== 'remeasure') return;
      // 다시 재는 동작은 [다시 조회] 가 이미 하는 그것 그대로다(설명줄을 거두고 조회한다).
      if (action.target === 'buy') pressBuyReload();
      else pressSellReload();
      setAfterOrderNoteText(action.note);
    },
    [side, activeInstanceId, pressBuyReload, pressSellReload],
  );

  // [주]·[가] — 수량 단위 버튼. 여태 둘 다 `onPress` 가 없어 **살아 있는 색으로 보이는
  // 죽은 버튼**이었다. 금액 갈래는 전송 경로에 아예 없으므로(백엔드가 `quantity` 만
  // 받는다) 켠 척하지 않고, 왜 못 쓰는지와 대신 무엇을 하면 되는지 말한다.
  const pressQtyUnitBtn = React.useCallback(
    (unit: QtyUnit) => () => {
      const r = pressQtyUnit(unit);
      if (r.note !== null) Alert.alert('수량 단위', r.note);
    },
    [],
  );

  // 「대출일」 — 여태 안이 **비어 있고** `onPress` 도 없는 상자였다. 이 폼의 전송에는
  // 신용 인자가 실리지 않아(어댑터의 `credit` 이 기본값 False 로 남는다) 고를 대출건이
  // 없다. 고른 척하지 않고, 왜 없는지와 신용융자가 어디 있는지 말한다.
  const pressLoanDateBtn = React.useCallback(() => {
    Alert.alert('대출일', pressLoanDate().note);
  }, []);

  // ── 「종류」 ─────────────────────────────────────────────────────────────
  // 라벨은 기억하지 않고 전송값에서 파생시킨다. 드롭다운과 체크박스가 같은 칸을 쓰므로
  // 「지정가」라고 써 놓고 시장가로 나가는 일이 생길 수 없다.
  const orderKind = orderKindLabel(isMarket);
  const tickHintText = priceTickHint(price, isMarket);
  const offTickWarningText = priceOffTickWarning(price, isMarket);

  const applyKind = React.useCallback(
    (kind: '지정가' | '시장가') => {
      const r = pickOrderKind({ kind, isMarket, price });
      if (!r.changed) return;
      setIsMarket(r.isMarket);
      // 가격 칸은 비우지 않는다 — 지정가로 돌아왔을 때 방금 친 값이 사라지면 안 된다.
      setKindNoteText(r.note);
    },
    [isMarket, price],
  );

  // 화살표가 붙어 있으면 눌러서 골라져야 한다. 픽커는 이 화면이 이미 쓰는 `Alert` 다.
  // 뒤로 화살표. ★여태 `router.back()` 하나였다★ 세션이 만료돼 로그인을 거쳐 돌아오면
  // 이 화면이 스택의 **첫 장**이라(로그인 화면은 `replace` 로 옮긴다) 눌러도 아무 일이
  // 일어나지 않았다 — 고객이 주문 화면에 갇힌다. 갈 곳이 없으면 첫 화면으로 내보낸다.
  const pressBack = React.useCallback(() => {
    const act = orderBackAction(router.canGoBack?.());
    if (act.kind === 'back') router.back();
    else router.replace(act.pathname as never);
  }, []);

  const pressKind = React.useCallback(() => {
    Alert.alert('주문 종류', undefined, [
      ...orderKindOptions(isMarket).map((o) => ({
        text: o.label,
        onPress: () => applyKind(o.kind),
      })),
      { text: '닫기', style: 'cancel' as const },
    ]);
  }, [isMarket, applyKind]);

  // 가격을 다시 치면 그 숫자에 대해 한 말은 낡는다 — 낡은 수를 남겨 두지 않는다.
  useEffect(() => {
    setKindNoteText(null);
  }, [price, side]);

  // 어느 계좌로 낼지 **이 화면에서** 고른다 — 종목·수량·가격을 버리고 계좌 탭에
  // 다녀오지 않아도 된다. 못 고르는 계좌도 숨기지 않고 이유와 함께 보여 준다.
  const picker = orderAccountPicker(
    instances.map((i) => ({
      id: i.id,
      name: i.name,
      brokerType: i.broker_type,
      accountNo: i.account_no,
      isMock: i.is_mock,
      assetClass: i.asset_class,
    })),
    activeId,
  );

  const blockReason = orderBlockReason({
    target,
    qty,
    price,
    isMarket,
    hasInstance: !!activeInstance?.id,
    // 어디로 나가는지도 따진다 — 이 폼은 국내주식 폼인데 코인·해외주식·국내 선물
    // 계좌가 활성이면 서버가 그 종목코드를 엉뚱한 곳으로 보낸다(`lib/phoneOrderAccount`).
    // `brokerType` 도 넘긴다 — 자산군이 국내주식이어도 그 증권사에 붙을 어댑터가
    // 없으면 주문은 증권사까지 가지 않는다(계좌 탭이 ⛔ 로 막아 둔 바로 그 계좌다).
    account: activeInstance
      ? {
          assetClass: activeInstance.asset_class,
          name: activeInstance.name,
          brokerType: activeInstance.broker_type,
        }
      : null,
    // ★「계좌 변경」 을 짚어도 되는 회인가★ 이 폼의 주문을 받을 수 있는 계좌가 하나도
    //   없으면 바꿀 것이 없다 — 그때는 만들러 보낸다(`lib/phoneOrderAccount` 의 자리 규약).
    accountPlace: picker.choices.some((c) => c.selectable) ? 'form' : 'formOnly',
  });
  const canSubmit = side === 'modify' ? true : blockReason === null;

  // 확인창을 열기 전에도 어느 계좌로 나가는지 보인다 — 계좌가 없으면 `null` 이라
  // 줄 자체가 없다(그 말은 사유 줄이 이미 한다).
  const acctLine = orderAccountLine(
    activeInstance
      ? {
          name: activeInstance.name,
          brokerType: activeInstance.broker_type,
          accountNo: activeInstance.account_no,
          isMock: activeInstance.is_mock,
        }
      : null,
  );

  // ★이 주문이 나가기는 하는가★ 주문(`placeInstanceOrder`)은 이 탭이 방금 두드린
  // 조회와 **같은 서버·같은 클라이언트**로 나간다 — 매수 탭은 매수가능 금액
  // (`getInstanceStockBalance`), 매도 탭은 보유 수량(`getHoldings`)이다.
  // 그 회가 서버에 닿지 못했다면 주문 요청도 같은 곳에서 막힐 공산이 크다.
  // 판정·문구는 `lib/orderSendReach` 한 벌이 정한다(서버가 «거절» 한 회는 침묵한다).
  const sendWarning = orderSendReachWarning(side === 'sell' ? holdingsError : cashError);

  // 고르개의 각 줄에 «이 계좌로 얼마까지 살 수 있나» 를 적는다(조각 49 · BACKLOG ⓠ).
  // ★조각 48 과 사정이 다르다★ 보유(`getHoldings`)는 계정 전체를 한 번에 주지만
  // 잔고(`getInstanceStockBalance`)는 **인스턴스 id 를 받는다** — 계좌마다 따로 물어야
  // 한다. 그래서 아무 때나 두드리지 않는다: **매수 탭에서 고르개를 연 동안**,
  // **이 폼의 주문을 받을 수 있는 계좌에만** 한 번씩이다.
  const [acctCash, setAcctCash] = useState<Record<number, AccountCashEntry>>({});

  // 고르개를 닫거나 탭을 옮기면 잰 것을 버린다 — 다음에 열 때 낡은 수를 지금 값처럼
  // 보여 주지 않는다(§178). 다시 열면 그때 다시 잰다.
  useEffect(() => {
    if (showAccounts && side === 'buy') return;
    setAcctCash((prev) => (Object.keys(prev).length === 0 ? prev : {}));
  }, [showAccounts, side]);

  useEffect(() => {
    if (!showAccounts || side !== 'buy') return;
    for (const c of picker.choices) {
      // 못 고르는 계좌(코인·해외 등)에는 묻지 않는다 — 이 폼의 주문이 갈 곳이 아니다.
      if (!c.selectable) continue;
      const id = c.id;
      // 이미 두드린 계좌는 다시 묻지 않는다(이 effect 는 매 렌더 다시 돈다).
      if (acctCash[id] !== undefined) continue;
      setAcctCash((prev) =>
        prev[id] !== undefined
          ? prev
          : { ...prev, [id]: { loading: true, loaded: false, error: null, raw: null } },
      );
      api
        .getInstanceStockBalance(id)
        .then((res) =>
          setAcctCash((prev) => ({
            ...prev,
            [id]: { loading: false, loaded: true, error: null, raw: res.data },
          })),
        )
        .catch((e) =>
          // 사유를 손에 쥔다 — 버리면 고객은 왜 못 봤는지 끝내 알 수 없다.
          setAcctCash((prev) => ({
            ...prev,
            [id]: { loading: false, loaded: false, error: e, raw: null },
          })),
        );
    }
  }, [showAccounts, side, picker.choices, acctCash]);

  // 고르개의 각 줄에 «이 계좌가 이 종목을 들고 있다» 를 적는다(조각 48).
  // ★새 요청 0건★ 매도 탭이 이미 받아 둔 `holdingsRaw` 하나를 다시 쓴다 —
  // `getHoldings` 는 인스턴스 id 를 안 받고 계정 전체를 주는데, `sellableState` 가
  // 활성 계좌 줄만 쓰고 나머지를 버리고 있었다. 재 보지 못한 탭에서는 침묵한다.
  const acctHoldings = orderAccountHoldings({
    loading: holdingsLoading,
    loaded: holdingsLoaded,
    error: holdingsError,
    raw: holdingsRaw,
    code: stockCode,
  });

  const acctCashLines = orderAccountCash({ isBuy: side === 'buy', byId: acctCash });

  // ★확인창이 견주는 수(조각 ⓟ¹ᵐ)★ 폼이 이미 잰 매수가능 금액·보유 수량을 그대로
  // 넘긴다 — 같은 응답을 두 번 읽지 않는다. 판정은 `lib/orderConfirmCapacity` 한 벌이고
  // [최대]·[전량] 이 채우는 그 수와 같은 근거다. 못 쟀으면 `null` 이라 종전 그대로다.
  const capacityWarning = orderConfirmCapacityWarning({
    side: side === 'sell' ? 'sell' : 'buy',
    qty: Number(qty) || 0,
    price: Number(price) || 0,
    isMarket,
    buyable,
    sellable,
  });

  const openConfirm = () => setShowConfirm(true);

  const submitOrder = async () => {
    setShowConfirm(false);
    if (!activeInstance?.id) {
      // ★여기는 확인창을 **다 밟은 뒤**다★ 버튼은 `canSubmit` 이 막으므로 이 문이
      //   서는 회는 확인창이 열려 있는 동안 계좌가 사라진 회다. 그 회에 종전 문구
      //   (「인스턴스 없음 / 계좌를 먼저 선택하세요」)는 **주문이 나갔는지를 한 글자도
      //   안 말했고**, 계좌가 0개가 된 회에 고를 것이 없는데 고르라고 했다.
      //   문구는 `lib/orderPlaceResult` 한 벌이 쥔다(새 어휘 0줄 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹³⁾).
      const notSent = orderNotSentNoAccountAlert(instances.length > 0);
      Alert.alert(notSent.title, notSent.body);
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.placeInstanceOrder(activeInstance.id, {
        side: side === 'sell' ? 'sell' : 'buy',
        symbol: stockCode,
        quantity: Number(qty),
        price: isMarket ? undefined : Number(price),
        order_type: isMarket ? 'market' : 'limit',
      });
      // ★사유를 버리지도, 주문번호를 버리지도 않는다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵)★
      // 예전엔 `message || '주문번호: …'` 였다 — 사유가 있으면 번호가 사라지고,
      // 사유가 비면(CCXT 갈래는 **언제나** 빈다) 「주문 실패 / 주문번호: -」 가 전부였다.
      // ★어디서 확인하나 — 계좌마다 다르다(조각 ᶜᵖⁿ-b⁶ᵃ⁴)★ 「미체결 내역에서 확인하라」
      // 는 말은 고객을 바로 위 표로 보내는데, 이 화면이 낸 주문은 그 장부에 **한 건도
      // 없다**. 실계좌·물어볼 수 있는 자산군이면 그 주문이 실제로 들어 있는 칸
      // (`ᶜᵖⁿ-b⁶ᵃ` 의 「…미체결 주문」)을 가리킨다. 모르면 종전 문장 그대로다.
      // ★모의 계좌면 «도는가» 까지 넘긴다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ)★ 이 값을 안 넘기면
      // 모의 갈래 둘(`mockOrderCheckLedgerPointsToExecuted`·`mockStoppedOrderHasNoLedger`)
      // 이 **둘 다 안 걸려** 종전 문장(「미체결·체결 내역에서 확인해 주세요」)으로
      // 떨어진다 — 그 「미체결」 은 모의 계좌에서도 언제나 0건이다. 모의투자 화면
      // (`mock-trading.tsx:376`)은 이미 같은 값을 넘기고 있었다.
      const placed = orderPlaceAlert(res.data, undefined, {
        assetClass: activeInstance?.asset_class ?? null,
        isMock: activeInstance?.is_mock ?? null,
        // ★국내주식 모의는 증권사로 갈린다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²)★ `mock` 이면
        // 제품 안 가상엔진이고, 한투 모의는 **실제 KIS 모의투자 서버**다. 이 값을
        // 안 넘기면 한투 모의 국내주식이 종전처럼 「계좌 → 체결」 을 가리킨다.
        brokerType: activeInstance?.broker_type ?? null,
        // ★키움 OCX 브리지는 그 칸이 답하지 못한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ)★ 이 값을 안
        // 넘기면 그 계좌도 「증권사 미체결 주문」 칸을 가리킨다 — 서버는 그 연결에
        // `adapter_no_open_orders` 로 답하므로 고객은 답 없는 칸까지 갔다 되돌아온다.
        connectionType: activeInstance?.connection_type ?? null,
        running: activeInstance ? activeInstance.status === 'running' : undefined,
      });
      Alert.alert(placed.title, placed.body);
      // 접수됐으면 이 화면의 금액·보유는 그 순간 낡는다. 그 자리에서 다시 잰다.
      runAfterOrderRefresh(placed.outcome);
    } catch (e: any) {
      // ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴★ 이 갈래로 오는 백엔드 문장(`order_error_text.ORDER_ERROR_TAIL`)
      // 은 「무슨 일이 있었나」와 「다시 내기 전에 무엇을 확인하라」를 **한 줄로** 잇는다.
      // 여태 그것을 통짜로 실어 가장 중요한 한 줄이 문단에 묻혔고, 제목까지 「주문 오류」라
      // 실패로 단정돼 읽혔다 — 그대로 버튼을 한 번 더 누르면 실자금 이중주문이다.
      // 문구는 한 글자도 새로 만들지 않고 자리만 가른다(못 가르면 여태 그대로다).
      // ★서버가 사유를 한 글자도 못 준 회의 기본 문장(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ)★ 여태 이 자리는
      // 「… 체결·미체결 내역을 확인한 뒤 **다시 시도해 주세요.**」였다 — 접수됐는지 가장
      // 모르는 자리에서 재주문을 권했고(실자금 이중주문), 그 「미체결 내역」은 이 화면의
      // 주문이 한 건도 없는 표였다. 문구는 새로 짓지 않고 이미 있는 셋을 잇는다.
      // ★답을 못 받은 회도 재주문을 권하지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²)★ `Network request
      // failed` 갈래는 기본 문장을 안 쓰고 공용 문장(끝이 「잠시 후 다시 시도해 주세요」)
      // 을 그대로 돌려줬다. 그 갈래가 「요청이 기기를 못 떠났다」는 뜻이 아니라는 것을
      // 런타임 소스로 쟀다 — 서버가 주문을 받은 뒤 답만 끊긴 회가 같은 문자열로 온다.
      // 가름은 `orderThrownText` 한 벌이다(화면에 `if` 를 두지 않는다).
      // ★서버가 사유를 준 회에도 «어디서 보나» 를 말한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹)★
      // 여태 이 자리는 계좌를 `orderThrownText` 에만 넘겼다 — 그래서 **폰이 스스로
      // 지은 회**(`orderThrownFallback`·`orderNetworkFailText`)만 칸을 가리켰고,
      // 백엔드 `ORDER_ERROR_TAIL` 이 실려 온 회는 「미체결 목록과 체결내역」이라고만
      // 했다. 그 「미체결 목록」은 이 화면의 주문이 구조적으로 0건인 표다. 같은
      // 계좌·같은 «모름» 에 두 가지 말을 하지 않게 **같은 계좌를 둘 다에** 넘긴다.
      // 가름은 `orderCheckLedgerPointsToPanel` 한 벌이라 모의 계좌는 여태 그대로다.
      const thrownAccount = {
        assetClass: activeInstance?.asset_class ?? null,
        isMock: activeInstance?.is_mock ?? null,
        // ★접수 갈래와 **같은 계좌**를 넘긴다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ)★ 안 넘기면 같은
        // 계좌가 예외로 끝난 회에만 답 없는 칸을 가리킨다.
        connectionType: activeInstance?.connection_type ?? null,
        // ★모의 갈래 넷은 이 둘이 있어야 갈린다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″)★ 여태 접수
        // 갈래에만 넘겼다 — 그래서 같은 모의 계좌가 접수된 회엔 「앱 「계좌 → 체결」
        // 에서 확인해 주세요」를 듣고, **접수됐는지 모르는 회엔 한 줄도 못 들었다.**
        // `brokerType` 이 없으면 한투 모의 국내주식이 «제품 안 엔진» 으로 읽히고,
        // `running` 이 없으면 도는 회·멎은 회가 둘 다 «모름» 으로 떨어진다.
        brokerType: activeInstance?.broker_type ?? null,
        running: activeInstance ? activeInstance.status === 'running' : undefined,
      };
      const failed = orderErrorAlert(orderThrownText(e, thrownAccount), thrownAccount);
      Alert.alert(failed.title, failed.body);
      // 접수됐는지조차 모른다 — 그래서 더욱 다시 잰다(모르는 것은 모른다고 적는다).
      runAfterOrderRefresh('unknown');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* 헤더 */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={pressBack}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>주문</Text>
        <View style={styles.headerRight} />
      </View>

      {/* 다시 로그인해 돌아온 회 — 왜 칸이 비었는지 적는다. 누르면 닫힌다. */}
      {returnNotice !== null && (
        <TouchableOpacity
          style={styles.returnNoteBox}
          onPress={() => setReturnNoteClosed(true)}
          accessibilityRole="button"
          accessibilityLabel="안내 닫기"
        >
          <Ionicons name="information-circle-outline" size={14} color={Colors.warning} />
          <Text style={[styles.noteText, noteLH, { color: Colors.warning }]}>{returnNotice}</Text>
          <Ionicons name="close" size={14} color={Colors.textMuted} />
        </TouchableOpacity>
      )}

      {/* ★장이 닫혀 있으면 누르기 전에 적는다★ 세 탭 위에 두되 **탭마다 다른 말**을
          한다 — 정정/취소는 장 시간 게이트가 없는 다른 라우트를 탄다(`side` 를 넘기는
          이유). 주문을 막지는 않는다(버튼을 잠그면 시간외·예약을 쓰는 고객까지 막게
          되고, 그건 이 화면이 정할 일이 아니다). */}
      {closedNotice !== null && (
        <View style={styles.closedNoteBox}>
          <Ionicons name="moon-outline" size={14} color={Colors.warning} />
          <View style={styles.closedNoteBody}>
            <Text style={[styles.noteText, noteLH, styles.closedNoteTitle]}>{closedNotice.title}</Text>
            <Text style={[styles.noteText, noteLH]}>{closedNotice.hint}</Text>
            {/* ★서버가 스스로 붙인 단서를 버리지 않는다(§178)★ 휴장일 달력은 «아는
                해»만 반영한다 — 없는 해에는 평일이면 열린 것으로 보고 답하므로,
                그 회의 「장 마감」·「정규장」은 단정이 아니다. PC 는 이 칸을 이미
                읽는다(`lib/marketSessionBadge` 의 툴팁 · 주문 패널 안내). 문구는
                서버 것을 **그대로** 쓴다 — 두 벌이 되면 해가 바뀔 때 한쪽이 낡는다. */}
            {closedNotice.caveat !== null && (
              <Text
                style={[
                  styles.noteText,
                  styles.closedNoteCaveat,
                  { lineHeight: scaledLineHeight(SESSION_CAVEAT_LINE_HEIGHTS.order, fontScale) },
                ]}
              >
                {closedNotice.caveat}
              </Text>
            )}
          </View>
        </View>
      )}

      {/* 3 탭 */}
      <View style={styles.tabBar}>
        {(['buy', 'sell', 'modify'] as const).map((s) => (
          <TouchableOpacity
            key={s}
            style={[
              styles.tab,
              side === s && (s === 'buy' ? styles.tabBuyActive : s === 'sell' ? styles.tabSellActive : styles.tabModifyActive),
            ]}
            onPress={() => setSide(s)}
          >
            <Text style={[styles.tabText, side === s && styles.tabTextActive]}>
              {s === 'buy' ? '매수' : s === 'sell' ? '매도' : '정정/취소'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* 종목명 — 시세 화면에서 고른 그 종목이다 */}
        <Row label="종목명">
          {stockCode === '' ? (
            <Text style={[styles.fieldText, { color: Colors.textMuted }]}>선택된 종목 없음</Text>
          ) : (
            <>
              <Text style={styles.fieldText}>{stockName}</Text>
              <Ionicons name="caret-down" size={9} color={Colors.textMuted} style={{ marginLeft: 4 }} />
              <Text style={[styles.fieldText, { marginLeft: 16, color: Colors.textMuted }]}>{stockCode}</Text>
            </>
          )}
        </Row>

        {/* 정정/취소: 주문번호 */}
        {side === 'modify' && (
          <Row label="주문번호">
            <TextInput
              style={styles.flexInput}
              placeholder="주문번호"
              placeholderTextColor={Colors.textPlaceholder}
              value={orderNo}
              onChangeText={setOrderNo}
            />
          </Row>
        )}

        {/* 종류 (매수/매도만) */}
        {side !== 'modify' && (
          <Row label="종류">
            <TouchableOpacity style={styles.drop} onPress={pressKind}>
              <Text style={styles.fieldText}>{orderKind}</Text>
              <Ionicons name="caret-down" size={9} color={Colors.textMuted} style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          </Row>
        )}

        {/* 수량 */}
        <Row label="수량">
          {/* 몇 주를 내는지 폼에서 보여 준다 — 여태 이 숫자는 확인창에서 처음 보였다. */}
          <TextInput
            style={styles.numInput}
            placeholder="수량"
            placeholderTextColor={Colors.textPlaceholder}
            keyboardType="number-pad"
            value={qty}
            onChangeText={(t) => setQty(sanitizeQtyInput(t))}
          />
          <Text style={styles.numUnit}>주</Text>
          <StepBtn symbol="-" onPress={() => setQty(stepQty(qty, -1))} />
          <StepBtn symbol="+" onPress={() => setQty(stepQty(qty, 1))} />
          {side === 'modify' ? (
            <BeigeBtn label="전량" active={allQty.kind === 'ready'} onPress={pressAllQty} />
          ) : (
            <>
              {/* 매도 탭에만 붙는다 — 살 때는 「전량」의 근거(보유 수량)가 없다.
                  보유를 실제로 읽었을 때만 살아 있는 색이고, 아니면 왜 못 채우는지 말한다. */}
              {side === 'sell' && (
                <BeigeBtn
                  label="전량"
                  active={sellAllQty.kind === 'ready'}
                  onPress={pressSellAllQty}
                />
              )}
              {/* 매수 탭에만 붙는다 — 살 때의 근거는 보유가 아니라 **매수가능 현금**이다.
                  현금을 실제로 읽었고 나눌 주문가가 있을 때만 살아 있는 색이고,
                  아니면 왜 못 채우는지 말한다(시장가는 나눌 가격이 아예 없다). */}
              {side === 'buy' && (
                <BeigeBtn
                  label="최대"
                  active={buyMaxQty.kind === 'ready'}
                  onPress={pressBuyMaxQty}
                />
              )}
              {/* 켜져 있는 단위만 살아 있는 색이다. [가](금액)는 이 폼이 낼 수 없는
                  갈래라 꺼진 색이고, 눌리면 왜 못 쓰는지 말한다. */}
              <BeigeBtn
                label={QTY_UNIT_BUTTON['주']}
                active={qtyUnitActive('주')}
                onPress={pressQtyUnitBtn('주')}
              />
              <BeigeBtn
                label={QTY_UNIT_BUTTON['금액']}
                active={qtyUnitActive('금액')}
                onPress={pressQtyUnitBtn('금액')}
              />
            </>
          )}
        </Row>

        {/* 얼마까지 살 수 있는지 — 누른 뒤에 증권사가 거절해서 알려 주면 늦다.
            ★막지 않는다★ 가동중이 아닌 계좌의 잔고는 조회되지 않으므로, 못 읽은 것을
            '살 돈이 0원' 으로 읽고 막으면 살 수 있는 고객이 못 산다(§178). */}
        {side === 'buy' && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>{buyable.note}</Text>
          </View>
        )}

        {/* 낡은 금액을 다시 잰다 — 모양·글자는 정정/취소 탭의 [다시 조회] 그대로다. */}
        {side === 'buy' && buyReload.kind === 'shown' && (
          <TouchableOpacity style={styles.balanceReload} onPress={pressBuyReload}>
            <Ionicons name="refresh" size={12} color={Colors.textMuted} />
            <Text style={styles.pendingReloadText}>{buyReload.label}</Text>
          </TouchableOpacity>
        )}

        {/* 이 금액을 **언제** 쟀는지 — 주문을 낸 직후에 다시 잰 수라면 그렇게 말한다.
            ★반영됐다고 단정하지 않는다★ 미체결 주문이 주문가능금액을 즉시 깎는지는
            증권사마다 달라, 이 앱은 그것을 재지 못했다(§178). */}
        {side === 'buy' && afterOrderNoteText !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>{afterOrderNoteText}</Text>
          </View>
        )}

        {/* [최대] 가 무엇을 채웠는지 — 채운 뒤에도 그 주수의 근거(현금·주문가·수수료)가
            화면에 남아 있어야 한다. 주문가를 고치면 이 줄은 사라진다(위 effect). */}
        {side === 'buy' && buyMaxQtyNoteText !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>{buyMaxQtyNoteText}</Text>
          </View>
        )}

        {/* 몇 주를 팔 수 있는지 — 누른 뒤에 알려 주면 늦다.
            ★막지 않는다★ 가동중이 아닌 계좌의 보유는 이 조회에 오지 않으므로,
            0 을 '팔 것이 없다' 로 읽고 막으면 팔 수 있는 고객이 못 판다(§178).
            재 본 것과 그 근거만 적고 판정은 증권사·거래소가 한다. */}
        {side === 'sell' && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>{sellable.note}</Text>
          </View>
        )}

        {/* 서버가 «물어보려다 터진» 계좌가 있으면 위 줄의 사유를 바로잡는다.
            ★막지 않는다★ 여전히 팔 수 있다 — 다만 「없다」의 까닭이 다를 수 있다는 것만
            적는다. 헤더가 없는 회(구버전 서버 포함)는 0픽셀 그대로다. */}
        {side === 'sell' && sellableCoverage !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="alert-circle-outline" size={14} color={Colors.warning} />
            <Text style={[styles.noteText, noteLH, { color: Colors.warning }]}>{sellableCoverage}</Text>
          </View>
        )}

        {/* 낡은 보유를 다시 잰다 — 매수 탭과 같은 판정·같은 모양이다. */}
        {side === 'sell' && sellReload.kind === 'shown' && (
          <TouchableOpacity style={styles.balanceReload} onPress={pressSellReload}>
            <Ionicons name="refresh" size={12} color={Colors.textMuted} />
            <Text style={styles.pendingReloadText}>{sellReload.label}</Text>
          </TouchableOpacity>
        )}

        {/* 이 보유를 **언제** 쟀는지 — 매수 탭과 같은 판정·같은 문장 틀이다. */}
        {side === 'sell' && afterOrderNoteText !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>{afterOrderNoteText}</Text>
          </View>
        )}

        {/* [전량] 이 무엇을 채웠는지 — 채운 뒤에도 그 수의 근거가 화면에 남아 있어야 한다. */}
        {side === 'sell' && sellAllQtyNoteText !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>{sellAllQtyNoteText}</Text>
          </View>
        )}

        {/* 가격 */}
        <Row label="가격">
          {/* 얼마에 내는지 폼에서 보여 준다. 칸이 비어 있으면 그 자리에서 이유를 말한다
              — 실시세를 못 받으면 `phoneOrderTarget` 이 일부러 안 채운다(§178). */}
          <TextInput
            style={styles.numInput}
            placeholder={pricePlaceholder(target.priceSeed !== '')}
            placeholderTextColor={Colors.textPlaceholder}
            keyboardType="decimal-pad"
            value={price}
            onChangeText={(t) => setPrice(sanitizePriceInput(t))}
          />
          {/* 한 걸음 = **호가 한 칸**이다(종전엔 가격대와 무관하게 ±10원 고정이었다).
              PC 정정 입력창과 같은 규칙·같은 표를 쓴다(`lib/krxTick`). */}
          <StepBtn symbol="-" onPress={() => setPrice(stepPriceByTick(price, -1))} />
          <StepBtn symbol="+" onPress={() => setPrice(stepPriceByTick(price, 1))} />
          {/* 고를 것이 없다 — 이 폼은 국내주식 전용이라 통화가 원 하나뿐이다.
              누를 수 있어 보이던 베이지 버튼을 수량 칸과 같은 단위 글자로 내렸다. */}
          <Text style={styles.numUnit}>{PRICE_UNIT_TEXT}</Text>
          <TouchableOpacity
            style={styles.marketChk}
            onPress={() => applyKind(isMarket ? '지정가' : '시장가')}
          >
            <View style={[styles.checkbox, isMarket && styles.checkboxOn]}>
              {isMarket && <Ionicons name="checkmark" size={9} color={Colors.textPrimary} />}
            </View>
            <Text style={styles.marketLabel}>시장가</Text>
          </TouchableOpacity>
        </Row>

        {/* ★채워 넣은 가격이 실시간 값이 아니면 그 자리에서 말한다★ 국내주식은 현재가도
            호가 라우트에서 오는데, 그게 막히면 시세 탭이 일봉 오늘 행의 종가로 대신
            채운다(조각 ㉠-8). 시세 탭은 「일봉 종가 · 실시간 아님」 배지를 다는데
            여태 **그 말이 이 화면까지 안 따라왔다** — 폼은 그 값을 지정가 칸에 말없이
            미리 채웠고, 고객은 지연된 가격으로 지정가를 냈다(§178). */}
        {side !== 'modify' && target.priceNote !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="warning-outline" size={14} color={Colors.warning} />
            <Text style={[styles.noteText, noteLH, { color: Colors.warning }]}>{target.priceNote}</Text>
          </View>
        )}

        {/* ★이 가격대의 호가 단위를 화면이 말한다★ 여태 폰은 한 번도 말한 적이 없다.
            호가에 안 맞는 지정가는 증권사가 **반려한다**(hantu_broker.py:341 — 2026-07
            실주문 테스트에서 실제로 겪은 일). 정정 탭에서도 같은 값이 그대로 나간다. */}
        {tickHintText !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>{tickHintText}</Text>
          </View>
        )}

        {/* 어긋난 값이면 가까운 호가를 **둘 다** 적는다. ★몰래 고쳐 보내지 않는다(§178)★
            전송되는 값은 칸에 둔 그대로고, 막지도 않는다(ETF·ETN 은 체계가 다르다). */}
        {offTickWarningText !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="warning-outline" size={14} color={Colors.warning} />
            <Text style={[styles.noteText, noteLH, { color: Colors.warning }]}>{offTickWarningText}</Text>
          </View>
        )}

        {/* 대출일 (매수만) — 고를 것이 없다. 빈 상자 대신 글자로 내리고, 누르면 왜
            비어 있는지 말한다(§178 — '못 읽었다' 가 아니라 '원래 없다'). */}
        {loanDateVisible(side) && (
          <Row label="대출일">
            <TouchableOpacity style={styles.drop} onPress={pressLoanDateBtn}>
              <Text style={styles.numUnit}>{LOAN_DATE_VALUE_TEXT}</Text>
              <Ionicons
                name="information-circle-outline"
                size={13}
                color={Colors.textMuted}
                style={styles.loanInfoIcon}
              />
            </TouchableOpacity>
          </Row>
        )}

        {/* 왜 못 내는지 / 왜 칸이 비었는지 — 누른 뒤에 알려 주면 늦다 */}
        {side !== 'modify' && (blockReason ?? target.note) !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>{blockReason ?? target.note}</Text>
          </View>
        )}

        {/* 정정/취소 탭 — 왜 못 누르는지 누르기 전에 적는다.
            둘의 사유가 다르면(번호는 맞는데 가격 칸이 비었다든지) 둘 다 보인다. */}
        {side === 'modify' && cancel.kind === 'blocked' && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>[취소] {cancel.note}</Text>
          </View>
        )}
        {side === 'modify' &&
          modify.kind === 'blocked' &&
          !(cancel.kind === 'blocked' && cancel.note === modify.note) && (
            <View style={styles.noteBox}>
              <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
              <Text style={[styles.noteText, noteLH]}>[정정] {modify.note}</Text>
            </View>
          )}

        {/* 시장가로 바꿨는데 가격 칸에 숫자가 남아 있다 — 그 값은 주문에 안 쓰인다.
            확인창이 그 숫자를 「예상 가격」으로 보여 주므로 여기서 미리 말해 둔다. */}
        {side !== 'modify' && kindNoteText !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>{kindNoteText}</Text>
          </View>
        )}

        {side === 'modify' && allQtyNoteText !== null && (
          <View style={styles.noteBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.noteText, noteLH]}>{allQtyNoteText}</Text>
          </View>
        )}

        {/* 어느 계좌로 나가는 주문인가 — 버튼 바로 위.
            ★정정/취소 탭에서는 「나갑니다」가 거짓이다★ 그 탭의 [정정]·[취소] 는
            주문번호로 처리되고 고른 계좌를 한 번도 안 읽는다(`orderTabAccountScope`
            의 실측). 꼬리말과 아래 한 줄을 그 판정에서 받는다. */}
        {acctLine && (
          <TouchableOpacity
            style={styles.acctBox}
            // 바꿀 것이 없으면 누를 것도 없다 — 고르는 시늉을 하지 않는다.
            disabled={!picker.canPick}
            onPress={() => setShowAccounts(true)}
          >
            <Ionicons name="briefcase-outline" size={14} color={Colors.textMuted} />
            <Text style={[styles.acctText, acctLH]}>
              {acctLine.title}
              {acctLine.meta ? ` · ${acctLine.meta}` : ''}
              {/* 모르면 아무 말도 하지 않는다(§178) — 실계좌라고도 모의라고도. */}
              {acctLine.live === null ? '' : acctLine.live ? ' · 실계좌' : ' · 모의'}
              {tabScope.accountSuffix}
              {/* 정정/취소 탭에서만 있는 줄 — 무엇이 그 버튼을 가르는지. */}
              {tabScope.accountNote !== null ? `\n${tabScope.accountNote}` : ''}
            </Text>
            {/* 사유 문장이 짚는 이름과 **같은 한 벌**이다 — 두 벌로 두면 한쪽이 낡는다. */}
            {picker.canPick && (
              <Text style={styles.acctChange}>{ORDER_ACCOUNT_CHANGE_LABEL}</Text>
            )}
          </TouchableOpacity>
        )}

        {/* 계좌 고르개 — 이 화면을 떠나지 않는다 */}
        <Modal visible={showAccounts} transparent animationType="fade" onRequestClose={() => setShowAccounts(false)}>
          <View style={styles.pickerBackdrop}>
            <View style={styles.pickerCard}>
              <Text style={styles.pickerTitle}>{PICKER_TITLE}</Text>
              <Text style={[styles.pickerHint, pickerHintLH]}>{PICKER_HINT}</Text>
              {picker.note !== null && <Text style={[styles.pickerNote, pickerNoteLH]}>{picker.note}</Text>}
              {/* 재 본 범위. 줄이 없는 계좌를 「보유 없음」으로 읽지 않게 한다(§178). */}
              {acctHoldings.scopeNote !== null && (
                <Text style={styles.pickerRowMeta}>{acctHoldings.scopeNote}</Text>
              )}
              {/* 매수 탭의 범위 고지. 줄이 없는 계좌를 「0원」으로 읽지 않게 한다(§178). */}
              {acctCashLines.scopeNote !== null && (
                <Text style={styles.pickerRowMeta}>{acctCashLines.scopeNote}</Text>
              )}
              <ScrollView style={styles.pickerList}>
                {picker.choices.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    disabled={!c.selectable}
                    style={[
                      styles.pickerRow,
                      c.selected && styles.pickerRowOn,
                      !c.selectable && { opacity: 0.5 },
                    ]}
                    onPress={() => {
                      setActive(c.id);
                      setShowAccounts(false);
                    }}
                  >
                    <Ionicons
                      name={c.selected ? 'radio-button-on' : 'radio-button-off'}
                      size={16}
                      color={c.selected ? Colors.success : Colors.textMuted}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickerRowTitle}>
                        {c.title}
                        {/* 모르면 실계좌라고도 모의라고도 하지 않는다(§178). */}
                        {c.live === null ? '' : c.live ? ' · 실계좌' : ' · 모의'}
                      </Text>
                      {c.meta !== null && <Text style={styles.pickerRowMeta}>{c.meta}</Text>}
                      {/* 잰 계좌에만 붙는다 — 없는 줄은 「0주」가 아니라 «못 쟀다» 다. */}
                      {acctHoldings.byId[c.id] !== undefined && (
                        <Text style={styles.pickerRowHold}>{acctHoldings.byId[c.id]}</Text>
                      )}
                      {/* 살 때의 근거. 실제로 읽은 금액만 살아 있는 색이고,
                          못 읽은 회(도는 중·중지된 계좌·실패)는 사유를 흐린 글씨로 적는다. */}
                      {acctCashLines.byId[c.id] !== undefined && (
                        <Text
                          style={
                            acctCashLines.byId[c.id].measured
                              ? styles.pickerRowHold
                              : styles.pickerRowMeta
                          }
                        >
                          {acctCashLines.byId[c.id].text}
                        </Text>
                      )}
                      {c.reason !== null && <Text style={[styles.pickerRowReason, pickerRowReasonLH]}>{c.reason}</Text>}
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TouchableOpacity style={styles.pickerClose} onPress={() => setShowAccounts(false)}>
                <Text style={styles.pickerCloseText}>닫기</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* 액션 버튼 */}
        <View style={styles.actionRow}>
          {side === 'modify' ? (
            <>
              <TouchableOpacity
                disabled={cancelling || cancel.kind !== 'ready'}
                style={[
                  styles.actionBtn,
                  { backgroundColor: Colors.beige },
                  (cancelling || cancel.kind !== 'ready') && { opacity: 0.4 },
                ]}
                onPress={submitCancel}
              >
                <Text style={styles.actionText}>{cancelling ? '...' : '취소'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={modifying || modify.kind !== 'ready'}
                style={[
                  styles.actionBtn,
                  { backgroundColor: Colors.success },
                  (modifying || modify.kind !== 'ready') && { opacity: 0.4 },
                ]}
                onPress={submitModify}
              >
                <Text style={styles.actionText}>{modifying ? '...' : '정정'}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              disabled={submitting || !canSubmit}
              style={[
                styles.actionBtn,
                { backgroundColor: side === 'buy' ? Colors.buttonBuy : Colors.buttonSell },
                (submitting || !canSubmit) && { opacity: 0.4 },
              ]}
              onPress={openConfirm}
            >
              <Text style={styles.actionText}>
                {submitting ? '...' : side === 'buy' ? '매수' : '매도'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 주문 확인 모달 */}
        <OrderConfirmModal
          visible={showConfirm}
          side={side === 'modify' ? 'buy' : side}
          symbol={stockCode}
          symbolName={stockName}
          qty={Number(qty) || 0}
          price={Number(price) || 0}
          isMarket={isMarket}
          // 시장가의 「예상」은 고객이 친 숫자가 아니라 시세 화면이 준 실시세로만 만든다.
          // `priceSeed` 는 이미 유한 양수로 걸러진 값이라 새 판정을 만들지 않는다.
          quote={target.priceSeed === '' ? null : Number(target.priceSeed)}
          // 그 실시세가 대체된 값이면 확인창도 「현재가」라고 단정하지 않는다.
          quoteDelayed={target.priceDelayed}
          // ★어느 계좌로 나가는지★ 활성 계좌는 고객이 고른 것도 아니다(store 가 첫
          // running 을 자동으로 잡는다) — 누르기 전에 확인창이 그 계좌를 말한다.
          account={
            activeInstance
              ? {
                  name: activeInstance.name,
                  brokerType: activeInstance.broker_type,
                  accountNo: activeInstance.account_no,
                  isMock: activeInstance.is_mock,
                }
              : null
          }
          // ★계좌가 맞는지보다 앞선 사실★ 마지막 조회가 서버에 닿지 못한 회에는
          // [주문 실행] 을 눌러도 아무 일이 안 일어날 수 있다. 누르기 전에 말한다.
          sendWarning={sendWarning}
          // ★수량이 이 계좌에서 나갈 수 있는 양인가★ 폼의 안내줄은 이 창이 덮는다 —
          // 손으로 친 수량을 그 수와 견주는 자리가 여태 없었다. 막지는 않는다.
          capacityWarning={capacityWarning}
          onCancel={() => setShowConfirm(false)}
          onConfirm={submitOrder}
        />

        {/* 정정/취소: 미체결 테이블 헤더 */}
        {side === 'modify' && (
          <View style={styles.pendingTable}>
            {/* ★줄을 읽기 «전에» 말해야 하는 범위다★ 이 표는 계좌로 걸러지지 않는다
                (서버에 거를 칸 자체가 없다). 꼬리의 장부 범위 고지와 성격이 달라
                자리도 다르다 — 그것은 「이 장부 밖에도 주문이 있다」이고, 이것은
                「여기 있는 줄이 이 계좌 것이라고 단정하지 마라」다. */}
            {tabScope.pendingScopeNote !== null && (
              <Text style={[styles.pendingAccountScope, acctScopeLH]}>{tabScope.pendingScopeNote}</Text>
            )}
            <View style={styles.pendingHead}>
              <Text style={[styles.pendingHeadCell, { flex: 0.8 }]}>구분</Text>
              <Text style={[styles.pendingHeadCell, { flex: 1.4 }]}>종목명</Text>
              <Text style={[styles.pendingHeadCell, { flex: 1, textAlign: 'right' }]}>미체결</Text>
              <Text style={[styles.pendingHeadCell, { flex: 1, textAlign: 'right' }]}>주문가</Text>
              <Text style={[styles.pendingHeadCell, { flex: 1, textAlign: 'right' }]}>주문량</Text>
            </View>
            {pending.kind === 'rows' ? (
              pending.rows.map((r) => (
                // 줄을 누르면 주문번호가 채워진다 — 15자리를 손으로 옮겨 적게 두지 않는다.
                // 주문번호가 없는 줄은 누를 것이 없다(서버가 안 준 값을 만들지 않는다).
                <TouchableOpacity
                  key={r.key}
                  disabled={r.orderNumber === null}
                  style={[
                    styles.pendingRow,
                    r.orderNumber !== null && r.orderNumber === orderNo.trim() && styles.pendingRowOn,
                  ]}
                  // 정정은 '지금 값에서 무엇을 바꿀지' 이므로, 줄을 누르면 수량·가격 칸도
                  // 그 주문의 지금 값으로 맞춰 준다. 서버가 안 준 값은 건드리지 않는다.
                  onPress={() => {
                    if (!r.orderNumber) return;
                    const tapped = r.orderNumber;
                    setOrderNo(tapped);
                    if (r.quantityValue !== null) {
                      const filledQty = String(r.quantityValue);
                      setQty(filledQty);
                      // ★[전량] 과 «글자 그대로 같은 값»을 채운다 — 그러니 같은 말을 한다★
                      // 부분체결 줄에서 미체결 7 을 보고 줄을 누르면 수량 칸엔 주문량 10 이
                      // 들어간다. 여태 아무 말이 없어, 손으로 7 로 고쳐 [정정] 을 누르면
                      // 남은 미체결이 4 로 쪼그라들었다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁷).
                      const note = allQtyNote(r, 'rowtap');
                      setAllQtyFilled(
                        note === null ? null : { qty: filledQty, note, orderNo: tapped },
                      );
                    }
                    if (r.priceValue !== null) setPrice(String(r.priceValue));
                  }}
                >
                  <Text style={[styles.pendingCell, { flex: 0.8 }]}>{r.side}</Text>
                  <Text style={[styles.pendingCell, { flex: 1.4 }]} numberOfLines={1}>
                    {r.name}
                  </Text>
                  <Text style={[styles.pendingCell, { flex: 1, textAlign: 'right' }]}>{r.unfilled}</Text>
                  <Text style={[styles.pendingCell, { flex: 1, textAlign: 'right' }]}>{r.price}</Text>
                  <Text style={[styles.pendingCell, { flex: 1, textAlign: 'right' }]}>{r.quantity}</Text>
                </TouchableOpacity>
              ))
            ) : (
              <Text style={styles.pendingEmpty}>{pending.note}</Text>
            )}
            {/* ★줄이 있을 때도 재 본 장부를 말한다(조각 ㋿¹⁹⁵ᵈ¹)★
                0건일 때는 위 `pending.note` 가 같은 문장을 이미 담고 있다 — 여기서는
                줄이 있을 때만 나온다(`pendingScopeNote` 가 그 갈래를 가른다).
                미체결 3건이 보여도 **바로 위 매수/매도 탭에서 낸 주문은 그중에 없다.**
                자리는 계좌 「수익현황」 탭의 범위 고지와 같은 규약 — 표 꼬리·늘 보임. */}
            {pendingScope ? <Text style={[styles.pendingScope, scopeLH]}>{pendingScope}</Text> : null}
            {/* ★언제 받은 목록인가★ 이 표는 스스로 갱신되지 않는다(PC 는 1초 폴링이다).
                고객이 5분 전 스냅샷의 「미체결 4」를 지금 상태로 읽고 같은 주문을 한 번
                더 내는 것을 막는 한 줄이다. [다시 조회] 바로 위에 둔다 — 읽은 자리에서
                고칠 수 있어야 한다. */}
            {pendingMeasured ? (
              <Text style={[styles.pendingScope, scopeLH]}>{pendingMeasured}</Text>
            ) : null}
            {pending.kind !== 'loading' && (
              <TouchableOpacity
                style={styles.pendingReload}
                onPress={() => {
                  loadPending();
                  // ★한 번 누르면 둘 다 새로 잰다★ 버튼을 둘로 두면 고객은 한쪽만 누르고
                  //   낡은 줄을 지금 상태로 읽는다.
                  loadOpenOrders();
                }}
              >
                <Ionicons name="refresh" size={12} color={Colors.textMuted} />
                <Text style={styles.pendingReloadText}>다시 조회</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* ★이 앱에서 낸 주문이 «지금 걸려 있는지» — 폰 주문 화면에는 이 칸이 0곳이었다★
            (BACKLOG ᶜᵖⁿ-b⁶ᵃ · 인스턴스 탭 카드는 `ᵒᵐᶜ-b¹ᵇ³`, PC 는 `cb6b1d5a4`)
            바로 위 표는 DB `Order` 장부라 이 화면에서 낸 주문이 **한 건도 없다** — 그
            사실을 말만 하고 고객을 증권사·거래소 앱으로 내보내던 자리다. 이제 여기서 본다.
            ★`[]` 와 `null` 을 뭉치지 않는다(§178)★ 「걸린 주문이 없다」는 물어본 뒤에만
            쓴다 — 못 물어본 회는 사유를 적는다. 뭉치면 걸려 있는 주문을 고객이 없는
            것으로 읽고, 그대로 한 번 더 내면 실자금 이중주문이다.
            ★조회만 한다★ 취소·정정은 위 표(장부 규약)와 증권사·거래소 앱의 몫이다. */}
        {openOrdersTargetId !== null && !instanceMode && (() => {
          const ac = activeInstance?.asset_class ?? null;
          // ★위 범위 고지와 **같은 판정**을 본다★ 여기서 따로 계산하면 고지가
          //   가리키는 칸과 실제로 그려지는 칸이 어긋날 수 있다.
          const oo = openOrdersPanel ?? ({ kind: 'loading' } as const);
          // ★못 물어본 회에 «제품 안에 그 주문이 서는 표» 를 한 절로 잇는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵇ³)★
          //   키움 OCX 브리지 계좌는 이 칸이 영영 답하지 못한다. 그런데 그 주문은
          //   **고객 PC 의 브리지**를 지나가므로 같은 브리지를 먹는 PC 앱 「체결」·
          //   「미체결」 표에 서 있다. 여태 이 칸은 그 말을 한마디도 안 해 고객을
          //   제품 밖(영웅문)으로만 보냈다 — 주문 결과 알림은 앞 회차가 이미 고쳤다.
          //   ★줄은 늘지 않는다★ 사유 문장 **끝에** 붙는다(가름은 순수함수 한 벌).
          const bridgePcNote = bridgePanelPendingTableNote(
            openOrders && openOrders.id === openOrdersTargetId
              ? openOrders.resp?.reason ?? null
              : null,
            {
              assetClass: ac,
              isMock: activeInstance?.is_mock ?? null,
              connectionType: activeInstance?.connection_type ?? null,
            },
          );
          return (
            <View style={styles.openOrdersBox}>
              <Text style={styles.openOrdersTitle}>{openOrdersTitle(ac)}</Text>
              {oo.kind === 'loading' ? (
                <Text style={[styles.openOrdersMuted, mutedLH]}>불러오는 중…</Text>
              ) : oo.kind === 'unknown' ? (
                <Text style={[styles.openOrdersWarn, warnLH]}>
                  {bridgePcNote ? `${oo.note} ${bridgePcNote}` : oo.note}
                </Text>
              ) : oo.rows.length === 0 ? (
                <Text style={[styles.openOrdersMuted, mutedLH]}>{openOrdersEmptyText(ac)}</Text>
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
                  <Text style={[styles.openOrdersMuted, mutedLH]}>{openOrdersReadonlyNote(ac)}</Text>
                </>
              )}
              {/* ★언제 받은 목록인가★ 위 표에는 있는데 이 칸에는 없던 한 줄이다.
                  물어본 회(0건 포함)에만 선다 — 못 물어본 회의 사유 문장에 「받았다」를
                  덧붙이면 실패한 조회가 성공한 조회로 읽힌다(§178). */}
              {(() => {
                const at = openOrders && openOrders.id === openOrdersTargetId ? openOrders.at : null;
                const note = openOrdersMeasuredNote(oo, at);
                return note ? <Text style={[styles.openOrdersMuted, mutedLH]}>{note}</Text> : null;
              })()}
            </View>
          );
        })()}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowControl}>{children}</View>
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
  headerRight: { width: 30 },

  tabBar: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceLight,
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: Colors.surfaceLight,
  },
  tabBuyActive: { backgroundColor: Colors.surface },
  tabSellActive: { backgroundColor: Colors.surface },
  tabModifyActive: { backgroundColor: Colors.surface },
  tabText: { fontSize: FontSize.md, color: Colors.textMuted, fontWeight: FontWeight.medium },
  tabTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.bold },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
    gap: 8,
  },
  rowLabel: { width: 80, color: Colors.textLabel, fontSize: FontSize.md },
  rowControl: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    flexWrap: 'wrap',
  },
  fieldText: { fontSize: FontSize.md, color: Colors.textPrimary, fontWeight: FontWeight.medium },
  numInput: {
    minWidth: 80,
    backgroundColor: Colors.inputBg,
    borderRadius: Radius.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    textAlign: 'right',
  },
  numUnit: { fontSize: FontSize.sm, color: Colors.textMuted },
  flexInput: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    paddingVertical: 4,
  },
  drop: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  loanInfoIcon: { marginLeft: 4 },
  marketChk: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 4,
  },
  checkbox: {
    width: 14,
    height: 14,
    borderWidth: 1,
    borderColor: Colors.textMuted,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  marketLabel: { fontSize: FontSize.sm, color: Colors.textSecondary },

  // 로그인하고 돌아온 회의 안내줄. 사유 줄(`noteBox`)과 같은 규약이되 헤더 바로
  // 아래(스크롤 밖)에 붙어 탭을 옮겨도 남는다 — 어느 탭에서 만료됐는지 모르기 때문이다.
  returnNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginHorizontal: Spacing.md,
    marginTop: Spacing.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
  },
  // 장 마감 안내 — 사유 줄(`noteBox`)과 같은 규약이되 두 줄이라 본문을 세로로 쌓는다.
  closedNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginHorizontal: Spacing.md,
    marginTop: Spacing.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
  },
  closedNoteBody: {
    flex: 1,
    gap: 2,
  },
  closedNoteTitle: {
    color: Colors.warning,
    fontWeight: FontWeight.semibold,
  },
  // 단서는 «우리가 모르는 것» 이라 위 두 줄보다 약하게 둔다 — 지우지는 않는다.
  closedNoteCaveat: {
    fontSize: 11,
    // ★줄 높이는 여기 적지 않는다★ 배율만큼 같이 키워야 해서 그리는 자리에서 준다
    //   (`lib/sessionCaveatLineHeight` · 기준값 15).
    opacity: 0.7,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginHorizontal: Spacing.md,
    marginTop: Spacing.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
  },
  noteText: {
    flex: 1,
    fontSize: FontSize.xs,
    // ★줄 높이는 여기 적지 않는다★ 배율만큼 같이 키워야 해서 그리는 자리에서 준다
    //   (`lib/orderNoteLineHeights` · 기준값 17).
    color: Colors.textMuted,
  },
  // 「어느 계좌로 나가는가」 — 사유 줄(`noteBox`)과 같은 규약을 쓰되 배경을 두지
  // 않는다. 이건 경고가 아니라 늘 참인 사실이다.
  acctBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: Spacing.md,
    marginTop: Spacing.sm,
  },
  acctText: {
    flex: 1,
    fontSize: FontSize.xs,
    // ★줄 높이는 여기 적지 않는다★ 배율만큼 같이 키워야 해서 그리는 자리에서 준다
    //   (`lib/orderNoteLineHeights` · 기준값 17).
    color: Colors.textMuted,
  },
  acctChange: {
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    color: Colors.primary,
  },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  pickerCard: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radius.md,
    padding: Spacing.md,
    maxHeight: '80%',
  },
  pickerTitle: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
  },
  pickerHint: {
    marginTop: 4,
    fontSize: FontSize.xs,
    // ★줄 높이는 여기 적지 않는다★ 배율만큼 같이 키워야 해서 그리는 자리에서 준다
    //   (`lib/orderNoteLineHeights` · 기준값 17).
    color: Colors.textMuted,
  },
  pickerNote: {
    marginTop: Spacing.sm,
    fontSize: FontSize.xs,
    // ★줄 높이는 여기 적지 않는다★ 배율만큼 같이 키워야 해서 그리는 자리에서 준다
    //   (`lib/orderNoteLineHeights` · 기준값 17).
    color: Colors.warning,
  },
  pickerList: {
    marginTop: Spacing.sm,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
  },
  pickerRowOn: {
    backgroundColor: Colors.inputBg,
  },
  pickerRowTitle: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
  },
  pickerRowMeta: {
    marginTop: 2,
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
  pickerRowHold: {
    marginTop: 4,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    color: Colors.success,
  },
  pickerRowReason: {
    marginTop: 4,
    fontSize: FontSize.xs,
    // ★줄 높이는 여기 적지 않는다★ 배율만큼 같이 키워야 해서 그리는 자리에서 준다
    //   (`lib/orderNoteLineHeights` · 기준값 17).
    color: Colors.warning,
  },
  pickerClose: {
    marginTop: Spacing.sm,
    alignSelf: 'flex-end',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  pickerCloseText: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    color: Colors.textMuted,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 20,
  },
  actionBtn: {
    paddingHorizontal: 30,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    minWidth: 110,
    alignItems: 'center',
  },
  actionText: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },

  pendingTable: { paddingHorizontal: Spacing.lg, marginTop: Spacing.md },

  // ★증권사·거래소 미체결 칸★ 경고가 아니라 «읽는 표»다 — 인스턴스 탭 카드와 같은 톤·
  // 같은 값이다(새 픽셀을 짓지 않는다 — 눈으로 못 보는 회차다).
  openOrdersBox: {
    backgroundColor: Colors.surfaceSunken,
    borderRadius: Radius.sm,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    marginBottom: Spacing.lg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    gap: 4,
  },
  openOrdersTitle: { color: Colors.textSecondary, fontSize: 11, fontWeight: FontWeight.semibold },
  // ★줄 높이는 `ORDER_PENDING_LINE_HEIGHTS` 한 곳에서만 짓는다★ 여기 숫자를 다시 적으면
  // 두 곳이 갈린다 — 배율은 JSX 에서 `scaledLineHeight` 가 곱한다(시험이 못 박는다).
  openOrdersMuted: { color: Colors.textMuted, fontSize: 11 },
  // 못 물어본 회 — 「없다」와 눈으로 갈려야 한다(§178).
  openOrdersWarn: { color: Colors.warning, fontSize: 11 },
  openOrderRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  openOrderCell: { color: Colors.textPrimary, fontSize: 11 },
  pendingHead: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.surfaceLight,
    paddingHorizontal: 8,
  },
  pendingHeadCell: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: FontWeight.medium },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  // 지금 주문번호 칸에 들어 있는 줄 — 어느 주문을 취소하려는지 표에서도 보여야 한다.
  pendingRowOn: { backgroundColor: Colors.beige },
  pendingCell: { fontSize: FontSize.xs, color: Colors.textPrimary },
  pendingReload: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 4,
    paddingVertical: Spacing.sm,
  },
  pendingReloadText: { fontSize: FontSize.xs, color: Colors.textMuted },
  // 매수·매도 탭의 [다시 조회]. 위 `pendingReload` 와 같은 값이고, 안내줄(`noteBox`)의
  // 좌우 여백만 맞춘다 — 표 안이 아니라 폼 위에 놓여서 그 여백을 스스로 져야 한다.
  // 글자는 `pendingReloadText` 를 그대로 쓴다(같은 버튼을 두 크기로 그리지 않는다).
  balanceReload: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 4,
    marginHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  // 표 꼬리의 범위 고지. 계좌 「수익현황」 탭 `styles.scopeNote` 와 같은 값이다
  // (`app/(tabs)/account.tsx` — 같은 성격의 고지를 두 화면이 다른 크기로 내지 않는다).
  pendingScope: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.md,
    paddingHorizontal: Spacing.xs,
  },
  // 표 **위**의 범위 고지. 글자 규약은 `pendingScope` 그대로이고 여백만 뒤집는다
  // (새 픽셀을 짓지 않는다 — 눈으로 못 보는 회차다).
  pendingAccountScope: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginBottom: Spacing.sm,
    paddingHorizontal: Spacing.xs,
  },
  pendingEmpty: {
    paddingVertical: 30,
    textAlign: 'center',
    color: Colors.textMuted,
    fontSize: FontSize.sm,
  },
});
