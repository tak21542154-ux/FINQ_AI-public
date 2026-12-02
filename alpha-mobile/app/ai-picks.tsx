// AI 포착 종목 — 간편 등록 (D12 — 데스크톱 기능 모바일 이식)
//
// GET /api/ai/scan (실데이터 기술적 신호 스캐너, READ-ONLY) 로 후보를 받아
// 카드로 표시하고, [예] → 해당 종목을 예약매매(사전동의)로 간편 등록,
// [아니오] → 목록에서 제외(무시).
//
// ★ §178 정직: AI 포착 종목은 '기술적 신호 참고 후보'일 뿐 매수추천/투자자문/
//   수익보장/일임이 아니다. 실제 주문은 사용자가 [예] + 법적 동의 + 서명 후
//   ScheduledStrategy(사전동의) 로만 등록된다. 랜덤/가짜 데이터 없음.
// ★ 색: 매수/상승 = 빨강(profit), 매도/하락 = 파랑(loss). 절대 반전 금지.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Badge, EmptyState, Skeleton } from '@/src/ui';
import api, { type AiScanItem } from '../src/api/client';
import { useInstances } from '../src/store/instances';
import { apiErrorText } from '../src/lib/apiErrorText';
import { brokerLabel } from '../src/lib/brokerLabel';
import { kstDayTimeLabel } from '../src/lib/kstLabel';
import { useFocusEpoch } from '../src/hooks/useFocusEpoch';
import {
  scheduledConsentView,
  scheduledConsentFailNote,
} from '../src/lib/scheduledConsentGate';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { AI_PICKS_CONSENT_LINE_HEIGHTS } from '../src/lib/aiPicksConsentLineHeight';
import { AI_PICKS_LIST_LINE_HEIGHTS } from '../src/lib/aiPicksListLineHeight';
import { AI_PICKS_MODAL_LINE_HEIGHTS } from '../src/lib/aiPicksModalLineHeight';
import { AI_PICKS_VENUE_LINE_HEIGHTS } from '../src/lib/aiPicksVenueLineHeight';
import { AI_PICKS_CAP_NOTE_LINE_HEIGHTS } from '../src/lib/aiPicksCapNoteLineHeight';
// ★환경설정 「추천 종목수 제한」을 ⟪이 화면이⟫ 실제로 거는 한 벌★ 고객이 「시스템」 탭에서
// 숫자를 칠 수 있는 칸인데(`(tabs)/system.tsx:351`), 2026-10-08 폰 전수 grep 으로 세니
// 그 수를 **읽는 자리가 0곳**이라 「5」 를 적은 고객에게도 후보가 그대로 다 떴다.
// PC 는 앞 조각이 같은 잣대로 닫았고(`b6bfa5441`), 폰은 별 패키지라 잣대만 옮겼다.
import { aiPickLimitCap } from '../src/lib/aiPickLimitCap';
import { AI_PICKS_ORDER_LIMIT_LINE_HEIGHTS } from '../src/lib/aiPicksOrderLimitLineHeight';
/* ★이 창이 등록하는 금액이 ⟪내 등급에서 전송조차 되지 않는 수⟫ 인지 등록 «전»에 말한다★
   (조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵖᵏᵒʳᵈˡⁱᵐ`) 판정·문장은 폰 「전략 등록」 폼(`app/scheduled-new.tsx`)·
   PC 세 화면과 ★같은 한 벌★ 이다 — 같은 전략을 두 기기로 보는 고객이 다른 설명을
   받으면 상담이 갈라진다. 등록될 차수 세 수는 `aiPickRegisterPlan` 이 쥔다
   (제출 경로가 부르는 그 함수다 — 화면이 말한 계획과 등록되는 계획이 갈릴 수 없다). */
import {
  strategyOrderLimitNote,
  strategyDailyOrderLimitNote,
} from '../src/lib/strategyOrderLimitNote';
import { aiPickRegisterPlan } from '../src/lib/aiPickRegisterPlan';
/* ★한도를 통과해도 ⟪돈이 없으면⟫ 안 들어간다 — 그 사실을 등록 «전에» 말한다★
   (조각 `ᵈʳᵛ-ᵃⁱᵖᵏᶜᵃˢʰ` · 형제 `ᵈʳᵛ-ˢᵗʳᶜᵃˢʰᵖʰⁿ`(`52074eb3c`)·PC `strategyDepositNote`(`3eea2d9b4`))
   바로 위 두 줄은 ⟪라이선스 한도⟫ 이고 이 줄은 ⟪계좌의 돈⟫ 이다 — 한도가 넉넉한 유료
   고객도 매수가능 금액이 모자라면 조건이 맞은 순간 증권사가 되돌린다. 이 창에
   `deposit`·`balance`·`buyable` grep 이 ★0건★ 이었다(2026-10-16 에 셌다) — 폰 「전략
   등록」 폼은 같은 날 그 줄을 세웠고 ★이 창만 0곳★ 이었다. 엔진은 등록한 화면을 안 본다.
   ★판정·문장은 그 폼과 ⟪같은 한 벌⟫ 이다★ 사본을 만들지 않는다(두 화면이 같은 전략에
   다른 설명을 내면 상담이 갈라진다). 셈도 그 한 벌 안이다(`dcaPlannedTotal`). */
import { buyableState } from '../src/lib/buyableCash';
import { strategyCashNote } from '../src/lib/strategyCashNote';
/* ★이 창의 ‹진입 금액› 칸 앞문 — 폰 「전략 등록」 폼과 ⟪같은 한 벌⟫ 이다★
   (`src/lib/scheduledEntrySize.ts` · 근거는 그 파일 머리말) 종전 한 줄
   (`!entrySize || Number(entrySize) <= 0`)은 ⟪숫자로 안 읽히는 값⟫ 을 그냥 통과시켰다 —
   `Number('2..5')` 는 `NaN` 이고 `NaN <= 0` 은 false 다. 그 뒤 `JSON.stringify` 가 `NaN`
   을 `null` 로 실어 `ScheduledStrategyCreate.entry_size_value: float`(기본값 0개)에
   보내 ★422(파이단틱 영문)★ 가 되고, 고객은 그 영문을 「예약 등록 오류」 로 읽었다.
   폰 「전략 등록」 폼은 2026-10-03 에 이 한 벌로 같은 구멍을 닫았고 이 창만 0곳이었다. */
import { scheduledEntrySizeError } from '../src/lib/scheduledEntrySize';
/* ★환경설정 「AI 모드」의 「정지」를 ⟪이 화면이⟫ 실제로 멈추는 한 벌★
   (조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵐᵒᵈᵉ` · 2026-10-08) 종전에는 그 칸을 고를 길도 0곳이고 읽는 자리도
   0곳이라, 「정지」라고 적힌 칸이 ★아무것도 끄지 않았다★(실측 근거는 그 한 벌 머리말).
   PC 는 `4306bc1fe` 로 같은 잣대를 닫았고 폰은 별 패키지라 잣대만 옮겼다. */
import { aiModeHalt } from '../src/lib/aiModeHalt';
import { loadSystemSettings } from '../src/store/settings';
// ★AI 픽 진입은 «주문을 만드는» 화면이다★ 계좌 목록은 PC·폰이 같은
// `GET /api/instances` 한 벌이라, 백엔드에 붙을 어댑터가 없는 증권사로 만들어진
// 계좌도 그대로 섞여 온다(400 게이트 이전에 만들어진 행 — BACKLOG ㋐-3″).
// 그런 계좌로 예약매매를 등록하면 화면은 「등록됨」이라 말하는데 주문은 영영
// 안 나간다. 판정은 계좌 탭·홈과 **같은 한 벌**을 쓴다(사본을 만들지 않는다).
import {
  deadInstanceNotice,
  isDeadInstance,
  firstLiveInstance,
  DEAD_INSTANCE_MARK,
} from '../src/lib/deadInstanceNotice';
// ★AI 포착 간편등록도 «몇 시까지 주문을 낼지» 를 고르게 한다★ 이 화면은 국내주식
// 예약 전략을 `venue:'auto'` 로 **말없이** 만들어 왔다 — 엔진은 그 값으로 접수
// 시간대를 가르므로(`_kr_offhours_note`: auto/nxt 08:00~20:00 · krx 09:00~15:30)
// 고객은 15:30 에 장이 닫힌 뒤에도 20:00 까지 주문이 나가는 전략을 고른 적 없이
// 갖게 됐다. PC 의 같은 화면(`AIRecommendations.tsx`)과 폰 예약매매 등록 폼
// (`scheduled-new.tsx`)은 둘 다 이 칸을 세운다 — 이 화면만 안 세우고 있었다.
// 경고 판정은 그 폼과 **같은 한 벌**이다(사본을 만들지 않는다).
import { nxtVenueNote } from '../src/lib/nxtVenueNote';
import { aiPickSignalLabel } from '../src/lib/aiPickSignalLabel';
import { scheduledVenueFormChoices } from '../src/lib/scheduledVenue';

// AI 스캐너 asset('coin'|'stock') → 예약매매 asset_class
function toAssetClass(asset: AiScanItem['asset']): 'stock' | 'crypto' {
  return asset === 'coin' ? 'crypto' : 'stock';
}

export default function AiPicksScreen() {
  const { instances } = useInstances();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<AiScanItem[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string>('');
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  /* 환경설정 「추천 종목수 제한」(폰 저장소에만 있는 값). ★`null` 은 「제한 없음」이
     아니라 **아직 못 읽었다**★ — 그동안은 자르지도, 안내를 적지도 않는다(§178). */
  const [recommendLimit, setRecommendLimit] = useState<string | null>(null);
  /* 환경설정 「AI 모드」. ★`null` 은 「포착」이 아니라 **아직 못 읽었다**★ — 그동안은
     조회를 내지 않는다(내 버리면 「정지」인 고객에게 ⟪멈추기 전 한 번⟫ 이 나간다). */
  const [aiMode, setAiMode] = useState<string | null>(null);

  // 등록 모달 상태
  const [target, setTarget] = useState<AiScanItem | null>(null);
  const [instanceId, setInstanceId] = useState<number | null>(null);
  const [entrySize, setEntrySize] = useState('100000');
  /* ★내 등급의 종목당 주문 한도 — 등록 «전에» 읽는다(조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵖᵏᵒʳᵈˡⁱᵐ`)★
     `GET /api/account/license` 의 `limits.order_limits.per_stock` 한 칸이고
     ★읽기뿐이다★ — 저장되는 값 0글자 · 등록을 막지 않는다.
     `null` 은 「한도 없음」이 아니라 **모름**이다(그 칸은 2026-10-01 에 생겨 낡은
     백엔드는 주지 않는다) — 못 읽은 회에는 한 글자도 안 그린다(§178). */
  const [perStockLimit, setPerStockLimit] = useState<number | null>(null);
  /* ★두 번째 한도 — 「일일 매수 한도」와 ⟪오늘 이미 쓴 금액⟫ (조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊃′)★
     엔진은 종목당을 통과한 주문을 `used + amount > limits["daily"]` 로 ★한 번 더★
     센다(`_limit_blocks_buy`). 같은 응답(`limits.order_limits`)의 `daily`·`used_today`
     두 칸이고 ★읽기뿐이다★ — 저장되는 값 0글자 · 등록을 막지 않는다 · 새 요청 0건.
     ★`null` 은 0 이 아니다★ `used_today` 를 0 으로 바꿔 두면 화면이 «오늘 아무것도
     안 썼다» 는 거짓을 말한다 — 못 쟀으면 바닥 문장으로 물러난다(§178). */
  const [dailyLimit, setDailyLimit] = useState<number | null>(null);
  const [usedTodayKrw, setUsedTodayKrw] = useState<number | null>(null);
  /* ★이 계좌에 그 돈이 있는가 — 등록 «전에» 묻는다(조각 `ᵈʳᵛ-ᵃⁱᵖᵏᶜᵃˢʰ`)★
     위 두 한도는 ⟪라이선스⟫ 가 막는 자리이고, 이 넷은 ⟪돈⟫ 이 모자라는 자리다 —
     엔진은 예수금을 한 번도 안 본다(`scheduled_strategy_engine.py` 에 `예수금`·
     `주문가능금액`·`deposit` grep ⇒ 0건 · 근거는 `lib/strategyCashNote` 머리말 ⑴).
     ★읽기뿐이다★ `GET /api/instances/{id}/stock-balance` 는 READ-ONLY 이고
     (`instances.py:913`) 저장되는 값 0글자 · 등록을 막지 않는다 · 실패를 「돈이 없다」로
     바꿔 적지 않는다(§178) — 네 칸을 따로 쥐는 까닭이 그것이다(「아직 안 물었다」·
     「묻는 중」·「실패」·「받았다」가 폰 「주문」 매수 탭과 ★같은 네 갈래★ 다 ·
     `lib/buyableCash.buyableState`). 판정·문장은 폰 「전략 등록」 폼과 한 벌이다. */
  const [cashRaw, setCashRaw] = useState<unknown>(null);
  const [cashLoading, setCashLoading] = useState(false);
  const [cashLoaded, setCashLoaded] = useState(false);
  const [cashError, setCashError] = useState<unknown>(null);
  /* 거래소 라우팅 — 국내주식에만 의미가 있다. 기본값 `auto` 는 **이 화면이 여태
     말없이 보내 온 값 그대로**라, 칸을 건드리지 않은 고객의 전략은 한 글자도
     달라지지 않는다(`ScheduledStrategyCreate.venue` 기본값과도 같다). */
  const [venue, setVenue] = useState<'krx' | 'nxt' | 'auto'>('auto');
  /* `GET /api/venues` 의 넥스트레이드 회원 증권사 id 목록.
     ★`null` 은 「비회원」이 아니라 **아직 모른다**★ — 그동안은 한 글자도 안 그린다(§178). */
  const [nxtMembers, setNxtMembers] = useState<string[] | null>(null);
  /* 그 조회가 **실패로 끝났는가.** 「아직 오는 중」과 가르는 칸이다 — 둘 다
     `nxtMembers === null` 이라 안 가르면 실패한 회에도 화면이 침묵한다. */
  const [nxtMembersFailed, setNxtMembersFailed] = useState(false);
  const [consent, setConsent] = useState(false);
  const [signature, setSignature] = useState('');
  /* ★`''` 이 아니라 `null` 이 시작값이다★ 「아직 못 읽었다」와 「빈 문구」는 다른
     사실이다 — 판정은 `scheduledConsentGate` 한 벌(예약매매 등록과 같은 잣대). */
  const [consentText, setConsentText] = useState<string | null>(null);
  /* 조회 실패 사유. ★문서 칸에 넣지 않는다★ — 넣으면 못 읽은 사유가 문서인 척 그려진다. */
  const [consentError, setConsentError] = useState<string | null>(null);
  const [consentRetry, setConsentRetry] = useState(0);
  /* ★화면에 들어올 때마다 1 오른다★ 아직 못 읽은 동의 문구를 딱 한 번 다시 읽는다. */
  const focusEpoch = useFocusEpoch();
  const [submitting, setSubmitting] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

  const load = useCallback(async (force = false) => {
    try {
      const { data } = await api.getAiScan(force);
      if (!mountedRef.current) return;
      setItems(data.items ?? []);
      setGeneratedAt(data.generated_at ?? '');
      setError(null);
    } catch (e: any) {
      if (!mountedRef.current) return;
      setError(apiErrorText(e, 'AI 스캐너 데이터를 불러오지 못했습니다.'));
    } finally {
      if (mountedRef.current) { setLoading(false); setRefreshing(false); }
    }
  }, []);

  /* ★판정은 한 곳에서만 한다★ `aiMode` 가 `null`(아직 못 읽음)이면 `halted === false` 라
     ⟪멈춤 화면⟫ 은 안 그린다 — 대신 아래 효과가 ⟪조회를 아직 안 낸다⟫ 로 기다린다. */
  const halt = aiModeHalt(aiMode);

  /* ★「정지」면 `GET /api/ai/scan` 을 한 번도 안 부른다★ 감추기만 하면 「정지」가 거짓이다.
     ⑴ `aiMode === null` = 아직 저장소를 못 읽었다 ⟹ ★기다린다★ (`loadSystemSettings` 는
        reject 하지 않고 기본값을 돌려주므로 이 기다림은 반드시 끝난다 — 그 함수가
        try/catch 로 삼킨다).
     ⑵ 「정지」면 조회 0회 · 해골(skeleton)도 걷는다 — 올 것이 없는 자리에 기다림을
        그리면 ⟪조회가 느린 것⟫ 처럼 보인다.
     ⑶ 「포착」으로 되돌리면 `aiMode` 가 바뀌어 이 효과가 다시 돌고 ★바로 한 번 받는다★.
     ★같은 값으로 다시 읽어도 안 돈다★ 포커스마다 저장소를 다시 읽지만(아래 효과)
     값이 한 글자도 안 바뀌면 `useState` 가 리렌더를 안 하고 의존성도 그대로다. */
  useEffect(() => {
    if (aiMode === null) return;
    if (halt.halted) { setLoading(false); setRefreshing(false); return; }
    load();
  }, [load, aiMode, halt.halted]);

  /* ★제한값은 ⟪화면에 들어올 때마다⟫ 다시 읽는다★ 고객은 「시스템」 탭에서 그 수를
     고치고 이 화면으로 돌아온다 — 한 번만 읽으면 앱을 다시 켤 때까지 옛 수로 그린다.
     `focusEpoch` 는 이 화면이 포커스를 받을 때마다 1 오르는 그 한 벌이다(동의 문구와 같다).
     AsyncStorage 읽기뿐이라 서버 조회 0회다. 실패하면 `loadSystemSettings` 가 기본값을
     주고(그 함수가 try/catch 로 삼킨다) 기본값 `''` 는 ⟪제한 없음⟫ 이라 0픽셀이다. */
  useEffect(() => {
    let alive = true;
    loadSystemSettings().then((s) => {
      if (!alive || !mountedRef.current) return;
      setRecommendLimit(s.recommendLimit);
      /* ★같은 읽기 한 번으로 「AI 모드」도 가져온다★ 새 조회 0회 — 고객은 「시스템」 탭에서
         「정지」로 바꾸고 이 화면으로 돌아오므로 ⟪포커스마다⟫ 다시 읽어야 한다. */
      setAiMode(s.aiMode);
    });
    return () => { alive = false; };
  }, [focusEpoch]);

  /*
    동의 문구 로드 — ★한 번 실패하면 영영 못 읽던 것을 갈랐다★
    (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ · `app/scheduled-new.tsx` 와 같은 병)

    옛 코드는 `load` 와 한 효과에 묶여 있어 실패하면 사유를 `consentText` 에 넣었고,
    체크박스는 그 문구를 한 번도 안 봤다 — **한 글자도 못 본 문서에 서명**이 되고
    그 기록이 감사 로그로 영속됐다. 이 엔드포인트는 인증도 파라미터도 없는 서버
    상수 반환이라 실패는 망 장애·콜드스타트뿐인데, 탭은 언마운트되지 않으므로
    다른 탭에 갔다 와도 그 한 줄 그대로였다.
    ★폴링이 아니다★ 성공하면 다시 안 읽는다.
  */
  useEffect(() => {
    if (consentText !== null) return;
    let alive = true;
    api.getScheduledConsentText()
      .then((r) => {
        if (!alive) return;
        setConsentText(r.data?.text ?? '');
        setConsentError(null);
      })
      .catch((e: any) => {
        if (!alive) return;
        setConsentError(scheduledConsentFailNote(e));
      });
    return () => { alive = false; };
  }, [consentText, consentRetry, focusEpoch]);

  /* 넥스트레이드 회원 증권사 목록을 **한 번** 받는다. 폼(`scheduled-new.tsx`)과
     같은 꼴이다 — 국내주식 모달이 열린 회에만 부르고, 이미 받았으면 안 부른다.
     실패는 **버리지 않는다**: 「아직 오는 중」과 구별해야 아래 경고가 「확인하지
     못했습니다」라고 말할 수 있다. 회원인지 아닌지를 「없다」로 바꿔 적지는 않는다(§178). */
  useEffect(() => {
    if (!target || toAssetClass(target.asset) !== 'stock' || nxtMembers !== null) return;
    let alive = true;
    api.getVenues()
      .then((r) => {
        if (!alive) return;
        setNxtMembers(r.data.nxt_member_brokers ?? []);
        setNxtMembersFailed(false);
      })
      .catch(() => { if (alive) setNxtMembersFailed(true); });
    return () => { alive = false; };
  }, [target, nxtMembers]);

  /* ★내 등급의 종목당 주문 한도를 한 번 받아 둔다(조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵖᵏᵒʳᵈˡⁱᵐ`)★
     위 넥스트레이드 조회와 ★같은 꼴★ 이다 — 등록 모달이 열린 회에만 부르고, 이미
     받았으면 안 부른다(이 화면은 목록만 보고 닫는 고객이 많다 — 조회를 상시로
     얹지 않는다). ★실패해도 등록을 막지 않고, 실패를 「한도 없음」으로 바꿔 적지도
     않는다★ 못 읽은 회에는 한 글자도 안 그린다 — 그게 종전 화면이다(§178). */
  useEffect(() => {
    if (!target || perStockLimit !== null) return;
    let alive = true;
    api.getMyLicense()
      .then((r) => {
        if (!alive) return;
        setPerStockLimit(r.data?.limits?.order_limits?.per_stock ?? null);
        /* ★같은 응답에서 함께 읽는다★ 새 요청 0건 — 두 줄이 서로 다른 회차의 한도로
           셈하면 한 화면이 제 안에서 어긋난다(조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊃′). */
        setDailyLimit(r.data?.limits?.order_limits?.daily ?? null);
        setUsedTodayKrw(r.data?.limits?.order_limits?.used_today ?? null);
      })
      .catch(() => {
        if (!alive) return;
        setPerStockLimit(null);
        /* ★실패를 0 으로 바꿔 적지 않는다★ 앞선 값이 남지 않게 되돌린다. */
        setDailyLimit(null);
        setUsedTodayKrw(null);
      });
    return () => { alive = false; };
  }, [target, perStockLimit]);

  /* ★이 전략이 붙는 ⟪그 계좌⟫ 의 매수가능 금액을 한 번 묻는다(조각 `ᵈʳᵛ-ᵃⁱᵖᵏᶜᵃˢʰ`)★
     ★국내주식 계좌를 고른 동안에만★ 두드린다 — 이 라우트의 현금은 국내주식 broker 의
     원화이고, 코인 계좌는 서버가 `use_crypto_balance` 사유로 금액을 안 준다(이 창은
     코인 후보도 등록하므로 그 회에는 조회 0건 · 화면도 0픽셀이다).
     ★계좌를 바꾸면 다시 묻는다★ `instanceId` 가 키다 — 그래야 ⟪앞 계좌의 돈⟫ 으로
     이 계좌 전략을 판정하는 일이 없다. PC 짝이 계좌번호를 맞춰 보는 그 일을, 이
     라우트는 ⟪인스턴스 단위⟫ 라 조회 자체가 대신한다.
     ★상시 조회를 얹지 않았다★ 등록 모달이 열린 회에만 부른다(`target` 이 키다) —
     이 화면은 목록만 보고 닫는 고객이 많다(위 라이선스 조회와 같은 규율).
     ★실패해도 등록을 막지 않고, 실패를 「돈이 없다」로 바꿔 적지도 않는다★
     사유는 손에 쥐고(`cashError`) 판정은 `strategyCashNote` 가 침묵으로 받는다. */
  useEffect(() => {
    const picked = instances.find((i) => i.id === instanceId);
    if (!target || instanceId == null || (picked?.asset_class ?? 'stock') !== 'stock') {
      // ★앞 계좌의 수를 남겨 두지 않는다★ 남으면 다른 계좌 전략에 그 돈을 갖다 댄다.
      setCashRaw(null);
      setCashLoaded(false);
      setCashError(null);
      setCashLoading(false);
      return;
    }
    let alive = true;
    setCashLoading(true);
    setCashError(null);
    api.getInstanceStockBalance(instanceId)
      .then((res) => {
        if (!alive) return;
        setCashRaw(res.data);
        setCashLoaded(true);
      })
      .catch((e) => {
        if (!alive) return;
        setCashRaw(null);
        setCashLoaded(false);
        setCashError(e);
      })
      .finally(() => {
        if (!alive) return;
        setCashLoading(false);
      });
    return () => { alive = false; };
  }, [target, instanceId, instances]);

  /* 동의 칸이 그릴 것·받아도 되는지. ★화면에 판정을 두지 않는다★ */
  const consentView = scheduledConsentView({ text: consentText, loadError: consentError });

  /* ★큰글씨에서 동의 문서가 줄끼리 붙지 않게 줄 높이도 배율만큼 키운다★
     RN 은 `fontSize` 만 배율로 곱하고 `lineHeight` 는 그대로 둔다 — 그래서 이 문서는
     145% 에서 8줄이 비 1.003 으로 붙는다. 수는 `aiPicksConsentLineHeight` 한 곳에 있다. */
  const { fontScale } = useWindowDimensions();
  const consentTextLH = { lineHeight: scaledLineHeight(AI_PICKS_CONSENT_LINE_HEIGHTS.consentText, fontScale) };
  const consentFailTextLH = { lineHeight: scaledLineHeight(AI_PICKS_CONSENT_LINE_HEIGHTS.consentFailText, fontScale) };
  /* ★★「동의 문구 로딩 중...」도 같이 키운다 — 여태 «한 줄뿐이라 0픽셀» 이라며 뺐다★★
     그 잣대가 틀렸다(`f0fc316e6` · 되쟀다 `_measure_cnspend.cjs`) :: 한 줄뿐이어도 lh 가
     자연 줄상자(fs 11 → `16·19·21·24`)보다 좁으면 **보이는 그 한 줄이 위아래로 깎인다**.
     맨 값 16 은 115% **−3px** · 130% −5 · 145% **−8px** 였다. 문서가 아직 안 온 회에
     문서 칸에 서는 **유일한 글**이라, 깎이면 고객은 빈 상자를 보고 [동의] 가 왜 안
     눌리는지 모른 채 모달을 닫는다. 고친 뒤에도 115%·145% 에 −1px 이 남는다(§178 —
     밑수 1.4545 는 `Math.round` 의 내림을 못 채운다). */
  const consentPendingLH = { lineHeight: scaledLineHeight(AI_PICKS_CONSENT_LINE_HEIGHTS.consentPending, fontScale) };
  /* ★모달을 열기 전에 읽는 셋도 같이 키운다★ 맨 위 상시 고지(3~4줄) · 카드마다 서는
     근거 한 줄(2~3줄) · 스캐너에 못 닿은 회의 사유(2~3줄). 셋 다 «여러 줄이 되는 회»가
     아니라 **모든 배율에서 여러 줄**이다. 수는 `aiPicksListLineHeight` 한 곳에 있다. */
  const legalTextLH = { lineHeight: scaledLineHeight(AI_PICKS_LIST_LINE_HEIGHTS.legalText, fontScale) };
  const reasonTextLH = { lineHeight: scaledLineHeight(AI_PICKS_LIST_LINE_HEIGHTS.reasonText, fontScale) };
  const errorDescLH = { lineHeight: scaledLineHeight(AI_PICKS_LIST_LINE_HEIGHTS.errorDesc, fontScale) };
  /* ★모달을 열고 동의 칸에 닿기 «전»에 읽는 셋도 같이 키운다★ 시트를 열면 무조건 서는
     고지(2~3줄) · 주문을 걸 계좌가 없거나 전부 미연동일 때의 사유(2~5줄) · 「이 조건으로
     내 돈이 나간다」를 확인하는 요약 줄(2줄). 셋 다 **모든 배율에서 여러 줄**이고 폭도
     320/336/320 으로 갈린다. 수는 `aiPicksModalLineHeight` 한 곳에 있다. */
  const modalLegalLH = { lineHeight: scaledLineHeight(AI_PICKS_MODAL_LINE_HEIGHTS.modalLegal, fontScale) };
  const modalWarnLH = { lineHeight: scaledLineHeight(AI_PICKS_MODAL_LINE_HEIGHTS.modalWarn, fontScale) };
  const modalSugTextLH = { lineHeight: scaledLineHeight(AI_PICKS_MODAL_LINE_HEIGHTS.modalSugText, fontScale) };
  /* ★거래소 칸 아래 판정 줄 둘도 같이 키운다★ 국내주식 카드에서 [거래소] 를 고르면
     서는 줄이다 — 옅은 한 줄(회원 목록에 있다 · 115% 이상에서 2줄)과 붉은 경고 상자
     (「15:30 이후 거절 · 3회 연속이면 전략이 자동 정지되고 다시 켜지지 않는다」 ·
     100% 에도 5~7줄, 145% 면 7~10줄). 이 파일에서 **환산비가 가장 낮은 둘**(1.003)이라
     큰글씨 고객 화면에서 가장 심하게 붙는다. 수는 `aiPicksVenueLineHeight` 한 곳에 있다. */
  const venueOkLH = { lineHeight: scaledLineHeight(AI_PICKS_VENUE_LINE_HEIGHTS.venueOk, fontScale) };
  const venueBadTextLH = { lineHeight: scaledLineHeight(AI_PICKS_VENUE_LINE_HEIGHTS.venueBadText, fontScale) };
  /* ★제한 안내 줄도 같이 키운다★ 카드 밖 전폭(336px · fs 12)에 서는 한 문장이고
     어느 갈래든 60자를 넘어 모든 배율에서 여러 줄이다. 수는 `aiPicksCapNoteLineHeight` 한 곳. */
  const capNoteLH = { lineHeight: scaledLineHeight(AI_PICKS_CAP_NOTE_LINE_HEIGHTS.capNote, fontScale) };

  /* ★「정지」면 당겨 새로고침도 조회를 안 낸다★ 멈춤 화면에서도 `RefreshControl` 은
     살아 있어서, 막지 않으면 고객이 당길 때마다 `/api/ai/scan` 이 나간다. */
  const onRefresh = () => {
    if (aiModeHalt(aiMode).halted) return;
    setRefreshing(true);
    load(true);
  };

  // [아니오] — 로컬 무시
  const onReject = (code: string) => {
    setDismissed((prev) => {
      const next = new Set(prev);
      next.add(code);
      return next;
    });
  };

  // [예] — 등록 모달 오픈. 자산군 일치 인스턴스 기본 선택.
  const onAccept = (item: AiScanItem) => {
    const ac = toAssetClass(item.asset);
    const match = instances.filter((i) => (i.asset_class ?? 'stock') === ac);
    setTarget(item);
    // ★죽은 계좌를 기본값으로 세우지 않는다★ 예전엔 `match[0]` 이라, 자산군 첫
    // 계좌가 IBKR·유안타·NXT 면 고객이 계좌 칸을 건드리지 않고 [등록] 을 눌러
    // 영영 안 나가는 주문을 만들었다. 살아 있는 것이 없으면 null 이고, 아래
    // 모달이 그 사유를 적는다.
    setInstanceId(firstLiveInstance(match)?.id ?? null);
    setEntrySize(ac === 'stock' ? '100000' : '100000');
    setVenue('auto');
    setConsent(false);
    setSignature('');
  };

  const closeModal = () => { if (!submitting) setTarget(null); };

  const submitRegister = async () => {
    if (!target) return;
    const ac = toAssetClass(target.asset);
    if (!instanceId) {
      Alert.alert('인스턴스 선택', `${ac === 'crypto' ? '코인' : '주식'} 자산군 인스턴스를 선택하세요.`);
      return;
    }
    // ★마지막 문★ 위 목록이 이미 막지만, 고른 뒤에 계좌 목록이 갱신될 수 있다
    // (`useInstances` 는 폴링한다). 주문을 만들기 직전에 한 번 더 본다.
    const deadPick = deadInstanceNotice(instances.find((i) => i.id === instanceId));
    if (deadPick) {
      Alert.alert(`${deadPick.mark} 이 계좌로는 주문이 나가지 않습니다`, deadPick.text);
      return;
    }
    /* ★등록은 되지만 ⟪한 주도 못 사는⟫ ‹진입 금액›★ 을 누르기 전에 막는다 — 폰
       「전략 등록」 폼과 ★같은 한 벌★ 이다(`scheduledEntrySizeError`).
       ★이 창은 늘 금액 단위(`'krw'`)다★ `submitRegister` 가 코인(업비트 KRW)·국내주식
       모두 `entry_size_type: 'krw'` 로만 등록한다 — 지어낸 단위가 아니라 바로 아래
       요청 본문이 싣는 그 값이다. ★분할 매수 횟수는 안 넘긴다★ 이 창은 그 칸을
       0개 싣는다(`split_buy_count` grep 0건) ⇒ 한 벌의 기본값 1 이 그 회의 참이다.
       ⟹ 코인 자산군은 그 한 벌이 ⟪거래소 최소 주문금액 5,000원⟫ 까지 함께 본다 —
       서버 등록 라우트에는 그 그물이 ★0줄★ 이라(`grep min_order_amount` 0건) 종전에는
       3,000원짜리가 「감시중」 으로 서서 ⟪조건이 맞는 회마다 거부⟫ 당했다. */
    const sizeErr = scheduledEntrySizeError('krw', entrySize, ac);
    if (sizeErr) {
      // 빈칸·0·숫자 아님은 ★종전 그 제목·그 문장 그대로★(0글자 바뀜) — 새 말을 만들지 않는다.
      if (sizeErr === '사이즈 입력') Alert.alert('금액 확인', '진입 금액을 올바르게 입력하세요.');
      else Alert.alert('금액 확인', sizeErr);
      return;
    }
    if (!consent) {
      Alert.alert('법적 동의 필요', '사전 동의 체크박스를 확인하세요.');
      return;
    }
    if (!signature || signature.trim().length < 2) {
      Alert.alert('서명 누락', '서명(이름)을 입력하세요.');
      return;
    }

    const sug = target.suggested;
    const plan = aiPickRegisterPlan(sug);
    setSubmitting(true);
    try {
      await api.createScheduled({
        instance_id: instanceId,
        asset_class: ac,
        symbol: target.code,
        symbol_name: target.name,
        // ★고객이 고른 값을 그대로 보낸다★ 종전에는 `'auto'` 고정이라, 화면에
        // 없는 값이 조용히 등록됐다. 국내주식이 아니면 엔진이 이 값을 안 본다.
        venue: ac === 'stock' ? venue : undefined,
        // 간편 등록: 시장가 즉시 진입. 청산 조건은 실지표 파생 제안값 사용.
        entry_condition_type: 'market',
        entry_value: 0,
        entry_size_type: 'krw', // coin(업비트 KRW) · stock 모두 원화 금액
        entry_size_value: Number(entrySize),
        take_profit_pct: sug?.take_profit_pct ?? 3.0,
        stop_loss_pct: sug?.stop_loss_pct ?? 3.0,
        use_market_exit: true,
        // 제안된 차수 물타기(DCA) — tiers>1 일 때만.
        // ★세 수는 `aiPickRegisterPlan` 한 벌이 쥔다★ 종전에는 이 자리에만 삼항이
        // 있어 화면이 같은 식을 한 번 더 적어야 했다 — 그러면 ⟪창이 말한 계획⟫ 과
        // ⟪등록되는 계획⟫ 이 조용히 갈라진다. 식은 한 글자도 안 바꿨다(§178).
        dca_max_tiers: plan.tiers,
        dca_drop_pct: plan.dropPct,
        dca_multiplier: plan.multiplier,
        expires_in_days: 5,
        consent_accepted: true,
        consent_signature: signature.trim(),
        note: `AI 포착 간편등록 (score ${target.score.toFixed(2)}, ${target.action})`,
      });
      const code = target.code;
      setTarget(null);
      setDismissed((prev) => { const n = new Set(prev); n.add(code); return n; });
      Alert.alert('등록 완료', '예약 매매로 등록되었습니다.\n조건 도달 시 사전동의 범위 내에서 실행됩니다.');
    } catch (e: any) {
      // 예약 매매는 조건 도달 시 실제로 체결된다 — 타임아웃 갈래를 '실패' 라고
      // 단정하면 이미 등록된 예약을 없는 것으로 읽게 만든다(§178).
      Alert.alert('예약 등록 오류', apiErrorText(e, '예약 매매 등록이 끝나지 않았습니다. 예약 매매 목록을 확인한 뒤 다시 시도해 주세요.'));
    } finally {
      setSubmitting(false);
    }
  };

  const visible = items.filter((i) => !dismissed.has(i.code));
  /* ★여기서 실제로 자른다★ 무시([아니오])까지 끝난 뒤의 수를 기준으로 센다 — 고객이
     무시한 카드가 한도를 먹으면 「5개」 를 적었는데 3장만 보이는 일이 생긴다.
     ★비우지 않는다★ `cap <= 0` 은 자르지 않고(0장 화면을 만들지 않는다),
     못 읽은 회(`null`)도 종전 그대로다. 빠진 장수는 `note` 가 말한다. */
  const limit = aiPickLimitCap(recommendLimit, visible.length);
  const shown = limit.cap === null ? visible : visible.slice(0, limit.cap);
  const modalAssetClass = target ? toAssetClass(target.asset) : 'stock';
  const matchInstances = target
    ? instances.filter((i) => (i.asset_class ?? 'stock') === modalAssetClass)
    : [];
  // 이 중 실제로 주문이 나갈 수 있는 것. 죽은 계좌는 목록에서 **빼지 않고** ⛔ 로
  // 그린다 — 빼 버리면 고객은 "내가 만든 그 계좌가 왜 없지" 를 묻게 된다.
  const liveMatchInstances = matchInstances.filter((i) => !isDeadInstance(i));

  /* ★이 간편등록이 ⟪실계좌에서 한 주도 못 사는 금액⟫ 인가 — 등록 «전»에 말한다★
     (조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵖᵏᵒʳᵈˡⁱᵐ`) 엔진은 실계좌 전략 주문마다 라이선스 종목당 주문
     한도로 막는데(`scheduled_strategy_engine._limit_blocks_buy` → 보내지 않고
     「종목당 주문 한도 초과 (X원 > Y원)」), 이 창은 그 수를 ★한 글자도★ 안 적어
     체험판 고객이 100만원짜리를 그냥 등록했다 — 사유를 읽는 자리는 막힌 **뒤**
     카드의 점검 한 줄뿐이었다. 폰 「전략 등록」 폼은 같은 날 그 줄을 세웠다.
     ★판정은 «고른 계좌» 로 한다★ 활성 계좌로 하면 고객이 안 고른 계좌로 말한다.
     ★1회 투입 단위는 늘 `'krw'` 다★ 이 창은 코인(업비트 KRW)·국내주식 모두 원화
     금액으로만 등록한다(`submitRegister` 의 `entry_size_type`) — 지어낸 값이 아니라
     이 경로가 실제로 싣는 그 값이다. */
  const registerPlan = aiPickRegisterPlan(target?.suggested);
  /* ★두 줄이 ⟪같은 입력 객체⟫ 를 본다★ 갈라지면 한 화면이 서로 다른 계획으로 셈한다 —
     폰 「전략 등록」 폼(`app/scheduled-new.tsx`)·PC `StrategyForm.tsx` 와 같은 규율이다. */
  const limitNoteInput = {
    perTierAmount: Number(entrySize),
    dcaEnabled: registerPlan.dcaEnabled,
    tiers: registerPlan.tiers,
    multiplier: registerPlan.multiplier,
    dropPct: registerPlan.dropPct,
    entrySizeType: 'krw',
    perStockLimit,
    dailyLimit,
    usedTodayKrw,
    isMock: matchInstances.find((i) => i.id === instanceId)?.is_mock ?? null,
  };
  const orderLimitNote = strategyOrderLimitNote(limitNoteInput);
  /* ★종목당을 통과한 차수를 엔진이 한 번 더 센다 — 그 두 번째 한도 (조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊃′)★
     이 창은 ⟪고객이 금액을 치는 폼이 아니다⟫ — 기본 10만원과 서버 제안(차수·배수)으로
     스스로 금액을 정해 등록한다. 그래서 「차수별로는 종목당을 한 번도 안 넘으면서 같은
     날 누계로는 넘는」 회를 고객이 만든 적도 없이 받는다(제안 3차 ×2 · 1회 투입 30만이면
     차수는 30·60·120만이라 60만부터 종목당에 걸리지만, 체험판 1회 투입 40만·배수 1·
     3차수는 종목당을 한 번도 안 넘고 누계 120만으로 3차가 전송되지 않는다).
     PC 의 같은 두 창은 2026-10-09 에 이 줄을 세웠고(`c952b85cb`) 이 창만 0곳이었다 —
     엔진은 등록한 기기를 안 본다. */
  const dailyOrderLimitNote = strategyDailyOrderLimitNote(limitNoteInput);

  /* ★한도 두 줄을 통과해도 ⟪계좌에 그 돈이 없으면⟫ 안 들어간다(조각 `ᵈʳᵛ-ᵃⁱᵖᵏᶜᵃˢʰ`)★
     ★판정은 `lib/strategyCashNote` 한 벌이 쥔다★ 침묵 여덟 갈래(안 물음·묻는 중·실패·
     서버가 금액 못 냄·칸 이름 미확인·국내주식 아님·금액 아닌 입력·넘치지 않음)와 셈
     (`dcaPlannedTotal`·`dcaTiersUnderCap`)이 전부 그 파일이다 — 이 화면에 `if` 0건.
     ★⟪같은 수⟫ 를 폰 「주문」 매수 탭과 한 벌로 읽는다★ `buyableState` 는 그 탭이 쓰는
     그 함수고, 「매수가능」이라 부를 수 있는 회만 이 줄이 선다(옛 키움 브리지의 계좌
     총액을 예수금이라 부르지 않는다 · §178).
     ★차수 세 수는 위 두 줄과 ⟪같은 객체⟫ 다★ `limitNoteInput` 을 그대로 읽는다 —
     따로 적으면 한 화면이 서로 다른 계획으로 셈한다(그 객체가 제출 경로와 같은
     `aiPickRegisterPlan` 의 값이다).
     ★판정은 «고른 계좌의 원값» 으로 한다★ `instances` 의 `asset_class` 를 그대로 넘겨
     국내주식이 아닌 계좌에 원화 현금을 갖다 대지 않는다(폰 등록 폼과 같은 이유). */
  const cashShortNote = strategyCashNote({
    entrySizeType: limitNoteInput.entrySizeType,
    entrySizeValue: limitNoteInput.perTierAmount,
    tiers: limitNoteInput.tiers,
    multiplier: limitNoteInput.multiplier,
    dropPct: limitNoteInput.dropPct,
    assetClass: instances.find((i) => i.id === instanceId)?.asset_class ?? null,
    cash: buyableState({
      loading: cashLoading,
      loaded: cashLoaded,
      error: cashError,
      raw: cashRaw,
      instanceId,
    }),
  });
  /* 그 줄도 큰글씨 배율만큼 줄 높이를 키운다 — 모든 배율에서 여러 줄인 문장이다.
     수는 `aiPicksOrderLimitLineHeight` 한 곳에 있다. */
  const orderLimitLH = {
    lineHeight: scaledLineHeight(AI_PICKS_ORDER_LIMIT_LINE_HEIGHTS.orderLimitNote, fontScale),
  };

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{ title: 'AI 포착 종목', headerStyle: { backgroundColor: Colors.background } }}
      />

      {/* §178 법적 고지 배너 (항상 노출) */}
      <View style={styles.legalBanner}>
        <Ionicons name="information-circle" size={16} color={Colors.warning} />
        <Text style={[styles.legalText, legalTextLH]}>
          AI 포착 종목은 기술적 신호 기반 참고 후보이며 매수 추천이 아닙니다.
          투자 자문·수익 보장·일임이 아니며, 투자 판단과 책임은 본인에게 있습니다.
        </Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 60 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
        }
      >
        {halt.halted ? (
          /* ★비우고 입을 닫지 않는다★ 빈 자리만 남기면 「후보가 없다」·「스캐너가 죽었다」와
             구별되지 않아 고객이 멀쩡한 전략을 껐다 켰다 한다(§178).
             ★꼴은 바로 아래 ⟪스캐너 연결 안 됨⟫ 갈래와 같은 상자다★ — 새 생김새 0개 ·
             다만 [다시 시도] 는 ★안 그린다★(고칠 자리가 이 화면이 아니라 「시스템」 탭이다).
             ★멈추지 않는 것도 적는다★ `hint` 가 「등록된 전략은 그대로 돕니다」를 싣는다. */
          <View style={[styles.card, styles.errorCard]}>
            <View style={styles.rowCenter}>
              <Ionicons name="pause-circle-outline" size={20} color={Colors.warning} />
              <Text style={styles.errorTitle}>AI 포착을 멈췄습니다</Text>
            </View>
            <Text style={[styles.errorDesc, errorDescLH]}>{halt.note}</Text>
            <Text style={[styles.errorDesc, errorDescLH]}>{halt.hint}</Text>
          </View>
        ) : loading ? (
          [0, 1, 2].map((i) => (
            <View key={i} style={styles.card}>
              <Skeleton width="55%" height={16} />
              <Skeleton width="80%" height={12} style={{ marginTop: Spacing.md }} />
              <Skeleton width="100%" height={40} radius={Radius.sm} style={{ marginTop: Spacing.lg }} />
            </View>
          ))
        ) : error ? (
          <View style={[styles.card, styles.errorCard]}>
            <View style={styles.rowCenter}>
              <Ionicons name="cloud-offline-outline" size={20} color={Colors.warning} />
              <Text style={styles.errorTitle}>스캐너 연결 안 됨</Text>
            </View>
            <Text style={[styles.errorDesc, errorDescLH]}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => { setLoading(true); load(true); }}>
              <Text style={styles.retryText}>다시 시도</Text>
            </TouchableOpacity>
          </View>
        ) : visible.length === 0 ? (
          <EmptyState
            icon="sparkles-outline"
            title={items.length === 0 ? '포착된 종목이 없습니다' : '모두 확인했습니다'}
            description={
              items.length === 0
                ? '현재 기술적 신호 조건을 만족하는 종목이 없습니다. 잠시 후 새로고침하세요.'
                : '남은 포착 종목이 없습니다. 새로고침하면 다시 스캔합니다.'
            }
          />
        ) : (
          <>
            {/* ★KST 로 못 박는다★ 종전에는 서버 문자열을 그대로 잘라(`slice(0, 16)`)
                찍어서 시간대 꼬리표조차 없었고, 값 자체도 서버 시간대였다.
                ★§178★ 못 읽으면 줄을 아예 안 그린다 — 시각을 지어내지 않는다. */}
            {kstDayTimeLabel(generatedAt) ? (
              <Text style={styles.metaText}>
                스캔 시각 {kstDayTimeLabel(generatedAt)} · {shown.length}종목
              </Text>
            ) : null}

            {/* ★몇 장이 왜 빠졌는지 ⟪카드 위⟫ 에 적는다★ 카드 뒤에 적으면 잘린 줄을
                읽으려고 끝까지 내려야 한다. `note` 가 `null` 이면 0픽셀이다(§178). */}
            {limit.note ? (
              <Text style={[styles.capNote, capNoteLH]}>{limit.note}</Text>
            ) : null}

            {shown.map((item) => {
              const isBuy = item.action === 'BUY';
              const ac = toAssetClass(item.asset);
              const signalLabel = aiPickSignalLabel(item.score);
              return (
                <View key={item.code} style={styles.card}>
                  <View style={styles.cardHead}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.rowCenter}>
                        <Text style={styles.stockName} numberOfLines={1}>{item.name}</Text>
                        <Badge
                          label={ac === 'crypto' ? '코인' : '주식'}
                          tone="neutral"
                          size="sm"
                        />
                      </View>
                      <Text style={styles.stockCode}>{item.code}</Text>
                    </View>
                    <View style={styles.headRight}>
                      {/* BUY = 매수 = 빨강(profit), WATCH = 관망 = 중립 */}
                      <Badge
                        label={isBuy ? '매수신호' : '관망'}
                        tone={isBuy ? 'brand' : 'neutral'}
                        size="sm"
                      />
                      {signalLabel ? (
                        <Text style={styles.scoreText}>
                          신호 <Text style={[styles.scoreValue, { color: isBuy ? Colors.profit : Colors.neutral }]}>
                            {Math.round(item.score * 100)}
                          </Text>
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  <Text style={[styles.reasonText, reasonTextLH]}>{item.reason}</Text>

                  {item.suggested && (
                    <View style={styles.sugRow}>
                      <View style={styles.sugChip}>
                        <Text style={styles.sugLabel}>목표</Text>
                        <Text style={[styles.sugVal, { color: Colors.profit }]}>
                          +{item.suggested.take_profit_pct}%
                        </Text>
                      </View>
                      <View style={styles.sugChip}>
                        <Text style={styles.sugLabel}>손절</Text>
                        <Text style={[styles.sugVal, { color: Colors.loss }]}>
                          -{item.suggested.stop_loss_pct}%
                        </Text>
                      </View>
                      {item.suggested.tiers > 1 && (
                        <View style={styles.sugChip}>
                          <Text style={styles.sugLabel}>물타기</Text>
                          <Text style={styles.sugVal}>{item.suggested.tiers}차</Text>
                        </View>
                      )}
                    </View>
                  )}

                  {/* [예/아니오] */}
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={[styles.actBtn, styles.actNo]}
                      onPress={() => onReject(item.code)}
                    >
                      <Ionicons name="close" size={16} color={Colors.textSecondary} />
                      <Text style={styles.actNoText}>아니오</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actBtn, styles.actYes]}
                      onPress={() => onAccept(item)}
                    >
                      <Ionicons name="checkmark" size={16} color={Colors.textPrimary} />
                      <Text style={styles.actYesText}>예 · 예약 등록</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </>
        )}
      </ScrollView>

      {/* 간편 등록 모달 */}
      <Modal visible={target !== null} transparent animationType="slide" onRequestClose={closeModal}>
        <View style={styles.modalScrim}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>예약 매매 간편 등록</Text>
              <TouchableOpacity
                onPress={closeModal}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityLabel="닫기"
              >
                <Ionicons name="close" size={22} color={Colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ paddingBottom: Spacing.lg }}>
              {target && (
                <>
                  <View style={styles.modalStockRow}>
                    <Text style={styles.modalStockName}>{target.name}</Text>
                    <Text style={styles.modalStockCode}>{target.code}</Text>
                  </View>

                  <Text style={[styles.modalLegal, modalLegalLH]}>
                    ⚠️ AI 포착 종목은 매수 추천이 아닙니다. 아래 조건으로 예약매매를 직접 등록하며,
                    조건 도달 시 사전 동의 범위 내에서만 실행됩니다.
                  </Text>

                  {/* 인스턴스 선택 (자산군 일치만) */}
                  <Text style={styles.modalLabel}>인스턴스 ({modalAssetClass === 'crypto' ? '코인' : '주식'}) *</Text>
                  {matchInstances.length === 0 ? (
                    <Text style={[styles.modalWarn, modalWarnLH]}>
                      해당 자산군({modalAssetClass === 'crypto' ? '코인' : '주식'}) 인스턴스가 없습니다.
                      인스턴스 탭에서 먼저 추가하세요.
                    </Text>
                  ) : (
                    <>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <View style={styles.instRow}>
                          {matchInstances.map((i) => {
                            const dead = deadInstanceNotice(i);
                            return (
                              <TouchableOpacity
                                key={i.id}
                                // ★죽은 계좌는 고를 수 없다★ 그냥 무시하면 고객은 왜 안
                                // 눌리는지 모른다 — 누르면 사유를 그대로 펼친다.
                                onPress={() =>
                                  dead
                                    ? Alert.alert(`${dead.mark} 이 계좌로는 주문이 나가지 않습니다`, dead.text)
                                    : setInstanceId(i.id)
                                }
                                style={[
                                  styles.instBtn,
                                  instanceId === i.id && styles.instBtnActive,
                                  dead && styles.instBtnDead,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.instName,
                                    instanceId === i.id && styles.instNameActive,
                                    dead && styles.instNameDead,
                                  ]}
                                >
                                  {dead ? `${dead.mark} ` : ''}{i.name}
                                </Text>
                                <Text style={styles.instMeta}>
                                  {brokerLabel(i.broker_type)}{i.is_mock ? ' · 모의' : ''}
                                  {dead ? ' · 미연동' : ''}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      </ScrollView>
                      {/* 자산군 계좌는 있는데 **전부** 죽은 경우 — 「계좌가 없다」와는
                          다른 사실이라 따로 적는다(§178). */}
                      {liveMatchInstances.length === 0 && (
                        <Text style={[styles.modalWarn, modalWarnLH]}>
                          {DEAD_INSTANCE_MARK} 이 자산군의 계좌가 모두 아직 연동되지 않은 증권사로
                          만들어져 있어, 지금은 진입을 등록할 수 없습니다. 계좌를 눌러 사유를
                          확인하시고, 인스턴스 탭에서 연동된 증권사로 계좌를 등록해 주세요.
                        </Text>
                      )}
                    </>
                  )}

                  {/* 거래소 라우팅 — 국내주식만. 폰 예약매매 등록 폼과 **같은 세 칸**이다.
                      갈리면 「AI 포착으로 만들면 못 고르는데 직접 만들면 고를 수 있다」가 된다. */}
                  {modalAssetClass === 'stock' && (
                    <>
                      <Text style={styles.modalLabel}>거래소 (Venue)</Text>
                      <View style={styles.condRow}>
                        {/* ★세 칸은 `scheduledVenueFormChoices` 한 벌이 낸다★ 종전에는
                            이 창과 「예약 매매 등록」 폼이 표를 따로 적었고, 그쪽
                            기본 칸만 접수 시간대를 안 적고 있었다. */}
                        {scheduledVenueFormChoices().map((v) => (
                          <TouchableOpacity
                            key={v.id}
                            onPress={() => setVenue(v.id)}
                            style={[styles.condBtn, venue === v.id && styles.condBtnActive]}
                          >
                            <Text style={[styles.condBtnText, venue === v.id && styles.condBtnTextActive]}>
                              {v.label}
                            </Text>
                            <Text style={styles.condHint}>{v.hint}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      {/* ★고른 칸이 이 계좌의 증권사로 통하는지 대조해서 말한다★
                          판정은 `nxtVenueNote` 한 벌 — 화면에서 계산하지 않는다.
                          목록이 아직 오는 중이면 한 글자도 안 그린다(§178). */}
                      {(() => {
                        const note = nxtVenueNote({
                          assetClass: modalAssetClass,
                          venue,
                          brokerType: instances.find((i) => i.id === instanceId)?.broker_type,
                          members: nxtMembers,
                          membersFailed: nxtMembersFailed,
                          label: brokerLabel,
                        });
                        if (!note) return null;
                        return note.tone === 'warn' ? (
                          <View style={styles.venueBad}>
                            <Text style={[styles.venueBadText, venueBadTextLH]}>⚠ {note.text}</Text>
                          </View>
                        ) : (
                          <Text style={[styles.venueOk, venueOkLH]}>✓ {note.text}</Text>
                        );
                      })()}
                    </>
                  )}

                  {/* 진입 금액 */}
                  <Text style={styles.modalLabel}>진입 금액 (원) *</Text>
                  <TextInput
                    style={styles.modalInput}
                    value={entrySize}
                    onChangeText={setEntrySize}
                    keyboardType="numeric"
                    placeholder="예: 100000"
                    placeholderTextColor={Colors.textPlaceholder}
                  />

                  {/* ★그 금액이 내 등급에서 전송조차 되지 않는 수면 바로 여기서 말한다★
                      자리는 ‹진입 금액› 칸 **바로 아래**다(청산 요약보다 위) — 고객이
                      그 수를 친 자리다. ★막지 않는다★ [예약 매매 등록] 을 가로막지 않고
                      요청 본문에 이 판정 0건이다. 모르면 0픽셀이다(§178). */}
                  {orderLimitNote && (
                    <Text style={[styles.orderLimitNote, orderLimitLH]}>{orderLimitNote}</Text>
                  )}

                  {/* ★두 번째 한도도 같은 자리에서 말한다(조각 `ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊃′)★ 자리는
                      ⟪종목당 줄 바로 아래⟫ 다 — PC 네 화면·폰 등록 폼과 같은 순서이고,
                      상자·줄높이도 위 줄과 ★같은 한 벌★(`styles.orderLimitNote` ·
                      `AI_PICKS_ORDER_LIMIT_LINE_HEIGHTS.orderLimitNote`)이라 새 수 0개다.
                      ⚠️ 는 문장이 들고 있다(PC·폰 폼과 한 글자도 갈리지 않게). */}
                  {dailyOrderLimitNote && (
                    <Text style={[styles.orderLimitNote, orderLimitLH]}>{dailyOrderLimitNote}</Text>
                  )}

                  {/* ★한도 두 줄 바로 아래가 이 줄의 자리다(조각 `ᵈʳᵛ-ᵃⁱᵖᵏᶜᵃˢʰ`)★ 고객이
                      고칠 값이 바로 위 ‹진입 금액› 칸이고, 폰 「전략 등록」 폼·PC 짝도
                      같은 ⚠ 묶음의 맨 아래다. 상자·줄높이는 위 두 줄과 ★같은 한 벌★
                      (`styles.orderLimitNote` · `AI_PICKS_ORDER_LIMIT_LINE_HEIGHTS`)이라
                      새 수 0개다. ⚠️ 는 문장이 들고 있다(폰 등록 폼과 한 글자도 갈리지
                      않게). ★막지 않는다★ [예약 매매 등록] 을 가로막지 않고 요청 본문에
                      이 판정 0건이다. 모르면 0픽셀이다(§178 · 침묵 여덟 갈래). */}
                  {cashShortNote && (
                    <Text style={[styles.orderLimitNote, orderLimitLH]}>{cashShortNote}</Text>
                  )}

                  {/* 청산 조건 요약 (제안값) */}
                  <View style={styles.modalSug}>
                    <Text style={[styles.modalSugText, modalSugTextLH]}>
                      진입: 시장가 즉시 · 목표 +{target.suggested?.take_profit_pct ?? 3}% ·
                      손절 -{target.suggested?.stop_loss_pct ?? 3}%
                      {target.suggested && target.suggested.tiers > 1
                        ? ` · 물타기 ${target.suggested.tiers}차(-${target.suggested.drop_pct}%, ×${target.suggested.multiplier})`
                        : ''}
                      {' · 유효 5일'}
                    </Text>
                  </View>

                  {/* 법적 동의 — ★못 읽은 문서에는 동의를 받지 않는다★ */}
                  <View style={styles.consentBox}>
                    {consentView.body ? (
                      // ★줄 수를 자르지 않는다★ 이 문서는 «손익은 본인이 책임» ·
                      // «투자 자문이 아니다» · «무인가 일임매매 ✗» 를 말하는 자리다.
                      // `numberOfLines={4}` 는 100% 에서도 5줄 중 마지막을 잘랐고
                      // 145% 에서는 8줄 중 넷을 잘랐다 — 모달은 이미 ScrollView 라
                      // 자르지 않아도 다 읽힌다. 이웃 화면(`scheduled-new`)도 안 자른다.
                      <Text style={[styles.consentText, consentTextLH]}>
                        {consentView.body}
                      </Text>
                    ) : (
                      // 문서 칸에는 문서만 — 못 읽은 사유는 아래 실패 상자에서 말한다.
                      <Text style={[styles.consentPending, consentPendingLH]}>동의 문구 로딩 중...</Text>
                    )}
                    {consentView.failNote && (
                      <View style={styles.consentFailBox}>
                        <Text style={[styles.consentFailText, consentFailTextLH]}>{consentView.failNote}</Text>
                        {consentView.canRetry && (
                          <TouchableOpacity
                            style={styles.consentRetryBtn}
                            onPress={() => {
                              setConsentError(null);
                              setConsentRetry((n) => n + 1);
                            }}
                          >
                            <Ionicons name="refresh" size={13} color={Colors.primary} />
                            <Text style={styles.consentRetryText}>다시 읽기</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )}
                    <TouchableOpacity
                      style={styles.checkRow}
                      onPress={() => {
                        if (!consentView.canAccept) {
                          Alert.alert('아직 동의하실 수 없습니다', consentView.blockReason ?? '');
                          return;
                        }
                        setConsent(!consent);
                      }}
                    >
                      <View style={[
                        styles.checkbox,
                        consent && styles.checkboxOn,
                        !consentView.canAccept && styles.checkboxBlocked,
                      ]}>
                        {consent && <Ionicons name="checkmark" size={13} color={Colors.textPrimary} />}
                      </View>
                      <Text style={[
                        styles.checkLabel,
                        !consentView.canAccept && styles.checkLabelBlocked,
                      ]}>위 내용에 동의합니다.</Text>
                    </TouchableOpacity>
                    <TextInput
                      style={styles.modalInput}
                      value={signature}
                      onChangeText={setSignature}
                      placeholder="서명 (이름 입력) *"
                      placeholderTextColor={Colors.textPlaceholder}
                    />
                    <Text style={styles.consentHint}>등록 시 IP·타임스탬프·서명이 감사 로그로 기록됩니다.</Text>
                  </View>

                  <TouchableOpacity
                    style={[styles.submitBtn, (submitting || !consent || liveMatchInstances.length === 0) && { opacity: 0.5 }]}
                    onPress={submitRegister}
                    disabled={submitting || !consent || liveMatchInstances.length === 0}
                  >
                    {submitting ? (
                      <ActivityIndicator color={Colors.textPrimary} />
                    ) : (
                      <>
                        <Ionicons name="checkmark-circle" size={18} color={Colors.textPrimary} />
                        <Text style={styles.submitText}>예약 매매 등록</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },

  legalBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: Colors.warningBg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.warningBorder,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  legalText: { flex: 1, color: Colors.textSecondary, fontSize: FontSize.xs },

  metaText: { color: Colors.textMuted, fontSize: FontSize.xs, marginBottom: Spacing.md },

  /* 제한 안내 — 카드 밖 전폭. 줄 높이는 `aiPicksCapNoteLineHeight` 가 들고 있다. */
  capNote: { color: Colors.textSecondary, fontSize: FontSize.sm, marginBottom: Spacing.md },

  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stockName: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold, flexShrink: 1 },
  stockCode: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  headRight: { alignItems: 'flex-end', gap: 4 },
  scoreText: { color: Colors.textMuted, fontSize: FontSize.xs },
  scoreValue: { fontSize: FontSize.md, fontWeight: FontWeight.heavy },

  reasonText: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: Spacing.md },

  sugRow: { flexDirection: 'row', gap: 8, marginTop: Spacing.md },
  sugChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.surfaceSunken,
    borderRadius: Radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  sugLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  sugVal: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },

  actionRow: { flexDirection: 'row', gap: 8, marginTop: Spacing.lg },
  actBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: Radius.sm,
  },
  actNo: { backgroundColor: Colors.surfaceSunken, borderWidth: 1, borderColor: Colors.border },
  actNoText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  actYes: { flex: 1.5, backgroundColor: Colors.primary },
  actYesText: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },

  errorCard: { borderColor: Colors.warningBorder, backgroundColor: Colors.warningBg },
  errorTitle: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  errorDesc: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: Spacing.md },
  retryBtn: {
    alignSelf: 'flex-start',
    marginTop: Spacing.lg,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  retryText: { color: Colors.primary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },

  // 모달
  modalScrim: { flex: 1, backgroundColor: Colors.overlayScrim, justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: Colors.background,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    maxHeight: '90%',
  },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md },
  modalTitle: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  modalStockRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: Spacing.md },
  modalStockName: { color: Colors.textPrimary, fontSize: FontSize.xl, fontWeight: FontWeight.heavy },
  modalStockCode: { color: Colors.textMuted, fontSize: FontSize.sm },
  modalLegal: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    backgroundColor: Colors.warningBg,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  modalLabel: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.bold, marginTop: Spacing.md, marginBottom: 6 },
  modalWarn: { color: Colors.warning, fontSize: FontSize.sm },
  modalInput: {
    backgroundColor: Colors.inputBg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    marginTop: 6,
  },
  instRow: { flexDirection: 'row', gap: 6 },
  instBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: Radius.md,
    minWidth: 100,
  },
  instBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.primaryDark + '30' },
  instName: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  instNameActive: { color: Colors.primary },
  // 죽은 계좌 — 목록에서 지우지 않고 «못 고른다» 는 것만 보이게 한다.
  instBtnDead: { borderColor: Colors.border, backgroundColor: Colors.surfaceSunken, opacity: 0.55 },
  instNameDead: { color: Colors.textMuted, fontWeight: FontWeight.regular },
  instMeta: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2 },
  /* ★‹진입 금액› 칸 아래 한도 경고 줄★ (조각 `ᵈʳᵛ-ᵖʰⁿᵃⁱᵖᵏᵒʳᵈˡⁱᵐ`)
     폰 「전략 등록」 폼(`app/scheduled-new.tsx` · `dcaGateNote`)이 ★같은 한 벌의 같은
     문장★ 을 그리는 생김새 그대로다 — 글자 크기 11 · 경고색 · 테두리 상자.
     ★`lineHeight` 는 여기 안 적는다★ 화면이 `orderLimitLH` 로 배율만큼 곱해 준다
       (`lib/aiPicksOrderLimitLineHeight`) — 두 곳에 적으면 갈린다. */
  orderLimitNote: {
    fontSize: 11,
    color: Colors.warning,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warning + '60',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginTop: 6,
  },

  modalSug: {
    backgroundColor: Colors.surfaceSunken,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginTop: Spacing.md,
  },
  modalSugText: { color: Colors.textSecondary, fontSize: FontSize.xs },

  // 거래소(Venue) 고르개 — 폰 예약매매 등록 폼(`scheduled-new.tsx`)의 같은 칸과 같은 모양.
  condRow: { flexDirection: 'row', gap: 6, marginBottom: 6 },
  condBtn: {
    flex: 1,
    paddingVertical: 9,
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: 'center',
  },
  condBtnActive: { borderColor: Colors.primary, backgroundColor: Colors.primary + '20' },
  condBtnText: { color: Colors.textMuted, fontSize: 12, fontWeight: '700' },
  condBtnTextActive: { color: Colors.primary },
  condHint: { color: Colors.textMuted, fontSize: 9, marginTop: 2 },
  // ★`lineHeight` 는 여기 적지 않는다★ `AI_PICKS_VENUE_LINE_HEIGHTS` 한 곳에 있다.
  venueOk: { fontSize: 11, color: Colors.success, marginTop: 6 },
  venueBad: {
    marginTop: 6,
    backgroundColor: Colors.errorBg,
    borderWidth: 1,
    borderColor: Colors.errorBorder,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  venueBadText: { fontSize: 11, color: Colors.error },

  consentBox: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warningBorder,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    marginTop: Spacing.lg,
  },
  // ★`lineHeight` 는 여기 적지 않는다★ `AI_PICKS_CONSENT_LINE_HEIGHTS` 한 곳에 있다.
  consentText: { color: Colors.textMuted, fontSize: FontSize.xs },
  consentPending: { color: Colors.textMuted, fontSize: FontSize.xs, fontStyle: 'italic' },
  consentFailBox: {
    marginTop: 8,
    padding: 8,
    borderRadius: 8,
    backgroundColor: Colors.errorBg,
    borderWidth: 1,
    borderColor: Colors.errorBorder,
  },
  consentFailText: { color: Colors.error, fontSize: FontSize.xs },
  consentRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  consentRetryText: { color: Colors.primary, fontSize: FontSize.xs, fontWeight: 'bold' },
  checkboxBlocked: { borderColor: Colors.textMuted, opacity: 0.5 },
  checkLabelBlocked: { color: Colors.textMuted },
  checkRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.md },
  checkbox: {
    width: 20, height: 20, borderRadius: 4, borderWidth: 2, borderColor: Colors.textMuted,
    marginRight: 10, alignItems: 'center', justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  checkLabel: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  consentHint: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 6 },

  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: Radius.md,
    marginTop: Spacing.lg,
  },
  submitText: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
