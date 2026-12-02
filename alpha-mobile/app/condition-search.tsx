/**
 * 조건검색 — 프리셋·내 조건식을 골라 실행하고, 충족 종목을 본다.
 *
 * ★왜 만들었나★ 백엔드 `/api/condition/*` 는 예전부터 있었고(프리셋 5종 +
 *   내 조건식 + `POST /scan`) 데스크톱은 쓰고 있었는데, 모바일에는 **호출부가
 *   0건**이었다. 폰 고객은 RSI 과매도·골든크로스 같은 조건으로 종목을 추리는 것을
 *   할 방법이 아예 없었다. 더 나쁜 것은 예전 정보 탭이 그 조건 칩을 **누르면 색만
 *   바뀌는 가짜**로 달고 있었다는 것이다(`ffe4b232` 에서 걷어냄).
 *
 * ★READ-ONLY★ 스캔은 감시일 뿐이며 이 화면에는 주문 경로가 없다. 조건식을
 *   만들고·고치고·지우는 것(`ConditionEditorModal`)도 정의를 바꾸는 일일 뿐,
 *   어떤 주문도 내지 않는다. 프리셋은 코드 상수라 **복제해야만** 편집된다.
 *
 * ★§178 로 지키는 것★
 *   ① 백엔드 `notice`("매수추천이 아닙니다")를 결과 위에 항상 띄운다.
 *   ② 유니버스는 **시장 전체가 아니다** — 훑은 종목 수(`scanned`)와 봉이 모자라
 *      계산에서 빠진 수(`excluded`)를 그대로 적는다. 0건이면 0건이라고 말한다.
 *   ③ 근거값(`evidence`)을 줄마다 보여준다 — 왜 걸렸는지 없이 종목만 주면
 *      고객은 추천으로 읽는다.
 *   ④ 데이터 연결이 끊기면(503) 그 사유를 적는다. 빈 목록을 '해당 없음' 인 척
 *      하지 않는다.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { EmptyState } from '@/src/ui';
import ConditionEditorModal, { type ConditionDraft } from '../src/ui/ConditionEditorModal';
import { useSelectedStock, type SelectedAssetClass } from '../src/store/selected';
import { useInstances } from '../src/store/instances';
// ★두 화면이 같은 길로 보낸다★ 예약매매 등록 폼도 같은 두 갈래를 쓴다 — 경로를
// 손으로 적어 두면 한쪽만 바뀌어 고객이 엉뚱한 화면에 떨어진다(사본 0개).
import { INSTANCE_ADD_ROUTE, INSTANCE_LIST_ROUTE } from '../src/lib/noInstanceNotice';
import { registerScheduledTargetView } from '../src/lib/registerScheduledTarget';
import { loadWatchlistResult } from '../src/store/watchlist';
import {
  watchLoadFailNote,
  watchScopeNote,
  watchScopeChipLabel,
  canClaimNoWatchlist,
  type WatchLoadState,
} from '../src/lib/watchlistScopeNote';
import { ALL_SYMBOLS } from '../src/data/symbols';
import { conditionScanErrorText, holdingsScanBlockedNote } from '../src/lib/conditionScanErrorText';
import {
  mergeHoldingScope,
  holdingScopeBreakdown,
  holdingsScopeFailNotes,
  zeroHoldingsUnreadNote,
  originLabel,
  unaskedLiveInstances,
  unaskedLiveScopeNote,
  unaskedLiveResultNote,
  unaskedLiveStopReasons,
  unreachableHoldingAccounts,
  unreachableLiveScopeNote,
  unreachableLiveResultNote,
  paperMissingScanResultNote,
  canClaimNoHoldingsAnywhere,
  liveAccountsUnknownNote,
  liveAccountsUnknownResultNote,
  type MergedHoldings,
  type ServerHolding,
  type UnscannableHolding,
  type UnaskedLiveInstance,
} from '../src/lib/holdingsScanScope';
import { regUnknownNote, regStateNote, regStateAction, type RegLoadState } from '../src/lib/scheduledRegNote';
import { SCAN_PRICE_LABEL, scanPriceNote } from '../src/lib/scanPriceLabel';
import { CONDITION_SEARCH_SCREEN_TITLE } from '../src/lib/conditionSearchGuide';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { CONDITION_SCOPE_HELP_LINE_HEIGHT } from '../src/lib/conditionScopeHelpLineHeight';
import { CONDITION_SCAN_PRICE_NOTE_LINE_HEIGHT } from '../src/lib/conditionScanPriceNoteLineHeight';
import { CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT } from '../src/lib/conditionScanScopeNoteLineHeight';
import { CONDITION_REG_UNKNOWN_LINE_HEIGHT } from '../src/lib/conditionRegUnknownLineHeight';
import { CONDITION_NOTICE_LINE_HEIGHT } from '../src/lib/conditionNoticeLineHeight';
import { CONDITION_RULES_LINE_HEIGHT } from '../src/lib/conditionRulesLineHeight';
import { CONDITION_SCOPE_WARN_LINE_HEIGHT } from '../src/lib/conditionScopeWarnLineHeight';
import { CONDITION_UNSUP_LINE_LINE_HEIGHT } from '../src/lib/conditionUnsupLineLineHeight';
import {
  conditionScanSourceNote,
  conditionScanScopeNote,
} from '../src/lib/conditionScanSource';
import {
  api,
  fetchConditions,
  scanCondition,
  type ConditionPreset,
  type MyCondition,
  type ConditionScanResp,
  type ConditionHit,
  type ConditionRule,
} from '../src/api/client';

// 백엔드가 지원하는 유니버스는 3종뿐이다(condition_engine.VALID_UNIVERSES).
// 해외주식·글로벌 현물/선물은 이 엔진에 **없다** — 있는 척 칩을 만들지 않는다.
const UNIVERSE_LABEL: Record<string, string> = {
  all: '국내주식+코인',
  stock: '국내주식',
  coin: '코인(원화)',
  custom: '내 관심종목',
};

/*
  스캔 대상 — 유니버스(거래대금 상위 200) vs 내 관심종목.

  ★왜 필요한가★ 유니버스 3종은 전부 **거래대금 상위 200**이다(국내 2875종목 중
  200 · 업비트 287종목 중 200). 고객이 실제로 들고 보는 종목이 그 밖에 있으면
  어떤 조건식으로도 닿지 않았다. 관심종목은 기기 로컬 저장이라 서버가 모르므로
  (`src/store/watchlist.ts`) 스캔 요청이 그 목록을 실어 보낸다.

  ★해외주식·글로벌 현물/선물은 이 엔진에 일봉 소스가 없다★ 관심종목에 섞여
  있으면 서버가 `unsupported` 로 사유와 함께 돌려주고, 화면이 그대로 적는다 —
  훑은 척하고 '미충족' 으로 넘기지 않는다(§178).
*/
/*
  ★내 보유종목★ 관심종목과 보유종목은 **다른 목록**이다 — 들고 있어도 별표를
  안 담은 종목이 있고, 그러면 "보유 중인 것 가운데 RSI 70 넘은 게 있나"(청산
  판단)를 물을 방법이 없었다. 모의투자 5자산군에서 지금 수량이 0 이 아닌 것만
  읽어 스캔 대상으로 싣는다(`GET /api/paper-trading/holdings-symbols`, 읽기 전용).
*/
type ScanScope = 'universe' | 'watchlist' | 'holdings';

const EMPTY_MERGED: MergedHoldings = {
  symbols: [],
  paperCount: 0,
  liveCount: 0,
  unknownCount: 0,
  unscannable: [],
};

// 근거값 키 → 사람이 읽는 이름. 같은 지표가 두 번 쓰이면 `rsi#2` 로 온다.
const INDICATOR_LABEL: Record<string, string> = {
  rsi: 'RSI',
  macd_hist: 'MACD 히스토그램',
  ma_cross: '이동평균 이격',
  bb_pos: '볼린저 위치',
  volume_surge: '거래량 배수',
  momentum: '모멘텀',
  price: '가격',
  change_rate: '등락률(%)',
};

function indicatorLabel(key: string): string {
  const [base, dup] = key.split('#');
  const label = INDICATOR_LABEL[base] ?? base;
  return dup ? `${label}(${dup})` : label;
}

const OP_LABEL: Record<string, string> = {
  '<': '<',
  '>': '>',
  '<=': '≤',
  '>=': '≥',
  cross_up: '상향돌파',
  cross_down: '하향돌파',
};

/** 규칙 한 줄을 사람 말로. 조건을 모른 채 결과만 보면 추천으로 읽힌다. */
function ruleText(r: ConditionRule): string {
  const op = OP_LABEL[r.op] ?? r.op;
  const name = indicatorLabel(r.indicator);
  return r.op === 'cross_up' || r.op === 'cross_down'
    ? `${name} ${r.value} ${op}`
    : `${name} ${op} ${r.value}`;
}

/*
  서버 오류를 고객 말로 — 규칙은 `src/lib/conditionScanErrorText.ts` 한 곳에 있다.

  ★여기 있던 판정을 뽑아냈다(2026-09-07)★ 종전 판정은 ⑴ 서버가 준 사유를 **읽지도
  않고** 상태코드 문장으로 덮었고(그래서 백엔드가 갈라 보낸 「조건식 검증은
  통과했습니다」가 폰에는 한 번도 안 닿았다), ⑵ 상태코드를 `includes` 부분 일치로
  세서 사유 안의 숫자를 코드로 오인할 수 있었다. 사유는 폰까지 오고 있다 —
  `src/api/client.ts` 가 본문 `detail` 을 `API Error: <status> — <사유>` 로 실어 준다.
*/
const humanError = conditionScanErrorText;

/*
  종목코드 → 아는 이름. 보유 목록은 코드만 오므로(`/holdings-symbols`) 결과에
  '005930' 만 뜨면 고객이 무슨 종목인지 못 읽는다. 모르는 코드는 **지어내지 않고**
  코드 그대로 둔다 — 서버도 준 이름이 없으면 코드를 쓴다.
*/
const CODE_TO_NAME: Record<string, string> = Object.fromEntries(
  ALL_SYMBOLS.map((s) => [s.code.toUpperCase(), s.name]),
);

function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '-';
  if (Math.abs(v) >= 1000) return Math.round(v).toLocaleString();
  return Number(v.toFixed(2)).toLocaleString();
}

interface Target {
  kind: 'preset' | 'mine';
  key: string;       // preset key 또는 `mine:${id}`
  name: string;
  description: string;
  universe: string;
  rules: ConditionRule[];
  id?: number;         // 내 조건식이면 DB id — 수정·삭제에 쓴다
  presetKey?: string;  // 프리셋이면 원본 key — 복제본이 출처를 남긴다
}

/*
  이미 예약 매매로 등록해 둔 종목인지 대조하기.

  ★왜 필요한가★ 조건검색은 조건이 같으면 **같은 종목을 계속 잡는다.** 등록하고
  돌아오면 그 줄은 등록 전과 똑같이 보이므로, 고객은 어제 등록한 종목을 오늘 또
  등록한다. 백엔드 등록 경로에는 종목 중복 검사가 **없어서**(`scheduled_strategy.py`)
  같은 종목에 진입 주문이 두 벌 걸린다.

  ★아직 살아 있는 것만 센다★ `exited`·`expired`·`cancelled` 는 끝난 것이라
  다시 등록하는 게 정상이다.

  ★`paused` 가 그 사이로 빠져나가고 있었다(2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ)★
  일시정지는 **끝난 것이 아니다** — 재개하면(`scheduled_strategy.py:1483
  resume_strategy_row`) 그 전략은 원래 상태(`pending_entry`/`entered`)로 돌아가
  같은 종목에 진입 주문을 낸다. 그런데 이 집합에 없어서 배지도, 위 경고창도
  **한 번도 안 떴다**. 서버 상태는 여섯인데(`api/client.ts:1861`) 여기는 「살아
  있는 둘」과 「끝난 셋」만 세고 있었다 — 여섯째가 어느 쪽도 아닌 채 남았다.
  그래서 일시정지된 전략을 가진 고객은 같은 종목을 다시 등록했고, 나중에 재개하는
  순간 예약이 두 건이 되어 **의도한 두 배 규모**로 들어갔다(바로 위 주석이 막으려던
  바로 그 일이다).
*/
const ACTIVE_SCHEDULED = new Set(['pending_entry', 'entered', 'paused']);

const SCHEDULED_STATUS_LABEL: Record<string, string> = {
  pending_entry: '진입 대기 중',
  entered: '진입 완료 · 보유 중',
  // ★새 말을 지어내지 않았다★ 폰 예약매매 목록·PC 세 표·백엔드 표기표
  // (`api/routes/scheduled_strategy.py:310`)가 모두 쓰는 그 글자다.
  paused: '일시정지',
};

interface RegisteredInfo {
  id: number;
  status: string;
  name: string;
}

/** 자산군까지 함께 키로 쓴다 — 코드만 보면 다른 자산군의 같은 코드와 섞인다. */
function regKey(assetClass: string, symbol: string): string {
  return `${assetClass}:${String(symbol || '').trim().toUpperCase()}`;
}

export default function ConditionSearchScreen() {
  const { setStock } = useSelectedStock();
  /*
    ★큰글씨 고객의 「어디서 찾을까요」 안내 줄★ (`lib/conditionScopeHelpLineHeight`)
    RN 은 `lineHeight` 를 글씨 배율로 곱하지 않는다(`lib/scaledLineHeight`). 이 줄은
    fs 10 / lh 15 라 145% 환산비가 **1.034** — 116% 어름부터 한글 줄상자 1.3 아래로
    내려간다. 336px 에서 어느 칩을 골라도 큰글씨에서는 두 줄 이상이 되므로 붙는
    자리가 실제로 생긴다. 배율 1 고객 화면은 0픽셀 변경이다.
  */
  const { fontScale } = useWindowDimensions();
  const scopeHelpLH = { lineHeight: scaledLineHeight(CONDITION_SCOPE_HELP_LINE_HEIGHT, fontScale) };
  /*
    ★큰글씨 고객의 「이 숫자가 언제 시세인가」 줄★ (`lib/conditionScanPriceNoteLineHeight`)
    결과가 한 건이라도 있으면 **언제나** 서는 줄이고, 336px 에서 어느 회차든 두 줄이다
    (시각 있는 회 64자 · 없는 회 61자 — 둘 다 100% 부터 2줄). fs 10 / lh 15 라 145%
    환산비가 **1.034** 라 그 두 줄이 붙는다. 배율 1 고객 화면은 0픽셀 변경이다.
  */
  const scanPriceNoteLH = {
    lineHeight: scaledLineHeight(CONDITION_SCAN_PRICE_NOTE_LINE_HEIGHT, fontScale),
  };
  /*
    ★큰글씨 고객의 「무엇을 훑었나」 줄★ (`lib/conditionScanScopeNoteLineHeight`)
    0건으로 끝난 회에 빈 상태 상자 밑에 서는 한 줄이고, 336px 에서 **100% 부터
    이미 두 줄**이다(49자 · 글자폭 357px). fs 10 / lh 16 이라 145% 환산비가
    **1.103** — 124% 어름부터 한글 줄상자 1.3 아래로 내려가 두 줄이 붙는다.
    배율 1 고객 화면은 0픽셀 변경이다.
  */
  const scanScopeNoteLH = {
    lineHeight: scaledLineHeight(CONDITION_SCAN_SCOPE_NOTE_LINE_HEIGHT, fontScale),
  };
  /*
    ★큰글씨 고객의 「예약 등록 여부를 모른다」 줄★ (`lib/conditionRegUnknownLineHeight`)
    결과가 한 건이라도 있고 예약 목록을 아직/끝내 못 읽은 회에 결과 밑에 서는 줄이다.
    336px 에서 못 읽은 회는 **100% 부터 3줄**(145% 4줄), 읽는 중인 회도 **115% 부터
    2줄**이다. fs 10 / lh 16 이라 145% 환산비가 **1.103** — 124% 어름부터 한글 줄상자
    1.3 아래로 내려가 그 줄들이 붙는다. 배율 1 고객 화면은 0픽셀 변경이다.
  */
  const regUnknownLH = {
    lineHeight: scaledLineHeight(CONDITION_REG_UNKNOWN_LINE_HEIGHT, fontScale),
  };
  /*
    ★큰글씨 고객의 「매수추천이 아닙니다」 고지★ (`lib/conditionNoticeLineHeight`)
    화면을 열면 결과보다 먼저 맨 위에 서는 컴플라이언스 줄이다(서버 `DISCLAIMER`).
    안쪽 폭은 **300px** 이다(336 − `noticeBox` padding 8×2 − 아이콘 14 − gap 6) —
    거기서 이 82자는 **100% 부터 3줄**(130%·145% 4줄)이다. fs 11 / lh 17 이라 145%
    환산비가 **1.066** — 119% 어름부터 한글 줄상자 1.3 아래로 내려가 그 줄들이 붙는다.
    배율 1 고객 화면은 0픽셀 변경이다.
  */
  const noticeLH = {
    lineHeight: scaledLineHeight(CONDITION_NOTICE_LINE_HEIGHT, fontScale),
  };
  /*
    ★큰글씨 고객의 「무슨 조건인가」 줄★ (`lib/conditionRulesLineHeight`)
    조건식 카드마다 이름 밑에 서서, **누르기 전에** 그 조건식이 무엇을 훑는지 말하는
    유일한 자리다. 안쪽 폭은 카드 안이라 **318px** 이다(336 − `condCard` padding 8×2
    − 테두리 1×2). 프리셋 다섯은 145% 에서도 한 줄이지만(가장 긴 것이 312/318px),
    「내 조건식」은 규칙을 **열 개까지** 담아(백엔드 `validate_rules`) 규칙 넷이면
    **115% 부터 2줄**이다. fs 10 / lh 16 이라 145% 환산비가 **1.103** — 124% 어름부터
    한글 줄상자 1.3 아래로 내려가 그 줄들이 붙는다. 배율 1 고객 화면은 0픽셀 변경이다.
  */
  const condRulesLH = {
    lineHeight: scaledLineHeight(CONDITION_RULES_LINE_HEIGHT, fontScale),
  };
  /*
    ★큰글씨 고객의 「내 돈이 안 훑였다」 사유 줄★ (`lib/conditionScopeWarnLineHeight`)
    이 색으로 서는 열두 자리는 **대상에서 빠진 것**을 말한다 — 관심종목을 못 읽은 회,
    보유를 못 불러온 회, 멈춰 있어 서버가 묻지도 않은 실계좌, 물어보려다 터진 계좌,
    계좌 목록 자체를 못 읽은 회다. 안 읽히면 고객은 결과를 «다 훑었는데 없다»로
    읽는다(§178). 폭은 열둘 다 **336px** 이고(칩 아래 여섯은 `ScrollView` 직계, 결과
    칸 여섯은 조각만 겹쳐 폭을 깎는 상자가 없다), fs 10 / lh 15 라 145% 환산비가
    **1.034** — 116% 어름부터 한글 줄상자 1.3 아래다. 배율 1 화면은 0픽셀 변경이다.
  */
  const scopeWarnLH = {
    lineHeight: scaledLineHeight(CONDITION_SCOPE_WARN_LINE_HEIGHT, fontScale),
  };
  /*
    ★큰글씨 고객의 「훑지 못한 종목」 사유 줄★ (`lib/conditionUnsupLineLineHeight`)
    결과 칸의 두 상자가 종목마다 한 줄씩 «왜 이 종목은 안 훑였나» 를 적는 자리다.
    안 읽히면 고객은 자기 선물 포지션을 «훑었는데 안 걸린 것»으로 읽는다(§178).
    안쪽 폭은 `unsupBox` 안이라 **324px** 이고(336 − `padding: Spacing.sm`(6)×2),
    거기서 사유 다섯 갈래는 이름이 한 글자뿐인 가장 짧은 회에도 **115% 안에 두 줄
    이상**이다. fs 10 / lh 15 라 145% 환산비가 **1.034** — 116% 어름부터 한글
    줄상자 1.3 아래다. 배율 1 고객 화면은 0픽셀 변경이다.
  */
  const unsupLineLH = {
    lineHeight: scaledLineHeight(CONDITION_UNSUP_LINE_LINE_HEIGHT, fontScale),
  };
  const { instances, loading: instancesLoading, error: instancesError, rereadInstances } = useInstances();
  const [targets, setTargets] = useState<Target[]>([]);
  const [notice, setNotice] = useState('');
  const [listState, setListState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [listError, setListError] = useState('');
  const [selected, setSelected] = useState<Target | null>(null);
  // 스캔 대상 — 기본은 유니버스. 관심종목이 하나도 없으면 그 칩은 고를 수 없다.
  const [scope, setScope] = useState<ScanScope>('universe');
  const [watchlist, setWatchlist] = useState<{ code: string; name: string }[]>([]);
  /*
    관심종목 목록을 **어디까지 아는가**(조각 ㊳‴). `known` 이 아니면 칩의 수는
    잰 적 없는 값이라 화면이 그것을 0 이라 단언하지 않는다(§178).
  */
  const [watchState, setWatchState] = useState<WatchLoadState>('loading');
  // 왜 못 읽었는지 — 못 읽은 갈래에서만 화면에 적는다.
  const [watchFailNote, setWatchFailNote] = useState('');
  /*
    내 보유종목 — 모의투자 5자산군(숏 포함) **과 서버가 아는 계좌 보유**를 합친 것.
    ★실계좌 보유가 통째로 빠져 있었다★ 여기까지는 `/api/paper-trading/
    holdings-symbols` 만 봤다. 실계좌로 거래하는 고객은 종목을 들고 있어도
    칩이 '내 보유종목 0' 이라 이 기능을 쓸 수 없었다. 폰은 키움 브리지에 닿지
    못하므로 서버측 원본 `/api/account/holdings`(v18 부터 `source`·`is_mock`)
    를 함께 읽어 `mergeHoldingScope` 로 합친다.
  */
  const [merged, setMerged] = useState<MergedHoldings>(EMPTY_MERGED);
  const [holdingsError, setHoldingsError] = useState('');
  // 서버 보유만 못 받은 경우 — 모의 보유는 살아 있으므로 스캔은 하되 **덜 훑었다고 말한다**(§178).
  const [liveHoldingsError, setLiveHoldingsError] = useState('');
  /*
    응답은 200 인데 서버가 **물어보려다 터진** 계좌 수(`X-Holdings-Unreachable`).
    ★모르면 `null` 이다★ 헤더가 없는 회(구버전 서버 포함)는 「0개다」가 아니라
    「알 수 없다」이므로 아무 말도 하지 않는다(§178).
  */
  const [liveUnreachable, setLiveUnreachable] = useState<number | null>(null);
  // 이번 스캔이 **무엇을 대상으로 했는지**. 스캔 뒤 칩을 바꿔도 결과 설명이
  // 따라 바뀌면 고객은 훑지 않은 목록을 훑었다고 읽는다.
  const [scannedScope, setScannedScope] = useState<ScanScope>('universe');
  const [scannedUnsupported, setScannedUnsupported] = useState<UnscannableHolding[]>([]);
  // 이번 스캔에서 **서버 보유를 못 받은 채** 훑었나 — 결과 설명이 그 사실을 적는다.
  const [scannedLiveMissing, setScannedLiveMissing] = useState('');
  /* 이번 스캔에서 **모의투자 보유를 못 받은 채** 훑었나 — 위 줄의 반대쪽이다.
     ★칩 아래 사유 줄로는 못 메운다★ 그것은 «지금» 상태라 화면에 다시 들어와
     조회가 성공하면 사라지는데, 표는 아까 훑은 그 표 그대로다(§178). */
  const [scannedPaperMissing, setScannedPaperMissing] = useState('');
  // 이번 스캔이 **묻지 않은 채로** 훑았나 — 스캔 시점에 잡아 둔다(뒤에 계좌를 켜도
  // 이 결과의 설명은 그대로여야 한다).
  const [scannedUnasked, setScannedUnasked] = useState<UnaskedLiveInstance[]>([]);
  // 이번 스캔이 **물어보려다 터진 계좌를 빼고** 훑았나 — 같은 이유로 스캔 시점에 잡아 둔다.
  const [scannedUnreachable, setScannedUnreachable] = useState<number | null>(null);
  // 이번 스캔이 **계좌 목록 자체를 못 읽은 채** 돌았나 — 같은 이유로 스캔 시점에 잡아 둔다.
  const [scannedAccountsUnknown, setScannedAccountsUnknown] = useState<string | null>(null);
  // 코드 → 어느 계좌 보유인지. 결과 줄에 그대로 낸다(모의를 실계좌로 읽지 않게).
  const [scannedOrigins, setScannedOrigins] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<ConditionScanResp | null>(null);
  const [scanError, setScanError] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<ConditionDraft | null>(null);
  // 이미 등록된 예약 매매. `regState !== 'known'` 이면 **모르는 상태**다 — 배지가 없는
  // 것이 '등록 안 됨' 을 뜻하지 않으므로 화면이 그 사실을 따로 말한다(§178).
  // ★'아직 읽는 중' 과 '못 읽었다' 를 가른다★ 한 값으로 겸하면, 목록을 기다리는
  // 동안 스캔 결과가 먼저 그려질 때 화면이 '못 읽었다' 는 틀린 말을 한다(조각 ㊳″).
  const [registered, setRegistered] = useState<Record<string, RegisteredInfo>>({});
  const [regState, setRegState] = useState<RegLoadState>('loading');
  // 왜 못 읽었는지. 아직 한 번도 안 받아 봤으면 빈 문자열 — 그때는 종전 문구를 쓴다.
  const [regFailNote, setRegFailNote] = useState('');

  const loadList = useCallback(async () => {
    setListState('loading');
    try {
      const { data } = await fetchConditions();
      const presets: Target[] = (data.presets ?? []).map((p: ConditionPreset) => ({
        kind: 'preset',
        key: p.key,
        name: p.name,
        description: p.description ?? '',
        universe: p.universe ?? 'all',
        rules: p.rules ?? [],
        presetKey: p.key,
      }));
      const mine: Target[] = (data.items ?? []).map((c: MyCondition) => ({
        kind: 'mine',
        key: `mine:${c.id}`,
        name: c.name,
        description: '내가 만든 조건식',
        universe: c.universe ?? 'all',
        rules: c.rules ?? [],
        id: c.id,
      }));
      setTargets([...mine, ...presets]);   // 내 것이 위
      setNotice(data.notice ?? '');
      setListState('ready');
    } catch (e: any) {
      setTargets([]);
      setListError(humanError(e, '조건식 목록을 불러오지 못했습니다'));
      setListState('error');
    }
  }, []);

  useEffect(() => { loadList(); }, [loadList]);

  /*
    내 예약 매매 목록을 받아 종목별로 접어 둔다.

    ★화면에 돌아올 때마다 다시 받는다★ 등록 화면(`/scheduled-new`)은 등록에
    성공하면 `router.back()` 으로 이 화면에 되돌아온다. 그때 다시 받지 않으면
    방금 등록한 종목이 여전히 '등록 안 된 것처럼' 보인다.

    ★실패하면 아무 주장도 하지 않는다★ 목록을 못 받았는데 배지를 안 그리면
    고객은 '등록된 게 없다' 고 읽는다. `regState` 를 'failed' 로 두고 화면이
    "확인하지 못했다" 고 말한다(§178). ★사유도 함께 붙든다★ 왜 못 읽었는지에 따라
    고객이 할 일이 다르다 — 세션이 끊긴 것이면 예약 매매 탭에 가도 못 본다.
  */
  const loadRegistered = useCallback(async () => {
    // ★한 번 읽어 둔 뒤의 재조회는 'loading' 으로 되돌리지 않는다★ 배지는 지난번
    // 목록으로 이미 서 있고, 화면에 돌아올 때마다(`useFocusEffect`) 안내가
    // 깜빡이게 만들 이유가 없다. 실패 뒤 재조회는 'loading' 이 되어, 지난번
    // 실패 사유가 다시 받는 동안 그대로 서 있던 일이 사라진다.
    setRegState((prev) => (prev === 'known' ? 'known' : 'loading'));
    try {
      const { data } = await api.listScheduled();
      const next: Record<string, RegisteredInfo> = {};
      for (const s of data ?? []) {
        if (!ACTIVE_SCHEDULED.has(s.status)) continue;
        const k = regKey(s.asset_class, s.symbol);
        // 같은 종목이 여러 건이면 먼저(=최신, created_at desc) 온 것을 남긴다.
        if (!next[k]) next[k] = { id: s.id, status: s.status, name: s.symbol_name || s.symbol };
      }
      setRegistered(next);
      setRegState('known');
      setRegFailNote('');
    } catch (e) {
      setRegistered({});
      setRegState('failed');
      // 예외를 손에 쥔다 — 종전에는 인자로 받지도 않아 사유가 통째로 사라졌다.
      setRegFailNote(regUnknownNote(e));
    }
  }, []);

  /*
    관심종목을 화면에 돌아올 때마다 다시 읽는다 — 시세 탭에서 별표를 토글하고
    돌아오면 개수가 달라져 있다. AsyncStorage 라 비용이 없다.
    ★목록이 비면 'watchlist' 로 두지 않는다★ 대상이 0종목인 채로 실행하면
    서버가 400 을 주고 고객은 이유를 모른다.
  */
  const loadWatch = useCallback(async () => {
    const res = await loadWatchlistResult();
    /*
      ★못 읽었으면 아무 주장도 하지 않는다★ 종전에는 밑단이 실패를 삼켜 빈 목록을
      돌려줬고, 화면은 그것을 '담아 둔 게 없다'로 그렸다(조각 ㊳‴). 이제 사유를
      붙들어 칩 아래에 적는다. 대상은 유니버스로 되돌린다 — 어느 종목을 훑을지
      모르는 채로 '관심종목' 스캔을 보낼 수는 없다.
    */
    if (!res.ok) {
      setWatchlist([]);
      setWatchState('failed');
      setWatchFailNote(watchLoadFailNote(res.error));
      setScope((cur) => (cur === 'watchlist' ? 'universe' : cur));
      return;
    }
    const picked = res.items
      .filter((w) => !!w.code)
      .map((w) => ({ code: w.code, name: w.name || w.code }));
    setWatchlist(picked);
    setWatchState('known');
    setWatchFailNote('');
    if (!picked.length) setScope('universe');
  }, []);

  /*
    보유종목을 화면에 돌아올 때마다 다시 읽는다 — 모의투자 화면에서 매수/청산하고
    돌아오면 대상이 달라져 있다. **폴링은 하지 않는다**(실행 직전에 한 번 더 읽어
    그때 최신으로 맞춘다).

    ★실패하면 아무 주장도 하지 않는다★ 못 받았는데 칩을 '0' 으로 그리면 고객은
    '보유가 없다' 고 읽는다. 사유를 붙들어 화면이 그대로 적는다(§178).
  */
  const loadHoldings = useCallback(async () => {
    /*
      두 원본을 **함께** 읽는다. 한쪽만 실패해도 다른 쪽 보유는 훑을 수 있어야
      하므로 각각의 실패를 따로 붙든다 — 실계좌만 못 받았는데 스캔을 통째로
      막으면 모의 보유마저 못 훑고, 반대로 조용히 넘어가면 고객은 **실계좌
      보유까지 훑었다**고 읽는다(§178).
    */
    const [paperRes, serverRes] = await Promise.allSettled([
      api.getMyPaperHoldingsSymbols(),
      api.getHoldings(),
    ]);
    if (paperRes.status === 'rejected' && serverRes.status === 'rejected') {
      setMerged(EMPTY_MERGED);
      /*
        ★둘 다 못 읽은 회에 «한쪽만» 말하지 않는다(§178 · 조각 ᵈʳᵛ-h⁴ᶜ)★ 종전에는
        계좌 쪽 사유를 `''` 로 비워, 화면에 「모의투자 보유를 불러오지 못했습니다」
        한 줄만 서고 **계좌 보유도 못 읽었다는 사실은 한 글자도 안 떴다.** 고객은
        계좌 쪽은 멀쩡히 읽혔다고 읽는다. 이제 못 읽은 쪽마다 사유를 적는다.
      */
      setHoldingsError(humanError(paperRes.reason, '모의투자 보유를 불러오지 못했습니다'));
      setLiveHoldingsError(humanError(serverRes.reason, '계좌 보유를 불러오지 못했습니다'));
      // 응답 자체가 없는 회다 — 지난 응답의 헤더로 지금 일을 말하지 않는다(§178).
      setLiveUnreachable(null);
      setScope((cur) => (cur === 'holdings' ? 'universe' : cur));
      /*
        ★사유를 여기서 버리지 않는다(§178 · 조각 ᵈʳᵛ-h⁴ᵇ)★ 스캔을 보내지 못한 회에
        결과 상자가 할 말을 **지금 아는 것으로** 지어 부르는 쪽에 돌려준다. 종전에는
        `null` 만 돌려줘서, 부르는 쪽이 어느 회든 「잠시 후 다시 시도해 주세요」 한 줄을
        세웠다 — 세션이 풀린 회에는 눌러도 돌아오지 않는 말이다.
      */
      return { ok: false as const, blockedNote: holdingsScanBlockedNote(paperRes.reason, serverRes.reason) };
    }
    const paper = paperRes.status === 'fulfilled' ? paperRes.value.data : null;
    const server: ServerHolding[] =
      serverRes.status === 'fulfilled' ? (serverRes.value.data ?? []) : [];
    /*
      ★200 이어도 «전부» 가 아닐 수 있다(조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ²ᵇ)★ 가동 중인데 런타임이
      안 붙었거나 조회가 터진 계좌를 백엔드가 `continue` 로 건너뛰고 그 수를
      헤더로 싣는다. 종전에는 `serverRes.value.headers` 를 통째로 버려서, 그 계좌
      종목이 **스캔에서 조용히 빠지고도** 화면에 한 글자도 안 떴다.
      요청이 아예 실패한 회는 헤더가 없으므로 `null` 이다.
    */
    const unreachable =
      serverRes.status === 'fulfilled'
        ? unreachableHoldingAccounts(serverRes.value.headers ?? null)
        : null;
    setLiveUnreachable(unreachable);
    const next = mergeHoldingScope(
      paper?.symbols ?? [],
      paper?.unsupported ?? [],
      server,
      (code) => CODE_TO_NAME[code.toUpperCase()] || code,
    );
    setMerged(next);
    const paperErr =
      paperRes.status === 'rejected'
        ? humanError(paperRes.reason, '모의투자 보유를 불러오지 못했습니다')
        : '';
    setHoldingsError(paperErr);
    const liveErr =
      serverRes.status === 'rejected'
        ? humanError(serverRes.reason, '계좌 보유를 불러오지 못했습니다')
        : '';
    setLiveHoldingsError(liveErr);
    /*
      ★못 읽은 쪽의 사유를 스캔 갈래에도 돌려준다(§178 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ʰˢ)★ 종전에는
      `liveError` 만 실어 보내서, 스캔 직전에 한쪽이 터진 회에도 「어느 쪽에도 보유가
      없다」는 **단언**이 그대로 섰다. 0종목은 「없다」가 아니라 「못 셌다」다.
    */
    return { ok: true as const, merged: next, paperError: paperErr, liveError: liveErr, unreachable };
  }, []);

  useFocusEffect(useCallback(() => {
    loadRegistered();
    loadWatch();
    loadHoldings();
  }, [loadRegistered, loadWatch, loadHoldings]));

  /*
    서버가 이번 보유 응답에서 **묻지도 않은** 실계좌.
    ★새 요청이 0건이다★ 계좌 목록은 이 화면이 이미 쓰는 스토어에 있다.
    ★못 읽은 회는 «멈춘 계좌 없음» 이 아니다(§178)★ 스토어는 실패하면 목록을
    `[]` 로 비우고 `error` 를 적는다 — 그 회와 아직 받는 중인 회는 `null` 로 넘겨
    아무 말도 하지 않는다.
  */
  /*
    ★목록을 «못 읽은» 회와 「계좌가 없다」를 가른다(§178)★ 아래 `unaskedLive` 는
    못 읽은 회에 `null` 을 **제대로** 넘기는데, `unaskedLiveInstances(null)` 의 결과도
    `[]` 다 — 그래서 `canClaimNoHoldingsAnywhere` 가 참이 되어 화면이 「모의투자·계좌
    어느 쪽에도 보유종목이 없다」고 **단언**했다. 계좌가 몇 개인지 물어본 적조차 없는
    회에 한 말이다. PC 에 난 같은 거짓은 `e72eb0a55` 에서 고쳤고 이것이 그 쌍둥이다.
  */
  const liveAccountsKnown =
    instancesError === null && !(instancesLoading && instances.length === 0);
  const unaskedLive = useMemo(
    () => unaskedLiveInstances(liveAccountsKnown ? instances : null),
    [instances, liveAccountsKnown],
  );
  /** 계좌 목록 «자체» 를 못 읽은 회의 한 줄. 읽었으면 `null`(0픽셀). */
  const liveAccountsUnknown = useMemo(
    () => liveAccountsUnknownNote(liveAccountsKnown, instancesError),
    [liveAccountsKnown, instancesError],
  );

  /*
    포착 종목의 자산군 — 서버가 준 `asset` 을 그대로 옮긴다.
    ★'coin 이 아니면 국내주식' 으로 뭉개지 않는다★ 조건검색이 해외주식(AAPL)까지
    훑게 되면서 그 판정은 **AAPL 을 국내주식이라고 말하게 된다.** 라벨만 틀리는 게
    아니라 예약 매매가 국내주식 인스턴스로 등록되어 조용히 어긋난다(§178).
    모르는 값이면 국내주식으로 넘기지 않고 그대로 둔다.
  */
  const assetClassOf = (hit: ConditionHit): SelectedAssetClass =>
    hit.asset === 'coin' ? 'crypto' : hit.asset === 'us_stock' ? 'us_stock' : 'stock';
  const assetLabelOf = (hit: ConditionHit): string =>
    hit.asset === 'coin' ? '코인(원화마켓)' : hit.asset === 'us_stock' ? '해외주식' : '국내주식';

  /** 이 포착 종목이 이미 살아 있는 예약 매매로 잡혀 있나. 모르면 undefined. */
  const registeredOf = useCallback(
    (hit: ConditionHit): RegisteredInfo | undefined =>
      registered[regKey(
        hit.asset === 'coin' ? 'crypto' : hit.asset === 'us_stock' ? 'us_stock' : 'stock',
        hit.code,
      )],
    [registered],
  );

  const runScan = useCallback(async (t: Target, s: ScanScope = scope) => {
    setSelected(t);
    setScanning(true);
    setScanError('');
    setResult(null);
    try {
      const target =
        t.kind === 'preset'
          ? { preset_key: t.key }
          : { condition_id: Number(t.key.slice(5)) };
      // 관심종목 대상이면 목록을 실어 보낸다 — 서버는 그때 universe 를 무시한다.
      let symbols = s === 'watchlist' && watchlist.length ? watchlist : undefined;
      /*
        보유종목 대상이면 **실행 직전에 다시 읽는다.** 화면을 연 뒤 진입/청산한
        포지션이 스캔 대상과 어긋나면 고객은 이미 판 종목의 결과를 보게 된다.
      */
      if (s === 'holdings') {
        const fresh = await loadHoldings();
        if (!fresh.ok) {
          setScanError(fresh.blockedNote);
          return;
        }
        if (!fresh.merged.symbols.length) {
          /*
            ★한쪽을 «못 읽은» 회에 「없다」고 하지 않는다(§178 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ʰˢ)★
            칩 아래 고지는 이 회를 이미 가리는데(`!holdingsError && !liveHoldingsError`)
            스캔 갈래만 안 가려서, 계좌 보유 조회가 터진 회에 실계좌 종목을 들고 있는
            고객이 「어느 쪽에도 보유가 없다 — 매수해라」를 들었다. PC 는 이미 가른다
            (`ConditionSearchPanel.tsx:614`).
          */
          const unread = zeroHoldingsUnreadNote(fresh.paperError, fresh.liveError);
          // 훑을 수 없는 표기는 «읽힌» 쪽의 사실이라 못 읽은 회에도 같이 적는다.
          const unscannableLead = fresh.merged.unscannable.length
            ? `보유 ${fresh.merged.unscannable.length}종목이 모두 조건검색이 일봉을 받을 수 없는 종목입니다.`
            : '';
          setScanError(
            unread
              ? [unscannableLead, unread].filter(Boolean).join(' ')
              : unscannableLead
                ? `${unscannableLead} 훑을 수 있는 보유가 없습니다.`
                : canClaimNoHoldingsAnywhere(unaskedLive, fresh.unreachable, liveAccountsKnown)
                  ? '모의투자·계좌 어느 쪽에도 보유종목이 없습니다. 매수한 뒤 다시 시도해 주세요.'
                  // ★묻지 않은·못 물어본·목록을 못 읽은 계좌가 있으면 「없다」고 하지 않는다(§178)★
                  : `모의투자 보유가 없습니다. ${[
                      unaskedLiveScopeNote(unaskedLive),
                      unreachableLiveScopeNote(fresh.unreachable),
                      liveAccountsUnknown,
                    ].filter(Boolean).join(' ')}`,
          );
          return;
        }
        symbols = fresh.merged.symbols.map((h) => ({ code: h.code, name: h.name }));
        setScannedUnsupported(fresh.merged.unscannable);
        setScannedLiveMissing(fresh.liveError);
        setScannedPaperMissing(fresh.paperError);
        setScannedUnasked(unaskedLive);
        setScannedUnreachable(fresh.unreachable);
        setScannedAccountsUnknown(
          liveAccountsUnknownResultNote(liveAccountsKnown, instancesError),
        );
        const origins: Record<string, string> = {};
        for (const h of fresh.merged.symbols) origins[h.code.toUpperCase()] = originLabel(h.origins);
        setScannedOrigins(origins);
      } else {
        setScannedUnsupported([]);
        setScannedLiveMissing('');
        setScannedPaperMissing('');
        setScannedUnasked([]);
        setScannedUnreachable(null);
        setScannedAccountsUnknown(null);
        setScannedOrigins({});
      }
      setScannedScope(s);
      const { data } = await scanCondition(target, undefined, symbols);
      setResult(data);
    } catch (e: any) {
      // 외부 데이터 장애는 백엔드가 503 + 사유를 준다 — 그대로 적는다(§178).
      setScanError(humanError(e, '조건검색을 실행하지 못했습니다'));
    } finally {
      setScanning(false);
    }
  }, [scope, watchlist, loadHoldings, unaskedLive, liveAccountsKnown, liveAccountsUnknown, instancesError]);

  // 편집기 열기 — 내 조건식은 그대로, 프리셋은 '복제본'으로 연다(원본 불변).
  const openEditor = useCallback((t: Target | null) => {
    if (t === null) {
      setDraft({ name: '', universe: 'all', rules: [] });
    } else if (t.kind === 'mine') {
      setDraft({ id: t.id, name: t.name, universe: t.universe, rules: t.rules });
    } else {
      setDraft({
        name: `${t.name} (내 조건식)`,
        universe: t.universe,
        rules: t.rules,
        sourcePreset: t.presetKey ?? null,
      });
    }
    setEditorOpen(true);
  }, []);

  // 저장·삭제 후 — 목록을 다시 받고 **직전 결과는 버린다.** 조건이 바뀌었는데
  // 옛 결과를 그 이름 아래 그대로 두면 바뀐 조건의 결과인 척하게 된다(§178).
  const afterSave = useCallback(() => {
    setSelected(null);
    setResult(null);
    setScanError('');
    loadList();
  }, [loadList]);

  // 결과 줄을 누르면 시세 탭으로 넘긴다. 모르는 값은 0(미로딩)으로 넘기고
  // 시세 탭이 실시세로 채운다 — 여기서 등락률을 지어내지 않는다.
  const openInMarket = (hit: ConditionHit) => {
    const assetClass: SelectedAssetClass = assetClassOf(hit);
    setStock({
      code: hit.code,
      name: hit.name || hit.code,
      assetClass,
      price: hit.price ?? 0,
      change: 0,
      changePct: 0,
      volume: 0,
    });
    router.push('/(tabs)/market' as any);
  };

  /*
    조건검색 결과 → 예약 매매 등록 화면.

    ★자동으로 주문하지 않는다★ 여기서 하는 일은 **등록 화면을 열어 값을 채워 두는
    것뿐**이다. 실제 등록은 그 화면에서 고객이 조건을 검토하고, 법적 동의에 체크하고,
    서명한 뒤에야 이뤄진다(`scheduled-new.tsx`). 조건 충족 → 자동 주문 경로는 없다.

    ★진입 조건을 '즉시(시장가)' 로 채우지 않는다★ 포착 시점 가격을 진입가로 둔
    '가격이하' 로 채운다. 스캔 결과는 최대 수십 초 전 값이고, 화면을 여는 사이
    가격이 뛰었는데 시장가로 들어가면 고객이 보고 누른 가격이 아니게 된다.
    고객은 등록 화면에서 조건을 바꿀 수 있다.

    ★맞는 인스턴스가 없으면 미리 말한다★ 이 화면의 종목은 국내주식·해외주식 또는
    원화마켓 코인인데, 예약 매매의 자산군은 **인스턴스**가 정한다. 코인 인스턴스밖에
    없는데 국내주식을 들고 가면 등록 화면에서 자산군이 조용히 어긋난다.
  */
  const registerScheduled = async (hit: ConditionHit) => {
    const assetClass = assetClassOf(hit);
    const label = assetLabelOf(hit);
    const already = registeredOf(hit);

    /*
      ★맞는 계좌가 «없다» 고 말하기 전에 한 번 더 읽는다(§178 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ʳᵗ⁾)★
      스토어는 조회가 실패하면 목록을 `[]` 로 비우므로, `filter` 결과가 0건인 것은
      「이 자산군 계좌가 없다」가 아니라 「못 읽었다」일 수 있다. 못 읽은 회에
      [연결하러 가기] 를 내면 이미 걸어 둔 계좌를 **또 만들게 한다.**
    */
    let known = liveAccountsKnown;
    let why: string | null = instancesError;
    let matchCount = instances.filter((i) => i.asset_class === assetClass).length;
    if (matchCount === 0 && !known) {
      const re = await rereadInstances();
      known = re.error === null;
      why = re.error;
      matchCount = re.instances.filter((i) => i.asset_class === assetClass).length;
    }

    const target = registerScheduledTargetView({
      matchCount,
      accountsKnown: known,
      reason: why,
      assetLabel: label,
      itemLabel: hit.name || hit.code,
    });
    if (target.kind !== 'ready') {
      Alert.alert(target.title, target.body, [
        { text: '취소', style: 'cancel' },
        ...(target.showConnect
          ? [{ text: '연결하러 가기', onPress: () => router.push(INSTANCE_ADD_ROUTE as any) }]
          : []),
        ...(target.showAccounts
          ? [{ text: '계좌 목록 보기', onPress: () => router.push(INSTANCE_LIST_ROUTE as any) }]
          : []),
      ]);
      return;
    }

    const openForm = () => {
      router.push({
        pathname: '/scheduled-new',
        params: {
          preset_symbol: hit.code,
          preset_symbol_name: hit.name || hit.code,
          preset_entry_price: String(hit.price ?? 0),
          preset_asset_class: assetClass,
        },
      } as any);
    };

    /*
      ★이미 등록해 둔 종목이면 먼저 말한다★ 백엔드는 같은 종목의 중복 등록을
      막지 않는다 — 그대로 등록하면 진입 주문이 **두 벌** 걸리고, 둘 다 체결되면
      의도한 두 배 규모로 들어간다. 막지는 않는다(분할 진입은 고객의 선택일 수
      있다). 다만 모르고 누르지는 않게 한다.
    */
    if (already) {
      const statusText = SCHEDULED_STATUS_LABEL[already.status] ?? already.status;
      Alert.alert(
        '이미 예약 매매에 등록된 종목입니다',
        `${hit.name || hit.code} (${hit.code}) 는 이미 등록돼 있습니다 — ${statusText}.

` +
        '지금 또 등록하면 같은 종목에 예약이 두 건이 됩니다. ' +
        '둘 다 조건을 만족하면 각각 주문이 나갑니다.',
        [
          { text: '취소', style: 'cancel' },
          { text: '등록된 것 보기', onPress: () => router.push('/(tabs)/scheduled' as any) },
          { text: '그래도 등록', style: 'destructive', onPress: openForm },
        ],
      );
      return;
    }

    Alert.alert(
      '예약 매매 등록 화면 열기',
      `${hit.name || hit.code} (${hit.code})
` +
      `포착 시점 가격 ${fmtNum(hit.price)} 을 진입가(가격이하)로 채웁니다.

` +
      '지금 등록되는 것은 아닙니다 — 다음 화면에서 조건을 확인하고 동의·서명해야 등록됩니다.',
      [
        { text: '취소', style: 'cancel' },
        { text: '열기', onPress: openForm },
      ],
    );
  };

  // 등록 여부를 아직 모를 때 결과 아래에 적을 줄('known' 이면 null — 배지가 답이다).
  const regNote = regStateNote(regState, regFailNote);
  // 그 줄이 «가라» 고 말하는 회에만 채워진다 — 읽는 중이면 `null` 이다.
  const regAction = regStateAction(regState);

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{ title: CONDITION_SEARCH_SCREEN_TITLE, headerStyle: { backgroundColor: Colors.background } }}
      />
      <ScrollView
        contentContainerStyle={{ padding: Spacing.lg, paddingBottom: Spacing.xl * 2 }}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => {
              loadRegistered();
              return selected ? runScan(selected) : loadList();
            }}
            tintColor={Colors.textSecondary}
          />
        }
      >
        {/* 고지 — 결과보다 위에 둔다 */}
        {!!notice && (
          <View style={styles.noticeBox}>
            <Ionicons name="information-circle-outline" size={14} color={Colors.textSecondary} />
            <Text style={[styles.noticeText, noticeLH]}>{notice}</Text>
          </View>
        )}

        {/* 스캔 대상 — 유니버스(상위 200) 밖의 내 종목에 닿는 유일한 길 */}
        <Text style={[styles.sectionTitle, { marginBottom: Spacing.sm }]}>어디서 찾을까요</Text>
        <View style={styles.scopeRow}>
          <TouchableOpacity
            style={[styles.scopeChip, scope === 'universe' && styles.scopeChipOn]}
            onPress={() => {
              setScope('universe');
              if (selected) runScan(selected, 'universe');
            }}
            disabled={scanning}
          >
            <Text style={[styles.scopeChipText, scope === 'universe' && styles.scopeChipTextOn]}>
              거래대금 상위
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.scopeChip,
              scope === 'watchlist' && styles.scopeChipOn,
              !watchlist.length && styles.scopeChipOff,
            ]}
            onPress={() => {
              setScope('watchlist');
              if (selected) runScan(selected, 'watchlist');
            }}
            disabled={scanning || !watchlist.length}
          >
            <Text
              style={[
                styles.scopeChipText,
                scope === 'watchlist' && styles.scopeChipTextOn,
                !watchlist.length && styles.scopeChipTextOff,
              ]}
            >
              {watchScopeChipLabel(watchState, watchlist.length)}
            </Text>
          </TouchableOpacity>
          {/* 내 보유종목 — 관심종목과 다른 목록이다(들고 있어도 별표를 안 담은 종목이 있다) */}
          <TouchableOpacity
            style={[
              styles.scopeChip,
              scope === 'holdings' && styles.scopeChipOn,
              !merged.symbols.length && styles.scopeChipOff,
            ]}
            onPress={() => {
              setScope('holdings');
              if (selected) runScan(selected, 'holdings');
            }}
            disabled={scanning || !merged.symbols.length}
          >
            <Text
              style={[
                styles.scopeChipText,
                scope === 'holdings' && styles.scopeChipTextOn,
                !merged.symbols.length && styles.scopeChipTextOff,
              ]}
            >
              내 보유종목 {merged.symbols.length}
            </Text>
          </TouchableOpacity>
        </View>
        <Text style={[styles.scopeHelp, scopeHelpLH]}>
          {scope === 'holdings'
            ? `지금 들고 있는 ${merged.symbols.length}종목만 훑습니다`
              + (holdingScopeBreakdown(merged) ? ` (${holdingScopeBreakdown(merged)})` : '')
              + ' — "보유 중인 것 가운데 조건에 걸린 게 있나"(청산 판단)를 볼 때 씁니다.'
              + (merged.unscannable.length
                ? ` 보유 ${merged.unscannable.length}종목은 조건검색이 일봉을 받을 수 없어 훑지 못하며, 결과에 사유와 함께 적습니다.`
                : '')
            : scope === 'watchlist'
              ? '별표로 담아 둔 종목만 훑습니다. 거래대금 상위 200 밖의 종목도 여기서는 걸립니다.'
              : canClaimNoWatchlist(watchState) && watchlist.length === 0 && merged.symbols.length === 0
                ? '국내주식·코인 거래대금 상위 200종목 안에서만 찾습니다. 시세 화면에서 별표를 담거나 모의투자·실계좌에서 매수하면 그 종목만 훑을 수 있습니다.'
                : '국내주식·코인 거래대금 상위 200종목 안에서만 찾습니다. 관심종목·보유종목으로 대상을 좁힐 수도 있습니다.'}
        </Text>
        {/* 관심종목을 못 읽었으면 사유를 적는다 — 칩에서 수를 뺀 이유가 화면에 있어야 한다 */}
        {!!watchScopeNote(watchState, watchFailNote) && (
          <Text style={[styles.scopeWarn, scopeWarnLH]}>{watchScopeNote(watchState, watchFailNote)}</Text>
        )}
        {/*
          못 받았으면 **못 받은 쪽마다** 사유를 적는다 — 칩의 '0' 을 '보유 없음' 으로
          읽게 두지 않는다(§178). 계좌 쪽«만» 못 받은 회에는 칩의 수가 모의뿐이라는
          꼬리말이 붙고, 둘 다 못 받은 회에는 칩에 남은 수가 없으므로 안 붙는다.
        */}
        {holdingsScopeFailNotes(holdingsError, liveHoldingsError).map((note) => (
          <Text key={note} style={[styles.scopeWarn, scopeWarnLH]}>{note}</Text>
        ))}
        {/*
          ★서버가 «묻지도 않은» 계좌★ 멈춰 둔 실계좌는 `/api/account/holdings` 가
          아예 묻지 않아 응답에 한 줄도 없다(200 이다). 이 줄이 없으면 칩의 수를
          「내 보유 전부」로 읽는다(§178). 요청 자체가 실패한 회는 위 줄이 이미
          말하고 있으므로 겹쳐 말하지 않는다.
        */}
        {!liveHoldingsError && !!unaskedLiveScopeNote(unaskedLive) && (
          <Text style={[styles.scopeWarn, scopeWarnLH]}>{unaskedLiveScopeNote(unaskedLive)}</Text>
        )}
        {/*
          ★«왜» 멈춰 있는지는 서버가 이미 적어 뒀다★ 위 줄은 「가동 중이 아니다」
          까지만 말한다. 그 계좌를 고객이 직접 멈춘 것인지, 서버가 증권사에 못 붙어
          못 띄운 것인지는 `stop_notice` 에 있다 — 계좌 화면까지 가지 않아도 되게
          여기서도 그대로 옮긴다(문구는 서버 것 한 벌이다). 사유가 없으면 0픽셀.
        */}
        {!liveHoldingsError && unaskedLiveStopReasons(unaskedLive).map((r) => (
          <Text key={`unasked-why-${r.id}`} style={[styles.scopeWarn, scopeWarnLH]}>
            {r.who} — {r.notice}
          </Text>
        ))}
        {/*
          ★가동 중인데 «물어보려다 터진» 계좌★ 위 줄들과 갈래가 다르다 — 그 계좌는
          멈춰 있지 않으므로 「시작하세요」가 답이 아니다. 응답은 200 이라 요청 실패
          줄도 안 서고, 그 계좌 종목은 스캔에서 조용히 빠진다. 계좌 이름은 헤더에
          못 실려 모르므로 수만 말한다(§178). 요청 자체가 실패한 회는 헤더가 없다.
        */}
        {!liveHoldingsError && !!unreachableLiveScopeNote(liveUnreachable) && (
          <Text style={[styles.scopeWarn, scopeWarnLH]}>{unreachableLiveScopeNote(liveUnreachable)}</Text>
        )}
        {/*
          ★계좌 목록 «자체» 를 못 읽은 회★ 위 줄들은 「읽지 못한 계좌가 이만큼 있다」를
          말한다 — 이 줄만이 **계좌가 몇 개인지조차 모른다**는 것을 말한다. 서버가 준
          사유가 있으면 그대로 싣고, 없으면(아직 받는 중인 회) 지어내지 않는다(§178).
        */}
        {!liveHoldingsError && !!liveAccountsUnknown && (
          <Text style={[styles.scopeWarn, scopeWarnLH]}>{liveAccountsUnknown}</Text>
        )}
        {!holdingsError && !liveHoldingsError && merged.symbols.length === 0 && (
          <Text style={[styles.scopeHelp, scopeHelpLH]}>
            {merged.unscannable.length
              ? `보유 ${merged.unscannable.length}종목이 모두 조건검색이 일봉을 받을 수 없는 종목이라 '내 보유종목'은 아직 쓸 수 없습니다.`
              : canClaimNoHoldingsAnywhere(unaskedLive, liveUnreachable, liveAccountsKnown)
                ? "모의투자·실계좌 어느 쪽에도 보유종목이 없어 '내 보유종목'은 아직 쓸 수 없습니다."
                /*
                  묻지 않은·못 물어본·목록을 못 읽은 계좌가 있으면 「없다」가 아니라
                  「모른다」다. 까닭은 바로 위 줄들이 이미 갈래별로 적었다 — 여기서는
                  **단정만 거둔다**(같은 말을 두 번 적지 않는다).
                */
                : "모의투자 보유가 없습니다. 위에 적힌 계좌의 보유는 있는지 없는지 확인되지 않았습니다."}
          </Text>
        )}
        <View style={{ marginBottom: Spacing.md }} />

        <View style={styles.listHead}>
          <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>조건식 고르기</Text>
          <TouchableOpacity style={styles.newBtn} onPress={() => openEditor(null)}>
            <Ionicons name="add" size={14} color={Colors.primary} />
            <Text style={styles.newBtnText}>새 조건식</Text>
          </TouchableOpacity>
        </View>

        {listState === 'loading' && (
          <View style={styles.center}>
            <ActivityIndicator color={Colors.textSecondary} />
          </View>
        )}

        {listState === 'error' && (
          <EmptyState
            icon="cloud-offline-outline"
            title="조건식을 불러오지 못했습니다"
            description={listError}
            actionLabel="다시 시도"
            onAction={loadList}
          />
        )}

        {listState === 'ready' && targets.length === 0 && (
          <EmptyState
            icon="funnel-outline"
            title="실행할 조건식이 없습니다"
            description="서버가 프리셋을 주지 않았습니다. 직접 만들거나 잠시 후 다시 시도해 주세요."
            actionLabel="조건식 만들기"
            onAction={() => openEditor(null)}
          />
        )}

        {targets.map((t) => {
          const on = selected?.key === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              style={[styles.condCard, on && styles.condCardActive]}
              onPress={() => runScan(t)}
              disabled={scanning}
            >
              <View style={styles.condHead}>
                <Text style={styles.condName}>{t.name}</Text>
                <View style={styles.badgeRow}>
                  {t.kind === 'mine' && (
                    <View style={[styles.badge, styles.badgeMine]}>
                      <Text style={styles.badgeMineText}>내 조건식</Text>
                    </View>
                  )}
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {UNIVERSE_LABEL[t.universe] ?? t.universe}
                    </Text>
                  </View>
                </View>
              </View>
              {!!t.description && <Text style={styles.condDesc}>{t.description}</Text>}
              <Text style={[styles.condRules, condRulesLH]}>
                {t.rules.map(ruleText).join('  ·  ')}
              </Text>
              <View style={styles.condFoot}>
                <Text style={styles.condRun}>
                  {on && scanning ? '실행 중…' : '눌러서 실행'}
                </Text>
                {/* 프리셋은 코드 상수라 수정 불가 — 복제만 연다(고칠 수 있는 척 금지) */}
                <TouchableOpacity
                  style={styles.editBtn}
                  onPress={() => openEditor(t)}
                  hitSlop={8}
                >
                  <Ionicons
                    name={t.kind === 'mine' ? 'create-outline' : 'copy-outline'}
                    size={13}
                    color={Colors.textSecondary}
                  />
                  <Text style={styles.editBtnText}>
                    {t.kind === 'mine' ? '수정·삭제' : '복제해서 편집'}
                  </Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          );
        })}

        {/* 결과 */}
        {(scanning || result || scanError) && (
          <>
            <Text style={[styles.sectionTitle, { marginTop: Spacing.xl }]}>
              결과{selected ? ` — ${selected.name}` : ''}
            </Text>

            {scanning && (
              <View style={styles.center}>
                <ActivityIndicator color={Colors.textSecondary} />
                <Text style={styles.dim}>
                  종목별 일봉을 받아 지표를 계산합니다. 처음 실행은 오래 걸릴 수 있습니다.
                </Text>
              </View>
            )}

            {!scanning && !!scanError && (
              <EmptyState
                icon="cloud-offline-outline"
                title="조건검색을 실행하지 못했습니다"
                description={scanError}
                actionLabel="다시 시도"
                onAction={() => selected && runScan(selected)}
              />
            )}

            {!scanning && !scanError && result && (
              <>
                {/* 유니버스를 밝힌다 — 시장 전체가 아니다 */}
                <Text style={styles.scanMeta}>
                  {UNIVERSE_LABEL[result.universe] ?? result.universe} {result.scanned}종목 중{' '}
                  <Text style={styles.scanMetaStrong}>{result.matched}종목</Text> 충족
                  {result.excluded > 0 ? ` · 데이터 부족 ${result.excluded}종목 제외` : ''}
                  {/*
                    ★어느 거래소 일봉인지★ 서버가 에코할 때만(코인을 실제로 훑은
                    회차) 붙는다. 빗썸·코인원 계좌 고객의 조건검색도 업비트의 일봉으로
                    도는데 화면이 그 말을 안 해서, 제 거래소 종목이 안 나오는 것을
                    조건식 탓으로 읽었다. PC 머리줄과 같은 꼴(` · <거래소> 일봉`).
                  */}
                  {conditionScanSourceNote(result.coin_exchange)
                    ? ` · ${conditionScanSourceNote(result.coin_exchange)}`
                    : ''}
                </Text>
                {/*
                  ★줄마다 굵게 찍히는 숫자가 무엇인지 말한다★ 이 화면은 스캔 응답을
                  한 번 받은 뒤 가격을 다시 받지 않는다(`setResult` 는 실행 한 자리뿐이고
                  폴링이 0줄이다). 켜 둔 채로 두면 아침 값이 오후까지 그대로 서 있다.
                  §178 — 「지금 시세가 아니다」로 단정하지 않고 「갱신되지 않는다」만 말하며,
                  못 읽은 시각은 지어내지 않는다(테스트가 못박는다).
                */}
                {result.items.length > 0 && (
                  <Text style={[styles.scanPriceNote, scanPriceNoteLH]}>
                    {scanPriceNote(result.generated_at)}
                  </Text>
                )}
                {/*
                  ★보낸 수와 훑은 수가 다르면 반드시 말한다★ 지정 종목 스캔은
                  일봉 소스가 없거나(해외주식·글로벌) 예산 안에 못 받은 종목이
                  빠진다. 안 말하면 고객은 '내 관심종목을 다 훑었는데 안 걸렸다'
                  고 읽는다(§178).
                */}
                {result.universe === 'custom' ? (
                  <>
                    <Text style={styles.dimSmall}>
                      {scannedScope === 'holdings' ? '보유종목' : '관심종목'}{' '}
                      {result.requested ?? result.scanned}종목을 보냈고{' '}
                      {result.scanned}종목을 훑었습니다.
                      {(result.truncated ?? 0) > 0
                        ? ` 한 번에 100종목까지라 ${result.truncated}종목은 이번에 빠졌습니다.`
                        : ''}
                    </Text>
                    {/* 모의투자 보유를 못 받은 채 훑은 회 — 아래 줄의 반대쪽이다(§178).
                        판정·문장은 `paperMissingScanResultNote` 한 벌이 쥔다. */}
                    {scannedScope === 'holdings'
                      && !!paperMissingScanResultNote(scannedPaperMissing, result.scanned) && (
                        <Text style={[styles.scopeWarn, scopeWarnLH]}>
                          {paperMissingScanResultNote(scannedPaperMissing, result.scanned)}
                        </Text>
                      )}
                    {/* 실계좌 보유를 못 받은 채 훑었으면 '전부 훑었다'고 읽히지 않게 적는다(§178) */}
                    {scannedScope === 'holdings' && !!scannedLiveMissing && (
                      <Text style={[styles.scopeWarn, scopeWarnLH]}>
                        이번 스캔에는 실계좌 보유가 빠져 있습니다 — {scannedLiveMissing}
                      </Text>
                    )}
                    {/* 가동 중이 아니라 **묻지도 않은** 계좌 — 스캔 시점에 잡아 둔 것이다 */}
                    {scannedScope === 'holdings' && !!unaskedLiveResultNote(scannedUnasked) && (
                      <Text style={[styles.scopeWarn, scopeWarnLH]}>{unaskedLiveResultNote(scannedUnasked)}</Text>
                    )}
                    {/* 물어보려다 터진 계좌 — 이 결과는 정말 그 계좌 없이 나온 것이다. */}
                    {scannedScope === 'holdings' && !!unreachableLiveResultNote(scannedUnreachable) && (
                      <Text style={[styles.scopeWarn, scopeWarnLH]}>{unreachableLiveResultNote(scannedUnreachable)}</Text>
                    )}
                    {/*
                      ★스캔이 «계좌 목록을 못 읽은 채» 돌았던 회★ 스캔 시점에 잡아 둔
                      문장이다 — 뒤에 목록을 읽어도 이 결과는 그 계좌 없이 나온 것이다.
                    */}
                    {scannedScope === 'holdings' && !!scannedAccountsUnknown && (
                      <Text style={[styles.scopeWarn, scopeWarnLH]}>{scannedAccountsUnknown}</Text>
                    )}
                    {/* 그 계좌가 «왜» 멈춰 있었는지 — 스캔 시점에 서버가 적어 둔 문장 그대로 */}
                    {scannedScope === 'holdings'
                      && unaskedLiveStopReasons(scannedUnasked).map((r) => (
                        <Text key={`scanned-why-${r.id}`} style={[styles.scopeWarn, scopeWarnLH]}>
                          {r.who} — {r.notice}
                        </Text>
                      ))}
                    {/*
                      훑을 수 없어 **아예 보내지도 못한** 보유 — 보낸 적이 없으므로
                      서버 응답의 `unsupported` 에는 담기지 않는다. 여기서 말하지
                      않으면 고객은 자기 선물 포지션을 '훑었는데 안 걸린 것'으로
                      읽는다(§178).
                    */}
                    {scannedScope === 'holdings' && scannedUnsupported.length > 0 && (
                      <View style={styles.unsupBox}>
                        <Text style={styles.unsupTitle}>
                          훑지 못한 보유 {scannedUnsupported.length}종목
                        </Text>
                        {scannedUnsupported.map((u) => (
                          <Text key={u.code} style={[styles.unsupLine, unsupLineLH]}>
                            · {u.name}
                            {u.detail ? ` · ${u.detail}` : ''} — {u.reason}
                          </Text>
                        ))}
                      </View>
                    )}
                    {(result.unsupported?.length ?? 0) > 0 && (
                      <View style={styles.unsupBox}>
                        <Text style={styles.unsupTitle}>
                          훑지 못한 {result.unsupported!.length}종목
                        </Text>
                        {result.unsupported!.map((u) => (
                          <Text key={u.code} style={[styles.unsupLine, unsupLineLH]}>
                            · {u.name || u.code} — {u.reason}
                          </Text>
                        ))}
                      </View>
                    )}
                  </>
                ) : (
                  <Text style={styles.dimSmall}>
                    시장 전체가 아니라 위 유니버스 안에서만 찾습니다.
                  </Text>
                )}

                {result.items.length === 0 ? (
                  <>
                    {/*
                      ★`(AND)` 를 지웠다 — 군더더기였다★ 「모든 조건을 함께 만족」이
                      이미 그 뜻이다. 0건 화면은 고객이 **왜 안 뽑혔는지**를 읽는
                      자리라 영문 불연산자를 괄호로 덧대면 같은 말을 두 번 읽힌다.
                      뜻은 종전 그대로고 글자만 짧아진다(폭 위험 0).
                    */}
                    <EmptyState
                      icon="funnel-outline"
                      title="조건을 충족한 종목이 없습니다"
                      description={`${result.scanned}종목을 확인했지만 모든 조건을 함께 만족한 종목이 없습니다.`}
                      style={{ marginTop: Spacing.md }}
                    />
                    {/*
                      ★0건일 때가 그 말이 가장 필요한 자리다★ 원인을 단정하지는
                      않는다(조건이 까다로워 0건일 수도 있다) — 훑은 범위만 적는다(§178).
                    */}
                    {!!conditionScanScopeNote(result.coin_exchange) && (
                      <Text style={[styles.scanScopeNote, scanScopeNoteLH]}>
                        {conditionScanScopeNote(result.coin_exchange)}
                      </Text>
                    )}
                  </>
                ) : (
                  result.items.map((hit) => {
                    const already = registeredOf(hit);
                    return (
                    <TouchableOpacity
                      key={`${hit.asset}:${hit.code}`}
                      style={styles.hitRow}
                      onPress={() => openInMarket(hit)}
                    >
                      <View style={styles.hitHead}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.hitName}>{hit.name || hit.code}</Text>
                          {/*
                            ★'coin 이 아니면 국내' 로 뭉개지 않는다★ 조건검색은
                            해외주식(AAPL)까지 훑는다 — 그 판정은 AAPL 을 '국내'
                            라고 말한다(§178). 위 `assetLabelOf` 한 벌을 쓴다.
                          */}
                          <Text style={styles.hitCode}>
                            {assetLabelOf(hit)} · {hit.code}
                            {/*
                              보유종목 스캔이면 **어느 계좌의 보유인지** 함께 낸다.
                              합치기만 하고 표시가 없으면 고객은 모의 보유를
                              실계좌로 읽는다.
                            */}
                            {scannedScope === 'holdings' && scannedOrigins[hit.code.toUpperCase()]
                              ? ` · ${scannedOrigins[hit.code.toUpperCase()]} 보유`
                              : ''}
                          </Text>
                        </View>
                        <View style={styles.hitPriceCol}>
                          <Text style={styles.hitPrice}>{fmtNum(hit.price)}</Text>
                          {/* 폰에는 마우스가 없어 열 이름을 숨길 곳이 없다 — 숫자 밑에 적는다 */}
                          <Text style={styles.hitPriceLabel}>{SCAN_PRICE_LABEL}</Text>
                        </View>
                      </View>
                      {/*
                        이미 예약해 둔 종목이면 줄에서 바로 보인다 — 같은 조건은
                        같은 종목을 계속 잡으므로, 표시가 없으면 두 번 등록한다.
                        눌러서 예약 매매 목록으로 갈 수 있다.
                      */}
                      {!!already && (
                        <TouchableOpacity
                          style={styles.regBadge}
                          onPress={() => router.push('/(tabs)/scheduled' as any)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <Ionicons name="checkmark-circle" size={12} color={Colors.warning} />
                          <Text style={styles.regBadgeText}>
                            예약 매매에 등록됨 ·{' '}
                            {SCHEDULED_STATUS_LABEL[already.status] ?? already.status}
                          </Text>
                        </TouchableOpacity>
                      )}
                      {/* 왜 걸렸는지 — 근거값 없이 종목만 주지 않는다 */}
                      <View style={styles.evidenceRow}>
                        {Object.entries(hit.evidence ?? {}).map(([k, v]) => (
                          <View key={k} style={styles.evidenceChip}>
                            <Text style={styles.evidenceText}>
                              {indicatorLabel(k)} {fmtNum(v)}
                            </Text>
                          </View>
                        ))}
                      </View>
                      {/*
                        포착한 종목으로 할 수 있는 일. 줄 전체를 누르면 시세로 가고,
                        여기서 예약 매매 등록 화면을 연다. ★버튼은 등록 화면을 열
                        뿐이며 주문을 내지 않는다★ — 문구도 '등록'이 아니라 '등록하기'
                        가 아닌 '예약 매매 등록'이라 적고, 다음 화면에서 동의·서명한다.
                      */}
                      <View style={styles.hitActions}>
                        <TouchableOpacity
                          style={styles.hitActionBtn}
                          onPress={() => registerScheduled(hit)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <Ionicons name="calendar-outline" size={13} color={Colors.primary} />
                          <Text style={styles.hitActionText}>
                            {already ? '한 건 더 등록' : '예약 매매 등록'}
                          </Text>
                        </TouchableOpacity>
                        <Text style={styles.hitActionHint}>줄을 누르면 시세로 이동</Text>
                      </View>
                    </TouchableOpacity>
                    );
                  })
                )}

                {/*
                  §178 — 목록을 못 받았거나 **아직 받는 중**이면 그 사실을 말한다.
                  이 줄이 없으면 배지가 안 보이는 것을 고객이 '등록된 게 없다' 로 읽는다.
                  ★왜 못 받았는지까지 적는다★ 사유를 지어내지 않고 받은 말을 그대로
                  전한다(`scheduledRegNote.ts`).
                  ★«가서 찾아라» 로 끝내지 않는다(조각 ᵈʳᵛ-o¹ᵇ⁹)★ 「예약 매매」 는
                  탭이 아니라 「시스템」 탭 안의 카드라, 글만 적으면 고객이 탭줄에서
                  그 이름을 찾다 못 찾는다 — 그 자리에서 곧장 보내는 버튼을 둔다.
                */}
                {regNote && result.items.length > 0 && (
                  <>
                    <Text style={[styles.regUnknown, regUnknownLH]}>{regNote}</Text>
                    {regAction && (
                      <TouchableOpacity
                        style={styles.regGoBtn}
                        onPress={() => router.push(regAction.route as any)}
                        accessibilityRole="button"
                        accessibilityLabel={regAction.label}
                      >
                        <Ionicons name="calendar-outline" size={13} color={Colors.primary} />
                        <Text style={styles.regGoText}>{regAction.label}</Text>
                      </TouchableOpacity>
                    )}
                  </>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>

      <ConditionEditorModal
        visible={editorOpen}
        draft={draft}
        onClose={() => setEditorOpen(false)}
        onSaved={afterSave}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  center: { paddingVertical: Spacing.xl, alignItems: 'center', gap: Spacing.md },
  sectionTitle: {
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    color: Colors.textPrimary,
    marginBottom: Spacing.md,
  },
  noticeBox: {
    flexDirection: 'row',
    gap: Spacing.sm,
    alignItems: 'flex-start',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  // ★줄 높이는 여기 안 적는다★ 화면이 `noticeLH` 로 배율만큼 곱해 준다
  //   (`lib/conditionNoticeLineHeight`) — 두 곳에 적으면 갈린다.
  noticeText: { flex: 1, fontSize: FontSize.xs, color: Colors.textSecondary },
  condCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  condCardActive: { borderColor: Colors.primary },
  condHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  condName: { flex: 1, fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  badgeRow: { flexDirection: 'row', gap: Spacing.xs },
  badge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
  },
  badgeText: { fontSize: FontSize.xxs, color: Colors.textSecondary },
  badgeMine: { backgroundColor: Colors.primary },
  badgeMineText: { fontSize: FontSize.xxs, color: '#fff', fontWeight: FontWeight.bold },
  condDesc: { fontSize: FontSize.xs, color: Colors.textSecondary, marginTop: Spacing.xs },
  // ★줄 높이는 여기 안 적는다★ 화면이 `condRulesLH` 로 배율만큼 곱해 준다
  //   (`lib/conditionRulesLineHeight`) — 두 곳에 적으면 갈린다.
  condRules: { fontSize: FontSize.xxs, color: Colors.textMuted, marginTop: Spacing.sm },
  condRun: { fontSize: FontSize.xxs, color: Colors.primary, marginTop: Spacing.sm },
  condFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  editBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: Spacing.sm },
  editBtnText: { fontSize: FontSize.xxs, color: Colors.textSecondary },
  scopeRow: { flexDirection: 'row', gap: Spacing.sm },
  scopeChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  scopeChipOn: { borderColor: Colors.primary, backgroundColor: Colors.primary },
  scopeChipOff: { opacity: 0.5 },
  scopeChipText: { fontSize: FontSize.xxs, color: Colors.textSecondary },
  scopeChipTextOn: { color: '#fff', fontWeight: FontWeight.bold },
  scopeChipTextOff: { color: Colors.textMuted },
  // 대상 안내문 — 여러 줄이 이어질 수 있어 아래 여백을 따로 준다(dimSmall 은 자체 여백을 갖는다).
  // ★줄 높이는 여기 안 적는다★ 화면이 `scopeHelpLH` 로 배율만큼 곱해 준다
  //   (`lib/conditionScopeHelpLineHeight`) — 두 곳에 적으면 갈린다.
  scopeHelp: { fontSize: FontSize.xxs, color: Colors.textMuted, marginTop: 2 },
  // ★줄 높이는 여기 안 적는다★ 화면이 `scopeWarnLH` 로 배율만큼 곱해 준다
  //   (`lib/conditionScopeWarnLineHeight`) — 두 곳에 적으면 갈린다.
  scopeWarn: { fontSize: FontSize.xxs, color: Colors.warning, marginTop: 2 },
  // 0건 화면 밑 «훑은 범위» 한 줄 — PC 는 amber-300/80 이다(경고색과 같은 자리).
  // ★줄 높이는 여기 안 적는다★ 화면이 `scanScopeNoteLH` 로 배율만큼 곱해 준다
  //   (`lib/conditionScanScopeNoteLineHeight`) — 두 곳에 적으면 갈린다.
  scanScopeNote: {
    fontSize: FontSize.xxs,
    color: Colors.warning,
    marginTop: Spacing.sm,
    textAlign: 'center' as const,
  },
  unsupBox: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    marginBottom: Spacing.md,
  },
  unsupTitle: { fontSize: FontSize.xxs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  // ★줄 높이는 여기 안 적는다★ 화면이 `unsupLineLH` 로 배율만큼 곱해 준다
  //   (`lib/conditionUnsupLineLineHeight`) — 두 곳에 적으면 갈린다.
  unsupLine: { fontSize: FontSize.xxs, color: Colors.textMuted, marginTop: 2 },
  listHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  newBtnText: { fontSize: FontSize.xxs, color: Colors.primary, fontWeight: FontWeight.bold },
  scanMeta: { fontSize: FontSize.xs, color: Colors.textSecondary },
  // ★줄 높이는 여기 안 적는다★ 화면이 `scanPriceNoteLH` 로 배율만큼 곱해 준다
  //   (`lib/conditionScanPriceNoteLineHeight`) — 두 곳에 적으면 갈린다.
  scanPriceNote: { fontSize: FontSize.xxs, color: Colors.textMuted, marginTop: 2 },
  scanMetaStrong: { color: Colors.textPrimary, fontWeight: FontWeight.bold },
  dim: { fontSize: FontSize.xs, color: Colors.textMuted, textAlign: 'center', paddingHorizontal: Spacing.lg },
  dimSmall: { fontSize: FontSize.xxs, color: Colors.textMuted, marginTop: 2, marginBottom: Spacing.md },
  hitRow: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
  },
  hitHead: { flexDirection: 'row', alignItems: 'center' },
  hitName: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  hitCode: { fontSize: FontSize.xxs, color: Colors.textMuted, marginTop: 2 },
  hitPriceCol: { alignItems: 'flex-end' },
  hitPrice: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  hitPriceLabel: { fontSize: FontSize.xxs, color: Colors.textMuted, marginTop: 1 },
  evidenceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: Spacing.sm },
  hitActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.sm,
  },
  hitActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    // 폰에서 눌리려면 글자 높이만으로는 모자란다 — 세로 여백을 준다.
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  hitActionText: { fontSize: FontSize.xxs, color: Colors.primary, fontWeight: FontWeight.semibold },
  hitActionHint: { fontSize: FontSize.xxs, color: Colors.textMuted },
  evidenceChip: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
  },
  evidenceText: { fontSize: FontSize.xxs, color: Colors.textSecondary },
  // 이미 등록된 종목 표시. 손익 색(빨강·파랑)을 쓰지 않는다 — 등록 사실은
  // 좋은 일도 나쁜 일도 아니고, 방향을 암시하면 추천으로 읽힌다(§178).
  regBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: Spacing.xs,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Colors.warningBg,
    borderWidth: 1,
    borderColor: Colors.warningBorder,
  },
  regBadgeText: { fontSize: FontSize.xxs, color: Colors.warning, fontWeight: FontWeight.semibold },
  regUnknown: {
    marginTop: Spacing.md,
    fontSize: FontSize.xxs,
    color: Colors.textMuted,
    // ★줄 높이는 여기 안 적는다★ 화면이 `regUnknownLH` 로 배율만큼 곱해 준다
    //   (`lib/conditionRegUnknownLineHeight`) — 두 곳에 적으면 갈린다.
  },
  regGoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    marginTop: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  regGoText: { fontSize: FontSize.xs, color: Colors.primary, fontWeight: FontWeight.semibold },
});
