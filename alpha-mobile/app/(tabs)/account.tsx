// 계좌 — 기존 ALPHA-LABEL 정밀 재현
//   상단 탭: 잔고 / 체결 / 미체결 / 수익현황
//   잔고 테이블: 종목명 / 수익률(%) / 평가손익 / 매입총액
//
// ★ §178 실데이터 정책 (D22): 잔고/체결/미체결/수익현황 전부 백엔드 실데이터.
//   가짜/랜덤 종목·수익 금지. 데이터 없으면 정직한 빈상태, 연결 실패는 "연결 실패" + 재시도.
//   백엔드:
//     잔고   GET /api/account/holdings  (실행중 인스턴스 broker 합산)
//     체결   GET /api/account/executed
//     미체결 GET /api/account/pending
//     수익   GET /api/account/profit    (예약매매 청산 realized_pnl 일별 집계)

import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Card, Badge, EmptyState } from '@/src/ui';
import { useInstances } from '../../src/store/instances';
import { holdingsEmptyHint } from '../../src/lib/holdingsEmptyHint';
// ★서버가 «못 물어봤다» 고 말한 계좌를 버리지 않는다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ)★
// 이 표는 가동 중인 인스턴스의 보유를 합친 것인데, 그중 하나를 못 물은 회에도
// 서버는 남은 것만 보내준다. 그 사실을 헤더로 실어 보내면 여기서 말한다.
import { holdingsCoverageNote, suppressEmptyHint } from '../../src/lib/holdingsCoverage';
// 체결 표도 같은 성질이다 — 서버가 못 물어본 계좌의 체결은 조용히 빠진다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³).
import { executedCoverageNote, suppressExecutedScopeHint } from '../../src/lib/executedCoverage';
import api from '../../src/api/client';
import { pickFxNote, fxNoteText } from '../../src/lib/fxNote';
import {
  REALIZED_SCOPE_NOTE,
  shouldShowRealizedScopeNote,
  realizedCoverageRange,
  coverageRangeText,
  kstTodayIso,
  daysToCoverMonth,
  monthPaperNote,
  monthUnconfirmedNote,
  monthToDateRealized,
  windowPaperNote,
  windowUnconfirmedNote,
} from '../../src/lib/realizedScope';
import { lifetimeCardView } from '../../src/lib/lifetimeRealizedCard';
import { dailyDetailEmptyText } from '../../src/lib/realizedDailyDetail';
// ★「대기 중인 주문이 여기에 표시됩니다」는 **약속이었고, 폰 주문에 대해 거짓이었다**★
//   폰이 낸 주문은 `/api/instances/{id}/order` 로 브로커에 바로 나가고 이 장부
//   (`Order` 테이블)에 적히지 않는다 — 근거는 `pendingOrdersView.PENDING_SCOPE_NOTE`
//   주석에 소스 위치까지 적어 두었다(조각 ㋿¹⁹⁵ᵈ). 정정/취소 탭과 **같은 한 벌**을 쓴다.
import { PENDING_SCOPE_NOTE, shouldShowPendingScopeNote } from '../../src/lib/pendingOrdersView';
// ★「체결된 주문이 여기에 표시됩니다」도 **약속이었고, 실계좌 체결에 대해 거짓이었다**★
//   이 표의 장부는 `Order`(EXECUTED/PARTIAL) + **가동 중인 모의투자 인스턴스**의
//   `broker.orders` 뿐이다 — `.orders` 를 가진 어댑터가 `mock_broker` 하나라서,
//   실증권사로 바로 나간 주문의 체결은 한 건도 여기 오지 않는다. 근거는 소스 위치까지
//   `executedScope.EXECUTED_SCOPE_NOTE` 주석에 적었다(조각 ㋿¹⁹⁵ᵈ¹ᵃ).
// 서버가 한 번에 주는 50건 상한에 닿았는지 말한다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹ᵃ¹).
import { EXECUTED_SCOPE_NOTE, shouldShowExecutedScopeNote, executedTableCapNote } from '../../src/lib/executedScope';
// 부분체결 줄을 전량 체결과 구분해 표시한다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹).
// ★열을 늘리지 않는다★ 태그는 「구분」 셀 **안**에 붙고, 규약은 이 파일이 이미 쓰는
// 보유 표 출처 뱃지(`styles.originTag`)를 그대로 따른다.
import { executedFillTag, executedQtyText, orderedQtyText, partialFillNote } from '../../src/lib/executedFillTag';
// 체결 한 줄이 «어느 계좌의 것인가» — 잔고 탭의 `holdingOrigin` 과 같은 갈래다(조각 ⓐ-3ᵖ³⁸).
import { executedOrigin, executedOriginNote } from '../../src/lib/executedOrigin';
import { holdingQtyText } from '../../src/lib/holdingQtyText';
import { holdingSideLabel, isShortSide } from '../../src/lib/holdingPositionSide';
import { holdingAmountHeader } from '../../src/lib/holdingAmountHeader';
import { executedQtyWithUnit } from '../../src/lib/executedQtyUnit';
// ★「여기 없다」로 끝나던 골목을 닫는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴)★ 위 표는 실증권사로
// 나간 체결을 구조적으로 못 담고, 그 사실을 꼬리에 적어 둔 것이 전부였다 — 답은
// 「증권사·거래소 앱에서 확인해 주세요」 한 줄뿐이었다. 예약매매 체결은 이 앱이
// **이미 받고 있다**(체결 토스트가 쓰는 `/api/instances/fills/recent`) — 그 자리에서
// 보여 준다. PC 는 앞 회차(`10f4f9e72`)에서 같은 칸을 세웠다.
import {
  INSTANCE_FILLS_EMPTY, INSTANCE_FILLS_LIMIT, INSTANCE_FILLS_SCOPE_NOTE,
  INSTANCE_FILLS_TITLE, instanceFillSideLabel, instanceFillTimeText,
  instanceFillsState, instanceFillsThrownNote, type InstanceFillsState,
} from '../../src/lib/instanceFills';
// ★큰글씨 고객의 줄간격★ 「전략·봇 체결」 칸 세 줄은 fs 11 / lh 16(밑수 1.4545)이라
// 115% 에서 이미 한글 줄상자(1.3) 아래로 떨어졌다 — 줄 높이를 배율만큼 같이 키운다.
// 폭(302px)·줄 수 실측은 `lib/accountFillsBoxLineHeight` 머리주석에 있다.
import { scaledLineHeight } from '../../src/lib/scaledLineHeight';
import { ACCOUNT_FILLS_BOX_LINE_HEIGHTS } from '../../src/lib/accountFillsBoxLineHeight';
import { ACCOUNT_MONTH_CARD_LINE_HEIGHTS } from '../../src/lib/accountMonthCardLineHeight';
import { ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS } from '../../src/lib/accountScopeNoteLineHeight';
import { fillAssetClass } from '../../src/lib/fillAssetClass';
import { fillQtyText, fillPriceText } from '../../src/lib/fillAmountText';
// 체결 토스트가 쓰는 그 한 벌 — 같은 체결을 두 화면이 다르게 부르면 안 된다.
import { fillAccountTag, resolveFillIsMock } from '../../src/lib/fillAccountTag';
import {
  accountFailNote,
  HOLDINGS_ROUTE, EXECUTED_ROUTE, PENDING_ROUTE, PROFIT_ROUTE,
} from '../../src/lib/accountFailNote';
// 아래 EmptyState 의 ★마지막 손잡이★ 가 쓰는 기본 문구 — 손으로 베낀 사본을 걷어냈다.
import { DEFAULT_QUOTE_FAIL_HINT } from '../../src/lib/quoteFailNote';
import { type LifetimeRealized } from '../../src/api/client';
import { brokerLabel } from '../../src/lib/brokerLabel';
import { useTabRefresh } from '../../src/hooks/useTabRefresh';

type Tab = 'balance' | 'executed' | 'pending' | 'profit';
type Load = 'loading' | 'ready' | 'error';

const TAB_LABEL: Record<Tab, string> = {
  balance: '잔고',
  executed: '체결',
  pending: '미체결',
  profit: '수익현황',
};

// ── 백엔드 응답 계약 (app/schemas/schemas.py) ──────────────────────────────
interface HoldingRow {
  stock_code: string; stock_name: string; quantity: number;
  avg_price: number; current_price: number; eval_amount: number;
  profit: number; profit_rate: number;
  /*
    이 보유가 **어느 계좌의 것인가**. 잔고 목록은 계좌 체결 누적(DB)과
    가동중 인스턴스 보유를 합친 것이라, 표시가 없으면 모의 인스턴스 보유와
    실제 돈이 들어간 보유가 구분 없이 나란히 놓인다(같은 종목을 두 인스턴스에서
    들고 있으면 이유 없이 두 줄이 되기도 한다). 백엔드가 v18 부터 함께 준다.
    ★없을 수도 있다★ 구버전 백엔드에 붙은 앱이면 필드가 오지 않는다 — 그때는
    **아무 주장도 하지 않는다**(뱃지를 안 그린다). 모르는 것을 '실계좌'로 그리면
    그게 §178 위반이다.
  */
  source?: string; instance_id?: number | null;
  instance_name?: string | null; is_mock?: boolean | null;
  /*
    이 보유의 **자산군** — 수량 칸의 단위(주·개·계약)가 여기서 갈린다
    (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴). 인스턴스 갈래에만 실린다. DB 장부(`Holding`)에는
    컬럼이 없어 `null` 로 오고, 그 줄에는 **단위를 안 붙인다**(§178 — 「주」로
    단정하면 코인 보유에 「주」가 붙던 그 거짓이 그대로다).
  */
  asset_class?: string | null;
  /*
    이 보유의 **진입 방향** — `'long'` | `'short'` | `null`(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹).
    선물옵션은 **매도로도 신규 진입**하므로, 방향을 안 적으면 숏이 롱과 똑같이 생긴다.
    ★없을 수도 있다★ 주식·코인 현물에는 방향이라는 개념이 없고 DB 누적 장부에도
    컬럼이 0개다. 구버전 백엔드면 필드 자체가 오지 않는다 — 그 줄은 고치기 전 그대로다.
  */
  position_side?: string | null;
}

/** 보유 한 줄의 출처 뱃지 — 모르면 null(아무 말도 하지 않는다). */
function holdingOrigin(row: HoldingRow): { text: string; live: boolean } | null {
  if (row.source === 'instance') {
    const who = row.instance_name ? ` · ${row.instance_name}` : '';
    if (row.is_mock === true) return { text: `모의${who}`, live: false };
    if (row.is_mock === false) return { text: `실계좌${who}`, live: true };
    return { text: `인스턴스${who}`, live: false };
  }
  // 계좌 체결 누적 — 어느 인스턴스의 체결인지 기록이 없어 실계좌라고 단정하지 않는다.
  if (row.source === 'account') return { text: '계좌 체결 누적', live: false };
  return null;
}
interface ExecutedRow {
  order_number: string; stock_code: string; stock_name: string; order_type: string;
  executed_price: number | null; executed_quantity: number; status: string;
  created_at: string; executed_at: string | null;
  // 서버가 아는 줄에만 실린다(`schemas.ExecutedOrder.asset_class` — `_asset_class_or_none`).
  // DB 장부 줄은 자산군 컬럼이 없어 `null` 로 온다 — 그런 줄엔 단위를 안 붙인다(§178).
  asset_class?: string | null;
  /*
    이 체결이 **어느 계좌의 것인가**(조각 ⓐ-3ᵖ³⁸). 체결 표는 DB 장부와 가동 중
    인스턴스의 broker 장부를 **합친 것**이라, 표시가 없으면 모의 인스턴스가 낸 체결과
    실제 돈이 나간 체결이 구분 없이 나란히 놓인다. 바로 옆 잔고 탭은 v18 부터
    같은 넷을 이미 받고 있었다(위 `HoldingRow`).
    ★없을 수도 있다★ 구버전 백엔드면 안 온다 — 그때는 **아무 주장도 하지 않는다**
    (`executedOrigin` 이 `null` 을 낸다).
  */
  source?: string | null; instance_id?: number | null;
  instance_name?: string | null; is_mock?: boolean | null;
}
interface PendingRow {
  order_number: string; stock_code: string; stock_name: string; order_type: string;
  order_price: number; order_quantity: number; executed_quantity: number;
  status: string; created_at: string;
}
interface ProfitRow {
  date: string; profit: number; profit_rate: number; cumulative: number;
  // 그 날 달러 실현손익을 원화로 환산했을 때만 채워진다(환산이 없으면 null).
  fx_usd_krw?: number | null;
  // 그 **창 전체**(최근 N일)·**이번달** 합계에 섞인 ★증권사가 체결을 아직 확인해
  // 주지 않은 청산★ 의 사실을 적은 문장 — ★서버가 짓는다★(화면이 짓지 않는다).
  // ★창의 모든 레코드에 같은 값이 실린다★ 이 응답은 평면 배열이라 창 수준의 칸을
  // 둘 봉투가 없다. ★구버전 백엔드는 둘 다 안 준다★ 그때 두 줄은 0픽셀이다(§178).
  window_unconfirmed_notice?: string | null;
  month_unconfirmed_notice?: string | null;
}

// ★거절 사유를 버리지 않는다★ `e` 는 `Promise.allSettled` 가 준 `.reason` 그대로다.
// 여태 이 자리가 없어서 사유가 손안에 있는 채로 버려졌고, 네 탭 모두 무슨 일이
// 일어났든 "백엔드 연결을 확인해 주세요." 한 마디만 냈다(`src/lib/accountFailNote.ts`).
interface Async<T> { s: Load; d: T[]; e?: unknown }
const initial = <T,>(): Async<T> => ({ s: 'loading', d: [] });

export default function AccountScreen() {
  const { fontScale } = useWindowDimensions();
  // ★「전략·봇 체결」 칸 세 줄의 줄 높이★ 세 자리 다 fs 11 / lh 16 이라 값은 같지만
  //   **자리마다 따로** 든다 — 한 자리의 값이 바뀔 때 나머지가 끌려가지 않게 한다.
  //   폭(302px)·줄 수 실측과 «왜 이 줄이 안 읽히면 돈이 나가는가» 는
  //   `lib/accountFillsBoxLineHeight` 머리주석에 있다.
  const fillsMutedLH = {
    lineHeight: scaledLineHeight(ACCOUNT_FILLS_BOX_LINE_HEIGHTS.fillsMuted, fontScale),
  };
  const fillsWarnLH = {
    lineHeight: scaledLineHeight(ACCOUNT_FILLS_BOX_LINE_HEIGHTS.fillsWarn, fontScale),
  };
  const fillsScopeLH = {
    lineHeight: scaledLineHeight(ACCOUNT_FILLS_BOX_LINE_HEIGHTS.fillsScope, fontScale),
  };
  // ★「수익현황」 탭 손익 카드 두 줄의 줄 높이★ 둘 다 fs 11 / lh 16 이라 값은 같지만
  //   **자리마다 따로** 든다. 폭(302px · 336 − `monthCard` padding 16×2)·갈래별 줄 수
  //   실측과 «왜 이 줄이 안 읽히면 숫자를 잘못 읽는가» 는
  //   `lib/accountMonthCardLineHeight` 머리주석에 있다. 위 `fillsBox` 한 벌과 수가
  //   같지만 **셈이 다르다** — 합치지 않는다.
  const monthMissingLH = {
    lineHeight: scaledLineHeight(ACCOUNT_MONTH_CARD_LINE_HEIGHTS.monthMissing, fontScale),
  };
  const monthRangeLH = {
    lineHeight: scaledLineHeight(ACCOUNT_MONTH_CARD_LINE_HEIGHTS.monthRange, fontScale),
  };
  // ★표·숫자 «밖»에서 그 범위를 말하는 줄의 줄 높이★ 값은 둘 다 fs 11 / lh 16 이지만
  //   **폭이 갈린다** — 보유·체결·미체결 탭은 `tableWrap`(320px), 수익현황 탭은 인라인
  //   상자(328px)다. 폭이 곧 줄 수의 근거라 자리마다 따로 든다. 갈래별 줄 수 실측과
  //   «왜 이 줄이 안 읽히면 표를 전부로 읽는가» 는
  //   `lib/accountScopeNoteLineHeight` 머리주석에 있다.
  const tableScopeNoteLH = {
    lineHeight: scaledLineHeight(ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS.tableScopeNote, fontScale),
  };
  const profitScopeNoteLH = {
    lineHeight: scaledLineHeight(ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS.profitScopeNote, fontScale),
  };
  const { activeInstance, instances, loading: instLoading, error: instError } = useInstances();
  // ★「계좌를 연결하면」을 «이미 연결한 고객»에게 말하지 않는다(2026-09-17 실측)★
  //   종전에는 고정 문자열이라 연결 여부와 무관하게 늘 그렇게 말했다.
  //   판정과 문장은 `lib/holdingsEmptyHint` 한 벌이고, **모를 때는 아무 말도
  //   안 붙인다**(목록을 못 읽은 회를 고객 잘못으로 돌리지 않는다).
  const holdingsHint = holdingsEmptyHint({
    loading: instLoading,
    error: instError,
    count: instances.length,
  });
  const [tab, setTab] = useState<Tab>('balance');
  const [refreshing, setRefreshing] = useState(false);

  const [holdings, setHoldings] = useState<Async<HoldingRow>>(initial);
  // 보유 응답의 헤더 — `X-Holdings-Unreachable` 하나를 읽으려고 둔다.
  // 못 받은 회는 `null` 이고 그때 화면은 아무 말도 안 한다(§178).
  const [holdingsHeaders, setHoldingsHeaders] = useState<Headers | null>(null);
  const [executed, setExecuted] = useState<Async<ExecutedRow>>(initial);
  // 체결 응답의 헤더 — `X-Executed-Unreachable` 하나를 읽으려고 둔다.
  // 못 받은 회는 `null` 이고 그때 화면은 아무 말도 안 한다(§178).
  const [executedHeaders, setExecutedHeaders] = useState<Headers | null>(null);
  const [pending, setPending] = useState<Async<PendingRow>>(initial);
  const [profit, setProfit] = useState<Async<ProfitRow>>(initial);
  // 전 기간 누적 실현손익 — 창(최근 N일) 밖의 과거까지 더한 값. 못 받으면 `null` 이고
  // 그러면 카드가 아예 안 그려진다(구버전 백엔드는 이 경로가 404 다).
  const [lifetime, setLifetime] = useState<LifetimeRealized | null>(null);
  // ★못 물어본 회를 「없다」로 말하지 않으려고 사유까지 쥔다(조각 `ᵈʳᵛ-h⁴ᵐ¹ˡᶠ`)★
  // 종전에는 실패해도 `null` 뿐이라 카드가 조용히 사라졌다 — PC 와 같은 갈래다.
  const [lifetimeErr, setLifetimeErr] = useState<unknown>(null);
  // 예약매매 체결 — 위 「체결」 표와 **다른 장부**라 따로 담는다. 못 받으면
  // `unknown` 이고 사유를 쥔다(「체결이 없다」와 절대 뭉치지 않는다·§178).
  const [instFills, setInstFills] = useState<InstanceFillsState>({ kind: 'idle' });

  // «지금 화면에 서 있는 목록» 에 대해서만 말한다 — 읽는 중이거나 터진 회의
  // 지난 헤더로 「몇 개를 못 불렀다」고 하면 지난번 사정을 지금 일로 말하게 된다.
  const holdingsHeadersReady = holdings.s === 'ready' ? holdingsHeaders : null;
  const holdingsCoverage = holdingsCoverageNote(holdingsHeadersReady, holdings.d.length);
  const executedHeadersReady = executed.s === 'ready' ? executedHeaders : null;
  const executedCoverage = executedCoverageNote(executedHeadersReady, executed.d.length);

  const load = useCallback(async () => {
    setHoldings((p) => ({ ...p, s: 'loading' }));
    setExecuted((p) => ({ ...p, s: 'loading' }));
    setPending((p) => ({ ...p, s: 'loading' }));
    setProfit((p) => ({ ...p, s: 'loading' }));
    setInstFills({ kind: 'loading' });

    const [h, e, pg, pr, lf, rf] = await Promise.allSettled([
      api.getHoldings(),
      api.getExecuted(),
      api.getPending(),
      // ★창 길이를 '이번달 1일 ~ 오늘' 로 맞춰 요청한다★ 30 고정이던 동안은 31일인
      // 달의 말일에 그 달 1일이 창 밖으로 밀려 '이번달 실현손익' 을 아예 낼 수 없었다.
      // 최소 30 은 지키므로 위 칸('최근 N일')이 좁아지지 않는다. PC 와 같은 산식이다.
      api.getProfit(daysToCoverMonth(kstTodayIso())),
      // ★창 밖의 과거★ 위 창은 길어야 이번달치다. 1년 전에 청산하고 최근 한 달을 쉰
      // 고객에게 창 안의 합계만 보여주면 그 고객의 성과가 화면에서 사라진다.
      api.getLifetimeRealized(),
      // ★같은 새로고침에 딸려 간다★ 이 화면은 폴링을 하지 않는다(당겨서 새로고침
      // 한 번에 네 라우트를 함께 묻는 그 자리다) — 「체결」 탭에서만 따로 폴링을
      // 걸면 저사양 기기에서 이 화면만 배터리를 더 쓴다. `since` 는 주지 않는다:
      // 토스트는 «새 체결»만 필요해 `since` 를 쓰지만, 이 칸은 **최근 목록**이다.
      // ★이 칸만 봇 청산을 함께 받는다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴)★ 체결 배너
      // (`src/ui/FillToast.tsx`)는 종전 그대로다 — 봇이 청산할 때마다 배너가
      // 뜨는 것은 이 조각이 정할 일이 아니다. PC 와 같은 가름이다.
      api.getRecentFills(undefined, INSTANCE_FILLS_LIMIT, { includeBot: true }),
    ]);

    setHoldings(h.status === 'fulfilled' ? { s: 'ready', d: (h.value.data as HoldingRow[]) ?? [] } : { s: 'error', d: [], e: h.reason });
    // 통째로 실패한 회에는 지난 헤더를 들고 있지 않는다 — 낡은 수를 말하지 않는다.
    setHoldingsHeaders(h.status === 'fulfilled' ? (h.value.headers ?? null) : null);
    setExecuted(e.status === 'fulfilled' ? { s: 'ready', d: (e.value.data as ExecutedRow[]) ?? [] } : { s: 'error', d: [], e: e.reason });
    // 통째로 실패한 회에는 지난 헤더를 들고 있지 않는다 — 낡은 수를 말하지 않는다.
    setExecutedHeaders(e.status === 'fulfilled' ? (e.value.headers ?? null) : null);
    setPending(pg.status === 'fulfilled' ? { s: 'ready', d: (pg.value.data as PendingRow[]) ?? [] } : { s: 'error', d: [], e: pg.reason });
    setProfit(pr.status === 'fulfilled' ? { s: 'ready', d: (pr.value.data as ProfitRow[]) ?? [] } : { s: 'error', d: [], e: pr.reason });
    // ★실패를 0 으로 채우지 않는다★ 값은 여전히 `null` 이다(§178).
    // ★다만 «못 물어봤다» 와 «청산이 없다» 를 가른다★ 사유를 같이 쥐면
    // `lifetimeCardView` 가 404(구버전 백엔드)만 `absent` 로 접고, 나머지 실패는
    // `failed` 로 내서 카드가 그 사실을 말한다 — 조용히 사라지지 않는다.
    setLifetime(lf.status === 'fulfilled' ? ((lf.value.data as LifetimeRealized) ?? null) : null);
    setLifetimeErr(lf.status === 'fulfilled' ? null : lf.reason);
    // ★던져진 예외(401·5xx·타임아웃)는 「체결이 없다」가 아니다★ 사유를 쥐고
    // 노란 글씨로 말한다. 응답을 받았으면 0건이어도 `list` 다(물어본 회다).
    // ★사유를 손수 짓지 않는다(2026-09-20 조각 ᵈʳᵛ-c)★ 여기서 `error: <message>` 로
    // 지어 넘기면 `client.ts` 가 던진 `API Error: 500 — …` 나 영어
    // `Network request failed` 가 **괄호에 그대로** 고객 화면에 실린다.
    // PC 가 먼저 닫은 자리와 같은 한 벌을 쓴다(`instanceFillsThrownNote`).
    setInstFills(rf.status === 'fulfilled'
      ? instanceFillsState(rf.value.data)
      : { kind: 'unknown', note: instanceFillsThrownNote(rf.reason) });
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };
  /* ★상단줄 [새로고침] 도 이 함수를 부른다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²★ 종전에는 헤더의 그
     아이콘이 다섯 탭 전부에서 죽어 있었다(`onRefresh` 를 넘기는 호출부가 0곳). 새 조회를
     짓지 않고 **이 화면이 이미 가진** 당겨서-새로고침을 그대로 건다 — 그래서 헤더로
     눌러도 아래 `RefreshControl` 의 동그라미가 그대로 돈다. */
  useTabRefresh(onRefresh);

  const totalProfit = profit.d.reduce((s, p) => s + (p.profit || 0), 0);
  // 환산이 실제로 일어난 날이 있을 때만 적용 환율을 밝힌다(§178) — 데스크톱 수익차트와 같은 규칙.
  const profitFx = pickFxNote(profit.d);
  // 집계 구간 한 줄 — 데스크톱 `realized.windowNote` 와 같은 산식이다.
  const profitCoverageNote = coverageRangeText(realizedCoverageRange(profit.d));
  // 창 합계에 섞인 «연습으로 낸 돈» 한 줄 — PC `realized.windowPaperNote` 와 같은 한 벌.
  const profitWindowPaperNote = windowPaperNote(profit.d);
  // 이번달(그 달 1일 ~ 집계 끝) 실현손익 — 데스크톱 `realized.month` 와 같은 산식이다.
  // ★받은 날짜로 판정한다★ 요청한 창 길이를 믿지 않는다(구버전 백엔드·집계 지연).
  const monthRealized = monthToDateRealized(profit.d, kstTodayIso());
  // 창 합계가 ⟪확정된 수인가⟫ 한 줄 — PC `realized.windowUnconfirmedNote` 와 같은 한 벌.
  // ★합계에서 빼지 않는다 — 갈라 적을 뿐이다★ 홈 카드는 오늘 칸에 이미 ⚠ 를 세운다.
  const profitWindowUnconfirmedNote = windowUnconfirmedNote(profit.d);
  // 이 달 합계가 ⟪확정된 수인가⟫ 한 줄 — PC `realized.monthUnconfirmedNote` 와 같은 한 벌.
  const profitMonthUnconfirmedNote = monthUnconfirmedNote(profit.d, kstTodayIso());
  // 이 달 합계에 섞인 «연습으로 낸 돈» 한 줄 — PC `realized.monthPaperNote` 와 같은 한 벌.
  const profitMonthPaperNote = monthPaperNote(profit.d, kstTodayIso());
  // 전 기간 누적 실현손익 카드 — 판정은 데스크톱 사본(`lifetimeRealizedCard.ts`)이 한다.
  const lifetimeCard = lifetimeCardView(lifetime, lifetimeErr);
  // ★창이 비어도 이 카드는 그린다★ 아래 '집계된 손익이 없습니다' 는 **창 안**에
  // 청산이 없다는 뜻인데, 그 자리에서 끊으면 창 밖에서 청산한 고객에게 거짓이 된다.
  const lifetimeNode = lifetimeCard.state === 'absent' ? null : (
    <View style={styles.monthCard}>
      <Text style={styles.monthLabel}>전 기간 누적 실현손익</Text>
      {lifetimeCard.state === 'empty' ? (
        <Text style={[styles.monthMissing, monthMissingLH]}>{lifetimeCard.note}</Text>
      ) : lifetimeCard.state === 'failed' ? (
        /* ★숫자를 그리지 않는다(§178)★ 못 물어본 회라 0원도 지어낸 값이다.
           당겨서 새로고침하면 다시 묻는다 — 그 손잡이는 이 화면이 이미 쥐고 있다. */
        <Text style={[styles.monthMissing, monthMissingLH]}>{lifetimeCard.note}</Text>
      ) : (
        <>
          <Text style={[
            styles.monthValue,
            { color: lifetimeCard.amount >= 0 ? Colors.profit : Colors.loss },
          ]}>
            {lifetimeCard.amount >= 0 ? '+' : ''}
            {Math.round(lifetimeCard.amount).toLocaleString()}원
          </Text>
          <Text style={[styles.monthRange, monthRangeLH]}>{lifetimeCard.note}</Text>
        </>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      {/* 4 탭 */}
      <View style={styles.tabBar}>
        {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
          <TouchableOpacity
            key={t}
            style={[styles.tab, tab === t && styles.tabActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {TAB_LABEL[t]}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        {activeInstance && (
          <View style={styles.activeBanner}>
            <View style={styles.activeAccent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.activeName}>{activeInstance.name}</Text>
              <Text style={styles.activeMeta}>{brokerLabel(activeInstance.broker_type)}</Text>
            </View>
            {activeInstance.is_mock && <Badge label="모의" tone="warn" size="sm" />}
            <Badge label="연결됨" tone="success" size="sm" dot style={{ marginLeft: Spacing.sm }} />
          </View>
        )}

        {/* ── 잔고 ─────────────────────────────────────── */}
        {tab === 'balance' && (
          <View style={styles.tableWrap}>
            <Card padding={false}>
              <View style={styles.tableHead}>
                <Text style={[styles.headCell, { flex: 1.8 }]}>종목명</Text>
                <Text style={[styles.headCell, { flex: 1, textAlign: 'right' }]}>수익률(%)</Text>
                <Text style={[styles.headCell, { flex: 1.4, textAlign: 'right' }]}>평가손익</Text>
                {/* ★숏이 섞인 표에서는 「매입총액」이 거짓이다(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹ᶜ²)★
                    선물옵션은 매도로도 신규 진입한다 — 산 적이 없는 줄에 매입총액을
                    적으면 그 돈을 냈다고 말하는 셈이다. 수는 한 자도 안 바뀐다.
                    숏이 없는 표(국내·해외주식·코인)는 글자까지 종전 그대로다. */}
                <Text style={[styles.headCell, { flex: 1.4, textAlign: 'right' }]}>{holdingAmountHeader(holdings.d)}</Text>
              </View>
              <AsyncBody
                state={holdings.s}
                empty={holdings.d.length === 0}
                onRetry={load}
                errorNote={accountFailNote(HOLDINGS_ROUTE, holdings.e)}
                emptyIcon="wallet-outline"
                emptyTitle={holdingsCoverage ? '불러온 보유 종목이 없습니다' : '보유 종목이 없습니다'}
                emptyHint={(suppressEmptyHint(holdingsHeadersReady) ? null : holdingsHint) ?? undefined}
                errorTitle="잔고를 불러오지 못했습니다"
              >
                {holdings.d.map((row, i) => {
                  const totalBuy = row.avg_price * row.quantity;
                  const origin = holdingOrigin(row);
                  // 서버가 방향을 말한 줄에만 붙는다 — 모르면 null 이라 고치기 전 그대로다.
                  const sideText = holdingSideLabel(row.position_side);
                  return (
                    <View key={`${row.stock_code}-${row.instance_id ?? 'acc'}-${i}`} style={[styles.dataRow, i === holdings.d.length - 1 && styles.dataRowLast]}>
                      <View style={{ flex: 1.8 }}>
                        <Text style={styles.cellName}>{row.stock_name || row.stock_code}</Text>
                        {/* ★소수 수량을 0 으로 지우지 않고, 단위는 아는 줄에만 붙인다
                            (조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹‴)★ 종전 `{row.quantity}주` 는 단위가
                            하드코딩이었고, 그 앞에서 라우트가 0.5 BTC 를 `int()` 로 깎아
                            **줄 자체를 버리고** 있었다. 정수 국내주식 줄은 글자 한 자도
                            안 바뀐다. 수를 못 읽으면 줄을 그리지 않는다. */}
                        {holdingQtyText(row) ? (
                          <Text style={styles.cellSub}>{holdingQtyText(row)}</Text>
                        ) : null}
                        {/* ★매도 진입(숏)을 롱처럼 세우지 않는다(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹)★
                            선물옵션 보유는 종전에 계좌 화면에서 통째로 버려지고 있었다.
                            살려내면서 방향을 함께 적는다 — 없으면 안 그린다(§178). */}
                        {!!sideText && (
                          <Text
                            style={[styles.originTag, isShortSide(row.position_side) && styles.sideTagShort]}
                            numberOfLines={1}
                          >
                            {sideText}
                          </Text>
                        )}
                        {/* 실제 돈이 들어간 보유인지 한눈에 — 없으면 그리지 않는다 */}
                        {!!origin && (
                          <Text
                            style={[styles.originTag, origin.live && styles.originTagLive]}
                            numberOfLines={1}
                          >
                            {origin.text}
                          </Text>
                        )}
                      </View>
                      <Text style={[styles.cellNum, { flex: 1, color: row.profit_rate >= 0 ? Colors.profit : Colors.loss }]}>
                        {row.profit_rate >= 0 ? '+' : ''}{row.profit_rate.toFixed(2)}%
                      </Text>
                      <Text style={[styles.cellNum, { flex: 1.4, color: row.profit >= 0 ? Colors.profit : Colors.loss }]}>
                        {row.profit >= 0 ? '+' : ''}{Math.round(row.profit).toLocaleString()}
                      </Text>
                      <Text style={[styles.cellNum, { flex: 1.4 }]}>
                        {Math.round(totalBuy).toLocaleString()}
                      </Text>
                    </View>
                  );
                })}
              </AsyncBody>
            </Card>
            {/* ★표가 «전부인가» 를 말한다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ)★ 서버는 가동 중인
                인스턴스마다 보유를 물어 합치는데, 못 물은 계좌는 그냥 빼고 보낸다. 줄이
                있을 때는 「이게 전부」로, 없을 때는 「보유가 없다」로 읽힌다 — 둘 다 거짓이다.
                문장·판정은 `lib/holdingsCoverage` 한 벌이고, 헤더가 없는 회에는 0픽셀이다. */}
            {holdingsCoverage ? (
              <Text style={[styles.scopeNote, tableScopeNoteLH]}>{holdingsCoverage}</Text>
            ) : null}
          </View>
        )}

        {/* ── 체결 ─────────────────────────────────────── */}
        {tab === 'executed' && (
          <View style={styles.tableWrap}>
            <Card padding={false}>
              <View style={styles.tableHead}>
                <Text style={[styles.headCell, { flex: 1 }]}>주문번호</Text>
                {/* ★수량 열을 넓히고 그만큼 종목명에서 가져온다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹′)★
                    합(5.3)은 그대로라 구분·가격 열은 **한 픽셀도 안 움직인다.**
                    폭 근거는 `_measure_account_qtycol.cjs` 실측이다. */}
                <Text style={[styles.headCell, { flex: 1.3 }]}>종목명</Text>
                <Text style={[styles.headCell, { flex: 0.8 }]}>구분</Text>
                <Text style={[styles.headCell, { flex: 1, textAlign: 'right' }]}>수량</Text>
                <Text style={[styles.headCell, { flex: 1.2, textAlign: 'right' }]}>가격</Text>
              </View>
              <AsyncBody
                state={executed.s}
                empty={executed.d.length === 0}
                onRetry={load}
                errorNote={accountFailNote(EXECUTED_ROUTE, executed.e)}
                emptyIcon="receipt-outline"
                emptyTitle={executedCoverage ? '불러온 체결 내역이 없습니다' : '체결 내역이 없습니다'}
                emptyHint={(suppressExecutedScopeHint(executedHeadersReady) ? null : EXECUTED_SCOPE_NOTE) ?? undefined}
                errorTitle="체결 내역을 불러오지 못했습니다"
              >
                {executed.d.map((e, i) => (
                  <View key={`${e.order_number}-${i}`} style={[styles.dataRow, i === executed.d.length - 1 && styles.dataRowLast]}>
                    <Text style={[styles.cellSub, { flex: 1 }]}>{e.order_number}</Text>
                    <View style={{ flex: 1.3 }}>
                      <Text style={styles.cellName} numberOfLines={1}>{e.stock_name || e.stock_code}</Text>
                      {/* ★이 체결에 실제 돈이 나갔는지 한눈에(조각 ⓐ-3ᵖ³⁸)★ 자리·글자·색은
                          잔고 탭의 출처 뱃지 그대로다. 서버가 출처를 안 준 줄에는
                          **아무것도 그리지 않는다** — 없음은 '실계좌' 가 아니라 '모른다' 이고,
                          그 뜻은 표 아래 한 줄이 말한다(§178). */}
                      {executedOrigin(e) ? (
                        <Text
                          style={[styles.originTag, executedOrigin(e)!.live && styles.originTagLive]}
                          numberOfLines={1}
                          accessibilityLabel={executedOrigin(e)!.note ?? undefined}
                        >
                          {executedOrigin(e)!.text}
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ flex: 0.8 }}>
                      <Badge label={e.order_type} tone={e.order_type === '매수' ? 'brand' : 'loss'} size="sm" />
                      {/* ★일부만 체결된 줄임을 말한다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹)★ 수량 칸은 실제
                          체결 수량이라 거짓은 아니지만, 표시가 없으면 고객은 그 주문이
                          **전량 체결됐다고 읽는다.** `status` 가 없으면 아무것도 안 붙는다 —
                          모르는 것을 '전량' 이라고 하지 않는다(§178). */}
                      {executedFillTag(e.status) ? (
                        <Text style={[styles.originTag, styles.partialTag]}>{executedFillTag(e.status)}</Text>
                      ) : null}
                    </View>
                    {/* ★얼마를 주문했는지 함께 말한다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³)★ 「부분」만
                        붙어 있으면 3주 주문이 3주 체결된 것과 10주 주문이 3주만 체결된
                        것이 똑같아 보인다. 차이가 곧 **안 나간 수량**이다.
                        ★열 폭은 그대로다★ 「부분」 태그와 같은 규약 — 붙는 줄만 높이가 는다.
                        주문 수량이 안 온 줄(구버전 서버·소수 수량)은 고치기 전과 같다. */}
                    <View style={{ flex: 1 }}>
                      {/* ★소수 수량을 0 으로 지우지 않는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ)★ 생값을
                          찍던 자리다 — 백엔드가 `int()` 로 깎아 보내 코인 0.5 체결이
                          「0」 이었다. 정수 줄은 글자 한 자도 안 바뀐다.
                          ★단위는 서버가 말한 줄에만 붙인다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³ᵃ¹′)★
                          같은 앱의 「최근 체결」(`app/mock-trading.tsx:564`)·「보유종목」이
                          쓰는 그 한 벌(`executedQtyWithUnit`)을 **그대로** 부른다 —
                          갈라지면 같은 코인이 한 화면에서 「개」, 다른 화면에서 「주」가 된다.
                          `asset_class` 가 없는 줄(구버전 서버·DB 장부)은 고치기 전과
                          한 글자도 다르지 않다(모르는 것에 「주」를 지어내지 않는다·§178). */}
                      <Text style={[styles.cellNum, { textAlign: 'right' }]}>
                        {executedQtyWithUnit(executedQtyText(e.executed_quantity), e.asset_class)}
                      </Text>
                      {orderedQtyText(e) ? (
                        <Text style={[styles.cellSub, { textAlign: 'right' }]}>
                          {executedQtyWithUnit(orderedQtyText(e) as string, e.asset_class)}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[styles.cellNum, { flex: 1.2, textAlign: 'right' }]}>
                      {(e.executed_price ?? 0).toLocaleString()}
                    </Text>
                  </View>
                ))}
              </AsyncBody>
            </Card>
            {/* ★줄이 있을 때도 재 본 장부를 말한다(조각 ㋿¹⁹⁵ᵈ¹ᵃ)★
                0건일 때는 위 `emptyHint` 가 같은 문장을 낸다. 여기는 **줄이 있을 때**다 —
                체결 몇 건이 떠 있으면 고객은 '내 체결은 다 여기 있다' 로 읽는데, 실계좌로
                바로 나간 주문의 체결은 이 장부에 오지 않는다. 자리·규칙은 아래 미체결 탭과
                같다 — 카드 아래 `styles.scopeNote`, 늘 보임. */}
            {/* ★표가 «전부인가» 를 먼저 말한다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ³)★ 아래 고지들은 전부
                「이 장부가 담는 범위」 이야기인데, 이 줄만 「그 범위조차 못 물었다」다 —
                사유가 다르니 맨 위에 선다. 헤더가 없는 회에는 0픽셀이다. */}
            {executedCoverage ? (
              <Text style={[styles.scopeNote, tableScopeNoteLH]}>{executedCoverage}</Text>
            ) : null}
            {/* 태그가 실제로 붙은 줄이 있을 때만 뜻을 설명한다. 두 글자만으로는 안 통하고,
                부분체결이 없는 화면에 설명만 서 있으면 그것대로 헷갈린다. */}
            {partialFillNote(executed.d) ? (
              <Text style={[styles.scopeNote, tableScopeNoteLH]}>{partialFillNote(executed.d)}</Text>
            ) : null}
            {/* 뱃지가 실제로 붙은 줄과 안 붙은 줄이 **둘 다** 있을 때만 그 뜻을 적는다. */}
            {executedOriginNote(executed.d) ? (
              <Text style={[styles.scopeNote, tableScopeNoteLH]}>{executedOriginNote(executed.d)}</Text>
            ) : null}
            {/* ★손에 든 것이 전부라고 말하지 않는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′¹ᵃ¹)★ 이 표는 받은 줄을
                전부 그리지만, 서버가 최신 50건에서 자르고(`account.py:33` `EXECUTED_LIMIT`)
                라우트에 파라미터가 없어 더 달라고 물을 수도 없다. 50줄을 다 보고 있는
                고객은 그 아래가 없는 것인지 잘린 것인지 알 방법이 0개였다.
                문장은 모의투자 표·홈 요약 카드가 쓰는 그것 그대로다(새 글자 0자). */}
            {executedTableCapNote(executed.s === 'ready', executed.d.length) ? (
              <Text style={[styles.scopeNote, tableScopeNoteLH]}>{executedTableCapNote(executed.s === 'ready', executed.d.length)}</Text>
            ) : null}
            {shouldShowExecutedScopeNote(executed.s === 'ready', executed.d.length > 0) ? (
              <Text style={[styles.scopeNote, tableScopeNoteLH]}>{EXECUTED_SCOPE_NOTE}</Text>
            ) : null}
            {/* ★조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴★ 위 고지들은 전부 「여기엔 없다」로 끝난다 —
                그 **바로 아래**에서 예약매매가 낸 체결을 실제로 보여 준다.
                위 표는 한 줄도 안 건드렸다(읽기 전용 칸을 더했을 뿐이다). */}
            {instFills.kind === 'idle' ? null : (
              <View style={styles.fillsBox}>
                <View style={styles.fillsHead}>
                  <Text style={styles.fillsTitle}>{INSTANCE_FILLS_TITLE}</Text>
                  {instFills.kind === 'list' ? (
                    <Text style={styles.fillsCount}>{instFills.rows.length}건</Text>
                  ) : null}
                </View>
                {instFills.kind === 'loading' ? (
                  <Text style={[styles.fillsMuted, fillsMutedLH]}>조회 중…</Text>
                ) : null}
                {/* 못 물어본 회 — 「없다」로 읽히면 고객이 한 번 더 낸다(§178). */}
                {instFills.kind === 'unknown' ? (
                  <Text style={[styles.fillsWarn, fillsWarnLH]}>{instFills.note}</Text>
                ) : null}
                {instFills.kind === 'list' && instFills.rows.length === 0 ? (
                  <Text style={[styles.fillsMuted, fillsMutedLH]}>{INSTANCE_FILLS_EMPTY}</Text>
                ) : null}
                {instFills.kind === 'list' && instFills.rows.length > 0
                  ? instFills.rows.map((row) => {
                    // ★단위·통화는 예약매매 화면과 같은 한 벌이다★ 다만 그 한 벌
                    //   (`scheduledQtyText`·`scheduledPriceText`)은 자산군을 모르면
                    //   「개」·「원」을 **기본값으로 붙인다** — 예약매매엔 자산군이 늘
                    //   있어서다. 체결은 모르는 줄이 실제로 오므로 `fillQtyText`·
                    //   `fillPriceText` 로 가른다(모르면 수만 적는다 · PC 와 같은 벌).
                    const ac = fillAssetClass(row.asset_class, row.symbol);
                    const side = instanceFillSideLabel(row.side);
                    // 「돈이 실제로 나갔는가」 — 모르면 뱃지를 안 단다(`fillAccountTag`).
                    const tag = fillAccountTag(
                      resolveFillIsMock(row.is_mock, row.instance_id, instances),
                    );
                    return (
                      <View key={row.fill_id} style={styles.fillRow}>
                        <View style={{ flex: 1.6 }}>
                          <Text style={styles.cellName} numberOfLines={1}>
                            {row.symbol_name || row.symbol}
                          </Text>
                          <Text style={styles.cellSub} numberOfLines={1}>
                            {[instanceFillTimeText(row.ts), row.instance_name]
                              .filter(Boolean).join(' · ')}
                          </Text>
                          {tag.label ? (
                            <Text
                              style={[styles.originTag, tag.live && styles.originTagLive]}
                              accessibilityLabel={tag.note ?? undefined}
                            >
                              {tag.label}
                            </Text>
                          ) : null}
                        </View>
                        <Text
                          style={[
                            styles.fillSide,
                            { color: side === '매도' ? Colors.loss : Colors.profit },
                          ]}
                        >
                          {side}
                        </Text>
                        <View style={{ flex: 1.4 }}>
                          <Text style={[styles.cellNum, { textAlign: 'right' }]}>
                            {fillQtyText(row.qty, ac)}
                          </Text>
                          <Text style={[styles.cellSub, { textAlign: 'right' }]}>
                            {fillPriceText(row.price, ac)}
                          </Text>
                        </View>
                      </View>
                    );
                  })
                  : null}
                {/* 0건이든 아니든 **늘** 선다 — 없는 줄을 「안 나갔다」로 읽는 것을
                    막는 문장이다. 못 물어본 회에는 안 선다(범위를 말할 자격이 없다). */}
                {instFills.kind === 'list' ? (
                  <Text style={[styles.fillsScope, fillsScopeLH]}>{INSTANCE_FILLS_SCOPE_NOTE}</Text>
                ) : null}
              </View>
            )}
          </View>
        )}

        {/* ── 미체결 ───────────────────────────────────── */}
        {tab === 'pending' && (
          <View style={styles.tableWrap}>
            <Card padding={false}>
              <View style={styles.tableHead}>
                <Text style={[styles.headCell, { flex: 1 }]}>주문번호</Text>
                <Text style={[styles.headCell, { flex: 1.5 }]}>종목명</Text>
                <Text style={[styles.headCell, { flex: 0.8 }]}>구분</Text>
                <Text style={[styles.headCell, { flex: 0.8, textAlign: 'right' }]}>미체결</Text>
                <Text style={[styles.headCell, { flex: 1.2, textAlign: 'right' }]}>주문가</Text>
              </View>
              <AsyncBody
                state={pending.s}
                empty={pending.d.length === 0}
                onRetry={load}
                errorNote={accountFailNote(PENDING_ROUTE, pending.e)}
                emptyIcon="hourglass-outline"
                emptyTitle="미체결 주문이 없습니다"
                emptyHint={PENDING_SCOPE_NOTE}
                errorTitle="미체결 주문을 불러오지 못했습니다"
              >
                {pending.d.map((p, i) => {
                  const remain = p.order_quantity - p.executed_quantity;
                  return (
                    <View key={`${p.order_number}-${i}`} style={[styles.dataRow, i === pending.d.length - 1 && styles.dataRowLast]}>
                      <Text style={[styles.cellSub, { flex: 1 }]}>{p.order_number}</Text>
                      <Text style={[styles.cellName, { flex: 1.5 }]}>{p.stock_name || p.stock_code}</Text>
                      <View style={{ flex: 0.8 }}>
                        <Badge label={p.order_type} tone={p.order_type === '매수' ? 'brand' : 'loss'} size="sm" />
                      </View>
                      <Text style={[styles.cellNum, { flex: 0.8, textAlign: 'right' }]}>{remain}</Text>
                      <Text style={[styles.cellNum, { flex: 1.2, textAlign: 'right' }]}>{p.order_price.toLocaleString()}</Text>
                    </View>
                  );
                })}
              </AsyncBody>
            </Card>
            {/* ★줄이 있을 때도 재 본 장부를 말한다(조각 ㋿¹⁹⁵ᵈ¹)★
                0건일 때는 위 `emptyHint` 가 같은 문장을 낸다. 여기는 **줄이 있을 때**다 —
                미체결 3건이 보여도 이 앱에서 낸 주문은 그중에 없고(그 주문은
                `/api/instances/{id}/order` 로 브로커에 바로 나간다), 표가 차 있으면
                오히려 '다 보고 있다' 로 읽힌다. 자리·규칙은 아래 「수익현황」 탭의
                `REALIZED_SCOPE_NOTE` 와 같다 — 카드 아래 `styles.scopeNote`, 늘 보임. */}
            {shouldShowPendingScopeNote(pending.s === 'ready', pending.d.length > 0) ? (
              <Text style={[styles.scopeNote, tableScopeNoteLH]}>{PENDING_SCOPE_NOTE}</Text>
            ) : null}
          </View>
        )}

        {/* ── 수익현황 ─────────────────────────────────── */}
        {tab === 'profit' && (
          <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg }}>
            {profit.s === 'loading' ? (
              <CenterLoading />
            ) : profit.s === 'error' ? (
              <EmptyState
                icon="cloud-offline-outline"
                title="수익 현황을 불러오지 못했습니다"
                description={accountFailNote(PROFIT_ROUTE, profit.e)}
                actionLabel="다시 시도"
                onAction={load}
                tone="brand"
              />
            ) : profit.d.length === 0 ? (
              <>
                <EmptyState
                  icon="stats-chart-outline"
                  title="집계된 손익이 없습니다"
                  description="예약매매가 청산되면 일별 실현손익이 여기에 표시됩니다."
                />
                {lifetimeNode}
              </>
            ) : (
              <>
                <View style={styles.profitHero}>
                  <Text style={styles.profitHeroLabel}>실현손익 (최근 {profit.d.length}일)</Text>
                  <Text style={[
                    styles.profitHeroValue,
                    { color: totalProfit >= 0 ? Colors.profit : Colors.loss },
                  ]}>
                    {totalProfit >= 0 ? '+' : ''}{Math.round(totalProfit).toLocaleString()}원
                  </Text>
                </View>

                {/* ★어느 날부터 어느 날까지인지 밝힌다★ '최근 N일' 만으로는 증권사
                    명세와 맞춰 볼 수 없고, 서버 집계가 밀리면 창이 통째로 과거인데도
                    '오늘까지' 로 읽힌다. 구간을 모르면 빈 문자열이라 줄 자체가 안 그려진다(§178).
                    PC 수익현황 탭(`PortfolioPanel.tsx`)과 한 글자도 같은 문구다. */}
                {profitCoverageNote ? (
                  <Text style={[styles.scopeNote, profitScopeNoteLH]}>{profitCoverageNote}</Text>
                ) : null}

                {/* ── 이 합계에 섞인 «연습으로 낸 돈» ──────────────────────
                    ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 홈 '오늘의 요약'
                    카드는 이미 오늘 연습분을 밝히는데(`todayPaperNote`) 이 창
                    합계는 안 밝혀서, 같은 앱 안에서 오늘 것만 갈라지고 어제 것은
                    섞인 채였다(§178). 연습분이 없거나 백엔드가 한 날이라도 못
                    갈랐으면 빈 문자열이라 줄 자체가 안 그려진다 — 실계좌만 굴린
                    고객(대다수)의 화면은 예전과 한 글자도 같다. 문구·판정은
                    PC(`realizedProfitSummary.windowPaperNote`)와 같은 한 벌이고
                    `check_qty_text_parity.py` 가 갈라짐을 막는다. */}
                {profitWindowPaperNote ? (
                  <Text style={[styles.scopeNote, profitScopeNoteLH]}>{profitWindowPaperNote}</Text>
                ) : null}

                {/* ── 이 합계가 ⟪확정된 수인가⟫ ────────────────────────────
                    ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 홈 '오늘의 요약'
                    카드는 2026-10-08 부터 오늘 칸에 ⚠ 를 세우는데, 이 창 합계는
                    **같은 창의 같은 행들을 더한 수**인데 0글자였다(§178). 실전
                    엔진은 매도가 **접수(ack)만 된** 회에도 행을 청산으로 닫고
                    `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 적으므로, 진짜 체결가가
                    확인되면 이 합계가 **말없이 바뀐다**.
                    ★0건·구버전 백엔드는 빈 문자열이라 줄 자체가 안 그려진다★
                    문구·판정은 PC(`realizedProfitSummary.windowUnconfirmedNote`)와
                    같은 한 벌이고 `check_qty_text_parity.py` 가 갈라짐을 막는다. */}
                {profitWindowUnconfirmedNote ? (
                  <Text style={[styles.scopeNote, profitScopeNoteLH]}>{profitWindowUnconfirmedNote}</Text>
                ) : null}

                {/* ── 이번달 실현손익 ───────────────────────────────────
                    ★종전에는 이 칸이 없었다★ 창이 30 고정이라 31일인 달의 말일에 그
                    달 1일이 창 밖으로 밀렸고, 하루 빠진 값을 '이번달' 이라 부르는 것이
                    거짓이라 아예 내지 않았다. 이제 화면이 창 길이를 맞춰 요청한다.
                    그래도 **받은 날짜**로 1일을 덮었는지 판정하고(구버전 백엔드·집계
                    지연), 못 덮었으면 숫자 대신 사유를 낸다. PC 수익현황 탭과 같다. */}
                {monthRealized.amount !== null || monthRealized.note ? (
                  <View style={styles.monthCard}>
                    <Text style={styles.monthLabel}>이번달 실현손익</Text>
                    {monthRealized.amount === null ? (
                      <Text style={[styles.monthMissing, monthMissingLH]}>{monthRealized.note}</Text>
                    ) : (
                      <Text style={[
                        styles.monthValue,
                        { color: monthRealized.amount >= 0 ? Colors.profit : Colors.loss },
                      ]}>
                        {monthRealized.amount >= 0 ? '+' : ''}
                        {Math.round(monthRealized.amount).toLocaleString()}원
                      </Text>
                    )}
                    {monthRealized.rangeText ? (
                      <Text style={[styles.monthRange, monthRangeLH]}>{monthRealized.rangeText}</Text>
                    ) : null}
                    {/* ── 이 달 합계에 섞인 «연습으로 낸 돈» ──────────────
                        ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 바로 위 두
                        칸(오늘·최근 N일)은 이미 연습분을 밝히는데 이 가운데 칸만
                        안 밝혀서 한 화면 안에서 앞뒤가 달랐다(§178). 타일이 사유를
                        내는 갈래·연습분 0건·백엔드가 그 달의 한 날이라도 못 가른
                        경우는 빈 문자열이라 줄 자체가 안 그려진다. 문구·판정은
                        PC(`realizedProfitSummary.monthPaperNote`)와 같은 한 벌이고
                        `check_qty_text_parity.py` 가 갈라짐을 막는다. */}
                    {profitMonthPaperNote ? (
                      <Text style={[styles.monthRange, monthRangeLH]}>{profitMonthPaperNote}</Text>
                    ) : null}
                    {/* ── 이 달 합계가 ⟪확정된 수인가⟫ ──────────────────
                        ★위 숫자에서 빼지 않는다 — 갈라 말할 뿐이다★ 바로 위 두
                        칸(오늘·최근 N일)은 ⚠ 를 세우는데 이 가운데 칸만 0글자였다
                        (§178). 타일이 사유를 내는 갈래·0건·구버전 백엔드는 빈
                        문자열이라 줄 자체가 안 그려진다. 문구·판정은
                        PC(`realizedProfitSummary.monthUnconfirmedNote`)와 같은 한
                        벌이고 `check_qty_text_parity.py` 가 갈라짐을 막는다. */}
                    {profitMonthUnconfirmedNote ? (
                      <Text style={[styles.monthRange, monthRangeLH]}>{profitMonthUnconfirmedNote}</Text>
                    ) : null}
                  </View>
                ) : null}

                {/* ── 창(최근 N일) 환산 고지 ────────────────────────
                    ★이 줄은 바로 위 두 칸('최근 N일'·'이번달')의 «원» 을 설명한다★
                    그래서 그 둘 바로 뒤에 둔다. 종전에는 아래 [전 기간 누적] 카드를
                    지나 그려졌는데, 그 카드도 자체 환산 고지를 가진다 — 둘이 말하는
                    환율은 재료가 다르다(전 기간은 `get_usd_krw()` 지금 환율, 이 줄은
                    환산이 일어난 날의 환율). 붙어 있으면 이 줄의 환율이 위 카드의
                    것으로 읽혀 고객이 검산을 틀린다. PC 수익현황 탭(`PortfolioPanel`)도
                    «창 카드들 → 창 환산고지» 순서다 — 문구는 한 글자도 안 바뀐다. */}
                {profitFx ? (
                  <Text style={styles.fxNote}>{fxNoteText(profitFx)}</Text>
                ) : null}

                {lifetimeNode}

                {shouldShowRealizedScopeNote(profit.s, profit.d.length > 0) ? (
                  <Text style={[styles.scopeNote, profitScopeNoteLH]}>{REALIZED_SCOPE_NOTE}</Text>
                ) : null}

                {/* ★「없습니다」와 «30줄짜리 0 표» 를 같이 말하지 않는다★ (2026-09-16)
                    서버의 `/profit?days=30` 은 거래가 없어도 날짜 30칸을 0으로 채워
                    준다(운영 실측). 그래서 한 번도 매매 안 한 고객에게 바로 위
                    카드는 「아직 청산된 예약매매가 없습니다」라고 하는데 아래는
                    「+0원」 30줄이 깔렸다 — 잰 것처럼 보이는 아무것도 아님이다.
                    ★「전부 0이면 숨긴다」가 아니다★ 진짜로 매매한 고객이 0원인 창을
                    낼 수 있고 그건 «잰 값» 이라 보여야 한다. 숨기는 것은 서버가
                    `exit_count: 0` 이라고 **말했을 때** 뿐이다(`lib/realizedDailyDetail`). */}
                <Text style={styles.chartTitle}>일별 상세</Text>
                {dailyDetailEmptyText(lifetime, profit.d) ? (
                  <Card>
                    <Text style={[styles.monthMissing, monthMissingLH]}>{dailyDetailEmptyText(lifetime, profit.d)}</Text>
                  </Card>
                ) : (
                <Card padding={false}>
                  {profit.d.map((p, i, arr) => (
                    <View key={`${p.date}-${i}`} style={[styles.profitRow, i === arr.length - 1 && styles.dataRowLast]}>
                      <Text style={styles.profitMonth}>{p.date}</Text>
                      <Text style={[styles.profitPnl, { color: p.profit >= 0 ? Colors.profit : Colors.loss }]}>
                        {p.profit >= 0 ? '+' : ''}{Math.round(p.profit).toLocaleString()}원
                      </Text>
                      <Text style={[styles.profitRate, { color: p.profit_rate >= 0 ? Colors.profit : Colors.loss }]}>
                        {p.profit_rate >= 0 ? '+' : ''}{p.profit_rate.toFixed(2)}%
                      </Text>
                    </View>
                  ))}
                </Card>
                )}
              </>
            )}
          </View>
        )}

        <View style={{ height: 30 }} />
      </ScrollView>
    </View>
  );
}

// ── 로딩/에러/빈상태 공통 래퍼 (테이블 본문 자리) ─────────────────────────
function CenterLoading() {
  return (
    <View style={styles.centerBox}>
      <ActivityIndicator color={Colors.textMuted} />
      <Text style={styles.centerHint}>불러오는 중…</Text>
    </View>
  );
}

function AsyncBody({
  state, empty, onRetry, children,
  emptyIcon, emptyTitle, emptyHint, errorTitle, errorNote,
}: {
  state: Load;
  empty: boolean;
  onRetry: () => void;
  children: React.ReactNode;
  emptyIcon: keyof typeof Ionicons.glyphMap;
  emptyTitle: string;
  emptyHint?: string;
  errorTitle: string;
  /** 무엇 때문에 막혔는지. 안 넘기면 예전 문구 그대로다. */
  errorNote?: string;
}) {
  if (state === 'loading') return <CenterLoading />;
  if (state === 'error') {
    return (
      <EmptyState
        icon="cloud-offline-outline"
        title={errorTitle}
        description={errorNote ?? DEFAULT_QUOTE_FAIL_HINT}
        actionLabel="다시 시도"
        onAction={onRetry}
        tone="brand"
      />
    );
  }
  if (empty) {
    return <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyHint} />;
  }
  return <>{children}</>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: Colors.primary },
  tabText: { fontSize: FontSize.md, color: Colors.textMuted, fontWeight: FontWeight.medium },
  tabTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.bold },

  activeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.errorBg,
    borderColor: Colors.errorBorder,
    borderWidth: StyleSheet.hairlineWidth,
    marginHorizontal: Spacing.xl,
    marginTop: Spacing.xl,
    paddingLeft: Spacing.lg,
    paddingRight: Spacing.lg,
    paddingVertical: Spacing.lg,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  activeAccent: {
    position: 'absolute',
    left: 0, top: 0, bottom: 0,
    width: 3,
    backgroundColor: Colors.primary,
  },
  activeName: { fontSize: FontSize.md, color: Colors.textPrimary, fontWeight: FontWeight.bold },
  activeMeta: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },

  tableWrap: {
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.xl,
  },
  tableHead: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.base,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderDark,
    backgroundColor: Colors.surfaceSunken,
  },
  headCell: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: FontWeight.semibold },
  dataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderDark,
  },
  dataRowLast: { borderBottomWidth: 0 },
  cellName: { fontSize: FontSize.base, color: Colors.textPrimary, fontWeight: FontWeight.semibold },
  cellSub: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  // 보유 출처 뱃지 — 실계좌는 눈에 띄게, 모의/미상은 조용하게.
  // 매도 진입(숏) 줄만 색을 가른다 — 롱과 나란히 있어도 눈에 갈린다.
  sideTagShort: {
    color: Colors.loss,
  },
  originTag: {
    alignSelf: 'flex-start',
    marginTop: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: Radius.sm,
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    backgroundColor: Colors.surfaceSunken,
    overflow: 'hidden',
  },
  originTagLive: { color: Colors.warning, backgroundColor: 'rgba(255,214,10,0.14)' },
  // 부분체결 태그 — 출처 뱃지와 같은 상자를 쓰되 색만 다르다(경고가 아니라 사실 표시다).
  partialTag: { color: Colors.info, backgroundColor: 'rgba(10,132,255,0.14)' },
  cellNum: { fontSize: FontSize.sm, color: Colors.textPrimary, fontWeight: FontWeight.semibold },

  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 48,
  },
  centerHint: { color: Colors.textMuted, fontSize: FontSize.sm },

  profitHero: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radius.lg,
    padding: Spacing.xxxl,
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    marginBottom: Spacing.xl,
  },
  profitHeroLabel: { fontSize: FontSize.sm, color: Colors.textMuted, fontWeight: FontWeight.medium },
  profitHeroValue: { fontSize: FontSize.hero, fontWeight: FontWeight.heavy, marginTop: Spacing.md, letterSpacing: -0.5 },
  // 예약매매 체결 칸 — 위 표와 **다른 장부**라 카드를 따로 세운다(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴).
  fillsBox: {
    marginTop: Spacing.md,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    backgroundColor: Colors.surfaceElevated,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  fillsHead: { flexDirection: 'row', alignItems: 'baseline' },
  fillsTitle: { fontSize: FontSize.sm, color: Colors.textSecondary, fontWeight: FontWeight.semibold },
  fillsCount: { marginLeft: 'auto', fontSize: FontSize.xs, color: Colors.textMuted },
  // ★줄 높이는 여기 적지 않는다★ 그리는 자리가 `ACCOUNT_FILLS_BOX_LINE_HEIGHTS` 를
  //   배율만큼 키워 덧입힌다(`fillsMutedLH`·`fillsWarnLH`·`fillsScopeLH` ·
  //   `lib/accountFillsBoxLineHeight`). 두 곳에 적으면 값이 갈린다.
  fillsMuted: { marginTop: Spacing.sm, fontSize: FontSize.xs, color: Colors.textMuted },
  fillsWarn: { marginTop: Spacing.sm, fontSize: FontSize.xs, color: Colors.warning },
  fillsScope: { marginTop: Spacing.sm, fontSize: FontSize.xs, color: Colors.textMuted },
  fillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.base,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderDark,
  },
  fillSide: { flex: 0.7, textAlign: 'center', fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  // ★줄 높이는 여기 적지 않는다★ 그리는 자리가 `ACCOUNT_SCOPE_NOTE_LINE_HEIGHTS` 를
  //   글씨 배율만큼 키워 덧입힌다 — 두 곳에 적으면 갈린다.
  scopeNote: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.md,
    paddingHorizontal: Spacing.xs,
  },
  monthCard: {
    backgroundColor: Colors.surfaceElevated,
    borderRadius: Radius.lg,
    padding: Spacing.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    marginTop: Spacing.md,
  },
  monthLabel: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: FontWeight.medium },
  monthValue: {
    fontSize: FontSize.xl,
    fontWeight: FontWeight.bold,
    marginTop: Spacing.xs,
    letterSpacing: -0.3,
  },
  // 숫자를 못 내는 자리 — 사유는 손익 색을 쓰지 않는다(초록·빨강이면 값으로 읽힌다).
  // ★줄 높이는 여기 적지 않는다★ 그리는 자리가 `ACCOUNT_MONTH_CARD_LINE_HEIGHTS` 를
  //   배율만큼 키워 덧입힌다(`monthMissingLH`·`monthRangeLH` ·
  //   `lib/accountMonthCardLineHeight`). 두 곳에 적으면 값이 갈린다.
  monthMissing: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.xs,
  },
  monthRange: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.xs,
  },
  fxNote: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    marginTop: Spacing.sm,
    paddingHorizontal: Spacing.xs,
  },
  chartTitle: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
    paddingBottom: Spacing.lg,
    paddingTop: Spacing.xs,
  },
  profitRow: {
    flexDirection: 'row',
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderDark,
    alignItems: 'center',
  },
  profitMonth: { flex: 1, fontSize: FontSize.base, color: Colors.textPrimary, fontWeight: FontWeight.semibold },
  profitPnl: { flex: 1.4, fontSize: FontSize.base, fontWeight: FontWeight.bold, textAlign: 'right' },
  profitRate: { flex: 0.8, fontSize: FontSize.base, fontWeight: FontWeight.semibold, textAlign: 'right' },
});
