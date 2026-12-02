// 주문 확인 모달 — 시장가/지정가 분기 + 예상 금액 + 수수료 미리보기
// 매수=빨강 / 매도=파랑 (KRX)
//
// ★어느 가격을 곱하는가는 이 파일이 정하지 않는다★ `lib/orderConfirmAmounts` 한 벌이
// 정한다. 여기서 다시 계산하면 시장가에서 「주문에 실리지 않는 숫자」로 금액을 만들던
// 종전 결함이 되살아난다.

import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { orderConfirmAmounts } from '../lib/orderConfirmAmounts';
import { orderAccountLine, type OrderAccountInfo } from '../lib/orderAccountLine';
import { scaledLineHeight } from '../lib/scaledLineHeight';

/**
 * ★이 창의 줄 높이 기준값 — 다섯 자리 전부 글씨 배율만큼 같이 키운다★
 *
 * RN 은 `fontSize` 만 시스템 글씨 배율로 곱해 그리고 `StyleSheet` 의 `lineHeight` 는
 * 안 곱한다(`lib/scaledLineHeight` 머리주석). 이 창의 여러 줄 문장은 전부
 * `FontSize.xxs`(10) 라 145% 에서 글자가 14.5 로 커지는데, 적어 둔 줄 높이는 그대로다 ::
 *   · `disclaimer` 14 → 비 **0.97** — 줄 높이가 글자보다 **작다**(위아래가 잘린다)
 *   · `acctNote`·`amountNote` 15 → 비 1.03 · `sendWarn`·`capacityWarn` 16 → 비 1.10
 * 한글(Noto Sans KR)의 자연 줄상자는 글자 크기의 1.3 배가 넘으므로 넷 다 좁다.
 *
 * ★값을 StyleSheet 에 다시 적지 않는다★ 두 곳에 적으면 갈린다 — 시험이 못 박는다.
 */
export const ORDER_CONFIRM_LINE_HEIGHTS = {
  acctNote: 15,
  sendWarn: 16,
  capacityWarn: 16,
  amountNote: 15,
  disclaimer: 14,
} as const;

interface Props {
  visible: boolean;
  side: 'buy' | 'sell';
  symbol: string;
  symbolName?: string;
  /**
   * 이 주문이 **나갈 계좌**. 안 넘기면 계좌 칸을 아예 그리지 않는다(종전 그대로).
   * ★왜 필요한가는 `lib/orderAccountLine` 머리주석★ — 활성 계좌는 고객이 고른 것도
   * 아닌데, 확인창은 「무엇을 얼마에」만 묻고 「어디로」는 한 번도 안 물었다.
   */
  account?: OrderAccountInfo | null;
  /**
   * 이 주문이 **나가기는 하는가**. 서버에 닿아 있었으면 `null`(= 종전 그대로 침묵).
   * ★판정은 이 파일이 하지 않는다★ `lib/orderSendReach` 한 벌이 정한다 — 화면마다
   * 다시 판정하면 같은 사정에 다른 말을 하는 자리가 생긴다.
   */
  sendWarning?: string | null;
  /**
   * 이 수량이 **이 계좌에서 나갈 수 있는 양인가**. 견줄 수를 못 쟀거나 넘치지 않으면
   * `null`(= 종전 그대로 침묵). ★판정은 이 파일이 하지 않는다★
   * `lib/orderConfirmCapacity` 한 벌이 정한다 — [최대]·[전량] 이 쓰는 그 수와
   * 확인창이 견주는 수가 갈리면 안 된다.
   */
  capacityWarning?: string | null;
  qty: number;
  price: number;
  isMarket: boolean;
  /** 시세 화면이 준 실시세. **시장가의 「예상」은 이 값으로만 만든다.** */
  quote?: number | null;
  /** 그 값이 실시간이 아닐 때(호가가 막혀 일봉 종가로 대신 채운 회차). */
  quoteDelayed?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function OrderConfirmModal({
  visible,
  side,
  symbol,
  symbolName,
  account,
  sendWarning,
  capacityWarning,
  qty,
  price,
  isMarket,
  quote,
  quoteDelayed,
  onCancel,
  onConfirm,
}: Props) {
  // ★큰글씨★ 배율을 올려 둔 고객 화면에서는 글자만 커지고 줄 높이는 그대로라
  //   이 창의 경고·안내 문장이 붙고 잘린다. 고객이 설정을 바꾸고 돌아오면 다시 그린다.
  const { fontScale } = useWindowDimensions();
  const amounts = orderConfirmAmounts({ side, qty, price, isMarket, quote, quoteDelayed });
  const acct = orderAccountLine(account);
  const sideColor = side === 'buy' ? Colors.profit : Colors.loss;
  const sideLabel = side === 'buy' ? '매수' : '매도';

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.modal}>
          <View style={[styles.header, { backgroundColor: sideColor + '15', borderBottomColor: sideColor + '40' }]}>
            <Ionicons name={side === 'buy' ? 'arrow-down-circle' : 'arrow-up-circle'} size={28} color={sideColor} />
            <Text style={[styles.headerTitle, { color: sideColor }]}>{sideLabel} 주문 확인</Text>
          </View>

          <View style={styles.body}>
            {/* ★어디로 나가는 주문인가★ 「무엇을 얼마에」보다 먼저 온다 — 계좌를 잘못
                고른 것은 수량·가격을 아무리 확인해도 여기서만 잡힌다. 모르는 계좌면
                줄 자체가 없다(빈 칸을 '-' 로 채우지 않는다, §178). */}
            {acct && (
              <>
                <Row label="계좌" value={acct.title} />
                {acct.meta && <Text style={styles.acctMeta}>{acct.meta}</Text>}
                {acct.note && (
                  <Text
                    style={[
                      styles.acctNote,
                      {
                        color: acct.live ? Colors.warning : Colors.textMuted,
                        lineHeight: scaledLineHeight(ORDER_CONFIRM_LINE_HEIGHTS.acctNote, fontScale),
                      },
                    ]}
                  >
                    {acct.note}
                  </Text>
                )}
              </>
            )}
            {/* ★계좌보다도 앞선 사실이다★ 「어느 계좌로 나가는가」를 아무리 확인해도,
                요청이 서버까지 가지 못하는 회에는 [주문 실행] 을 눌러도 아무 일이
                일어나지 않는다. 그 말을 누르기 **전에** 한다(`lib/orderSendReach`).
                닿아 있으면 줄 자체가 없다 — 붙어 있는 회에 겁을 주지 않는다. */}
            {sendWarning && (
              <Text
                style={[
                  styles.sendWarn,
                  { lineHeight: scaledLineHeight(ORDER_CONFIRM_LINE_HEIGHTS.sendWarn, fontScale) },
                ]}
              >
                {sendWarning}
              </Text>
            )}
            {/* ★수량이 이 계좌에서 나갈 수 있는 양인가★ 폼의 「매수가능 금액」·「보유
                수량」 안내줄은 스크롤 위쪽에 있고 이 창이 그것을 덮는다 — 손으로 친
                수량이 그 수를 넘는지는 여태 여기서 한 번도 견주지 않았고, 거절은
                누른 뒤에 증권사가 했다. ★막지는 않는다★ 못 쟀거나 넘치지 않으면
                줄 자체가 없다(§178 — 「초과일지도 모른다」고 겁주지 않는다). */}
            {capacityWarning && (
              <Text
                style={[
                  styles.capacityWarn,
                  { lineHeight: scaledLineHeight(ORDER_CONFIRM_LINE_HEIGHTS.capacityWarn, fontScale) },
                ]}
              >
                {capacityWarning}
              </Text>
            )}
            {(acct || sendWarning || capacityWarning) && <View style={styles.divider} />}
            <Row label="종목" value={`${symbolName || symbol} (${symbol})`} />
            <Row label="구분" value={`${sideLabel} · ${isMarket ? '시장가' : '지정가'}`} color={sideColor} />
            <Row label="수량" value={`${qty.toLocaleString()}주`} />
            <Row label={amounts.priceRow.label} value={amounts.priceRow.value} />
            {/* 곱할 값이 없으면 금액 줄이 아예 없다 — 0원을 지어내지 않는다(§178). */}
            {amounts.amountRows.length > 0 && <View style={styles.divider} />}
            {amounts.amountRows.map((r) => (
              <Row key={r.label} label={r.label} value={r.value} muted={r.muted} />
            ))}
            {amounts.totalRow && (
              <>
                <View style={styles.divider} />
                <Row label={amounts.totalRow.label} value={amounts.totalRow.value} bold color={sideColor} />
              </>
            )}
            {amounts.note && (
              <Text
                style={[
                  styles.amountNote,
                  { lineHeight: scaledLineHeight(ORDER_CONFIRM_LINE_HEIGHTS.amountNote, fontScale) },
                ]}
              >
                {amounts.note}
              </Text>
            )}
          </View>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onCancel}>
              <Text style={styles.cancelText}>취소</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.confirmBtn, { backgroundColor: sideColor }]}
              onPress={onConfirm}
            >
              <Text style={styles.confirmText}>{sideLabel} 주문 실행</Text>
            </TouchableOpacity>
          </View>

          <Text
            style={[
              styles.disclaimer,
              { lineHeight: scaledLineHeight(ORDER_CONFIRM_LINE_HEIGHTS.disclaimer, fontScale) },
            ]}
          >
            ⚠ 본 주문은 사용자가 직접 확인 후 실행됩니다. 슬리피지/지연체결/시세 변동에 따른 손익은 본인 책임입니다.
          </Text>
        </View>
      </View>
    </Modal>
  );
}

function Row({
  label,
  value,
  color,
  bold,
  muted,
}: {
  label: string;
  value: string;
  color?: string;
  bold?: boolean;
  muted?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, muted && { color: Colors.textMuted }]}>{label}</Text>
      <Text
        style={[
          styles.rowValue,
          color ? { color } : null,
          bold && { fontWeight: FontWeight.bold, fontSize: FontSize.md },
          muted && { color: Colors.textMuted, fontWeight: FontWeight.regular },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modal: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.5, shadowRadius: 12 },
      android: { elevation: 8 },
    }),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 16,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },

  body: { padding: Spacing.lg },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
  },
  rowLabel: { color: Colors.textMuted, fontSize: FontSize.sm },
  rowValue: { color: Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.medium },
  divider: { height: 1, backgroundColor: Colors.borderDark, marginVertical: Spacing.sm },
  acctMeta: {
    fontSize: FontSize.xxs,
    color: Colors.textMuted,
    textAlign: 'right',
    marginTop: -4,
  },
  acctNote: {
    fontSize: FontSize.xxs,
    textAlign: 'right',
    marginTop: 3,
  },
  // 계좌 줄과 달리 왼쪽 정렬이다 — 두 줄이 넘는 문장이라 오른쪽 정렬은 읽기 어렵다.
  sendWarn: {
    marginTop: Spacing.sm,
    fontSize: FontSize.xxs,
    color: Colors.warning,
  },
  // 「나가기는 하는가」와 같은 결의 경고라 모양도 같은 한 벌이다 — 다만 이쪽은
  // 고객이 방금 친 수량에 대한 말이라 굵게 적는다(수량 줄 바로 위에서 읽힌다).
  capacityWarn: {
    marginTop: Spacing.sm,
    fontSize: FontSize.xxs,
    color: Colors.warning,
    fontWeight: FontWeight.semibold,
  },
  amountNote: {
    marginTop: Spacing.sm,
    fontSize: FontSize.xxs,
    color: Colors.textMuted,
  },

  footer: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: Colors.buttonNeutral,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  cancelText: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.semibold },
  confirmBtn: {
    flex: 2,
    paddingVertical: 12,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  confirmText: { color: '#fff', fontSize: FontSize.md, fontWeight: FontWeight.bold },

  disclaimer: {
    fontSize: FontSize.xxs,
    color: Colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.lg,
  },
});
