/**
 * 모의투자 (간편) — 증권사 계정·인스턴스 생성 없이 바로 매매.
 *
 * ★기존 `mock-trading.tsx` 를 대체하지 않는다.★
 *   그 화면은 '모의투자 인스턴스'(키움 mock 어댑터)를 먼저 만들어야 동작한다.
 *   이 화면은 `/api/paper-trading/*` 를 써서 **아무 설정 없이** 바로 매매한다.
 *   둘 다 유지된다 — 인스턴스 기반 흐름을 쓰던 사용자는 그대로 쓰면 된다.
 *
 * ★§178 — 이 화면이 지키는 선★
 *   · 백엔드가 체결하지 못하면 그 **사유를 그대로** 보여준다. 성공한 척 안 한다.
 *   · 체결 근거를 밝힌다(실호가 소진 / 호가 미연동 현재가 / 지연 시세).
 *   · 현재가를 못 가져온 보유 종목은 손익을 **비운다**. 평균단가를 현재가처럼
 *     써서 '손익 0' 으로 보이게 하지 않는다.
 *   · 승률은 표본이 적으면 단정하지 않는다(백엔드 `reliable` 플래그를 반영).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Colors, FontSize, FontWeight, Radius, Spacing } from '@/constants/colors';
import PaperMarketCompare from '../src/ui/PaperMarketCompare';
import PaperDisclosures from '../src/ui/PaperDisclosures';
import PaperGoLivePanel from '../src/ui/PaperGoLivePanel';
import MarketSessionNotice from '../src/ui/MarketSessionNotice';
import PaperCandlePanel from '../src/ui/PaperCandlePanel';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { PAPER_PENDING_LINE_HEIGHTS } from '../src/lib/paperPendingLineHeight';
import { PAPER_LIQUIDATION_LINE_HEIGHTS } from '../src/lib/paperLiquidationLineHeight';
import { PAPER_SETTLED_LINE_HEIGHTS } from '../src/lib/paperSettledLineHeight';
import { PAPER_ORDER_WARN_LINE_HEIGHTS } from '../src/lib/paperOrderWarnLineHeight';
import { PAPER_LOAD_FAIL_LINE_HEIGHTS } from '../src/lib/paperLoadFailLineHeight';
import { PAPER_TICK_HINT_LINE_HEIGHTS } from '../src/lib/paperTickHintLineHeight';
import { PAPER_RESTORED_NOTE_LINE_HEIGHTS } from '../src/lib/paperRestoredNoteLineHeight';
import api, {
  type MyPaperOrderResult,
  type MyPaperPortfolio,
  type MyPaperTrade,
  type PaperMarket,
  PAPER_MARKETS,
  PAPER_SEARCH_PLACEHOLDER,
  paperMoney,
  type MyPaperQuote,
} from '../src/api/client';
import { liquidationRisk } from '../src/lib/liquidationRisk';
// ★모의투자 자산군을 고르는 그 자리가 「레버리지」를 말한다 (2026-10-16 · 조각 `ᵈʳᵛ-ᵖᵃᵖʳˡᵛʳᵉᵈ`)★
//   PC 는 같은 세금먼트에 이미 적고 있었고(`PaperTradingPanel.tsx:514`) 폰만 0글자였다 —
//   폰에서 그 말을 하는 다른 자리(`PaperMarketCompare`·`PaperGoLivePanel`)는 ★기본이 접혀 있다★.
//   판정·글자는 lib 한 벌이 쥐다(이 화면의 사례 — 화면에 `if` 0건).
import { paperLeverageMarker } from '../src/lib/paperLeverageMarker';
// ★체결 알림이 «실제로 떼인 수수료·거래세» 를 적는다 (2026-10-08 · 조각 `ᵈʳᵛ-ᵖᵖʳᶠᵉᵉ`)★
//   요율은 자산군마다 다르고(해외주식 0.25%) 서버는 그 금액을 응답에 실어 준다 —
//   PC 는 적는데 폰은 읽는 줄이 0건이었다. 판정·문장은 lib 한 벌이 쥔다(이 화면의 규율).
import { paperFillCostNote, joinCostParts } from '../src/lib/paperFillCostNote';
import {
  initialPaperMarket,
  getLastPaperMarket,
  rememberLastPaperMarket,
  restoredPaperMarket,
  restoredPracticeMarketNote,
} from '../src/lib/lastPaperMarket';
import { apiErrorText } from '../src/lib/apiErrorText';
import {
  paperAccountLoadState,
  paperQuoteFailNote,
  settle,
} from '../src/lib/paperAccountLoadState';
import {
  nextPaperCode, isPaperCodeReady, NO_PAPER_CODE_NOTE,
  paperMarketsNote, PAPER_MARKETS_ROUTE, type PaperMarketsLoadState,
} from '../src/lib/paperMarketCode';
import { quoteFailNote } from '../src/lib/quoteFailNote';
import {
  paperTickHint,
  paperOffTickWarning,
  paperPendingTickNote,
} from '../src/lib/paperLimitTick';
import { fillBasisSuffix, fillBasisFootnotes } from '../src/lib/paperFillBasis';
import { paperQtyInput } from '../src/lib/paperQtyInput';

/** 국내주식 빠른 선택 — 코드·이름만(둘 다 불변 사실). 시세는 조회해서 쓴다. */
const QUICK_STOCKS = [
  { code: '005930', name: '삼성전자' },
  { code: '000660', name: 'SK하이닉스' },
  { code: '035420', name: 'NAVER' },
  { code: '035720', name: '카카오' },
  { code: '373220', name: 'LG에너지솔루션' },
  { code: '207940', name: '삼성바이오로직스' },
];

// 금액 표기는 paperMoney(값, 자산군) 를 쓴다. 예전에는 무조건 '원' 을 붙이는
// 헬퍼였는데, 달러 계좌(해외주식·글로벌 현물/선물)에서는 화면이 거짓말을 했다.

const pct = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;

// 수량 표기. ★단위와 소수 자릿수를 자산군에서 가져온다★ 폰에는 두 가지가
// 함께 틀려 있었다 — 보유·체결 내역이 '주' 를 하드코딩해 코인 0.03개가
// '0.03주' 로 나왔고, `toLocaleString` 기본값은 소수 3자리에서 잘라
// 0.0001 BTC 를 **'0주'** 로 찍었다. 고객이 방금 낸 주문이 화면에서는
// 아무 일도 없던 것처럼 보인다. 데스크톱 `fillQtyText` 와 같은 식이다.
const fillQtyText = (q: number, integerQty: boolean) =>
  integerQty
    ? `${q.toLocaleString()}주`
    : `${q.toLocaleString(undefined, { maximumFractionDigits: 8 })}개`;

/** 체결 근거를 사람이 읽는 문구로. 감추지 않는다. */
function fillLabel(r: MyPaperOrderResult): string {
  const base =
    r.fill_model === 'order_book'
      ? '실시간 호가 기준 체결'
      : r.fill_model === 'last_price'
        ? '현재가 기준 체결 (호가 미연동)'
        : '';
  return r.delayed ? `${base} · 지연 시세` : base;
}

export default function PaperAccountScreen() {
  /**
   * 어느 칸으로 열지 **부른 쪽이 정할 수 있다**(조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ).
   * 「모의투자 매매」가 담지 못한 코인·해외주식 모의 계좌를 가진 고객을 그
   * 자산군 칸으로 바로 보낸다 — 도착해서 다시 칸을 찾게 하면 「여기가 아닌가」로
   * 읽는다. 모르는 값이면 `null` 이라 종전 기본값(국내주식) 그대로다.
   */
  const params = useLocalSearchParams();
  const opened = initialPaperMarket(params?.market);

  /**
   * ★큰글씨 고객의 미체결 사유가 잘리지 않게★ RN 은 `fontSize` 만 시스템 배율로
   * 곱하고 `StyleSheet` 의 `lineHeight` 는 안 곱한다 — 145% 에서 줄 높이가 글자보다
   * 작아져 「예수금이 모자라…」의 위아래가 잘렸다(`lib/paperPendingLineHeight`).
   */
  const { fontScale } = useWindowDimensions();

  /** 자산군 — 수수료·세금·수량 단위가 전부 다르므로 계좌도 분리된다. */
  const [market, setMarket] = useState<PaperMarket>(opened.market);

  /**
   * ★고른 칸을 기억한다★ 간편 모의투자 계좌는 자산군마다 **따로** 저장되므로
   * (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴), 코인만 연습하는 고객이 이 화면을 열 때마다 손대지 않은
   * 국내주식 계좌가 먼저 서 있으면 제 계좌를 보려고 매번 칸을 다시 눌러야 한다.
   *
   * ★고객이 이미 누른 칸을 뒤늦게 덮지 않는다★ 기기 저장은 비동기라 첫 그림 뒤에
   * 답이 온다. 그 사이 고객이 칸을 골랐으면 기억은 버린다 — 안 그러면 방금 누른
   * 칸이 저 혼자 되돌아간다.
   */
  const pickedRef = useRef(false);
  /**
   * 기억 때문에 «고객이 안 고른» 칸으로 열렸으면 그 칸. 아니면 `null`.
   * (조각 ㋐-2ᵃ¹ᵃ‴¹ᵐ³ᵃ³ᵈ⁴ᵃ¹ᵇ — 성과 화면과 같은 병이 여기에도 있었다.)
   * 세그먼트를 **직접** 누르는 순간 지운다 — 그때부터는 스스로 고른 칸이라
   * 설명할 것이 없다. 같은 칸을 눌러도 지운다(그 칸을 고른 것이다).
   */
  const [restoredMarket, setRestoredMarket] = useState<PaperMarket | null>(null);
  const pickMarket = useCallback((m: PaperMarket) => {
    pickedRef.current = true;
    setRestoredMarket(null);
    setMarket(m);
    setQty('1');
    void rememberLastPaperMarket(m);
  }, []);

  useEffect(() => {
    // 부른 쪽이 `?market=` 으로 정했으면 그것이 기억을 이긴다 — 읽지도 않는다.
    if (!opened.restore) {
      void rememberLastPaperMarket(opened.market);
      return;
    }
    let alive = true;
    void getLastPaperMarket().then((remembered) => {
      if (!alive) return;
      // ★되살릴 칸이 지금 칸과 «같으면» 아무것도 하지 않는다★ `setMarket` 은 같은
      // 값이면 무해하지만 `setQty('1')` 은 아니다 — 화면이 뜨자마자 수량을 입력한
      // 고객의 글자가 기기 저장의 답이 도착하는 순간 저 혼자 `1` 로 되돌아갔다.
      const next = restoredPaperMarket({
        remembered,
        current: opened.market,
        picked: pickedRef.current,
      });
      if (next === null) return;
      setMarket(next);
      setQty('1');
      // 왜 이 칸으로 열렸는지 말한다 — 안 그러면 고객은 켜진 칸만 보고
      // 「기본값인가 · 지난번에 뭘 눌렀나 · 고장인가」를 가를 수 없다.
      setRestoredMarket(next);
    });
    return () => {
      alive = false;
    };
    // 화면이 뜰 때 한 번만 — 뒤의 칸 바꾸기는 pickMarket 이 적는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const meta = PAPER_MARKETS[market];
  /** 되살린 칸으로 열렸을 때만 한 줄. 고객이 직접 고른 칸은 설명하지 않는다. */
  const restoredNote = restoredPracticeMarketNote(restoredMarket);
  /** 국내주식만 고정 종목표를 쓰고, 나머지 4자산군은 백엔드 목록을 받아 고른다. */
  const usesOwnPicker = market !== 'kr_stock';
  /** 국내주식 외 자산군의 종목 목록 — 백엔드에서 받는다(코인·해외주식·글로벌). */
  const [ownItems, setOwnItems] = useState<{ code: string; name: string }[]>([]);
  /**
   * ★목록이 비어 있는 이유를 값으로 갖는다★ 종전에는 `ownItems.length === 0` 하나가
   * '아직 받는 중' · '받았는데 0건' · '받다 실패' 를 겸해, 화면에 뜨자마자
   * 「가져오지 못했습니다」가 먼저 서 있었다(§178).
   */
  const [ownState, setOwnState] = useState<PaperMarketsLoadState>('loading');
  const [ownErr, setOwnErr] = useState<unknown>(null);
  const [code, setCode] = useState('005930');
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [orderType, setOrderType] = useState<'지정가' | '시장가'>('시장가');
  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('1');

  /*
    ★시세를 버리지 않는다★ 예전에는 가격 입력창을 채우는 데만 쓰고 delayed 를
    버렸다. 그래서 주문을 넣기 전에는 지연 시세인지 알 수 없었고, 체결된 뒤에야
    알림에 '지연 시세' 가 떴다. 운영에 KIS 시세 키가 없으면 국내주식이 실제로
    지연 시세로 체결되므로(2026-08-24 확인), 이 표기가 없으면 고객은 실시간인
    줄 안다.
  */
  const [quote, setQuote] = useState<MyPaperQuote | null>(null);
  /* ★조회가 터진 갈래를 값으로 담는다 (조각 ㊳¹³ᶜ, §178)★ `quote === null` 하나로
     '아직 안 골랐다' 와 '조회가 실패했다' 를 겸하면, 실패했을 때 시세 줄이 통째로
     사라져 화면이 아무 말도 하지 않는다 — 지정가 입력칸까지 빈 채로. */
  const [quoteFail, setQuoteFail] = useState<string | null>(null);

  /*
    ★전 종목 검색 — 5자산군 전부★ 예전에는 하드코딩 6종목(QUICK_STOCKS)만 살 수
    있었다. 백엔드는 40종목을 주는데 그것도 안 썼다. "실제 프로그램을 체험한다"
    는데 자기가 아는 종목이 없으면 체험이 되지 않는다.
    QUICK_STOCKS 는 검색 전에 보여주는 '자주 찾는 종목' 으로 남긴다.

    ★"코인 3종은 상위 목록이 이미 최선" 이라던 전제가 틀렸다★ 실측(2026-08-26,
    라이브 공개 API): 업비트 원화마켓 286종목 중 목록은 60개, 글로벌 현물 733페어
    중 40개, 선물 701페어 중 40개다. 코인 226종·현물 693페어·선물 661페어는
    모바일에서 **닿을 방법이 아예 없었다.** 종목 체계가 다르다는 것(BTC/USDT)은
    검색을 못 할 이유가 아니라 검색어를 베이스 티커로 받으면 되는 문제였다.
    백엔드 /api/paper-trading/search 는 이미 5자산군을 받는다(b8026d71).
  */
  const searchable = PAPER_SEARCH_PLACEHOLDER[market] !== '';
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<
    { code: string; name: string; caution?: string }[] | null
  >(null);
  const [searchNote, setSearchNote] = useState('');

  // ★자산군을 바꾸면 검색을 비운다★ 안 그러면 코인 화면에 삼성전자가 남는다.
  useEffect(() => { setQuery(''); setFound(null); setSearchNote(''); }, [market]);

  /*
    종목 목록 안내 — 말할 자리가 없으면 null 이라 상자를 아예 안 낸다.
    사유 문장은 `quoteFailNote` 한 벌 그대로다(규칙을 두 벌로 두지 않는다).
  */
  const ownNote = paperMarketsNote({
    usesOwnPicker,
    state: ownState,
    count: ownItems.length,
    failNote: ownState === 'failed' ? quoteFailNote(PAPER_MARKETS_ROUTE, ownErr) : null,
    searchable,
  });

  /*
    고른 종목의 이름 — 검색 결과·기본 목록 어디서 골랐든 찾는다.
    ★기본 목록(ownItems)도 본다★ 예전에는 검색 결과와 국내 QUICK_STOCKS 만 봐서,
    코인·글로벌 목록에서 고르면 'KRW-BTC' 같은 코드만 남고 이름이 사라졌다.
    없으면 지어내지 않고 코드만 보여준다(§178).
  */
  const pickedName =
    found?.find((f) => f.code === code)?.name
    ?? QUICK_STOCKS.find((f) => f.code === code)?.name
    ?? ownItems.find((f) => f.code === code)?.name
    ?? '';
  const [portfolio, setPortfolio] = useState<MyPaperPortfolio | null>(null);

  // 장 상태는 포트폴리오와 함께 온다. 못 받았으면(구버전 백엔드) 막지 않는다 —
  // 화면이 모르는 것을 근거로 주문을 차단하면 멀쩡한 주문까지 못 넣는다.
  const session = portfolio?.market_session ?? null;
  const marketClosed = session ? !session.is_open : false;
  /**
   * 지금 고른 종목의 보유. 수량은 숏 진입 여부를 판단하는 데 쓰고,
   * 평단(선물은 진입가)은 일봉 차트의 기준선으로 넘긴다 — 새로 조회하지 않는다.
   */
  const held = portfolio?.holdings.find((h) => h.code === code) ?? null;
  const heldQty = held?.qty ?? 0;
  /*
    ★`null` 과 `[]` 는 다른 뜻이다★ `null` = 못 물어봤다 / `[]` = 물어봤고 정말 없다.
    예전에는 실패해도 이 값을 **안 지워서** 「계좌를 불러오지 못했습니다」 밑에
    낡은 체결이 아무 표식 없이 남았다(§178).
  */
  const [trades, setTrades] = useState<MyPaperTrade[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /** 조회 사유 상자. 무엇을 못 받았는지 이름으로 말한다(둘 다 성공이면 null). */
  const [loadNote, setLoadNote] = useState<{ title: string; desc: string } | null>(null);

  /*
    ★막기만 하면 갇힌다★ 모바일 기본 주문유형이 '시장가' 라, 장이 닫힌 채로
    들어오면 눌러도 계속 거부당한다. 닫혀 있으면 지정가로 옮겨 준다.
  */
  useEffect(() => {
    if (marketClosed && orderType === '시장가') setOrderType('지정가');
  }, [marketClosed, orderType]);

  /*
    ★두 조회를 따로 판정한다 (조각 ㋓⁗, §178)★
    `/portfolio` 는 `async` + 실시세 조회라 잘 터지고 `/trades` 는 순수 DB 읽기다 —
    함께 터질 이유가 없는데 예전에는 한 `try` 로 묶어, 체결 내역 하나만 막혀도
    예수금·평가금액·총자산·보유·예약주문을 **통째로 버렸다**. 이 화면은 주문을
    넣는 자리다 — 예수금이 안 보이면 고객은 주문을 못 넣는다.
    판정은 `src/lib/paperAccountLoadState.ts` 에 있다(형제 화면과 같은 `settle()`).
  */
  const load = useCallback(async () => {
    const [p, t] = await Promise.all([
      settle(api.getMyPaperPortfolio(market).then((r) => r.data)),
      settle(api.getMyPaperTrades(30, market).then((r) => r.data)),
    ]);
    const st = paperAccountLoadState<MyPaperPortfolio, MyPaperTrade>({
      portfolio: p,
      trades: t,
    });
    setPortfolio(st.portfolio);
    setTrades(st.trades);
    setLoadNote(st.errorTitle ? { title: st.errorTitle, desc: st.errorDesc || '' } : null);
  }, [market]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 종목이 바뀌면 실시세를 가져와 주문가를 채운다. 없으면 비운다(추정 금지). */
  const loadQuote = useCallback(async (target: string) => {
    // 종목이 비어 있으면 조회할 것이 없다 — 빈 코드로 서버를 두드리면 실패가
    // 하나 더 늘 뿐이고, 화면은 이미 '목록을 가져오지 못했습니다' 를 말하고 있다.
    if (!isPaperCodeReady(target)) { setQuote(null); setQuoteFail(null); setPrice(''); return; }
    try {
      const r = await api.getMyPaperQuote(target, market);
      setQuote(r.data);
      setQuoteFail(null);
      setPrice(r.data.available && r.data.price ? String(Math.round(r.data.price)) : '');
    } catch (e) {
      // §178: 못 불러온 것을 옛 시세로 보여주지 않는다. 그리고 **말없이 사라지지도
      // 않는다** — 받은 사유를 그대로 전한다(해석하지 않는다).
      setQuote(null);
      setQuoteFail(paperQuoteFailNote(e));
      setPrice('');
    }
  }, [market]);

  useEffect(() => {
    void loadQuote(code);
  }, [code, loadQuote]);

  /*
    검색은 타이핑이 멎은 뒤에 한 번만 — 글자마다 부르면 저사양 기기와 백엔드
    양쪽에 부담이고, 결과가 뒤늦게 도착해 순서가 뒤집힌다.
  */
  useEffect(() => {
    if (!searchable) return;
    const q = query.trim();
    if (q.length < 1) { setFound(null); setSearchNote(''); return; }
    let alive = true;
    const t = setTimeout(() => {
      void (async () => {
        try {
          const r = await api.searchMyPaperStocks(q, 20, market);
          if (!alive) return;
          setFound(r.data.items ?? []);
          setSearchNote(r.data.reason || '');
        } catch (e) {
          // §178: 못 찾은 것과 못 불러온 것을 구분한다.
          if (!alive) return;
          setFound([]);
          setSearchNote(apiErrorText(e, '종목을 검색하지 못했습니다.'));
        }
      })();
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [query, searchable, market]);

  // 자산군이 바뀌면 종목 목록을 새로 받고 첫 종목을 고른다.
  useEffect(() => {
    let alive = true;
    void (async () => {
      // 국내주식만 고정 종목표(QUICK_STOCKS)를 쓴다. 나머지 4자산군은 종목 체계가
      // 전부 달라(KRW-BTC / AAPL / BTC-USDT ...) 백엔드 목록을 받아야 한다.
      if (!usesOwnPicker) {
        setOwnItems([]);
        setOwnState('loaded');
        setOwnErr(null);
        setCode(nextPaperCode({ kind: 'kr_stock' }));
        return;
      }
      // 자산군을 바꿨으면 앞 시장의 결과를 그대로 두면 안 된다 — 다시 '묻는 중' 이다.
      setOwnState('loading');
      setOwnErr(null);
      try {
        const r = await api.getMyPaperMarkets(market);
        if (!alive) return;
        setOwnItems(r.data.items);
        setOwnState('loaded');
        setCode(nextPaperCode({ kind: 'list', items: r.data.items }));
      } catch (e) {
        if (!alive) return;
        setOwnItems([]);   // 목록을 지어내지 않는다
        // ★사유를 손에 쥔다★ 종전에는 예외를 인자로 받지도 않고 화면이
        // 「거래소 공개 API 응답 없음」이라고 못박았다 — 세션 만료·절전 기상
        // 갈래에서 틀린 말이다.
        setOwnState('failed');
        setOwnErr(e);
        // ★고른 종목도 함께 비운다★ 예전에는 여기서 `setCode` 를 안 불러
        // 이전 시장의 코드(국내주식 `005930`)가 코인·해외 계좌에 선택된 채
        // 남았고, 아래 주문 가드가 없어 그대로 전송돼 거부당했다.
        setCode(nextPaperCode({ kind: 'unavailable' }));
      }
    })();
    return () => { alive = false; };
  }, [market, usesOwnPicker]);

  /**
   * 예약(대기) 주문 취소.
   *
   * ★왜 필요한가★ 거래시간 게이트가 생기면서 장외 지정가는 전부 예약주문이 된다.
   * 매수 예약은 예수금을 잡아두므로, 취소 수단이 없으면 고객은 돈이 묶인 채
   * 풀 방법이 없다. 데스크톱에는 있었는데 모바일에만 없었다.
   */
  const cancelPending = (orderNo: string, label: string) => {
    Alert.alert('예약 취소', `${label}
이 예약주문을 취소할까요?`, [
      { text: '아니오', style: 'cancel' },
      {
        text: '취소하기',
        style: 'destructive',
        onPress: async () => {
          try {
            const r = await api.cancelMyPaperOrder(orderNo, market);
            // §178: 백엔드가 못 했다고 하면 그 사유를 그대로 보여준다.
            if (!r.data?.ok) Alert.alert('취소하지 못했습니다', r.data?.reason || '');
            await load();
          } catch (e) {
            Alert.alert('취소하지 못했습니다', apiErrorText(e, '알 수 없는 오류'));
          }
        },
      },
    ]);
  };

  const submit = async () => {
    // ★종목부터 본다★ 자산군을 바꿨는데 목록 조회가 막히면 고른 종목이 비어 있다.
    // 예전에는 가드가 없어 빈 코드(또는 이전 시장의 코드)가 그대로 전송됐다.
    if (!isPaperCodeReady(code)) {
      Alert.alert('입력 확인', NO_PAPER_CODE_NOTE);
      return;
    }
    // ★판정은 PC 와 한 벌이다(`paperQtyInput`)★ 여기는 `Number(qty)` 뿐이라
    //   주식 계좌에서도 소수 수량이 **그대로 백엔드로 나갔고**, 엔진이 안 잘라
    //   1.9주가 체결돼 보유로 남았다. 실전에 없는 수량이라 연습이 어긋난다.
    const parsed = paperQtyInput(qty, meta.integerQty);
    if (!parsed.ok) {
      Alert.alert('입력 확인', parsed.reason);
      return;
    }
    const q = parsed.qty;
    const p = Number(price);
    if (orderType === '지정가' && (!p || p <= 0)) {
      Alert.alert('입력 확인', '지정가 주문에는 주문 가격이 필요합니다.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.placeMyPaperOrder({
        code, side, qty: q, order_type: orderType, market,
        price: orderType === '지정가' ? p : undefined,
      });
      const r = res.data;
      if (r.ok && r.filled_qty > 0) {
        // ★수량이 줄어든 이유를 반드시 함께 말한다★ 예수금·보유 범위로 축소된
        //   체결은 전부 이 갈래(ok · status='partial')로 온다. 사유를 버리면
        //   화면에는 '부분 체결 — 0.03개' 만 뜨고 나머지 0.02개가 왜 없는지
        //   고객이 알 길이 없다(§178). 데스크톱은 이미 띄우고 있어서, 같은
        //   주문인데 기기에 따라 설명이 갈렸다.
        const lines = [
          // 코인은 '주'가 아니라 '개' — 단위를 자산군에 맞춘다.
          `${side === 'buy' ? '매수' : '매도'} ${fillQtyText(r.filled_qty, meta.integerQty)} @ ${paperMoney(r.avg_price, market)}`,
          // ★체결 근거와 «떼인 금액» 을 한 줄로★ PC 체결 상자와 같은 글자·같은
          //   순서다(`수수료` → `거래세`). 서버가 안 준 조각은 안 적는다(§178).
          joinCostParts(fillLabel(r), paperFillCostNote(r, market)),
          r.reason,
        ].filter(Boolean);
        Alert.alert(r.status === 'partial' ? '부분 체결' : '체결', lines.join('\n'));
      } else if (r.status === 'pending') {
        // 사라진 게 아니라 걸려 있다는 사실을 분명히 알린다.
        Alert.alert('미체결 대기', r.reason);
      } else {
        Alert.alert('체결되지 않음', r.reason);
      }
      await load();
    } catch (e: any) {
      Alert.alert('모의주문 실패', apiErrorText(e, '모의투자 주문을 넣지 못했습니다.'));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    Alert.alert('계좌 초기화', '보유 종목과 체결 내역이 모두 지워집니다.', [
      { text: '취소', style: 'cancel' },
      {
        text: '초기화',
        style: 'destructive',
        onPress: async () => {
          try {
            // ★1천만을 그대로 넘기고 있었다★ 달러 계좌(해외주식·글로벌 현물/선물)는
            //   시드가 $7,000 이라 거부되거나 1천만 달러가 됐다. 백엔드가 정하게 둔다.
            await api.resetMyPaperAccount(market);
            await load();
          } catch (e: any) {
            Alert.alert('계좌 초기화 실패', apiErrorText(e, '모의투자 계좌를 초기화하지 못했습니다.'));
          }
        },
      },
    ]);
  };

  return (
    <>
      <Stack.Screen options={{ title: '모의투자 (간편)' }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ padding: Spacing.md, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }}
            tintColor={Colors.textMuted}
          />
        }
      >
        <Text style={styles.lead}>
          증권사 계정·API 키 없이 실시세로 연습합니다. 실제 주문은 나가지 않습니다.
        </Text>

        {/* ★무엇을 못 받았는지 이름으로 말한다★ 예전에는 어느 쪽이 막혔든
            「계좌를 불러오지 못했습니다」 한 문장이라, 잔고는 멀쩡한데도
            고객이 계좌 전체가 죽은 줄 알았다(§178). */}
        {loadNote && (
          <View style={[styles.card, styles.errorCard]}>
            <Text style={styles.errorText}>{loadNote.title}</Text>
            <Text
              style={[
                styles.errorDesc,
                {
                  lineHeight: scaledLineHeight(
                    PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc,
                    fontScale,
                  ),
                },
              ]}
            >
              {loadNote.desc}
            </Text>
          </View>
        )}

        {/* 모의가 실전과 어디서 다른지 — 모르면 체험이 아니라 오해가 된다 */}
        <PaperDisclosures market={market} />

        {/*
          만져 본 다음 **넘어갈 길** — 이 자산군에서 실전까지 무엇이 남았는지.
          데스크톱에만 있던 것(`PaperGoLive.tsx`)이라 폰 고객은 무엇이 비어
          있는지 알 수 없었다. 전환 표시는 **기록일 뿐** 실자금 주문 권한을
          열지 않는다 — 실주문 가능 여부는 라이선스·증권사 실전 키가 정한다.
        */}
        <PaperGoLivePanel market={market} />

        {/* 계좌 요약 */}
        {portfolio && (
          <View style={styles.card}>
            <Row label="예수금" value={paperMoney(portfolio.cash, market)} />
            {/* ★예약이 잡아둔 돈을 숨기지 않는다★ 예수금은 그대로인데 주문이
                안 되면 고객은 이유를 알 수 없다. */}
            {!!portfolio.reserved_cash && portfolio.reserved_cash > 0 && (
              <Row
                label="주문가능"
                value={`${paperMoney(portfolio.available_cash ?? 0, market)} (예약 ${paperMoney(portfolio.reserved_cash, market)} 제외)`}
              />
            )}
            <Row label="평가금액" value={paperMoney(portfolio.stock_value, market)} />
            <Row label="총자산" value={paperMoney(portfolio.total_asset, market)} strong />
            <Row
              label="평가손익"
              value={`${paperMoney(portfolio.unrealized_pnl, market)} (${pct(portfolio.unrealized_pnl_rate)})`}
              color={portfolio.unrealized_pnl >= 0 ? Colors.profit : Colors.loss}
            />
            <Row label="실현손익" value={paperMoney(portfolio.realized_pnl, market)} />
            {/* ★평가 못 한 종목이 있으면 총자산을 단정하지 않는다★ */}
            {portfolio.partial && (
              <Text style={styles.notice}>⚠ {portfolio.notice}</Text>
            )}
          </View>
        )}

        {/* 자산군 */}
        {/*
          5자산군을 나란히 비교 — 화면을 옮겨다니지 않고 어디서 잘하는지 본다.
          기본은 접혀 있고 펼칠 때만 조회한다(계좌 5개 평가는 시세 조회가 따라붙는다).
        */}
        <PaperMarketCompare onPick={pickMarket} />

        <View style={styles.card}>
          <View style={styles.segment}>
            {(Object.keys(PAPER_MARKETS) as PaperMarket[]).map((m) => (
              <TouchableOpacity
                key={m}
                onPress={() => pickMarket(m)}
                style={[styles.segItem, market === m && { backgroundColor: Colors.info }]}
              >
                <Text style={styles.segText}>{PAPER_MARKETS[m].label}</Text>
                {/* ★단추 다섯 가운대 레버리지 계정은 하나다★ 가로로 달면 5토막 한 줄이
                    더 좀아지므로 ⟪이름 아랫줄⟫ 에 잔글자로 엉는다. */}
                {paperLeverageMarker(m) !== null && (
                  <Text style={styles.segLeverage}>{paperLeverageMarker(m)}</Text>
                )}
              </TouchableOpacity>
            ))}
          </View>
          {restoredNote !== '' && (
            <View style={styles.infoCard}>
              <Text
                style={[
                  styles.infoText,
                  {
                    lineHeight: scaledLineHeight(
                      PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText,
                      fontScale,
                    ),
                  },
                ]}
              >
                {restoredNote}
              </Text>
            </View>
          )}
        </View>

        {/* 종목 선택 */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>종목</Text>
          {/* ★출처를 단정하지 않는다★ 예전에는 '업비트 공개 API 응답 없음' 이라고
              못박혀 있었다. 이 자리는 4자산군이 함께 쓰는데, 글로벌 현물에서
              거래소가 막혀도 고객은 업비트가 죽었다고 읽었다. */}
          {!!ownNote && <Text style={styles.notice}>{ownNote}</Text>}

          {/* 5자산군 전부 전 종목 검색 — 목록은 자산군마다 앞에서 잘린다 */}
          {searchable && (
            <>
              <TextInput
                style={styles.input}
                value={query}
                onChangeText={setQuery}
                placeholder={PAPER_SEARCH_PLACEHOLDER[market]}
                placeholderTextColor={Colors.textMuted}
                autoCorrect={false}
                autoCapitalize="none"
              />
              {!!searchNote && <Text style={styles.notice}>{searchNote}</Text>}
            </>
          )}

          <View style={styles.chipWrap}>
            {/* 검색 전에는 기본 목록을 보여준다 — 국내는 자주 찾는 종목,
                나머지는 백엔드가 주는 목록(거래대금 상위에서 잘린 것). */}
            {(found ?? (market === 'kr_stock' ? QUICK_STOCKS : ownItems)).map((s) => (
              <TouchableOpacity
                key={s.code}
                onPress={() => setCode(s.code)}
                style={[styles.chip, code === s.code && styles.chipOn]}
              >
                {/* ★해외는 티커를 앞세운다★ 회사명이 'Apple Hospitality REIT'
                    처럼 길어 칩이 화면을 다 먹는다. 한국 종목명은 짧아 그대로 쓴다.
                    회사명은 아래 작게 붙여 무엇인지 알 수 있게 한다. */}
                <Text style={styles.chipText}>
                  {market === 'us_stock' ? s.code : s.name}
                </Text>
                {market === 'us_stock' && s.name !== s.code && (
                  <Text style={styles.chipSub} numberOfLines={1}>
                    {s.name}
                  </Text>
                )}
                {/* ★거래소가 지정한 사실만 알린다★ 막지 않는다 — 실전에서도
                    살 수 있는 종목이다. 좋다·나쁘다는 말하지 않는다. */}
                {'caution' in s && !!(s as { caution?: string }).caution && (
                  <Text style={styles.chipCaution}>
                    {(s as { caution?: string }).caution}
                  </Text>
                )}
              </TouchableOpacity>
            ))}
          </View>
          {/* ★고른 종목을 항상 보여준다★ 검색 결과를 갈아끼우면 방금 고른 칩이
              목록에서 사라져, 무엇을 주문하는지 알 수 없게 된다. */}
          {!!code && (
            <Text style={styles.picked}>
              선택: {code}
              {pickedName ? ` · ${pickedName}` : ''}
            </Text>
          )}
        </View>

        {/* 일봉 차트 — 고른 종목의 흐름. 접힌 상태가 기본이고 펼칠 때만 조회한다.
            ★왜 주문 위인가★ 흐름을 보고 나서 주문을 넣는 순서다. 주문 아래에
            두면 이미 누른 뒤에 보게 된다. */}
        <PaperCandlePanel code={code} market={market} avgPrice={held?.avg_price ?? null} />

        {/* 주문 */}
        <View style={styles.card}>
          <View style={styles.segment}>
            {(['buy', 'sell'] as const).map((s) => (
              <TouchableOpacity
                key={s}
                onPress={() => setSide(s)}
                style={[
                  styles.segItem,
                  side === s && { backgroundColor: s === 'buy' ? Colors.profit : Colors.loss },
                ]}
              >
                <Text style={styles.segText}>{s === 'buy' ? '매수' : '매도'}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* 장 상태를 주문 폼 안에 — 누르기 전에 알아야 의미가 있다. */}
          <MarketSessionNotice session={session} />

          {/* 시세 출처 — 지연인지 실시간인지 주문 전에 알린다.
              ★조회가 터졌을 때도 이 줄을 낸다★ 종전에는 `quote` 하나가 게이트라
              실패하면 줄이 통째로 사라져, 고객은 아무 말도 못 듣고 주문가를 손으로
              지어 넣게 됐다. `available === false` 갈래와 **같은 자리·같은 모양**이다. */}
          {!quote && !!quoteFail && (
            <View style={styles.quoteRow}>
              <Text style={styles.quoteSource}>{quoteFail}</Text>
            </View>
          )}
          {quote && (
            <View style={styles.quoteRow}>
              {quote.available && quote.price ? (
                <>
                  <Text style={styles.quotePrice}>
                    {paperMoney(quote.price, market)}
                  </Text>
                  <Text style={styles.quoteSource}>{quote.source_label || ''}</Text>
                  {quote.delayed && <Text style={styles.quoteDelayed}>지연</Text>}
                </>
              ) : (
                /* §178: 시세가 없으면 없다고 말한다 — 빈 칸으로 두면 모른다. */
                <Text style={styles.quoteSource}>
                  {quote.reason || '현재가를 가져오지 못했습니다.'}
                </Text>
              )}
            </View>
          )}

          <View style={styles.segment}>
            {(['시장가', '지정가'] as const).map((t) => (
              <TouchableOpacity
                key={t}
                onPress={() => setOrderType(t)}
                /* ★장외 시장가는 백엔드가 거부한다★ 누를 수 있게 두면 거부
                   메시지로만 알게 된다. 미리 막는다. */
                disabled={marketClosed && t === '시장가'}
                style={[
                  styles.segItem,
                  orderType === t && { backgroundColor: Colors.info },
                  marketClosed && t === '시장가' && { opacity: 0.3 },
                ]}
              >
                <Text style={styles.segText}>{t}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {orderType === '지정가' && (
            <TextInput
              style={styles.input}
              value={price}
              onChangeText={setPrice}
              keyboardType="number-pad"
              placeholder={`주문 가격 (${meta.currency === 'USD' ? '$' : '원'})`}
              placeholderTextColor={Colors.textMuted}
            />
          )}

          {/* ★이 가격대의 호가 단위를 화면이 말한다★ 여태 이 화면은 한 번도 말한 적이
              없다. 국내주식 모의체결은 지정가를 **호가에 맞춰 바꿔서** 판정하는데
              (`paper_fill.simulate_fill` → `round_to_tick`), 대기 목록에는 고객이 넣은
              원래 값이 그대로 남는다(`paper_account.py:569`) — 그 차이를 미리 말한다.
              코인(원화)은 모의가 맞추지 않는 대신 **실전 거래소가 맞춘다** — 그래서
              여기서 하는 말이 다르다(「실계좌에서는 반려될 수 있다」). 해외·글로벌은
              실제 호가 체계를 잰 적이 없어 그대로 침묵한다(§178). */}
          {/* ★큰글씨 고객에게는 줄 높이도 배율만큼 같이 키운다★ 코인(원화) 갈래는
              기본 배율에서도 두 줄이고(실측 370~558px vs 폭 328px) 130% 부터 윗줄
              받침과 아랫줄 첫 획이 닿는다 — 뒷줄이 안 읽히면 「모의체결은 이 단위를
              맞추지 않습니다」가 통째로 사라져 화면이 반대로 말하는 꼴이 된다
              (`lib/paperTickHintLineHeight`). 국내주식 갈래는 네 배율 다 한 줄이라
              화면이 0픽셀 안 바뀐다. */}
          {orderType === '지정가' && paperTickHint(market, price) !== null && (
            <Text
              style={[
                styles.tickHint,
                {
                  lineHeight: scaledLineHeight(
                    PAPER_TICK_HINT_LINE_HEIGHTS.tickHint,
                    fontScale,
                  ),
                },
              ]}
            >
              {paperTickHint(market, price)}
            </Text>
          )}
          {/* ★몰래 고쳐 보내지 않는다(§178)★ 전송되는 값은 칸에 둔 그대로고 막지도
              않는다 — 무슨 값으로 판정되는지 미리 알릴 뿐이다. */}
          {orderType === '지정가' && paperOffTickWarning(market, price, side) !== null && (
            <View style={styles.shortWarn}>
              <Text
                style={[
                  styles.shortWarnText,
                  {
                    lineHeight: scaledLineHeight(
                      PAPER_ORDER_WARN_LINE_HEIGHTS.offTick,
                      fontScale,
                    ),
                  },
                ]}
              >
                {paperOffTickWarning(market, price, side)}
              </Text>
            </View>
          )}
          <TextInput
            style={styles.input}
            value={qty}
            onChangeText={setQty}
            keyboardType={meta.integerQty ? 'number-pad' : 'decimal-pad'}
            placeholder={meta.integerQty ? '수량 (주)' : '수량 (개 · 소수 가능)'}
            placeholderTextColor={Colors.textMuted}
          />

          {/*
            ★숏 진입은 미리 알린다★ 선물에서 보유가 없는데 매도하면 '파는 것' 이
            아니라 **새 레버리지 숏 포지션이 열린다.** 모르고 누르면 의도치 않은
            방향 베팅이 되고, 청산가는 진입가 위에 생긴다.
          */}
          {meta.leveraged && side === 'sell' && heldQty === 0 && (
            <View style={styles.shortWarn}>
              <Text
                style={[
                  styles.shortWarnText,
                  {
                    lineHeight: scaledLineHeight(
                      PAPER_ORDER_WARN_LINE_HEIGHTS.shortEntry,
                      fontScale,
                    ),
                  },
                ]}
              >
                보유 수량이 없어 새 숏(하락 베팅) 포지션이 열립니다.
                가격이 오르면 손실이며, 청산가는 진입가 위에 생깁니다.
              </Text>
            </View>
          )}

          <TouchableOpacity
            onPress={submit}
            disabled={busy}
            style={[
              styles.submit,
              { backgroundColor: side === 'buy' ? Colors.profit : Colors.loss },
              busy && { opacity: 0.5 },
            ]}
          >
            {busy
              ? <ActivityIndicator color="#fff" />
              : (
                  /* 장외에는 체결이 아니라 예약이다 — '매수' 라고 하면 샀다고 오해한다. */
                  <Text style={styles.submitText}>
                    모의 {side === 'buy' ? '매수' : '매도'}{marketClosed ? ' 예약' : ''}
                  </Text>
                )}
          </TouchableOpacity>
        </View>

        {/*
          ★강제청산은 반드시 알린다★ 증거금 전액을 잃고 포지션이 사라졌는데
          화면이 조용하면, 고객은 무슨 일이 있었는지 모른 채 잔고만 줄어 있다.
          데스크톱에는 있었는데 모바일에만 없었다.
        */}
        {portfolio && !!portfolio.liquidated?.length && (
          <View style={styles.liqCard} accessibilityRole="alert">
            <Text style={styles.liqTitle}>
              강제청산 {portfolio.liquidated.length}건 — 증거금 전액 손실
            </Text>
            {portfolio.liquidated.map((l) => (
              <View key={`${l.code}-${l.liquidation_price}`}>
                {/* 큰글씨 고객은 이 한 줄이 115% 부터 두 줄이 된다 — 줄 높이를
                    글씨 배율만큼 같이 키운다(`lib/paperLiquidationLineHeight`). */}
                <Text
                  style={[
                    styles.liqRow,
                    {
                      lineHeight: scaledLineHeight(
                        PAPER_LIQUIDATION_LINE_HEIGHTS.liq,
                        fontScale,
                      ),
                    },
                  ]}
                >
                  {l.code} {l.leverage}배 · 진입 {paperMoney(l.avg_price, market)} →
                  {' '}청산 {paperMoney(l.liquidation_price, market)} ·
                  {' '}손실 {paperMoney(l.lost_margin, market)}
                </Text>
                {/*
                  ★함께 없어진 예약도 말한다★ 포지션이 청산되면 거기 걸어둔
                  익절·손절은 닫을 것이 없어 함께 취소된다. 말하지 않으면 고객은
                  "내 익절 주문은 어디 갔나" 를 스스로 알아내야 한다.
                */}
                {!!l.cancelled_orders?.length && (
                  <Text
                    style={[
                      styles.liqSubRow,
                      {
                        lineHeight: scaledLineHeight(
                          PAPER_LIQUIDATION_LINE_HEIGHTS.liqSub,
                          fontScale,
                        ),
                      },
                    ]}
                  >
                    ↳ 이 포지션에 걸어둔 청산 예약 {l.cancelled_orders.length}건도 함께
                    {' '}취소됨 ({l.cancelled_orders
                      .map(
                        (o) =>
                          `${o.side === 'buy' ? '매수' : '매도'} ` +
                          `${fillQtyText(o.qty, meta.integerQty)} @ ${paperMoney(o.limit_price, market)}`,
                      )
                      .join(', ')})
                  </Text>
                )}
              </View>
            ))}
          </View>
        )}

        {/* 유효기간이 지나 취소된 주문 — 조용히 사라지면 고객은 이유를 모른다 */}
        {portfolio && !!portfolio.expired_orders?.length && (
          <View style={styles.expiredCard} accessibilityRole="alert">
            <Text
              style={[
                styles.expiredText,
                { lineHeight: scaledLineHeight(PAPER_SETTLED_LINE_HEIGHTS.expired, fontScale) },
              ]}
            >
              예약주문 {portfolio.expired_orders.length}건이 유효기간이 지나 자동
              취소되었습니다 — 잡아둔 예수금은 돌려드렸습니다.
            </Text>
          </View>
        )}

        {/* 예약주문이 방금 체결됐으면 알린다 — 조용히 바뀌면 고객은 모른다 */}
        {portfolio && !!portfolio.newly_filled?.length && (
          <View style={styles.filledCard} accessibilityRole="alert">
            <Text style={styles.filledTitle}>
              예약주문 {portfolio.newly_filled.length}건이 체결되었습니다
            </Text>
            {portfolio.newly_filled.map((f) => (
              <Text
                key={f.order_no || `${f.code}-${f.avg_price}`}
                style={[
                  styles.filledRow,
                  { lineHeight: scaledLineHeight(PAPER_SETTLED_LINE_HEIGHTS.filled, fontScale) },
                ]}
              >
                {f.code} {f.side === 'buy' ? '매수' : '매도'}{' '}
                {fillQtyText(f.filled_qty, meta.integerQty)} @{' '}
                {paperMoney(f.avg_price ?? 0, market)}
              </Text>
            ))}
          </View>
        )}

        {/* 예약(대기) 주문 — 걸어둔 것을 볼 수 있어야 취소도 한다 */}
        {portfolio && !!portfolio.pending_orders?.length && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              예약 주문 ({portfolio.pending_orders.length}건)
            </Text>
            {portfolio.pending_orders.map((o) => {
              const label = `${o.side === 'buy' ? '매수' : '매도'} ${fillQtyText(o.qty, meta.integerQty)} @ ${paperMoney(o.limit_price, market)}`;
              return (
                <View key={o.order_no} style={styles.pendingRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pendingCode}>{o.code}</Text>
                    <Text
                      style={[
                        styles.pendingMeta,
                        { color: o.side === 'buy' ? Colors.profit : Colors.loss },
                      ]}
                    >
                      {label}
                    </Text>
                    {/* ★목록 값과 «판정하는 값»이 다르다는 것을 여기서도 말한다★
                        주문 칸의 배너는 주문을 내기 «전»에만 뜬다. 이미 걸어 둔 주문을
                        목록에서 보는 고객(앱을 다시 켠 고객 포함)에게는 그 사실을 말해
                        주는 곳이 한 곳도 없었다 — 목록은 고객이 넣은 원래 값을 그리고
                        (`paper_account.py:569`), 엔진은 호가에 맞춘 값으로 닿았는지를
                        본다(`paper_account.py:717` → `simulate_fill` → `tick_rule`).
                        ★위의 가격은 «넣으신 값 그대로» 둔다★ 판정가로 덮어쓰면 취소·
                        재주문 때 고객이 다른 값을 기억하게 된다 — 한 줄 덧붙일 뿐이다.
                        코인(원화)은 판정가가 아니라 «실계좌에서 반려될 수 있다» 를
                        말한다 — 모의는 맞추지 않고 실전 거래소는 맞추기 때문이다. */}
                    {!!paperPendingTickNote(market, o.limit_price, o.side) && (
                      <Text
                        style={[
                          styles.pendingTick,
                          {
                            lineHeight: scaledLineHeight(
                              PAPER_PENDING_LINE_HEIGHTS.tick,
                              fontScale,
                            ),
                          },
                        ]}
                      >
                        {paperPendingTickNote(market, o.limit_price, o.side)}
                      </Text>
                    )}
                    {/* 언제까지 살아 있는 주문인지 — 실전 지정가처럼 당일 유효다 */}
                    {!!o.valid_date && (
                      <Text style={styles.pendingValid}>
                        {o.valid_date} 장 마감 시 자동 취소
                      </Text>
                    )}
                    {/* 가격은 닿았는데 돈이 모자라 못 채운 주문 — 표시가 없으면
                        고객은 지정가에 닿는 것을 보고도 왜 체결이 안 되는지
                        알 수 없다(§178). 갭에서 흔하다. */}
                    {!!o.hold_reason && (
                      <Text
                        style={[
                          styles.pendingHold,
                          {
                            lineHeight: scaledLineHeight(
                              PAPER_PENDING_LINE_HEIGHTS.hold,
                              fontScale,
                            ),
                          },
                        ]}
                      >
                        {o.hold_reason}
                      </Text>
                    )}
                  </View>
                  <TouchableOpacity
                    onPress={() => cancelPending(o.order_no, `${o.code} ${label}`)}
                    style={styles.cancelBtn}
                    accessibilityRole="button"
                  >
                    <Text style={styles.cancelText}>취소</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
            <Text
              style={[
                styles.pendingNote,
                { lineHeight: scaledLineHeight(PAPER_PENDING_LINE_HEIGHTS.note, fontScale) },
              ]}
            >
              개장 중 지정가에 닿으면 체결됩니다. 매수 예약은 예수금을 잡아둡니다.
              {portfolio.pending_orders.some((o) => o.valid_date)
                ? ' 유효기간이 지나면 자동 취소되고 예수금이 풀립니다.'
                : ''}
            </Text>
          </View>
        )}

        {/* 보유 종목 */}
        {portfolio && portfolio.holdings.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>보유 종목</Text>
            {portfolio.holdings.map((h) => {
              // ★롱·숏을 같은 눈으로 본다★ 방향 판정은 `liquidationRisk` 한 곳에만
              //   있고, 데스크톱과 같은 파일 내용을 쓴다 — 두 화면이 다른 식을 쓰면
              //   둘 중 하나는 반드시 틀린다.
              const risk = liquidationRisk(h.qty, h.liquidation_gap_pct);
              return (
              <View key={h.code}>
                <View style={styles.holdingRow}>
                  <Text style={styles.holdingCode}>{h.code}</Text>
                  <Text style={styles.holdingQty}>{fillQtyText(h.qty, meta.integerQty)}</Text>
                  {/* ★평가 불가 종목은 손익을 비우고 사유를 보여준다★ */}
                  <Text
                    style={[
                      styles.holdingPnl,
                      { color: h.valuation_available
                          ? ((h.pnl ?? 0) >= 0 ? Colors.profit : Colors.loss)
                          : Colors.textMuted },
                    ]}
                  >
                    {h.valuation_available
                      ? `${paperMoney(h.pnl, market)} (${pct(h.pnl_rate)})`
                      : '현재가 조회 실패'}
                  </Text>
                </View>
                {/*
                  ★레버리지 포지션은 청산가를 반드시 함께 보여준다★
                  3배면 진입가 대비 약 33%, 10배면 약 10%만 움직여도 증거금이
                  사라진다. 폰에는 이 줄이 아예 없어서, 고객이 청산가를 처음 보는
                  순간이 "증거금 전액 손실" 통보와 동시였다.
                */}
                {(h.leverage ?? 1) > 1 && (
                  <View style={styles.holdingLevRow}>
                    <Text style={styles.holdingLevMeta}>
                      {h.leverage}배 · 증거금 {paperMoney(h.margin ?? null, market)}
                    </Text>
                    {h.liquidation_price ? (
                      <Text
                        style={[
                          styles.holdingLiq,
                          risk.danger ? styles.holdingLiqDanger : null,
                        ]}
                        accessibilityLabel={
                          `${h.code} 청산가 ${paperMoney(h.liquidation_price, market)}. ${risk.title}`
                        }
                      >
                        청산 {paperMoney(h.liquidation_price, market)}{risk.gapText}
                      </Text>
                    ) : (
                      // ★모르는 것을 안전하다고 말하지 않는다★ 청산가를 못 구하면
                      //   빈칸으로 두지 않고 못 구했다고 쓴다(§178).
                      <Text style={styles.holdingLevMeta}>청산가 계산 불가</Text>
                    )}
                  </View>
                )}
              </View>
              );
            })}
            {portfolio.holdings.some((h) => (h.leverage ?? 1) > 1) && (
              <Text style={styles.footnote}>
                청산가에 닿으면 증거금 전액을 잃고 포지션이 강제청산됩니다.
                괄호는 청산까지 남은 여유 — 롱은 내릴 여유(−), 숏은 오를 여유(+)입니다.
              </Text>
            )}
          </View>
        )}

        {/* 체결 내역 — ★못 물어본 것을 '없다' 로 찍지 않는다★ (§178)
            `trades === null` 이면 조회가 막힌 것이다. 예전에는 이때도 카드가
            그냥 사라져 고객이 '체결이 하나도 없다' 로 읽었다. */}
        {/* ★`loadNote` 를 함께 본다★ 이 화면에는 로딩 게이트가 없어서 첫 마운트
            직후에도 `trades` 는 `null` 이다 — 물어보기 전에 '못 불러왔다' 고
            말하면 그것도 없는 사실을 찍는 것이다(§178). 조회가 한 번 끝나야
            `loadNote` 가 생긴다. */}
        {trades === null && loadNote !== null && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>체결 내역</Text>
            <Text
              style={[
                styles.errorDesc,
                {
                  lineHeight: scaledLineHeight(
                    PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc,
                    fontScale,
                  ),
                },
              ]}
            >
              체결 내역을 불러오지 못했습니다 — 체결이 없다는 뜻이 아닙니다.
              화면을 아래로 당기면 다시 시도합니다.
            </Text>
          </View>
        )}
        {trades !== null && trades.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>체결 내역</Text>
            {trades.map((t) => (
              <View key={t.order_no} style={styles.holdingRow}>
                <Text style={[styles.holdingCode, { color: t.side === 'buy' ? Colors.profit : Colors.loss }]}>
                  {t.side === 'buy' ? '매수' : '매도'}
                </Text>
                <Text style={styles.holdingQty}>{t.code}</Text>
                <Text style={styles.holdingPnl}>
                  {fillQtyText(t.qty, meta.integerQty)} @ {paperMoney(t.price, market)}
                  {fillBasisSuffix(t)}
                </Text>
              </View>
            ))}
            {/* ★체결 한 건이 무엇을 근거로 체결됐는지 (조각 ⓡ-1ᵇ¹ᵇ‴ᵃ¹ᵃ¹ᵖ)★
                예약 주문은 스케줄러가 체결시켜 「… · 지연 시세」 결과 문구가 아예
                없다 — 고객이 그 체결을 만나는 곳은 이 목록 한 곳뿐이다.
                서버가 `delayed` 를 안 준 옛 기록에는 아무 말도 하지 않는다(§178). */}
            {fillBasisFootnotes(trades).map((f) => (
              <Text key={f} style={styles.footnote}>{f}</Text>
            ))}
          </View>
        )}

        <TouchableOpacity onPress={reset} style={styles.resetBtn}>
          <Text style={styles.resetText}>계좌 초기화</Text>
        </TouchableOpacity>
      </ScrollView>
    </>
  );
}

function Row({ label, value, strong, color }: {
  label: string; value: string; strong?: boolean; color?: string;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, strong && { fontWeight: FontWeight.bold }, color ? { color } : null]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  shortWarn: {
    backgroundColor: 'rgba(255, 214, 10, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 214, 10, 0.35)',
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  shortWarnText: { color: Colors.warning, fontSize: FontSize.xs },
  /**
   * 호가 단위 안내 — 경고가 아니라 「지금 값이 어느 단위 위인가」를 그냥 알려 준다.
   * ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
   * 부르는 자리가 `PAPER_TICK_HINT_LINE_HEIGHTS.tickHint` 를 배선한다
   * (`src/lib/paperTickHintLineHeight.ts`). 두 곳에 적으면 값이 갈린다.
   */
  tickHint: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    marginTop: -Spacing.xs,
    marginBottom: Spacing.sm,
  },
  screen: { flex: 1, backgroundColor: Colors.background },
  lead: { color: Colors.textMuted, fontSize: FontSize.xxs, marginBottom: Spacing.sm },
  card: {
    backgroundColor: Colors.surface, borderRadius: Radius.md,
    padding: Spacing.md, marginBottom: Spacing.sm,
  },
  errorCard: { borderWidth: 1, borderColor: Colors.loss },
  errorText: { color: Colors.loss, fontSize: FontSize.xs },
  /**
   * 사유 본문 — 제목만으로는 무엇이 멀쩡한지 알 수 없다.
   * ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
   * 부르는 두 자리가 `PAPER_LOAD_FAIL_LINE_HEIGHTS.errorDesc` 를 배선한다
   * (`src/lib/paperLoadFailLineHeight.ts`). 두 곳에 적으면 값이 갈린다.
   */
  errorDesc: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    marginTop: Spacing.xs,
  },
  liqCard: {
    backgroundColor: 'rgba(239,68,68,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.50)',
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: 3,
  },
  liqTitle: { color: Colors.loss, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  liqRow: { color: Colors.textSecondary, fontSize: 11 },
  liqSubRow: { color: Colors.textMuted, fontSize: 11 },
  filledCard: {
    backgroundColor: 'rgba(59,130,246,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.40)',
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: 3,
  },
  filledTitle: { color: Colors.info, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  // 줄 높이는 `src/lib/paperSettledLineHeight` 한 곳에 있다 — 배율만큼 키워 쓴다.
  filledRow: { color: Colors.textSecondary, fontSize: 11 },
  chipSub: { color: Colors.textMuted, fontSize: 9, maxWidth: 120 },
  chipCaution: { color: Colors.warning, fontSize: 9, marginTop: 1 },
  picked: { color: Colors.textSecondary, fontSize: 11, marginTop: Spacing.sm },
  quoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: Spacing.sm,
    flexWrap: 'wrap',
  },
  quotePrice: {
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
  quoteSource: { color: Colors.textMuted, fontSize: 11, flexShrink: 1 },
  quoteDelayed: { color: Colors.warning, fontSize: 10 },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  pendingCode: { color: Colors.textPrimary, fontSize: FontSize.sm },
  pendingValid: { color: Colors.textMuted, fontSize: 10, marginTop: 1 },
  // 판정가 안내 — 「돈이 모자라 못 채움」(pendingHold)과 같은 계열의 주의색이다.
  pendingTick: { color: '#fcd34d', fontSize: 10, marginTop: 2 },
  //: 보류 사유 — 만료 안내(회색)와 달리 고객이 손을 써야 하는 것이라 눈에 띄게.
  pendingHold: { color: '#fcd34d', fontSize: 10, marginTop: 3 },
  expiredCard: {
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.40)',
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  // 줄 높이는 `src/lib/paperSettledLineHeight` 한 곳에 있다 — 배율만큼 키워 쓴다.
  expiredText: { color: Colors.warning, fontSize: 11 },
  pendingMeta: { fontSize: 11, marginTop: 2 },
  cancelBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cancelText: { color: Colors.textSecondary, fontSize: 11 },
  pendingNote: {
    color: Colors.textMuted,
    fontSize: 10,
    marginTop: Spacing.sm,
  },
  cardTitle: {
    color: Colors.textSecondary, fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold, marginBottom: Spacing.xs,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  rowLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  rowValue: { color: Colors.textPrimary, fontSize: FontSize.xs },
  notice: { color: Colors.warning, fontSize: FontSize.xxs, marginTop: Spacing.xs },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm,
    borderWidth: 1, borderColor: Colors.border,
  },
  chipOn: { backgroundColor: Colors.info, borderColor: Colors.info },
  chipText: { color: Colors.textPrimary, fontSize: FontSize.xs },
  segment: { flexDirection: 'row', gap: 6, marginBottom: Spacing.xs },
  /** 되살린 칸을 설명하는 한 줄 — 경고가 아니라 안내다(성과 화면과 같은 꼴). */
  infoCard: {
    backgroundColor: Colors.infoBg,
    borderWidth: 1,
    borderColor: Colors.infoBorder,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginTop: Spacing.xs,
  },
  /**
   * 되살린 칸을 알리는 안내 본문 — 뒷줄에 「종목·수량도 새로 잡혔다」가 온다.
   * ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
   * 부르는 자리가 `PAPER_RESTORED_NOTE_LINE_HEIGHTS.infoText` 를 배선한다
   * (`src/lib/paperRestoredNoteLineHeight.ts`). 두 곳에 적으면 값이 갈린다.
   */
  infoText: { color: Colors.textSecondary, fontSize: FontSize.xxs },
  segItem: {
    flex: 1, paddingVertical: 8, borderRadius: Radius.sm,
    borderWidth: 1, borderColor: Colors.border, alignItems: 'center',
  },
  segText: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  /** 「레버리지」 잔글자 — 효도는 형제 `PaperMarketCompare.styles.badge` 와 같다(10·warning). */
  segLeverage: { color: Colors.warning, fontSize: 10, marginTop: 1 },
  input: {
    backgroundColor: Colors.background, borderRadius: Radius.sm,
    borderWidth: 1, borderColor: Colors.border,
    color: Colors.textPrimary, paddingHorizontal: 12, paddingVertical: 10,
    fontSize: FontSize.sm, marginBottom: Spacing.xs,
  },
  submit: { paddingVertical: 12, borderRadius: Radius.sm, alignItems: 'center', marginTop: Spacing.xs },
  submitText: { color: '#fff', fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  holdingRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingVertical: 4,
  },
  holdingCode: { color: Colors.textPrimary, fontSize: FontSize.xs, flex: 1 },
  holdingQty: { color: Colors.textSecondary, fontSize: FontSize.xs, flex: 1, textAlign: 'center' },
  holdingPnl: { fontSize: FontSize.xs, flex: 1.4, textAlign: 'right' },
  holdingLevRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingBottom: 4, gap: Spacing.sm,
  },
  holdingLevMeta: { color: Colors.textMuted, fontSize: 10, flexShrink: 1 },
  /** 여유가 남은 청산가는 주의(노랑) — 데스크톱 `text-amber-400` 과 같은 자리다. */
  holdingLiq: { color: Colors.warning, fontSize: 10, textAlign: 'right' },
  /** 여유 10% 미만이거나 이미 지나쳤으면 강조 — 데스크톱 `text-loss` 와 같다. */
  holdingLiqDanger: { color: Colors.loss, fontWeight: FontWeight.semibold },
  footnote: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: Spacing.xs },
  resetBtn: { alignItems: 'center', paddingVertical: 12 },
  resetText: { color: Colors.textMuted, fontSize: FontSize.xs },
});
