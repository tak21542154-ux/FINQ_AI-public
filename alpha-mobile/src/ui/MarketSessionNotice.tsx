import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import type { MyPaperMarketSession } from '../api/client';
import { openCountdown } from '../lib/marketCountdown';
import { useFocusInterval } from '../hooks/useFocusInterval';
import { scaledLineHeight } from '../lib/scaledLineHeight';
// ★큰글씨 고객의 줄 높이★ 본문은 fs 날수 11 / lh 16 이라 115% 에서 이미 한글
// 줄상자(1.3)를 밑돌아 두 줄이 붙었다. 폭 314(조상 **세 겹**)·갈래별 줄 수 실측과
// «안 읽히면 장 밖 시장가를 넣고 주문이 안 들어갔다고 믿는다» 는
// `lib/marketSessionNoticeLineHeight` 머리주석에 있다.
import { MARKET_SESSION_NOTICE_LINE_HEIGHTS } from '../lib/marketSessionNoticeLineHeight';

/**
 * MarketSessionNotice — 이 자산군이 지금 열려 있는지, 닫혔다면 **얼마나 남았는지** 알린다.
 *
 * ★왜 필요한가★ 거래시간 개념이 없을 때는 새벽에 넣은 국내주식 시장가가
 * 전일 종가로 체결되고 성공으로 보였다. 이제 백엔드가 거부하는데, **버튼을
 * 누르고 거부당하고 나서야 아는 것**은 여전히 나쁜 경험이다. 누르기 전에 안다.
 *
 * ★남은 시간을 함께 준다★ 백엔드 label 은 절대 시각뿐이라 연휴 중에는
 * "다음 개장 09/28 09:00" 이 나흘 뒤인지 내일인지 고객이 직접 셌다. 데스크톱은
 * 이미 세어 주는데 폰만 안 세어 주면, 같은 계좌를 폰으로 보는 고객이 다른 말을
 * 듣는다. 로직·문구를 데스크톱과 같은 것(`lib/marketCountdown`)으로 맞췄다.
 *
 * ★§178★ 휴장일 달력은 아는 해만 반영한다(`market_holidays`). 그 한계를
 * 백엔드가 `caveat` 로 보내오고 여기서 그대로 노출한다 — 화면이 실제보다
 * 더 아는 척하지 않는다. 남은 시간도 마찬가지다: 고객 기기 시계에 기대는
 * 값이라 절대 시각을 지우지 않고 덧붙이기만 하고, 이미 지난 시각이면
 * 숫자를 지어내지 않는다.
 *
 * 24시간 자산군(코인·현물·선물)은 아무것도 그리지 않는다.
 */
export default function MarketSessionNotice({
  session,
}: {
  session?: MyPaperMarketSession | null;
}) {
  const nextOpen = session?.next_open ?? null;
  // 큰글씨 고객의 본문 줄 높이를 배율만큼 같이 키운다(`lib/marketSessionNoticeLineHeight`).
  const { fontScale } = useWindowDimensions();
  const closedBodyLH = {
    lineHeight: scaledLineHeight(MARKET_SESSION_NOTICE_LINE_HEIGHTS.closedBody, fontScale),
  };
  const [countdown, setCountdown] = useState(() => openCountdown(nextOpen));

  // 표시 단위가 '분' 이라 초 단위로 돌 이유가 없다. 개장이 코앞일 때만 촘촘히 본다.
  const periodMs = countdown?.kind === 'countdown' && countdown.imminent ? 15_000 : 60_000;
  // `useFocusInterval` 은 "벽시계 카운트다운에 쓰지 말라" 고 적혀 있다 — 남은 값을
  // **스스로 깎는** 타이머를 두고 하는 말이다. 여기는 매 틱마다 `next_open` 과 지금
  // 시각으로 **다시 계산**하고, 화면에 돌아온 순간에도 한 번 다시 계산한다(그 훅이
  // 복귀 즉시 한 번 호출한다). 그래서 폰이 잠겨 있던 동안 흐른 시간이 그대로 반영된다.
  // 대신 배터리: 다른 화면으로 가거나 앱이 백그라운드로 가면 타이머가 멈춘다.
  useFocusInterval(
    useCallback(() => setCountdown(openCountdown(nextOpen)), [nextOpen]),
    periodMs,
  );

  // 구버전 백엔드는 이 필드를 보내지 않는다 — 모르면 아무 말도 하지 않는다.
  if (!session) return null;
  if (session.is_open && !session.next_open) return null;   // 24시간 자산군

  if (session.is_open) {
    return (
      <View style={styles.openRow}>
        <View style={styles.dot} />
        <Text style={styles.openText}>
          {session.label} · {session.schedule}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.closed} accessibilityRole="alert">
      <Text style={styles.closedTitle}>{session.label}</Text>
      {countdown?.kind === 'countdown' && (
        <Text style={countdown.imminent ? styles.countdownSoon : styles.countdown}>
          {countdown.imminent ? '곧 개장 — ' : ''}{countdown.text}
        </Text>
      )}
      {countdown?.kind === 'due' && (
        // 시각이 지났다고 장이 열린 것은 아니다 — 화면 데이터가 낡았을 뿐이다.
        <Text style={styles.countdownStale}>
          개장 시각이 지났습니다 — 장 상태를 갱신하는 중입니다.
        </Text>
      )}
      <Text style={[styles.closedBody, closedBodyLH]}>
        시장가는 장중에만 체결됩니다. 지정가로 넣으면 예약주문으로 접수되어
        개장 후 가격에 닿으면 체결됩니다.
      </Text>
      {!!session.caveat && <Text style={styles.caveat}>{session.caveat}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: Spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.profit },
  openText: { color: Colors.textMuted, fontSize: 11 },
  closed: {
    backgroundColor: 'rgba(245,158,11,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.40)',
    borderRadius: Radius.md,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
    gap: 3,
  },
  closedTitle: {
    color: Colors.warning,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
  },
  // ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
  //   `lib/marketSessionNoticeLineHeight` 한 벌을 `scaledLineHeight` 로 태운다.
  //   ★`fontSize` 는 **날수 11** 이다★ 바로 위 `closedTitle` 의 `FontSize.xs` 와 값이
  //   같아 눈으로는 구분이 안 되지만, 토큰을 고쳐도 이쪽은 안 움직인다.
  closedBody: { color: Colors.warning, fontSize: 11, opacity: 0.85 },
  countdown: { color: Colors.warning, fontSize: 11, opacity: 0.85 },
  countdownSoon: {
    color: Colors.warning,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.semibold,
  },
  countdownStale: { color: Colors.warning, fontSize: 11, opacity: 0.6 },
  caveat: { color: Colors.warning, fontSize: 10, opacity: 0.6 },
});
