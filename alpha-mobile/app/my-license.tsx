// 내 라이선스 현황 (v17 — 2026-05-21, 유저 플로우 갭)
//
// 사용자가 본인 등급/만료일/한도/실 사용량을 한 화면에서 확인.
// 진입: 설정 → "내 라이선스" / 알림 D-day 메시지 클릭

import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, RefreshControl,
  TouchableOpacity, Linking, Alert, useWindowDimensions,
} from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { EmptyState, Skeleton } from '@/src/ui';
import api, { type MyLicense } from '../src/api/client';
import { licenseHeadNotice } from '@/src/lib/licenseHeadNotice';
import { fetchLicensePlans } from '../src/api/client';
import {
  planCompare, planCompareFailText, liveUpgradeHint, PLAN_COMPARE_SECTION_NAME, type PlanCompare,
} from '@/src/lib/planCompare';
import { licensePurchaseGuide, shouldShowPurchaseGuide } from '@/src/lib/licensePurchaseGuide';
import {
  assetAccess, mockOnlyAssetsNote, ASSET_ACCESS_BADGE,
} from '@/src/lib/licenseAssetAccess';
// ★자산군 이름·순서·인스턴스 줄 이름은 「인스턴스 추가」 화면과 **한 벌**이다★
//   (2026-10-04 · 조각 `ᵈʳᵛ-ⁱⁿˢᵗᵃᵈᵈᵍᵃᵗᵉ` ㊁) 종전에는 이 파일에 손박음 사본이 있었다 —
//   추가 화면이 같은 사실을 적기 시작했으므로 사본을 두면 한쪽만 고쳐지는 날이 온다.
//   ★고객이 읽는 글자는 0건 바뀜★ (글자를 옮긴 것이 전부다).
import {
  ASSET_LABELS, LICENSE_ASSET_CLASSES, INSTANCE_USAGE_LABEL,
} from '@/src/lib/instanceAddLicenseNotice';
import { expiryNoticeText } from '@/src/lib/licenseExpiryNotice';
// ★주문 한도를 «막히고 나서» 알던 것을 멈춘다 (2026-10-01 · 조각 `ᵈʳᵛ-ᵘⁿᵍʳᵈⁿᵒᵗᵉ¹` ㈐ⓑ)★
//   판정·문장은 lib 한 벌이 쥔다(이 화면의 규율) — 값도 문장도 서버가 **주문을
//   판정할 때 쓰는 바로 그것**이라, 화면과 거부 사유가 다른 말을 할 수 없다.
import {
  licenseOrderLimitRows, licenseUnknownGradeNote, licenseDailyBuyUsedNote,
} from '@/src/lib/myLicenseOrderLimits';
// ★권한표(`LICENSE_TIERS`)에 없는 등급이라 체험 기준으로 떨어진 것을 말한다★
//   위 `order_limits` 쪽(주문 **금액** 한도표)과 **다른 표**라 섞지 않는다 —
//   근거는 `lib/myLicenseUnknownTier` 머리주석.
import { licenseUnknownTierNote } from '@/src/lib/myLicenseUnknownTier';
import { myLicenseFailNote } from '@/src/lib/myLicenseFailNote';
// ★큰글씨 고객의 줄 높이★ 이 화면 두 자리는 fs 11 / lh 16 이라 115% 에서 이미 한글
// 줄상자(1.3)를 밑돌아 줄끼리 붙었다. 폭(328·318)·갈래별 줄 수 실측과 «왜 이 줄이
// 안 읽히면 끊긴 줄 모르고 주문을 내는가» 는 `lib/myLicenseLineHeight` 머리주석에 있다.
// ★셋째 벌 ⓒ★ 「모의투자만 가능합니다」 경고 상자(fs 12 / lh 18 · 폭 **284**)도 같은
// 이유로 붙었다 — 그 상자가 «무엇을 사야 실계좌가 열리는가» 를 적는 유일한 자리다.
// ★넷째·다섯째 벌 ⓓⓔ★ 「모의」 뜻풀이 한 줄(fs 12 / lh 19 · 폭 **336**)과 「그래서
// 어디서 어떻게 사나」 세 줄(fs 11 / lh 18 · 폭 **336**)도 같은 이유로 붙었다 —
// ★뒤쪽이 곧 결제 수단이다★ 앱 안에서 결제가 안 되므로 그 세 줄이 돈을 내는 길 전부다.
// ★자를 두 개로 쟀다★ 비(1.3)는 둘 다 130% 를 짚고, 실측 자연 줄상자는 둘 다
// **115%** 를 짚는다 — 갈린 사실과 근거는 `lib/myLicenseLineHeight` 머리주석에 있다.
import {
  MY_LICENSE_PLAN_NOTE_LINE_HEIGHTS, MY_LICENSE_EXPIRY_NOTE_LINE_HEIGHTS,
  MY_LICENSE_LIVE_WARN_LINE_HEIGHTS, MY_LICENSE_ASSET_NOTE_LINE_HEIGHTS,
  MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS,
  MY_LICENSE_ORDER_LIMIT_NOTE_LINE_HEIGHTS,
} from '@/src/lib/myLicenseLineHeight';
import { scaledLineHeight } from '@/src/lib/scaledLineHeight';


function formatLimit(limit: number | null, used: number, unit = ''): { text: string; ratio: number; over: boolean } {
  if (limit === null) {
    return { text: `${used.toLocaleString()}${unit} / 무제한`, ratio: 0, over: false };
  }
  const ratio = limit === 0 ? 0 : used / limit;
  return {
    text: `${used.toLocaleString()}${unit} / ${limit.toLocaleString()}${unit}`,
    ratio: Math.min(ratio, 1),
    over: used >= limit,
  };
}

/**
 * 「요금·결제 문의」 칸 — 라이선스를 **읽었든 못 읽었든** 같은 것을 그린다.
 *
 * ★한 벌로 뽑은 이유(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹` PC↔폰 대조에서 났다)★ 이 칸은
 * 라이선스를 못 읽은 화면(`if (!lic)` 빈상태)에도 서야 한다 — 결제가 수기라
 * **이 창구가 곧 결제 수단**이고, 서버가 아픈 회가 바로 고객이 사람에게 닿아야
 * 하는 회다(근거는 `lib/licensePurchaseGuide.shouldShowPurchaseGuide` 머리말).
 * 두 자리에 사본을 두면 한쪽만 고쳐질 자리라 컴포넌트 하나로 둔다.
 *
 * ★새 어휘를 0줄 지었다★ 문장·주소·번호는 `licensePurchaseGuide()` 그대로다.
 */
function PurchaseGuideBox() {
  const { fontScale } = useWindowDimensions();
  // ★이 칸은 두 화면에 선다★ 본화면(ScrollView padding 12×2)과 라이선스를 못 읽은
  //   빈상태(`failGuide` paddingHorizontal 12×2) — 셈이 둘인데 수가 336 으로 같다.
  //   어느 한쪽 조상이 바뀌면 갈린다(시험이 두 조상을 따로 박는다).
  const hintLH = {
    lineHeight: scaledLineHeight(MY_LICENSE_PURCHASE_GUIDE_LINE_HEIGHTS.upgradeHint, fontScale),
  };
  const guide = licensePurchaseGuide();
  return (
    <View style={styles.upgradeBox}>
      <TouchableOpacity
        style={styles.upgradeBtn}
        onPress={() => {
          Linking.openURL(guide.cta.url).catch(() => {
            // 브라우저를 못 여는 기기여도 주소를 눈으로 읽고 갈 수 있게 한다.
            Alert.alert(
              '요금·결제 문의',
              `브라우저를 열 수 없어 주소를 남깁니다.

${guide.cta.url}

${guide.phoneText}`,
            );
          });
        }}
      >
        <Ionicons name="chatbubble-ellipses-outline" size={18} color={Colors.textPrimary} />
        <Text style={styles.upgradeText}>{guide.cta.label}</Text>
      </TouchableOpacity>
      <Text style={[styles.upgradeHint, hintLH]}>{guide.headline}</Text>
      {guide.lines.map((line) => (
        <Text key={line} style={[styles.upgradeHint, hintLH]}>{line}</Text>
      ))}
      <Text style={[styles.upgradeHint, hintLH]}>{guide.phoneText}</Text>
    </View>
  );
}

export default function MyLicenseScreen() {
  const { fontScale } = useWindowDimensions();
  // ★자리마다 따로 든다★ 두 값이 같아도 셈(폭)이 달라, 한쪽이 바뀔 때 나머지가
  //   끌려가면 안 된다 — `lib/myLicenseLineHeight` 의 ⓐ328 · ⓑ318.
  const tierMutedLH = {
    lineHeight: scaledLineHeight(MY_LICENSE_PLAN_NOTE_LINE_HEIGHTS.tierMuted, fontScale),
  };
  const noteLH = {
    lineHeight: scaledLineHeight(MY_LICENSE_EXPIRY_NOTE_LINE_HEIGHTS.note, fontScale),
  };
  // ⓒ 폭 **284** — `warnBox` 안은 아이콘(18)과 gap(8)이 더 깎는다. ⓐⓑ 와 띠가 달라
  //   (fs 12 / lh 18) 같은 값을 못 쓴다.
  const warnLH = {
    lineHeight: scaledLineHeight(MY_LICENSE_LIVE_WARN_LINE_HEIGHTS.warnText, fontScale),
  };
  // ⓓ 폭 **336** — ScrollView 안쪽이 그대로 내려온다(이 줄에 가로 padding·테두리가 0건).
  //   fs 12 / lh 19 라 ⓒ(fs 12 / lh 18)와도 **밑수가 다르다** — 같은 값을 못 쓴다.
  const assetNoteLH = {
    lineHeight: scaledLineHeight(MY_LICENSE_ASSET_NOTE_LINE_HEIGHTS.assetMockNote, fontScale),
  };
  // ⓕ 폭 **310** — `limitCard` 의 `padding: Spacing.lg`(12)«와» `borderWidth` 1 이 둘 다
  //   깎는다(336 − 24 − 2). ⓔ 와 값(fs 11 / lh 18)이 같아도 셈이 달라 못 합친다.
  const unknownGradeNoteLH = {
    lineHeight: scaledLineHeight(
      MY_LICENSE_ORDER_LIMIT_NOTE_LINE_HEIGHTS.unknownGradeNote, fontScale,
    ),
  };
  // ★같은 상자 · 같은 띠(fs 11 / lh 18) · 같은 폭 310 이지만 키를 따로 든다★
  //   값이 같아도 갈래가 다르면 한쪽만 고쳐질 자리다 — 네 배율 모두 2~4줄인
  //   실측은 `lib/myLicenseLineHeight` 의 `dailyBuyUsedNote` 머리주석에 있다.
  const dailyBuyUsedNoteLH = {
    lineHeight: scaledLineHeight(
      MY_LICENSE_ORDER_LIMIT_NOTE_LINE_HEIGHTS.dailyBuyUsedNote, fontScale,
    ),
  };
  const [lic, setLic] = useState<MyLicense | null>(null);
  // ★조각 ᵈʳᵛ-g¹ — 못 읽은 «이유» 를 버리지 않는다★ 종전에는 `catch` 가 예외를
  //  `console.warn` 으로만 흘려보내서, 빈상태가 사유와 무관하게 늘 「네트워크 상태를
  //  확인」이라고 말했다. 인증 만료·서버 절전·서버가 준 사유까지 전부 그 한 마디로
  //  덮이던 자리다(§178). 받은 값을 그대로 들고 있다가 `myLicenseFailNote` 에 넘긴다.
  const [licErr, setLicErr] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // ★조각 ㉡-3ᵃ′ — 등급 비교표는 **서버가 준 값**이다★ 종전에는 이 화면에 손으로
  //  적어 둔 숫자였고, 그 숫자가 서버와 어긋나 있었다(체험 인스턴스 「1」 vs
  //  실제 `None`=무제한). 못 읽으면 표를 그리지 않는다 — 손으로 적은 값으로
  //  되돌아가는 것이 바로 이번에 없앤 결함이다(§178).
  const [plans, setPlans] = useState<PlanCompare | null>(null);
  const [plansFail, setPlansFail] = useState<string | null>(null);
  const [plansLoading, setPlansLoading] = useState(true);

  const load = useCallback(async () => {
    let licenseType: string | null = null;
    try {
      const { data } = await api.getMyLicense();
      setLic(data);
      setLicErr(null);
      licenseType = data?.license_type ?? null;
    } catch (e) {
      console.warn('라이선스 로드 실패', e);
      setLicErr(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }

    // 등급 비교는 **따로** 읽는다 — 요금표를 못 받아도 내 한도·사용량은 보여야 한다.
    // (인증이 필요 없는 공개 라우트라 로그인 상태와도 무관하다.)
    setPlansLoading(true);
    try {
      const { data } = await fetchLicensePlans();
      setPlans(planCompare(data, licenseType));
      setPlansFail(null);
    } catch (e) {
      setPlans(null);
      setPlansFail(planCompareFailText(e));
    } finally {
      setPlansLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: '내 라이선스', headerStyle: { backgroundColor: Colors.background } }} />
        <View style={{ padding: Spacing.lg }}>
          <View style={styles.skeletonHead}>
            <Skeleton width={64} height={11} />
            <Skeleton width={140} height={26} style={{ marginTop: Spacing.md }} />
            <Skeleton width={100} height={12} style={{ marginTop: Spacing.md }} />
          </View>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.skeletonUsage}>
              <Skeleton width="50%" height={13} />
              <Skeleton width="100%" height={6} radius={3} style={{ marginTop: Spacing.md }} />
            </View>
          ))}
        </View>
      </View>
    );
  }
  if (!lic) {
    return (
      <View style={styles.container}>
        <Stack.Screen options={{ title: '내 라이선스', headerStyle: { backgroundColor: Colors.background } }} />
        <View style={styles.centered}>
          <EmptyState
            icon="key-outline"
            title="라이선스 정보를 불러올 수 없습니다"
            description={myLicenseFailNote(licErr)}
            actionLabel="다시 시도"
            onAction={() => { setLoading(true); load(); }}
            tone="brand"
          />
          {/* ★못 읽은 회에도 결제·문의 창구를 남긴다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`)★
              종전에는 이 `return` 이 먼저 나가 버려 창구가 **0곳**이었다. 결제는 수기
              (계좌이체 후 어드민 연장)라 이 창구가 곧 결제 수단이고, 서버가 아픈 회가
              바로 고객이 사람에게 닿아야 하는 회다. 이 칸은 주소·번호 상수만 쓰므로
              라이선스를 못 읽어도 값이 온전하다(근거는 `shouldShowPurchaseGuide` 머리말). */}
          <View style={styles.failGuide}>
            <PurchaseGuideBox />
          </View>
        </View>
      </View>
    );
  }

  const head = licenseHeadNotice(lic);
  const daysColor =
    lic.days_left == null ? Colors.textMuted :
    lic.days_left <= 3 ? Colors.loss :
    lic.days_left <= 7 ? Colors.warning :
    Colors.success;

  const aiUsage = formatLimit(lic.limits.ai_monthly_limit, lic.usage.ai_used_30d, '회');
  const btUsage = formatLimit(lic.limits.backtest_monthly_limit, lic.usage.backtest_used_30d, '회');
  const instUsage = formatLimit(lic.limits.max_instances, lic.usage.instances_used, '개');
  // ★막히기 전에 읽는다★ 이 화면의 「사용량」은 인스턴스·AI·백테스트뿐이라, 돈을 낸
  //   회원이 종목당 50만원에 막히는 그 수를 폰에서 미리 볼 자리가 **0곳**이었다.
  //   ★§178★ 서버가 안 준 칸은 줄이 0개가 되고 화면은 종전과 똑같다.
  const orderLimitRows = licenseOrderLimitRows(lic.limits);
  const unknownGradeNote = licenseUnknownGradeNote(lic.limits);
  // ★막힌 고객이 가야 할 자리가 ⟪이 화면⟫ 이다★ 폰의 등록 전 경고(예약전략·AI 포착
  //   종목)가 마지막 문장으로 「한도는 「설정 → 내 라이선스」에서 볼 수 있습니다」
  //   라고 여기를 가리키는데, 종전에는 그 자리에 ⟪오늘 쓴 금액⟫·⟪남은 금액⟫ 이
  //   0글자였다(PC 는 `47bc8a1b8` 에서 고쳤다). 수는 엔진이 막을 때 세는 그 수이고
  //   남은 금액은 ★서버가 준 두 수로만★ 뺀다 — 화면이 따로 셈하지 않는다(§178).
  const dailyBuyUsedNote = licenseDailyBuyUsedNote(lic.limits);
  // ★돈을 낸 고객에게 «업그레이드하세요» 라고 말하지 않는다 (2026-10-01 · ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ² ㈒)★
  //   아래 「모의투자만 가능합니다」 상자의 둘째 줄은 여태 **왜** 막혔는지 묻지 않고
  //   `liveUpgradeHint`(「실계좌 매매가 되는 등급 — …」)를 그렸다. `"paid"`(월요금 결제·
  //   이관 유료회원)는 권한표에 없어 `mock_only=true` 로 떨어진 것이라, 그 고객이 읽는
  //   것은 ★이미 낸 돈을 또 내라는 말★ 이다(PC 는 `12a166c08` 에서 고쳤다).
  const unknownTierNote = licenseUnknownTierNote(lic.limits);

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: '내 라이선스', headerStyle: { backgroundColor: Colors.background } }} />
      <ScrollView
        contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 80 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={Colors.primary} />}
      >
        {/* 등급 카드 — 무슨 말을 할지는 `licenseHeadNotice` 한 곳에서 정한다.
            ★서버가 안 한 말을 화면이 하지 않는다(§178, 조각 ㉡-3ᵇ)★ 라이선스가
            없을 때 종전 문구 「무료체험 진행 중」은 서버가 한 적 없는 말이었다 —
            그때 서버는 `status:"no_license"` 만 주고 기간을 말하지 않는다. */}
        <View style={styles.headCard}>
          <Text style={styles.headLabel}>{head.caption}</Text>
          <Text style={styles.headType}>{head.planLabel}</Text>
          {head.lines.map((line) => (
            <Text key={line} style={styles.headSub}>{line}</Text>
          ))}
          {head.daysBadge && (
            <View style={[styles.daysBadge, { backgroundColor: daysColor + '22', borderColor: daysColor }]}>
              <Text style={[styles.daysText, { color: daysColor }]}>{head.daysBadge}</Text>
            </View>
          )}
        </View>

        {/* 등급 한도 + 사용량 카드들 */}
        <Text style={styles.sectionTitle}>📊 사용량 (최근 30일)</Text>

        <UsageRow icon="server-outline" label={INSTANCE_USAGE_LABEL} usage={instUsage} />
        <UsageRow icon="sparkles-outline" label="AI 코파일럿 호출" usage={aiUsage} />
        <UsageRow icon="flask-outline" label="백테스트 미리보기" usage={btUsage} />

        {/* 주문 한도 — 서버가 준 칸만. 주문 검증 5단계가 실제로 쓰는 수 그대로다. */}
        {orderLimitRows.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>🔒 주문 한도</Text>
            <View style={styles.limitCard}>
              {orderLimitRows.map((r) => (
                <View key={r.key} style={styles.limitRowGroup}>
                  <View style={styles.limitRow}>
                    <Text style={styles.limitLabel}>{r.label}</Text>
                    <Text style={styles.limitValue}>{r.valueText}</Text>
                  </View>
                  {/* ★이 한도가 실제로 어디에 걸리는지(조각 ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ)★ 네 줄이
                      같은 꼴로 서지만 거는 자리가 다르다 — 숨기지 않는다(§178). */}
                  <Text style={styles.limitScopeNote}>{r.scopeNote}</Text>
                </View>
              ))}
              {/* ★오늘 얼마 썼고 얼마 남았는가 — 한도 네 줄 바로 아래★
                  서버가 `used_today` 를 줬고 `daily` 가 양수인 회에만 선다(§178).
                  낡은 백엔드·못 쟀다(`null`)·음수면 ★줄 자체가 없다★. */}
              {!!dailyBuyUsedNote && (
                <Text style={[styles.dailyBuyUsedNote, dailyBuyUsedNoteLH]}>
                  {dailyBuyUsedNote}
                </Text>
              )}
              {/* ★«등급이 안 적혀 있어 체험판 한도가 걸렸다»를 숨기지 않는다(§178)★
                  문장은 서버가 주문 거부 사유에 쓰는 것과 **같은 한 벌**이다 —
                  없으면 줄 자체가 없다(표에 있는 등급에는 아무 말도 안 붙는다). */}
              {!!unknownGradeNote && (
                <Text style={[styles.unknownGradeNote, unknownGradeNoteLH]}>
                  {unknownGradeNote}
                </Text>
              )}
            </View>
          </>
        )}

        {/* 허용 자산군 */}
        <Text style={styles.sectionTitle}>🌐 허용 자산군</Text>
        {/* ★가진 것을 «없다» 고 말하지 않는다★ (2026-09-16)
            종전에는 실계좌 목록(`asset_classes`)에 없으면 무조건 자물쇠였다. 그래서
            무료체험 고객에게 해외주식·코인 현물·코인 선물이 잠긴 것으로 보였는데,
            그 셋은 **모의투자에서 실제로 열려 있고** 홈페이지가 그렇게 약속까지 한다.
            판정은 `lib/licenseAssetAccess` 한 벌이 한다(§178 — 낡은 백엔드가 모의
            목록을 안 주면 종전 그대로 잠금으로 본다). */}
        <View style={styles.assetGrid}>
          {LICENSE_ASSET_CLASSES.map((ac) => {
            const access = assetAccess(lic.limits, ac);
            return (
              <View
                key={ac}
                style={[styles.assetChip, access === 'live' ? styles.assetChipOn : styles.assetChipOff]}
              >
                <Text style={[styles.assetChipText, access === 'locked' && { color: Colors.textMuted }]}>
                  {ASSET_LABELS[ac]}
                </Text>
                {access === 'locked' && <Text style={styles.assetLock}>{ASSET_ACCESS_BADGE.locked}</Text>}
                {access === 'mock-only' && (
                  <Text style={styles.assetMockBadge}>{ASSET_ACCESS_BADGE['mock-only']}</Text>
                )}
              </View>
            );
          })}
        </View>
        {/* 「모의」가 하나라도 붙었을 때만 그 뜻을 적는다. 없으면 줄 자체가 없다. */}
        {!!mockOnlyAssetsNote(lic.limits, LICENSE_ASSET_CLASSES) && (
          <Text style={[styles.assetMockNote, assetNoteLH]}>
            {mockOnlyAssetsNote(lic.limits, LICENSE_ASSET_CLASSES)}
          </Text>
        )}

        {/* 모의/실전 안내 */}
        {lic.limits.mock_only && (
          <View style={styles.warnBox}>
            <Ionicons name="warning-outline" size={18} color={Colors.warning} />
            {/* ★사야 할 것의 이름을 서버에서 읽는다(조각 ㉡-3ᵃ‴)★ 종전 두 번째 줄은
                「실계좌 사용을 위해서는 **스타터 이상** 등급으로 업그레이드하세요」라고
                화면에 박혀 있었는데, 바로 아래 요금표가 파는 등급 이름은 골드·플래티넘·
                다이아다 — 「스타터」로 팔리는 상품은 없다(등급 어휘 두 벌 · BACKLOG P00 ③).
                고객은 살 것의 이름을 듣지 못했다. 지금은 `liveUpgradeHint` 가 서버 표에서
                고르기만 하고, 못 읽었으면 이름을 지어내지 않는다(§178). */}
            <View style={{ flex: 1 }}>
              <Text style={[styles.warnText, warnLH]}>
                현재 등급은 <Text style={{ fontWeight: '700' }}>모의투자만</Text> 가능합니다.
              </Text>
              {/* ★어느 말을 할지는 «왜 막혔나»가 가른다 (2026-10-01 · ᵈʳᵛ-ᵘⁿᵍʳᵈᵗⁱᵉʳ² ㈒)★
                  등급이 **권한표에 없어** 떨어진 회는 살 것을 권하지 않고 원인을 말한다 —
                  이미 돈을 낸 고객(`License.type="paid"`)이다. 문장은 서버가 인스턴스 생성
                  거부 사유에 쓰는 것과 **같은 한 벌**이다(`unknown_grade_tier_note`).
                  PC(`MyLicenseModal.tsx`)와 같은 갈래다 — 같은 사실을 기기마다 다르게
                  말하지 않는다. ★§178★ 서버가 그 칸을 안 주면 종전 갈래 그대로다. */}
              {unknownTierNote ? (
                <Text style={[styles.warnText, warnLH, { marginTop: 4 }]}>
                  {unknownTierNote}
                </Text>
              ) : (
                <Text style={[styles.warnText, warnLH, { marginTop: 4 }]}>
                  {plansLoading
                    ? '실계좌를 쓸 수 있는 등급을 확인하는 중…'
                    : liveUpgradeHint(plans).text}
                </Text>
              )}
            </View>
          </View>
        )}

        {/* 업그레이드 CTA — ★막다른 길을 열지 않는다(조각 ㉡-3ᵃ⁶)★
            종전에는 이 버튼이 `한국ai투자센터.com/` **루트**를 열었다. 그 페이지에
            요금·결제라는 말은 한 번도 안 나온다(무료체험 신청·내려받기·컨설턴트
            세 링크뿐) — 이미 앱을 쓰는 고객에게는 막다른 길이었다. 지금은 PC 가
            가리키는 곳과 같은 `consult.php?cat=pricing`(요금 안내 1:1 상담)을 연다.
            ★결제 방식을 지어내지 않는다(§178)★ 서버 note 는 아래 등급 비교 표가
            이미 그리므로(`PlanCompareTable`) 여기서 다시 적지 않는다.
            ★등급 이름으로 가르지 않는다(조각 ㉡-3ᵃ⁷)★ 종전 조건은
            `license_type === 'trial' || 'starter'` 라고 손으로 적혀 있었다. 서버가
            파는 등급은 골드·플래티넘·다이아라 어휘가 어긋났고(P00 ③), 무엇보다
            「모의투자만 가능합니다」가 뜨는 유일한 경우인 **표에 없는 등급**에서는
            이 버튼이 아예 안 그려졌다 — 사야 할 사람에게만 창구가 안 보였다.
            지금은 PC(`MyLicenseModal.tsx:263`)와 같이 라이선스를 읽었으면 보여 준다.
            판단 규칙과 근거는 `lib/licensePurchaseGuide.ts`. */}
        {shouldShowPurchaseGuide(!loading) && <PurchaseGuideBox />}

        {/* 등급 비교 표 — ★서버가 준 값만 적는다(조각 ㉡-3ᵃ′)★
            종전에는 네 줄이 화면에 박혀 있었고 그 숫자가 서버와 달랐다.
            지금은 `GET /api/payment/plans` 를 옮기기만 한다. 못 읽었으면
            사유만 남기고 표를 그리지 않는다 — 숫자를 지어내지 않는다(§178). */}
        <Text style={styles.sectionTitle}>{PLAN_COMPARE_SECTION_NAME}</Text>
        {plans ? (
          <PlanCompareTable view={plans} />
        ) : plansLoading ? (
          <Text style={[styles.tierMuted, tierMutedLH]}>등급별 요금·한도를 불러오는 중…</Text>
        ) : plansFail ? (
          <Text style={[styles.tierMuted, tierMutedLH]}>{plansFail}</Text>
        ) : (
          <Text style={[styles.tierMuted, tierMutedLH]}>
            등급별 요금·한도를 서버가 알려 주지 않았습니다.
          </Text>
        )}

        {/* ★여기에 문구를 박지 않는다★ 종전에는 「D-7 / D-3 / D-1 / D-0 / D+3」이
            그대로 적혀 있었는데 **그중 둘(D-7·D+3)은 보내지 않는다.** 게다가 그
            거짓 문구를 `licenseExpiryBanner.ts` 머리말이 근거로 인용하고 있었다.
            이제 보내는 시점은 `lib/licenseExpiryNotice` 한 곳에 있고, 백엔드와
            어긋나면 양쪽 시험이 잡는다. */}
        {/* ★메일이 닿을 수 없는 회원에게는 그 사실을 적는다★ (2026-10-03 · ᵈʳᵛ-ᵉˣᵖᶜʰᵃⁿ ㉢)
            `lic.expiry_mail_reachable === false` 인 회만 갈라진다 — 낡은 백엔드가
            칸을 안 주면(`undefined`) 종전 글자와 한 글자도 다르지 않다(§178). */}
        <Text style={[styles.note, noteLH]}>
          {expiryNoticeText(lic?.expiry_mail_reachable)}
        </Text>
      </ScrollView>
    </View>
  );
}

function UsageRow({ icon, label, usage }: { icon: any; label: string; usage: { text: string; ratio: number; over: boolean } }) {
  const fillColor = usage.over ? Colors.loss : usage.ratio > 0.8 ? Colors.warning : Colors.success;
  return (
    <View style={styles.usageRow}>
      <View style={styles.usageHead}>
        <Ionicons name={icon} size={16} color={Colors.textSecondary} />
        <Text style={styles.usageLabel}>{label}</Text>
        <Text style={[styles.usageValue, usage.over && { color: Colors.loss }]}>{usage.text}</Text>
      </View>
      <View style={styles.usageBar}>
        <View style={[styles.usageFill, { width: `${usage.ratio * 100}%`, backgroundColor: fillColor }]} />
      </View>
    </View>
  );
}

/**
 * 등급 비교표. **무엇을 적을지는 `planCompare` 한 곳에서 정한다** — 여기서는 그리기만
 * 한다(PC `MyLicenseModal` 과 같은 규칙 한 벌).
 *
 * ★모르는 칸은 흐린 「—」다★ 「무제한」과 다르다. 서버가 그 칸을 주지 않았다는 뜻이고,
 * 화면이 대신 채우면 없는 권리를 약속하게 된다.
 */
function PlanCompareTable({ view }: { view: PlanCompare }) {
  // ★폭은 위 본체와 **같은 셈**이다★ 이 조각은 `<>` 로 돌려주므로 두 단서가
  //   ScrollView 의 직접 자식이 된다 — 그래서 같은 한 벌(328)을 쓴다.
  const { fontScale } = useWindowDimensions();
  const tierMutedLH = {
    lineHeight: scaledLineHeight(MY_LICENSE_PLAN_NOTE_LINE_HEIGHTS.tierMuted, fontScale),
  };
  return (
    <>
      <View style={styles.tierTable}>
        <View style={styles.tierRow}>
          <Text style={[styles.tierCell, styles.tierHeadCell, { flex: 1.4, textAlign: 'left' }]}>
            등급
          </Text>
          {view.columns.map((c) => (
            <View key={c.grade} style={[styles.tierColHead, c.isCurrent && styles.tierColMine]}>
              <Text style={[styles.tierHeadCell, c.isCurrent && styles.tierMineText]}>
                {c.label}
              </Text>
              <Text style={styles.tierPrice}>{c.priceText}</Text>
              {c.periodText && <Text style={styles.tierSub}>{c.periodText}</Text>}
              {c.isCurrent && <Text style={styles.tierMineTag}>지금 등급</Text>}
            </View>
          ))}
        </View>

        {view.rows.map((row) => (
          <View key={row.key} style={styles.tierRow}>
            <Text style={[styles.tierCell, { flex: 1.4, textAlign: 'left' }]}>{row.label}</Text>
            {row.cells.map((cell, i) => (
              <Text
                key={view.columns[i].grade}
                style={[
                  styles.tierCell,
                  cell === null && styles.tierUnknown,
                  view.columns[i].isCurrent && styles.tierMineText,
                ]}
              >
                {cell ?? '—'}
              </Text>
            ))}
          </View>
        ))}
      </View>

      {/* 서버가 쓴 문장을 그대로 옮긴다 — 우리가 대신 쓰지 않는다. */}
      {!!view.limitsNote && <Text style={[styles.tierMuted, tierMutedLH]}>{view.limitsNote}</Text>}
      {!!view.note && <Text style={[styles.tierMuted, tierMutedLH]}>{view.note}</Text>}
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // 빈상태 아래 결제·문의 칸. `centered` 는 가운데로 모으므로 폭을 여기서 준다.
  failGuide: { alignSelf: 'stretch', paddingHorizontal: Spacing.lg },

  // 로딩 스켈레톤
  skeletonHead: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: Spacing.lg,
  },
  skeletonUsage: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },

  headCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.xl,
    borderWidth: 1,
    borderColor: Colors.primary,
    marginBottom: Spacing.lg,
  },
  headLabel: { color: Colors.textMuted, fontSize: FontSize.xs },
  headType: { color: Colors.textPrimary, fontSize: FontSize.xxl, fontWeight: FontWeight.bold, marginTop: 4 },
  headSub: { color: Colors.textSecondary, fontSize: FontSize.sm, marginTop: 6 },
  daysBadge: {
    alignSelf: 'flex-start', marginTop: 8,
    paddingHorizontal: 12, paddingVertical: 4,
    borderRadius: Radius.pill, borderWidth: 1,
  },
  daysText: { fontSize: FontSize.sm, fontWeight: '700' },

  sectionTitle: {
    color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: '600',
    marginTop: Spacing.lg, marginBottom: Spacing.sm,
  },

  usageRow: {
    backgroundColor: Colors.surface, borderRadius: Radius.md,
    padding: Spacing.lg, marginBottom: 8,
    borderWidth: 1, borderColor: Colors.border,
  },
  usageHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  usageLabel: { color: Colors.textPrimary, fontSize: FontSize.sm, flex: 1 },
  usageValue: { color: Colors.textSecondary, fontSize: FontSize.sm, fontWeight: '600' },
  usageBar: {
    height: 6, backgroundColor: Colors.background, borderRadius: 3, overflow: 'hidden',
  },
  usageFill: { height: '100%' },

  /* 주문 한도 칸 — 폭 **310**(336 − padding 12×2 − 테두리 1×2 · `lib/myLicenseLineHeight` ⓕ).
     ★줄 높이는 `unknownGradeNoteLH` 로 얹는다★ 여기 맨 값으로 적으면 배율을 못 따라간다. */
  limitCard: {
    backgroundColor: Colors.surface, borderRadius: Radius.md,
    padding: Spacing.lg, marginBottom: 8,
    borderWidth: 1, borderColor: Colors.border,
  },
  limitRowGroup: { paddingVertical: 3 },
  limitRow: {
    flexDirection: 'row', alignItems: 'baseline', gap: 8,
  },
  limitLabel: { color: Colors.textSecondary, fontSize: FontSize.sm, flex: 1 },
  limitValue: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: '700' },
  limitScopeNote: { color: Colors.textSecondary, fontSize: FontSize.xs, opacity: 0.8 },
  /* ★줄 높이는 `dailyBuyUsedNoteLH` 로 얹는다★ 여기 맨 값으로 적으면 배율을 못 따라간다.
     색은 ⟪경고⟫ 가 아니라 ⟪사실⟫ 이라 보조색이다 — 아래 등급 미확인 줄(경고색)과
     다른 말이다(PC `MyLicenseModal` 의 `text-slate-400` 과 같은 자리). */
  dailyBuyUsedNote: {
    color: Colors.textSecondary, fontSize: FontSize.xs,
    marginTop: Spacing.md, paddingTop: Spacing.md,
    borderTopWidth: 1, borderTopColor: Colors.border,
  },
  unknownGradeNote: {
    color: Colors.warning, fontSize: FontSize.xs,
    marginTop: Spacing.md, paddingTop: Spacing.md,
    borderTopWidth: 1, borderTopColor: Colors.border,
  },

  assetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: Spacing.md },
  assetChip: {
    paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: Radius.pill, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  assetChipOn: { backgroundColor: Colors.success + '22', borderColor: Colors.success },
  assetChipOff: { backgroundColor: Colors.surface, borderColor: Colors.border },
  assetChipText: { color: Colors.textPrimary, fontSize: FontSize.sm },
  assetLock: { color: Colors.textMuted, fontSize: 14 },
  // 「모의」 꼬리표 — 자물쇠와 **다른 색**이어야 한다. 회색으로 두면 잠긴 것과 같아 보여
  // 고칠 이유가 없어진다. 잠금(회색)도 허용(초록)도 아닌 중간이라 경고색을 쓴다.
  assetMockBadge: {
    color: Colors.warning, fontSize: 11, fontWeight: '700',
    borderWidth: 1, borderColor: Colors.warning + '60', borderRadius: Radius.sm,
    paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden',
  },
  /* 줄 높이는 `assetNoteLH` 로 얹는다(배율을 따라가야 한다 — 위 머리주석 ⓓ). */
  assetMockNote: {
    color: Colors.textSecondary, fontSize: FontSize.sm,
    marginTop: Spacing.sm, marginBottom: Spacing.xs,
  },

  warnBox: {
    flexDirection: 'row', gap: 8, padding: Spacing.lg,
    backgroundColor: Colors.warning + '15',
    borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.warning + '40',
    marginTop: Spacing.md,
  },
  /* 줄 높이는 `warnLH` 로 얹는다(배율을 따라가야 한다 — 위 머리주석 ⓒ). */
  warnText: { color: Colors.textPrimary, fontSize: FontSize.sm, flex: 1 },

  upgradeBox: { marginTop: Spacing.md },
  upgradeBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 14,
    borderRadius: Radius.md,
  },
  upgradeText: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  /* 줄 높이는 `hintLH` 로 얹는다(배율을 따라가야 한다 — 위 머리주석 ⓔ). */
  upgradeHint: { color: Colors.textSecondary, fontSize: FontSize.xs, marginTop: 6 },

  tierTable: {
    backgroundColor: Colors.surface, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.border,
    paddingVertical: 4,
  },
  tierRow: {
    flexDirection: 'row', paddingHorizontal: Spacing.md, paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: Colors.border + '40',
  },
  tierCell: { color: Colors.textSecondary, fontSize: FontSize.xs, flex: 1, textAlign: 'center' },
  tierHeadCell: { color: Colors.textPrimary, fontSize: FontSize.xs, fontWeight: '700', textAlign: 'center' },
  tierColHead: { flex: 1, alignItems: 'center', gap: 1 },
  tierColMine: {
    backgroundColor: Colors.primary + '18',
    borderRadius: Radius.sm,
  },
  tierPrice: { color: Colors.textSecondary, fontSize: FontSize.xs },
  tierSub: { color: Colors.textMuted, fontSize: 10 },
  tierMineTag: { color: Colors.primary, fontSize: 10, fontWeight: '700' },
  tierMineText: { color: Colors.primary },
  /** 모르는 칸 — 「무제한」과 다르다는 것이 눈에 보여야 한다. */
  tierUnknown: { color: Colors.textMuted },
  // ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
  //   `lib/myLicenseLineHeight` 두 벌을 `scaledLineHeight` 로 태운다.
  tierMuted: {
    color: Colors.textMuted, fontSize: FontSize.xs,
    marginTop: Spacing.sm, paddingHorizontal: Spacing.xs,
  },

  note: {
    color: Colors.textMuted, fontSize: FontSize.xs,
    marginTop: Spacing.lg, padding: Spacing.md,
    backgroundColor: Colors.surface + '40',
    borderRadius: Radius.sm,
    borderWidth: 1, borderColor: Colors.border,
  },
});
