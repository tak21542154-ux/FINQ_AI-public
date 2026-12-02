// 전략/체결 타임라인 (v14 명세서 3.3.1 — 2026-05-20)
//
// 본인의 모든 트레이딩 이벤트 (매수/매도/취소 + STRATEGY_PAUSE/RESUME + scheduled_register +
// 온보딩 + AI 코파일럿) 시간 역순 타임라인.
//
// v14 polish: SectionList 로 날짜 그룹핑 (오늘/어제/이번 주/N일 전) + cursor pagination 무한 스크롤.

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  TextInput,
  Modal,
  Pressable,
} from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { EmptyState, Skeleton } from '@/src/ui';
import {
  timelineEmptyView,
  TIMELINE_ROUTE,
  TIMELINE_SEARCH_PLACEHOLDER,
  timelineBucketKey,
  timelineTimeText,
  filterTimelineItems,
  TIMELINE_DAYS_OPTIONS,
  timelineAssetFilters,
  timelineAssetChipsVisible,
  timelineAssetParam,
  timelineEventLabel,
  timelineEventFilters,
  timelineEventSelectVisible,
  timelineEventParam,
  timelineDetailRows,
  TIMELINE_DETAIL_RAW_LABEL,
  timelineBlockedRow,
  timelineTypeTone,
  type TimelineAssetFilter,
  type TimelineTone,
} from '@/src/lib/timelineListState';
import { timelineRowSubtitleLines } from '@/src/lib/timelineRowSubtitleLines';
import { quoteFailNote } from '@/src/lib/quoteFailNote';
import { assetClassLabel } from '@/src/lib/assetClassLabel';
import api, { type TimelineItem } from '../src/api/client';

/** 칩 표는 `lib/timelineListState` 한 벌이다 — PC 「📜 내 기록」과 같은 몸이다.
    ★이 화면은 그 표를 직접 안 돌린다★ 무엇을 세울지는 `timelineAssetFilters` 가 고른다
    (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ¹ — 여섯을 통째로 박아 세우던 것을 지웠다). */
type AssetFilter = TimelineAssetFilter;
/* ★기간도 한 벌에서 온다★ 종전에는 이 화면이 `7 | 30 | 90` 을 제 손으로 적고 아래
   그리는 자리에서 `[7, 30, 90]` 을 **한 번 더** 적었다 — PC 도 따로 적고 있어서
   목록이 세 곳이었다. 「오늘」을 세우려면 세 곳을 다 고쳐야 했고, 그래서 이웃 두 탭이
   `1일` 을 갖는 동안 타임라인만 빠져 있었다(조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢ²). */
type DaysOpt = (typeof TIMELINE_DAYS_OPTIONS)[number];

const EVENT_ICON: Record<string, string> = {
  BUY: 'trending-up',
  SELL: 'trending-down',
  CANCEL: 'close-circle',
  STRATEGY_PAUSE: 'pause-circle',
  STRATEGY_RESUME: 'play-circle',
  // ★같은 아이콘의 «테두리형» — 같은 갈래, 부분 정지★ (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓞ³)
  //   매수정지는 **전체 정지가 아니다** — 익절·손절·분할매도 감시는 그대로 돈다. 채워진
  //   원(`pause-circle`)을 그대로 쓰면 「전략 일시정지」와 눈으로 한 몸이 되고, 다른
  //   모양을 쓰면 «멈춤 갈래» 에서 떨어져 나간다. 그래서 같은 원의 테두리형이다.
  STRATEGY_BUY_HALT: 'pause-circle-outline',
  STRATEGY_BUY_RESUME: 'play-circle-outline',
  scheduled_register: 'calendar',
  onboarding_signup: 'person-add',
  onboarding_broker_added: 'link',
  onboarding_paper_run: 'flask',
  onboarding_ai_used: 'sparkles',
  onboarding_real_run: 'rocket',
  ai_copilot_call: 'chatbubble',
  // ★「백테스트 실행」 줄의 아이콘 (2026-10-02 · 조각 ᵈʳᵛ-ᵇᵏᵗˡᵃᵇᵉˡ)★ 이 표에 없으면
  //   `eventIcon` 이 `ellipsis-horizontal-circle`(「그 밖」) 로 떨어져, 백테스트를 돌린
  //   고객의 줄만 갈래를 알 수 없는 점 셋이 된다. 새 모양을 짓지 않았다 — 이 앱은
  //   백테스트를 이미 플라스크로 낸다(`app/my-license.tsx:300` 「백테스트 미리보기」의
  //   `flask-outline`). 바로 위 `onboarding_paper_run` 의 채워진 `flask`(모의투자)와는
  //   테두리형으로 가른다 — 같은 원의 채움/테두리로 가르는 `pause-circle` 짝과 같은 꼴이다.
  backtest_run: 'flask-outline',
};

// ★«막혀서 안 나간» 줄의 아이콘 (2026-10-02 · 조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㈑)★ 위 표는 `type` 으로
//   고르고, 차단된 줄의 `type` 은 `BUY` 그대로라 ★올라가는 화살표(`trending-up`)★ 가
//   달렸다 — 주문이 0건 나간 줄에 「샀다·올랐다」를 그리는 셈이다. 새 모양을 짓지 않았다:
//   이 앱은 「할 수 없다·막혔다」를 이미 `ban` 꼴로 낸다(`app/(tabs)/instances.tsx:1179`
//   의 `ban-outline` — 멎은 계좌의 [시작] 버튼).
const BLOCKED_ICON = 'ban';

// ★색은 이 화면이 짓지 않는다★ (2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓞ³) 종전에는 여기
//   `EVENT_COLOR` 가 유형→색을 제 손으로 적었고, PC 는 `lib/timelineListState` 의
//   `TYPE_CLS` 가 따로 적었다 — 두 표가 갈라져 백엔드의 새 유형 둘이 두 기기에서
//   같이 회색으로 떨어졌다. 이제 «갈래» 는 한 벌(`timelineTypeTone`)이 고르고
//   (`check_qty_text_parity.py` 가 두 사본을 견준다) 이 표는 갈래→폰 색만 맡는다.
const TONE_COLOR: Record<TimelineTone, string> = {
  buy: Colors.profit,
  sell: Colors.loss,
  cancel: Colors.warning,
  stop: Colors.warning,
  resume: Colors.success,
  stopBuy: Colors.warning,
  resumeBuy: Colors.success,
  blocked: Colors.warning,
  none: Colors.textSecondary,
};

function eventColor(type?: string | null, raw?: unknown): string {
  return TONE_COLOR[timelineTypeTone(type, raw)];
}

function eventIcon(type?: string | null, raw?: unknown): string {
  if (timelineBlockedRow(raw)) return BLOCKED_ICON;
  return EVENT_ICON[String(type ?? '')] ?? 'ellipsis-horizontal-circle';
}

// ★시각·날짜 묶음은 이 화면이 짓지 않는다★ `src/lib/timelineListState.ts` 한 벌이
//   KST 로 못 박아 낸다(종전에는 여기서 `toLocaleTimeString`·`getDate` 로 **기기
//   시간대**에 떨어져, 폰 시계가 KST 가 아닌 고객이 장 시각과 다른 시각을 읽었다).

interface Section {
  title: string;
  data: TimelineItem[];
}

function groupByBucket(items: TimelineItem[]): Section[] {
  const buckets: Record<string, TimelineItem[]> = {};
  const order: string[] = [];
  for (const it of items) {
    const key = timelineBucketKey(it.ts);
    if (!(key in buckets)) {
      buckets[key] = [];
      order.push(key);
    }
    buckets[key].push(it);
  }
  return order.map((k) => ({ title: k, data: buckets[k] }));
}

export default function TimelineScreen() {
  const [items, setItems] = useState<TimelineItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [assetFilter, setAssetFilter] = useState<AssetFilter>('all');
  /** 서버가 말해 준 «이 고객의 기록에 있는 자산군». ★`undefined` 로 시작한다★
      — 안 물어본 회·이 칸을 안 주는 옛 서버를 「한 건도 없다」로 읽지 않는다(§178).
      첫 쪽에서만 갱신한다: [더 보기] 가 칩 줄을 손가락 밑에서 움직이지 않게. */
  const [assetPresent, setAssetPresent] = useState<string[] | undefined>(undefined);
  /** 지금 고른 [구분]. 빈 문자열이면 전체 — ★서버가 좁혀 준다★ 손에 든 쪽 위에서
      거르는 옆 검색칸과 여기가 다르다(§178 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ¹). */
  const [eventFilter, setEventFilter] = useState('');
  /** 서버가 말해 준 «이 고객의 기록에 있는 구분». ★`undefined` 로 시작한다★
      — 안 물어본 회·이 칸을 안 주는 옛 서버를 「한 건도 없다」로 읽지 않는다(§178).
      자산군과 같게 첫 쪽에서만 갱신한다. */
  const [eventPresent, setEventPresent] = useState<string[] | undefined>(undefined);
  const [days, setDays] = useState<DaysOpt>(7);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<TimelineItem | null>(null);
  /**
   * 첫 페이지 조회가 **어떻게 끝났는지**(조각 ㋯).
   * 예전에는 `catch` 가 `console.warn` 뿐이고 `finally` 가 `loading` 을 꺼서,
   * 실패해도 화면이 곰장 「최근 N일간 이벤트가 없습니다」로 떨어졌다(§178).
   */
  const [attempted, setAttempted] = useState(false);
  const [fetched, setFetched] = useState(false);
  /** 실패 사유(받은 말 그대로). 규칙은 시세·계좌 쪽 `quoteFailNote` 한 벌을 쓴다. */
  const [failNote, setFailNote] = useState<string | null>(null);
  /** 세울 칩과 줄을 그릴지 — ★두 번 세지 않는다★ 같은 인자로 두 번 부르면 갈릴
      자리가 생긴다(PC 사본과 같은 배선이다). */
  const assetChips = useMemo(
    () => timelineAssetFilters(assetPresent, assetFilter),
    [assetPresent, assetFilter],
  );
  const assetChipsVisible = useMemo(
    () => timelineAssetChipsVisible(assetChips, assetFilter),
    [assetChips, assetFilter],
  );
  /** 세울 [구분] 칩과 줄을 그릴지 — 위 자산군과 **같은 꼴**이다(두 번 세지 않는다). */
  const eventChips = useMemo(
    () => timelineEventFilters(eventPresent, eventFilter),
    [eventPresent, eventFilter],
  );
  const eventChipsVisible = useMemo(
    () => timelineEventSelectVisible(eventChips, eventFilter),
    [eventChips, eventFilter],
  );

  const loadFirstPage = useCallback(async () => {
    try {
      const { data } = await api.getMyTimeline({
        days,
        asset_class: timelineAssetParam(assetFilter),
        event_types: timelineEventParam(eventFilter),
        limit: 50,
      });
      setItems(data.items || []);
      setCursor(data.next_cursor);
      setHasMore(data.has_more);
      // ★첫 쪽에서만 담는다★ [더 보기] 는 같은 좁히기로 «더 옛 줄» 을 가져오는 것이라
      //   자산군 목록이 달라질 이유가 없는데, 여기서 다시 담으면 손가락 밑에서 칩 줄이
      //   움직인다(`loadMore` 에는 이 줄이 없다 — PC 와 같은 규칙이다).
      setAssetPresent(data.asset_classes);
      setEventPresent(data.events);
      setFetched(true);
      setFailNote(null);
    } catch (e) {
      // ★사유를 버리지 않는다★ 예전에는 `console.warn` 이 끝이라 화면에
      //   아무 말도 안 남았고, 고객은 기록이 없는 줄 알았다(조각 ㋯).
      console.warn('타임라인 로드 실패', e);
      setFetched(false);
      setFailNote(quoteFailNote(TIMELINE_ROUTE, e));
    } finally {
      setAttempted(true);
      setLoading(false);
      setRefreshing(false);
    }
  }, [assetFilter, eventFilter, days]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || !cursor) return;
    setLoadingMore(true);
    try {
      const { data } = await api.getMyTimeline({
        days,
        asset_class: timelineAssetParam(assetFilter),
        // ★[더 보기] 도 같은 좁히기를 실어야 한다★ 안 실으면 「매수정지」로 좁혀 둔
        //   목록 뒤에 온갖 줄이 이어 붙는다(칩은 여전히 「매수정지」로 눌려 있다).
        event_types: timelineEventParam(eventFilter),
        limit: 50,
        before: cursor,
      });
      setItems((prev) => [...prev, ...(data.items || [])]);
      setCursor(data.next_cursor);
      setHasMore(data.has_more);
    } catch (e) {
      console.warn('타임라인 추가 로드 실패', e);
    } finally {
      setLoadingMore(false);
    }
  }, [assetFilter, eventFilter, days, cursor, hasMore, loadingMore]);

  useEffect(() => {
    setItems([]);
    setCursor(null);
    setHasMore(false);
    setLoading(true);
    loadFirstPage();
  }, [loadFirstPage]);

  const onRefresh = () => {
    setRefreshing(true);
    setItems([]);
    setCursor(null);
    setHasMore(false);
    loadFirstPage();
  };

  // 검색 필터 적용 — ★술어는 이 화면이 짓지 않는다★ PC 「📜 내 기록」 타임라인 탭이
  // 같은 몸을 부른다(`src/lib/timelineListState.ts` 사본 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶).
  const filteredItems = useMemo(() => filterTimelineItems(items, searchQuery), [items, searchQuery]);

  const sections = useMemo(() => groupByBucket(filteredItems), [filteredItems]);

  /**
   * 빈 상태가 무엇을 **계좌 사실로** 말해도 되는지(조각 ㋯).
   * 예전에는 `filteredItems.length === 0` 하나로 갈라서, 조회가 막힌 것과
   * 정말 기록이 없는 것을 같은 문장으로 찍었다.
   */
  const emptyView = useMemo(
    () => timelineEmptyView({
      attempted,
      fetched,
      received: items.length,
      visible: filteredItems.length,
      searchQuery,
      days,
    }),
    [attempted, fetched, items.length, filteredItems.length, searchQuery, days],
  );

  const renderItem = ({ item }: { item: TimelineItem }) => {
    const icon = eventIcon(item.type, item.raw);
    const color = eventColor(item.type, item.raw);
    // 공백만 온 회는 이름이 빈 문자열이 된다 — 빈 알약이 서지 않도록 한 번 더 거른다.
    const assetName = assetClassLabel(item.asset_class);
    return (
      <TouchableOpacity style={styles.row} onPress={() => setSelectedItem(item)} activeOpacity={0.7}>
        <View style={[styles.iconBox, { backgroundColor: color + '22' }]}>
          <Ionicons name={icon as any} size={20} color={color} />
        </View>
        <View style={{ flex: 1 }}>
          {/* ★제목은 두 줄까지 선다(조각 ᵈʳᵛ-ᵗˡⁿᶠˡˡᶜᵘʳ¹ ㈟)★ 종전에는 `numberOfLines={1}` 이었다.
              그런데 이 제목은 서버가 「{종목} {구분} {수량}」 으로 만들어 보내는 글자라
              (`audit_service` 의 `title += _fill_qty_text(…)`), 한 줄에 안 들면 말줄임이
              ★맨 뒤의 수량을 먹는다★ — 고객이 「몇 개 샀는가」 를 읽는 바로 그 자리다.
              ★실측했다(`_measure_mobtlfill.cjs` · 폰폭 넷 × 글자배율 넷 × 내용 여섯)★
              `aaf82c1ca` 가 단위·통화를 세우면서 제목이 ★새로 잘리는 칸이 생겼다★ ::
              실감사로그에 27건 있는 13자 종목 `BTC/USDT:USDT` 는 360px·100% 에서도 잘린다.
              두 줄로 풀면 여섯 내용 × 열여섯 칸이 ★모두★ 안 잘린다(`_mobtlfill_measured.json`).
              ★보충줄(`subtitle`)은 안 건드렸다★ 그 줄은 열여섯 칸 전부에서 두 줄 클램프에
              한 줄로 들어간다 — 잘림 판정이 다 `false` 라 고칠 것이 0개다(§178).
              ★`titleRow` 의 `alignItems` 도 안 건드렸다★ `flex-start` 로 바꿔도 잘리는 칸이
              한 칸도 안 줄고(같이 쟀다), 한 줄짜리 제목인 줄의 시각까지 2px 옮긴다. */}
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
            <Text style={styles.time}>{timelineTimeText(item.ts)}</Text>
          </View>
          {/* ★보춘줄은 「차단」 줄에서만 세 줄까지 선다(조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㊌)★
              종전에는 `numberOfLines={2}` 붙박이었다. 그런데 2026-10-02 부터 이 줄에
              ⟪차단 사유⟫ 가 실렸고(`audit_service._blocked_reason`), 재니 `BLOCKED_LICENSE`
              46자는 260px·130% 부터(좁은 320px 기기는 115% 부터) ★셋째 줄★ 이다 —
              잘리는 꼬리가 하필 「보유분의 손절·익절은 계속 관리합니다.」 다.
              줄 수는 `lib/timelineRowSubtitleLines` 한 벌이 정하고(잴 표가 그 머리주석에 있다),
              「차단인가」 판정은 이 화면의 아이콘·색이 이미 부르는 `timelineBlockedRow`
              ★그 함수★ 다(새 판정 0개). ★차단이 아닌 줄은 0피셀★ — 체결·사유·활동
              기록은 종전 2줄 그대로다(시험이 못박는다). */}
          {!!item.subtitle && (
            <Text style={styles.subtitle} numberOfLines={timelineRowSubtitleLines(item.raw)}>
              {item.subtitle}
            </Text>
          )}
          {/* ★두 알약은 따로 선다(조각 ᵈʳᵛ-ᵗˡᵃᶜ¹ ⑵)★ 종전에는 이 줄 전체가 `!!item.asset_class`
              하나에 갇혀 있어, 자산군이 없는 회(`STRATEGY_PAUSE`·`onboarding_*` — 자산군은 감사
              meta 에만 실린다)에서는 안에 든 `inst #` 까지 0픽셀이 됐다. 즉 전략 일시정지 줄이
              **어느 계좌 것인지**가 폰에서만 안 보였다(PC 표는 두 칸이 따로라 이미 보인다).
              이제 각 알약이 제 값으로만 선다 — 둘 다 없으면 줄 자체가 없다. */}
          {(!!assetName || item.instance_id != null) && (
            <View style={styles.metaRow}>
              {/* ★영문 원문을 고객에게 내밀지 않는다(조각 ᵈʳᵛ-ᵗˡᵃᶜ)★ 종전에는 `item.asset_class` 를
                  그대로 찍어 이 알약에 `us_stock`·`kr_futures`·`spot` 이 섰다. 위 [자산군] 칩은 같은
                  값을 「해외주식」이라 부르므로, 고른 칩과 줄의 알약이 서로 다른 말을 했다.
                  이름은 이 앱의 자산군 한 벌(`assetClassLabel`)이 정한다 — 표 밖의 값은 원문을
                  그대로 돌려준다(§178 — 지어내지 않는다). */}
              {!!assetName && <Text style={styles.metaTag}>{assetName}</Text>}
              {item.instance_id != null && (
                <Text style={styles.metaTag}>inst #{item.instance_id}</Text>
              )}
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const renderSectionHeader = ({ section }: { section: Section }) => (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionHeaderText}>{section.title}</Text>
      <Text style={styles.sectionCount}>{section.data.length}건</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{ title: '전략 · 체결 타임라인', headerStyle: { backgroundColor: Colors.background } }}
      />

      {/* 필터 바 */}
      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {/* ★칩은 «내 기록에 있는 갈래» 만 선다★ (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ¹)
              표·차례·글자는 여전히 `lib/timelineListState.TIMELINE_ASSET_FILTERS` 한 벌이고
              (PC 사본과 같은 몸 · `check_qty_text_parity.py` 가 갈라지는 것을 막는다),
              그중 무엇을 세울지만 서버가 말해 준 `asset_classes` 가 고른다.
              좁힐 것이 하나뿐이면 칩도 구분선도 안 그린다 — 판정은 이웃 [🔐 접속 기록]
              화면과 같은 함수다(`timelineAssetChipsVisible` → `accessFilterVisible`).
              ★구분선을 같이 접는다★ 칩이 0개인데 선만 남으면 기간 칩 앞에 뜻 없는
              세로줄 하나가 선다(이 줄의 유일한 몫이 자산군↔기간을 가르는 것이다). */}
          {assetChipsVisible && assetChips.map((f) => (
            <TouchableOpacity
              key={f.id}
              style={[styles.chip, assetFilter === f.id && styles.chipActive]}
              onPress={() => setAssetFilter(f.id)}
            >
              <Text style={[styles.chipText, assetFilter === f.id && styles.chipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
          {assetChipsVisible && <View style={styles.divider} />}
          {TIMELINE_DAYS_OPTIONS.map((d) => (
            <TouchableOpacity
              key={d}
              style={[styles.chip, days === d && styles.chipActive]}
              onPress={() => setDays(d)}
            >
              <Text style={[styles.chipText, days === d && styles.chipTextActive]}>
                {d}일
              </Text>
            </TouchableOpacity>
          ))}
          {/* ★[구분]으로 좁히기 — 자리가 «기간 뒤» 인 것은 쟀기 때문이다★
              (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ¹ · `_measure_mobtlev.cjs` · 까닭은
              `lib/timelineListState.ts` 의 [구분] 머리주석에 표로 적었다.)
              이 줄은 가로 `ScrollView` 라 접히지 않고 **뒤가 화면 밖으로 밀린다** —
              구분을 자산군·기간 «앞» 에 두면 기간 칩 넷이 처음 화면에서 0개가 되어
              이미 되던 일(기간 고르기)을 뺏는다. 뒤에 두면 기간 칩 수가 지금과
              한 칸도 다르지 않다(쟀다).
              ★열일곱을 통째로 박지 않는다★ 서버 `events` 로 **내 기록에 있는 것만**
              세운다. 좁힐 것이 하나뿐이면 칩도 구분선도 안 그린다 — 판정은 자산군 칩과
              같은 함수다(`timelineEventSelectVisible` → `accessFilterVisible`).
              ★글자·차례·표는 PC 사본과 한 벌이다★ (`check_qty_text_parity.py`) */}
          {eventChipsVisible && <View style={styles.divider} />}
          {eventChipsVisible && eventChips.map((f) => (
            <TouchableOpacity
              key={f.value || 'all'}
              style={[styles.chip, eventFilter === f.value && styles.chipActive]}
              onPress={() => setEventFilter(f.value)}
              accessibilityRole="button"
              accessibilityState={{ selected: eventFilter === f.value }}
            >
              <Text style={[styles.chipText, eventFilter === f.value && styles.chipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* 검색 박스 */}
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={Colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            placeholder={TIMELINE_SEARCH_PLACEHOLDER}
            placeholderTextColor={Colors.textPlaceholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* 리스트 */}
      {loading ? (
        <View style={styles.skeletonList}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={styles.skeletonRow}>
              <Skeleton width={40} height={40} radius={20} />
              <View style={{ flex: 1, gap: Spacing.sm }}>
                <Skeleton width="55%" height={14} />
                <Skeleton width="85%" height={11} />
              </View>
            </View>
          ))}
        </View>
      ) : emptyView.showEmpty ? (
        <EmptyState
          icon={
            emptyView.tone === 'failed'
              ? 'cloud-offline-outline'
              : searchQuery
                ? 'search-outline'
                : 'time-outline'
          }
          title={emptyView.title ?? ''}
          description={
            // 사유는 지어내지 않는다 — `quoteFailNote` 가 만든 말을 그대로 붙인다.
            emptyView.showReason && failNote
              ? `${emptyView.description ?? ''}

${failNote}`
              : emptyView.description ?? undefined
          }
          actionLabel={emptyView.showRetry ? '다시 시도' : undefined}
          onAction={emptyView.showRetry ? () => { setLoading(true); void loadFirstPage(); } : undefined}
          style={styles.emptyBox}
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item, idx) => `${item.type}-${item.ts}-${idx}`}
          renderItem={renderItem}
          renderSectionHeader={renderSectionHeader}
          stickySectionHeadersEnabled
          contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 80 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerBox}>
                <ActivityIndicator color={Colors.primary} />
                <Text style={styles.footerText}>더 가져오는 중...</Text>
              </View>
            ) : !hasMore && items.length > 10 ? (
              <View style={styles.footerBox}>
                <Text style={styles.footerText}>· 끝 ·</Text>
              </View>
            ) : null
          }
        />
      )}

      {/* 상세 모달 */}
      <Modal
        visible={selectedItem !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedItem(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setSelectedItem(null)}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            {selectedItem && (
              <>
                <View style={styles.modalHeader}>
                  <View style={[styles.iconBox, { backgroundColor: eventColor(selectedItem.type, selectedItem.raw) + '22' }]}>
                    <Ionicons
                      name={eventIcon(selectedItem.type, selectedItem.raw) as any}
                      size={22}
                      color={eventColor(selectedItem.type, selectedItem.raw)}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalTitle}>{selectedItem.title}</Text>
                    {/* ★[구분]은 이 화면이 짓지 않는다★ 위의 [구분] 칩이 이미 `timelineEventLabel`
                        한 벌로 한국어를 적는다 — 여태 이 줄만 영문 원문(`STRATEGY_...`)이어
                        고객이 상세창의 구분을 칩 글자와 맞출 수 없었다. ★모르는 유형은
                        원문 그대로★(§178 · `default: return type || '-'`). */}
                    <Text style={styles.modalType}>{timelineEventLabel(selectedItem.type)}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setSelectedItem(null)}
                    style={styles.modalClose}
                    accessibilityRole="button"
                    accessibilityLabel="닫기"
                  >
                    <Ionicons name="close" size={20} color={Colors.textMuted} />
                  </TouchableOpacity>
                </View>

                <ScrollView style={{ maxHeight: 400 }} contentContainerStyle={{ padding: Spacing.lg }}>
                  {/* ★줄 표는 이 화면이 짓지 않는다★ `lib/timelineListState.timelineDetailRows`
                      한 벌이고 PC 「📜 내 기록」 타임라인 탭의 모달과 **같은 몸**이다
                      (조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶ⁱⁱⁱ · `check_qty_text_parity.py` 가 갈라지는 것을 막는다).
                      ★내는 줄은 종전과 같다★ 글자·순서·빈 칸을 거르는 조건이 그대로다. */}
                  {timelineDetailRows(selectedItem, selectedItem.ts ?? '-').map((r) => (
                    <DetailRow key={r.label} label={r.label} value={r.value} />
                  ))}

                  <View style={styles.rawBox}>
                    <Text style={styles.rawLabel}>{TIMELINE_DETAIL_RAW_LABEL}</Text>
                    <Text style={styles.rawJson}>
                      {JSON.stringify(selectedItem.raw, null, 2)}
                    </Text>
                  </View>
                </ScrollView>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  filterBar: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.background,
  },
  filterRow: { paddingHorizontal: Spacing.lg, gap: 6, alignItems: 'center' },
  chip: {
    paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: Colors.surface, borderRadius: Radius.pill,
    borderWidth: 1, borderColor: Colors.border, marginRight: 6,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: FontWeight.medium },
  chipTextActive: { color: Colors.textPrimary },
  divider: { width: 1, height: 20, backgroundColor: Colors.border, marginHorizontal: 6 },

  sectionHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 6, paddingHorizontal: Spacing.xs,
    backgroundColor: Colors.background,
    marginTop: Spacing.sm,
  },
  sectionHeaderText: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  sectionCount: { color: Colors.textMuted, fontSize: FontSize.xs },

  row: { flexDirection: 'row', gap: 12, padding: Spacing.lg, backgroundColor: Colors.surface, borderRadius: Radius.md },
  iconBox: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.semibold, flex: 1 },
  time: { color: Colors.textMuted, fontSize: FontSize.xs, marginLeft: 8 },
  subtitle: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 2 },
  metaRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  metaTag: {
    fontSize: FontSize.xxs, color: Colors.textMuted, backgroundColor: Colors.background,
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4,
  },
  separator: { height: Spacing.sm },

  emptyBox: { flex: 1, justifyContent: 'center' },

  // 로딩 스켈레톤
  skeletonList: { flex: 1, padding: Spacing.lg, gap: Spacing.base },
  skeletonRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    padding: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
  },

  footerBox: { paddingVertical: 16, alignItems: 'center', gap: 8 },
  footerText: { color: Colors.textMuted, fontSize: FontSize.xs },

  // 검색 박스
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginHorizontal: Spacing.lg,
    marginTop: 8,
  },
  searchInput: {
    flex: 1,
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    paddingVertical: 0,
  },

  // 상세 모달
  modalBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlayScrim,
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 30,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  modalTitle: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  modalType: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  modalClose: { padding: 4 },

  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border + '40',
  },
  detailLabel: { color: Colors.textMuted, fontSize: FontSize.sm, flex: 1 },
  detailValue: { color: Colors.textPrimary, fontSize: FontSize.sm, flex: 2, textAlign: 'right' },

  rawBox: {
    marginTop: Spacing.lg,
    padding: Spacing.md,
    backgroundColor: Colors.background,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rawLabel: { color: Colors.textMuted, fontSize: FontSize.xs, marginBottom: 6 },
  rawJson: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    fontFamily: 'monospace',
  },
});
