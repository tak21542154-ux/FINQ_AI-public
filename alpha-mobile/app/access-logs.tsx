// 🔐 접속 기록 — 「내 계정에 누가 들어왔나」를 폰에서 보는 자리 (2026-09-14)
//
// ★왜 생겼나★ 백엔드 `GET /api/access-logs` 는 이미 한 벌로 돌고 PC 는 「내 기록 › 접속」
// 에서 그것을 읽는다. 그런데 폰에는 이 화면이 **통째로 없었다**(실측: `alpha-mobile/`
// 전체에 `/api/access-logs` 0건). 폰만 쓰는 고객은 「내 계정에 모르는 로그인이 있나」를
// 앱 안 어디서도 볼 수 없었다 — 보안 화면에서 가장 먼저 묻는 것인데.
// ★「실주문 감사 로그」·「매매일지」와 다른 기록이다★ 그 둘은 «주문»의 기록이고
// 이쪽은 «계정»의 기록이다 — 로그인·로그인 실패·토큰 갱신.
// ★§178★ 조회가 실패하면 지어내지 않는다. 여긴 특히 그렇다 — 조회가 막힌 것을
// 「기록이 없다」로 보여 주면 고객을 안심시키는 거짓말이 된다.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { EmptyState, Skeleton } from '@/src/ui';
import api, { type AccessLogItem } from '../src/api/client';
import { accessLogsFailNote, ACCESS_LOGS_FAIL_TITLE } from '@/src/lib/recordsFailNote';
import { scaledLineHeight } from '@/src/lib/scaledLineHeight';
import { ACCESS_LOGS_NOTE_LINE_HEIGHTS } from '@/src/lib/accessLogsNoteLineHeights';
import {
  accessEventLabel,
  accessEventTone,
  accessClientAppFilters,
  accessDeviceFilters,
  accessFilterVisible,
  accessEventFilters,
  accessLogsEmptyState,
  accessLogTime,
  accessLogWhere,
  accessLogMoreView,
  appendAccessLogs,
  refreshAccessLogs,
  ACCESS_DAYS_OPTIONS,
  ACCESS_LOG_PAGE_SIZE,
} from '@/src/lib/accessLogView';
import { applyLogsPage } from '@/src/lib/logsPaging';

/** 이벤트 강조 갈래 → 색. 규칙 자체는 `accessLogView` 가 들고 있다. */
function toneColor(ev: string): string {
  switch (accessEventTone(ev)) {
    case 'bad': return Colors.warning;
    case 'good': return Colors.primary;
    default: return Colors.textMuted;
  }
}

export default function AccessLogsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<AccessLogItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  // 기본 30일 — 보안 확인은 「이번 달에 이상한 게 있었나」가 보통이다.
  const [days, setDays] = useState(30);
  const [event, setEvent] = useState('');
  const [device, setDevice] = useState('');
  /** 서버가 준, 이 고객의 기록에 «실제로 있는» 기기 갈래. 화면이 짓지 않는다(§178). */
  const [deviceTypes, setDeviceTypes] = useState<string[]>([]);
  /**
   * 고른 앱(`pc-app`…`unknown`) — 「내 PC 프로그램 말고 브라우저로 들어온 것만」.
   * ★어제까지 폰에는 이 상태가 0개였다(조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂-ⓑ)★ 카드의 「어디서」는
   * 이미 둘을 갈라 적는데(`accessLogWhere` · `04091af2c`) 그 줄만 골라 볼 길이 없었다.
   */
  const [clientApp, setClientApp] = useState('');
  /**
   * 서버가 준, 이 고객의 기록에 «실제로 있는» 앱 갈래(좁히기 «전» 기준).
   * ★`?? []` 로 받는다★ 이 칸은 옛 백엔드가 아예 안 주는데, 그 회에 여섯을 박아 두면
   * 반드시 0건인 칩이 선다 — 빈 목록이면 `accessFilterVisible` 이 줄을 안 그린다.
   */
  const [clientApps, setClientApps] = useState<string[]>([]);
  /**
   * 서버가 준, 이 고객의 기록에 «실제로 있는» 구분 갈래.
   * ★`undefined` 로 시작한다★ 「아직 못 들었다」와 「한 건도 없다」(`[]`)는 다른 말이고,
   * `accessEventFilters` 가 그 둘을 갈라 쓴다 — 첫 그림과 옛 백엔드에서 칩 아홉이
   * 종전 그대로 서야 한다(§178 — «모른다» 를 «없다» 로 읽지 않는다).
   */
  const [eventTypes, setEventTypes] = useState<string[] | undefined>(undefined);
  /** 실제로 서버에 나간 필터 — 빈 상태 문구는 «화면이 고른 것» 이 아니라 이것을 읽는다. */
  const [applied, setApplied] = useState<{ event: string; device: string; clientApp: string }>(
    { event: '', device: '', clientApp: '' },
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadFail, setLoadFail] = useState('');
  /** 마지막으로 받은 페이지의 줄 수 — 「여기가 끝인가」 판정이 읽는다. */
  const [lastPageCount, setLastPageCount] = useState<number | null>(null);
  /**
   * ★다음 [더 보기] 가 보낼 `offset`★ = 서버가 우리에게 «준» 줄의 끝자리.
   * 화면에 그려진 줄 수(`items.length`)와 다르다 — 겹친 줄을 거르기 때문이다.
   * 왜 갈라야 하는지는 `logsPaging` 이 들고 있다.
   */
  const [served, setServed] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  /** 다음 페이지만 막힌 것. ★읽던 목록은 지우지 않는다★ */
  const [moreError, setMoreError] = useState<unknown>(null);
  /** 당겨서 새로고침이 막혔을 때의 사유. ★읽던 목록은 지우지 않고 이 줄로 알린다★ */
  const [refreshFail, setRefreshFail] = useState('');
  /** 새로고침이 앞을 못 이어 버린 줄 수. 0 이 아니면 말한다(§178 — 조용히 안 지운다). */
  const [dropped, setDropped] = useState(0);

  // ★큰글씨 고객의 줄간격★ RN 은 `fontSize` 만 배율로 곱하고 `StyleSheet` 의
  //   `lineHeight` 는 안 곱한다(`lib/scaledLineHeight`). 이 화면의 세 안내 줄은
  //   전부 «지금 보는 것이 무엇이 아닌가»를 말하는 자리라 붙으면 안 읽힌다 —
  //   보안 화면에서 그것은 «낯선 로그인이 없다» 로 읽히는 거짓이 된다(§178).
  //   밑수는 `src/lib/accessLogsNoteLineHeights` 한 곳에만 적는다.
  const { fontScale } = useWindowDimensions();
  const introLh = scaledLineHeight(ACCESS_LOGS_NOTE_LINE_HEIGHTS.intro, fontScale);
  const staleLh = scaledLineHeight(ACCESS_LOGS_NOTE_LINE_HEIGHTS.staleNote, fontScale);
  const moreLh = scaledLineHeight(ACCESS_LOGS_NOTE_LINE_HEIGHTS.moreNote, fontScale);

  // 새로고침은 `load` 를 다시 만들지 않고 «지금» 값을 읽어야 한다 — 필터가 바뀔 때만
  // 1페이지로 돌아가야 하므로 `load` 의 의존성에 목록을 넣을 수 없다.
  const itemsRef = useRef<AccessLogItem[]>([]);
  const lastPageRef = useRef<number | null>(null);
  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => { lastPageRef.current = lastPageCount; }, [lastPageCount]);

  /**
   * 1페이지를 받는다.
   *
   * `merge` 가 켜지면 **당겨서 새로고침**이다 — 1페이지만 다시 받되 [더 보기] 로 펼쳐 둔
   * 뒷페이지는 그대로 남긴다(합치는 규칙은 `refreshAccessLogs` 가 들고 있다).
   * 필터(기간·구분·기기)가 바뀔 때는 `merge` 없이 불러 1페이지로 되돌아간다 — 다른 목록이니 옳다.
   */
  const load = useCallback(async (merge = false) => {
    setLoadError(false);
    setLoadFail('');
    setMoreError(null);
    setRefreshFail('');
    setDropped(0);
    try {
      const r = await api.getMyAccessLogs(
        days, event || undefined, device || undefined, ACCESS_LOG_PAGE_SIZE, 0,
        clientApp || undefined,
      );
      const m = refreshAccessLogs({
        prev: merge ? itemsRef.current : [],
        firstPage: r.data.items,
        prevLastPageCount: merge ? lastPageRef.current : null,
      });
      setItems(m.items);
      setTotal(r.data.total);
      setLastPageCount(m.lastPageCount);
      // 1페이지부터 다시 받았다 — 쌓인 어긋남이 여기서 끊긴다. 종전과 같은 값이다.
      setServed(m.items.length);
      setDropped(m.dropped);
      // 좁히기 «전» 기준이라 좁힌 뒤에도 되돌아갈 칩이 사라지지 않는다.
      setDeviceTypes(r.data.device_types ?? []);
      // ★여기는 `?? []` 가 맞다★ 옛 백엔드는 이 칸을 아예 안 주고, 그 회에는 [앱] 칩 줄이
      // 통째로 안 서야 한다 — [구분] 과 달리 «못 들었을 때 세울 기본 표» 가 없다(§178).
      setClientApps(r.data.client_apps ?? []);
      // ★`?? []` 를 붙이지 않는다★ 안 준 회는 `undefined` 그대로 둬야 칩 아홉이 종전대로 선다.
      setEventTypes(r.data.events);
      setApplied({ event, device, clientApp });
    } catch (e) {
      // ★읽던 줄은 지우지 않는다★ 이미 받아 둔 목록이 있는데 갱신만 막힌 것이라면,
      // 300건을 펼쳐 둔 고객에게서 그걸 빼앗을 이유가 없다. 대신 «언제 것인지» 를 말한다(§178).
      if (merge && itemsRef.current.length > 0) {
        setRefreshFail(accessLogsFailNote(e));
      } else {
        // ★§178★ 보안 기록은 절대 지어내지 않는다. 실패는 실패로 적고 사유를 그대로 전한다.
        setItems([]);
        setTotal(null);
        setLastPageCount(null);
        setServed(0);
        setLoadError(true);
        setLoadFail(accessLogsFailNote(e));
      }
    } finally {
      setLoading(false);
    }
  }, [days, event, device, clientApp]);

  /**
   * 다음 페이지 한 번. ★고객이 누를 때만 돈다★ 자동 무한스크롤이 아니다
   * (저사양 기기·모바일 데이터 — 이 폴더가 계속 지켜 온 선택이다).
   * 실패해도 읽던 줄은 그대로 두고 사유만 목록 아래에 붙인다.
   */
  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const r = await api.getMyAccessLogs(
        days, event || undefined, device || undefined, ACCESS_LOG_PAGE_SIZE, served,
        clientApp || undefined,
      );
      // ★새 기록이 끼어들어도 같은 줄을 두 번 안 그린다★ offset 페이징의 겹침을 거른다.
      // 그리고 다음 `offset` 은 «거른 뒤 남은 줄 수»가 아니라 **서버가 준 줄의 끝자리**다
      // — 안 그러면 어긋남이 쌓여 눌러도 아무 일도 안 나는 [더 보기] 가 된다(`logsPaging`).
      const p = applyLogsPage({ prev: items, offset: served, incoming: r.data.items, merge: appendAccessLogs });
      setItems(p.items);
      setTotal(r.data.total);
      setLastPageCount(p.lastPageCount);
      setServed(p.served);
    } catch (e) {
      setMoreError(e);
    } finally {
      setLoadingMore(false);
    }
  }, [days, event, device, clientApp, items, served, loadingMore]);

  useEffect(() => { load(); }, [load]);

  // ★당겨도 펼쳐 둔 뒷페이지를 지우지 않는다★ 1페이지만 다시 받아 앞에 끼운다.
  const onRefresh = async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
        <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>🔐 접속 기록</Text>
      <View style={{ width: 30 }} />
    </View>
  );

  if (loading) {
    return (
      <View style={styles.container}>
        {header}
        <View style={styles.skeletonList}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.skeletonRow}>
              <View style={styles.skeletonRowHead}>
                <Skeleton width={60} height={13} />
                <Skeleton width={80} height={13} />
              </View>
              <Skeleton width="70%" height={11} style={{ marginTop: Spacing.md }} />
            </View>
          ))}
        </View>
      </View>
    );
  }

  // 좁힐 것이 하나뿐이면 줄을 안 그린다 — 그 판정은 `accessFilterVisible` 한 벌이다.
  // ★이 줄이 실제로는 그 뜻이 아니었다(2026-09-30 · 조각 ᵈʳᵛ-ᵃᶜˡᵈᵛᵛⁱˢ)★ 여태 조건이
  // `deviceChips.length > 1` 이라 목록이 `[전체] + 한 갈래` 인 회에도 줄이 섰다 —
  // 그 갈래를 골라도 결과가 [전체] 와 한 줄도 다르지 않은데, 기기를 하나만 쓰는
  // **흔한 계정**에서 늘 그랬다. 옆 [구분] 줄은 이미 `> 2` 였다(§178).
  // ★고른 칩이 목록에서 빠져도 남긴다★ 서버의 `device_types` 는 기간을 적용한 뒤
  // 센 값이라(`access_logs.py`), 기간을 좁히면 고른 기기가 목록에서 사라진다 —
  // 그런데 `device` 는 그대로 서버에 나가므로, 칩이 없으면 무엇으로 좁혀져 있는지도
  // [전체] 로 돌아갈 길도 이 줄에서 사라진다(판정은 `accessDeviceFilters` 한 벌).
  const deviceChips = accessDeviceFilters(deviceTypes, device);
  // ★[구분] 도 같은 규칙이다(조각 ᵈʳᵛ-ᵃᶜˡᵉᵛᵖʳᵉˢ¹)★ 아홉을 통째로 세우면 그중 다섯은
  // 대개 «반드시 0건» 인데 **옆으로 미는 줄의 폭을 먹는다**. 판정은 PC 와 같은 한 벌.
  const eventChips = accessEventFilters(eventTypes, event);
  // ★[앱] 도 [기기] 와 같은 한 벌·같은 판정이다★ 서버가 준 갈래만 세우고, 갈래가
  // 하나뿐이면 줄을 안 그린다 — PC 프로그램만 쓰는 **흔한 계정**에서는 ★0픽셀★ 이다.
  // 고른 것이 있으면 기간을 좁혀 그 갈래가 사라진 회에도 반드시 그린다.
  const clientAppChips = accessClientAppFilters(clientApps, clientApp);
  // ★「기간을 넓혀 보세요」는 칩 상한(90일)에 선 회에는 못 지키는 말이다★ 상한을 손으로
  // 적지 않고 화면이 실제로 그리는 칩 표에서 뽑는다(표 순서에 안 기댄다 · 조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢᶠ).
  const empty = accessLogsEmptyState(applied.event, applied.device, {
    days,
    maxDays: Math.max(...ACCESS_DAYS_OPTIONS),
  }, applied.clientApp);
  const more = accessLogMoreView({
    shown: items.length,
    total,
    lastPageCount,
    loadingMore,
    error: moreError,
  });

  return (
    <ScrollView
      style={styles.container}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />
      }
    >
      {header}

      <Text style={[styles.intro, { lineHeight: introLh }]}>
        내 계정으로의 로그인·로그인 실패·토큰 갱신 기록입니다.
        모르는 기기나 「로그인 실패」가 이어진다면 비밀번호를 바꾸세요.
        IP 는 개인정보 보호를 위해 앞자리만 보관합니다.
      </Text>

      {/* ★위 줄이 시키는 일을 할 자리가 폰에 0곳이었다(2026-09-26)★ 「비밀번호를
          바꾸세요」라고 적어 놓고 앱 안에 바꿀 자리가 없으면, 모르는 로그인을 본
          고객은 여기서 갇힌다. 백엔드·PC 는 이미 한 벌로 돌고 있다. */}
      <TouchableOpacity
        style={styles.changePwBtn}
        onPress={() => router.push('/password-change' as any)}
      >
        <Ionicons name="key" size={14} color={Colors.primary} />
        <Text style={styles.changePwText}>비밀번호 변경</Text>
      </TouchableOpacity>

      <View style={styles.filterRow}>
        <Text style={styles.filterLabel}>기간:</Text>
        {ACCESS_DAYS_OPTIONS.map((d) => (
          <TouchableOpacity
            key={d}
            style={[styles.filterChip, days === d && styles.filterChipActive]}
            onPress={() => setDays(d)}
          >
            <Text style={[styles.filterChipText, days === d && styles.filterChipTextActive]}>
              {d}일
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/*
        ★[구분]만 접지 않고 옆으로 민다(2026-09-30 · 조각 ᵈʳᵛ-ᵖʷʳᵛᵉᑫ¹)★
        이 줄은 칩이 여덟일 때 **360px 폰에서 이미 3줄**이었다(배율 100% 부터). 아홉째
        (「비밀번호 재설정 요청」)를 접어서 세우면 360·130%↑ 와 390·145% 에서 **4줄**이 되어
        목록이 3.40칸까지 깎인다 — 그래서 접는 것 자체를 그만뒀다.
        ★32꼴 실측(`_measure_mobevbar.cjs` · 폭 360/390/412/430 × 배율 100/115/130/145%
        × [기기] 줄 유무)★ 이 줄은 **32꼴 전부 1줄**이고, 목록에서 보이는 줄이 한 꼴도
        줄지 않고 **전부 늘었다**(+0.36 ~ +0.84칸 · 360px 에서 가장 많이 번다).
        ★[기간]·[기기] 줄은 안 건드렸다★ 그 둘은 접히지 않는다(각각 1줄 · 칩 넷).
        ★남은 위험은 적어 둔다(§178)★ 한 번에 온전히 보이는 칩은 **9개 중 3~5개**다.
        13/16 꼴에서는 오른쪽 끝 칩이 반쯤 잘려 「더 있다」가 보이지만, 3꼴
        (360·130% · 390·145% · 412·115%)에서는 칩 경계가 끝에 딱 맞아 그 신호가 없다.
        그 셋을 위한 손잡이는 아직 0곳이다 — BACKLOG `ᵈʳᵛ-ᵖʷʳᵛᵉᑫ¹¹` 이 들고 있다.

        ★그 위험을 줄인 것이 아래 `eventChips` 다(2026-09-30 · 조각 ᵈʳᵛ-ᵃᶜˡᵉᵛᵖʳᵉˢ¹)★
        이제 이 줄에 서는 칩은 «아홉» 이 아니라 **내 기록에 실제로 있는 갈래** 만이다.
        대부분의 고객은 셋(`login`·`login_fail`·`token_refresh`)뿐이라 넘치지 않는다 —
        위 실측값(3~5개 · 368~679px)은 이제 **상한**이고, 어떤 부분집합도 그보다 넓어질
        수 없다(§178 — 새로 잰 것이 아니라, 이미 잰 값이 상한임을 근거로 쓴다).
        ★좁힐 것이 하나뿐이면 줄 자체를 안 그린다★ 옆 [기기] 줄과 같은 규칙이다.
        단 **고른 것이 있으면 반드시 그린다** — `events` 는 기간을 적용한 뒤 센 값이라
        기간을 좁히면 고른 갈래가 사라지는데, 그 회에 줄을 지우면 [전체] 로 되돌아갈
        길이 없다(`event !== ''`).
      */}
      {accessFilterVisible(eventChips, event) && (
      <View style={styles.filterRowScroll}>
        <Text style={styles.filterLabel}>구분:</Text>
        <ScrollView
          horizontal
          style={styles.filterScroll}
          contentContainerStyle={styles.filterScrollRow}
        >
          {eventChips.map((f) => (
            <TouchableOpacity
              key={f.value || 'all'}
              style={[styles.filterChip, event === f.value && styles.filterChipActive]}
              onPress={() => setEvent(f.value)}
            >
              <Text style={[styles.filterChipText, event === f.value && styles.filterChipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      )}

      {accessFilterVisible(deviceChips, device) ? (
        <View style={styles.filterRow}>
          <Text style={styles.filterLabel}>기기:</Text>
          {deviceChips.map((f) => (
            <TouchableOpacity
              key={f.value || 'all'}
              style={[styles.filterChip, device === f.value && styles.filterChipActive]}
              onPress={() => setDevice(f.value)}
            >
              <Text style={[styles.filterChipText, device === f.value && styles.filterChipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {/* ★[앱] — 「내 PC 프로그램」과 「웹 브라우저」를 가려 보는 줄(조각 ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊂-ⓑ)★
          카드의 「어디서」는 어제부터 둘을 갈라 적는데(`accessLogWhere`) **그 줄만 골라 볼
          길이 0곳**이었다 — 보안 화면에서 고객이 하려는 일이 정확히 그것이다.
          ★줄이 하나 더 접히는 것을 어떻게 막았나★ 옆 [기기] 와 **같은 판정**이라
          갈래가 둘 이상 실제로 있을 때만 선다 — 서버가 이 칸을 안 주는 옛 백엔드,
          그리고 PC 프로그램만 쓰는 흔한 계정에서는 **종전과 한 픽셀도 다르지 않다.**
          [기기] 와 함께 서는 계좌는 폰·PC·브라우저를 섞어 쓰는 계정이라 ⟪좁힐 것이
          실제로 둘⟫ 인 계정이다. 칩이 넘치면 옆 [구분] 처럼 가로로 밀 일인데, 갈래가
          여섯뿐이고 실제로 뜨는 것은 둘~셋이라 [기기] 와 같은 꼴(안 미는 줄)로 둔다. */}
      {accessFilterVisible(clientAppChips, clientApp) ? (
        <View style={styles.filterRow}>
          <Text style={styles.filterLabel}>앱:</Text>
          {clientAppChips.map((f) => (
            <TouchableOpacity
              key={f.value || 'all'}
              style={[styles.filterChip, clientApp === f.value && styles.filterChipActive]}
              onPress={() => setClientApp(f.value)}
            >
              <Text style={[styles.filterChipText, clientApp === f.value && styles.filterChipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {/* ★§178★ 조회가 실패했으면 건수를 세지 않는다 — `0` 은 '없다' 는 사실이다.
          한 페이지를 넘었는지·어디까지 봤는지는 목록 끝의 [더 보기]가 말한다. */}
      <Text style={styles.countNote}>
        {loadError
          ? '⚠️ 조회가 실패해 건수를 셀 수 없습니다.'
          : total === null
            ? ''
            : total > items.length
              ? `총 ${total.toLocaleString()}건 중 ${items.length.toLocaleString()}건`
              : `${items.length.toLocaleString()}건`}
      </Text>

      {/* ★읽던 목록을 지우지 않는 대신, 이게 «언제 것인지» 를 말한다(§178). */}
      {refreshFail ? (
        <Text style={[styles.staleNote, { lineHeight: staleLh }]}>
          ⚠️ 새로고침이 실패했습니다 — 아래는 이전에 받아 둔 목록입니다. {refreshFail}
        </Text>
      ) : null}
      {dropped > 0 ? (
        <Text style={[styles.staleNote, { lineHeight: staleLh }]}>
          기록이 많이 바뀌어 목록을 처음부터 다시 불러왔습니다 —
          펼쳐 두셨던 {dropped.toLocaleString()}건은 [더 보기] 로 다시 읽어 주세요.
        </Text>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          icon={loadError ? 'cloud-offline-outline' : 'shield-checkmark-outline'}
          title={loadError ? ACCESS_LOGS_FAIL_TITLE : empty.title}
          description={loadError ? loadFail : empty.description}
        />
      ) : (
        items.map((it, i) => {
          const tone = accessEventTone(it.event);
          const where = accessLogWhere(it.device_type, it.ip_prefix, it.client_app);
          return (
            <View
              key={`${it.created_at ?? ''}-${it.event}-${i}`}
              style={[styles.row, tone === 'bad' && styles.rowBad]}
            >
              <View style={styles.rowHead}>
                <Text style={[styles.rowEvent, { color: toneColor(it.event) }]}>
                  {accessEventLabel(it.event)}
                </Text>
                <Text style={styles.rowTime}>{accessLogTime(it.created_at)}</Text>
              </View>
              {/* ★§178★ 기기·IP 가 없으면 지어내지 않고 `-` 를 적는다.
                  ★앱을 알면 기기 이름 자리에 앱 이름이 선다(2026-10-13 · ᵈʳᵛ-ʷᵉᵇʳᵉᵃᶜʰ ㊁)★
                  「데스크톱」 하나로는 ⟪내 PC 프로그램⟫ 과 ⟪브라우저⟫ 가 안 갈렸다 —
                  PC 표가 읽기 시작한 칸을 폰도 같은 한 벌(`accessLogWhere`)로 읽는다. */}
              <Text style={styles.rowWhere}>{where || '-'}</Text>
            </View>
          );
        })
      )}

      {/* 목록 끝의 [더 보기] — 종전에는 여기가 비어 있어 101번째 줄부터는 어떤 길로도
          못 봤다. 토큰 갱신이 가장 많아 90일이면 100건을 쉽게 넘고, 그럼 그 너머의
          「로그인 실패」를 못 본다(조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ³ᵃ³ᵃ²ᵃ²ᵃ). */}
      {more.stage === 'hidden' ? null : (
        <View style={styles.moreWrap}>
          {more.stage === 'loading' ? (
            <ActivityIndicator color={Colors.primary} />
          ) : more.stage === 'end' ? (
            <Text style={styles.moreEnd}>{more.label}</Text>
          ) : (
            <>
              {more.note ? <Text style={[styles.moreNote, { lineHeight: moreLh }]}>{more.note}</Text> : null}
              <TouchableOpacity style={styles.moreBtn} activeOpacity={0.8} onPress={loadMore}>
                <Text style={styles.moreBtnText}>{more.label}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}

      <View style={{ height: Spacing.xl }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: 12, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: Colors.borderDark,
  },
  backBtn: { width: 30 },
  headerTitle: {
    flex: 1, textAlign: 'center',
    color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold,
  },
  // ★`lineHeight` 는 여기 적지 않는다★ 밑수는 `ACCESS_LOGS_NOTE_LINE_HEIGHTS.intro` 한 곳에 있고,
  //   화면이 `scaledLineHeight(..., fontScale)` 로 먹인다.
  intro: { color: Colors.textMuted, fontSize: FontSize.sm, padding: Spacing.lg },

  /* 「비밀번호를 바꾸세요」 바로 아래 — 시키는 일을 할 손잡이다. */
  changePwBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: -Spacing.md,
    marginBottom: Spacing.sm,
    marginHorizontal: Spacing.lg,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  changePwText: { color: Colors.primary, fontSize: 12, fontWeight: FontWeight.bold },

  filterRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: Spacing.lg, paddingBottom: 8, flexWrap: 'wrap',
  },
  // ★접지 않고 옆으로 미는 줄★ 바깥은 «이름표 + 미는 칸» 두 칸짜리 행이라
  // `flexWrap` 이 없고, 오른쪽 여백은 미는 칸 **안쪽**이 든다(그래야 마지막 칩이
  // 끝까지 밀린다). 위 화면 주석에 32꼴 실측이 있다.
  filterRowScroll: {
    flexDirection: 'row', alignItems: 'center',
    paddingLeft: Spacing.lg, paddingBottom: 8,
  },
  filterScroll: { flex: 1 },
  filterScrollRow: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingRight: Spacing.lg,
  },
  filterLabel: { color: Colors.textMuted, fontSize: FontSize.xs, marginRight: 4 },
  filterChip: {
    paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: Colors.inputBg, borderRadius: Radius.pill,
  },
  filterChipActive: { backgroundColor: Colors.primary },
  filterChipText: { color: Colors.textMuted, fontSize: FontSize.xs },
  filterChipTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.semibold },

  countNote: {
    paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm,
    color: Colors.textMuted, fontSize: FontSize.xs,
  },
  /** 「지금 것이 아니다」·「버렸다」 를 말하는 줄 — 형제 `trade-logs.tsx` 와 같은 꼴. */
  staleNote: {
    color: Colors.warning, fontSize: FontSize.xs,
    // ★`lineHeight` 는 `ACCESS_LOGS_NOTE_LINE_HEIGHTS.staleNote` 한 곳에 있다.
    paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm,
  },

  row: {
    marginHorizontal: Spacing.lg, marginBottom: 8,
    padding: 12, backgroundColor: Colors.surface, borderRadius: Radius.sm,
  },
  rowBad: { borderLeftWidth: 3, borderLeftColor: Colors.warning },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowEvent: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  rowTime: { color: Colors.textMuted, fontSize: FontSize.xs },
  rowWhere: { marginTop: 5, color: Colors.textSecondary, fontSize: FontSize.xs },

  moreWrap: { alignItems: 'center', paddingTop: 6, paddingBottom: 8, gap: 8 },
  moreBtn: {
    paddingHorizontal: 20, paddingVertical: 11, borderRadius: Radius.pill,
    backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border,
  },
  moreBtnText: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  moreEnd: { color: Colors.textMuted, fontSize: FontSize.xs },
  moreNote: {
    // ★`lineHeight` 는 `ACCESS_LOGS_NOTE_LINE_HEIGHTS.moreNote` 한 곳에 있다.
    color: Colors.loss, fontSize: FontSize.xs,
    textAlign: 'center', paddingHorizontal: Spacing.md,
  },

  skeletonList: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
  skeletonRow: {
    marginBottom: Spacing.md,
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },
  skeletonRowHead: { flexDirection: 'row', justifyContent: 'space-between' },
});
