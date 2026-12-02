// 🔔 알림 화면 (v9.4 — 감사 로그 + 저장된 알림, 읽음은 서버 기준 ∪ 로컬)
//
// 백엔드 /api/notifications 에서 ScheduledStrategy 실주문 감사 로그 → 알림 변환
// ★읽음은 이제 서버에도 있다(조각 ⓜ-1)★ 「모두 읽음」·「읽음 초기화」는 서버의
//   기준 시각(`read_at`)을 옮긴다. 기기를 바꾸거나 앱을 다시 깔아도 읽음이 남고,
//   PC 알림함과 같은 기준을 쓴다. 한 건씩 누른 읽음은 아직 이 기기에만 남는다
//   (`AsyncStorage`) — 그래서 화면은 둘의 **합집합**을 쓴다.

import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Platform,
  RefreshControl, ActivityIndicator, Alert, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { EmptyState, Skeleton } from '@/src/ui';
import api, { type NotificationItem } from '../src/api/client';
import { subscribeNotificationReceived } from '../src/lib/notificationBus';
import { notificationsFailNote, NOTIFICATIONS_FAIL_TITLE } from '../src/lib/recordsFailNote';
import {
  effectiveReadIds,
  isReadSyncOk,
  mergeReadIdsForWrite,
  newestTimestamp,
  parseStoredReadIds,
  readSyncFailNote,
  NOTIFICATION_READ_KEY,
  READ_STATE_LOAD_FAIL_NOTE,
  READ_STATE_SAVE_FAIL_NOTE,
} from '../src/lib/notificationsRead';
import {
  notificationCountsState,
  notificationPartialNote,
  NOTIFICATION_LIMIT_STEPS,
} from '../src/lib/notificationCounts';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { NOTIFICATION_COUNTS_NOTE_LINE_HEIGHTS } from '../src/lib/notificationCountsNoteLineHeight';
import { NOTIFICATION_ROW_LINE_HEIGHTS } from '../src/lib/notificationRowLineHeight';
import { notificationRowBodyLines } from '../src/lib/notificationRowBodyLines';
import {
  NOTIFICATION_KINDS,
  NOTIFICATION_KIND_LABEL,
  filterByNotificationKind,
  notificationKind,
  notificationKindEmptyNote,
  notificationKindChipText,
  notificationKindCounts,
  NOTIFICATION_KIND_TRUNCATED_TAIL,
  type NotificationKind,
} from '../src/lib/notificationKindFilter';

// ★키는 한 벌이다★ 배지를 세는 자리(`src/hooks/useNotificationUnread`)도 같은 키를
// 읽는다 — 사본을 두면 한쪽만 고쳐지는 날 배지와 목록의 「안 읽음」이 갈린다.
const READ_KEY = NOTIFICATION_READ_KEY;

const ICON: Record<NotificationItem['type'], keyof typeof Ionicons.glyphMap> = {
  execution: 'swap-horizontal',
  target: 'trending-up',
  stop_loss: 'trending-down',
  system: 'settings',
  signal: 'notifications',
};

const COLOR: Record<NotificationItem['type'], string> = {
  execution: Colors.success,
  target: Colors.profit,
  stop_loss: Colors.loss,
  system: Colors.warning,
  signal: Colors.info,
};

// ★§178 정직 원칙 — `buildDemo()` 제거됨★
//   과거 이 화면은 `api.getNotifications()` 가 실패하면 catch 에서
//   **가짜 체결 알림**을 사용자 본인의 알림인 것처럼 표시했다:
//     "매수 체결 — 삼성전자 5주 @ 279,000원"
//     "목표수익 도달 — 매도 체결 · 손익 +12000 (+1.37%)"
//     "손절 매도 체결 — 카카오 3주 · 손익 -8500 (-2.10%)"
//   일어난 적 없는 매매와 손익을 사용자가 자기 거래로 믿을 수 있는 상태였다.
//   알림은 실주문 체결의 기록이므로 **절대 지어내선 안 된다.**

function fmtRelative(ts: string | null): string {
  if (!ts) return '';
  const date = new Date(ts);
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return '방금 전';
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
  if (diff < 30 * 86400) return `${Math.floor(diff / 86400)}일 전`;
  return date.toISOString().slice(0, 10);
}

export default function NotificationsScreen() {
  // ★큰글씨 고객의 줄 높이★ RN 은 `fontSize` 만 시스템 배율로 곱하고 `StyleSheet` 의
  //   `lineHeight` 는 안 곱한다 — 건수 고지 다섯 자리가 배율을 올리면 붙었다.
  //   밑수는 `src/lib/notificationCountsNoteLineHeight` 한 곳에만 적는다.
  const { fontScale } = useWindowDimensions();
  const countsNoteLH = {
    lineHeight: scaledLineHeight(NOTIFICATION_COUNTS_NOTE_LINE_HEIGHTS.countsNote, fontScale),
  };
  // ★알림 «본문» 은 고지와 밑수가 다르다★ fs 12 / lh 18 (1.5000) — 제목이 갈래만
  //   적고 종목·수량·단가·실패 사유·손익은 전부 이 줄에 실린다.
  //   밑수는 `src/lib/notificationRowLineHeight` 한 곳에만 적는다.
  const rowMessageLH = {
    lineHeight: scaledLineHeight(NOTIFICATION_ROW_LINE_HEIGHTS.rowMessage, fontScale),
  };
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  // ★종류 칩(조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³)★ 읽음 칩과 «따로» 산다 — PC 알림함이 그 꼴이고,
  //   「안 읽은 손절」처럼 둘을 겹쳐 물을 수 있어야 한다. `null` 은 전체다.
  const [kind, setKind] = useState<NotificationKind | null>(null);
  const [loadError, setLoadError] = useState(false);
  // ★이 기기의 읽음 표시를 못 읽은 회를 쥔다(조각 ᵈʳᵛ-h⁴ᵉ)★ 종전에는 `catch {}` 가
  //   이것을 버려, 한 건씩 읽어 둔 알림이 전부 다시 「안 읽음」으로 그려지는데도
  //   화면이 한 줄도 말하지 않았다. 사유가 아니라 «무엇을 잃었는지» 를 적는다.
  const [readLoadFailed, setReadLoadFailed] = useState(false);
  // ★이 기기에 읽음 표시를 못 «저장한» 회를 쥔다(조각 ᵈʳᵛ-h⁴ᶠ)★ 종전에는
  //   `persistReadState` 의 `catch {}` 가 이것을 버려, 화면은 읽음으로 그려 놓고
  //   다음에 열면 도로 안 읽음인 것을 고객이 영문도 모른 채 겪었다.
  const [readSaveFailed, setReadSaveFailed] = useState(false);
  // ★사유를 버리지 않는다(조각 ㋿¹⁴⁹)★ 종전에는 `catch {}` 가 예외를 인자로 받지도
  //   않아 `인증 만료`·`API Error: 500`·절전 기상 안내가 전부 「네트워크·서버 상태를
  //   확인」 한 마디로 뭉개졌다. 세션이 끊긴 고객은 당겨도 안 풀린다(§178).
  const [loadFail, setLoadFail] = useState<string>('');
  // 서버에 요청한 상한. 라우트는 500 까지 받는다(`notifications.py:70`).
  const [limit, setLimit] = useState<number>(NOTIFICATION_LIMIT_STEPS[0]);
  // ★서버가 「저장된 알림을 못 읽어 빠졌다」고 한 회의 한 줄(조각 ᵈʳᵛ-h⁴ᵐ¹ᵉ³ᶜ)★
  //   그 회에 라우트는 **200** 으로 감사 로그만 준다 — 즉 `loadError` 가 아니다.
  //   이 줄이 없으면 짧아진 목록이 온전해 보이고, 남은 것이 0건이면 화면이
  //   「알림이 없습니다」라고 **거짓을** 말한다(§178).
  const [partialNote, setPartialNote] = useState<string | null>(null);

  const loadReadState = async () => {
    try {
      const raw = await AsyncStorage.getItem(READ_KEY);
      if (raw) setReadIds(new Set(JSON.parse(raw) as string[]));
      setReadLoadFailed(false);
    } catch {
      // 저장소가 던졌거나 담긴 값이 깨졌다. 둘 다 「이 기기 몫을 못 읽었다」이고,
      // 그 회에 화면은 읽은 것을 안 읽음으로 그린다 — 그 사실을 화면에 남긴다.
      setReadLoadFailed(true);
    }
  };

  /** 저장에 성공했는가. 부르는 자리마다 «잃는 것이 있는지» 가 달라 판정을 넘긴다. */
  const persistReadState = async (next: Set<string>): Promise<boolean> => {
    try {
      await AsyncStorage.setItem(READ_KEY, JSON.stringify([...next]));
      return true;
    } catch {
      // 저장소가 던졌다. 사유는 영어 그대로라 싣지 않고, 잃은 것만 화면에 남긴다.
      return false;
    }
  };

  const load = useCallback(async () => {
    setLoadError(false);
    setLoadFail('');
    try {
      const r = await api.getNotifications(30, limit);
      setItems(r.data.items);
      setPartialNote(notificationPartialNote(r.data));
    } catch (e) {
      // ★§178★ 가짜 체결 알림으로 대체하지 않는다 — 실패는 실패로 표시.
      setItems([]);
      setLoadError(true);
      setLoadFail(notificationsFailNote(e));
      // 통째로 못 받은 회다 — 「일부가 빠졌다」는 지난 회의 말이라 지운다.
      setPartialNote(null);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    loadReadState();
    load();
  }, [load]);

  // 이 화면이 떠 있는 동안 푸시가 도착하면 자동으로 목록을 다시 조회한다.
  useEffect(() => {
    const unsubscribe = subscribeNotificationReceived(() => {
      load();
    });
    return unsubscribe;
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  /**
   * 한 건씩 누른 읽음을 쓰기 직전에 저장소를 **다시 읽어 합쳐서** 쓴다
   * (조각 ᵈʳᵛ-h⁴ᵍ). 화면이 든 `readIds` 만 통째로 쓰면, `loadReadState` 가 실패한
   * 회에 그 집합이 비어 있어 저장소의 옛 읽음 표시가 방금 누른 한 건으로 갈린다.
   * ★다시 읽기가 «던지면» 아예 쓰지 않는다★ 옛 표시가 있는지조차 모르는데 쓰면
   * 지우는 것이 되므로, 지키는 쪽을 고르고 「저장하지 못했다」고 말한다(§178).
   */
  const persistMergedReadState = async (next: Set<string>): Promise<boolean> => {
    let stored: Set<string>;
    try {
      stored = parseStoredReadIds(await AsyncStorage.getItem(READ_KEY));
    } catch {
      return false;
    }
    return persistReadState(mergeReadIdsForWrite(stored, next));
  };

  const markRead = async (id: string) => {
    if (readIds.has(id)) return;
    const next = new Set(readIds);
    next.add(id);
    setReadIds(next);
    setReadSaveFailed(!(await persistMergedReadState(next)));
  };

  // ★서버에 먼저 남기고, 남았을 때만 이 기기에도 적는다★
  //   순서를 뒤집으면 저장에 실패해도 화면은 「모두 읽음」이 되고, 고객은 다음에
  //   열었을 때 그대로 남아 있는 것을 두 번 겪는다(§178).
  const markAllRead = async () => {
    const until = newestTimestamp(items);
    let res = null;
    let err: unknown = null;
    try {
      res = (await api.markAllNotificationsRead(until)).data;
    } catch (e) {
      err = e;
    }
    if (!isReadSyncOk(res)) {
      Alert.alert('모두 읽음 처리를 못 했습니다', readSyncFailNote(res, err));
      return;
    }
    const next = new Set(items.map((i) => i.id));
    setReadIds(next);
    // ★여기만 실패를 말하지 않는다(조각 ᵈʳᵛ-h⁴ᶠ)★ 기준 시각이 **서버에 이미 남았고**
    //   다음에 열 때 서버가 준 `read` 가 그대로 읽음으로 칠한다 — 잃는 것이 없다.
    await persistReadState(next);
    setReadSaveFailed(false);
    await load();
  };

  const clearReadState = async () => {
    Alert.alert('읽음 상태 초기화', '모든 알림을 다시 안 읽음으로 표시할까요?', [
      { text: '취소', style: 'cancel' },
      {
        text: '초기화', style: 'destructive',
        onPress: async () => {
          let res = null;
          let err: unknown = null;
          try {
            res = (await api.resetNotificationsRead()).data;
          } catch (e) {
            err = e;
          }
          if (!isReadSyncOk(res)) {
            // ★방향을 그대로 싣는다★ 이 갈래가 실패하면 서버 읽음 기준이 그대로
            //   남아 계속 「읽음」이다 — 「안 읽음」이라 말하면 사심과 반대다(§178).
            Alert.alert('읽음 상태를 되돌리지 못했습니다', readSyncFailNote(res, err, 'reset'));
            return;
          }
          setReadIds(new Set());
          // ★여기는 말해야 한다★ 저장에 실패하면 저장소에 **옛 읽음 표시가 그대로**
          //   남아, 초기화했는데 다음에 열면 읽음이 도로 붙는다(방향만 반대다).
          setReadSaveFailed(!(await persistReadState(new Set())));
          await load();
        },
      },
    ]);
  };

  // 서버 기준(항목의 `read`)과 이 기기의 로컬 읽음을 합친다.
  const mergedReadIds = effectiveReadIds(items, readIds);
  // 읽음 → 종류 순으로 겹쳐 거른다(순서는 결과를 안 바꾼다).
  // ★읽음까지 거른 이 목록이 «종류 칩 건수» 의 밑감이다(조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³¹²)★
  //   칩에 적는 수는 「그 칩을 누르면 보일 줄 수」여야 한다 — [안 읽음] 을 켠 회에
  //   전체 기준으로 세면 「손절·실패 3」인데 목록이 0줄인 회가 생긴다(§178).
  const byRead = filter === 'unread' ? items.filter((i) => !mergedReadIds.has(i.id)) : items;
  const filtered = filterByNotificationKind(byRead, kind);
  // 받아 온 것이 **하나도 없는데** 서버가 「빠뜨렸다」고 한 회. 그 회의 빈 상태는
  // 「알림이 없습니다」가 아니라 서버가 준 사유를 말해야 한다(§178).
  const partialEmpty = partialNote !== null && items.length === 0;
  // ★§178★ 조회가 실패했으면 칩·배지에 숫자를 찍지 않는다 — '안 읽음 0' 은
  // '읽을 것이 없다' 로 읽히고, 알림은 실주문 체결의 기록이다.
  const counts = notificationCountsState({
    loadError, items, readIds: mergedReadIds, limit, partial: partialNote !== null,
  });
  // ★골라서 0건인 것을 「알림이 없다」로 말하지 않는다(§178)★ 칩을 켜 둔 것을 잊은
  //   고객이 「알림이 안 온다」로 읽으면 실제로 온 체결을 못 본다.
  // ★그리고 «잘린 창» 을 기간 전부로 말하지 않는다(조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³¹)★ 상한은
  //   100건부터다 — 브리핑이 하루 두 줄씩 쌓이는 계정은 30일이면 그것을 넘긴다.
  //   그 밖에 있는 손절을 「없다」고 하면 고객은 [더 보기] 를 누르지 않고 화면을 닫는다.
  //   조회가 실패한 회(`kind: 'unknown'`)는 건수를 모르니 종전 문구 그대로 둔다.
  const kindEmptyNote = notificationKindEmptyNote(
    kind,
    filter === 'unread',
    counts.kind === 'counts' ? { truncated: counts.truncated, total: counts.total } : null,
  );
  // 잘린 회의 「그보다 더 있을 수 있습니다.」는 제목이 아니라 설명 자리에 선다.
  const kindEmptyTail =
    kindEmptyNote !== null && counts.kind === 'counts' && counts.truncated && counts.total > 0
      ? NOTIFICATION_KIND_TRUNCATED_TAIL
      : null;
  const unread = counts.kind === 'counts' ? counts.unread : 0;
  // ★칩에 건수를 적는다(조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ³³¹²)★ PC 알림함은 `{f.label} {n}{scope.suffix}`
  //   로 이미 적는다. 폰 고객만 「내 손절이 있나」를 알려면 칩 다섯을 **하나씩 눌러**
  //   목록이 비는지 확인해야 했다 — 다섯 번 눌러야 답이 나오는 질문이었다.
  //   ★표식(`+`)은 머리말 숫자와 «같은 한 벌»(`counts.suffix`)을 쓴다★ 같이 붙고 같이
  //   사라진다. 조회가 실패한 회는 `null` 이라 칩도 숫자를 안 찍는다(§178).
  const kindCounts = notificationKindCounts(byRead);

  if (loading) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ headerShown: false }} />
        <View style={styles.header}>
          <View style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </View>
          <Text style={styles.title}>알림</Text>
        </View>
        <View style={styles.skeletonList}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={styles.skeletonRow}>
              <Skeleton width={36} height={36} radius={18} />
              <View style={{ flex: 1, gap: Spacing.sm }}>
                <Skeleton width="55%" height={13} />
                <Skeleton width="85%" height={11} />
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />

      {/* 헤더 */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>알림</Text>
        {counts.badgeText !== null && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{counts.badgeText}</Text>
          </View>
        )}
      </View>

      {/* 필터 + 액션 */}
      <View style={styles.toolbar}>
        <View style={styles.tabRow}>
          {(['all', 'unread'] as const).map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.tab, filter === f && styles.tabActive]}
              onPress={() => setFilter(f)}
            >
              <Text style={[styles.tabText, filter === f && styles.tabTextActive]}>
                {f === 'all' ? `전체 ${counts.totalText}` : `안 읽음 ${counts.unreadText}`}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity onPress={markAllRead} disabled={!counts.canMarkAllRead}>
          <Text style={[styles.actionLink, !counts.canMarkAllRead && { opacity: 0.4 }]}>
            모두 읽음
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={clearReadState}>
          <Text style={styles.actionLink}>읽음 초기화</Text>
        </TouchableOpacity>
      </View>

      {/* 종류 칩 — 이름·순서의 정본은 PC 알림함이고 아이콘·색은 이 화면의 표다. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.kindRow}
        contentContainerStyle={styles.kindRowInner}
      >
        <TouchableOpacity
          style={[styles.kindChip, kind === null && styles.kindChipActive]}
          onPress={() => setKind(null)}
        >
          <Text style={[styles.kindChipText, kind === null && styles.tabTextActive]}>
            {notificationKindChipText('전체', byRead.length, counts.suffix)}
          </Text>
        </TouchableOpacity>
        {NOTIFICATION_KINDS.map((k) => (
          <TouchableOpacity
            key={k}
            style={[styles.kindChip, kind === k && styles.kindChipActive]}
            onPress={() => setKind(kind === k ? null : k)}
          >
            <Ionicons
              name={ICON[k]}
              size={12}
              color={kind === k ? Colors.textPrimary : COLOR[k]}
            />
            <Text style={[styles.kindChipText, kind === k && styles.tabTextActive]}>
              {notificationKindChipText(NOTIFICATION_KIND_LABEL[k], kindCounts[k], counts.suffix)}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {counts.kind === 'unknown' && (
        /* ★`countsNote` 는 `countsNoteRow`(가로) 안에서 「남는 너비를 먹는다」는 뜻으로
           `flex: 1` 을 갖는다. 여기는 그 행 «밖» — 세로 컨테이너의 직계 자식이다.
           세로 자리에서 `flex: 1` 은 `flexBasis: 0` 이라 높이가 내용이 아니라 «남는
           공간»으로 정해지고, 옆의 목록(`flex: 1`)과 화면을 반씩 나눠 가진다.
           조회 실패 사유 한 줄이 화면 절반을 먹고 목록이 반토막 난다 → `flex: 0`. */
        <Text style={[styles.countsNote, styles.countsNoteSolo, countsNoteLH]}>{counts.reason}</Text>
      )}
      {partialNote !== null && (
        /* ★`countsNoteSolo` 와 같은 이유로 `flex: 0` 이다★ 세로 자리에서 `flex: 1` 은
           높이를 «남는 공간» 으로 잡아 이 한 줄이 화면 절반을 먹는다. */
        <Text style={[styles.countsNote, styles.countsNoteSolo, countsNoteLH]}>⚠ {partialNote}</Text>
      )}
      {readLoadFailed && (
        /* ★`countsNoteSolo` 와 같은 이유로 `flex: 0` 이다★ 세로 자리에서 `flex: 1` 은
           높이를 «남는 공간» 으로 잡아 이 한 줄이 화면 절반을 먹는다. */
        <Text style={[styles.countsNote, styles.countsNoteSolo, countsNoteLH]}>{READ_STATE_LOAD_FAIL_NOTE}</Text>
      )}
      {readSaveFailed && (
        /* ★`countsNoteSolo` 와 같은 이유로 `flex: 0` 이다★ */
        <Text style={[styles.countsNote, styles.countsNoteSolo, countsNoteLH]}>{READ_STATE_SAVE_FAIL_NOTE}</Text>
      )}
      {counts.kind === 'counts' && counts.note !== null && (
        <View style={styles.countsNoteRow}>
          <Text style={[styles.countsNote, countsNoteLH]}>{counts.note}</Text>
          {counts.nextLimit !== null && (
            <TouchableOpacity onPress={() => setLimit(counts.nextLimit as number)}>
              <Text style={styles.actionLink}>
                {`더 보기 (${counts.nextLimit.toLocaleString()}건까지)`}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <ScrollView
        style={{ flex: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
      >
        {filtered.length === 0 ? (
          /* ★빠진 것이 있다고 서버가 말한 회에 「없습니다」라고 하지 않는다(§178)★
             그 회는 조회가 «성공» 이라 `loadError` 가 거짓인데, 목록은 감사 로그
             몫뿐이라 비어 있을 수 있다. 종전에는 그대로 「알림이 없습니다 ·
             예약 매매 실주문이 체결되면 여기에 자동으로 표시됩니다」가 떴다 —
             브리핑·마감 요약·이상 변동·보유종목 도달이 **못 실려 온 것**인데
             고객은 「올 것이 없었다」로 읽는다. 말은 새로 짓지 않고 조회 실패와
             같은 제목(`NOTIFICATIONS_FAIL_TITLE`)에 **서버가 준 사유**를 싣는다.
             ★[안 읽음] 칩이 비운 회에는 안 바꾼다★ 받아 온 것이 있는데 다 읽은
             것이라면 「안 읽은 알림이 없습니다」가 참이다. 그 회의 ⚠ 는 위 배너가
             이미 들고 있다 — 여기서 또 말하면 다 읽은 것을 실패로 읽는다. */
          <EmptyState
            icon={loadError || partialEmpty ? 'cloud-offline-outline' : filter === 'unread' ? 'checkmark-done-outline' : 'notifications-off-outline'}
            title={
              loadError || partialEmpty
                ? NOTIFICATIONS_FAIL_TITLE
                : kindEmptyNote !== null
                  ? kindEmptyNote
                  : filter === 'unread' ? '안 읽은 알림이 없습니다' : '알림이 없습니다'
            }
            description={
              loadError
                ? loadFail
                : partialEmpty
                  ? partialNote
                  : kindEmptyTail !== null
                    ? kindEmptyTail
                    : '예약 매매 실주문이 체결되면 여기에 자동으로 표시됩니다.'
            }
            style={styles.emptyBox}
          />
        ) : (
          filtered.map((n) => {
            const isRead = mergedReadIds.has(n.id);
            // ★모르는 종류가 와도 빈 아이콘을 그리지 않는다★ 종전에는 `ICON[n.type]`
            //   를 바로 찾아 써서, 서버가 종류를 하나 늘리는 날 이름이 `undefined` 였다.
            const rowKind = notificationKind(n.type);
            return (
              <TouchableOpacity
                key={n.id}
                style={[styles.row, !isRead && styles.rowUnread]}
                onPress={() => markRead(n.id)}
              >
                <View style={[styles.iconBox, { backgroundColor: COLOR[rowKind] + '20' }]}>
                  <Ionicons name={ICON[rowKind]} size={18} color={COLOR[rowKind]} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.rowTop}>
                    <Text style={[styles.rowTitle, !isRead && { fontWeight: FontWeight.bold }]}>
                      {n.title}
                    </Text>
                    <Text style={styles.rowTime}>{fmtRelative(n.timestamp)}</Text>
                  </View>
                  {/* ★몇 줄까지 보여 주는가는 «무슨 알림인가» 로 갈린다(조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㈐)★
                      붙박이 2줄이 ⟪차단⟫ 줄의 사유를 잘랐다 — 라이선스 갈래는 안 읽은
                      알림 폭(268px)에서 100% 부터 3줄이다(`notificationRowBodyLines`
                      머리주석의 실측 표). 공지·브리핑은 길이를 모르므로 2줄 그대로다. */}
                  <Text
                    style={[styles.rowMessage, rowMessageLH]}
                    numberOfLines={notificationRowBodyLines(n.raw_result)}
                  >
                    {n.message}
                  </Text>
                  {n.strategy && <Text style={styles.rowStrategy}>{n.strategy}</Text>}
                </View>
                {!isRead && <View style={styles.unreadDot} />}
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

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: Platform.OS === 'ios' ? 50 : 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
  },
  backBtn: { paddingRight: 8 },
  title: { fontSize: FontSize.lg, color: Colors.textPrimary, fontWeight: FontWeight.bold, flex: 1 },
  badge: {
    backgroundColor: Colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.pill,
    minWidth: 24,
    alignItems: 'center',
  },
  badgeText: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.bold },

  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
  },
  tabRow: { flexDirection: 'row', flex: 1, gap: 6 },
  tab: {
    paddingHorizontal: 12, paddingVertical: 6,
    backgroundColor: Colors.inputBg, borderRadius: Radius.pill,
  },
  tabActive: { backgroundColor: Colors.primary },
  tabText: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.medium },
  tabTextActive: { color: Colors.textPrimary, fontWeight: FontWeight.bold },
  actionLink: { color: Colors.primary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },

  // 종류 칩 줄. 다섯 + 전체라 좁은 기기·큰글씨에서 넘치므로 «가로 스크롤» 이다.
  kindRow: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: Colors.borderDark },
  kindRowInner: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm,
  },
  kindChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: Colors.inputBg, borderRadius: Radius.pill,
  },
  kindChipActive: { backgroundColor: Colors.primary },
  kindChipText: { color: Colors.textMuted, fontSize: FontSize.xs, fontWeight: FontWeight.medium },

  // 칩이 '—' 이거나 '+' 일 때 그 이유를 바로 밑에 적는다 (§178).
  countsNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingRight: Spacing.lg,
  },
  // ★줄 높이는 여기 없다★ 배율을 따라가야 해서 화면이 `countsNoteLH` 로 얹는다
  //   (`src/lib/notificationCountsNoteLineHeight`).
  countsNote: {
    flex: 1,
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
  },
  // 같은 글줄을 `countsNoteRow` «밖»(세로 자리)에 쓸 때 짝으로 겹쳐 쓴다.
  // 가로 전용 `flex: 1` 을 되돌리지 않으면 글줄이 남는 높이를 먹는다 (2026-09-17).
  countsNoteSolo: { flex: 0 },

  row: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    paddingVertical: 14,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
    alignItems: 'center',
  },
  rowUnread: { backgroundColor: Colors.surface },
  iconBox: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
  },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  rowTitle: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.semibold, flex: 1, marginRight: 8 },
  rowTime: { color: Colors.textMuted, fontSize: FontSize.xs },
  // ★줄 높이는 여기 없다★ 배율을 따라가야 해서 화면이 `rowMessageLH` 로 얹는다
  //   (`src/lib/notificationRowLineHeight`).
  rowMessage: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 4 },
  rowStrategy: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 2, fontStyle: 'italic' },
  unreadDot: {
    width: 8, height: 8, borderRadius: 4,
    backgroundColor: Colors.primary,
  },

  emptyBox: { marginTop: Spacing.huge },

  // 로딩 스켈레톤
  skeletonList: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderDark,
  },
});
