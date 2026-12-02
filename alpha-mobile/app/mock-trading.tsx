// 모바일 모의투자 매매 (v10.8.6 — 2026-05-15)
//
// admin-web MockTradingPlayground 의 모바일 버전.
// 인스턴스 선택 + 6 종목 빠른 매매 + 보유/체결 + 리셋.

import React, { useEffect, useMemo, useState } from 'react';
import { useFocusInterval } from '../src/hooks/useFocusInterval';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, router } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import api, { type MockSnapshot } from '../src/api/client';
import AssetTrendChart from '../src/ui/AssetTrendChart';
import { executedListView, EXECUTED_SHOWN_INITIAL } from '../src/lib/executedList';
// 부분체결 줄을 전량 체결과 구분해 표시한다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹).
// 이 화면의 체결은 모의 broker 가 만든 것이라 **부분체결이 실제로 나는 자리**다
// (`adapters/mock_broker.py:230`).
import { executedFillTag, executedQtyText, orderedQtyText, partialFillNote } from '../src/lib/executedFillTag';
import { executedQtyWithUnit } from '../src/lib/executedQtyUnit';
import {
  mockTradingSection,
  showsTrendChart,
  quickQuoteChipText,
  quickQuoteFailNote,
  // 세 카드를 «자기 라우트» 로 가른다(조각 ᵈʳᵛ-ᵐᵏᵈᵛᵈ) — `Promise.all` 이 하나의
  // 거절로 나머지 둘의 답까지 버리던 자리다. 판정·`settle` 은 그 한 벌이다.
  settle,
  mockTradingLoadStatus,
  MOCK_BALANCE_ROUTE,
} from '../src/lib/mockTradingLoadState';
// 라우트 이름은 계좌 탭·인스턴스 쪽이 쓰는 것을 그대로 쓴다(새 어휘 0글자).
import { HOLDINGS_ROUTE, EXECUTED_ROUTE } from '../src/lib/accountFailNote';
import {
  MOCK_EXECUTED_SCOPE_NOTE,
  shouldShowMockExecutedScopeNote,
} from '../src/lib/mockExecutedScope';
// 이 화면이 **담지 않는** 모의 계좌를 있는 그대로 말한다(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³, §178).
// 필터를 넓히지 않는다 — 빠른매매 6종목·호가가 국내주식 전용이라 필터는 그대로 두고,
// 「없다」고 말하던 것만 「여기 안 담긴다」로 바꾼다.
import {
  splitMockTradingScope,
  mockTradingScopeNote,
  mockTradingNoInstanceAlert,
} from '../src/lib/mockTradingScope';
// 담긴 계좌 중 **주문이 한 건도 나가지 않는** 것을 고르게 두지 않는다
// (조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ⁴², §178). 판정·문장은 계좌 탭·예약매매 등록과 같은
// `deadInstanceNotice` 한 벌이다 — 여기서 새로 짓지 않는다.
import {
  mockDeadAccountAlert,
  firstLiveMockInstanceId,
  allMockDeadNote,
} from '../src/lib/mockTradingDeadScope';
// 빠진 계좌의 자산군을 «어디서» 연습할 수 있는지 함께 말한다(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ).
// 이 화면의 필터는 0줄도 안 넓힌다 — 갈 곳을 알려 주는 것뿐이다.
import {
  paperPracticeTargets,
  paperPracticeNote,
  practiceButtonLabel,
  practiceButtonPath,
} from '../src/lib/paperPracticeTarget';
import { holdingsCoverageNote } from '../src/lib/holdingsCoverage';
// 체결 표가 «전부인가» — 계좌 탭과 **같은 한 벌**을 그대로 쓴다
// (조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³ᵃ¹, `lib/executedCoverage`). 판정도 문장도 여기서 새로 짓지 않는다.
import { executedCoverageNote } from '../src/lib/executedCoverage';
// ★큰글씨 고객의 줄 높이★ RN 은 `fontSize` 만 배율로 곱하고 `StyleSheet` 의
// `lineHeight` 는 안 곱한다 — 카드 밑 안내 줄 열네 자리의 값과 폭·줄 수 실측은
// `lib/mockTradingNoteLineHeight` 머리주석에 있다.
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { MOCK_TRADING_NOTE_LINE_HEIGHTS } from '../src/lib/mockTradingNoteLineHeight';
// ★이 화면은 ⟪실계좌 「주문」 화면과 같은 라우트⟫ 를 쓰는데, 그 화면이 쓰는
//   ⟪수량·가격 칸 한 벌⟫ 을 0회 불렀다(2026-10-16 · 소스로 셌다 · 추측 0건)★
//   `grep -l 'placeInstanceOrder' app/` ⇒ `app/order.tsx`·`app/mock-trading.tsx` 둘.
//   `grep -l 'orderNumberField' app/` ⇒ ★첫째 하나★. 그래서 이 화면만 ::
//     ⑴ 칸이 ⟪숫자가 아닌 글자⟫ 를 그대로 담았고(`keyboardType="numeric"` 은 안드로이드
//        숫자패드에 `.`·`-` 를 같이 올리고, 붙여넣기는 아무 글자나 넣는다),
//     ⑵ ★호가 단위를 한 글자도 말하지 않았다★ — 이 화면은 `splitMockTradingScope` 가
//        ⟪국내주식 모의⟫ 만 담고(`MOCK_TRADING_ASSET_CLASS='stock'`) 늘 ⟪지정가⟫ 로
//        낸다(아래 `order_type: 'limit'`). 국내주식 지정가는 호가 단위에 맞아야
//        증권사가 받는다(`hantu_broker.py:341` — 2026-07 실주문에서 겪었다).
//        그런데 ★모의 체결 엔진은 어긋난 값을 몰래 호가에 맞춰 체결한다★
//        (`paper_fill.round_to_tick` — 매수 내림·매도 올림) ⇒ 70,010원이 70,000원으로
//        조용히 바뀌어 체결되고, 고객은 그 값이 ⟪실전에서 반려되는 값⟫ 임을 영영 못 듣는다.
//        모의가 실전보다 관대해지는 바로 그 자리다(`mock_broker.py` 머리말이 금한 것).
//   ⟹ 판정·문장을 ★새로 짓지 않고★ 그 한 벌(`orderNumberField`)을 그대로 부른다.
import {
  sanitizeQtyInput,
  sanitizePriceInput,
  priceTickHint,
  priceOffTickWarning,
} from '../src/lib/orderNumberField';
import { quoteFailNote } from '../src/lib/quoteFailNote';
import { orderPlaceAlert } from '../src/lib/orderPlaceResult';
import { mockOrderErrorAlert, mockOrderThrownText } from '../src/lib/orderResultWarning';
// 되돌리기는 «되살릴 수 없는» 일이다 — 물어볼 말과 결과 읽기를 PC 와 같은 한 벌로 쓴다
// (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ). 화면에서 판정을 짓지 않는다.
import {
  canResetMockInstance,
  mockResetConfirmText,
  mockResetVerdict,
} from '../src/lib/mockResetVerdict';
import { mockResetThrownAlert } from '../src/lib/mockResetThrown';
import { Dimensions } from 'react-native';

/**
 * 「자산 추이」 카드가 두드리는 곳(조각 ㊳¹³ᵃ). 문의가 오면 이 한 줄로 갈린다 —
 * 위 세 카드(`/api/instances/*`)와 **다른 라우트**라 한쪽만 막히는 일이 실제로 있다.
 */
const SNAPSHOT_ROUTE = { label: '모의투자 자산 추이', path: '/api/instances/{id}/mock-snapshots' };

interface Instance {
  id: number;
  name: string;
  broker_type: string;
  asset_class?: string;
  /**
   * 증권사에 «어떻게» 붙었는가 — `'openapi'` | `'ocx'`(고객 PC 브리지).
   * 목록 응답이 늘 실어 보낸다(`routes/instances.py` 의 직렬화 —
   * `getattr(inst, "connection_type", None) or "openapi"`). 여태 이 화면만
   * 안 읽어, OCX 모의 계좌가 «KIS 모의투자» 로 읽혔다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²).
   */
  connection_type?: string | null;
  is_mock: boolean;
  status: string;
}

/**
 * 빠른 선택 종목 — **코드와 이름만** 담는다(둘 다 변하지 않는 사실).
 *
 * ★§178★ 예전에는 여기에 `base: 74800` 같은 기준가가 함께 박혀 있었고,
 *   그 값을 종목 칩에 "74,800원" 으로 띄우고 주문 기본가로도 넣었다.
 *   갱신되지 않는 숫자라 시간이 갈수록 실제와 벌어지는데도 화면에는 현재가처럼
 *   보였다. 지금은 `/api/paper-trading/quote/{code}` 로 **실시세**를 가져오고,
 *   못 가져온 종목은 값을 비운 채 "시세 없음" 이라고 말한다.
 */
const QUICK_STOCKS = [
  { code: '005930', name: '삼성전자' },
  { code: '000660', name: 'SK하이닉스' },
  { code: '035420', name: 'NAVER' },
  { code: '035720', name: '카카오' },
  { code: '373220', name: 'LG에너지솔루션' },
  { code: '207940', name: '삼성바이오로직스' },
];

export default function MockTradingScreen() {
  const { fontScale } = useWindowDimensions();
  // ★카드 안의 목록·숫자 «밖»에서 그 범위를 말하는 줄의 줄 높이★ 열네 자리가 모두
  //   `styles.card` 직계라 폭이 **328px 하나**다 — 그래서 키도 하나다. 갈래별 줄 수
  //   실측과 «왜 이 줄이 안 읽히면 목록을 전부로 읽는가» 는
  //   `lib/mockTradingNoteLineHeight` 머리주석에 있다.
  const cardNoteLH = {
    lineHeight: scaledLineHeight(MOCK_TRADING_NOTE_LINE_HEIGHTS.cardNote, fontScale),
  };
  const [instances, setInstances] = useState<Instance[]>([]);
  const [instanceId, setInstanceId] = useState<number | null>(null);
  const [selectedCode, setSelectedCode] = useState('005930');
  // 기본가는 비워 둔다 — 실시세를 받기 전에는 어떤 숫자도 띄우지 않는다(§178).
  const [price, setPrice] = useState('');
  /** 종목코드 → 실시세(원). 조회 실패한 종목은 키 자체가 없다. */
  const [quotes, setQuotes] = useState<Record<string, number>>({});
  /** 시세를 **못 물어본** 종목(조각 ㊳¹³ᶠ¹). 서버가 '값 없음' 이라 한 것과 가른다. */
  const [quoteFailedCodes, setQuoteFailedCodes] = useState<string[]>([]);
  const [quickQuoteNote, setQuickQuoteNote] = useState<string | null>(null);
  /**
   * 모의 계좌인데 **자산군이 달라 이 화면에서 빠진** 것(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³).
   * 목록과 **같은 응답**에서 함께 세므로 둘이 어긋나지 않는다. 조회가 막힌
   * 회차에는 손을 대지 않는다 — 그때 화면이 할 말은 `instanceStatus` 가 따로 한다.
   */
  const [excludedMocks, setExcludedMocks] = useState<Instance[]>([]);
  const [qty, setQty] = useState('1');
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [holdings, setHoldings] = useState<any[]>([]);
  /*
    보유 응답의 헤더 — `X-Holdings-Unreachable` 하나를 읽으려고 둔다(계좌 탭·매도 탭과
    한 벌, `lib/holdingsCoverage`). 서버가 가동중 인스턴스를 **물어보려다 터진** 계좌 수다.

    ★매도 탭과 달리 실패한 회에 비우지 않는다★ 이 화면은 실패해도 손에 든 목록을
    **안 지운다**(지우면 방금까지 보이던 보유가 사라져 더 나쁘다). 그러면 화면에 선
    목록은 여전히 «마지막으로 받은 그 응답» 이고, 헤더도 그 응답의 것이라 짝이 맞다.
    여기서만 비우면 그 목록에 대한 사실 한 줄이 이유 없이 사라진다.
  */
  const [holdingsHeaders, setHoldingsHeaders] = useState<Headers | null>(null);
  const [dashboard, setDashboard] = useState<any>(null);
  const [executed, setExecuted] = useState<any[]>([]);
  /*
    체결 응답의 헤더 — `X-Executed-Unreachable` 하나를 읽으려고 둔다(계좌 탭·홈 「오늘
    체결」 타일과 한 벌, `lib/executedCoverage`). 서버가 DB 는 'running' 인데 런타임이
    안 붙은 인스턴스를 `continue` 로 건너뛴 **계좌 수**다.

    ★보유 헤더와 같은 이유로 실패한 회에 안 비운다★ 이 화면은 조회가 막혀도 손에 든
    목록을 안 지우므로, 화면에 선 목록은 여전히 «마지막으로 받은 그 응답» 이고 헤더도
    그 응답의 것이라 짝이 맞다. 여기서만 비우면 그 목록에 대한 사실 한 줄이 이유 없이
    사라진다.
  */
  const [executedHeaders, setExecutedHeaders] = useState<Headers | null>(null);
  /** '최근 체결' 표가 지금 그리는 줄 수. [더 보기] 로만 늘어난다(조각 ㋧′). */
  const [executedShown, setExecutedShown] = useState(EXECUTED_SHOWN_INITIAL);
  const [snapshots, setSnapshots] = useState<MockSnapshot[]>([]);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /**
   * 조회 실패를 화면에 남긴다(조각 ㋧″, §178). 전에는 `catch` 가 `console.warn` 뿐이라
   * 첫 조회가 막히면 빈 배열이 그대로 「인스턴스 없음 · 보유 없음 · 체결 없음」으로
   * 찍혔다 — 고객은 '통신이 막혔다' 가 아니라 '내 모의계좌가 비었다' 로 읽는다.
   */
  const [loadError, setLoadError] = useState(false);
  /** 한 번이라도 응답을 받아 본 적이 있나 — '한 번 끊긴 것' 과 '한 번도 못 받은 것' 을 가른다. */
  const [everLoaded, setEverLoaded] = useState(false);
  /** 실패 사유(받은 말 그대로). 규칙은 시세·계좌 쪽 `quoteFailNote` 한 벌을 쓴다. */
  const [failNote, setFailNote] = useState<string | null>(null);
  /*
    ★위 셋은 이제 «인스턴스 목록»(`/api/instances`) 하나의 성패다★ (조각 ᵈʳᵛ-ᵐᵏᵈᵛᵈ)
    종전에는 이 한 벌이 네 라우트를 통째로 물들였다 — `load()` 가 목록 뒤에 잔고·
    보유·체결 셋을 한 `Promise.all` 로 묶었고, 그 중 하나만 거절돼도 `catch` 가
    세 카드를 다 실패로 적었다(그리고 이미 손에 들어온 나머지 둘의 답을 버렸다).
    셋은 서로 다른 라우트라 함께 터질 이유가 없으므로 각자 자기 성패를 쥔다 —
    같은 화면의 「자산 추이」(`snapError`…)가 이미 그렇게 갈라져 있다(조각 ㊳¹³ᵃ).
  */
  const [balanceError, setBalanceError] = useState(false);
  const [balanceEverLoaded, setBalanceEverLoaded] = useState(false);
  const [balanceFailNote, setBalanceFailNote] = useState<string | null>(null);
  const [holdingsError, setHoldingsError] = useState(false);
  const [holdingsEverLoaded, setHoldingsEverLoaded] = useState(false);
  const [holdingsFailNote, setHoldingsFailNote] = useState<string | null>(null);
  const [executedError, setExecutedError] = useState(false);
  const [executedEverLoaded, setExecutedEverLoaded] = useState(false);
  const [executedFailNote, setExecutedFailNote] = useState<string | null>(null);
  /**
   * 「자산 추이」 스냅샷은 **다른 라우트 다른 try** 라 위 셋과 성패가 갈린다(조각 ㊳¹³ᵃ).
   * 전에는 실패가 `setSnapshots([])` 로 뭉개져 화면이 「스냅샷 0개」 +
   * 「매매 2건 이상 누적되면 자산 추이가 표시됩니다 (현재 0건)」 을 찍었다 —
   * **못 읽은 것을 '아직 매매를 안 했다' 로 뒤집어 말한 것**이다(§178).
   */
  const [snapError, setSnapError] = useState(false);
  const [snapEverLoaded, setSnapEverLoaded] = useState(false);
  const [snapFailNote, setSnapFailNote] = useState<string | null>(null);

  /**
   * 지금 고른 계좌 그 자체(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ). `myInstance` 는 대시보드가 준
   * **성과 숫자**라 `is_mock`·`name`·`status` 가 없다 — 되돌리기 판정에는
   * 목록이 준 계좌 사실을 쓴다.
   */
  const selectedInstance = useMemo(
    () => instances.find(i => i.id === instanceId) || null,
    [instances, instanceId]
  );

  const myInstance = useMemo(
    () => dashboard?.instances?.find((i: any) => i.id === instanceId),
    [dashboard, instanceId]
  );

  /**
   * '최근 체결' 이 몇 건을 감추고 있는지(조각 ㋧′).
   * 헤더가 찍는 `executed.length` 와 표의 줄 수가 갈리던 자리다.
   */
  const executedView = useMemo(
    () => executedListView({ received: executed.length, shown: executedShown }),
    [executed.length, executedShown]
  );

  /**
   * 네 카드(인스턴스·잔고·보유·체결)가 지금 무엇을 말해야 하는지(조각 ㋧″).
   * ★규칙은 한 벌 · 성패는 라우트별이다★ (조각 ᵈʳᵛ-ᵐᵏᵈᵛᵈ) 판정 함수
   * (`mockTradingSection`)는 넷이 같은 것을 쓰므로 한 화면이 서로 반대되는 말을
   * 하지 않는다(화면㉕ `aadfe293` 가 겪은 일). 다만 **어느 카드가 실패인가**는
   * 자기 라우트가 정한다 — 셋은 서로 다른 라우트라 함께 터질 이유가 없는데,
   * 종전에는 한 `Promise.all`+`catch` 가 넷을 통째로 실패로 물들였다.
   */
  const loadStatus = { loadError, everLoaded, failNote };
  // 담긴 계좌가 하나도 못 고르는 회에만 선다(§178 — 「계좌가 없다」와 다른 사실이다).
  const deadAllNote = useMemo(() => allMockDeadNote(instances), [instances]);
  const instanceStatus = useMemo(
    () => mockTradingSection({ ...loadStatus, received: instances.length, emptyLabel: '모의투자 인스턴스 없음' }),
    [loadError, everLoaded, failNote, instances.length]
  );
  /**
   * 「인스턴스」 카드 아래 한 문단 — 빠진 계좌가 없으면 `null`(덧붙일 사실이 없다).
   */
  /**
   * 빠진 자산군을 연습할 수 있는 칸 — «모의투자 (간편)» 은 5자산군 전부를 돈다
   * (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ). 칸이 없는 자산군(국내 선물·옵션·미상)은 문장이 따로 센다.
   */
  const practice = useMemo(() => paperPracticeTargets(excludedMocks), [excludedMocks]);
  const practiceNote = useMemo(() => paperPracticeNote(excludedMocks), [excludedMocks]);

  const scopeNote = useMemo(
    () => mockTradingScopeNote(instances.length, excludedMocks),
    [instances.length, excludedMocks]
  );
  /**
   * 「잔고」 카드(총자산·손익)의 성패 — `/api/instances/dashboard` 자기 것이다
   * (조각 ᵈʳᵛ-ᵐᵏᵈᵛᵈ).
   *
   * ★왜 이 카드에도 판정이 필요한가★ KPI 블록은 `{myInstance && …}` 게이트 안에
   * 있어서, 이 라우트가 막히면 **총자산·손익이 한 마디 없이 사라졌다.** 고객이
   * 보는 것은 '계좌를 안 골랐을 때' 와 구분되지 않는 빈 화면이다(§178). 게다가
   * 손에 든 값을 안 지우는 이 화면의 규약 때문에, 새로고침이 막힌 회에는 **지난
   * 총자산이 지금 값처럼** 서 있었다 — 되돌리기 직후가 그 자리다.
   *
   * `received` 는 건수가 아니라 «그 칸을 손에 들었나» 다. 그래서 `emptyLabel` 은
   * 빈 문자열이고(성공·미선택 회에는 카드가 종전처럼 아예 안 선다), 못 받은 회의
   * 말은 `quoteFailNote` 가 지은 사유 한 줄 그대로다 — 새 문구를 짓지 않는다.
   */
  const balanceStatus = useMemo(
    () => mockTradingSection({
      loadError: balanceError,
      everLoaded: balanceEverLoaded,
      failNote: balanceFailNote,
      received: myInstance ? 1 : 0,
      emptyLabel: '',
    }),
    [balanceError, balanceEverLoaded, balanceFailNote, myInstance]
  );
  /*
    서버가 200 을 주면서 **일부 계좌를 물어보지도 못했다**고 적어 보낸 회의 한 줄
    (조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ²). 없으면 `null` 이고 화면은 한 글자도 안 바꾼다 —
    헤더가 없는 회(구버전 서버 포함)는 0픽셀 그대로다(§178).
  */
  const holdingsCoverage = useMemo(
    () => holdingsCoverageNote(holdingsHeaders, holdings.length),
    [holdingsHeaders, holdings.length]
  );
  const holdingsStatus = useMemo(
    () => mockTradingSection({
      loadError: holdingsError,
      everLoaded: holdingsEverLoaded,
      failNote: holdingsFailNote,
      received: holdings.length,
      emptyLabel: '보유 없음',
      // 0건인 회의 「보유 없음」을 이 사유가 **대신한다** — 못 물어본 계좌가 있으면
      // 「없음」은 거짓이다. 0건이 아니면 목록 아래에 따로 적는다(아래 카드).
      unknownEmptyNote: holdingsCoverage,
    }),
    [holdingsError, holdingsEverLoaded, holdingsFailNote, holdings.length, holdingsCoverage]
  );
  /*
    서버가 200 을 주면서 **일부 계좌의 체결 장부를 물어보지도 못했다**고 적어 보낸 회의
    한 줄(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³ᵃ¹). 없으면 `null` 이고 화면은 한 글자도 안 바꾼다 —
    헤더가 없는 회(구버전 서버 포함)는 0픽셀 그대로다(§178).

    ★보유 쪽과 수가 다를 수 있다★ 보유는 `broker.get_holdings()` 가 터진 계좌까지 세고
    체결은 런타임이 안 붙은 계좌만 센다 — 그래서 헤더도 문장도 따로다.
  */
  const executedCoverage = useMemo(
    () => executedCoverageNote(executedHeaders, executed.length),
    [executedHeaders, executed.length]
  );
  const executedStatus = useMemo(
    () => mockTradingSection({
      loadError: executedError,
      everLoaded: executedEverLoaded,
      failNote: executedFailNote,
      received: executed.length,
      emptyLabel: '체결 없음',
      // 0건인 회의 「체결 없음」을 이 사유가 **대신한다** — 못 물어본 계좌가 있으면
      // 「없음」은 거짓이다. 0건이 아니면 목록 아래에 따로 적는다(아래 카드).
      unknownEmptyNote: executedCoverage,
    }),
    [executedError, executedEverLoaded, executedFailNote, executed.length, executedCoverage]
  );
  /**
   * 「최근 체결」이 **재 본 범위**를 말해야 하는가(조각 ㋿¹⁹⁵ᵈ¹ᵃ¹).
   *
   * 백엔드(`account.py:236` `status == "running"`)는 **가동 중인** 인스턴스의 체결만
   * 긁는다. 멈추거나 일시정지한 모의투자의 체결은 빠지는데, 카드는 그 자리에
   * 「체결 없음」이라고 적어 **없었던 일**로 말하고 있었다(§178).
   */
  const showExecutedScope = useMemo(
    () => shouldShowMockExecutedScopeNote(executedStatus.phase, instances),
    [executedStatus.phase, instances]
  );

  /**
   * 「자산 추이」는 **자기 성패**로 판정한다(조각 ㊳¹³ᵃ) — 위 셋과 다른 try·다른 라우트다.
   * 규칙은 같은 한 벌(`mockTradingSection`)을 쓴다. `emptyLabel` 은 성공·0건 갈래에서만
   * 쓰이는데 그때는 차트가 제 말(「매매 2건 이상 누적되면 …」)을 하므로 여기서는
   * 렌더하지 않는다 — 한 화면이 같은 말을 두 번 하지 않게.
   */
  const snapStatus = useMemo(
    () => mockTradingSection({
      loadError: snapError,
      everLoaded: snapEverLoaded,
      failNote: snapFailNote,
      received: snapshots.length,
      // 성공·0건이면 차트가 제 말(「매매 2건 이상 누적되면 …」)을 하므로 이 문구는
      // 렌더되지 않는다. 새로고침이 막힌 뒤의 0건은 그 말이 '지금' 이 아니라서
      // `mockTradingSection` 이 대신 「마지막으로 받았을 때는 …」 을 낸다.
      emptyLabel: '',
    }),
    [snapError, snapEverLoaded, snapFailNote, snapshots.length]
  );

  /**
   * 빠른 선택 종목의 실시세를 가져온다. 실패한 종목은 담지 않는다(추정 금지).
   * ★사유를 버리지 않는다(조각 ㊳¹³ᶠ¹)★ 전에는 `catch { return null }` 이라
   * '못 물어봤다' 와 '서버가 값을 안 줬다' 가 칩에서 「시세 없음」 한 글자로 합쳐졌다.
   */
  const loadQuotes = async () => {
    const errors: unknown[] = [];
    const failed: string[] = [];
    const entries = await Promise.all(
      QUICK_STOCKS.map(async (s) => {
        try {
          const r = await api.getMyPaperQuote(s.code);
          return r.data.available && r.data.price ? ([s.code, r.data.price] as const) : null;
        } catch (e: any) {
          errors.push(e);
          failed.push(s.code);
          return null;
        }
      }),
    );
    const map: Record<string, number> = {};
    for (const e of entries) if (e) map[e[0]] = e[1];
    setQuotes(map);
    setQuoteFailedCodes(failed);
    setQuickQuoteNote(quickQuoteFailNote(errors));
    // 선택 종목의 실시세가 있으면 주문가 기본값으로 채운다.
    setPrice((prev) => (prev ? prev : map[selectedCode] ? String(Math.round(map[selectedCode])) : ''));
  };

  useEffect(() => {
    void loadQuotes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * ★다시 읽었는지를 돌려준다(2026-09-20, 조각 cpn-b6a4y2a''1a2)★ 실패는 여기서
   * 삼키고 화면에 사유로만 남는데, 되돌리기 알림은 그것을 모른 채 「이 화면 「잔고」
   * 카드의 「총자산」을 확인해 주세요」라고 말했다 — 못 읽은 회에 그 칸은 되돌리기
   * **전** 값이다(§178).
   */
  const load = async (): Promise<boolean> => {
    try {
      const list = await api.listInstances();
      // ★같은 한 벌로 가른다★ 화면이 손으로 거르면 '빠진 것' 을 셀 수 없어
      //   있는 계좌가 「없음」으로 찍힌다 — 그것이 이 조각이 고친 자리다.
      const { shown: mocks, excluded } = splitMockTradingScope(list.data || []);
      setInstances(mocks);
      setExcludedMocks(excluded);
      // ★죽은 계좌를 «자동으로» 골라 두지 않는다★ 종전은 `mocks[0]` 이라, 어댑터가
      //   없는 증권사 계좌가 첫 칸이면 고객이 아무것도 안 골랐는데 그 계좌가 선택된
      //   채로 [매수] 가 눌렸다. 고를 수 있는 것이 하나도 없으면 안 고른 채로 둔다.
      if (instanceId === null) {
        const first = firstLiveMockInstanceId(mocks);
        if (first !== null) setInstanceId(first);
      }
      /*
        ★`settle()` 이다 — 하나가 거절돼도 나머지 둘의 답은 버리지 않는다★
        (조각 ᵈʳᵛ-ᵐᵏᵈᵛᵈ, §178) 종전 `Promise.all` 은 셋 중 하나만 터져도 통째로
        throw 해서, **이미 손에 들어온** 총자산·보유·체결이 `set…` 에 닿지 못하고
        버려졌다. 첫 조회에 체결 장부만 막힌 고객은 총자산도 보유도 못 본 채
        주문 폼 앞에 섰다. 형제 화면 다섯이 이미 이렇게 갈라 놓았다.
      */
      const [dash, hold, exec] = await Promise.all([
        settle(api.getInstancesDashboard()),
        settle(api.getHoldings()),
        settle(api.getExecuted()),
      ]);
      /*
        ★받은 것만 갈아 끼운다 — 못 받은 회는 손에 든 것을 안 지운다★ 이 화면의
        규약 그대로다(위 헤더 주석·`snapshots`). 대신 낡았다는 것을 카드가 제
        `staleNote` 로 말하므로 «지난 값을 지금 값으로» 읽히지 않는다(§178).
      */
      if (dash.data) setDashboard(dash.data.data);
      if (hold.data) {
        setHoldings(hold.data.data || []);
        // 목록과 **같은 회**의 헤더를 쥔다 — 둘이 어긋나면 화면이 지난 사정을 지금 일로 말한다.
        setHoldingsHeaders(hold.data.headers ?? null);
      }
      if (exec.data) {
        setExecuted(exec.data.data || []);
        // 보유와 마찬가지로 **같은 회**의 헤더를 쥔다.
        setExecutedHeaders(exec.data.headers ?? null);
      }
      /*
        ★`everLoaded` 는 «받아 본 적이 있다» 라 한 번 참이면 내려가지 않는다★
        그래서 세 칸 모두 **직전 값을 인자로 받는 꼴**(`(prev) => …`)로 쓴다.
        이 화면은 5초 폴링과 「당겨서 새로고침」·되돌리기의 `await load()` 가
        **겹칠 수 있고**, 그때 늦게 끝난 회의 클로저에는 먼저 끝난 회가 올려 둔
        참이 안 보인다. 그 회가 실패해 `false` 를 덮으면 카드가 「한 번도 못
        받았습니다」로 되돌아가 **받아 본 사실을 부정한다**(§178). `prev` 를
        읽으면 그 회가 실패해도 「낡았습니다」로 남는다 — 사실인 쪽이다.
      */
      const bSt = mockTradingLoadStatus(dash, MOCK_BALANCE_ROUTE, balanceEverLoaded);
      setBalanceError(bSt.loadError);
      setBalanceEverLoaded((prev) => bSt.everLoaded || prev);
      setBalanceFailNote(bSt.failNote);
      const hSt = mockTradingLoadStatus(hold, HOLDINGS_ROUTE, holdingsEverLoaded);
      setHoldingsError(hSt.loadError);
      setHoldingsEverLoaded((prev) => hSt.everLoaded || prev);
      setHoldingsFailNote(hSt.failNote);
      const eSt = mockTradingLoadStatus(exec, EXECUTED_ROUTE, executedEverLoaded);
      setExecutedError(eSt.loadError);
      setExecutedEverLoaded((prev) => eSt.everLoaded || prev);
      setExecutedFailNote(eSt.failNote);
      // 여기까지 왔으면 **인스턴스 목록**은 받은 것이다(위 `await` 가 통과했다).
      setLoadError(false);
      setFailNote(null);
      setEverLoaded(true);
      const activeId = instanceId ?? firstLiveMockInstanceId(mocks);
      if (activeId != null) {
        try {
          const snap = await api.getMockSnapshots(activeId);
          setSnapshots(snap.data?.snapshots || []);
          setSnapError(false);
          setSnapFailNote(null);
          setSnapEverLoaded(true);
        } catch (e: any) {
          // ★삼키지 않는다★ 전에는 `catch { setSnapshots([]) }` 라 실패가
          //   「스냅샷 0개 · 매매 2건 이상 누적되면 …」 으로 뒤집혀 나갔다(§178).
          //   손에 든 스냅샷은 지우지 않는다 — 계좌를 바꿀 때 아래 effect 가 이미
          //   비우므로 남의 계좌 곡선이 새는 길은 없다.
          setSnapError(true);
          setSnapFailNote(quoteFailNote(SNAPSHOT_ROUTE, e));
        }
      }
      // ★「총자산」을 받은 회만 참이다★ 자산 추이(스냅샷)는 위에서 따로 가르므로
      //   그것이 막혔다고 「못 읽었다」고 하지 않는다 — 되돌리기가 가리키는 칸은
      //   「총자산」이다.
      //   ★종전에는 여기까지 오기만 하면 참이었다★ 셋이 한 `Promise.all` 이라
      //   「여기까지 왔으면 지금 것」이 참이었는데, 이제 하나가 거절돼도 여기까지
      //   온다(조각 ᵈʳᵛ-ᵐᵏᵈᵛᵈ). 그래서 그 칸을 실제로 받았는지를 그대로 돌려준다 —
      //   안 그러면 되돌리기 알림이 **되돌리기 전 총자산**을 확인하라고 말한다(§178).
      return dash.err === null;
    } catch (e: any) {
      console.warn('mock-trading load', e?.message);
      // ★삼키지 않는다★ 사유를 화면까지 들고 간다. 손에 든 목록은 지우지 않는다 —
      //   방금까지 보이던 보유가 사라지는 것이 더 나쁘다(낡았다는 것만 말한다).
      setLoadError(true);
      setFailNote(quoteFailNote(null, e));
      return false;
    }
  };

  // 인스턴스를 바꾸면 즉시 다시 받는다 — 5초를 기다리면 이전 계좌가 남아 보인다.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  //   ★자산 추이도 함께 비운다★ 곡선을 남겨 두면 앞 계좌의 추이가 새 계좌 이름 아래
  //   그려진다. 비운 뒤 `snapEverLoaded` 를 내려 '아직 못 읽음' 으로 되돌린다 —
  //   그래야 새 계좌에서 조회가 막혔을 때 「마지막으로 받았을 때는 비어 있었습니다」
  //   같은 앞 계좌의 말이 새지 않는다(조각 ㊳¹³ᵃ).
  useEffect(() => {
    setExecutedShown(EXECUTED_SHOWN_INITIAL);
    setSnapshots([]); setSnapEverLoaded(false); setSnapError(false); setSnapFailNote(null);
    load();
  }, [instanceId]);
  // ★화면을 떠나면 멈춘다★ expo-router 는 스택의 화면을 언마운트하지 않아
  //   예전에는 이 5초 폴링이 다른 화면에서도 계속 돌았다. 마운트 직후에는 위
  //   effect 와 겹쳐 한 번 더 받지만, 이전 계좌가 남아 보이는 것보다 낫다.
  useFocusInterval(load, 5000);

  const submit = async () => {
    if (!instanceId) {
      // ★있는 계좌를 또 만들라고 하지 않는다★ 코인·해외주식 모의 계좌만 가진
      //   고객에게 종전 문구는 거짓이었다(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³, §178).
      const a = mockTradingNoInstanceAlert(instances.length, excludedMocks);
      Alert.alert(a.title, a.text);
      return;
    }
    // ★누르기 «전에» 막는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²ᵅ⁴²)★ 어댑터가 없는 증권사로 만들어진
    //   모의 계좌로 내면 백엔드가 `500 "{증권사} 어댑터 생성 실패 — API 키/Secret
    //   확인 필요"` 로 답한다(`unified_registry` 가 `is_mock` 도 함께 막는다).
    //   모의계좌에는 확인할 키가 없고, 고쳐도 그 증권사로는 한 건도 안 나간다 —
    //   계좌 탭이 같은 계좌에 이미 적어 둔 사유를 여기서도 **그대로** 말한다.
    const dead = mockDeadAccountAlert(selectedInstance);
    if (dead) {
      Alert.alert(dead.title, dead.text);
      return;
    }
    const q = Number(qty);
    const p = Number(price);
    if (!q || !p) {
      Alert.alert('입력 확인', '수량과 가격을 입력하세요.');
      return;
    }
    // ★접수 갈래와 예외 갈래가 **같은 계좌 한 벌**을 본다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″¹)★
    // 여태 이 한 벌은 `orderPlaceAlert` 인자 자리에만 있었고, catch 는 계좌를 아예
    // 안 넘겨 «어디서 확인하나» 를 한 줄도 못 했다 — 접수됐는지 **가장 모르는** 자리가
    // 가장 말을 안 한 셈이다(「주문」 탭은 `668e12940` 에서 이미 닫았다).
    // 두 벌로 두면 다음에 필드가 하나 늘 때 또 한쪽만 고쳐진다.
    const orderAccount = {
      assetClass: selectedInstance?.asset_class,
      isMock: selectedInstance?.is_mock,
      // ★모의 국내주식은 증권사로 갈린다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²)★ 한투 모의는
      // 실제 KIS 모의투자 서버라 「계좌 → 체결」 이 아니라 미체결 칸을 가리킨다.
      brokerType: selectedInstance?.broker_type,
      // ★HTS(OCX) 연결의 모의는 브리지에 닿지 않는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵇ¹ᵃ²)★ 이 값을
      // 안 넘기면 그 계좌가 «KIS 모의투자» 로 읽혀, 증권사로 나가지도 않은 주문을
      // 「증권사 미체결 주문」 칸에서 찾으라고 보낸다(그 칸은 이 연결에 답하지 못한다).
      connectionType: selectedInstance?.connection_type,
      // 멎어 있는 인스턴스의 주문은 임시 broker 를 타고 「계좌 → 체결」 에 안 뜬다.
      running: selectedInstance ? selectedInstance.status === 'running' : undefined,
    };
    setBusy(true);
    try {
      const r = await api.placeInstanceOrder(instanceId, {
        side,
        symbol: selectedCode,
        quantity: q,
        price: p,
        order_type: 'limit',
      });
      // ★서버가 준 사유를 버리지 않는다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵)★ 예전엔 무엇을 주문했는지만
      // 적고 `message` 를 통째로 버렸다 — 장 밖에서 낸 주문은 「실패 / 매수 005930 10주」
      // 만 뜨고, 서버가 준 「장 마감 — 정규장(…)에만 주문할 수 있습니다」가 한 번도
      // 화면에 닿지 않았다(`mock_broker.py:215`). `ok !== false` 도 뒤집는다 —
      // `ok` 가 없는 답을 성공(「체결됨」)이라 부르던 자리다(§178).
      // ★«어디서 확인하나» 를 이 화면이 답한다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²)★ 여태 이 화면은
      // 계좌를 안 넘겨, 접수됐는지 모르는 회에 「미체결·체결 내역에서 확인해 주세요」를
      // 받았다 — 그 「미체결」 은 모의 계좌에서도 **언제나 0건**이라(`Order(PENDING)` 을
      // 만드는 곳이 폰 경로에 0곳) 고객이 빈 목록을 보고 한 번 더 냈다.
      // ★화면이 단정하지 않는다★ 여기 담긴 계좌는 `splitMockTradingScope` 가 거른
      // 모의뿐이지만, 판정은 화면이 아니라 **데이터**가 한다(위 `canReset` 과 같은 규약).
      // `selectedInstance` 가 아직 없으면 두 값이 `undefined` 라 종전 문장 그대로다.
      const placed = orderPlaceAlert(
        r.data,
        `${side === 'buy' ? '매수' : '매도'} ${selectedCode} ${q}주 @${p.toLocaleString()}`,
        orderAccount,
      );
      Alert.alert(placed.title, placed.body);
      load();
    } catch (e: any) {
      // ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ‴²★ 예전에는 제목이 「모의주문 실패」로 **단정**이었다.
      // 이 화면은 실계좌 주문 화면과 **같은 라우트**(`/api/instances/{id}/order`)를 쓰고,
      // 그 라우트는 모의·실계좌를 가리지 않고 「다시 내기 전에 확인하라」는 꼬리를
      // 보낸다(`instances.py:691`). 그것을 통짜로 실어 제목으로 덮었으니, 접수됐을 수도
      // 있는 회에 고객이 한 번 더 누르면 모의 계좌에 이중 주문이 쌓인다.
      // 문구는 한 글자도 새로 만들지 않고 자리만 가른다(못 가르면 여태 그대로다).
      // ★기본 문장이 실패를 단정하던 자리·재주문을 권하던 갈래(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ)★
      // 여태 이 자리는 `apiErrorText(e, '모의투자 주문을 넣지 못했습니다.')` 였다 —
      // ⑴ 서버가 사유를 못 준 회에 「넣지 못했다」고 단정했고(접수됐을 수 있는 회다),
      // ⑵ `Network request failed` 갈래는 기본 문장을 안 쓰고 공용 문장(끝이 「잠시 후
      // 다시 시도해 주세요」)을 그대로 돌려줘 **재주문을 권했다.**
      // 가름은 `mockOrderThrownText` 한 벌이다(실계좌 화면의 `orderThrownText` 와 같은
      // 모양 — 화면에 `if` 를 두지 않는다). 문구는 한 글자도 새로 만들지 않았다.
      // ★계좌를 넘긴다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″¹)★ 가리킬 수 있는 모의 갈래(넷)에서만
      // «어디서 확인하나» 한 줄이 는다 — 못 가리키는 회는 여태 그대로다(§178).
      // ★계좌를 넘긴다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ″¹)★ 가리킬 수 있는 모의 갈래(넷)에서만
      // «어디서 확인하나» 한 줄이 늘다 — 못 가리키는 회는 여태 그대로다(§178).
      const failed = mockOrderErrorAlert(mockOrderThrownText(e, orderAccount), orderAccount);
      Alert.alert(failed.title, failed.body);
      // 접수됐는지조차 모른다 — 그래서 더욱 다시 잰다. 보유·체결이 낡은 채로 남아
      // 「안 나갔구나」로 읽히는 것이 이중 주문의 다음 방아쇠다. `load()` 는 실패를
      // 스스로 감싸 화면에 사유를 남기므로 여기서 또 던지지 않는다.
      load();
    } finally {
      setBusy(false);
    }
  };

  /**
   * 선택한 계좌를 처음 상태로 되돌려도 되는가(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ).
   *
   * 이 화면은 `is_mock` 인 계좌만 담지만(`load()` 의 filter), 판정은 화면이 아니라
   * PC 와 같은 한 벌이 낸다 — 목록 필터가 언젠가 바뀌어도 실계좌에 되돌리기 버튼이
   * 딸려 나오지 않는다.
   */
  const canReset = useMemo(
    () => canResetMockInstance({ isMock: selectedInstance?.is_mock, backendId: instanceId }),
    [selectedInstance?.is_mock, instanceId]
  );

  const reset = async () => {
    if (!instanceId || !canReset) return;
    // ★가동 중이면 그 사실을 묻는 말에 함께 적는다★ 백엔드는 running 이어도 막지
    //   않고 런타임까지 되돌린다 — 걸어 둔 전략이 되돌아간 예수금으로 곧바로 다시
    //   매매한다(`instances.py:1204`). 폰의 이 화면에는 [중지] 가 없으므로 실제로
    //   누를 수 있는 자리를 가리킨다.
    const isRunning = (selectedInstance?.status || '') === 'running';
    Alert.alert(
      '모의투자 계좌 초기화',
      mockResetConfirmText(selectedInstance?.name || '', isRunning, '인스턴스 화면의 [중지]'),
      [
        { text: '취소', style: 'cancel' },
        {
          text: '초기화',
          style: 'destructive',
          onPress: async () => {
            try {
              const r = await api.resetMockState(instanceId);
              // ★예외가 안 났다고 성공으로 읽지 않는다(§178)★ 종전에는 여기서
              //   「완료 — 리셋 잔고 10,000,000원」을 **단정**했다. api 클라이언트는
              //   HTTP 상태만 보고 던지므로 `{ok:false}` 본문도 이 갈래로 온다.
              // ★가리킬 칸을 먼저 지금 것으로 만든다★ 종전에는 `load()` 를
              //   **기다리지 않고** 알림을 띄웠다 — 고객이 알림을 닫고 「총자산」을
              //   보는 순간 그 숫자가 아직 되돌리기 전 값일 수 있었다. 못 읽은 회에는
              //   칸을 가리키지 않는다(`'failed'`).
              const fresh = (await load()) ? 'ok' : 'failed';
              const v = mockResetVerdict(r.data, 'mockTrading', fresh, isRunning);
              Alert.alert(v.reset ? '초기화 완료' : '초기화 결과', v.text);
            } catch (e: any) {
              // ★실패를 단정하던 자리(조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ²ᵃ¹)★ 여태 이 자리는
              //   `Alert.alert('초기화 실패', apiErrorText(e, '…초기화하지 못했습니다.'))`
              //   였다. 답을 못 받은 회·타임아웃·사유 없는 500 은 서버가 **이미
              //   되돌린 뒤** 답만 못 온 회일 수 있다 — 그 회에 「실패」라고 하면
              //   고객은 되돌아간 잔고를 «안 되돌아간 것»으로 읽고 전략 성적을
              //   거기서 잰다(§178). 가름은 `mockResetThrownAlert` 한 벌이다.
              const seen = mockResetThrownAlert(e, 'mockTrading', 'unknown', isRunning);
              // ★모르면 다시 잰다★ 화면에 남은 잔고·보유가 낡은 채로 있으면 그것이
              //   곧 「안 되돌아갔다」는 두 번째 거짓말이 된다. `load()` 는 실패를
              //   스스로 감싸 화면에 사유를 남기므로 여기서 또 던지지 않는다 —
              //   대신 **읽었는지를 돌려주므로** 알림이 그 사실까지 말한다.
              if (seen.known) {
                Alert.alert(seen.title, seen.body);
              } else {
                const fresh = (await load()) ? 'ok' : 'failed';
                const v = mockResetThrownAlert(e, 'mockTrading', fresh, isRunning);
                Alert.alert(v.title, v.body);
              }
            }
          },
        },
      ]
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: Colors.background }}>
      <Stack.Screen
        options={{
          header: () => (
            <View style={styles.header}>
              <TouchableOpacity onPress={() => router.back()} style={{ padding: 8 }}>
                <Ionicons name="chevron-back" size={24} color={Colors.textPrimary} />
              </TouchableOpacity>
              <Text style={styles.headerTitle}>모의투자 매매</Text>
              {/* ★이 버튼은 «새로고침» 이 아니다★ 종전에는 이름 없는 `refresh`
                  아이콘 하나였는데, 같은 화면에 당겨서 새로고침이 따로 있어서
                  «다시 불러오기» 로 읽혔다. 실제로는 보유·체결·잔고를 되살릴 수
                  없게 지운다 — 그래서 이름을 적고, 되돌릴 수 없는 일에 쓰는 색을
                  쓴다(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ). 되돌릴 수 없는 계좌에는 아예 안 그린다. */}
              {canReset ? (
                <TouchableOpacity
                  onPress={reset}
                  style={styles.headerResetBtn}
                  accessibilityRole="button"
                  accessibilityLabel="모의투자 계좌 초기화"
                >
                  <Ionicons name="refresh" size={16} color={Colors.warning} />
                  <Text style={styles.headerResetText}>초기화</Text>
                </TouchableOpacity>
              ) : (
                <View style={{ width: 64 }} />
              )}
            </View>
          ),
        }}
      />

      <ScrollView
        contentContainerStyle={{ padding: Spacing.md, paddingBottom: 60 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        {/* 인스턴스 선택 */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>인스턴스</Text>
          {instances.length === 0 ? (
            <Text style={styles.muted}>{instanceStatus.emptyText}</Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 4 }}>
              {instances.map(i => {
                // ★목록에서 지우지 않는다★ 가리면 「계좌가 없다」가 되어 있는 것을
                //   없다고 말하게 된다 — 세워 두되 고를 수 없게 하고, 누르면 왜인지
                //   말한다(예약매매 등록 화면과 같은 규약).
                const deadChip = mockDeadAccountAlert(i);
                return (
                  <TouchableOpacity
                    key={i.id}
                    onPress={() =>
                      deadChip
                        ? Alert.alert(deadChip.title, deadChip.text)
                        : setInstanceId(i.id)
                    }
                    style={[
                      styles.chip,
                      instanceId === i.id && !deadChip && { backgroundColor: Colors.info, borderColor: Colors.info },
                      deadChip && styles.chipDead,
                    ]}
                  >
                    <Text style={{ color: deadChip ? Colors.textMuted : Colors.textPrimary, fontSize: FontSize.xs }}>
                      {deadChip ? '⛔ ' : ''}#{i.id} {i.name} · {deadChip ? '미연동' : i.status}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
          {/* ★계좌는 있는데 **전부** 죽은 회는 「없다」와 다른 사실이다(§178)★
              목록에서 빼지 않았으므로 왜 아무것도 못 고르는지를 여기서 말한다. */}
          {deadAllNote && <Text style={[styles.truncNote, cardNoteLH]}>{deadAllNote}</Text>}
          {/* ★낡은 것은 낡았다고 말한다★ 목록은 남기고 '지금' 이 아니라는 것만 붙인다. */}
          {instanceStatus.staleNote && instances.length > 0 && (
            <Text style={[styles.truncNote, cardNoteLH]}>{instanceStatus.staleNote}</Text>
          )}
          {/* ★빠진 계좌는 빠졌다고 말한다★ 전에는 코인·해외주식 모의 계좌를 가진
              고객에게도 이 카드가 「모의투자 인스턴스 없음」만 찍었다(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³).
              갈 곳까지 함께 준다 — 그 계좌의 잔고·[초기화] 는 인스턴스 화면에 있다. */}
          {scopeNote && (
            <>
              <Text style={[styles.truncNote, cardNoteLH]}>{scopeNote}</Text>
              <TouchableOpacity
                onPress={() => router.push('/(tabs)/instances' as any)}
                style={styles.scopeLinkBtn}
                accessibilityRole="button"
                accessibilityLabel="인스턴스 화면 열기"
              >
                <Ionicons name="layers-outline" size={14} color={Colors.info} />
                <Text style={styles.scopeLinkText}>인스턴스 화면 열기</Text>
              </TouchableOpacity>
              {/* ★연습할 수 있는 곳을 말한다★ 종전에는 갈 곳이 인스턴스 화면
                  하나여서, 거기서 되는 것은 잔고 보기와 [초기화] 뿐이었다.
                  코인·해외주식은 «모의투자 (간편)» 에서 실시세로 연습할 수 있는데
                  그 화면 이름을 이 화면이 한 마디도 안 했다. */}
              {practiceNote && (
                <>
                  <Text style={[styles.truncNote, cardNoteLH]}>{practiceNote}</Text>
                  <View style={styles.practiceRow}>
                    {practice.targets.map((t) => (
                      <TouchableOpacity
                        key={t.market}
                        onPress={() => router.push(practiceButtonPath(t) as any)}
                        style={styles.scopeLinkBtn}
                        accessibilityRole="button"
                        accessibilityLabel={practiceButtonLabel(t)}
                      >
                        <Ionicons name="school-outline" size={14} color={Colors.info} />
                        <Text style={styles.scopeLinkText}>{practiceButtonLabel(t)}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}
            </>
          )}
        </View>

        {/* 잔고 — ★못 받은 회에 말없이 사라지지 않는다★ (조각 ᵈʳᵛ-ᵐᵏᵈᵛᵈ, §178) */}
        {(myInstance || (balanceStatus.phase === 'never' && balanceFailNote)) && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>잔고</Text>
            {myInstance ? (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                <View>
                  <Text style={styles.muted}>총자산</Text>
                  <Text style={styles.kpiValue}>{Math.round(myInstance.asset || 0).toLocaleString()}원</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.muted}>손익</Text>
                  <Text style={[styles.kpiValue, { color: (myInstance.pnl || 0) >= 0 ? Colors.profit : Colors.loss }]}>
                    {(myInstance.pnl || 0) >= 0 ? '+' : ''}{Math.round(myInstance.pnl || 0).toLocaleString()}원
                  </Text>
                  <Text style={styles.muted}>({(myInstance.pnl_rate || 0).toFixed(2)}%)</Text>
                </View>
              </View>
            ) : (
              /* 한 번도 못 받았다 — 사유를 그대로 적는다(0 원이라고 말하지 않는다). */
              <Text style={styles.muted}>{balanceFailNote}</Text>
            )}
            {/* 손에 든 값이 '지금' 이 아닐 수 있으면 그 사실 한 줄 — 되돌리기 직후가 그 자리다. */}
            {myInstance && balanceStatus.staleNote && (
              <Text style={[styles.truncNote, cardNoteLH]}>{balanceStatus.staleNote}</Text>
            )}
          </View>
        )}

        {/* v10.9 자산 추이 차트 */}
        {instanceId && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              자산 추이 (스냅샷 {snapStatus.countsKnown ? `${snapStatus.countText}개` : snapStatus.countText})
            </Text>
            <View style={{ marginTop: 6 }}>
              {/* ★못 읽었으면 차트를 그리지 않는다★ 빈 배열을 넘기면 차트가
                  「매매 2건 이상 누적되면 자산 추이가 표시됩니다 (현재 0건)」 을 찍어
                  **조회 실패를 '아직 매매를 안 했다' 로 뒤집어 말한다**(§178, 조각 ㊳¹³ᵃ). */}
              {showsTrendChart(snapStatus, snapshots.length) ? (
                <AssetTrendChart
                  snapshots={snapshots}
                  width={Dimensions.get('window').width - Spacing.md * 2 - Spacing.md * 2}
                  height={180}
                />
              ) : (
                <Text style={styles.muted}>{snapStatus.emptyText}</Text>
              )}
            </View>
            {/* 받아 둔 곡선은 사실이지만 '지금' 이 아니다 — 그것만 한 줄로 말한다. */}
            {snapStatus.staleNote && snapshots.length > 0 && (
              <Text style={[styles.truncNote, cardNoteLH]}>{snapStatus.staleNote}</Text>
            )}
          </View>
        )}

        {/* 종목 빠른 선택 */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>종목 선택</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6, gap: 6 }}>
            {QUICK_STOCKS.map(s => {
              const q = quotes[s.code];   // 없으면 undefined — 값을 지어내지 않는다
              return (
                <TouchableOpacity
                  key={s.code}
                  onPress={() => {
                    setSelectedCode(s.code);
                    // 실시세가 있을 때만 주문가를 채운다. 없으면 비워 두고 사용자가 입력.
                    setPrice(q ? String(Math.round(q)) : '');
                  }}
                  style={[
                    styles.stockChip,
                    selectedCode === s.code && { backgroundColor: Colors.info, borderColor: Colors.info },
                  ]}
                >
                  <Text style={{ color: Colors.textPrimary, fontSize: FontSize.xs }}>
                    {s.name}
                  </Text>
                  <Text style={{ color: selectedCode === s.code ? Colors.textSecondary : Colors.textMuted, fontSize: FontSize.xxs }}>
                    {quickQuoteChipText(q, quoteFailedCodes.includes(s.code))}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {/* 못 물어본 것을 '시세가 없다' 로 말하지 않는다 — 사유를 그대로 옮긴다(§178). */}
          {quickQuoteNote && <Text style={[styles.truncNote, cardNoteLH]}>{quickQuoteNote}</Text>}
        </View>

        {/* 매매 폼 */}
        <View style={styles.card}>
          <View style={{ flexDirection: 'row', marginBottom: 8 }}>
            <TouchableOpacity
              onPress={() => setSide('buy')}
              style={[styles.tabBtn, side === 'buy' && { backgroundColor: Colors.buttonBuy }]}
            >
              <Text style={{ color: side === 'buy' ? Colors.textPrimary : Colors.textMuted, fontWeight: FontWeight.bold }}>매수</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setSide('sell')}
              style={[styles.tabBtn, side === 'sell' && { backgroundColor: Colors.buttonSell }]}
            >
              <Text style={{ color: side === 'sell' ? Colors.textPrimary : Colors.textMuted, fontWeight: FontWeight.bold }}>매도</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>가격 (원)</Text>
          {/* ★칸이 담는 글자를 실계좌 「주문」 화면과 **같은 한 벌**로 거른다★
              `sanitizePriceInput` 은 숫자와 소수점 한 개만 남긴다 — 빈 칸은 그대로
              허용한다(안 고른 값을 0 으로 지어내지 않는다 · §178). 종전에는 `setPrice`
              날것이라 `'70,010'`·`'7..0'` 같은 글자가 그대로 담겼고, 아래 `Number(price)`
              가 `NaN` 이 되어 「주문금액: 0원」 만 서고 왜 0인지 한 글자도 없었다. */}
          <TextInput
            value={price}
            onChangeText={(t) => setPrice(sanitizePriceInput(t))}
            keyboardType="numeric"
            style={styles.input}
          />
          {/* ★이 가격대의 호가 단위를 화면이 말한다 — 여태 이 화면은 0글자였다★
              이 화면은 늘 지정가다(아래 `order_type: 'limit'`)므로 `isMarket=false` 다. */}
          {priceTickHint(price, false) !== null && (
            <Text style={[styles.truncNote, cardNoteLH]}>{priceTickHint(price, false)}</Text>
          )}
          {/* ★어긋난 값이면 가까운 호가를 **둘 다** 적는다 — 몰래 고쳐 보내지 않는다(§178)★
              전송되는 값은 칸에 둔 그대로고 막지도 않는다(ETF·ETN 은 체계가 다르다).
              ⟪모의 엔진은 몰래 맞춰 체결한다⟫ — 그래서 이 줄이 없으면 고객은 실전에서
              반려될 값으로 연습을 쌓는다. */}
          {priceOffTickWarning(price, false) !== null && (
            <Text style={[styles.truncNote, cardNoteLH, { color: Colors.warning }]}>
              {priceOffTickWarning(price, false)}
            </Text>
          )}
          <Text style={styles.label}>수량 (주)</Text>
          {/* ★국내주식은 1주 단위다 — 소수·음수를 칸에서부터 받지 않는다★
              종전에는 `setQty` 날것이라 `'1.5'` 가 담겨 서버까지 갔다가
              `paper_account.place_order` 의 「주 단위로만 주문할 수 있습니다」로
              **왕복 뒤에** 거절됐고, `'-5'` 는 앞문(`!q`)을 통과해 라우트에서
              `quantity > 0` 이라는 **영문 코드 문장**을 받았다(`instances.py:978`). */}
          <TextInput
            value={qty}
            onChangeText={(t) => setQty(sanitizeQtyInput(t))}
            keyboardType="numeric"
            style={styles.input}
          />
          <Text style={[styles.muted, { marginTop: 6 }]}>
            주문금액: {(Number(price) * Number(qty) || 0).toLocaleString()}원
          </Text>
          <TouchableOpacity
            onPress={submit}
            disabled={busy}
            style={[
              styles.submitBtn,
              { backgroundColor: side === 'buy' ? Colors.buttonBuy : Colors.buttonSell, opacity: busy ? 0.5 : 1 },
            ]}
          >
            <Text style={{ color: Colors.textPrimary, fontWeight: FontWeight.bold, fontSize: FontSize.md }}>
              {busy ? '주문 중...' : `${side === 'buy' ? '매수' : '매도'} 주문`}
            </Text>
          </TouchableOpacity>
        </View>

        {/* 보유 종목 */}
        <View style={styles.card}>
          {/* ★못 셌으면 0 이라고 쓰지 않는다★ 조회 실패는 '보유 0' 이 아니다(조각 ㋧″). */}
          <Text style={styles.cardTitle}>보유 종목 ({holdingsStatus.countText})</Text>
          {holdings.length === 0 ? (
            <Text style={styles.muted}>{holdingsStatus.emptyText}</Text>
          ) : (
            holdings.map((h, i) => (
              <View key={`${h.stock_code}-${i}`} style={styles.row}>
                <View>
                  <Text style={{ color: Colors.textPrimary, fontWeight: FontWeight.semibold }}>{h.stock_name}</Text>
                  <Text style={styles.muted}>{h.stock_code}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: Colors.textPrimary }}>{h.quantity}주 · {Math.round(h.avg_price).toLocaleString()}</Text>
                  <Text style={{ color: h.profit >= 0 ? Colors.profit : Colors.loss, fontWeight: FontWeight.semibold }}>
                    {h.profit >= 0 ? '+' : ''}{Math.round(h.profit).toLocaleString()} ({h.profit_rate.toFixed(2)}%)
                  </Text>
                </View>
              </View>
            ))
          )}
          {holdingsStatus.staleNote && holdings.length > 0 && (
            <Text style={[styles.truncNote, cardNoteLH]}>{holdingsStatus.staleNote}</Text>
          )}
          {/* ★목록이 있어도 «전부» 가 아닐 수 있다★ 0건인 회는 위 `emptyText` 가 대신 말한다. */}
          {!!holdingsCoverage && holdings.length > 0 && (
            <Text style={[styles.truncNote, cardNoteLH]}>{holdingsCoverage}</Text>
          )}
        </View>

        {/* 체결 내역 */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>최근 체결 ({executedStatus.countText})</Text>
          {executed.length === 0 ? (
            <Text style={styles.muted}>{executedStatus.emptyText}</Text>
          ) : (
            executed.slice(0, executedView.take).map((o, i) => (
              <View key={`${o.order_number}-${i}`} style={styles.row}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{
                    color: o.order_type === '매수' ? Colors.profit : Colors.loss,
                    fontWeight: FontWeight.bold,
                    fontSize: FontSize.xs,
                  }}>
                    {o.order_type}
                  </Text>
                  {/* ★일부만 체결된 줄임을 말한다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹)★ 오른쪽 「N주 @ 가격」은
                      실제 체결 수량이라 거짓은 아니지만, 표시가 없으면 고객은 그 주문이
                      **전량 체결됐다고 읽는다.** `status` 가 없으면 아무것도 안 붙는다. */}
                  {executedFillTag(o.status) ? (
                    <Text style={styles.partialTag}>{executedFillTag(o.status)}</Text>
                  ) : null}
                  <Text style={{ color: Colors.textPrimary }}>{o.stock_name}</Text>
                </View>
                {/* ★얼마를 주문했는지 함께 말한다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³)★ 왞쪽 「부분」만으로는
                    3주 주문이 3주 체결된 것과 10주 주문이 3주만 체결된 것이 같아 보인다.
                    한 줄짜리 행이라 옆에 붙인다 — 주문 수량이 안 온 줄은 고치기 전과 같다. */}
                {/* ★단위를 하드코딩하지 않는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹)★ 여기는 「주」가
                    박혀 있었다 — 이 카드는 계좌 전체를 조회하므로 코인·선물 체결도
                    실리는데, 앞 조각이 소수를 열어 준 직후라 `0.5주` 로 나왔다.
                    서버가 자산군을 말한 줄에만 단위를 붙이고, 안 말한 줄은 수만 적는다. */}
                <Text style={{ color: Colors.textMuted, fontSize: FontSize.xs }}>
                  {executedQtyWithUnit(executedQtyText(o.executed_quantity), o.asset_class)} @ {Math.round(o.executed_price || 0).toLocaleString()}
                  {orderedQtyText(o) ? ` (${executedQtyWithUnit(orderedQtyText(o) as string, o.asset_class)})` : ''}
                </Text>
              </View>
            ))
          )}
          {/* ★잘렸으면 잘렸다고 말한다★ 헤더 건수와 표의 줄 수가 갈리던 자리(조각 ㋧′). */}
          {executedStatus.staleNote && executed.length > 0 && (
            <Text style={[styles.truncNote, cardNoteLH]}>{executedStatus.staleNote}</Text>
          )}
          {/* ★표가 «전부인가» 를 아래 고지들보다 먼저 말한다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³ᵃ¹)★
              아래 둘은 「이 장부가 담는 범위」 이야기인데 이 줄만 「그 범위조차 못
              물었다」다 — 사유가 다르다. 0건인 회는 위 `emptyText` 가 대신 말한다.
              ★아래 범위 고지를 «누르지» 않는다★ 계좌 탭은 빈 화면의 힌트 한 칸을
              다투느라 한쪽을 눌렀지만(`suppressExecutedScopeHint`), 여기 고지는 줄이
              있을 때도 늘 서는 별개의 사실이다. 멈춘 모의투자가 빠진 것과 서버가 못
              물어본 것은 **둘 다 참일 수 있고**, 하나를 지우면 그만큼을 안 말하게 된다. */}
          {!!executedCoverage && executed.length > 0 && (
            <Text style={[styles.truncNote, cardNoteLH]}>{executedCoverage}</Text>
          )}
          {executedView.note && <Text style={[styles.truncNote, cardNoteLH]}>{executedView.note}</Text>}
          {/* ★그리는 줄만 센다★ [더 보기] 로 아직 안 펼친 줄에 부분체결이 있어도,
              화면에 태그가 하나도 없는데 설명만 서 있으면 그것대로 헷갈린다. */}
          {partialFillNote(executed.slice(0, executedView.take)) && (
            <Text style={[styles.truncNote, cardNoteLH]}>{partialFillNote(executed.slice(0, executedView.take))}</Text>
          )}
          {/* ★재 본 범위를 말한다★ 줄이 있을 때도 붙는다 — 몇 건 떠 있으면 고객은
              '내 모의 체결은 다 여기 있다' 로 읽어 오히려 더 나쁘다(조각 ㋿¹⁹⁵ᵈ¹ᵃ¹). */}
          {showExecutedScope && (
            <Text style={[styles.truncNote, cardNoteLH]}>{MOCK_EXECUTED_SCOPE_NOTE}</Text>
          )}
          {executedView.moreLabel && executedView.nextShown != null && (
            <TouchableOpacity
              style={styles.moreBtn}
              onPress={() => setExecutedShown(executedView.nextShown as number)}
            >
              <Text style={styles.moreBtnText}>{executedView.moreLabel}</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: 50,
    paddingBottom: 12,
    backgroundColor: Colors.background,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  // 되돌릴 수 없는 일을 하는 버튼이라 이름을 적는다(아이콘만 두면 새로고침으로 읽힌다).
  headerResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.warning,
  },
  headerResetText: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, color: Colors.warning },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  cardTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textPrimary, marginBottom: 4 },
  muted: { color: Colors.textMuted, fontSize: FontSize.xs },
  // ★줄 높이는 여기 적지 않는다★ 그리는 자리가 `MOCK_TRADING_NOTE_LINE_HEIGHTS` 를
  //   글씨 배율만큼 키워서 붙인다(`cardNoteLH`). 여기 다시 적으면 두 값이 갈린다.
  truncNote: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 8 },
  scopeLinkBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
    marginTop: 8, paddingVertical: 6, paddingHorizontal: 10,
    borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.info,
  },
  scopeLinkText: { color: Colors.info, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  // 칸이 여럿이면 버튼도 여럿이다(최대 4). 좁은 폰에서 옆으로 잘리지 않게 접는다.
  practiceRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.sm },
  // 부분체결 태그 — 구분(매수/매도) 바로 옆의 작은 상자. 경고가 아니라 사실 표시라 파랑이다.
  partialTag: {
    color: Colors.info,
    backgroundColor: 'rgba(10,132,255,0.14)',
    fontSize: FontSize.xs,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },
  moreBtn: {
    marginTop: 8,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  moreBtnText: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  kpiValue: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  label: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 6 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: 8,
    color: Colors.textPrimary,
    backgroundColor: Colors.background,
    marginTop: 2,
  },
  submitBtn: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  // 고를 수 없는 계좌 — 목록에는 남기되 눈으로 갈린다(예약매매 등록 화면과 같은 규약).
  chipDead: { borderColor: Colors.border, backgroundColor: Colors.surface, opacity: 0.6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 6,
    backgroundColor: Colors.background,
  },
  stockChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    minWidth: 100,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: Radius.sm,
    marginHorizontal: 2,
    backgroundColor: Colors.background,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
});
