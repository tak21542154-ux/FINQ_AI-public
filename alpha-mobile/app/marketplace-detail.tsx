// 전략마켓 템플릿 상세 — payload 미리보기 · 별점 · 복제 · 백테스트 미리보기
// (데스크톱 TemplateDetailModal + BacktestPreviewModal 모바일 이식, 2026-07)
//
//   - payload 를 사람이 읽게: condition=규칙 목록(AND), strategy=진입/익절/손절/DCA 요약
//   - 별점(C2): 1~5 탭 입력, 본인 템플릿은 비활성. 응답의 서버 확정값으로 즉시 갱신.
//   - [내 것으로 복제]: condition → 서버가 내 조건식으로 복사(완료 안내만),
//     strategy → payload 요약 표시 + [이 설정으로 등록 폼 열기](값만 프리필, 자동 등록 절대 ✗).
//       못 옮기는 칸(조건검색식 진입·1회 투입액)은 누르기 전에 화면이 말한다(marketplacePrefill).
//   - [📊 과거 성과 미리보기]: POST /api/backtest/simulate — 요청 매핑은 데스크톱
//     TemplateDetailModal.handlePreview 와 동일 (src/lib/marketplace.buildTemplateSimRequest).
//
// ★ 컴플라이언스: '설정 공유'일 뿐 투자자문·매수추천·수익보장 아님 — notice 상시 노출.
// ★ §178 정직: insufficient_data 는 "데이터 부족" 빈상태(가짜 수치 금지). 오류도 그대로 표기.
// ★ 색: KRX 관례 — 수익(+)=빨강(profit), 손실(-)=파랑(loss). 절대 반전 금지.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  ActivityIndicator, Alert, Modal, useWindowDimensions,
} from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Badge, EmptyState, SkeletonGroup } from '@/src/ui';
import api, {
  type BacktestSimRequest,
  type BacktestSimResult,
  type MarketplaceConditionPayload,
  type MarketplaceStrategyPayload,
  type MarketplaceTemplateDetail,
} from '../src/api/client';
import {
  BACKTEST_DISCLAIMER, DEFAULT_MARKET_NOTICE, TYPE_LABEL,
  buildTemplateSimRequest, marketAssetLabel, ruleSummary, strategyRows,
  splitBoldParts, templateSimApproxNotes,
} from '../src/lib/marketplace';
import { backtestPreviewBlockNote } from '../src/lib/backtestPreviewScope';
import { marketplaceLiveOrderBlockedNotice } from '../src/lib/liveOrderBlockedNotice';
import { apiErrorText } from '../src/lib/apiErrorText';
import { CONDITION_SEARCH_WHERE } from '../src/lib/conditionSearchGuide';
import { conditionRuleAllLabel, conditionRuleJoinLabel } from '../src/lib/conditionRuleJoin';
import {
  marketplaceFormPrefill,
  marketplacePrefillSkippedText,
  MARKETPLACE_PREFILL_BUTTON_LABEL,
  MARKETPLACE_STRATEGY_CLONE_SUB,
  marketplaceStrategyClonedText,
} from '../src/lib/marketplacePrefill';
import { SCHEDULED_NEW_ROUTE } from '../src/lib/scheduledResumeGuide';
import { loadSystemSettingsResult } from '../src/store/settings';
import { marketplaceSizePrefillShort, sizeTypeForAsset } from '../src/lib/marketplaceSizePrefill';
import { pickInstanceForAsset } from '../src/lib/instanceForAsset';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { GLYPH_INK_LINE_HEIGHTS } from '../src/lib/glyphInkLineHeights';
import { MARKETPLACE_DETAIL_LINE_HEIGHTS } from '../src/lib/marketplaceDetailLineHeight';
import { isDeadInstance } from '../src/lib/deadInstanceNotice';
import { useInstances } from '../src/store/instances';
import {
  avgReturnText, backtestPriceText, backtestTradesTitle, hasNoCountedTrades,
  nearMissText, noTradeStatNote, winRateText,
} from '../src/lib/backtestPreviewStats';
import { backtestHoldout, HOLDOUT_SCOPE_NOTE } from '../src/lib/backtestHoldout';
import { backtestSourceNote, backtestShortfallSourceNote } from '../src/lib/backtestExchange';

const fmtPct = (n: number, d = 2) => `${n >= 0 ? '+' : ''}${n.toFixed(d)}%`;
// KRX 관례: 수익(+)=빨강, 손실(-)=파랑
const pnlColor = (n: number) => (n > 0 ? Colors.profit : n < 0 ? Colors.loss : Colors.textSecondary);

// 전략마켓 상세의 백테스트 체결표 — 엔진이 남긴 `exit_reason` 을 **고객 말**로 바꾼다.
//
// ★폰에만 `hold_line_stop` 칸이 없었다(2026-09-26 · 백엔드 소스로 셌다 · 추측 0건)★
// 이 표를 채우는 엔진은 `app/services/backtest/engine.py` 하나이고 거기서 `exit_reason`
// 에 실제로 적히는 값은 **넷뿐**이다 — `take_profit`(:390) · `stop_loss`(:382) ·
// `hold_line_stop`(:379) · `period_end`(:426). 그중 `hold_line_stop` 은 템플릿에
// 보유선(`hold_line_pct > 0`)이 있을 때 **손절선을 대체하는** 사유라(:377-379 가 그
// 배타 규칙을 적어 뒀다) 보유선을 쓴 전략의 청산은 **전부** 이 값으로 온다.
// 그런데 이 표에 그 칸이 없어 `default: return reason` 으로 떨어져, 폰에서 상세를 본
// 고객은 체결마다 `hold_line_stop` 이라는 영문 내부 이름을 읽었다. PC 사본
// (`BacktestPreviewModal.tsx`)에는 그 칸이 있어 같은 템플릿을 두 기기로 본 고객이
// 같은 청산을 다른 말로 읽었다(§178 — 한쪽은 말하고 한쪽은 안 말했다).
//
// ★이 표는 PC 사본과 «한 글자도» 같아야 한다★ `scripts/check_qty_text_parity.py` 의
// 「백테스트 청산 사유 표기」 짝이 이 함수와 PC `BacktestPreviewModal.tsx` 를 견준다
// (선언 줄부터 첫 빈 줄까지 · 주석까지 포함해 비교한다). 고칠 때는 두 파일을 같이 고쳐라.
//
// ★예약매매·SNIPER 표와 왜 따로 두는가★ 저쪽은 실전 엔진
// (`scheduled_strategy_engine.py`·`wild_sniper.py`)의 사유라 `circuit_breaker`·
// `auto_hold_done`·`close_time`·`shutdown` 이 있고 `period_end` 는 **없다**. 여기에
// 그 줄을 더하면 이 표가 백테스트 엔진이 안 내는 사유를 말하게 된다.
//
// ★모르는 사유를 지우지 않는다★ 표에 없으면 원문 그대로 남긴다 — 빈칸으로 만들면
// 고객은 무엇 때문에 잘렸는지 영영 못 본다(§178).
function exitReasonLabel(reason: string): string {
  switch (reason) {
    case 'take_profit': return '익절';
    case 'stop_loss': return '손절';
    // 보유선(목표가보유선)으로 끊긴 거래 — 손절선이 아니라 보유선이 잘랐다는 뜻이다.
    case 'hold_line_stop': return '보유선';
    case 'period_end': return '기간종료';
    default: return reason || '-';
  }
}

export default function MarketplaceDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  // 큰글씨 고객 — RN 은 `lineHeight` 를 배율로 곱하지 않아 안내 줄이 잘렸다
  // (`lib/marketplaceDetailLineHeight`).
  const { fontScale } = useWindowDimensions();
  const templateId = Number(id);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<MarketplaceTemplateDetail | null>(null);

  const [cloning, setCloning] = useState(false);
  // strategy 복제 응답 payload — 자동 등록하지 않고 설정값만 보여준다 (정직 안내)
  const [clonedPayload, setClonedPayload] = useState<MarketplaceStrategyPayload | null>(null);

  const [rating, setRating] = useState(false);

  // 백테스트 — 조건식 템플릿엔 종목이 없어 종목코드 입력 후 실행 (임의 종목 가정 ✗)
  const [btSymbol, setBtSymbol] = useState('');
  const [previewReq, setPreviewReq] = useState<BacktestSimRequest | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

  /* ★환경설정의 「종목당 매수금액 제한」 을 이 화면이 읽는다 — ★새 서버 조회 0회★★
     그 값은 「시스템」 탭이 **기기에** 적어 둔 것이고(`store/settings` ·
     AsyncStorage `alpha_system_settings_v1`), 서버 동기화는 그 탭이 이미 한다
     (`lib/settingsSync` ← `maxBuyPerStock`). 여기서는 적힌 것을 한 번 읽을 뿐이라
     네트워크를 치지 않는다 — 형제 화면 둘(`(tabs)/scheduled.tsx`·`scheduled-new.tsx`)
     과 ★같은 꼴★ 이다.
     ★못 읽은 회를 ⟪무제한⟫ 으로 떨어뜨리지 않는다(§178)★ 안드로이드 AsyncStorage
     는 읽기가 거절되는 갈래가 실제로 있다(`loadSystemSettingsResult` 머리말 ⑰).
     기본값 `''` 로 떨어지면 상한을 적어 둔 고객에게 ⟪넘지 않는다⟫ 고 말하는 셈이라
     `readFailed` 를 따로 들고 그 회에는 침묵한다. */
  const [perStockCap, setPerStockCap] = useState('');
  const [perStockCapFailed, setPerStockCapFailed] = useState(false);
  useEffect(() => {
    loadSystemSettingsResult()
      .then((r) => {
        if (!mountedRef.current) return;
        setPerStockCap(r.settings.perStockCap);
        setPerStockCapFailed(r.readFailed);
      })
      .catch(() => {
        // 이 함수는 던지지 않기로 한 자리지만(머리말), 던지면 ⟪모른다⟫ 로 둔다.
        if (mountedRef.current) setPerStockCapFailed(true);
      });
  }, []);
  const rowsCap = { perStockCap, capReadFailed: perStockCapFailed };

  const load = useCallback(async () => {
    if (!Number.isFinite(templateId) || templateId <= 0) {
      setLoading(false);
      setError('잘못된 템플릿 주소입니다.');
      return;
    }
    try {
      const { data } = await api.getMarketplaceTemplate(templateId);
      if (!mountedRef.current) return;
      setDetail(data);
      // strategy 템플릿은 payload.symbol 로 종목 프리필 (데스크톱과 동일)
      const sp = data.template_type === 'strategy' ? (data.payload as MarketplaceStrategyPayload | null) : null;
      setBtSymbol(sp?.symbol ?? '');
      setError(null);
    } catch (e: any) {
      if (!mountedRef.current) return;
      setError(apiErrorText(e, '전략마켓 템플릿을 불러오지 못했습니다.'));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [templateId]);

  useEffect(() => { load(); }, [load]);

  const isCondition = detail?.template_type === 'condition';
  const condPayload = isCondition ? (detail?.payload as MarketplaceConditionPayload | null) : null;
  const stratPayload = !isCondition ? (detail?.payload as MarketplaceStrategyPayload | null) : null;
  const notice = detail?.notice || DEFAULT_MARKET_NOTICE;
  const rows = stratPayload ? strategyRows(stratPayload, rowsCap) : [];
  // 미리보기가 템플릿과 다르게 돌린 부분(§178) — 근사가 없으면 빈 배열이라 아무것도 안 뜬다
  const approxNotes = templateSimApproxNotes(stratPayload, detail?.template_type);
  // ★국내 선물·옵션은 일봉 소스가 아예 없다★ 눌러 봤자 '데이터 부족' 만 나오고 고객은
  // 종목 탓인 줄 알고 다른 월물로 다시 누른다. 사유를 그 자리에서 정직하게 말하고
  // 버튼을 멈춘다 — 복제·등록·운용은 그대로 둔다(PC `StrategyForm` 과 같은 판정·문구).
  const previewBlockNote = backtestPreviewBlockNote(detail?.asset_class);
  /* ★국내 선물·옵션은 담아 등록해도 주문이 증권사로 전송되지 않는다★ 종전에는 그 사실이
     **등록을 끝내고 예약매매 목록에 가서야** 서버 고지(`live_order_notice`)로 닿았다 —
     담기 전에는 폰 전략마켓 어디에도 없었다(이 파일·`marketplace.tsx` grep 0건).
     복제·등록은 막지 않는다(실제로 되는 일이다) — 사실만 버튼보다 먼저 적는다(§178).
     판정·문구는 계좌 목록과 같은 한 벌(`liveOrderBlockedNotice.ts`)에서 온다. */
  const noOrderNotice = marketplaceLiveOrderBlockedNotice(detail?.asset_class);
  const clonedRows = clonedPayload ? strategyRows(clonedPayload, rowsCap) : [];
  /* 복제한 설정 중 **등록 폼으로 못 옮기는 것**. 버튼을 누르기 전에 미리 말한다(§178) —
     누른 뒤에야 알면 고객은 이미 옮겨졌다고 믿고 등록한다.

     ★1회 투입금도 이 목록에 든다★ 폼은 단위가 같을 때만 넣는다
     (`marketplaceSizePrefill`). 못 넣는 경우 사유는 진입 사이즈 칸 아래 상자에만
     있고 폰 가로폭에서 3~4줄로 접히는데, 복제 직후 고객의 눈은 이 카드에 있다.
     ★판정은 폼과 같은 한 벌이다★ 여기서 다시 계산하지 않는다.

     ★폼이 어느 계좌 위에 서는지부터 폼과 같은 규칙으로 본다★ 「등록 폼 열기」는
     `preset_asset_class` 를 실어 보내고, 폼은 그 자산군 계좌가 있으면 그것으로
     바꾼다(`pickInstanceForAsset` — 그 규칙 한 벌). 없으면 활성 계좌 그대로고,
     계좌가 아예 없으면 폼과 같이 `stock` 으로 선다.
     ★활성 계좌가 «죽은» 계좌면 폼은 그것도 안 세운다(2026-09-10 · BACKLOG
     ㋐-3′ᵃ¹ᵖ¹ˢ)★ 여기서만 세워 두면 폼이 `stock` 으로 서는데 이 카드는 코인이라
     말하는 어긋남이 난다 — 폼과 같은 판정을 그대로 부른다. */
  const { instances, activeInstance } = useInstances();
  const formFallbackInstance = isDeadInstance(activeInstance) ? null : activeInstance;
  const cloneFormAssetClass = clonedPayload
    ? (pickInstanceForAsset(instances, clonedPayload.asset_class ? String(clonedPayload.asset_class) : null)
        ?? formFallbackInstance)?.asset_class ?? 'stock'
    : 'stock';
  const clonedSizeLost = clonedPayload
    ? marketplaceSizePrefillShort({
        templateSizeType: clonedPayload.entry_size_type,
        templateAssetClass: clonedPayload.asset_class,
        templateSizeValue: clonedPayload.entry_size_value,
        formSizeType: sizeTypeForAsset(cloneFormAssetClass),
        formAssetClass: cloneFormAssetClass,
      })
    : null;
  const clonedSkippedText = clonedPayload
    ? marketplacePrefillSkippedText([
        ...marketplaceFormPrefill(clonedPayload).skipped,
        ...(clonedSizeLost ? [clonedSizeLost] : []),
      ])
    : '';

  /* «이 설정으로 등록 폼 열기» — 값만 폼에 넣는다. 등록은 고객이 그 화면에서 직접 누르며
     사전동의 경로도 그대로다(자동 등록 ✗). PC 는 `TemplateDetailModal.tsx:194~207` 이
     같은 일을 `pendingStrategyTemplate` 으로 한다. */
  /* ★방금 받은 payload 로도 열 수 있어야 한다(조각 ᵈʳᵛ-o¹ᵇ¹⁰)★ 복제 직후 알림의
     버튼은 `setClonedPayload` 가 아직 화면에 반영되기 전에 눌린다 — 그 회에 state 만
     보면 «담긴 게 없다» 며 아무 일도 안 한다. 인자로 받은 것을 먼저 쓴다. */
  const openPrefilledForm = useCallback((payload?: MarketplaceStrategyPayload | null) => {
    const p = payload ?? clonedPayload;
    if (!p) return;
    router.push({
      pathname: SCHEDULED_NEW_ROUTE,
      params: {
        preset_strategy: JSON.stringify(p),
        ...(p.asset_class ? { preset_asset_class: String(p.asset_class) } : {}),
      },
    } as any);
  }, [clonedPayload]);
  const myStars = Number(detail?.my_stars ?? 0) || 0;

  // ── 복제 ──────────────────────────────────────────────────────────────────
  const handleClone = async () => {
    if (!detail || cloning) return;
    setCloning(true);
    try {
      const { data: r } = await api.cloneMarketplaceTemplate(detail.id);
      if (r.kind === 'condition') {
        Alert.alert(
          '복제 완료',
          `내 조건식에 추가되었습니다.\n${CONDITION_SEARCH_WHERE} 에서 확인·편집할 수 있습니다.`
          + (noOrderNotice ? `\n\n${noOrderNotice.mark} ${noOrderNotice.text}` : ''),
        );
      } else if (r.payload) {
        // strategy — 설정값만 수신. 자동 등록하지 않는다 (정직 안내).
        setClonedPayload(r.payload);
        Alert.alert(
          '설정값 복사됨',
          marketplaceStrategyClonedText()
          // 담은 직후에도 같은 사실을 한 번 더 — 위 상자를 지나쳤을 수 있다(문구는 같은 한 벌).
          + (noOrderNotice ? `\n\n${noOrderNotice.mark} ${noOrderNotice.text}` : ''),
          // ★«가서 찾아라» 가 아니라 «여기서 눌러라»★ 알림을 닫고 탭을 뒤지게 두면
          //   고객은 아래 버튼을 못 보고 「시스템」 탭의 죽은 폼으로 간다.
          [
            { text: '닫기', style: 'cancel' },
            { text: MARKETPLACE_PREFILL_BUTTON_LABEL, onPress: () => openPrefilledForm(r.payload) },
          ],
        );
      } else {
        // 정직: 성공 위장하지 않는다
        Alert.alert('복제 실패', '복제 응답에 전략 설정이 없습니다. 잠시 후 다시 시도해주세요.');
      }
    } catch (e: any) {
      Alert.alert('복제 실패', apiErrorText(e, '전략을 복제하지 못했습니다.'));
    } finally {
      setCloning(false);
    }
  };

  // ── 별점 (C2) — 성공 시 서버 확정값(avg/count/my_stars)으로 즉시 갱신 ──────
  const handleRate = async (stars: number) => {
    if (!detail || detail.is_mine || rating) return;
    setRating(true);
    try {
      const { data: r } = await api.rateMarketplaceTemplate(detail.id, stars);
      setDetail((d) => (
        d ? { ...d, avg_rating: r.avg_rating, rating_count: r.rating_count, my_stars: r.my_stars } : d
      ));
    } catch (e: any) {
      Alert.alert('별점 등록 실패', apiErrorText(e, '별점을 등록하지 못했습니다.'));
    } finally {
      setRating(false);
    }
  };

  // ── 백테스트 미리보기 — 데스크톱 handlePreview 와 동일 매핑 ────────────────
  const handlePreview = () => {
    if (!detail) return;
    // 버튼 아래 붉은 상자와 **같은 값**을 본다 — 갈라지면 화면은 막았는데 눌리는 일이 난다.
    if (previewBlockNote) {
      Alert.alert('과거 성과 미리보기 불가', previewBlockNote);
      return;
    }
    const sym = btSymbol.trim();
    if (!sym) {
      Alert.alert('종목코드 필요', '백테스트할 종목코드를 입력해주세요 (예: 005930 / KRW-BTC)');
      return;
    }
    // ★어느 거래소 캔들로 돌릴지를 «적어» 보낸다 (2026-09-11 · 조각 ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹⁗ᶜ²)★
    // 비워 보내면 백엔드가 upbit 으로 둔다(`_fetch_crypto`: `ex = (exchange or "upbit")`).
    // 그래서 빗썸·코인원 계좌 고객은 **제 거래소에 멀쩡히 상장된 코인**을 넣어도 0봉 →
    // 「종목코드 오타·상장폐지」라는 거짓 사유를 받았다(§178). PC 는 이미 싣는다
    // (`TemplateDetailModal.tsx`). 판정·실측 근거는 `src/lib/backtestExchange.ts` 머리주석.
    // ★죽은 계좌도 그대로 쓴다★ `broker_type` 은 「이 계좌가 어느 거래소인가」라는
    // 사실이고 계좌가 살았는지와 무관하다 — 위 복제 카드가 `formFallbackInstance` 로
    // 거르는 것은 «주문을 낼 계좌» 를 세울 때의 규칙이라 여기에는 해당하지 않는다.
    const req = buildTemplateSimRequest({
      templateType: detail.template_type,
      assetClass: detail.asset_class,
      payload: detail.payload,
      symbol: sym,
      brokerType: activeInstance?.broker_type,
    });
    if (!req) {
      Alert.alert('백테스트 불가', '백테스트할 조건 규칙이 없습니다.');
      return;
    }
    setPreviewReq(req);
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: '템플릿 상세', headerStyle: { backgroundColor: Colors.surface } }} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 40 }}>
        {loading ? (
          <View style={styles.card}>
            <SkeletonGroup lines={4} />
          </View>
        ) : error ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="템플릿을 불러오지 못했습니다"
            description={error}
            actionLabel="다시 시도"
            onAction={() => { setLoading(true); load(); }}
          />
        ) : detail ? (
          <>
            {/* ── 헤더 메타 ── */}
            <View style={styles.headRow}>
              <Badge
                label={TYPE_LABEL[detail.template_type] ?? detail.template_type}
                tone={isCondition ? 'info' : 'warn'}
                size="sm"
              />
              <Badge label={marketAssetLabel(detail.asset_class)} tone="neutral" size="sm" />
              {detail.is_mine && <Badge label="내 템플릿" tone="brand" size="sm" />}
            </View>
            <Text style={styles.title}>{detail.title}</Text>
            <Text style={styles.metaText}>
              {detail.owner_name || '익명'} · 복제 {detail.clone_count}
              {detail.created_at ? ` · ${String(detail.created_at).slice(0, 10)}` : ''}
            </Text>

            {noOrderNotice ? (
              <View style={styles.noOrderBox}>
                <Text style={[styles.noOrderText, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.noOrderText, fontScale) }]}>
                  {noOrderNotice.mark} {noOrderNotice.text}
                </Text>
              </View>
            ) : null}

            {detail.description ? (
              <Text style={[styles.desc, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.desc, fontScale) }]}>
                {detail.description}
              </Text>
            ) : null}

            {/* ── payload 렌더 (사람이 읽게) ── */}
            {isCondition ? (
              <View style={styles.card}>
                <Text style={styles.sectionLabel}>
                  조건 규칙 ({conditionRuleAllLabel()}){condPayload?.universe ? ` · 대상: ${marketAssetLabel(condPayload.universe)}` : ''}
                </Text>
                {condPayload && Array.isArray(condPayload.rules) && condPayload.rules.length > 0 ? (
                  condPayload.rules.map((r, i) => (
                    <View key={i} style={[styles.ruleRow, i > 0 && styles.rowDivider]}>
                      {i > 0 && <Text style={styles.andTag}>{conditionRuleJoinLabel()}</Text>}
                      <Text style={styles.ruleText}>{ruleSummary(r)}</Text>
                    </View>
                  ))
                ) : (
                  <Text style={styles.emptyPayload}>규칙 정보를 표시할 수 없습니다 (payload 없음).</Text>
                )}
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.sectionLabel}>전략 설정 요약 (시스템 트레이딩 파라미터)</Text>
                {rows.length > 0 ? (
                  rows.map((r, i) => (
                    <View key={i} style={[styles.kvBlock, i > 0 && styles.rowDivider]}>
                      <View style={styles.kvRow}>
                        <Text style={styles.kvLabel}>{r.label}</Text>
                        <Text style={styles.kvValue}>{r.value}</Text>
                      </View>
                      {/* 행이 말한 규칙이 실제로는 다르게 도는 경우의 사유(§178) — 없으면 안 찍는다 */}
                      {r.note ? <Text style={[styles.kvNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.kvNote, fontScale) }]}>{r.note}</Text> : null}
                    </View>
                  ))
                ) : (
                  <Text style={styles.emptyPayload}>설정 정보를 표시할 수 없습니다 (payload 없음).</Text>
                )}
              </View>
            )}

            {/* ── 별점 (C2) — 본인 템플릿은 입력 비활성 ── */}
            <View style={styles.card}>
              <View style={styles.ratingHead}>
                <Text style={styles.sectionLabel}>템플릿 별점</Text>
                <Text style={styles.ratingSummary}>
                  {detail.avg_rating != null
                    ? `★ ${Number(detail.avg_rating).toFixed(1)} · ${detail.rating_count ?? 0}건`
                    : '아직 평가가 없습니다'}
                </Text>
              </View>
              <View style={styles.starsRow}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <TouchableOpacity
                    key={n}
                    disabled={detail.is_mine || rating}
                    onPress={() => handleRate(n)}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                  >
                    <Text style={[
                      styles.star,
                      { lineHeight: scaledLineHeight(GLYPH_INK_LINE_HEIGHTS.marketplaceStar, fontScale) },
                      detail.is_mine
                        ? styles.starDisabled
                        : n <= myStars ? styles.starActive : styles.starIdle,
                    ]}>
                      ★
                    </Text>
                  </TouchableOpacity>
                ))}
                {rating && <ActivityIndicator size="small" color={Colors.textMuted} style={{ marginLeft: 8 }} />}
              </View>
              <Text style={[styles.ratingHint, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.ratingHint, fontScale) }]}>
                {detail.is_mine
                  ? '본인이 공유한 템플릿에는 별점을 남길 수 없습니다.'
                  : myStars > 0
                    ? `내 평가: ★ ${myStars} — 별을 다시 누르면 변경됩니다.`
                    : '별을 눌러 평가를 남겨보세요 (1~5점).'}
              </Text>
            </View>

            {/* ── 백테스트 미리보기 (읽기 전용 — 등록 아님) ── */}
            <View style={styles.card}>
              <Text style={styles.sectionLabel}>과거 성과 미리보기 (읽기 전용 — 등록 아님)</Text>
              <View style={styles.btRow}>
                <TextInput
                  style={[styles.btInput, !!previewBlockNote && styles.btInputBlocked]}
                  value={btSymbol}
                  onChangeText={setBtSymbol}
                  placeholder={isCondition ? '종목코드 (예: 005930 / KRW-BTC)' : '종목코드'}
                  placeholderTextColor={Colors.textPlaceholder}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!previewBlockNote}
                />
                <TouchableOpacity
                  style={[styles.btBtn, !!previewBlockNote && styles.btBtnBlocked]}
                  onPress={handlePreview}
                  disabled={!!previewBlockNote}
                >
                  <Text style={styles.btBtnText}>📊 과거 성과 미리보기</Text>
                </TouchableOpacity>
              </View>
              {previewBlockNote ? (
                <View style={styles.btBlockBox}>
                  <Text style={[styles.btBlockText, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.btBlockText, fontScale) }]}>{previewBlockNote}</Text>
                </View>
              ) : null}
              <Text style={[styles.btHint, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.btHint, fontScale) }]}>
                과거 실데이터 캔들로만 계산한 참고 통계이며 미래 수익을 보장하지 않습니다.
                {isCondition ? ' 조건식 템플릿은 종목을 지정해야 계산할 수 있습니다.' : ''}
              </Text>
            </View>

            {/* ── strategy 복제 결과 — 설정값 표시 + 정직 안내 (자동 등록 ✗) ── */}
            {clonedPayload && (
              <View style={[styles.card, styles.clonedCard]}>
                <Text style={styles.sectionLabel}>복사된 전략 설정값</Text>
                {clonedRows.map((r, i) => (
                  <View key={i} style={[styles.kvBlock, i > 0 && styles.rowDivider]}>
                    <View style={styles.kvRow}>
                      <Text style={styles.kvLabel}>{r.label}</Text>
                      <Text style={styles.kvValue}>{r.value}</Text>
                    </View>
                    {r.note ? <Text style={[styles.kvNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.kvNote, fontScale) }]}>{r.note}</Text> : null}
                  </View>
                ))}
                <TouchableOpacity style={styles.prefillBtn} onPress={() => openPrefilledForm()}>
                  <Ionicons name="create-outline" size={16} color={Colors.textPrimary} />
                  <Text style={styles.prefillBtnText}>{MARKETPLACE_PREFILL_BUTTON_LABEL}</Text>
                </TouchableOpacity>
                {clonedSkippedText ? (
                  <Text style={[styles.clonedHint, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.clonedHint, fontScale) }]}>{clonedSkippedText}</Text>
                ) : null}
                <Text style={[styles.clonedHint, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.clonedHint, fontScale) }]}>
                  ⚠️ 자동으로 등록되지 않습니다. 위 버튼은 시스템 트레이딩 등록 화면에 값을 넣어 줄 뿐이며,
                  등록은 값을 확인한 뒤 그 화면에서 직접 눌러야 합니다.
                  등록·실행과 그 결과의 책임은 본인에게 있습니다.
                </Text>
              </View>
            )}

            {/* ── 복제 버튼 ── */}
            <TouchableOpacity
              style={[styles.cloneBtn, cloning && { opacity: 0.5 }]}
              onPress={handleClone}
              disabled={cloning}
            >
              {cloning ? (
                <ActivityIndicator color={Colors.textPrimary} />
              ) : (
                <>
                  <Ionicons name="download-outline" size={18} color={Colors.textPrimary} />
                  <Text style={styles.cloneBtnText}>내 것으로 복제</Text>
                </>
              )}
            </TouchableOpacity>
            <Text style={[styles.cloneSub, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.cloneSub, fontScale) }]}>
              {isCondition
                ? '내 조건식 목록으로 복사됩니다 (주문·전략 실행 생성 없음).'
                : MARKETPLACE_STRATEGY_CLONE_SUB}
            </Text>

            {/* ── 고지 (상시) ── */}
            <View style={styles.noticeBox}>
              <Text style={[styles.noticeText, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.noticeText, fontScale) }]}>⚠️ {notice}</Text>
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* ── 백테스트 결과 모달 ── */}
      <BacktestPreviewModal
        request={previewReq}
        approxNotes={approxNotes}
        label={detail ? `${detail.title}${btSymbol.trim() ? ` · ${btSymbol.trim()}` : ''}` : undefined}
        onClose={() => setPreviewReq(null)}
      />
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 백테스트 미리보기 모달 — 데스크톱 BacktestPreviewModal 이식 (읽기 전용)
//   §178: 백엔드 응답 숫자만 그대로 표시. insufficient_data = "데이터 부족" 정직 표기.
// ─────────────────────────────────────────────────────────────────────────────
function BacktestPreviewModal({ request, label, approxNotes, onClose }: {
  request: BacktestSimRequest | null;
  label?: string;
  /**
   * 이 미리보기가 **원래 설정과 다르게 돌아간 부분**(§178). 전략마켓 상세가 넣는다.
   * 엔진이 모르는 진입 조건은 시장가로 바뀌고 트레일링·절반매도는 계산에서 빠지는데,
   * 그 말이 화면에 없으면 고객은 아래 승률·손익을 **자기가 고른 전략의 성과**로 읽는다.
   * 비어 있으면 아무것도 그리지 않는다 — 없는 경고를 만들지 않는다.
   */
  approxNotes?: string[];
  onClose: () => void;
}) {
  // 큰글씨 고객 — 이 시트의 사유·고지 줄도 배율만큼 줄 높이를 같이 키운다
  // (`lib/marketplaceDetailLineHeight`). 상세 화면과 다른 컴포넌트라 여기서 다시 읽는다.
  const { fontScale } = useWindowDimensions();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BacktestSimResult | null>(null);

  // 열릴 때(또는 요청이 바뀔 때) 실행. 닫히면 상태 초기화. (데스크톱과 동일 수명주기)
  useEffect(() => {
    if (!request) {
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setResult(null);
    api.runBacktestSimulate(request)
      .then(({ data }) => { if (!cancelled) setResult(data); })
      .catch((e) => { if (!cancelled) setError(apiErrorText(e, '백테스트 미리보기를 받지 못했습니다.')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [request]);

  const notice = result?.notice || BACKTEST_DISCLAIMER;
  const insufficient = result?.status === 'insufficient_data';
  const ok = result?.status === 'ok';
  // 최근 체결 — 엔진은 과거→최신 순 반환, 최신이 위로 오도록 뒤집어 최대 10건(모바일)
  const recentTrades = ok ? [...(result?.trades ?? [])].reverse().slice(0, 10) : [];
  // 앞 구간 / 뒤 구간 — 위 다섯 칸은 전 구간을 뭉친 값이라 '표본 안' 만 보여 준다.
  // PC(`BacktestPreviewModal`)와 **같은 판정·같은 문구**다(`src/lib/backtestHoldout`).
  const holdout = backtestHoldout(result);
  // 어느 거래소 캔들로 돌았는지 — 백엔드가 에코한 값만 적는다(주식 갈래·구버전이면
  // null → 줄에 안 붙인다). PC 와 같은 판정(`src/lib/backtestExchange`).
  const sourceNote = backtestSourceNote(result?.exchange);
  // 「데이터 부족」 갈래 — 봉이 한 건도 안 온 회차에 «어느 거래소에 물었는지» 한 줄.
  // 서버 사유는 「오타가 없는지 … 상장폐지·거래정지」라고만 하는데, 빗썸에만 있는
  // 코인을 업비트 캔들로 물으면 멀쩡한 종목이 그 문장을 받는다(조각 ᶜ 실측 197종).
  const shortfallSourceNote = backtestShortfallSourceNote(result?.exchange, result?.period?.bars);

  return (
    <Modal visible={request !== null} transparent animationType="slide" onRequestClose={onClose}>
      <View style={mStyles.scrim}>
        <View style={mStyles.sheet}>
          {/* 헤더 */}
          <View style={mStyles.header}>
            <View style={{ flex: 1 }}>
              <Text style={mStyles.title}>📊 과거 성과 미리보기</Text>
              <Text style={mStyles.subtitle} numberOfLines={1}>
                {label ? `${label} · ` : ''}과거 데이터 검증 (읽기 전용 · 등록 아님)
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="닫기"
            >
              <Ionicons name="close" size={22} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: Spacing.lg }}>
            {/* 원래 설정과 다르게 돌린 부분 — 숫자는 그대로 두고 사유만 밝힌다(§178) */}
            {(approxNotes?.length ?? 0) > 0 && (
              <View style={mStyles.approxBox}>
                <Text style={[mStyles.approxTitle, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.approxTitle, fontScale) }]}>⚠️ 아래 수치는 이 템플릿 그대로의 성과가 아닙니다</Text>
                {/* `**굵게**` 를 그대로 찍지 않는다 — 문구는 한 글자도 안 바꾸고 조각만 나눈다 */}
                {approxNotes!.map((n, i) => (
                  <Text key={i} style={[mStyles.approxText, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.approxText, fontScale) }]}>
                    {'• '}
                    {splitBoldParts(n).map((part, j) => (
                      <Text key={j} style={part.bold ? mStyles.approxBold : undefined}>{part.text}</Text>
                    ))}
                  </Text>
                ))}
              </View>
            )}
            {loading && (
              <View style={mStyles.centerBox}>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={[mStyles.centerText, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.centerText, fontScale) }]}>과거 캔들로 시뮬레이션 중...</Text>
              </View>
            )}

            {!loading && error && (
              <View style={mStyles.centerBox}>
                <Ionicons name="warning-outline" size={28} color={Colors.warning} />
                <Text style={mStyles.centerTitle}>백테스트를 불러오지 못했습니다</Text>
                <Text style={[mStyles.centerText, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.centerText, fontScale) }]}>{error}</Text>
              </View>
            )}

            {/* 데이터 부족 — 정직한 빈 상태 (가짜 수치 없음) */}
            {!loading && !error && insufficient && (
              <View style={mStyles.centerBox}>
                <Ionicons name="file-tray-outline" size={28} color={Colors.textMuted} />
                <Text style={mStyles.centerTitle}>데이터 부족</Text>
                <Text style={[mStyles.centerText, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.centerText, fontScale) }]}>
                  {result?.reason || '과거 캔들이 충분하지 않아 성과를 계산할 수 없습니다.'}
                </Text>
                {/* 봉이 한 건도 안 왔을 때 — 물어본 거래소를 모를 수 없게 한다.
                    ★사유를 반박하지 않는다★ 원인은 화면이 못 가른다(§178) — 빠져
                    있던 사실만 옆에 세운다. 거래소를 모르면 안 그린다. */}
                {shortfallSourceNote && (
                  <Text style={[mStyles.centerSourceNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.centerSourceNote, fontScale) }]}>{shortfallSourceNote}</Text>
                )}
                {result?.period && (
                  <Text style={mStyles.centerMeta}>
                    수집 캔들 {result.period.bars}봉
                    {result.period.start ? ` · ${String(result.period.start).slice(0, 10)}` : ''}
                    {result.period.end ? ` ~ ${String(result.period.end).slice(0, 10)}` : ''}
                    {sourceNote ? ` · ${sourceNote}` : ''}
                  </Text>
                )}
                <Text style={mStyles.centerMeta}>가짜 수치를 만들지 않습니다.</Text>
              </View>
            )}

            {/* 정상 결과 */}
            {!loading && !error && ok && result && (
              <>
                {/* 요약: 승률 · 총수익 · MDD · 평균 · 거래수 */}
                <View style={mStyles.statGrid}>
                  {/* 거래 0건이면 승률은 0% 가 아니라 「잴 수 없음」 이다(§178) —
                      `src/lib/backtestPreviewStats` 참고. PC 와 같은 판정·같은 문구. */}
                  <StatCell
                    label="승률"
                    value={winRateText(result)}
                    sub={`${result.win_count ?? 0}승 ${result.loss_count ?? 0}패`}
                    color={
                      hasNoCountedTrades(result)
                        ? Colors.textMuted
                        : (result.win_rate ?? 0) >= 50 ? Colors.profit : Colors.textPrimary
                    }
                  />
                  <StatCell
                    label="총수익률"
                    value={fmtPct(result.total_return_pct ?? 0)}
                    color={pnlColor(result.total_return_pct ?? 0)}
                  />
                  <StatCell
                    label="최대낙폭(MDD)"
                    value={`-${(result.mdd_pct ?? 0).toFixed(2)}%`}
                    sub="기간 내 최대 하락"
                    color={Colors.loss}
                  />
                  {/* 거래당 평균 — 나눌 거래가 없으면 평균도 없다 */}
                  <StatCell
                    label="평균수익"
                    value={avgReturnText(result)}
                    sub="거래당 평균"
                    color={
                      hasNoCountedTrades(result)
                        ? Colors.textMuted
                        : pnlColor(result.avg_return_pct ?? 0)
                    }
                  />
                  <StatCell
                    label="거래수"
                    value={`${result.trade_count ?? 0}건`}
                    sub={result.sharpe != null ? `샤프 ${result.sharpe.toFixed(2)}` : undefined}
                    color={Colors.textPrimary}
                  />
                </View>

                {/* 위 두 칸의 `-` 가 무슨 뜻인지 — 설명 없는 `-` 는 고장으로 읽힌다 */}
                {noTradeStatNote(result) ? (
                  <Text style={[mStyles.noTradeNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.noTradeNote, fontScale) }]}>{noTradeStatNote(result)}</Text>
                ) : null}

                {/* 「안 샀다」 다음에 고객이 할 일 — 기준까지 얼마나 모자랐는지.
                    백엔드가 근거를 안 실으면 이 줄은 아예 안 뜬다(지어내지 않는다). */}
                {nearMissText(result) ? (
                  <Text style={[mStyles.noTradeNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.noTradeNote, fontScale) }]}>{nearMissText(result)}</Text>
                ) : null}

                {/* 앞 구간 / 뒤 구간 — 잘 나온 결과일수록 의심할 근거가 화면에 없던 자리다.
                    PC 와 같은 판정·같은 문구(`src/lib/backtestHoldout`). 못 가르면 사유만 낸다. */}
                {holdout.kind === 'ok' && holdout.front && holdout.back ? (
                  <View style={mStyles.holdoutBox}>
                    <View style={mStyles.holdoutHead}>
                      <Text style={mStyles.holdoutTitle}>앞 구간 / 뒤 구간</Text>
                      {holdout.splitDate ? (
                        <Text style={mStyles.holdoutSplit}>{holdout.splitDate} 에서 자름</Text>
                      ) : null}
                    </View>
                    <View style={mStyles.holdoutGrid}>
                      {[holdout.front, holdout.back].map((seg) => (
                        <View key={seg.label} style={mStyles.holdoutCell}>
                          <Text style={mStyles.holdoutCellLabel}>{seg.label} · {seg.tradeCount}건</Text>
                          {/* 거래 0건이면 승률은 0% 가 아니라 잴 수 없는 값이다(§178) */}
                          <Text
                            style={[
                              mStyles.holdoutCellValue,
                              { color: seg.winRatePct === null ? Colors.textMuted : Colors.textPrimary },
                            ]}
                          >
                            {seg.winRatePct === null ? '-' : `${seg.winRatePct}%`}
                          </Text>
                          <Text style={mStyles.holdoutCellSub}>
                            평균 {seg.avgReturnPct === null
                              ? '-'
                              : `${seg.avgReturnPct > 0 ? '+' : ''}${seg.avgReturnPct}%`}
                          </Text>
                          {/* 누적 — 승률·평균이 못 보여 주는 것을 보여 준다. 작게 여러 번 벌고
                              크게 한 번 잃으면 승률은 높은데 여기가 마이너스다(PC 와 같은 잣대). */}
                          <Text
                            style={[
                              mStyles.holdoutCellSub,
                              {
                                color:
                                  seg.cumReturnPct === null
                                    ? Colors.textPlaceholder
                                    : seg.cumReturnPct > 0
                                      ? Colors.profit
                                      : seg.cumReturnPct < 0
                                        ? Colors.loss
                                        : Colors.textSecondary,
                              },
                            ]}
                          >
                            누적 {seg.cumReturnPct === null
                              ? '-'
                              : `${seg.cumReturnPct > 0 ? '+' : ''}${seg.cumReturnPct.toFixed(2)}%`}
                          </Text>
                          {/* ★낙폭·샤프 — 이 두 칸은 백엔드가 자산곡선에서 잰 값이다★
                              승률·평균·누적이 못 보여 주는 것을 보여 준다. 뒤 구간에서
                              낙폭만 깊어지는 규칙은 승률·누적이 멀쩡해도 고객이 못 버틴다.
                              못 받은 회(구버전 백엔드·못 가른 회)에는 ★0픽셀★ 이다(§178).
                              PC 와 ★한 글자도 같은 꼴★ 이다(`HoldoutBlock`). */}
                          {seg.mddPct !== null || seg.sharpe !== null ? (
                            /* ★쌍마다 `<Text>` 하나 + flexWrap 행★ — 한 `<Text>` 안의 평문은
                               ⟪공백마다⟫ 접혀서 「샤프」 가 윗줄 끝에, 그 수가 아랫줄 머리에
                               앉았다(실측 `_mobholdout_measured.json` · 쌍갈라짐 64행).
                               이 꼴은 접히는 자리를 ★`·` 앞뒤로만★ 남긴다 —
                               PC `HoldoutBlock` 의 `whitespace-nowrap` 두 벌과 같은 것이다. */
                            <View style={mStyles.holdoutPairRow}>
                              <Text style={mStyles.holdoutPairText}>
                                낙폭 {seg.mddPct === null ? '-' : `-${seg.mddPct.toFixed(2)}%`}
                              </Text>
                              <Text style={mStyles.holdoutPairText}>{' · '}</Text>
                              <Text style={mStyles.holdoutPairText}>
                                샤프 {seg.sharpe === null ? '-' : seg.sharpe.toFixed(2)}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      ))}
                    </View>
                    {holdout.note ? (
                      <Text style={[mStyles.holdoutNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote, fontScale) }]}>{holdout.note}</Text>
                    ) : null}
                    {holdout.returnNote ? (
                      <Text style={[mStyles.holdoutNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote, fontScale) }]}>{holdout.returnNote}</Text>
                    ) : null}
                    {holdout.mddNote ? (
                      <Text style={[mStyles.holdoutNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote, fontScale) }]}>{holdout.mddNote}</Text>
                    ) : null}
                    {holdout.sharpeNote ? (
                      <Text style={[mStyles.holdoutNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutNote, fontScale) }]}>{holdout.sharpeNote}</Text>
                    ) : null}
                    <Text style={[mStyles.holdoutScope, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.holdoutScope, fontScale) }]}>{HOLDOUT_SCOPE_NOTE}</Text>
                  </View>
                ) : holdout.note ? (
                  <Text style={[mStyles.noTradeNote, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.noTradeNote, fontScale) }]}>{holdout.note}</Text>
                ) : null}

                {/* 기간 메타 */}
                {result.period && (
                  <Text style={mStyles.periodMeta}>
                    {marketAssetLabel(result.asset_class)} {result.symbol ?? ''} ·{' '}
                    {result.period.start ? String(result.period.start).slice(0, 10) : '-'} ~{' '}
                    {result.period.end ? String(result.period.end).slice(0, 10) : '-'} ·{' '}
                    {result.period.bars}봉 ({result.period.interval})
                    {sourceNote ? ` · ${sourceNote}` : ''}
                  </Text>
                )}

                {/* 최근 체결 */}
                <Text style={mStyles.tradesLabel}>
                  {backtestTradesTitle(recentTrades.length, result.asset_class)}
                </Text>
                {recentTrades.length === 0 ? (
                  <View style={mStyles.tradesEmpty}>
                    <Text style={[mStyles.centerText, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.centerText, fontScale) }]}>기간 내 체결된 거래가 없습니다.</Text>
                  </View>
                ) : (
                  <View style={mStyles.tradesBox}>
                    {recentTrades.map((t, i) => (
                      <View key={i} style={[mStyles.tradeRow, i > 0 && mStyles.tradeDivider]}>
                        <View style={{ flex: 1 }}>
                          <Text style={mStyles.tradeDates}>
                            {String(t.entry_date).slice(0, 10)} → {String(t.exit_date).slice(0, 10)}
                          </Text>
                          <Text style={mStyles.tradePrices}>
                            {backtestPriceText(t.entry_price, result.asset_class)}
                            {' → '}
                            {backtestPriceText(t.exit_price, result.asset_class)} · 보유 {t.holding_days}일
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={[mStyles.tradePnl, { color: pnlColor(t.pnl_pct) }]}>
                            {fmtPct(t.pnl_pct)}
                          </Text>
                          <Text style={mStyles.tradeReason}>{exitReasonLabel(t.exit_reason)}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </>
            )}

            {/* 고지 (상시) */}
            <Text style={[mStyles.notice, { lineHeight: scaledLineHeight(MARKETPLACE_DETAIL_LINE_HEIGHTS.previewNotice, fontScale) }]}>⚠️ {notice}</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function StatCell({ label, value, sub, color }: {
  label: string; value: string; sub?: string; color?: string;
}) {
  return (
    <View style={mStyles.statCell}>
      <Text style={mStyles.statLabel}>{label}</Text>
      <Text style={[mStyles.statValue, { color: color ?? Colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {sub ? <Text style={mStyles.statSub}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  headRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: Spacing.md },
  title: { color: Colors.textPrimary, fontSize: FontSize.xl, fontWeight: FontWeight.bold },
  metaText: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 3, marginBottom: Spacing.md },
  desc: { color: Colors.textSecondary, fontSize: FontSize.sm, marginBottom: Spacing.md },

  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
  },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    marginBottom: Spacing.md,
  },
  emptyPayload: { color: Colors.textMuted, fontSize: FontSize.xs, textAlign: 'center', paddingVertical: Spacing.md },

  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.borderDark },
  andTag: { color: Colors.primary, fontSize: FontSize.xxs, fontWeight: FontWeight.heavy },
  ruleText: { color: Colors.textSecondary, fontSize: FontSize.sm, flexShrink: 1 },

  kvBlock: { paddingVertical: 1 },
  kvRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7 },
  kvLabel: { width: 92, color: Colors.textMuted, fontSize: FontSize.xs },
  kvValue: { flex: 1, color: Colors.textPrimary, fontSize: FontSize.sm },
  // 값 아래 줄 — 라벨 폭(92)만큼 들여써서 값과 같은 세로선에서 시작한다.
  kvNote: { marginLeft: 92, marginBottom: 7, color: Colors.textMuted, fontSize: FontSize.xxs },

  ratingHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ratingSummary: { color: Colors.warning, fontSize: FontSize.xs, fontWeight: FontWeight.semibold, marginBottom: Spacing.md },
  starsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  // ★줄 높이는 여기 적지 않는다★ 글리프 잉크가 배율에서 잘린다 —
  // `scaledLineHeight(GLYPH_INK_LINE_HEIGHTS.marketplaceStar, fontScale)`.
  star: { fontSize: 26 },
  starActive: { color: Colors.warning },
  starIdle: { color: Colors.buttonNeutral },
  starDisabled: { color: Colors.borderDark },
  ratingHint: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: Spacing.sm },

  btRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  btInput: {
    flex: 1,
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
  },
  btBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  btBtnText: { color: Colors.primary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
  // 막힌 자산군 — 눌리지 않는다는 것이 눈에 보여야 고객이 계속 두드리지 않는다.
  btInputBlocked: { opacity: 0.45 },
  btBtnBlocked: { opacity: 0.4, borderColor: Colors.border },
  btBlockBox: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.errorBorder,
    backgroundColor: Colors.errorBg,
  },
  // 줄 높이는 StyleSheet 에 안 적는다 — `MARKETPLACE_DETAIL_LINE_HEIGHTS.btBlockText`(16) 한 벌.
  btBlockText: { color: Colors.error, fontSize: FontSize.xxs },
  // 주문 미전송 고지 — `dead`(빨강 ⛔)와 달리 담기·등록은 실제로 된다. 노랑으로 가른다.
  noOrderBox: {
    backgroundColor: Colors.warningBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.warningBorder,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginTop: Spacing.md,
  },
  // 줄 높이는 StyleSheet 에 안 적는다 — `MARKETPLACE_DETAIL_LINE_HEIGHTS.noOrderText`(17) 한 벌.
  noOrderText: { color: Colors.warning, fontSize: FontSize.xxs },
  btHint: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: Spacing.md },

  clonedCard: { borderColor: Colors.successBorder, backgroundColor: Colors.surface },
  clonedHint: {
    color: Colors.textSecondary,
    fontSize: FontSize.xxs,
    marginTop: Spacing.md,
    backgroundColor: Colors.warningBg,
    borderRadius: Radius.sm,
    padding: Spacing.md,
  },

  prefillBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs,
    marginTop: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.successBorder, backgroundColor: Colors.surfaceLight,
  },
  prefillBtnText: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  cloneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: Radius.md,
    marginTop: Spacing.xs,
  },
  cloneBtnText: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  cloneSub: { color: Colors.textMuted, fontSize: FontSize.xxs, textAlign: 'center', marginTop: Spacing.sm },

  noticeBox: {
    backgroundColor: Colors.warningBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.warningBorder,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginTop: Spacing.lg,
  },
  noticeText: { color: Colors.textSecondary, fontSize: FontSize.xxs },
});

const mStyles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: Colors.overlayScrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.background,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: Spacing.md,
    paddingBottom: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.borderDark,
  },
  title: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  subtitle: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },

  approxBox: {
    backgroundColor: Colors.warningBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.warningBorder,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: 4,
  },
  approxTitle: { color: Colors.warning, fontSize: FontSize.xxs, fontWeight: FontWeight.bold },
  approxText: { color: Colors.textSecondary, fontSize: FontSize.xxs },
  approxBold: { color: Colors.textPrimary, fontWeight: FontWeight.bold },
  centerBox: { alignItems: 'center', paddingVertical: Spacing.huge, gap: 8, paddingHorizontal: Spacing.xl },
  centerTitle: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
  centerText: { color: Colors.textMuted, fontSize: FontSize.xs, textAlign: 'center' },
  centerMeta: { color: Colors.textPlaceholder, fontSize: FontSize.xxs, textAlign: 'center' },
  // 「데이터 부족」 갈래의 거래소 한 줄 — 사유(`centerText`)보다 눈에 들어와야
  // 고객이 종목을 탓하지 않는다. PC 는 같은 자리를 `text-amber-300/80` 으로 쓴다.
  centerSourceNote: {
    color: Colors.warning,
    fontSize: FontSize.xxs,
    textAlign: 'center',
  },

  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statCell: {
    flexGrow: 1,
    flexBasis: '30%',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.base,
  },
  statLabel: { color: Colors.textMuted, fontSize: FontSize.xxs, marginBottom: 3 },
  statValue: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
  statSub: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },

  noTradeNote: {
    color: Colors.textPlaceholder,
    fontSize: FontSize.xxs,
    marginTop: Spacing.sm,
  },
  periodMeta: { color: Colors.textPlaceholder, fontSize: FontSize.xxs, marginTop: Spacing.md },

  holdoutBox: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    padding: Spacing.base,
    marginTop: Spacing.md,
    gap: 8,
  },
  holdoutHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  holdoutTitle: { color: Colors.textMuted, fontSize: FontSize.xxs, fontWeight: FontWeight.bold },
  holdoutSplit: { color: Colors.textPlaceholder, fontSize: FontSize.xxs },
  holdoutGrid: { flexDirection: 'row', gap: 8 },
  holdoutCell: {
    flex: 1,
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
  },
  holdoutCellLabel: { color: Colors.textPlaceholder, fontSize: FontSize.xxs },
  holdoutCellValue: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, marginTop: 2 },
  holdoutCellSub: { color: Colors.textPlaceholder, fontSize: FontSize.xxs, marginTop: 2 },
  // ★낙폭·샤프 두 쌍 — 쌍이 통째로 움직인다★ `holdoutCellSub` 에서 `marginTop` 만 행으로
  // 옮긴 꼴이라 ⟪접히지 않는 회⟫ 의 그림은 종전과 한 픽셀도 같다.
  holdoutPairRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 2 },
  holdoutPairText: { color: Colors.textPlaceholder, fontSize: FontSize.xxs },
  holdoutNote: { color: Colors.warning, fontSize: FontSize.xxs },
  holdoutScope: { color: Colors.textPlaceholder, fontSize: FontSize.xxs },

  tradesLabel: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
    marginTop: Spacing.lg,
    marginBottom: Spacing.sm,
  },
  tradesEmpty: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.xl,
    alignItems: 'center',
  },
  tradesBox: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.lg,
  },
  tradeRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.base, gap: 8 },
  tradeDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.borderDark },
  tradeDates: { color: Colors.textSecondary, fontSize: FontSize.xs },
  tradePrices: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },
  tradePnl: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  tradeReason: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },

  notice: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: Spacing.lg },
});
