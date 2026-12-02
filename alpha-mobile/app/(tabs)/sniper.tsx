// SNIPER 시그널 스캐너 — ALPHA-LABEL 톤
//   < SNIPER 헤더 + 가동 상태 빨간 알약
//   KPI 4박스 (오늘 거래/PnL/승률/누적)
//   추적 종목 칩
//   진행 포지션 리스트
//   최근 거래 히스토리

import React, { useCallback, useEffect, useRef, useState} from 'react';
import { useFocusInterval } from '../../src/hooks/useFocusInterval';
import { useTabRefresh } from '../../src/hooks/useTabRefresh';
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
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { EmptyState } from '@/src/ui';
import { useInstances } from '../../src/store/instances';
import api, { brokerAssetClass, type SniperConfigDto, type SniperSnapshot, type SniperTrade } from '../../src/api/client';
import { sniperPanelView } from '../../src/lib/sniperPanelState';
import { apiErrorText } from '../../src/lib/apiErrorText';
import {
  sniperTradeMoreView,
  SNIPER_TRADE_LIMIT_INITIAL,
} from '../../src/lib/sniperTradeList';
import { brokerLabel } from '../../src/lib/brokerLabel';
import {
  sniperPriceText, sniperQtyText, sniperQuoteCurrency, sniperSectionTitle,
} from '../../src/lib/sniperPriceText';
import { sniperExitReasonLabel } from '../../src/lib/sniperExitReasonLabel';
import { sniperTrailingTag, sniperHighLabel, sniperElapsedText } from '../../src/lib/sniperPositionTag';
import { sniperHaltNotice } from '../../src/lib/sniperHaltNotice';
import { sniperLastHaltView, type SniperLastHaltRecord } from '../../src/lib/sniperLastHalt';
import { sniperStopFailView, sniperStopSuccessView } from '../../src/lib/sniperStopResult';
import { sniperConfigLoadNote, sniperConfigSummary } from '../../src/lib/sniperConfigSummary';
import { isSniperAsset, sniperUnsupportedNotice } from '../../src/lib/sniperAssetSupport';
import { sniperTradeLedgerEmptyNote, sniperWinRateText, sniperWinRateTile } from '../../src/lib/sniperTradeLedgerNote';
import { sniperSignalsTodayNote } from '../../src/lib/sniperSignalsToday';
import { sniperTradeLoadView } from '../../src/lib/sniperTradeLoad';
import { sniperCumulativePnl, sniperCumulativePnlTile } from '../../src/lib/sniperCumulativePnl';
import { sniperDeepLinkId, sniperDeepLinkNote } from '../../src/lib/sniperDeepLink';
import { scaledLineHeight } from '../../src/lib/scaledLineHeight';
import { SNIPER_HALT_LINE_HEIGHT } from '../../src/lib/sniperHaltLineHeight';
import { SNIPER_STALE_LINE_HEIGHT } from '../../src/lib/sniperStaleLineHeight';
import {
  SNIPER_CFG_CARD_LINE_HEIGHT,
  SNIPER_VENUE_BOX_LINE_HEIGHT,
} from '../../src/lib/sniperConfigCardLineHeight';
import { SNIPER_LEGAL_LINE_HEIGHT } from '../../src/lib/sniperLegalLineHeight';
import { SNIPER_LINK_NOTE_LINE_HEIGHT } from '../../src/lib/sniperLinkNoteLineHeight';

export default function SniperScreen() {
  const { activeInstance, instances, setActive } = useInstances();
  /* ★큰글씨 고객의 정지 배너★ RN 은 `fontSize` 만 배율로 곱하고 `lineHeight` 는 그대로
     그린다 — 그래서 145% 에서 비가 1.5455 → **1.066** 으로 떨어져 「봇이 왜 멈췄는가」
     가 붙어 흐린 덩어리가 된다(`lib/sniperHaltLineHeight` 머리주석에 실측이 있다).
     이 배너는 «멈췄다» 가 아니라 **«지금 거래소에 내 포지션이 열려 있는가»** 를 말하는
     자리다 — 가장 긴 갈래가 배율 1 에서 이미 6줄, 145% 에서 9줄이다.
     머리·상세·원문 세 이름이 같은 값을 쓴다(글자 크기·줄 높이·폭·문장 함수가 같다).
     같은 배너의 제목 `haltedText` 는 `lineHeight` 가 아예 없어 배율을 이미 따라간다. */
  const { fontScale } = useWindowDimensions();
  const haltLH = { lineHeight: scaledLineHeight(SNIPER_HALT_LINE_HEIGHT, fontScale) };
  /* ★큰글씨 고객의 「지금 값이 아니다」 띠★ 위 배너와 같은 까닭으로 145% 에서 비가
     1.5455 → **1.066** 으로 떨어진다(`lib/sniperStaleLineHeight` 머리주석에 실측이 있다).
     점선 경고 띠 다섯 자리가 같은 값을 쓴다 — 봇 상태 못 읽음 · 설정 못 불러옴 ·
     수치 낡음 · 포지션 낡음 · 장부 못 읽음. 전부 «화면에 선 수가 지금 값이 아니다» 를
     말하는 자리고, 폴링 한 번이 터지면 **한 화면에 동시에** 선다.
     정지 배너와 수는 같지만 근거가 달라 이름을 따로 둔다(그 머리주석 참조). */
  const staleLH = { lineHeight: scaledLineHeight(SNIPER_STALE_LINE_HEIGHT, fontScale) };
  /* ★큰글씨 고객의 「⚙️ 봇 설정 (저장된 값)」 카드★ 같은 까닭으로 145% 에서 비가
     1.5455 → **1.066** 으로 떨어진다(`lib/sniperConfigCardLineHeight` 머리주석에
     실측이 있다). 이 카드는 고객이 **[봇 시작] 을 누르기 전에** 읽는 유일한 고지다 —
     실거래인가 테스트넷인가(`venueBox` 두 줄) · 도는 봇의 한도가 화면과 어긋났는가
     (`cfgDrift`) · 저장한 설정이 아직 없는가(`cfgNote`) · 여기서 못 바꾼다(`cfgEdit`).
     ★이름이 둘인 까닭★ 글이 서는 폭이 다르다 — `cfgCard` 안쪽 316px,
     그 안에 든 `venueBox` 안쪽 298px. 폭이 곧 줄 수의 근거다.
     같은 화면의 `legalText`(lh 16)·`linkNoteText`(fs 12)는 비가 달라 안 끌고 왔다. */
  const cfgLH = { lineHeight: scaledLineHeight(SNIPER_CFG_CARD_LINE_HEIGHT, fontScale) };
  const venueLH = { lineHeight: scaledLineHeight(SNIPER_VENUE_BOX_LINE_HEIGHT, fontScale) };
  /* ★큰글씨 고객의 법적 안내 띠★ [봇 시작] 바로 아래에 **늘 서 있는** 한 줄이다 —
     「봇은 신호를 알려 드릴 뿐 주문을 내지 않습니다」. 이 화면에서 환산비가 **가장 낮은**
     자리다(fs 11 / lh 16 · 비 1.4545 → 145% 에서 **1.003** · 145.5% 부터는 글자가 줄상자
     밖으로 나가 잘린다). 글꼴 실측으로 배율 1 에서 이미 3줄, 145% 에서 4줄이다
     (`lib/sniperLegalLineHeight` 머리주석). 위 셋과 비가 달라(저쪽 lh 17) 안 묶는다. */
  const legalLH = { lineHeight: scaledLineHeight(SNIPER_LEGAL_LINE_HEIGHT, fontScale) };
  /* ★큰글씨 고객의 「알림이 가리킨 그 봇이 아닙니다」 띠★ 이 줄이 서는 회에는 화면이
     **다른 계좌의 봇**을 그리고 있고, 그 사실을 말하는 자리가 화면에 여기 하나뿐이다 —
     아래 누적 손익·승률은 알림이 말한 그 봇의 성적이 아니다. fs 12 / lh 18(비 1.50)이라
     145% 환산비가 **1.034** 이고, 글꼴 실측으로 배율 1 에서 이미 3줄·145% 에서 5줄이다
     (`lib/sniperLinkNoteLineHeight` 머리주석). 위 다섯은 전부 fs 11 이고 이 띠는 안쪽 폭도
     317px 로 혼자 다르다(테두리가 왼쪽 3px 한 곳뿐이다) — 그래서 안 묶는다. */
  const linkNoteLH = { lineHeight: scaledLineHeight(SNIPER_LINK_NOTE_LINE_HEIGHT, fontScale) };

  /* ── 「SNIPER 봇」 푸시를 눌러 들어온 회 ──────────────────────────
     ★실측(2026-09-20)★ 봇은 푸시에 제 인스턴스 번호를 싣는데
     (`app/engine/wild_sniper.py:1000`) 이 화면에는 그것을 받는 입구가 없었고,
     `pushRoute.ts` 의 표에도 이 종류가 없어 **눌러도 아무 데도 가지 않았다**.
     이 화면은 «활성 계좌» 의 봇만 그리므로, 번호를 받으면 그 계좌를 활성으로
     바꿔 준다 — 그래야 알림이 말한 그 봇이 열린다.
     ──────────────────────────────────────────────────────────────── */
  const { instanceId: instanceIdParam } =
    useLocalSearchParams<{ instanceId?: string | string[] }>();
  const linkedId = sniperDeepLinkId(instanceIdParam);
  // 한 번 짚은 번호는 다시 짚지 않는다 — 고객이 계좌를 손수 바꿨는데 화면이 다시
  // 그려질 때마다 도로 끌고 가면 다른 계좌의 봇을 볼 수가 없다.
  const handledLinkId = useRef<number | null>(null);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  useEffect(() => {
    if (linkedId === null) return;
    // 목록을 아직 못 읽었으면 «없다» 고 단정하지 않는다(§178) — 읽은 뒤에 다시 온다.
    if (instances.length === 0) return;
    if (handledLinkId.current === linkedId) return;
    handledLinkId.current = linkedId;
    const found = instances.some((i) => i.id === linkedId);
    if (found) setActive(linkedId);
    setLinkNote(sniperDeepLinkNote(linkedId, found, true));
  }, [linkedId, instances, setActive]);

  const [snap, setSnap] = useState<SniperSnapshot | null>(null);
  // ★가격 단위는 봇이 알려 준 값만 쓴다(§178)★ 스냅샷이 없으면 `null` → 단위를 안 적는다.
  const quote = sniperQuoteCurrency(snap);
  // ★정지 사유는 엔진 내부 토큰이다★ 그대로 찍지 않고 고객 말로 옮긴다(§178: 모르는 사유는 원문 그대로).
  const halt = sniperHaltNotice(snap);
  // ★서버가 재시작되면 사유가 통째로 사라졌다★ 레지스트리는 프로세스 메모리라
  //   `snapshot` 이 `null` 이 되고, 위 `halt` 는 아무 말도 못 한다. 백엔드가 남겨 둔
  //   지난 정지 기록으로 그 자리를 메운다 — 판정·문장은 위와 **같은 한 벌**이다.
  const [lastHalt, setLastHalt] = useState<SniperLastHaltRecord | null>(null);
  // ★가동 중이면 그리지 않는다★ 지금 도는 봇의 상태는 스냅샷이 말한다 — 겹쳐 적으면
  //   「멈췄다」와 「돌고 있다」가 한 화면에 같이 선다.
  const pastHalt = snap ? null : sniperLastHaltView(lastHalt);
  const [trades, setTrades] = useState<SniperTrade[]>([]);
  // ★`pnlTotal` 은 «못 쟀으면 null»★ 0 으로 시작하면 조회 전 화면이 「누적 +0.00」
  //   을 사실처럼 적는다 — 그 거짓말을 지우려고 이 칸을 들였다(BACKLOG ˢⁿᵖ-e¹ᵃ).
  const [tradeStats, setTradeStats] = useState<{
    total: number; win: number; winRate: number; pnlTotal: number | null; pnlMeasured: boolean;
  }>({ total: 0, win: 0, winRate: 0, pnlTotal: null, pnlMeasured: false });
  // ★고객이 [더 보기] 로 늘리는 조회 건수★ 예전에는 30 고정이었고 화면은 그것을
  //   다시 20줄로 잘랐다 — 그 위는 폰에서 볼 방법이 없었다(조각 ㋼).
  const [tradeLimit, setTradeLimit] = useState(SNIPER_TRADE_LIMIT_INITIAL);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  // ★조회가 됐는지를 화면이 알아야 한다★ 예전에는 실패를 `catch {}` 로 삼켜
  //   `snap === null` 하나에 '아직 못 읽음' 과 '가동 세션 없음' 이 겹쳐 있었다.
  const [fetched, setFetched] = useState(false);
  const [attempted, setAttempted] = useState(false);
  // ★왜 못 읽었는지까지 쥔다★ 예전에는 `catch {}` 가 예외를 인자로 받지도 않아
  //   화면이 갈래를 가리지 않고 「당겨서 다시 시도해주세요」만 했다 — 세션이 끊긴
  //   고객에게는 틀린 말이다(조각 ㊳¹³ᵈ).
  const [failError, setFailError] = useState<unknown>(null);
  // ★손에 남은 스냅샷이 «언제 것인가»★ 폴링이 터져도 스냅샷은 지우지 않는다(일부러
  //   그렇다 — 지우면 도는 봇이 '모름' 으로 숨는다). 대신 마지막으로 **성공적으로 받은**
  //   시각을 쥐고 있다가 그 회에 밝힌다. 없으면 5분 전 「가동」 알약이 지금 값으로 읽힌다.
  const [snapAt, setSnapAt] = useState<number | null>(null);
  // ★장부는 봇 상태와 **다른 라우트**다★ 여태 둘을 `Promise.all` 로 묶어서, 장부만
  //   죽은 회에도 봇 스냅샷·진행 포지션·마지막 멈춤 사유·[시작]/[정지] 까지 통째로
  //   「가동 상태를 확인하지 못했습니다」가 됐다. 갈라 받고 죽은 칸만 사유를 말한다 —
  //   규칙은 `src/lib/sniperTradeLoad.ts` 한 곳(PC 와 같은 한 벌).
  const [tradesAnswered, setTradesAnswered] = useState(false);
  const [tradesFailed, setTradesFailed] = useState(false);
  const [tradesFailError, setTradesFailError] = useState<unknown>(null);
  const [tradesAt, setTradesAt] = useState<number | null>(null);
  // ★[봇 시작] 은 「어떤 돈으로·얼마씩·어떤 한도로」를 한 글자도 안 말한 채 봇을 띄웠다★
  //   그 설정을 보여 주는 화면이 폰에 0곳이었다(`getSniperConfig` 호출부 grep 0건).
  //   특히 `is_testnet` 의 DB 기본값이 참이라 손익이 «가상 자금» 인데도 말이 없었다.
  const [cfg, setCfg] = useState<SniperConfigDto | null>(null);
  const [cfgFail, setCfgFail] = useState<string | null>(null);

  // ★백엔드가 받는 자산군을 그대로 따른다★ 예전에는 `crypto|futures` 만 열어
  //   코인 «현물»(`spot` — 바이낸스 현물·Coinbase·Kraken·KuCoin·바이비트 현물) 계좌를
  //   폰만 막고 있었다. 서버(`routes/sniper.py:80`)도 PC 도 그 계좌의 봇을 받는다.
  const assetClass = activeInstance?.asset_class ?? (activeInstance ? brokerAssetClass(activeInstance.broker_type) : undefined);
  const isCrypto = isSniperAsset(assetClass);
  const unsupported = activeInstance ? sniperUnsupportedNotice(assetClass) : null;

  const poll = useCallback(async (limitOverride?: number) => {
    if (!activeInstance?.id || !isCrypto) {
      setSnap(null); setLastHalt(null); setFetched(false); setAttempted(false); setFailError(null); setSnapAt(null);
      setTrades([]); setTradesAnswered(false); setTradesFailed(false); setTradesFailError(null); setTradesAt(null);
      return;
    }
    const limit = limitOverride ?? tradeLimit;
    // ★`allSettled` 다★ 하나가 터져도 다른 칸의 답은 버리지 않는다 — 장부만 죽은 회에
    //   멀쩡히 답한 봇 상태를 같이 가리지 않기 위해서다.
    const [sr, tr] = await Promise.allSettled([
      api.getSniperStatus(activeInstance.id),
      api.getSniperTrades(activeInstance.id, limit),
    ]);
    if (sr.status === 'fulfilled') {
      setSnap(sr.value.data.snapshot);
      setLastHalt(sr.value.data.last_halt ?? null);
      setFetched(true);
      setFailError(null);
      setSnapAt(Date.now());
    } else {
      // 사유를 화면에 남긴다 — 삼키면 아래 알약이 「정지」로 굳고,
      // 왜 제어 버튼이 사라졌는지도 고객이 알 길이 없다.
      setFetched(false);
      setFailError(sr.reason);
    }
    if (tr.status === 'fulfilled') {
      const t = tr.value;
      setTrades(t.data.trades);
      setTradeStats({
        total: t.data.total, win: t.data.win_count, winRate: t.data.win_rate,
        pnlTotal: typeof t.data.pnl_total === 'number' ? t.data.pnl_total : null,
        pnlMeasured: t.data.pnl_total_measured === true,
      });
      if (limitOverride !== undefined) setTradeLimit(limitOverride);
      setTradesAnswered(true);
      setTradesFailed(false);
      setTradesFailError(null);
      setTradesAt(Date.now());
    } else {
      // ★손에 남은 장부는 지우지 않는다★ 지우면 깜빡이고, 마지막으로 확인된 청산마저
      //   못 보게 된다. 대신 «언제 것인지» 를 화면이 밝힌다(`sniperTradeLoadView`).
      setTradesFailed(true);
      setTradesFailError(tr.reason);
    }
    setAttempted(true);
  }, [activeInstance, isCrypto, tradeLimit]);

  // 설정은 5초마다 바뀌는 값이 아니다 — 인스턴스가 바뀔 때와 시작 직후에만 읽는다
  // (저사양·배터리 때문에 폴링에 얹지 않는다).
  const loadConfig = useCallback(async () => {
    if (!activeInstance?.id || !isCrypto) { setCfg(null); setCfgFail(null); return; }
    try {
      const r = await api.getSniperConfig(activeInstance.id);
      setCfg(r.data);
      setCfgFail(null);
    } catch (e) {
      // ★삼키지 않는다★ 못 읽은 채 블록을 비워 두면 '한도가 없다' 로 읽힌다.
      setCfg(null);
      setCfgFail(apiErrorText(e, '잠시 후 다시 시도해주세요'));
    }
  }, [activeInstance?.id, isCrypto]);

  useEffect(() => { void loadConfig(); }, [loadConfig]);

  // ★계좌를 바꾸면 앞 계좌의 값을 그대로 그리지 않는다★ 새 조회가 끝나기 전까지는
  //   '아직 못 읽음' 이지 '정지·거래 0건' 이 아니다.
  useEffect(() => {
    setSnap(null); setLastHalt(null); setTrades([]);
    setTradeStats({ total: 0, win: 0, winRate: 0, pnlTotal: null, pnlMeasured: false });
    setFetched(false); setAttempted(false); setFailError(null); setSnapAt(null);
    setTradesAnswered(false); setTradesFailed(false); setTradesFailError(null); setTradesAt(null);
    setTradeLimit(SNIPER_TRADE_LIMIT_INITIAL);
    setCfg(null); setCfgFail(null);
  }, [activeInstance?.id]);

  // ★화면을 떠나면 멈춘다★ expo-router 는 스택의 화면을 언마운트하지 않아
  //   예전에는 이 5초 폴링이 다른 화면에서도 계속 돌았다.
  useFocusInterval(poll, 5000);

  const onRefresh = async () => { setRefreshing(true); await poll(); setRefreshing(false); };
  /* ★상단줄 [새로고침] 이 이 화면에서도 돈다 — 조각 ᵈʳᵛ-ʰᵈʳˢᵘᵖ²²³★
     이 화면은 탭바에 안 보이는 탭(`href: null`)이지만 헤더는 «탭바에 보이는 다섯»과
     똑같은 것을 쓴다(`app/(tabs)/_layout.tsx` 의 `screenOptions.header`). 걸어 두지
     않으면 그 아이콘이 회색으로 잠긴 채 남는다 — 당겨서-새로고침은 있는데 위 버튼만
     죽어 있는 꼴이다. ★새 조회를 짓지 않았다★ 거는 것은 바로 위 `RefreshControl` 이
     이미 쓰는 그 함수 그대로다. */
  useTabRefresh(onRefresh);
  const start = async () => {
    if (!activeInstance?.id) return;
    setBusy(true);
    try {
      await api.startSniper(activeInstance.id);
      await poll();
      // 시작은 설정 행이 없으면 **기본값으로 만들어 저장한다**(`routes/sniper.py`) —
      // 그러면 `exists` 가 false → true 로 바뀌므로 다시 읽어야 화면이 사실과 맞는다.
      await loadConfig();
    }
    catch (e: any) { Alert.alert('시작 실패', apiErrorText(e, '봇을 시작하지 못했습니다.')); }
    setBusy(false);
  };
  const stop = async () => {
    if (!activeInstance?.id) return;
    Alert.alert('봇 정지', '보유 포지션을 시장가로 청산하고 봇을 정지합니다.', [
      { text: '취소', style: 'cancel' },
      { text: '정지', style: 'destructive', onPress: async () => {
          setBusy(true);
          try {
            const res = await api.stopSniper(activeInstance.id, true);
            await poll();
            // ★서버가 싣는 칸을 읽는다★ 종전에는 본문을 버려 `already_stopped`
            //   (이미 멈춰 있던 봇)를 읽는 자리가 0곳이었다 — 판정·문구는
            //   `lib/sniperStopResult` 한 벌이 하고 여기서 짓지 않는다.
            //   할 말이 없는 회는 종전과 같이 ★아무것도 띄우지 않는다★.
            const v = sniperStopSuccessView(res.data);
            if (v.kind === 'warn') Alert.alert(v.title, v.text);
          } catch (e: any) {
            // ★502 는 「정지 실패」가 아니다★ 그 회에는 봇이 이미 멈췄고 청산만 못 한
            //   것이라 ⑴ 화면을 다시 읽어 ⟪가동중⟫ 을 걷고(종전에는 이 갈래에서
            //   `poll()` 이 0건이라 패널이 돌고 있는 것처럼 보였다) ⑵ 서버 문장을
            //   「실패」 제목 없이 그대로 적는다.
            const v = sniperStopFailView(e);
            if (v.stopped) await poll();
            Alert.alert(v.title, v.text);
          }
          setBusy(false);
        } },
    ]);
  };

  const view = sniperPanelView({ snapshot: snap, fetched, attempted, failError, snapAt });
  const cfgView = sniperConfigSummary(cfg, snap);
  // 장부만 못 읽은 회 — 봇 상태는 멀쩡히 그리고 **그 칸만** 사유를 말한다.
  const tradeLoad = sniperTradeLoadView({
    failed: tradesFailed,
    answered: tradesAnswered,
    readAt: tradesAt,
    failError: tradesFailError,
  });
  // ★한 번도 못 읽었으면 건수를 사실로 말하지 않는다(§178)★ `0` 은 측정값이 아니다.
  const ledgerTotal = tradeLoad.counted ? tradeStats.total : undefined;
  // 잘렸는지 세는 것은 순수 함수 한 벌에 둔다(데스크톱 입출금 내역과 같은 처방).
  // ★못 읽은 회에는 「N건 중 M건만」을 세지 않는다★ 전체 건수 자체가 측정값이 아니다.
  const tradeMore = view.showTrades && tradeLoad.counted
    ? sniperTradeMoreView({ total: tradeStats.total, shown: trades.length, limit: tradeLimit })
    : null;
  const loadMoreTrades = async () => {
    if (!tradeMore?.nextLimit || loadingMore) return;
    setLoadingMore(true);
    await poll(tradeMore.nextLimit);
    setLoadingMore(false);
  };
  const running = view.tone === 'ready' && view.statusOn;
  const stats = view.showStats ? snap?.stats : undefined;
  // ★봇이 «실제로 한 일» 을 이 화면에서도 볼 수 있게 한다★ 판정·문구는 PC 와
  //   **같은 한 벌**이다(`src/lib/sniperSignalsToday.ts`). 못 읽은 회·옛 백엔드에서는
  //   `null` 이 와서 줄을 안 그린다 — «못 물어봤다» 를 «0회» 로 바꿔 말하지 않는다.
  const signalsNote = sniperSignalsTodayNote(stats);
  // 「승률」 KPI — 봇 스냅샷 기준. 셀 거래가 0 이면 숫자 대신 사유를 적는다(§178).
  const winRateTile = sniperWinRateTile(
    stats?.trades_total, stats?.win_rate, stats?.trades_win, stats?.trades_loss,
  );
  // 「누적」 KPI — ★봇 메모리가 아니라 DB 장부의 합을 먼저 본다★ 판정·문구는 PC 와
  //   같은 한 벌(`src/lib/sniperCumulativePnl.ts`)이다.
  const cumPnlTile = sniperCumulativePnlTile(
    sniperCumulativePnl(tradeStats.pnlTotal, tradeStats.pnlMeasured, stats?.pnl_total),
    quote,
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>SNIPER 시그널</Text>
        <View style={{ width: 30 }} />
      </View>

      {/* ★알림이 가리킨 계좌가 목록에 없는 회★ 아래는 «다른 계좌» 의 봇이다 —
          그 사실을 적지 않으면 고객은 알림이 말한 봇을 보고 있다고 믿는다. */}
      {linkNote && (
        <View style={styles.linkNote}>
          <Text style={[styles.linkNoteText, linkNoteLH]}>{linkNote}</Text>
        </View>
      )}

      {!activeInstance ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="rocket-outline"
            title="SNIPER 시그널 스캐너"
            description="인스턴스를 활성화한 뒤 코인 거래소 인스턴스에서 사용할 수 있습니다."
            actionLabel="인스턴스 추가"
            onAction={() => router.push('/instance-add')}
            tone="brand"
          />
        </View>
      ) : unsupported ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="logo-bitcoin"
            title={unsupported.title}
            description={unsupported.description}
          />
        </View>
      ) : (
        <ScrollView
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
          contentContainerStyle={{ paddingBottom: 100 }}
        >
          {/* 상단 카드 — 가동 상태 */}
          <View style={styles.heroCard}>
            <View style={styles.heroLeft}>
              <Ionicons name="rocket" size={32} color={running ? Colors.primary : Colors.textMuted} />
              <View>
                <Text style={styles.heroTitle}>WILD_SNIPER</Text>
                <Text style={styles.heroSub}>{activeInstance.name} · {brokerLabel(activeInstance.broker_type)}</Text>
              </View>
            </View>
            <View style={[styles.statusPill, view.statusOn ? styles.statusOn : styles.statusOff]}>
              <View style={[styles.statusDot, { backgroundColor: view.statusOn ? Colors.textPrimary : Colors.textMuted }]} />
              <Text style={[styles.statusText, { color: view.statusOn ? Colors.textPrimary : Colors.textMuted }]}>
                {view.statusText}
              </Text>
            </View>
          </View>

          {/* ★알약 바로 아래다★ 이 줄이 자격을 매기는 것은 위 알약과 아래 KPI 이므로
              그 사이에 선다. 꼴은 설정·장부 실패 칸과 같은 한 벌을 쓴다. */}
          {view.staleNote && (
            <View style={styles.cfgFailCard}>
              <Text style={[styles.cfgFailText, staleLH]}>⚠️ {view.staleNote}</Text>
            </View>
          )}

          {halt && (
            <View style={styles.haltedBanner}>
              {/* ★제목이 이미 무슨 일인지 말한다★ 「자동 정지」를 앞에 붙이면 시작 실패
                  (`start_error`)까지 정지라 부르게 된다 — 그건 뜬 적 없는 봇이다. */}
              <Text style={styles.haltedText}>⚠️ {halt.title}</Text>
              {halt.detail ? <Text style={[styles.haltedDetail, haltLH]}>{halt.detail}</Text> : null}
              {halt.raw ? <Text style={[styles.haltedRaw, haltLH]}>봇이 남긴 원문: {halt.raw}</Text> : null}
            </View>
          )}

          {/* ★지금 상태가 아니라 «마지막으로 멈췄던» 사유다★ 앞줄에서 그것을 분명히
              하지 않으면 고객이 지금 멈춰 있는 것으로 읽는다. */}
          {pastHalt && (
            <View style={styles.pastHaltBanner}>
              <Text style={[styles.pastHaltHead, haltLH]}>
                🕘 마지막으로 멈췄던 사유{pastHalt.when ? ` (${pastHalt.when})` : ''} — 서버가 다시 시작되어 봇의 실시간 상태는 남아 있지 않습니다.
              </Text>
              <Text style={styles.haltedText}>⚠️ {pastHalt.notice.title}</Text>
              {pastHalt.notice.detail ? <Text style={[styles.haltedDetail, haltLH]}>{pastHalt.notice.detail}</Text> : null}
              {/* ★「멈춘 시각」이 아니라 「켜진 시각」이다★ 돌던 중 서버가 내려간 자리는
                  언제 내려갔는지를 모른다. 아는 것은 언제부터 켜져 있었는지뿐이라
                  그 사실만 따로 적는다 — 「거래소에서 직접 확인하세요」에 구간을 준다. */}
              {pastHalt.startedAt ? (
                <Text style={[styles.haltedRaw, haltLH]}>
                  이 봇은 {pastHalt.startedAt} 부터 켜져 있었습니다 — 거래소에서 그 시각 뒤의 체결·포지션을 확인하세요.
                </Text>
              ) : null}
              {/* ★좁혀지는 것은 «구간의 시작» 이 아니라 «언제부터 방치됐는가» 다★
                  포지션은 켠 첫날 열렸을 수도 있으니 훑을 시작점은 위 줄 그대로다.
                  이 줄은 다른 사실이다 — 그 시각까지는 손절·익절이 살아 있었고
                  그 뒤로는 아무도 그 포지션을 보지 않았다. 내려간 시각이라고
                  말하지 않는다(§178) — 마지막으로 «확인된» 시각일 뿐이다. */}
              {pastHalt.lastSeenAt ? (
                <Text style={[styles.haltedRaw, haltLH]}>
                  적어도 {pastHalt.lastSeenAt} 까지는 돌고 있었습니다 — 그 뒤로는 손절·익절이 동작하지 않았습니다(정확히 언제 내려갔는지는 서버도 모릅니다).
                </Text>
              ) : null}
              {pastHalt.tally ? <Text style={[styles.haltedRaw, haltLH]}>{pastHalt.tally}</Text> : null}
              {pastHalt.openPositions ? (
                <Text style={[styles.haltedRaw, haltLH]}>
                  멈출 때 남아 있던 포지션: {pastHalt.openPositions.join(', ')} — 거래소에서 직접 확인하세요.
                </Text>
              ) : null}
              {pastHalt.notice.raw ? <Text style={[styles.haltedRaw, haltLH]}>봇이 남긴 원문: {pastHalt.notice.raw}</Text> : null}
            </View>
          )}

          {view.notice && (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>{view.notice}</Text>
            </View>
          )}

          {/* ★봇을 켜기 전에 「얼마씩·어떤 한도로·누구 돈으로」를 말한다★
              `is_testnet` 의 기본값은 참이라(가상 자금) 아래 손익을 실적으로 읽으면 안 된다. */}
          {cfgFail && (
            <View style={styles.cfgFailCard}>
              <Text style={[styles.cfgFailText, staleLH]}>⚠️ {sniperConfigLoadNote(cfgFail)}</Text>
            </View>
          )}
          {cfgView && (
            <View style={styles.cfgCard}>
              <Text style={styles.cfgCardTitle}>⚙️ 봇 설정 (저장된 값)</Text>
              {cfgView.venue && (
                <View style={[styles.venueBox, cfgView.venue.tone === 'live' ? styles.venueLive : styles.venueTest]}>
                  <Text style={[styles.venueTitle, venueLH, { color: cfgView.venue.tone === 'live' ? Colors.error : Colors.warning }]}>
                    {cfgView.venue.tone === 'live' ? '⚠️' : '🧪'} {cfgView.venue.title}
                  </Text>
                  <Text style={[styles.venueDetail, venueLH]}>{cfgView.venue.detail}</Text>
                </View>
              )}
              {cfgView.driftNote ? <Text style={[styles.cfgDrift, cfgLH]}>⏱ {cfgView.driftNote}</Text> : null}
              {cfgView.defaultsNote ? <Text style={[styles.cfgNote, cfgLH]}>{cfgView.defaultsNote}</Text> : null}
              {cfgView.rows.map((r) => (
                <View key={r.label} style={styles.cfgRow}>
                  <Text style={styles.cfgRowLabel}>{r.label}</Text>
                  <Text style={styles.cfgRowValue}>{r.value}</Text>
                </View>
              ))}
              <Text style={[styles.cfgEdit, cfgLH]}>{cfgView.editNote}</Text>
            </View>
          )}

          {/* 제어 — ★상태를 모를 때는 버튼을 내밀지 않는다★ 시작/정지 호출 경로는 0줄 변경이다. */}
          {view.showControl && (
          <View style={styles.controlRow}>
            {!running ? (
              <TouchableOpacity onPress={start} disabled={busy} style={[styles.controlBtn, styles.startBtn]}>
                {busy ? <ActivityIndicator color={Colors.textPrimary} /> : <>
                  <Ionicons name="play" size={14} color={Colors.textPrimary} />
                  <Text style={styles.controlText}>봇 시작</Text>
                </>}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={stop} disabled={busy} style={[styles.controlBtn, styles.stopBtn]}>
                {busy ? <ActivityIndicator color={Colors.textPrimary} /> : <>
                  <Ionicons name="stop" size={14} color={Colors.textPrimary} />
                  <Text style={styles.controlText}>봇 정지</Text>
                </>}
              </TouchableOpacity>
            )}
          </View>
          )}

          {/* 법적 안내 */}
          <View style={styles.legalBanner}>
            <Text style={[styles.legalText, legalLH]}>
              ⚠️ 시스템 트레이딩 (한국법): 봇은 포착한 신호를 알려 드릴 뿐 주문을 내지 않습니다. 실주문은 [예약 매매] 메뉴에서 사용자가 등록해야 실행됩니다.
            </Text>
          </View>

          {/* KPI — ★스냅샷을 받았을 때만 수치를 그린다★ 못 받은 화면에 `+0.00` 을 찍지 않는다. */}
          {view.showStats && (<>
          <Text style={styles.sectionHeader}>세션 통계</Text>
          {/* ★수치 칸 «바로 위» 다★ 위 알약 아래의 한 줄은 설정 표·[봇 시작]·법적 안내에
              밀려 스크롤 밖으로 나간다 — 그러면 남는 것이 초록 `+0.00` 같은 낡은 수치뿐이고
              고객은 그것을 지금 손익으로 읽는다. 사유는 위 줄이 이미 말하므로 여기서는
              반복하지 않는다. 꼴은 이 화면의 설정·장부 실패 칸과 같은 한 벌이다. */}
          {view.staleValuesNote && (
            <View style={styles.cfgFailCard}>
              <Text style={[styles.cfgFailText, staleLH]}>⏱ {view.staleValuesNote}</Text>
            </View>
          )}
          <View style={styles.kpiGrid}>
            <KpiBox label="오늘 거래" value={String(stats?.trades_total ?? 0)} />
            <KpiBox
              label="오늘 PnL"
              value={`${(stats?.pnl_today ?? 0) >= 0 ? '+' : ''}${(stats?.pnl_today ?? 0).toFixed(2)}`}
              sub={quote ?? undefined}
              color={(stats?.pnl_today ?? 0) >= 0 ? Colors.profit : Colors.loss}
            />
            {/* ★셀 거래가 없으면 승률을 안 적는다(§178)★ 「0.0%」는 «오늘 다 졌다» 로
                읽힌다 — 판정·문구는 PC 와 **같은 한 벌**이다
                (`src/lib/sniperTradeLedgerNote.ts`). 타일 자리는 그대로 지킨다. */}
            <KpiBox label="승률" value={winRateTile.value} sub={winRateTile.sub} />
            {/* ★봇 스냅샷의 `pnl_total` 을 「누적」이라 적지 않는다(§178)★ 그 값은
                프로세스 메모리라 재시작하면 0 으로 돌아간다 — 고객은 실자금 손익을
                «지금까지 본전» 으로 읽었다. DB 장부 합을 먼저 보고, 못 쟀으면
                「이번 가동」이라고 밝히고, 둘 다 없으면 «—» 로 둔다. */}
            <KpiBox
              label="누적"
              value={cumPnlTile.value}
              sub={cumPnlTile.sub}
              color={cumPnlTile.tone === 'profit' ? Colors.profit
                   : cumPnlTile.tone === 'loss' ? Colors.loss : undefined}
            />
          </View>

          {/* ★이 봇이 오늘 «실제로» 한 일★ 위 넷과 달리 이 줄은 날마다 바뀐다. */}
          {signalsNote ? (
            <View style={styles.symbolBox}>
              <Text style={styles.emptyHint}>🔔 {signalsNote}</Text>
            </View>
          ) : null}

          {/* 추적 종목 */}
          <Text style={styles.sectionHeader}>추적 종목 ({snap?.tracked_symbols.length ?? 0})</Text>
          <View style={styles.symbolBox}>
            {snap?.tracked_symbols && snap.tracked_symbols.length > 0 ? (
              <View style={styles.symbolRow}>
                {snap.tracked_symbols.slice(0, 24).map((s) => (
                  <View key={s} style={styles.symbolChip}>
                    <Text style={styles.symbolText}>{s}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.emptyHint}>스캐너 가동 후 자동 추적</Text>
            )}
          </View>

          {/* 진행 포지션 */}
          <Text style={styles.sectionHeader}>
            {sniperSectionTitle('진행 포지션', snap?.positions.length ?? 0, quote)}
          </Text>
          {/* ★이 칸 «바로 위» 다★ KPI 위의 한 줄은 KPI 4박스와 「추적 종목」 칩 묶음
              (최대 24개)에 밀려 여기까지 내려온 고객에게는 이미 스크롤 밖이다. 그런데 이
              칸이 말하는 것은 TP·SL·HIGH·경과 시간이라, 낡은 회에 그것을 지금 값으로 읽으면
              고객은 손절이 아직 살아 있다고 믿는다. 사유는 위 줄이 이미 말하므로 여기서는
              반복하지 않는다. 꼴은 위 수치 칸의 줄과 **같은 한 벌**(`cfgFailCard`)이다. */}
          {view.stalePositionsNote && (
            <View style={styles.cfgFailCard}>
              <Text style={[styles.cfgFailText, staleLH]}>⏱ {view.stalePositionsNote}</Text>
            </View>
          )}
          {snap?.positions && snap.positions.length > 0 ? (
            snap.positions.map((p) => {
              // ★꼬리표 판정을 화면이 만들지 않는다★ 트레일링이 발동되지 않은 포지션에는
              //   빈 문자열이 와서 칸 자체를 안 그린다(`src/lib/sniperPositionTag.ts`).
              //   PC `WildSniperPanel.tsx` 와 같은 한 벌이다 — 갈라지면 같은 포지션을
              //   두 기기로 본 고객이 한쪽에서만 「추적 손절이 걸렸다」를 못 읽는다.
              const trailTag = sniperTrailingTag(p.trailing_armed);
              const elapsedText = sniperElapsedText(p.elapsed_sec);
              return (
              <View key={p.symbol} style={styles.positionCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.posSymbol}>
                    {p.symbol}
                    {!!trailTag && <Text style={styles.trailTag}> {trailTag}</Text>}
                  </Text>
                  <Text style={styles.posLine}>
                    {sniperQtyText(p.qty)} @ {sniperPriceText(p.entry_price)}
                  </Text>
                  <Text style={styles.posLine}>
                    TP {sniperPriceText(p.tp)} · SL {sniperPriceText(p.sl)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  {/* ★경과 시간도 같은 한 벌이 적는다★ 모르는 회(`NaN`·음수)에는 빈
                      문자열이 와서 칸 자체를 안 그린다 — 「0분 0초」라 적으면 「막
                      들어왔다」는 거짓이 된다(`src/lib/sniperPositionTag.ts`). */}
                  {!!elapsedText && <Text style={styles.posElapsed}>{elapsedText}</Text>}
                  <Text style={styles.posHigh}>{sniperHighLabel()} {sniperPriceText(p.high_price)}</Text>
                </View>
              </View>
              );
            })
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>진행 중인 포지션이 없습니다.</Text>
            </View>
          )}
          </>)}

          {/* 거래 히스토리 — 지난 체결이라 가동 세션이 없어도 사실이다. */}
          {view.showTrades && (<>
          <View style={styles.tradeHeader}>
            <Text style={styles.sectionHeader}>
              {sniperSectionTitle('최근 거래', ledgerTotal, quote, '가격·손익')}
            </Text>
            {/* ★셀 거래가 없으면 승률을 안 적는다(§178)★ 「승률 0.0% · 0승 / 0패」는
                «다 졌다» 로 읽힌다 — 이 장부는 구조적으로 0건이다
                (`src/lib/sniperTradeLedgerNote.ts` 주석 · PC 와 같은 한 벌). */}
            {sniperWinRateText(ledgerTotal, tradeStats.winRate) && (
              <Text style={styles.tradeMeta}>
                {sniperWinRateText(ledgerTotal, tradeStats.winRate)} · {tradeStats.win}승 / {tradeStats.total - tradeStats.win}패
              </Text>
            )}
          </View>
          {/* ★장부만 못 읽은 회는 **이 칸만** 사유를 말한다★ 봇 상태·진행 포지션은
              같은 폴링에서 멀쩡히 읽었으므로 가리지 않는다(`sniperTradeLoad` 머리말). */}
          {tradeLoad.note && (
            <View style={styles.tradeLoadFailBox}>
              <Text style={[styles.tradeLoadFailText, staleLH]}>⚠️ {tradeLoad.note}</Text>
            </View>
          )}
          {trades.length > 0 ? (
            trades.map((t) => (
              <View key={t.id} style={styles.tradeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.tradeSymbol}>{t.symbol}</Text>
                  <Text style={styles.tradeDetail}>
                    {sniperPriceText(t.entry_price)} → {sniperPriceText(t.exit_price)}
                    {/* 사유가 비면(칸 기본값이 빈 문자열이다) 구분점째 뺀다 — `·` 만 남으면
                        고객은 빠진 말이 있는 줄 알거나 사유를 못 봤다고 여긴다(§178). */}
                    {sniperExitReasonLabel(t.exit_reason) ? ` · ${sniperExitReasonLabel(t.exit_reason)}` : ''}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.tradePnl, { color: t.is_win ? Colors.profit : Colors.loss }]}>
                    {t.pnl_usdt >= 0 ? '+' : ''}{t.pnl_usdt.toFixed(2)}
                  </Text>
                  <Text style={[styles.tradePct, { color: t.is_win ? Colors.profit : Colors.loss }]}>
                    {t.pnl_pct >= 0 ? '+' : ''}{t.pnl_pct.toFixed(2)}%
                  </Text>
                </View>
              </View>
            ))
          ) : tradeLoad.counted ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyHint}>
                {sniperTradeLedgerEmptyNote(tradeStats.total) ?? '거래 기록 없음'}
              </Text>
            </View>
          ) : null /* ★못 읽은 회에 「거래 기록 없음」이라 적지 않는다(§178)★ 바로 위 줄이 사유를 말한다. */}
          {/* ★잘렸으면 잘렸다고 말한다★ 체결은 돈이 오간 사실이라 조용히 감추면 안 된다. */}
          {tradeMore && (
            <View style={styles.tradeMoreBox}>
              <Text style={styles.tradeMoreNote}>{tradeMore.note}</Text>
              {tradeMore.label && (
                <TouchableOpacity
                  style={[styles.tradeMoreBtn, loadingMore && styles.tradeMoreBtnBusy]}
                  onPress={loadMoreTrades}
                  disabled={loadingMore}
                >
                  {loadingMore
                    ? <ActivityIndicator size="small" color={Colors.primary} />
                    : <Text style={styles.tradeMoreBtnText}>{tradeMore.label}</Text>}
                </TouchableOpacity>
              )}
            </View>
          )}
          </>)}
        </ScrollView>
      )}
    </View>
  );
}

function KpiBox({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <View style={styles.kpiCard}>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={[styles.kpiValue, color ? { color } : null]}>{value}</Text>
      {sub && <Text style={styles.kpiSub}>{sub}</Text>}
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

  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  // 알림이 가리킨 계좌를 못 찾은 회에만 뜨는 한 줄 — 머리글 바로 아래.
  linkNote: {
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderLeftWidth: 3,
    borderLeftColor: Colors.warning,
  },
  // 줄 높이는 `SNIPER_LINK_NOTE_LINE_HEIGHT` 한 곳에만 있다 — 여기 다시 적으면 갈린다.
  linkNoteText: { color: Colors.textSecondary, fontSize: FontSize.sm },

  heroCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    padding: Spacing.lg,
    borderRadius: Radius.sm,
  },
  heroLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  heroTitle: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  heroSub: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },

  statusPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.pill,
  },
  statusOn: { backgroundColor: Colors.primary },
  statusOff: { backgroundColor: Colors.surfaceLight },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },

  haltedBanner: {
    backgroundColor: Colors.error + '15',
    borderColor: Colors.error + '40',
    borderWidth: 1,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.xs,
  },
  // ★지난 정지 기록★ — 지금 상태가 아니므로 점선 테두리로 갈라 보인다(PC 와 같다).
  pastHaltBanner: {
    backgroundColor: Colors.error + '15',
    borderColor: Colors.error + '40',
    borderWidth: 1,
    borderStyle: 'dashed',
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.xs,
  },
  // ★줄 높이는 여기 안 적는다★ 화면이 `haltLH` 로 배율만큼 곱해 준다
  //   (`lib/sniperHaltLineHeight`) — 두 곳에 적으면 갈린다.
  pastHaltHead: { color: Colors.textMuted, fontSize: FontSize.xs, marginBottom: 4 },
  // ★봇 설정 블록★ — [봇 시작] 바로 위. 정지 배너와 같은 폭·여백을 쓴다.
  cfgFailCard: {
    backgroundColor: Colors.warning + '15',
    borderColor: Colors.warning + '40',
    borderWidth: 1,
    borderStyle: 'dashed',
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.xs,
  },
  // ★줄 높이는 여기 안 적는다★ 화면이 `staleLH` 로 배율만큼 곱해 준다
  //   (`lib/sniperStaleLineHeight`) — 두 곳에 적으면 갈린다.
  cfgFailText: { color: Colors.warning, fontSize: FontSize.xs },
  cfgCard: {
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    padding: 10,
    borderRadius: Radius.sm,
  },
  cfgCardTitle: { color: Colors.textMuted, fontSize: FontSize.xs, marginBottom: 6 },
  venueBox: { borderWidth: 1, borderRadius: Radius.xs, paddingHorizontal: 8, paddingVertical: 6, marginBottom: 6 },
  venueTest: { backgroundColor: Colors.warning + '15', borderColor: Colors.warning + '40' },
  venueLive: { backgroundColor: Colors.error + '15', borderColor: Colors.error + '40' },
  // ★줄 높이는 여기 안 적는다★ 화면이 `venueLH`·`cfgLH` 로 배율만큼 곱해 준다
  //   (`lib/sniperConfigCardLineHeight`) — 두 곳에 적으면 갈린다. `venueBox` 안쪽(298px)
  //   과 `cfgCard` 본문(316px)은 폭이 달라 이름이 둘이다.
  venueTitle: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  venueDetail: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 3 },
  cfgDrift: { color: Colors.warning, fontSize: FontSize.xs, marginBottom: 4 },
  cfgNote: { color: Colors.textSecondary, fontSize: FontSize.xs, marginBottom: 4 },
  cfgRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  cfgRowLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  cfgRowValue: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  cfgEdit: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 6 },
  haltedText: { color: Colors.error, fontSize: FontSize.xs },
  // 위 `pastHaltHead` 와 같은 한 벌이다 — 줄 높이는 `haltLH` 가 쥔다.
  haltedDetail: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 4 },
  haltedRaw: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 4 },

  controlRow: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  controlBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 12, borderRadius: Radius.sm,
  },
  startBtn: { backgroundColor: Colors.success },
  stopBtn: { backgroundColor: Colors.error },
  controlText: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },

  legalBanner: {
    backgroundColor: Colors.warning + '10',
    borderColor: Colors.warning + '40',
    borderWidth: 1,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radius.xs,
  },
  // ★줄 높이는 여기 안 적는다★ 화면이 `legalLH` 로 배율만큼 곱해 준다
  //   (`lib/sniperLegalLineHeight`) — 두 곳에 적으면 갈린다.
  legalText: { color: Colors.textSecondary, fontSize: FontSize.xs },

  sectionHeader: {
    color: Colors.primary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.sm,
  },

  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: Spacing.lg, gap: 6 },
  kpiCard: { flexBasis: '48%', backgroundColor: Colors.surface, padding: 12, borderRadius: Radius.sm },
  kpiLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  kpiValue: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold, marginTop: 4 },
  kpiSub: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },

  symbolBox: {
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    padding: Spacing.md,
    borderRadius: Radius.sm,
  },
  symbolRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  symbolChip: {
    backgroundColor: Colors.background,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.xs,
  },
  symbolText: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.medium },

  positionCard: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    marginVertical: 3,
    padding: Spacing.md,
    borderRadius: Radius.sm,
  },
  posSymbol: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  trailTag: { color: Colors.warning, fontSize: FontSize.xxs, fontWeight: FontWeight.bold },
  posLine: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  posElapsed: { color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  posHigh: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },

  emptyCard: {
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    padding: 20,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  emptyHint: { color: Colors.textMuted, fontSize: FontSize.sm },

  tradeHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  // ★장부만 못 읽은 회의 한 줄★ 설정 실패 카드(`cfgFailCard`)와 같은 꼴을 쓴다 —
  //   같은 성질(「이 칸만 못 읽었다」)을 두 모양으로 그리지 않는다.
  tradeLoadFailBox: {
    backgroundColor: Colors.warning + '15',
    borderColor: Colors.warning + '40',
    borderWidth: 1,
    borderStyle: 'dashed',
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.xs,
  },
  // 위 `cfgFailText` 와 같은 한 벌이다 — 줄 높이는 `staleLH` 가 쥔다.
  tradeLoadFailText: { color: Colors.warning, fontSize: FontSize.xs },
  tradeMeta: { color: Colors.textMuted, fontSize: FontSize.xs, paddingHorizontal: Spacing.lg },

  tradeMoreBox: { marginHorizontal: Spacing.lg, marginTop: Spacing.sm, alignItems: 'center' },
  tradeMoreNote: { color: Colors.textMuted, fontSize: FontSize.xs, textAlign: 'center' },
  tradeMoreBtn: {
    marginTop: Spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
    minWidth: 140,
    alignItems: 'center',
  },
  tradeMoreBtnBusy: { opacity: 0.6 },
  tradeMoreBtnText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },

  tradeRow: {
    flexDirection: 'row',
    backgroundColor: Colors.surface,
    marginHorizontal: Spacing.lg,
    marginVertical: 2,
    padding: Spacing.md,
    borderRadius: Radius.xs,
  },
  tradeSymbol: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  tradeDetail: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },
  tradePnl: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
  tradePct: { fontSize: FontSize.xs, marginTop: 2 },
});
