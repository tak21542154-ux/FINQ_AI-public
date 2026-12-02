import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Skeleton } from '@/src/ui';
import { scaledLineHeight } from '@/src/lib/scaledLineHeight';
import { CRYPTO_HOME_LINE_HEIGHTS } from '@/src/lib/cryptoHomeLineHeights';
import api from '../../src/api/client';
import {
  cryptoBalanceAgeNote,
  cryptoBalanceFailText,
  cryptoBalanceLabel,
  cryptoStatText,
  cryptoStrategyReloadStaleNotice,
  cryptoStrategySection,
  cryptoTickerAgeNote,
  cryptoTickerReloadAdopt,
  cryptoTickerReloadStaleNotice,
  cryptoTickerSection,
  CRYPTO_TICKER_ROUTE,
  type CryptoLoad,
} from '@/src/lib/cryptoHomeSections';
import {
  cryptoStrategyFocusReload,
  cryptoStrategyReloadAdopt,
  cryptoStrategyVenueLine,
  parseCryptoStrategies,
  strategyToggleUrl,
  type CryptoStrategyRow,
} from '@/src/lib/cryptoStrategyList';
import { useFocusEpoch } from '@/src/hooks/useFocusEpoch';
import { useTabRefresh } from '../../src/hooks/useTabRefresh';
import { cryptoEngineLostAfterToggle, cryptoStrategyStaleRun } from '@/src/lib/cryptoStrategyStaleRun';
import { cryptoStrategyCycleError } from '@/src/lib/cryptoStrategyCycleError';
import { cryptoPnlAfterToggle, cryptoStrategyPnlTotal } from '@/src/lib/cryptoStrategyPnlTotal';
import { cryptoStrategyShortcut } from '@/src/lib/cryptoStrategyShortcut';
import { cryptoToggleFailNote, CRYPTO_TOGGLE_FAIL_TITLE } from '@/src/lib/cryptoToggleFailNote';
import { cryptoToggleConfirm } from '@/src/lib/cryptoToggleConfirm';
import { openOrdersLeftNote, CRYPTO_STOP_ORDERS_LEFT_TITLE } from '@/src/lib/openOrdersLeft';
import { cryptoStopResultNote, CRYPTO_STOP_RESULT_TITLE } from '@/src/lib/cryptoStopResultNote';
import { costBasisNote } from '@/src/lib/coinCostBasisNote';
import { coinHoldingMarkNotes, coinHoldingRows } from '@/src/lib/coinHoldingRows';
import { balanceVenueChoices, venueChoiceHint } from '@/src/lib/coinBalanceVenueChoices';
import {
  asVenueCode,
  forgetVenue,
  getRememberedVenue,
  rememberVenue,
  restoredVenueNote,
  staleRememberedVenue,
} from '@/src/lib/coinBalanceVenueMemory';
import { cryptoKrQuotePath, cryptoKrRequeryVenue, cryptoKrVenueName } from '@/src/lib/cryptoKrVenue';

// 코인/전략 액센트 — 각 코인·전략의 관례 색 (Bitcoin 오렌지 등 외부 마크, 앱 테마 아님)
const BTC_ACCENT = '#F7931A';

// ─── Types ────────────────────────────────────────────────────────────────────
interface CoinTicker {
  symbol: string;
  name: string;
  price: number;
  change24h: number;
  volume24h: number;
}

// 전략 한 줄의 모양은 `src/lib/cryptoStrategyList.ts` 가 갖는다 — 여기 있던
// 선언(`type: 'grid'|'dca'|'breakout'`, `pnl24h: number`)은 **서버 응답과 달랐고**
// 그 차이가 화면을 죽였다. 그 파일 머리말에 실측이 적혀 있다.

interface CryptoBalance {
  total_krw: number;
  available_krw: number;
  // `valued_at_cost` — 서버가 현재가를 못 얻어 **매수가**로 평가한 건(조각 ㋔¹³).
  //   그 금액도 `total_krw` 에 섞이므로 화면이 알아야 한다(§178). 예전 서버는 안 준다.
  coins: { symbol: string; amount: number; valuation: number; valued_at_cost?: boolean }[];
  // 거래소 API 키가 연결돼 있는가. false 면 위 숫자는 **실잔고가 아니라 빈 상태**다.
  linked?: boolean;
  // 빈 상태의 사유(§178). 연결돼 있으면 null — 화면은 아무 문구도 붙이지 않는다.
  reason?: string | null;
  // ★이 숫자를 «어느 거래소 계좌»에서 읽었나★ 서버가 골라 읽으므로(조각 `695b4d6ec`
  //   의 `_resolve_balance_exchange`) 부르는 쪽은 알 수 없고 응답만이 안다.
  //   예전 서버는 안 준다 — 그때는 거래소를 말하지 않는다(§178).
  exchange?: string | null;
  // ★지금 연결해 둔 거래소 코드 전부★ 서버가 «고르지 않은» 회차에 화면이 고를 칸을
  //   세우는 유일한 근거다. 예전 서버는 안 준다 — 그때는 칸을 세우지 않는다.
  linked_exchanges?: string[] | null;
}

// ★서버가 보내는 유형을 전부 덮는다★ 종전에는 세 개뿐이라 변동성돌파
//   (`volatility_breakout`)·모멘텀 전략의 배지가 **빈칸**으로 그려졌다.
const STRATEGY_LABELS: Record<string, string> = {
  grid: '그리드',
  dca: 'DCA',
  breakout: '변동성돌파',
  momentum: '모멘텀',
  // 모르는 유형을 그럴듯한 이름으로 지어내지 않는다(§178).
  unknown: '기타',
};

// 전략 유형별 관례 액센트 (그리드=보라 / DCA=블루 / 변동성돌파=BTC 오렌지)
const STRATEGY_COLORS: Record<string, string> = {
  grid: '#9B59B6',
  dca: '#3498DB',
  breakout: '#F7931A',
  momentum: '#16A085',
  unknown: Colors.textMuted,
};

const COIN_EMOJI: Record<string, string> = {
  BTC: '₿',
  ETH: 'Ξ',
  XRP: '◈',
};

// ★§178 정직 원칙 — MOCK_TICKERS / MOCK_STRATEGIES / MOCK_BALANCE 제거됨★
//   이 상수들은 **초기 상태값**으로 쓰이고 있었다. 즉 화면을 열자마자
//   비트코인 93,500,000원 · 'BTC 그리드 전략 +2.1%' · 총자산 5,820,000원 같은
//   **가짜 시세·전략·잔고**가 먼저 렌더됐고, API 가 실패하면 그대로 남았다.
//   사용자가 자기 코인 잔고로 오인할 수 있는 상태였다.
//   이제 빈 상태로 시작하고, 조회 실패는 실패로 표시한다.
const EMPTY_BALANCE: CryptoBalance = { total_krw: 0, available_krw: 0, coins: [] };

// ─── Component ────────────────────────────────────────────────────────────────
export default function CryptoHomeScreen() {
  // ★큰글씨를 쓰는 고객의 사유 줄★ RN 은 `fontSize` 만 배율로 곱하고 `StyleSheet` 의
  //   `lineHeight` 는 안 곱한다 — 이 화면의 사유 다섯은 밑수가 전부 fs12/lh18(1.50)이라
  //   **130% 에서 한꺼번에** 한글 줄상자(1.3) 아래로 떨어져 줄끼리 붙었다. 배율 1 이하
  //   회차에는 한 픽셀도 안 바뀐다(`scaledLineHeight`). 값·폭 셈은 `cryptoHomeLineHeights`.
  const { fontScale } = useWindowDimensions();
  const balanceReasonLh = {
    lineHeight: scaledLineHeight(CRYPTO_HOME_LINE_HEIGHTS.balanceReason, fontScale),
  };
  const tickerAgeNoteLh = {
    lineHeight: scaledLineHeight(CRYPTO_HOME_LINE_HEIGHTS.tickerAgeNote, fontScale),
  };
  const pnlScopeNoteLh = {
    lineHeight: scaledLineHeight(CRYPTO_HOME_LINE_HEIGHTS.pnlScopeNote, fontScale),
  };
  const sectionNoticeHintLh = {
    lineHeight: scaledLineHeight(CRYPTO_HOME_LINE_HEIGHTS.sectionNoticeHint, fontScale),
  };
  const staleNoticeTextLh = {
    lineHeight: scaledLineHeight(CRYPTO_HOME_LINE_HEIGHTS.staleNoticeText, fontScale),
  };

  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tickers, setTickers] = useState<CoinTicker[]>([]);
  const [strategies, setStrategies] = useState<CryptoStrategyRow[]>([]);
  const [balance, setBalance] = useState<CryptoBalance>(EMPTY_BALANCE);
  // ★조회마다 성패를 따로 든다★ 종전에는 셋 중 하나라도 실패하면 켜지는 플래그
  //   하나(`loadError`)로 화면 전체를 그려, 시세 하나가 실패해도 **정상으로 받은
  //   잔고까지** `—` 로 덮었고 전략 조회 실패는 「실행 전략 0」이라는 계좌 사실로
  //   단정됐다. 세 조회는 서로 다른 라우트이므로 성패도 따로 말해야 한다(§178).
  const [tickerLoad, setTickerLoad] = useState<CryptoLoad>('ok');
  const [strategyLoad, setStrategyLoad] = useState<CryptoLoad>('ok');
  // ★목록만 다시 읽는 자리(토글 뒤 · 탭 복귀)가 실패했는가 (2026-09-14 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹²)★
  //   첫 조회의 성패(`strategyLoad`)와 다른 사실이다: 이 회차의 목록은 «받아 둔 것»이라
  //   그려지지만 **방금 것이 아니다.** 문장은 `cryptoStrategyReloadStaleNotice` 한 벌이 만든다.
  const [strategyReloadFailed, setStrategyReloadFailed] = useState(false);
  // ★«왜» 못 받았는지 (2026-09-14 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹²ᵃ)★ 위 플래그와 따로 든다 —
  //   던져진 값이 아예 없는 회차(`undefined`)가 있어 플래그 하나로는 못 가른다.
  //   인증 만료면 탭을 다시 오가도 영영 안 풀리는데, 사유를 버리면 그 말을 못 한다.
  const [strategyReloadErr, setStrategyReloadErr] = useState<unknown>(undefined);
  // ★시세만 다시 읽는 자리(탭 복귀)가 실패했는가 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ¹)★
  //   전략 쪽과 **같은 한 벌**이다 — 첫 조회의 성패(`tickerLoad`)와 다른 사실이고,
  //   문장은 `cryptoTickerReloadStaleNotice` 가 짓는다(여기서 짓지 않는다).
  const [tickerReloadFailed, setTickerReloadFailed] = useState(false);
  const [tickerReloadErr, setTickerReloadErr] = useState<unknown>(undefined);
  const [balanceLoad, setBalanceLoad] = useState<CryptoLoad>('ok');
  // ★이 총액을 «언제» 받았나 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹)★ 잔고를 다시 받는 길은
  //   마운트 한 번과 당겨 새로 고침뿐이다 — 탭 복귀 경로는 전략 목록 하나만 부른다.
  //   서버 시각이 아니라 **폰이 받은 시각**으로 든다(시계 오차가 나이에 안 끼게).
  //   한 번도 못 받았으면 `null` 이라 화면은 아무 말도 안 한다(§178).
  const [balanceAtMs, setBalanceAtMs] = useState<number | null>(null);
  // ★이 시세를 «언제» 받았나 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ)★ 받는 길은 셋이다 —
  //   마운트 · 당겨 새로 고침 · **탭 복귀**(`reloadTickersOnly` — 조각 ᵇ¹¹ᵃ¹). 잔고는
  //   키를 쓰는 비싼 호출이라 복귀 경로에 없지만 시세는 공개 조회라 얹었다. 그래도
  //   화면에 머무는 동안은 안 받으므로 나이 줄은 남는다(`CRYPTO_TICKER_STALE_AFTER_SEC`).
  const [tickerAtMs, setTickerAtMs] = useState<number | null>(null);
  // 나이를 다시 재는 시점. 폴링이 아니다 — 탭에 들어올 때와 새로 받은 때만 움직인다.
  const [ageNowMs, setAgeNowMs] = useState<number>(() => Date.now());
  // ★사유를 버리지 않는다★(조각 ㊳¹³ᵉ) `Promise.allSettled` 의 `reason` 은 이미
  //   '인증 만료' · 백엔드 `detail` · '서버가 응답하지 않습니다(절전에서 깨어나는 중)'
  //   을 들고 있는데, 종전에는 성패만 보고 그 값을 통째로 버려서 세 자리 모두
  //   「아래로 당겨 다시 시도」만 말했다 — 당겨도 안 풀리는 갈래에까지(§178).
  //   `undefined` 는 '던져진 값이 아예 없다' 는 뜻이고, 그때는 종전 문구 그대로다.
  const [tickerErr, setTickerErr] = useState<unknown>(undefined);
  const [strategyErr, setStrategyErr] = useState<unknown>(undefined);
  const [balanceErr, setBalanceErr] = useState<unknown>(undefined);
  // ★고객이 «고른» 거래소★ `null` 이면 종전 그대로 — 거래소를 말하지 않고 부르고
  //   서버가 `_resolve_balance_exchange` 로 정한다. 고객이 고른 회차에만 그 말을 싣는다.
  const [venue, setVenue] = useState<string | null>(null);
  // ★지금 그려 둔 시세 숫자가 «어느 거래소»의 것인가 (2026-09-11 · BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²²)★
  //   `venue`(고객이 «고른» 곳)와 다르다: 고른 적이 없어도 서버가 잔고를 읽은
  //   거래소를 응답으로 알려 주므로(`_resolve_balance_exchange`), 그 회차에는 그곳의
  //   시세를 다시 받아 그린다. 확인하지 못한 회차에는 `null` — 어디 값인지
  //   단정하지 않는다(§178).
  const [tickerVenue, setTickerVenue] = useState<string | null>(null);
  // ★고른 곳을 기억한다(2026-09-11 · BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ²)★ 위 `venue` 는 컴포넌트
  //   state 라 탭을 옮겼다 오면 `null` 로 돌아갔다 — 빗썸·코인원만 쓰는 고객은
  //   **올 때마다** 「업비트 API 키가 없다」를 먼저 보고 칩을 한 번 더 눌러야 했다.
  //   기기 저장은 비동기라, 답이 오기 «전»에 부르면 종전 기본값으로 한 번 부르고
  //   되살린 값으로 또 부른다 — 잔고가 눈앞에서 두 번 바뀐다. 그래서 첫 조회를 막는다.
  const [venueReady, setVenueReady] = useState(false);
  // 이번에 «되살려» 연 곳(고객이 직접 누른 것이 아니다). 그 사실을 한 줄로 말한다.
  const [restoredVenue, setRestoredVenue] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const remembered = await getRememberedVenue();
      if (!alive) return;
      if (remembered !== null) {
        setVenue(remembered);
        setRestoredVenue(remembered);
      }
      setVenueReady(true);
    })();
    return () => { alive = false; };
  }, []);

  // ★시세 번호 — 늦게 온 옛 답이 방금 받은 가격을 덮지 않게 센다 (2026-09-20 ·
  //   BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ¹)★ 시세를 쓰는 자리가 셋(첫 조회·되묻기·탭 복귀)이 되면서
  //   순서가 뒤집힐 길이 생겼다. 들일지의 판정은 `cryptoTickerReloadAdopt` 한 벌이 한다.
  const tickerSeq = useRef(0);

  const loadData = useCallback(async () => {
    // ★시세도 «내 거래소»에 묻는다 (2026-09-11 · BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²²)★
    //   백엔드 `/api/crypto/tickers` 는 이제 `exchange` 를 받는다(조각 ᵃ²ᵃ² · `20fa2fd41`).
    //   폰만 쿼리 없이 불러, 빗썸·코인원 고객은 바로 아래 잔고·호가와 **다른 거래소**의
    //   가격을 목록에서 봤다. 경로를 짓는 일은 `cryptoKrQuotePath` 한 벌이 한다 —
    //   시세 탭이 쓰는 그것이다(고른 적이 없으면 경로를 안 건드린다 = 종전 동작).
    const askedVenue = asVenueCode(venue);
    // 이 회차가 «가장 최근에 물은 시세» 다 — 도는 중이던 탭 복귀 재조회는 여기서 밀린다.
    const mySeq = ++tickerSeq.current;
    try {
      const [tickerRes, strategyRes, balanceRes] = await Promise.allSettled([
        api.get<CoinTicker[]>(cryptoKrQuotePath(CRYPTO_TICKER_ROUTE.path, venue)),
        api.get<unknown>('/api/crypto/strategies'),
        api.get<CryptoBalance>(
          venue ? `/api/crypto/balance?exchange=${encodeURIComponent(venue)}` : '/api/crypto/balance',
        ),
      ]);

      // ★내 답이 아직 «가장 최근» 일 때만 시세를 쓴다★ 그 사이 탭 복귀 재조회가
      //   더 새 값을 받아 두었으면 여기서 덮지 않는다(늦게 온 옛 답이다).
      const tickerMine = mySeq === tickerSeq.current;
      // ★§178★ 실패한 항목은 mock 으로 채우지 않고 비운다.
      if (tickerMine) setTickers(tickerRes.status === 'fulfilled' ? tickerRes.value.data : []);
      // ★서버는 배열이 아니라 `{ok,total,strategies[]}` 봉투를 준다★ 종전에는 그
      //   객체를 그대로 상태에 넣어, 바로 다음 렌더의 `strategies.filter(...)` 가
      //   TypeError 로 **코인 홈 탭을 통째로 날렸다**. 파서가 항상 배열을 보장한다.
      const strategyRows = strategyRes.status === 'fulfilled'
        ? parseCryptoStrategies(strategyRes.value.data)
        : null;
      setStrategies(strategyRows ?? []);
      setBalance(balanceRes.status === 'fulfilled' ? balanceRes.value.data : EMPTY_BALANCE);
      if (tickerMine) {
        setTickerLoad(tickerRes.status === 'fulfilled' ? 'ok' : 'failed');
        // 못 받은 회차에는 «받은 시각» 도 없다 — 옛 시각을 남겨 두면 그 나이가 거짓이 된다.
        setTickerAtMs(tickerRes.status === 'fulfilled' ? Date.now() : null);
        // 시세를 다 받아 온 회차다 — 「새로 못 받았다」는 여기서 끝난다.
        setTickerReloadFailed(false);
        setTickerReloadErr(undefined);
      }
      // 모양을 못 알아본 응답은 '0건' 이 아니라 '못 받았다' 다(§178).
      setStrategyLoad(strategyRows === null ? 'failed' : 'ok');
      // 셋을 다 받아 온 회차다 — 「새로 못 받았다」는 여기서 끝난다(실패면 그쪽이 말한다).
      setStrategyReloadFailed(false);
      setStrategyReloadErr(undefined);
      setBalanceLoad(balanceRes.status === 'fulfilled' ? 'ok' : 'failed');
      // 못 받은 회차에는 «받은 시각» 도 없다 — 옛 시각을 남겨 두면 그 나이가 거짓이 된다.
      setBalanceAtMs(balanceRes.status === 'fulfilled' ? Date.now() : null);
      setAgeNowMs(Date.now());
      if (tickerMine) setTickerErr(tickerRes.status === 'rejected' ? tickerRes.reason : undefined);
      // 조회는 성공했는데 모양을 못 알아본 경우에는 던져진 값이 없다 — 지어내지 않는다.
      setStrategyErr(strategyRes.status === 'rejected' ? strategyRes.reason : undefined);
      setBalanceErr(balanceRes.status === 'rejected' ? balanceRes.reason : undefined);
      if (tickerMine) setTickerVenue(askedVenue);

      // ★한 화면이 두 거래소를 말하지 않게 한다 (BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²²)★
      //   「지금 어느 거래소인가」의 답은 위 잔고 응답 «안»에 있어, 세 조회를 함께
      //   던지는 시점에는 아직 모른다. 그래서 고른 적이 없는 고객(빗썸만 연결한
      //   고객은 고를 칩조차 안 선다)은 시세만 업비트로 나갔다. 알고 난 지금 **시세
      //   하나만** 다시 묻는다 — 잔고는 이미 받았으므로 다시 부르지 않는다.
      //   다시 물어야 하는지의 판정은 `cryptoKrRequeryVenue` 한 벌이 한다:
      //   업비트 고객·예전 서버·조회 실패에는 `null` 이라 **추가 호출이 0건**이다.
      const knownVenue = balanceRes.status === 'fulfilled' ? balanceRes.value.data.exchange : null;
      const requery = cryptoKrRequeryVenue(venue, knownVenue);
      if (requery !== null) {
        try {
          const again = await api.get<CoinTicker[]>(cryptoKrQuotePath(CRYPTO_TICKER_ROUTE.path, requery));
          if (mySeq !== tickerSeq.current) return;
          setTickers(again.data);
          setTickerLoad('ok');
          // 그리고 있는 숫자가 **이 답**의 것이니 나이도 이 시각부터 센다.
          setTickerAtMs(Date.now());
          setTickerErr(undefined);
          setTickerVenue(requery);
        } catch (err) {
          if (mySeq !== tickerSeq.current) return;
          // ★처음 받은 업비트 값을 남겨 두지 않는다★ 그건 이 고객의 거래소가 아니다.
          //   다른 곳의 가격을 제 것처럼 보여 주느니 사유 있는 빈 상태를 낸다(§178).
          setTickers([]);
          setTickerLoad('failed');
          setTickerAtMs(null);
          setTickerErr(err);
          setTickerVenue(null);
        }
      }
    } catch (err) {
      const tickerMine = mySeq === tickerSeq.current;
      if (tickerMine) setTickers([]);
      setStrategies([]);
      setBalance(EMPTY_BALANCE);
      if (tickerMine) {
        setTickerVenue(null);
        setTickerLoad('failed');
        setTickerAtMs(null);
        setTickerReloadFailed(false);
        setTickerReloadErr(undefined);
      }
      setStrategyLoad('failed');
      setBalanceLoad('failed');
      setBalanceAtMs(null);
      setStrategyReloadFailed(false);
      setStrategyReloadErr(undefined);
      if (tickerMine) setTickerErr(err);
      setStrategyErr(err);
      setBalanceErr(err);
    } finally {
      setLoading(false);
    }
  }, [venue]);

  // 기기 저장의 답을 받은 뒤에 «한 번» 부른다(위 `venueReady` 주석의 이유).
  useEffect(() => { if (venueReady) loadData(); }, [loadData, venueReady]);

  // ★기억을 한 방향 문으로 만들지 않는다★ 골라 둔 거래소의 키를 나중에 끊으면
  //   화면은 계속 그곳을 실어 불러 **매번 빈 상태로** 열린다. 끊긴 것이 «확인되면»
  //   기억을 버리고 서버가 고르게 둔다 — 판정은 `staleRememberedVenue` 한 벌이 하고,
  //   안 잰 회차(조회 실패·예전 서버)에는 지우지 않는다(§178).
  //   `venue` 가 `null` 이 되면 위 조회가 거래소 없이 다시 돌므로 여기서 멈춘다.
  useEffect(() => {
    if (!staleRememberedVenue({ venue, load: balanceLoad, linked: balance.linked_exchanges })) return;
    setVenue(null);
    setRestoredVenue(null);
    void forgetVenue();
  }, [venue, balanceLoad, balance.linked_exchanges]);

  // ★탭에 돌아오면 전략 목록만 한 번 다시 읽는다 (2026-09-14 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹)★
  //   expo-router 는 탭을 옮겨도 이 화면을 언마운트하지 않는다. 그래서 돌아오면 몇 분
  //   전의 목록이 그대로 그려졌다 — 코인 전략의 켜짐/꺼짐은 **실거래소에 주문이 나가는
  //   상태**라, PC·어드민·다른 기기에서 멈춘 전략이 폰에서는 「켜짐」으로 남는다.
  //   부를지의 판정은 `cryptoStrategyFocusReload` 한 벌이 한다(여기서 짓지 않는다).
  //   ★`loadData` 가 아니다★ 그쪽은 시세·잔고까지 셋을 부르고 `loading` 을 켜 스켈레톤을
  //   깜빡인다. 늘어나는 호출은 **이 탭에 들어올 때 GET 한 번**이고 폴링이 아니다.
  const focusEpoch = useFocusEpoch();
  // 판정이 읽는 것은 「지금」의 첫 조회 상태다 — 이 값이 바뀐다고 다시 부르지 않는다.
  const loadingRef = useRef(loading);
  useEffect(() => { loadingRef.current = loading; }, [loading]);
  useEffect(() => {
    // ★목록을 다시 부르지 «않는» 회차에도 나이는 다시 잰다★ 고객이 다른 탭을 쓰다
    //   돌아온 그 순간이 바로 총액이 낡았는지 갈리는 자리다(호출은 0건 는다).
    setAgeNowMs(Date.now());
    if (cryptoStrategyFocusReload(focusEpoch, loadingRef.current) !== 'reload') return;
    // ★토글 번호를 «올리지 않는다»★ 고객이 누른 토글이 아니다. 지금 번호로 물어,
    //   묻는 사이에 [시작]·[중지] 가 끼어들면 그 답이 이긴다(`cryptoStrategyReloadAdopt`).
    void reloadStrategiesOnly(toggleSeq.current);
    // ★시세도 함께 다시 받는다 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ¹)★ 잔고를 여기서 안
    //   부르는 이유(서버가 거래소에 **키를 써서** 묻는 가장 비싼 호출)는 시세에 안 붙는다
    //   — `/api/crypto/tickers` 는 인증 없는 공개 시세다. 늘어나는 것은 **이 탭에 들어올
    //   때 GET 한 번**이고 폴링이 아니다. 나이 줄(`cryptoTickerAgeNote`)은 그대로 남는다
    //   — 고객이 이 화면에 머무는 동안은 어느 쪽이든 다시 받지 않는다.
    void reloadTickersOnly();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusEpoch]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };
  /* ★상단줄 [새로고침] 이 이 화면에서도 돈다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²³★
     이 화면은 탭바에 안 보이는 탭(`href: null`)이지만 헤더는 «탭바에 보이는 다섯»과
     똑같은 것을 쓴다(`app/(tabs)/_layout.tsx` 의 `screenOptions.header`). 걸어 두지
     않으면 그 아이콘이 회색으로 잠긴 채 남는다 — 당겨서-새로고침은 있는데 위 버튼만
     죽어 있는 꼴이다. ★새 조회를 짓지 않았다★ 거는 것은 바로 위 `RefreshControl` 이
     이미 쓰는 그 함수 그대로다. */
  useTabRefresh(onRefresh);

  // ★§178★ 조회는 성공했지만 **거래소 API 키가 없어** 잔고를 못 가져온 상태.
  //   예전에는 이 경우도 서버가 0 을 주고 화면이 "총 평가자산 0원 · 가용 0원 ·
  //   보유코인 0" 으로 그렸다 — 정상 조회된 빈 계좌와 구분이 안 됐다.
  //   조회 실패(`loadError`)와도 다르다: 다시 시도해도 소용없고, 할 일이 있다.
  const notLinked = balanceLoad === 'ok' && balance.linked === false;

  // ★§178★ 「총 평가자산」에 **매수가로 계산된 금액**이 섞였으면 그 사실을 말한다
  //   (조각 ㋔¹³). 폰에는 코인별 행이 없어 합계 한 줄이 전부라, 이 말이 없으면
  //   폴백이 섞인 총액과 전부 시세로 잰 총액이 화면에서 구분되지 않는다.
  //   폴백이 0건이면 `null` — 흔한 경우 화면은 종전 그대로다.
  const costNote = balanceLoad === 'ok' && !notLinked ? costBasisNote(balance.coins) : null;

  // ★⟪무슨 코인을 얼마나 들고 있는가⟫ — 이 화면이 0글자였던 자리다(2026-10-08)★
  //   서버는 코인마다 `symbol`·`amount`·`valuation`·`valued_at_cost` 를 늘 싣는데
  //   (`crypto.py` 의 `CoinBalance`), 폰이 그 배열의 원소를 읽는 자리는 위 각주와
  //   아래 「보유코인 N」 숫자뿐이어서 **어느 코인인지는 PC 프로그램을 켜야** 알았다.
  //   줄의 모양·순서·표식은 `coinHoldingRows` 한 벌이 갖는다 — 화면에서 짓지 않는다.
  //   조회 실패·미연결 회차에는 빈 배열이라 섹션 자체가 서지 않는다(§178).
  const holdingRows =
    balanceLoad === 'ok' && !notLinked ? coinHoldingRows(balance.coins) : [];
  const holdingNotes = coinHoldingMarkNotes(holdingRows);

  // ★§178 — 이 총액이 «지금 값» 인 척하지 않는다 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹)★
  //   판정·문장은 `cryptoBalanceAgeNote` 한 벌이 만든다(화면에서 짓지 않는다).
  //   막 받은 회차에는 `null` 이라 화면은 종전과 한 픽셀도 다르지 않다.
  const balanceAgeNote = cryptoBalanceAgeNote({
    load: balanceLoad, linked: !notLinked, loadedAtMs: balanceAtMs, nowMs: ageNowMs,
  });

  // ★§178 + 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ★ **지금 보고 있는 곳 말고 눌러서 옮겨 갈 거래소들.**
  //   업비트 없이 빗썸·코인원을 둘 다 연결한 고객은 서버가 (옳게) 고르지 않아
  //   영영 「업비트 API 키가 없다」만 봤다 — 키는 이미 연결돼 있는데도.
  //   조회가 실패한 회차에는 세우지 않는다: 그 응답의 목록은 **잰 것이 아니다**.
  const venueChoices = balanceLoad === 'ok' ? balanceVenueChoices(balance) : [];
  const venueHint = venueChoiceHint(venueChoices);
  // ★되살려 연 회차에는 그 사실을 말한다(§178)★ 종전 코인 홈은 «언제나» 서버가 고른
  //   곳으로 열려 「내가 안 골랐는데 왜 이 계좌인가」를 물을 일이 없었다. 서버가
  //   실제로 그곳에서 읽었을 때만 말한다 — 판정은 `restoredVenueNote` 한 벌이 한다.
  //   ★「아래에서 고르세요」는 그 칸이 실제로 설 때만 붙는다★ 아래 칩은
  //   `venueChoices.length > 0` 일 때만 그려지므로 **그 같은 수**를 넘긴다 — 화면이
  //   두 번 판정하지 않는다(BACKLOG ᵈʳᵛ-o¹ᵇ⁸).
  const venueNote =
    balanceLoad === 'ok' ? restoredVenueNote(restoredVenue, balance.exchange, venueChoices.length) : '';

  const activeCount = strategies.filter(s => s.enabled).length;
  // ★단위를 바로잡았다★ 서버의 `pnl` 은 **누적 손익(KRW)** 이다
  //   (`coin_strategy_engine.py:35` `pnl: float  # 누적 PnL (KRW)`).
  //   종전 화면은 없는 필드 `pnl24h` 를 더해 `NaN` 을 만든 뒤 **「24h NaN%」** 를
  //   찍었고, 값이 있었다 해도 원화를 퍼센트로 읽은 셈이었다.
  // ★한 줄에서 안 그린 숫자를 합계에서 더하고 있었다 (2026-09-12 · BACKLOG ᵇ¹ᵇ³ᵇ)★
  //   아래 전략 카드는 러너가 사라진 전략(`cryptoStrategyStaleRun`)의 손익을 **안 그린다** —
  //   「지금 벌고 있는 돈」으로 읽히기 때문이다. 그런데 이 합계는 그 줄까지 더했다.
  //   게다가 그 값은 잰 것도 아니다(목록 라우트가 러너 없으면 DB 값을 그대로 낸다).
  //   판정·문구는 `cryptoStrategyPnlTotal` 한 벌이 한다 — 여기서 새로 짓지 않는다.
  const pnlTotal = cryptoStrategyPnlTotal(strategies);
  const totalPnl = pnlTotal.total;
  // 못 물어봤거나, 물어봤지만 더할 수 있는 전략이 하나도 없으면 색을 입히지 않는다.
  const pnlMuted = strategyLoad === 'failed' || pnlTotal.counted === 0;
  // 뺀 줄이 있는 회차에만 선다 — 0건이면 `null` 이라 화면은 종전 그대로다.
  //   조회가 실패한 회차에는 아무 말도 안 한다: 그 목록은 **잰 것이 아니다**(§178).
  const pnlScopeNote = strategyLoad === 'failed' ? null : pnlTotal.note;

  // 목록의 숫자를 «어디서» 받았는지 — 모르면 `null` 이라 화면은 아무 말도 안 한다.
  const tickerVenueName = cryptoKrVenueName(tickerVenue);
  // 목록이 비었을 때 무엇을 말할지. ★'못 받았다' 를 '없다' 로 뭉개지 않는다(§178)★
  //   서버는 거래소 조회가 실패해도 200 + 빈 리스트를 주므로(가짜 시세 금지),
  //   0건은 곧 «한 줄도 못 받았다» 다. 어느 거래소에 물었는지 아는 회차에는
  //   그 이름을 함께 적는다 — 모르면 지목하지 않는다.
  const tickerView = cryptoTickerSection(tickerLoad, tickers.length, tickerVenueName, tickerErr);
  // ★§178 — 이 가격이 «지금 값» 인 척하지 않는다 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ)★
  //   판정·문장은 `cryptoTickerAgeNote` 한 벌이 만든다(화면에서 짓지 않는다). 나이를
  //   다시 재는 시점은 잔고와 같은 `ageNowMs` 라 **늘어나는 호출이 0건**이고, 막 받은
  //   회차에는 `null` 이라 화면이 종전과 한 픽셀도 다르지 않다.
  const tickerAgeNote = cryptoTickerAgeNote({
    load: tickerLoad, count: tickers.length, loadedAtMs: tickerAtMs, nowMs: ageNowMs,
  });
  const strategyView = cryptoStrategySection(strategyLoad, strategies.length, strategyErr);
  // 다시 읽으려다 못 읽은 회차에만 문장이 온다 — 그 밖엔 `null` 이라 화면은 종전 그대로다.
  const strategyStaleNotice = cryptoStrategyReloadStaleNotice(strategyLoad, strategyReloadFailed, strategyReloadErr);
  // ★탭에 돌아와 시세를 다시 받으려다 못 받은 회차 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ¹)★
  const tickerStaleNotice = cryptoTickerReloadStaleNotice({
    load: tickerLoad,
    reloadFailed: tickerReloadFailed,
    count: tickers.length,
    err: tickerReloadErr,
  });
  // '전략 바로가기' 였던 자리 — 눌리지도 않는 버튼 대신 사실 한 줄.
  const shortcutView = cryptoStrategyShortcut(strategyLoad, strategies.length);

  // ★누르기 «전»에 무슨 주문이 나가는지 말한다 (2026-09-10 · BACKLOG ᵃ⁴-①′ᵐ)★
  //   코인 전략에는 모의 경로가 **없다** — `CoinStrategyManager.start_strategy()` 에
  //   `is_mock` 을 보는 자리가 0건이고, 시작 라우트는 `ExchangeCredential` 의 실키를
  //   복호화해 실거래소에 붙인다. 그런데 이 버튼은 곧장 `api.post` 를 불렀다:
  //   목록을 훑다 손이 스치면 그리드가 **첫 틱에** 가격대 전체에 지정가를 걸었고,
  //   [중지] 는 유형에 따라 보유분을 **시장가로 전부 매도**했다.
  //   문구는 `cryptoToggleConfirm` 한 벌이 만든다 — 여기서 문장을 짓지 않는다.
  function confirmToggle(s: CryptoStrategyRow) {
    const c = cryptoToggleConfirm({
      enabled: s.enabled,
      type: s.type,
      name: s.name,
      symbol: s.symbol,
      engineLost: s.engineLost,
      // ★어느 계좌인지 적는다(2026-09-10 · BACKLOG ᵃ⁴-①′ᵐ¹ᶜ)★ 시작 라우트가 실키를
      //   찾을 때 쓰는 값이 바로 이 칸이다(`_get_user_exchange_cred(..., exchange)`).
      //   서버가 안 주면 빈 문자열이 오고, 그 회차에는 거래소를 말하지 않는다(§178).
      exchange: s.exchange,
    });
    Alert.alert(c.title, c.body, [
      { text: c.cancelLabel, style: 'cancel' },
      { text: c.confirmLabel, style: 'destructive', onPress: () => { void toggleStrategy(s.id, s.enabled); } },
    ]);
  }

  // ★토글 번호 — 늦게 온 옛 답이 새 토글을 덮어쓰지 않게 센다★
  //   번호를 올리는 자리는 한 곳이고, 그 답을 들일지의 판정은
  //   `cryptoStrategyReloadAdopt` 한 벌이 한다(여기서 비교하지 않는다).
  const toggleSeq = useRef(0);

  /**
   * 토글 성공 뒤 **전략 목록만** 다시 불러 「모름」을 바로 메운다 (BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ).
   *
   * ★`loadData` 를 부르지 않는 이유★ 그쪽은 시세·잔고까지 **셋**을 부르고 `loading`
   * 을 켜 스켈레톤을 깜빡인다 — 고객이 누른 것은 전략 하나다. 여기서 늘어나는 호출은
   * **누를 때마다 GET 한 번**이고(이 화면에는 폴링도 포커스 재조회도 0건이라 그 밖의
   * 증가는 없다), 그 대신 당겨 새로 고침을 한 번 덜 하게 된다.
   *
   * ★실패해도 «알림창»은 띄우지 않는다★ 토글 자체는 이미 성공했다. 목록을 못 받은
   * 것으로 실패 알림을 띄우면 고객은 시작이 안 된 줄로 읽는다. 받아 둔 「모름」이
   * 그대로 남고, 당겨 새로 고치면 다시 받는다 — 모르는 것을 0 으로 적지 않는다(§178).
   * ★대신 «조용히» 두지도 않는다 (2026-09-14 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹²)★ 이 함수는 탭에
   * 돌아왔을 때도 불린다(`cryptoStrategyFocusReload`). 그쪽 고객은 누른 것이 없어,
   * 지금 보이는 목록을 **방금 받은 것**으로 믿는다 — 실패하면 몇 분 전의 켜짐/꺼짐을
   * 최신으로 읽는다. 그래서 목록 «위»에서만 말한다(`cryptoStrategyReloadStaleNotice`).
   */
  async function reloadStrategiesOnly(mySeq: number) {
    try {
      const res = await api.get<unknown>('/api/crypto/strategies');
      const rows = parseCryptoStrategies(res.data);
      if (cryptoStrategyReloadAdopt(rows, mySeq, toggleSeq.current) !== 'adopt') return;
      setStrategies(rows as CryptoStrategyRow[]);
      setStrategyLoad('ok');
      setStrategyErr(undefined);
      // 방금 받았다 — 서 있던 「새로 못 받았다」와 그 사유를 함께 거둔다.
      setStrategyReloadFailed(false);
      setStrategyReloadErr(undefined);
    } catch (err) {
      // ★알림창이 아니라 목록 위 한 줄이다★ 그려 둔 목록은 지우지 않는다 —
      //   받아 둔 값은 거짓이 아니라 «낡은 것»이고, 지우면 '없다' 가 된다(§178).
      // ★사유를 버리지 않는다 (2026-09-14 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹²ᵃ)★ 종전엔 `catch {}` 라
      //   인증 만료처럼 **다시 와도 안 풀리는** 갈래까지 같은 글자였다. 문구는
      //   `cryptoStrategyReloadStaleNotice` 한 벌이 짓는다(여기서 짓지 않는다).
      setStrategyReloadFailed(true);
      setStrategyReloadErr(err);
    }
  }

  /**
   * 탭에 돌아왔을 때 **시세만** 다시 받는다 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ¹).
   *
   * ★`loadData` 가 아니다★ 그쪽은 잔고까지 셋을 부르고 `loading` 을 켜 스켈레톤을
   * 깜빡인다. 잔고는 서버가 거래소에 **키를 써서** 묻는 가장 비싼 호출이라 탭 복귀마다
   * 부르지 않기로 한 자리다(그래서 그쪽에는 나이 줄을 붙였다 — `26c80f572`).
   * 시세는 인증 없는 공개 조회라 그 이유가 안 붙는다.
   *
   * ★그려 둔 목록을 지우지 않는다(§178)★ 못 받은 회차의 옛 가격은 «거짓»이 아니라
   * «낡은 것»이다 — 지우면 「없다」가 되고, 그대로 두면 「지금 값」인 척이 된다.
   * 그래서 목록은 두고 **위에 한 줄**로 말한다(`cryptoTickerReloadStaleNotice`) —
   * 전략 목록이 같은 자리에서 고른 것과 같은 한 벌이다.
   *
   * ★거래소는 «지금 그리고 있는 곳»에 묻는다★ 되묻기(`cryptoKrRequeryVenue`)가 정해 둔
   * `tickerVenue` 가 있으면 그곳, 없으면 `loadData` 와 같은 규칙(`venue`)이다 — 그러지
   * 않으면 빗썸 고객이 탭에 돌아올 때마다 업비트 가격을 한 번 받아 그린다.
   */
  async function reloadTickersOnly() {
    const askVenue = tickerVenue ?? venue;
    const mySeq = ++tickerSeq.current;
    try {
      const res = await api.get<unknown>(cryptoKrQuotePath(CRYPTO_TICKER_ROUTE.path, askVenue));
      const verdict = cryptoTickerReloadAdopt(res.data, mySeq, tickerSeq.current);
      if (verdict === 'superseded') return;
      if (verdict === 'unreadable') {
        // 모양을 못 알아본 응답은 '0건' 이 아니라 '못 받았다' 다 — 사유는 없다(§178).
        setTickerReloadFailed(true);
        setTickerReloadErr(undefined);
        return;
      }
      setTickers(res.data as CoinTicker[]);
      setTickerLoad('ok');
      setTickerErr(undefined);
      setTickerVenue(asVenueCode(askVenue));
      // 그리고 있는 숫자가 **이 답**의 것이니 나이도 이 시각부터 센다.
      setTickerAtMs(Date.now());
      setAgeNowMs(Date.now());
      setTickerReloadFailed(false);
      setTickerReloadErr(undefined);
    } catch (err) {
      if (mySeq !== tickerSeq.current) return;
      // ★알림창이 아니라 목록 위 한 줄이다★ 탭을 옮길 때마다 뜨면 탭 자체를 못 쓴다.
      setTickerReloadFailed(true);
      setTickerReloadErr(err);
    }
  }

  async function toggleStrategy(id: number, enabled: boolean) {
    try {
      // ★없는 URL 을 부르고 있었다★ `/api/crypto/strategy/start` 라는 라우트는
      //   존재하지 않아 폰에서 누른 실행/중지는 **한 번도 서버에 닿지 않았다**(404).
      //   실제 라우트는 경로 파라미터를 쓴다(`crypto.py:741`·`:802`).
      const toggleRes = await api.post<unknown>(strategyToggleUrl(id, enabled), {});
      // ★응답 본문을 버리지 않는다 (2026-09-13 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹)★ 그리드
      //   [중지] 는 거래소의 미체결을 전부 취소하는데, 그 취소가 실패해도 폰은
      //   아무 말 없이 카드만 「꺼짐」으로 뒤집었다 — 거래소에는 실돈 주문이 그대로
      //   살아 있었다. 서버가 할 말이 있을 때만 문장을 주고(`open_orders_note`),
      //   여기서는 그것을 그대로 띄운다. 문장을 이 자리에서 지어내지 않는다(§178).
      const ordersLeftNote = openOrdersLeftNote(toggleRes.data);
      // ★같은 본문에서 «그래서 얼마였나» 도 꺼낸다 (2026-09-15 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵃ)★
      //   [중지] 응답은 러너가 이번 가동 동안 실제로 잰 `pnl`·`trade_count` 를
      //   준다. 그 숫자는 **이 순간이 아니면 폰이 다시 볼 수 없다** — 러너는
      //   메모리에만 살고, 목록 라우트는 러너가 사라지면 DB 값을 낸다. 종전에는
      //   본문에서 `open_orders_note` 하나만 꺼내 읽고 나머지를 버려, 고객은 방금
      //   멈춘 전략이 얼마를 벌었는지 아무 데서도 듣지 못했다.
      //   판정·문구는 `cryptoStopResultNote` 한 벌이 한다(여기서 짓지 않는다) —
      //   서버가 「재지 못했다」고 하면 숫자 대신 그 사실을 말한다(§178).
      const stopResultNote = cryptoStopResultNote(toggleRes.data);
      // ★고리를 끊는다 (2026-09-12 · BACKLOG ᵇ³ᵇ¹ᵃ)★ 종전엔 `enabled` 만 뒤집고
      //   `engineLost` 는 받아 둔 옛 값 그대로 두었다. 그래서 ⛔ 안내가 시킨 대로
      //   [중지]→[시작] 을 눌러 전략이 **다시 뜬 직후에도** 카드는 또 ⛔ 를 켜고
      //   손익 줄을 감췄다 — 목록을 다시 안 부르므로 당겨 새로 고치기 전까지
      //   고객은 같은 안내를 다시 읽었다. 무엇이 되어야 하는지는
      //   `cryptoEngineLostAfterToggle` 한 벌이 정한다(여기서 판정하지 않는다).
      // ★같은 「옛 값을 들고 간다」가 손익에도 남아 있었다 (2026-09-12 · BACKLOG ᵇ³ᵇ¹ᵃ¹)★
      //   꺼 둔 전략의 `pnl` 은 **지난 회차의 마지막 값**이다(러너가 없으면 목록
      //   라우트가 DB 값을 그대로 낸다). 꺼져 있는 동안엔 안 그려지다가, [시작] 을
      //   누르는 순간 `enabled` 가 켜지고 ⛔ 도 풀려 **그 옛 숫자가 「지금 벌고 있는
      //   돈」으로** 카드 한 줄과 「전략 누적」 합계에 튀어나왔다. 시작 라우트는
      //   `pnl` 을 아예 안 주므로 이 자리에서 아는 값은 없다 — `null`(모름)로
      //   되돌리고, 뺐다는 사실은 `cryptoStrategyPnlTotal` 이 이미 말한다.
      setStrategies(prev =>
        prev.map(s => s.id === id
          ? {
              ...s,
              enabled: !s.enabled,
              engineLost: cryptoEngineLostAfterToggle(enabled),
              pnl: cryptoPnlAfterToggle(),
              // ★같은 「옛 값을 들고 간다」가 사유에도 있었다★ `lastError` 는 **지난
              //   가동**의 회차 사유다. 이 자리에서 아는 값은 없으므로 `null`(모름)로
              //   되돌린다 — 안 지우면 [중지]→[시작] 직후에도 옛 사유가 ⚠ 로 다시 선다.
              lastError: null,
            }
          : s)
      );
      // ★「모름」이 머무는 시간을 없앤다 (2026-09-12 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ)★ 위 한 줄은
      //   아는 값이 없어 비워 둔 것이고, 진짜 값은 서버에 있다. 이 화면에는 포커스
      //   재조회도 폴링도 0건이라, 다시 안 부르면 그 빈칸이 고객이 화면을 당길
      //   때까지 남는다. 목록 하나만 다시 불러 메운다 — 기다리지 않으므로 버튼이
      //   멈추지 않고, 실패하면 「모름」이 그대로 남는다.
      const mySeq = ++toggleSeq.current;
      void reloadStrategiesOnly(mySeq);
      // 카드를 먼저 뒤집은 뒤에 띄운다 — 알림을 닫으면 이미 「꺼짐」이 보인다.
      // ★실패 알림이 아니다★ 중지 자체는 됐다. 남은 것은 거래소 쪽 주문이다.
      // ★알림창은 «한 번»이다★ 할 말이 둘이어도 창을 두 번 띄우지 않는다 —
      //   두 번째 창은 첫 번째를 덮어 고객이 첫 문장을 못 읽는다. 남은 주문이
      //   있으면 그쪽 제목이 이긴다(그것이 더 급한 말이고, 손익은 그 아래 선다).
      const alertLines = [ordersLeftNote, stopResultNote].filter(Boolean) as string[];
      if (alertLines.length > 0) {
        Alert.alert(
          ordersLeftNote ? CRYPTO_STOP_ORDERS_LEFT_TITLE : CRYPTO_STOP_RESULT_TITLE,
          alertLines.join('\n\n'),
        );
      }
    } catch (err) {
      // ★§178★ 과거엔 서버 호출이 실패해도 로컬 상태만 토글해 **성공한 것처럼**
      //   보이게 했다. 전략 시작/중지는 실주문에 직결되므로 위장하면 안 된다.
      // ★사유를 버리지 않는다(조각 ㊳¹²)★ 종전에는 예외를 **인자로 받지도 않고**
      //   갈래와 무관하게 「네트워크 상태를 확인하라」고만 했다. 그런데 이 라우트가
      //   거절하는 사유는 `400 {거래소} API KEY 미등록`·`404 전략 없음`·`인증 만료`
      //   처럼 **할 일이 저마다 다른 말**이다 — 거래소 키를 안 건 고객은 아무리 다시
      //   눌러도 안 풀리는데 통신을 의심하게 됐다.
      Alert.alert(
        CRYPTO_TOGGLE_FAIL_TITLE,
        cryptoToggleFailNote(id, enabled, err),
      );
    }
  }

  if (loading) {
    return (
      <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.balanceCard}>
          <Skeleton width={80} height={12} />
          <Skeleton width={180} height={26} style={{ marginTop: Spacing.md }} />
          <Skeleton width={140} height={12} style={{ marginTop: Spacing.md }} />
        </View>
        <View style={styles.statsRow}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.statItem}>
              <Skeleton width={40} height={18} />
              <Skeleton width={48} height={10} />
            </View>
          ))}
        </View>
        <View style={{ paddingHorizontal: Spacing.xl, gap: Spacing.md }}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} width="100%" height={56} radius={Radius.lg} />
          ))}
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BTC_ACCENT} />}
      showsVerticalScrollIndicator={false}
    >
      {/* 잔고 요약 — ★§178★ 조회 실패 시 0원을 실잔고처럼 보이면 안 된다 */}
      <View style={styles.balanceCard}>
        <Text style={styles.balanceLabel}>{cryptoBalanceLabel(balanceLoad, balance.exchange)}</Text>
        {balanceLoad === 'failed' ? (
          <>
            <Text style={[styles.balanceValue, { color: Colors.textMuted }]}>—</Text>
            <View style={styles.balanceRow}>
              <Text style={[styles.balanceSub, { color: Colors.warning }]}>
                {cryptoBalanceFailText(balanceErr)}
              </Text>
            </View>
          </>
        ) : notLinked ? (
          <>
            <Text style={[styles.balanceValue, { color: Colors.textMuted }]}>—</Text>
            <Text style={[styles.balanceReason, balanceReasonLh]}>
              {balance.reason || '거래소 API 키가 연결되어 있지 않아 잔고를 불러올 수 없습니다.'}
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.balanceValue}>{balance.total_krw.toLocaleString()}원</Text>
            <View style={styles.balanceRow}>
              <Text style={styles.balanceSub}>가용 {balance.available_krw.toLocaleString()}원</Text>
              {/* ★손익을 받은 전략이 하나도 없으면 줄 자체를 그리지 않는다★
                  0 을 찍으면 '본전' 이라는 집계 결과로 읽힌다(§178). */}
              {pnlTotal.counted > 0 && (
                <Text style={[styles.pnl24h, { color: totalPnl >= 0 ? Colors.profit : Colors.loss }]}>
                  전략 누적 {totalPnl >= 0 ? '+' : ''}{Math.round(totalPnl).toLocaleString()}원
                </Text>
              )}
            </View>
            {/* ★§178★ 매수가로 계산된 금액이 섞였을 때만 뜬다 — 아니면 줄 자체가 없다 */}
            {costNote !== null && <Text style={[styles.balanceReason, balanceReasonLh]}>{costNote}</Text>}
            {/* ★받은 지 오래된 회차에만 뜬다★ 다시 받으면 사라진다 — 숫자는 안 지운다
                (받아 둔 값은 거짓이 아니라 «낡은 것» 이다, §178). */}
            {balanceAgeNote !== null && <Text style={[styles.balanceReason, balanceReasonLh]}>{balanceAgeNote}</Text>}
          </>
        )}

        {/* 되살려 연 회차에만 뜬다 — 고객이 직접 누른 뒤에는 사라진다. */}
        {venueNote !== '' && <Text style={styles.venueRestoredNote}>{venueNote}</Text>}

        {/* ★고를 칸★ 연결해 둔 곳이 둘 이상일 때만 선다. 한 곳만 연결한 고객·
            예전 서버 응답에서는 배열이 비어 화면이 종전과 한 픽셀도 다르지 않다.
            여기서 하는 일은 같은 라우트에 `?exchange=` 를 실어 **다시 부르는 것**뿐이고,
            숫자를 지어내거나 합치지 않는다(§178). */}
        {venueChoices.length > 0 && (
          <View style={styles.venueBlock}>
            {venueHint !== null && <Text style={styles.venueHint}>{venueHint}</Text>}
            <View style={styles.venueRow}>
              {venueChoices.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={styles.venueChip}
                  onPress={() => {
                    setVenue(c.id);
                    // 직접 누른 뒤에는 「되살렸다」는 말이 없어야 한다 — 스스로 고른 곳이다.
                    setRestoredVenue(null);
                    // 적기를 기다리지 않는다. 실패해도 이번 조회는 그대로 된다.
                    void rememberVenue(c.id);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${c.label} 잔고 보기`}
                >
                  <Text style={styles.venueChipText}>{c.label} 잔고 보기</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}
      </View>

      {/* 실행 중 전략 수 */}
      <View style={styles.statsRow}>
        <View style={styles.statItem}>
          <Ionicons name="flash" size={18} color={strategyLoad === 'failed' ? Colors.textMuted : BTC_ACCENT} />
          {/* ★여기가 「실행 전략 0」을 찍던 자리다★ 전략 조회가 실패하면 배열이 []
              이라 0 이 나오는데, 그건 세어 본 결과가 아니라 못 물어본 것이다. */}
          <Text style={[styles.statValue, strategyLoad === 'failed' && { color: Colors.textMuted }]}>
            {cryptoStatText(strategyLoad, String(activeCount))}
          </Text>
          <Text style={styles.statLabel}>실행 전략</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          {/* 이 값도 전략 응답에서 나온다 — 잔고·시세 실패로 지우지 않는다.
              ★'24h 수익률' 이라고 부를 근거가 없었다★ 서버가 주는 것은 24시간
              구간이 아니라 **전략 시작 이후 누적 손익(KRW)** 뿐이다
              (`coin_strategy_engine.py:35`). 구간과 단위를 둘 다 지어내고 있었다. */}
          <Ionicons name="trending-up" size={18} color={pnlMuted ? Colors.textMuted : totalPnl >= 0 ? Colors.profit : Colors.loss} />
          <Text style={[styles.statValue, { color: pnlMuted ? Colors.textMuted : totalPnl >= 0 ? Colors.profit : Colors.loss }]}>
            {cryptoStatText(
              strategyLoad,
              pnlTotal.counted > 0
                ? `${totalPnl >= 0 ? '+' : ''}${Math.round(totalPnl).toLocaleString()}`
                : '—',
            )}
          </Text>
          <Text style={styles.statLabel}>전략 누적(원)</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Ionicons name="wallet" size={18} color={balanceLoad === 'failed' || notLinked ? Colors.textMuted : Colors.success} />
          <Text style={[styles.statValue, (balanceLoad === 'failed' || notLinked) && { color: Colors.textMuted }]}>
            {notLinked ? '—' : cryptoStatText(balanceLoad, String(balance.coins.length))}
          </Text>
          <Text style={styles.statLabel}>보유코인</Text>
        </View>
      </View>

      {/* ★합계가 «무엇을 뺀 값인지» 말한다 (2026-09-12 · BACKLOG ᵇ¹ᵇ³ᵇ)★
          뺀 줄이 0건이면 `null` 이라 이 줄 자체가 없다 — 흔한 경우 종전 그대로다. */}
      {pnlScopeNote !== null && (
        <Text style={[styles.pnlScopeNote, pnlScopeNoteLh]}>{pnlScopeNote}</Text>
      )}

      {/* ★보유 코인 — 종전에는 위 「보유코인 N」 숫자 하나가 전부였다★
          서버가 준 세 칸을 그대로 글자로만 바꿔 그린다(새 조회 0회 · 값 0개 지어냄).
          보유가 0건이거나 조회가 실패한 회차에는 이 섹션이 아예 서지 않는다 —
          0줄짜리 빈 상자를 세우면 「잔고를 읽었고 아무것도 없다」로 읽힌다(§178). */}
      {holdingRows.length > 0 && (
        <>
          <Text style={styles.sectionTitle}>보유 코인</Text>
          <View style={styles.holdingCard}>
            {holdingRows.map((r) => (
              <View key={r.key} style={styles.holdingRow}>
                <Text style={styles.holdingSymbol}>{r.symbol}</Text>
                <View style={styles.holdingRight}>
                  {/* ★못 잰 금액은 「0원」이 아니라 「—」★ 수량은 그대로 그린다. */}
                  <Text
                    style={[
                      styles.holdingValuation,
                      r.valuationText === null && { color: Colors.textMuted },
                    ]}
                  >
                    {r.valuationText ?? '—'}
                  </Text>
                  <Text style={styles.holdingAmount}>
                    {r.amountText}{r.mark !== null ? ` ${r.mark}` : ''}
                  </Text>
                </View>
              </View>
            ))}
            {/* 쓰인 표식만 적는다 — 둘 다 없으면 이 줄이 0개다.
                ★줄 높이는 위 사유 줄들과 같은 한 벌을 쓴다★(큰글씨에서 붙지 않게) */}
            {holdingNotes.map((n) => (
              <Text key={n} style={[styles.sectionNoticeHint, sectionNoticeHintLh]}>{n}</Text>
            ))}
          </View>
        </>
      )}

      {/* 주요 코인 시세 */}
      <Text style={styles.sectionTitle}>주요 코인 시세</Text>
      {/* ★이 숫자가 «어디서 왔는지» 말한다 (BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²²)★ 종전에는 언제나
          업비트 값이면서 아무 말도 하지 않았다. 이제는 고객의 거래소에서 받아 오고,
          받아 온 곳을 적는다 — 화면 다른 곳과 같은 어휘(`brokerLabel` 한 벌)다.
          어디서 왔는지 확인하지 못한 회차에는 아무 말도 안 붙인다(§178). */}
      {tickerLoad === 'ok' && tickers.length > 0 && tickerVenueName !== null && (
        <Text style={styles.tickerVenueNote}>출처 · {tickerVenueName}</Text>
      )}
      {/* ★그 숫자가 «언제» 값인지 말한다 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ)★ 탭 복귀에는
          다시 받지만(조각 ᵇ¹¹ᵃ¹) 화면에 머무는 동안은 안 받는다 — 그 구간의 나이다.
          위 「출처」 줄과 **섞지 않는다**: 출처는 중립 사실(muted)이고 이것은 경고다.
          막 받은 회차에는 `null` 이라 이 줄 자체가 없다. */}
      {tickerAgeNote !== null && (
        <Text style={[styles.tickerAgeNote, tickerAgeNoteLh, tickerVenueName === null && styles.tickerAgeNoteFirst]}>
          {tickerAgeNote}
        </Text>
      )}
      {/* ★탭에 돌아와 «다시 받으려다» 못 받은 회차 (2026-09-20 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ¹)★
          아래 카드는 지우지 않는다 — 받아 둔 가격은 거짓이 아니라 낡은 것이다. 다만
          «방금 받은 것»으로 읽히면 안 된다: 고객은 이 수를 보고 실거래소에 주문이
          나가는 전략을 켤지 정한다. 꼴은 전략 목록 쪽과 같은 한 벌이다. */}
      {!!tickerStaleNotice && (
        <View style={styles.sectionNotice}>
          <Text style={[styles.sectionNoticeText, { color: Colors.warning }]}>{tickerStaleNotice.note}</Text>
          {!!tickerStaleNotice.hint && <Text style={[styles.sectionNoticeHint, sectionNoticeHintLh]}>{tickerStaleNotice.hint}</Text>}
        </View>
      )}
      {tickers.map(coin => (
        <View key={coin.symbol} style={styles.coinCard}>
          <View style={styles.coinLeft}>
            <Text style={styles.coinEmoji}>{COIN_EMOJI[coin.symbol] ?? '🪙'}</Text>
            <View>
              <Text style={styles.coinSymbol}>{coin.symbol}</Text>
              <Text style={styles.coinName}>{coin.name}</Text>
            </View>
          </View>
          <View style={styles.coinRight}>
            <Text style={styles.coinPrice}>{coin.price.toLocaleString()}원</Text>
            <Text style={[styles.coinChange, { color: coin.change24h >= 0 ? Colors.profit : Colors.loss }]}>
              {coin.change24h >= 0 ? '+' : ''}{coin.change24h.toFixed(2)}%
            </Text>
          </View>
        </View>
      ))}

      {/* ★목록이 비면 제목만 남고 통째로 빈칸이던 자리★ 실패인지 0건인지
          화면이 깨진 건지 구별할 수 없었다. 이제 어느 쪽인지 말한다. */}
      {tickerView.kind !== 'ok' && (
        <View style={styles.sectionNotice}>
          <Text style={[styles.sectionNoticeText, tickerView.kind === 'failed' && { color: Colors.warning }]}>
            {tickerView.note}
          </Text>
          {!!tickerView.hint && <Text style={[styles.sectionNoticeHint, sectionNoticeHintLh]}>{tickerView.hint}</Text>}
        </View>
      )}

      {/* ★'전략 바로가기' 였던 자리★ 여기 있던 세 버튼(그리드·DCA·변동성돌파)은
          `TouchableOpacity` 인데 `onPress` 가 하나도 없어 **눌러도 아무 일도 안
          났다.** 보낼 화면을 먼저 셌더니 폰에도 PC 에도 코인 전략을 만드는 화면이
          하나도 없었다(판정 근거는 `src/lib/cryptoStrategyShortcut.ts` 머리말).
          없는 화면으로 보내는 것이 더 나쁘므로 버튼을 지우고, 지금 되는 일과
          안 되는 일을 갈라 말한다. 문장이 없는 상태(조회 실패)면 통째로 안 그린다. */}
      {!!shortcutView.note && (
        <View style={styles.sectionNotice}>
          <Text style={styles.sectionNoticeText}>{shortcutView.note}</Text>
        </View>
      )}

      {/* 전략 목록 */}
      <Text style={styles.sectionTitle}>전략 현황</Text>

      {/* ★다시 읽으려다 못 읽은 회차 (2026-09-14 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹²)★ 아래 카드는
          지우지 않는다 — 받아 둔 값은 거짓이 아니라 낡은 것이다. 다만 «방금 받은 것»
          으로 읽히면 안 된다: 코인 전략의 켜짐/꺼짐은 실거래소에 주문이 나가는 상태다. */}
      {!!strategyStaleNotice && (
        <View style={styles.sectionNotice}>
          <Text style={[styles.sectionNoticeText, { color: Colors.warning }]}>{strategyStaleNotice.note}</Text>
          {/* ★«왜» 못 받았는지 (2026-09-14 · BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹²ᵃ)★ 사유를 얻은 회차에만
              둘째 줄이 선다 — 인증 만료면 탭을 다시 오가도 안 풀린다는 것을 여기서만 안다.
              스타일은 이 화면의 다른 알림(시세 실패·전략 첫 조회 실패)과 같은 한 벌이다. */}
          {!!strategyStaleNotice.hint && <Text style={[styles.sectionNoticeHint, sectionNoticeHintLh]}>{strategyStaleNotice.hint}</Text>}
        </View>
      )}
      {strategies.map(s => {
        // ★§178★ 「실행중」이 서버 사실과 어긋나는 줄만 문장을 받는다(그 밖엔 null).
        const stale = cryptoStrategyStaleRun(s.enabled, s.engineLost);
        // ★「실행중」인데 회차마다 건너뛰는 줄 (2026-09-26)★ 러너는 터져도 멈추지
        //   않고 5초 뒤 다시 시도한다 — 그 사유가 여태 서버 로그·매매일지에만 있어
        //   카드는 초록 「실행중」만 보였다. 판정은 한 벌이 한다(여기서 짓지 않는다).
        const cycleErr = cryptoStrategyCycleError(s.enabled, s.engineLost, s.lastError);
        return (
        <View key={s.id}>
        <View style={styles.strategyCard}>
          <View style={styles.strategyLeft}>
            <View style={[styles.typeBadge, { backgroundColor: STRATEGY_COLORS[s.type] + '25' }]}>
              <Text style={[styles.typeBadgeText, { color: STRATEGY_COLORS[s.type] }]}>
                {STRATEGY_LABELS[s.type]}
              </Text>
            </View>
            <View style={{ marginLeft: 10 }}>
              <Text style={styles.strategyName}>{s.name}</Text>
              {/* ★목록만 보고도 «어느 거래소 계좌인지» 갈린다 (2026-09-10 · BACKLOG ᵃ⁴-①′ᵐ¹ᶜ¹)★
                  값은 이미 와 있는데(`CryptoStrategyRow.exchange`) 종전엔 종목만 그려,
                  업비트·빗썸·코인원을 함께 쓰면 「BTC/KRW」 두 줄을 누르기 전엔 못 갈랐다.
                  문구는 `cryptoStrategyVenueLine` 한 벌이 만든다 — 여기서 짓지 않는다. */}
              <Text style={styles.strategySymbol}>{cryptoStrategyVenueLine(s.symbol, s.exchange)}</Text>
            </View>
          </View>
          <View style={styles.strategyRight}>
            {/* 안 도는 전략의 손익은 «지금 벌고 있는 돈» 으로 읽힌다 — 안 그린다. */}
            {s.enabled && !stale && s.pnl !== null && (
              <Text style={[styles.strategyPnl, { color: s.pnl >= 0 ? Colors.profit : Colors.loss }]}>
                {s.pnl >= 0 ? '+' : ''}{Math.round(s.pnl).toLocaleString()}원
              </Text>
            )}
            <TouchableOpacity
              style={[styles.toggleBtn, stale ? styles.toggleStale : s.enabled ? styles.toggleOn : styles.toggleOff]}
              onPress={() => confirmToggle(s)}
            >
              <Text style={styles.toggleBtnText}>
                {stale ? stale.buttonLabel : s.enabled ? '실행중' : '중지'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        {/* ⛔ 는 카드 아래 한 줄로 편다 — 목록을 훑는 눈에 먼저 걸리고,
            폰에는 툴팁이 없으니 전문을 그대로 적는다. */}
        {!!stale && (
          <View style={styles.staleNotice}>
            <Text style={[styles.staleNoticeText, staleNoticeTextLh]}>{stale.mark} {stale.text}</Text>
          </View>
        )}
        {/* ⚠ 는 ⛔ 와 **같은 자리·같은 한 벌**로 편다 — 목록을 훑는 눈에 같은 뜻으로
            걸려야 한다. 둘은 동시에 서지 않는다(`cryptoStrategyCycleError` 가 막는다). */}
        {!!cycleErr && (
          <View style={styles.staleNotice}>
            <Text style={[styles.staleNoticeText, staleNoticeTextLh]}>{cycleErr.mark} {cycleErr.text}</Text>
          </View>
        )}
        </View>
      );
      })}

      {/* ★목록이 비면 제목만 남고 통째로 빈칸이던 자리★ 실패인지 0건인지
          화면이 깨진 건지 구별할 수 없었다. 이제 어느 쪽인지 말한다. */}
      {strategyView.kind !== 'ok' && (
        <View style={styles.sectionNotice}>
          <Text style={[styles.sectionNoticeText, strategyView.kind === 'failed' && { color: Colors.warning }]}>
            {strategyView.note}
          </Text>
          {!!strategyView.hint && <Text style={[styles.sectionNoticeHint, sectionNoticeHintLh]}>{strategyView.hint}</Text>}
        </View>
      )}

      <View style={{ height: 24 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  // 잔고
  balanceCard: {
    backgroundColor: Colors.surface,
    margin: Spacing.xl,
    borderRadius: Radius.xl,
    padding: Spacing.xxl,
    borderWidth: 1,
    borderColor: BTC_ACCENT + '40',
    alignItems: 'center',
  },
  balanceLabel: { fontSize: FontSize.sm, color: Colors.textMuted, marginBottom: 4 },
  balanceValue: { fontSize: FontSize.hero, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  balanceRow: { flexDirection: 'row', gap: 16, marginTop: 6 },
  balanceSub: { fontSize: FontSize.sm, color: Colors.textMuted },
  // 빈 상태의 사유 — 한 줄로 잘리면 '왜' 가 사라지므로 줄바꿈을 허용한다.
  /* ★줄 높이는 여기 안 적는다★ `CRYPTO_HOME_LINE_HEIGHTS.balanceReason`(18) 을 배율만큼
     키워 쓴다 — 두 곳에 적으면 갈린다(시험이 못 박는다). */
  balanceReason: { fontSize: FontSize.sm, color: Colors.textMuted, marginTop: 6 },
  pnl24h: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },

  // 거래소 고르개 — 연결해 둔 곳이 둘 이상일 때만 그려진다
  venueRestoredNote: { fontSize: FontSize.sm, color: Colors.textMuted, marginTop: 10 },
  tickerVenueNote: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    marginHorizontal: Spacing.xl,
    marginTop: -Spacing.sm,
    marginBottom: Spacing.md,
  },
  // 「출처」 아래 한 줄 — 낡았다는 경고라 muted 가 아니다(BACKLOG ᵇ³ᵇ¹ᵃ¹ᵇ¹¹ᵃ).
  tickerAgeNote: {
    fontSize: FontSize.sm,
    color: Colors.warning,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
    /* ★줄 높이는 여기 안 적는다★ `CRYPTO_HOME_LINE_HEIGHTS.tickerAgeNote`(18). */
  },
  // 출처 줄이 없는 회차(어느 거래소인지 모를 때)에는 이 줄이 제목 바로 밑이라,
  // 출처 줄이 쓰던 것과 **같은** 당김을 쓴다 — 제목과의 간격이 회차마다 갈리지 않게.
  tickerAgeNoteFirst: { marginTop: -Spacing.sm },
  venueBlock: { marginTop: 10 },
  venueHint: { fontSize: FontSize.sm, color: Colors.textMuted, marginBottom: 6 },
  venueRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  venueChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: BTC_ACCENT,
  },
  venueChipText: { fontSize: FontSize.sm, color: BTC_ACCENT, fontWeight: FontWeight.bold },

  // 통계
  statsRow: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.xl,
    borderRadius: Radius.lg,
    padding: Spacing.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  statItem: { flex: 1, alignItems: 'center', gap: 4 },
  statValue: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  statLabel: { fontSize: FontSize.xxs, color: Colors.textMuted },
  statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: Colors.border, marginHorizontal: 4 },

  // 「전략 누적(원)」 타일 바로 아래 — 합계가 무엇을 뺀 값인지 한 줄.
  pnlScopeNote: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.xl,
    /* ★줄 높이는 여기 안 적는다★ `CRYPTO_HOME_LINE_HEIGHTS.pnlScopeNote`(18). */
  },

  // 섹션 타이틀
  // 목록이 비었을 때의 한 칸 — 카드와 같은 좌우 여백을 쓴다.
  sectionNotice: {
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.xl,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
  },
  sectionNoticeText: { fontSize: FontSize.sm, color: Colors.textMuted },
  // 사유는 한 줄로 잘리면 '왜' 가 사라지므로 줄바꿈을 허용한다.
  /* ★줄 높이는 여기 안 적는다★ `CRYPTO_HOME_LINE_HEIGHTS.sectionNoticeHint`(18). */
  sectionNoticeHint: { fontSize: FontSize.sm, color: Colors.textMuted, marginTop: 4 },
  sectionTitle: {
    fontSize: FontSize.base,
    fontWeight: FontWeight.bold,
    color: Colors.textSecondary,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
    marginTop: Spacing.xs,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },

  // 보유 코인 — 한 상자 안에 줄을 쌓는다(코인마다 카드를 세우면 시세 카드와 섞인다)
  holdingCard: {
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.xl,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  holdingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.md,
  },
  holdingSymbol: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  holdingRight: { alignItems: 'flex-end' },
  /* ★줄 높이를 여기 안 적는다★ 금액·수량은 한 줄로 끝나는 짧은 글자라 RN 의 기본
     줄상자(글자 크기에 비례)를 그대로 쓴다 — `StyleSheet` 에 `lineHeight` 를 박으면
     큰글씨 고객에게서 글자만 커지고 줄상자는 그대로라 아래위가 붙는다. */
  holdingValuation: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  holdingAmount: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },

  // 코인 카드
  coinCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
    borderRadius: Radius.lg,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  coinLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  coinEmoji: { fontSize: FontSize.xxl },
  coinSymbol: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  coinName: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  coinRight: { alignItems: 'flex-end' },
  coinPrice: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  coinChange: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, marginTop: 2 },

  // 전략 목록
  strategyCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.xl,
    marginBottom: Spacing.md,
    borderRadius: Radius.lg,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  strategyLeft: { flexDirection: 'row', alignItems: 'center' },
  typeBadge: { borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 4 },
  typeBadgeText: { fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  strategyName: { fontSize: FontSize.md, fontWeight: FontWeight.semibold, color: Colors.textPrimary },
  strategySymbol: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2 },
  strategyRight: { alignItems: 'flex-end', gap: 4 },
  strategyPnl: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  toggleBtn: { borderRadius: Radius.base, paddingHorizontal: 12, paddingVertical: 6 },
  toggleOn: { backgroundColor: Colors.successBg },
  toggleOff: { backgroundColor: Colors.neutralBg },
  // 켜 뒀지만 안 도는 줄 — 초록(도는 중)과 **다른 색**이어야 한다.
  toggleStale: { backgroundColor: Colors.warningBg },
  // ⛔ 한 줄. 카드와 같은 좌우 여백을 쓰고, 사유가 잘리지 않게 줄바꿈을 허용한다.
  staleNotice: {
    marginHorizontal: Spacing.xl,
    marginTop: -Spacing.sm,
    marginBottom: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    backgroundColor: Colors.warningBg,
    borderRadius: Radius.base,
  },
  /* ★줄 높이는 여기 안 적는다★ `CRYPTO_HOME_LINE_HEIGHTS.staleNoticeText`(18). */
  staleNoticeText: { fontSize: FontSize.sm, color: Colors.textPrimary },
  toggleBtnText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textPrimary },
});
