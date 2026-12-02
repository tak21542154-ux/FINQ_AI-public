// 🏛 거래소 정보 (v9.3) — KRX + NXT 시장시간 + 수수료 + 회원 증권사

import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Skeleton, EmptyState } from '@/src/ui';
import api, { type VenueDto } from '../src/api/client';
import { brokerLabel } from '../src/lib/brokerLabel';
import { scaledLineHeight } from '../src/lib/scaledLineHeight';
import { SESSION_CAVEAT_LINE_HEIGHTS } from '../src/lib/sessionCaveatLineHeight';
// ★큰글씨 고객의 줄 높이★ 이 화면 두 자리는 fs 11 / lh 16 이라 115% 에서 이미 한글
// 줄상자(1.3)를 밑돌아 줄끼리 붙었다. 폭(317·312)·갈래별 줄 수 실측과 «왜 이 줄이
// 안 읽히면 화면의 수수료를 제가 낼 값으로 믿는가» 는 `lib/venuesLineHeight` 머리주석에
// 있다. ★위 `SESSION_CAVEAT_LINE_HEIGHTS` 와 합치지 않았다★ 밑수도 폭도 다른 띠다.
import {
  VENUES_CARD_LINE_HEIGHTS, VENUES_DISCLAIMER_LINE_HEIGHTS, VENUES_INTRO_LINE_HEIGHT,
} from '../src/lib/venuesLineHeight';
import {
  venuesViewState, nxtMemberChips, nxtMemberMoreText, venueHoursTodayView,
} from '../src/lib/venuesState';

// ★데모 표를 지웠다(2026-08-28)★ 여기에는 `DEMO_VENUES` 3줄과 `DEMO_MEMBERS`
// 8곳이 박혀 있었고, `load()` 의 `catch` 가 조회 실패 때 그것을 **실제 거래소
// 사실로** 그려 넣었다. 서버 라우트(`app/api/routes/venues.py:16`)는 정적 목록을
// 그대로 돌려주므로 정상 응답이 비지 않는다 — 즉 그 표가 뜨는 순간은 언제나
// '못 읽은 때' 였고, 장중에도 「폐장」·근거 0 인 수수료·회원 증권사 8곳이
// 사실처럼 찍혔다. 이제 못 읽으면 **사유를 말하고 아무 값도 그리지 않는다**(§178).
// 판정과 문구는 `src/lib/venuesState.ts` 에 있다(테스트로 못 박음).

export default function VenuesScreen() {
  // 큰글씨 고객의 휴장일 단서 줄 높이를 배율만큼 같이 키운다(`lib/sessionCaveatLineHeight`).
  const { fontScale } = useWindowDimensions();
  // ★자리마다 따로 든다★ 두 값이 같아도 셈(폭)이 달라, 한쪽이 바뀔 때 나머지가
  //   끌려가면 안 된다 — `lib/venuesLineHeight` 의 ⓐ317(카드 안 · 왼쪽 테두리 3)
  //   · ⓑ312(고지 상자 · 테두리 없음).
  const cardDescLH = {
    lineHeight: scaledLineHeight(VENUES_CARD_LINE_HEIGHTS.cardDesc, fontScale),
  };
  const disclaimerTextLH = {
    lineHeight: scaledLineHeight(VENUES_DISCLAIMER_LINE_HEIGHTS.disclaimerText, fontScale),
  };
  // ★맨 위 안내 줄도 같이 키운다★ 셈이 또 다르다 — 바깥 여백이 0건이고 자신의
  //   `padding: Spacing.lg`(12)만 깎아 **336px** 이다(`lib/venuesLineHeight` ⓒ).
  //   밑수도 다르다(fs 12 / lh 20 · 1.6667) — 위 두 벌(1.4545)과 합치지 않았다.
  const introLH = { lineHeight: scaledLineHeight(VENUES_INTRO_LINE_HEIGHT, fontScale) };
  const router = useRouter();
  const [venues, setVenues] = useState<VenueDto[]>([]);
  const [members, setMembers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // 마지막 조회가 던진 값 · 한 번이라도 읽는 데 성공했는가.
  const [error, setError] = useState<unknown>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.getVenues();
      setVenues(r.data.venues);
      setMembers(r.data.nxt_member_brokers);
      setLoaded(true);
      setError(null);
    } catch (e) {
      // ★사유를 버리지 않는다★ 예외는 이미 서버/클라이언트가 지은 말을 들고 있다.
      setError(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.backBtn}>
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </View>
          <Text style={styles.headerTitle}>🏛 거래소 정보</Text>
          <View style={{ width: 30 }} />
        </View>
        <View style={styles.skeletonList}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.skeletonCard}>
              <View style={styles.skeletonCardHead}>
                <Skeleton width={120} height={16} />
                <Skeleton width={56} height={18} radius={Radius.pill} />
              </View>
              <Skeleton width="45%" height={11} style={{ marginTop: Spacing.md }} />
              <View style={styles.skeletonMetaRow}>
                {[0, 1, 2, 3].map((j) => (
                  <Skeleton key={j} width="22%" height={34} radius={Radius.sm} />
                ))}
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  }

  // ★서버가 준 회원을 «조용히» 버리지 않는다★ 종전에는 폰 `BROKERS` 에 이름이
  //   있는 것만 남기고 나머지를 `filter(Boolean)` 으로 지워, 스무 곳 중 다섯 곳만
  //   섰다. 판정·세는 규칙은 `venuesState.nxtMemberChips` 한 벌에 있다(테스트로 못박음).
  const memberView = nxtMemberChips(members, brokerLabel);

  // 표를 그려도 되는지 · 못 그리면 무슨 말을 할지. 판정은 화면 밖 순수 함수에 있다.
  const view = venuesViewState({ venueCount: venues.length, loaded, error });

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>🏛 거래소 정보</Text>
        <View style={{ width: 30 }} />
      </View>

      <Text style={[styles.intro, introLH]}>
        한국 주식 시장은 2025년 3월부터 KRX(한국거래소)와 NXT(넥스트레이드 ATS) 2개의 거래소가 운영됩니다.
        NXT 는 08:00~20:00 확장 시간 + 낮은 수수료가 강점입니다.
      </Text>

      {view.unloaded && (
        <EmptyState
          icon={view.unloaded.reason === 'failed' ? 'alert-circle-outline' : 'business-outline'}
          title={view.unloaded.title}
          description={view.unloaded.note}
          actionLabel="다시 시도"
          onAction={() => { void onRefresh(); }}
        />
      )}

      {venues.map((v) => {
        const isOpen = !!(v.currently_open || v.open);
        // 휴장 사유는 서버가 준 문구를 그대로 쓴다 — 폰이 공휴일을 따로 계산하지 않는다.
        // ★알약을 ⟪글자⟫ 로 가르지 않는다(2026-10-09)★ 종전에는
        //   `closed_reason.endsWith('휴장') && !== '주말 휴장'` 이었다 — 서버가 그
        //   사유 문구를 한 글자만 고치면 알약이 ⟪조용히⟫ 뒤집힌다. 이제 서버가
        //   ⟪평일인데 하루 내내 휴장인 날⟫ 을 제 칸으로 말한다
        //   (`Venue.day_closed_reason` · 주말은 담지 않는다 — 그 갈래는 종전과 같다).
        const holidayClosed = !isOpen && !!v.day_closed_reason?.trim();
        // ★「개장」·「폐장」 칸은 ⟪그 날⟫ 의 시간표다★ 평소 표를 그대로 적으면
        //   수능일 15:30~16:30 에 열려 있는 장을 닫혔다고 말한다. 판정·글귀는
        //   `lib/venuesState.venueHoursTodayView` 한 벌에 있다(폰이 날짜를 세지 않는다).
        const hoursToday = venueHoursTodayView(v);
        return (
        <View key={v.id} style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>{v.name}</Text>
            <View style={[
              styles.statusChip,
              { backgroundColor: isOpen ? Colors.profit : holidayClosed ? Colors.warningBg : Colors.textMuted },
              holidayClosed && styles.statusChipHoliday,
            ]}>
              <Text style={[styles.statusText, holidayClosed && styles.statusTextHoliday]}>
                {isOpen ? '개장 중' : holidayClosed ? '휴장' : '폐장'}
              </Text>
            </View>
          </View>
          <Text style={styles.cardSub}>{v.name_en || ''}</Text>

          {!isOpen && !!v.closed_reason && (
            <Text style={[styles.closedReason, holidayClosed && styles.closedReasonHoliday]}>
              {v.closed_reason}
            </Text>
          )}
          {v.holidays_known === false && (
            <Text
              style={[
                styles.holidayCaveat,
                { lineHeight: scaledLineHeight(SESSION_CAVEAT_LINE_HEIGHTS.venues, fontScale) },
              ]}
            >
              올해 공휴일 휴장일은 반영되지 않을 수 있습니다.
            </Text>
          )}

          <View style={styles.metaRow}>
            <MetaCell label="개장" value={hoursToday.openValue} />
            <MetaCell label="폐장" value={hoursToday.closeValue} />
            {v.fee_taker_bps != null && <MetaCell label="수수료" value={`${v.fee_taker_bps} bps`} />}
            <MetaCell label="주말" value={v.weekdays_only ? '✗' : '✓'} />
          </View>

          {/* ★오늘만 다른 시간표면 그 사실을 말한다★ 위 두 칸이 평소 수와 달라진
              회라, 「왜 다른가」 를 적지 않으면 고객이 화면을 고장으로 읽는다.
              ★줄 높이는 바로 위 휴장 단서와 같은 한 벌을 쓴다★ 같은 카드·같은
              글자 크기(`FontSize.xxs`)라 폭도 밑수도 같다 — 새로 재지 않았다. */}
          {!!hoursToday.note && (
            <Text
              style={[
                styles.holidayCaveat,
                styles.hoursTodayNote,
                { lineHeight: scaledLineHeight(SESSION_CAVEAT_LINE_HEIGHTS.venues, fontScale) },
              ]}
            >
              {hoursToday.note}
            </Text>
          )}

          {v.description && (
            <Text style={[styles.cardDesc, cardDescLH]}>{v.description}</Text>
          )}
        </View>
        );
      })}

      {/* NXT 회원 증권사 */}
      {memberView.total > 0 && (
        <View style={styles.memberBlock}>
          {/* 곳 수는 서버가 준 목록을 그대로 센 값이다 — 어림수를 적지 않는다 */}
          <Text style={styles.sectionTitle}>📋 NXT 회원 증권사 {memberView.total}곳</Text>
          <View style={styles.memberGrid}>
            {memberView.chips.map((n) => (
              <View key={n} style={styles.memberChip}>
                <Text style={styles.memberText}>{n}</Text>
              </View>
            ))}
            {/* ★아무 데도 안 걸린 「+더 보기」 를 지웠다★ 누를 곳이 없는 버튼이
                남은 곳을 덮고 있었다. 이제 남은 수를 **세어서** 적는다. */}
            {memberView.moreCount > 0 && (
              <View style={styles.memberChip}>
                <Text style={styles.memberMore}>{nxtMemberMoreText(memberView.moreCount)}</Text>
              </View>
            )}
          </View>
        </View>
      )}

      {view.showVenues && (
      <View style={styles.disclaimer}>
        <Text style={[styles.disclaimerText, disclaimerTextLH]}>
          ⚠️ 거래소 수수료는 증권사별로 다르며, 위 값은 평균 추정치입니다.
          실제 주문 라우팅(KRX vs NXT 선택)은 사용 증권사의 SOR 정책에 따라 결정됩니다.
        </Text>
      </View>
      )}

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function MetaCell({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metaCell}>
      <Text style={styles.metaLabel}>{label}</Text>
      <Text style={styles.metaVal}>{value}</Text>
    </View>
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
  // ★줄 높이를 여기 다시 적지 않는다★ 배율만큼 키운 값 한 벌이 정한다 —
  //   `scaledLineHeight(VENUES_INTRO_LINE_HEIGHT, fontScale)`(기준 20).
  intro: { color: Colors.textMuted, fontSize: FontSize.sm, padding: Spacing.lg },

  card: {
    marginHorizontal: Spacing.lg, marginBottom: 10,
    padding: Spacing.md, backgroundColor: Colors.surface, borderRadius: Radius.sm,
    borderLeftWidth: 3, borderLeftColor: Colors.primary,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: Colors.textPrimary, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
  cardSub: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 2 },
  statusChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.pill },
  statusText: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold },

  metaRow: { flexDirection: 'row', marginTop: 12, gap: 6 },
  metaCell: { flex: 1, alignItems: 'center', paddingVertical: 6, backgroundColor: Colors.inputBg, borderRadius: Radius.sm },
  metaLabel: { color: Colors.textMuted, fontSize: FontSize.xxs },
  metaVal: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginTop: 2 },

  statusChipHoliday: { borderWidth: 1, borderColor: Colors.warningBorder },
  statusTextHoliday: { color: Colors.warning },
  closedReason: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 6 },
  closedReasonHoliday: { color: Colors.warning, fontWeight: FontWeight.semibold },
  // ★줄 높이는 여기 적지 않는다★ 그리는 자리에서 배율만큼 키워 준다
  //   (`lib/sessionCaveatLineHeight` · 기준값 14).
  holidayCaveat: { color: Colors.textMuted, fontSize: FontSize.xxs, marginTop: 4 },
  // 그 날만 다른 시간표 — 바로 위 단서와 같은 띠에 색만 경고색이다(위 「폐장」 칸이
  //   평소 수와 다른 회라, 흐린 글씨로 두면 못 읽고 지나간다).
  hoursTodayNote: { color: Colors.warning, fontWeight: FontWeight.semibold },

  // ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
  //   `lib/venuesLineHeight` 두 벌을 `scaledLineHeight` 로 태운다.
  cardDesc: { color: Colors.textMuted, fontSize: FontSize.xs, marginTop: 10 },

  memberBlock: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
  sectionTitle: {
    color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold, marginBottom: Spacing.sm,
  },
  memberGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  memberChip: {
    paddingHorizontal: 10, paddingVertical: 6,
    backgroundColor: Colors.inputBg, borderRadius: Radius.pill,
  },
  memberText: { color: Colors.textPrimary, fontSize: FontSize.xs },
  memberMore: { color: Colors.primary, fontSize: FontSize.xs },

  disclaimer: {
    marginHorizontal: Spacing.lg, marginTop: Spacing.lg,
    padding: 12, backgroundColor: Colors.inputBg, borderRadius: Radius.sm,
  },
  disclaimerText: { color: Colors.textMuted, fontSize: FontSize.xs },

  // 로딩 스켈레톤
  skeletonList: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
  skeletonCard: {
    marginBottom: Spacing.base,
    padding: Spacing.md,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    borderLeftWidth: 3,
    borderLeftColor: Colors.border,
  },
  skeletonCardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  skeletonMetaRow: { flexDirection: 'row', marginTop: 12, gap: 6, justifyContent: 'space-between' },
});
