/**
 * 정보 — 관심종목 / 등락 상위
 *
 * ★§178 — 박제된 종목표를 걷어냈다★
 *   '검색종목' 탭은 7종목(두산 1,169,000원 · DL +27.29% …)이 **소스에 박혀**
 *   있었다. 시장이 어떻든 항상 같은 값이 나왔고, 그 줄을 누르면 고가·저가·
 *   상한가·PER·PBR 까지 가격에서 지어낸 값(`price * 1.02`, `per: 18.5` …)이
 *   시세 탭과 관심종목 저장소로 흘러 들어갔다.
 *   지금은 `/api/market/movers` 실데이터만 그린다 — 못 받으면 빈 상태 + 사유.
 *
 * ★못 하는 것을 하는 척하지 않는다★
 *   세력·골든크로스·매수강도·PER 같은 조건 칩과 입력칸이 있었지만 **어느 것도
 *   결과에 영향을 주지 않았다**(누르면 색만 바뀐다). 실데이터 소스가 있는
 *   자산군 선택(국내주식·미국주식·코인)으로 바꿨다.
 *   ★조건검색은 되살렸다★ 소스는 그때도 있었다 — 백엔드 `/api/condition/*`
 *   (프리셋 5종 + 내 조건식 + 스캔)를 모바일이 부르지 않았을 뿐이다. 지금은
 *   이 탭의 '조건검색' 줄에서 `app/condition-search.tsx` 로 들어간다.
 *
 * ★거래량 칸의 뜻이 자산군마다 다르다★ 코인은 24시간 거래대금(원), 국내주식은
 *   거래량, 미국주식은 백엔드가 값을 주지 않는다(0) — 헤더 문구로 구분하고
 *   값이 없으면 '-' 를 쓴다. 0 을 거래량 0 인 척하지 않는다.
 *   ★통화까지 밝힌다(조각 ㉠-11)★ 관심종목은 자산군이 **섞여**, 글로벌 줄의
 *   24h 거래대금(USDT)이 바로 윗줄 코인(원화) 거래대금과 같은 칸에 선다. 이 칸은
 *   제 안에 `fmtVolume` 을 따로 두어 「132.0억」이라고만 적었다 — 시세 탭은 같은
 *   값을 「132.6억 USDT」로 적고 있었다. 규칙을 한 벌로 합쳤다
 *   (`lib/watchVolumeCell` -> `lib/volumeText`).
 *
 * ★§178 — 관심종목이 '저장 당시 가격' 을 현재가인 척 보여주던 문제★
 *   관심종목은 별표를 누른 순간의 `SelectedStock`(가격·등락률·거래량)을 통째로
 *   기기에 저장한다(`store/watchlist.ts`). 그 저장본에는 **시각이 없다.**
 *   그래서 며칠 전에 담아 둔 종목이 오늘 시세인 것처럼 현재가 칸에 그려졌고,
 *   위에서 걷어낸 박제 종목표로 담아 둔 항목이 있으면 **지어낸 값**(두산
 *   1,169,000원 …)이 그대로 남아 있었다.
 *   지금은 **저장된 가격을 아예 그리지 않는다.** 화면에 들어올 때마다
 *   `/api/market/quote` 로 실시세를 다시 받아 그 값만 쓴다. 못 받은 줄은
 *   숫자 대신 '-' 와 사유를 적는다 — 오래된 숫자를 현재가인 척 두지 않는다.
 *   ★글로벌 현물·선물은 다른 라우트에 묻는다(조각 ㉠-10)★ `/api/market/quote` 는
 *   그 둘을 받지 않는다. 여태 그 줄은 「이 자산군은 시세 갱신을 지원하지
 *   않습니다」로 남았는데, **시세 탭은 그 둘을 이미 그리고 있었다** — 소스가
 *   없는 게 아니라 이 목록이 안 물어본 것이었다. 지금은 시세 탭과 같은 라우트
 *   (`/api/futures/ticker`)에 같은 잣대로 묻는다(`lib/globalWatchQuote`).
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { CONDITION_SEARCH_ROUTE, CONDITION_SEARCH_SCREEN_TITLE } from '../../src/lib/conditionSearchGuide';
import { EmptyState } from '@/src/ui';
import { useSelectedStock, type SelectedAssetClass } from '../../src/store/selected';
import { loadWatchlistResult } from '../../src/store/watchlist';
import {
  WATCH_TAB_FAIL_TITLE,
  canClaimEmptyWatchTab,
  watchTabFailNote,
  type WatchLoadState,
} from '@/src/lib/watchlistTabNote';
import { moversFailNote, MOVERS_FAIL_TITLE } from '@/src/lib/moversFailNote';
import { scaledLineHeight } from '@/src/lib/scaledLineHeight';
import { SESSION_CAVEAT_LINE_HEIGHTS } from '@/src/lib/sessionCaveatLineHeight';
import { INFO_ROW_NOTE_LINE_HEIGHTS } from '@/src/lib/infoRowNoteLineHeight';
import { usWatchRow, krWatchRow, thrownWatchRow, type WatchQuoteRow } from '@/src/lib/watchlistQuoteRow';
import {
  globalWatchSymbol,
  acceptGlobalTicker,
  globalWatchRow,
  GLOBAL_WATCH_FAIL_NOTE,
  type GlobalWatchClass,
  type GlobalTickerResp,
} from '@/src/lib/globalWatchQuote';
import { exchangeTryOrder } from '@/src/lib/quoteExchange';
import { watchVolumeCellText } from '@/src/lib/watchVolumeCell';
import { moverRow, moversTopNotice } from '@/src/lib/moverRow';
import { moversSessionCaveat, moversSessionMarket, moversSessionNote } from '@/src/lib/moversSessionNote';
import api, {
  fetchMovers,
  fetchMarketQuote,
  fetchMarketSession,
  type MyPaperMarketSession,
  type MoversAsset,
  type QuoteAsset,
} from '../../src/api/client';
import { useTabRefresh } from '../../src/hooks/useTabRefresh';

type Tab = 'watch' | 'movers';

const ASSETS: {
  id: MoversAsset;
  label: string;
  badge: string;
  assetClass: SelectedAssetClass;
}[] = [
  { id: 'kr_stock', label: '국내주식', badge: '국내', assetClass: 'stock' },
  { id: 'us_stock', label: '미국주식', badge: '미국', assetClass: 'us_stock' },
  { id: 'coin', label: '코인(원화)', badge: '코인', assetClass: 'crypto' },
];

// `/api/market/quote` 로 갱신되는 자산군. 글로벌 현물·선물은 이 라우트에 **없다** —
// 없는 것을 있는 척 매핑하지 않고, 그 둘은 아래 `loadGlobalRow` 가 시세 탭과 같은
// 라우트(`/api/futures/ticker`)에 따로 묻는다(조각 ㉠-10).
const QUOTE_ASSET: Partial<Record<SelectedAssetClass, QuoteAsset>> = {
  stock: 'kr_stock',
  us_stock: 'us_stock',
  crypto: 'coin',
};

// 관심종목은 자산군이 섞인다 — 거래량 칸의 뜻이 줄마다 다르므로 배지로 밝힌다.
const CLASS_BADGE: Record<SelectedAssetClass, string> = {
  stock: '국내',
  us_stock: '미국',
  crypto: '코인',
  spot: '현물',
  futures: '선물',
};

/**
 * 글로벌 현물·선물 한 줄 — 시세 탭이 쓰는 라우트에 그대로 묻는다(조각 ㉠-10).
 *
 * ★거래소를 바꿔 가며 두드린다★ 바이낸스가 500 을 내는 날이 있어 후보 체인이
 * 필요하다(`lib/quoteExchange` 의 실측 근거). 값을 준 거래소는 기억해 뒀다가
 * 다음 줄이 먼저 시도한다 — 관심종목이 열 줄이면 죽은 거래소의 타임아웃을
 * 열 번 기다리게 된다.
 * ★판정은 순수 모듈이 한다★ 무엇을 받아들일지(`acceptGlobalTicker`)와 무엇을
 * 적을지(`globalWatchRow`)를 이 화면이 따로 정하면 시세 탭과 말이 갈린다.
 */
let preferredGlobalEx: string | null = null;

async function loadGlobalRow(cls: GlobalWatchClass, code: string): Promise<WatchQuoteRow> {
  const symbol = globalWatchSymbol(cls, code);
  // 심볼을 못 만들면 아무 심볼이나 지어내 묻지 않는다(§178).
  if (!symbol) {
    return { price: null, changePct: null, volume: null, note: '종목코드를 읽을 수 없습니다' };
  }
  for (const ex of exchangeTryOrder(preferredGlobalEx)) {
    try {
      const resp = (await api.get<GlobalTickerResp>(
        `/api/futures/ticker/${symbol}?exchange=${ex}`,
      )).data;
      // 실시세가 아니거나(mock) 다른 시장을 읽은 응답이면 다음 거래소로 간다.
      if (!acceptGlobalTicker(cls, resp)) continue;
      preferredGlobalEx = ex;
      return globalWatchRow(cls, resp, ex);
    } catch {
      // 이 거래소가 죽었다 — 다음 후보를 두드린다.
    }
  }
  return { price: null, changePct: null, volume: null, note: GLOBAL_WATCH_FAIL_NOTE };
}

interface Row {
  code: string;
  name: string;
  badge: string;
  assetClass: SelectedAssetClass;
  price: number | null;           // null = 아직 모름 (0 원이 아니다)
  changePct: number | null;
  volume: number | null;          // null = 값 없음 (거래량 0 이 아니다)
  volumeKind: 'qty' | 'turnover';
  note?: string;                  // 실시세를 못 받은 줄의 사유 (§178)
  // 값을 그린 줄이 **무슨 값인지**(해외주식: 통화·실시세/장마감/일봉).
  // ★탭 맨 위 한 줄로 뭉치지 않는다★ 목록은 자산군이 섞여, 「장마감 최근가」가
  // 어느 줄 이야기인지 알 수 없으면 고객은 장 마감 가격으로 지정가를 낸다(§178).
  sourceNote?: string;
}

// 1,000 미만은 소수점이 값의 일부다(달러 주가·저가 코인). 반올림해 뭉개지 않는다.
function fmtPrice(v: number | null): string {
  if (v == null || v <= 0) return '-';
  if (v >= 1000) return Math.round(v).toLocaleString();
  return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

// 저장본에서 가져오는 것은 **코드·이름·자산군뿐**이다. 가격·등락률·거래량은
// 저장 시각이 없는 옛 값이라 현재가 칸에 둘 수 없다 — 실시세로 다시 받는다(§178).
function toRow(s: {
  code: string;
  name: string;
  assetClass?: SelectedAssetClass;
}): Row {
  const ac = s.assetClass ?? 'stock';
  return {
    code: s.code,
    name: s.name,
    badge: CLASS_BADGE[ac] ?? '관심',
    assetClass: ac,
    price: null,
    changePct: null,
    volume: null,
    // 코인(원화)·글로벌 코인은 거래**대금**(24h)이다 — 주식의 거래량과 뜻이 다르다.
    volumeKind: ac === 'crypto' || ac === 'spot' || ac === 'futures' ? 'turnover' : 'qty',
  };
}

export default function InfoScreen() {
  // 큰글씨 고객의 세션 단서 줄 높이를 배율만큼 같이 키운다(`lib/sessionCaveatLineHeight`).
  // 종목 줄의 사유·단위 문장도 같이 키운다(`lib/infoRowNoteLineHeight`).
  const { fontScale } = useWindowDimensions();
  const { setStock } = useSelectedStock();
  const [tab, setTab] = useState<Tab>('watch');
  const [asset, setAsset] = useState<MoversAsset>('kr_stock');
  const [watchRows, setWatchRows] = useState<Row[]>([]);
  const [moverRows, setMoverRows] = useState<Row[]>([]);
  // ★사유를 버리지 않는다(조각 ㊳⁸)★ 종전에는 `catch {` 가 예외를 인자로 받지도 않아
  //   세션이 끊긴 고객에게도 «네트워크를 확인하라» 고만 했다(§178).
  const [moverFailNote, setMoverFailNote] = useState('');
  const [notice, setNotice] = useState('');
  // ★표의 숫자가 «언제» 것인지★ 장이 닫힌 뒤에도 칸 이름은 「현재가」다 —
  //   그 말이 참이려면 장중이어야 한다. 판정·문구는 `lib/moversSessionNote`
  //   (시세 탭과 같은 한 벌). 못 받으면 아무 말도 안 붙인다(§178).
  const [moversSession, setMoversSession] = useState<MyPaperMarketSession | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [watchLoading, setWatchLoading] = useState(false);
  /**
   * 저장된 관심종목 목록을 **어디까지 아는가**(조각 ㊳⁶).
   * 예전에는 읽기 실패가 `[]` 로 내려와 「관심종목이 없습니다」로 그려졌다 —
   * 별표를 담아 둔 고객에게 잰 적 없는 것을 없다고 단언한 것이다(§178).
   */
  const [watchState, setWatchState] = useState<WatchLoadState>('loading');
  const [watchFailNote, setWatchFailNote] = useState('');

  /**
   * 관심종목 — 기기에는 코드·이름만 믿고, 가격은 **매번 실시세로 다시 받는다.**
   * 저장본의 가격에는 시각이 없어 며칠 전 값인지 알 수 없다(§178).
   *
   * `alive` 로 화면을 떠난 뒤의 setState 를 막는다 — 종목이 여러 개면 응답이
   * 화면을 떠난 뒤에 오고, 그때 옛 화면 상태를 되살리면 다음 진입분과 섞인다.
   * 동시 4건까지만 띄운다(셀룰러 회선·백엔드 외부 API 레이트리밋).
   */
  const loadWatch = React.useCallback(async (alive: () => boolean) => {
    const stored = await loadWatchlistResult();
    if (!alive()) return;
    if (!stored.ok) {
      // 못 읽었다 — 빈 목록으로 그리되 '없다' 고 말하지는 않는다.
      setWatchRows([]);
      setWatchState('failed');
      setWatchFailNote(watchTabFailNote(stored.error));
      setWatchLoading(false);
      return;
    }
    const rows = stored.items.map(toRow);
    setWatchRows(rows);
    setWatchState('known');
    setWatchFailNote('');
    if (rows.length === 0) {
      setWatchLoading(false);
      return;
    }
    setWatchLoading(true);

    const next = [...rows];
    let cursor = 0;
    const worker = async () => {
      while (cursor < next.length && alive()) {
        const i = cursor++;
        const r = next[i];
        const asset = QUOTE_ASSET[r.assetClass];
        if (r.assetClass === 'spot' || r.assetClass === 'futures') {
          // ★없는 게 아니라 안 물어봤던 자리다(조각 ㉠-10)★ 시세 탭은 이 둘을
          //   이미 그린다 — 같은 라우트에 같은 잣대로 묻는다.
          next[i] = { ...r, ...(await loadGlobalRow(r.assetClass, r.code)) };
        } else if (!asset) {
          // 있는 척하지 않는다 — 이 자산군은 시세를 받을 곳이 없다.
          next[i] = { ...r, note: '이 자산군은 시세 갱신을 지원하지 않습니다' };
        } else {
          try {
            const q = (await fetchMarketQuote(asset, r.code)).data;
            // ★해외주식은 시세 탭과 같은 판정을 쓴다(조각 ㉠-9″)★ 규칙을 두 벌 두면
            //   같은 응답을 시세 탭은 「장마감」, 이 목록은 「실시세」 라 말하게 된다.
            const got =
              r.assetClass === 'us_stock'
                ? usWatchRow(r.code, q)
                : krWatchRow(q, '시세를 받지 못했습니다');
            next[i] = { ...r, name: q.name || r.name, ...got };
          } catch (e) {
            // ★던져진 사유를 버리지 않는다(조각 ᵈʳᵛ-h⁴)★ 종전에는 `catch {}` 가 예외를
            //   통째로 버려, 세션이 만료된 회에도 서버가 500 으로 거절한 회에도 줄에는
            //   늘 같은 일곱 글자만 섰다. 문장을 짓는 규칙은 폰 한 벌(`quoteFailNote`)이다.
            next[i] = { ...r, ...thrownWatchRow(e) };
          }
        }
        if (alive()) setWatchRows([...next]);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (!alive()) return;
    setWatchLoading(false);
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      let on = true;
      loadWatch(() => on);
      return () => {
        on = false;
      };
    }, [loadWatch]),
  );

  const loadMovers = React.useCallback(async () => {
    setState('loading');
    try {
      const meta = ASSETS.find((a) => a.id === asset) ?? ASSETS[0];
      const res = (await fetchMovers(asset, 20)).data;
      // ★미국주식 줄은 관심종목과 같은 판정을 쓴다(조각 ㉠-12)★ 「미국」 배지 옆의
      //   241.5 가 달러인지 원인지, 실시세인지 장마감 최근가인지 줄에 적힌다.
      //   판정을 여기서 따로 하면 같은 응답을 옆 탭과 다르게 말하게 된다.
      const rows: Row[] = (res.items ?? []).map((it) => ({
        // 코인 코드는 시세 탭·업비트 표기(KRW-BTC)에 맞춘다 — movers 는 BTC 로 준다.
        code: asset === 'coin' ? `KRW-${it.symbol}` : it.symbol,
        name: it.name || it.symbol,
        badge: meta.badge,
        assetClass: meta.assetClass,
        volumeKind: asset === 'coin' ? 'turnover' : 'qty',
        ...moverRow(asset, it),
      }));
      setMoverRows(rows);
      setNotice(moversTopNotice(asset, res.notice, rows));
      setMoverFailNote('');
      setState('ready');
    } catch (err) {
      setMoverRows([]);
      setNotice('');
      setMoverFailNote(moversFailNote(err));
      setState('error');
    }
  }, [asset]);

  // 장 상태 — 물어볼 수 있는 자산(국내·미국주식)일 때만 부른다.
  useEffect(() => {
    let cancelled = false;
    const market = moversSessionMarket(asset);
    if (tab !== 'movers' || !market) { setMoversSession(null); return; }
    (async () => {
      const s = await fetchMarketSession(market);
      if (!cancelled) setMoversSession(s);
    })();
    return () => { cancelled = true; };
  }, [tab, asset]);

  useEffect(() => {
    if (tab !== 'movers') return;
    loadMovers();
  }, [tab, loadMovers]);

  const onRefresh = async () => {
    setRefreshing(true);
    if (tab === 'movers') {
      await loadMovers();
    } else {
      await loadWatch(() => true);
    }
    setRefreshing(false);
  };
  /* ★상단줄 [새로고침] 도 이 함수를 부른다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²★ 종전에는 헤더의 그
     아이콘이 다섯 탭 전부에서 죽어 있었다(`onRefresh` 를 넘기는 호출부가 0곳). 새 조회를
     짓지 않고 **이 화면이 이미 가진** 당겨서-새로고침을 그대로 건다 — 그래서 헤더로
     눌러도 아래 `RefreshControl` 의 동그라미가 그대로 돈다. */
  useTabRefresh(onRefresh);

  // 가격·등락은 시세 탭의 실시세 폴링이 자산군에 맞는 소스로 채운다.
  // 여기서 넘기는 값은 방금 백엔드에서 받은 실값이고, 모르는 값은 넣지 않는다.
  const onSelectStock = (r: Row) => {
    setStock({
      code: r.code,
      name: r.name,
      assetClass: r.assetClass,
      // 모르는 값은 0(미로딩)으로 넘긴다 — 시세 탭이 실시세로 채운다.
      price: r.price ?? 0,
      change: 0,
      changePct: r.changePct ?? 0,
      volume: r.volumeKind === 'qty' ? r.volume ?? 0 : 0,
    });
    router.push('/(tabs)/market' as any);
  };

  const rows = tab === 'watch' ? watchRows : moverRows;
  // 관심종목은 자산군이 섞여 칸의 뜻이 줄마다 다르다 — 배지로 어느 쪽인지 읽는다.
  const volumeHead =
    tab === 'watch'
      ? '거래량·대금'
      : asset === 'coin'
        ? '거래대금(24h)'
        : '거래량';
  const loading = tab === 'movers' && state === 'loading' && moverRows.length === 0;
  // 표 위의 「언제 값인지」 한 줄과, 그 판정이 달력을 다 담지 못한다는 서버의 단서.
  // 한 번만 재서 두 자리가 같은 값을 쓴다 — 렌더마다 다시 부르면 초 경계에서 갈린다.
  const moversNote = moversSessionNote(asset, moversSession);
  const moversCaveat = moversSessionCaveat(asset, moversSession);

  return (
    <View style={styles.container}>
      {/* 탭 */}
      <View style={styles.tabBar}>
        {(['watch', 'movers'] as const).map((t) => (
          <TouchableOpacity
            key={t}
            style={[styles.tab, tab === t && styles.tabActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>
              {t === 'watch' ? '관심종목' : '등락 상위'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* 조건검색 — 예전엔 '누르면 색만 바뀌는' 가짜 칩이 여기 있었다(ffe4b232).
          백엔드 /api/condition 은 그때도 있었으므로, 이제 진짜로 연결한다. */}
      <TouchableOpacity
        style={styles.condEntry}
        onPress={() => router.push(CONDITION_SEARCH_ROUTE as any)}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.condEntryTitle}>{CONDITION_SEARCH_SCREEN_TITLE}</Text>
          <Text style={styles.condEntryDesc}>
            RSI 과매도·골든크로스 등 조건으로 종목 추리기
          </Text>
        </View>
        <Text style={styles.condEntryArrow}>›</Text>
      </TouchableOpacity>

      {/* 자산군 — 실데이터 소스가 있는 것만 둔다 */}
      {tab === 'movers' && (
        <View style={styles.filterGrid}>
          {ASSETS.map((a) => {
            const active = asset === a.id;
            return (
              <TouchableOpacity
                key={a.id}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setAsset(a.id)}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {a.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* ★범위를 먼저 말한다★ 백엔드 movers 는 시장 전체가 아니라 주요 종목
          바스켓(2026-08-26 실측: 코인 15 · 국내 10 · 미국 7) 안에서 정렬한다.
          그냥 '등락 상위' 라고만 두면 고객은 시장 1위로 읽는다. */}
      {tab === 'movers' && state === 'ready' && rows.length > 0 && (
        <Text style={styles.notice}>
          주요 종목 {rows.length}개 중 등락률 순 · 시장 전체 순위가 아닙니다
        </Text>
      )}

      {/* ★«언제» 값인지 말한다★ 장이 닫힌 뒤에도 칸 이름은 「현재가」라, 그 말이
          참이려면 장중이어야 한다. 장중이거나 세션을 못 받으면 0픽셀이다. */}
      {tab === 'movers' && state === 'ready' && rows.length > 0 && moversNote !== null && (
        <Text style={styles.notice}>{moversNote}</Text>
      )}

      {/* ★그 판정이 «달력이 다 담지 못한 것» 이라는 서버의 단서★ 위 한 줄이 선 회에만
          따라 붙는다(시세 탭과 같은 규약). 서버가 안 보내면 0픽셀이다. */}
      {tab === 'movers' && state === 'ready' && rows.length > 0 && moversCaveat !== null && (
        <Text
          style={[
            styles.noticeCaveat,
            { lineHeight: scaledLineHeight(SESSION_CAVEAT_LINE_HEIGHTS.movers, fontScale) },
          ]}
        >
          {moversCaveat}
        </Text>
      )}

      {/* 백엔드가 준 안내(지연 시세 등) — 그대로 보여준다 */}
      {tab === 'movers' && !!notice && <Text style={styles.notice}>{notice}</Text>}

      {/* ★저장값이 아니라 실시세임을 밝힌다★ 예전에는 별표를 누른 순간의 가격이
          그대로 남아 오늘 시세처럼 보였다(§178). 지금은 들어올 때마다 다시 받는다. */}
      {tab === 'watch' && watchRows.length > 0 && (
        <Text style={styles.notice}>
          {watchLoading
            ? '실시세를 불러오는 중입니다…'
            : '화면에 들어올 때마다 실시세로 갱신합니다 · 저장 당시 가격이 아닙니다'}
        </Text>
      )}

      {/* 테이블 헤더 */}
      <View style={styles.tableHead}>
        <Text style={[styles.headCell, { flex: 2 }]}>종목명</Text>
        <Text style={[styles.headCell, { flex: 1.2, textAlign: 'right' }]}>현재가</Text>
        <Text style={[styles.headCell, { flex: 1.1, textAlign: 'right' }]}>등락률(%)</Text>
        <Text style={[styles.headCell, { flex: 1.2, textAlign: 'right' }]}>{volumeHead}</Text>
      </View>

      {/* 결과 */}
      <ScrollView
        style={{ flex: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.textMuted}
          />
        }
      >
        {loading ? (
          <EmptyState
            icon="time-outline"
            title="불러오는 중…"
            description="등락 상위 종목을 조회하고 있습니다."
          />
        ) : tab === 'movers' && state === 'error' ? (
          <EmptyState
            icon="cloud-offline-outline"
            title={MOVERS_FAIL_TITLE}
            description={moverFailNote}
          />
        ) : tab === 'watch' && rows.length === 0 && !canClaimEmptyWatchTab(watchState) ? (
          /* ★못 읽은 것을 '없다' 고 말하지 않는다(§178 · 조각 ㊳⁶)★
             저장소 읽기가 깨지면 담아 둔 고객에게 「추가하면 표시됩니다」는 틀린 말이다. */
          <EmptyState
            icon={watchState === 'failed' ? 'alert-circle-outline' : 'time-outline'}
            title={watchState === 'failed' ? WATCH_TAB_FAIL_TITLE : '불러오는 중…'}
            description={
              watchState === 'failed'
                ? watchFailNote
                : '이 폰에 저장된 관심종목을 읽고 있습니다.'
            }
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={tab === 'watch' ? 'star-outline' : 'stats-chart-outline'}
            title={tab === 'watch' ? '관심종목이 없습니다' : '표시할 종목이 없습니다'}
            description={
              tab === 'watch'
                ? '종목 상세에서 관심종목으로 추가하면 여기에 표시됩니다.'
                : notice || '해당 자산군의 시세를 받지 못했습니다.'
            }
          />
        ) : (
          rows.map((r) => {
            const pct = r.changePct;
            const color =
              pct == null
                ? Colors.textMuted
                : pct > 0
                  ? Colors.profit
                  : pct < 0
                    ? Colors.loss
                    : Colors.textMuted;
            const sign = pct != null && pct > 0 ? '+' : '';
            return (
              <TouchableOpacity
                key={`${r.assetClass}:${r.code}`}
                style={styles.dataRow}
                onPress={() => onSelectStock(r)}
              >
                <View style={{ flex: 2, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={styles.catBadge}>
                      <Text style={styles.catBadgeText}>{r.badge}</Text>
                    </View>
                    <Text style={styles.stockName} numberOfLines={1}>{r.name}</Text>
                  </View>
                  {/* 숫자가 없는 줄은 왜 없는지 적는다 — 빈칸만 두지 않는다(§178) */}
                  {!!r.note && (
                    <Text
                      style={[
                        styles.rowNote,
                        { lineHeight: scaledLineHeight(INFO_ROW_NOTE_LINE_HEIGHTS.rowNote, fontScale) },
                      ]}
                      numberOfLines={2}
                    >
                      {r.note}
                    </Text>
                  )}
                  {/* 숫자가 있는 줄은 **그 숫자가 무엇인지** 적는다(조각 ㉠-9″).
                      해외주식은 달러이고 장마감 최근가일 수 있는데, 이 목록의
                      「현재가」 칸에는 단위가 없어 원화 줄들 사이에서 원으로 읽힌다. */}
                  {!r.note && !!r.sourceNote && (
                    <Text
                      style={[
                        styles.rowNote,
                        { lineHeight: scaledLineHeight(INFO_ROW_NOTE_LINE_HEIGHTS.rowNote, fontScale) },
                      ]}
                      numberOfLines={2}
                    >
                      {r.sourceNote}
                    </Text>
                  )}
                </View>
                <View style={{ flex: 1.2 }}>
                  <Text style={[styles.numCell, { color }]}>{fmtPrice(r.price)}</Text>
                  <Text style={styles.numSub} numberOfLines={1}>{r.code}</Text>
                </View>
                <Text style={[styles.numCell, { flex: 1.1, color }]}>
                  {pct == null ? '-' : `${sign}${pct.toFixed(2)}%`}
                </Text>
                <Text style={[styles.numCell, { flex: 1.2 }]} numberOfLines={1}>
                  {watchVolumeCellText(r.assetClass, r.volume)}
                </Text>
              </TouchableOpacity>
            );
          })
        )}
        <View style={{ height: 30 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  tabBar: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: Colors.borderDark },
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

  // 조건검색 진입 — 실데이터 소스(/api/condition)가 붙은 뒤 되살린 자리
  condEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
  },
  condEntryTitle: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  condEntryDesc: { fontSize: FontSize.xxs, color: Colors.textMuted, marginTop: 2 },
  condEntryArrow: { fontSize: FontSize.lg, color: Colors.textMuted, marginLeft: Spacing.sm },

  // 자산군 칩
  filterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: 6,
  },
  filterChip: {
    width: '31.5%',
    backgroundColor: Colors.surfaceLight,
    paddingVertical: 12,
    borderRadius: Radius.xs,
    alignItems: 'center',
  },
  filterChipActive: {
    backgroundColor: '#fff48a',  // 노란
  },
  filterChipText: {
    fontSize: FontSize.base,
    color: Colors.textMuted,
    fontWeight: FontWeight.medium,
  },
  filterChipTextActive: {
    color: Colors.primary,
    fontWeight: FontWeight.bold,
  },

  notice: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  // 단서는 «우리가 모르는 것» 이라 위 한 줄보다 약하게 둔다 — 지우지는 않는다.
  // 시세 탭(`market.tsx` 의 `sessionCaveat`)과 같은 무게다.
  noticeCaveat: {
    fontSize: 11,
    // ★줄 높이는 여기 적지 않는다★ 그리는 자리에서 배율만큼 키워 준다
    //   (`lib/sessionCaveatLineHeight` · 기준값 15).
    color: Colors.textMuted,
    opacity: 0.8,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },

  tableHead: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDark,
  },
  headCell: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: FontWeight.medium },

  dataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
  },
  catBadge: {
    backgroundColor: '#7a6cb8',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 2,
  },
  catBadgeText: {
    fontSize: FontSize.xxs,
    color: Colors.textPrimary,
    fontWeight: FontWeight.bold,
  },
  stockName: { fontSize: FontSize.md, color: Colors.textPrimary, fontWeight: FontWeight.medium, flexShrink: 1 },
  numCell: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, color: Colors.textPrimary, textAlign: 'right' },
  numSub: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 2, textAlign: 'right' },
  // ★줄 높이는 StyleSheet 에 적지 않는다★ 배율만큼 키워야 해서 JSX 에서 준다
  //   (`src/lib/infoRowNoteLineHeight`). 두 곳에 적으면 갈린다 — 시험이 못 박는다.
  rowNote: { fontSize: FontSize.xs, color: Colors.textMuted },
});
