import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import api, {
  type MyPaperAllMarkets,
  type MyPaperMarketSummary,
  type PaperMarket,
} from '../api/client';
// 실패를 화면에 실을 때 `client.ts:173` 이 붙인 `API Error: <상태코드>` 접두사를
// 걷어낸다 — 조각 ㋔³⁷ 이 만들고 `app/**` 24곳이 이미 쓰는 그 함수다(새 문구 0개).
import { apiErrorText } from '../lib/apiErrorText';

/**
 * PaperMarketCompare — 5자산군 계좌를 나란히 비교.
 *
 * ★왜 필요한가★ 자산군별로 계좌가 분리돼 있어 화면을 하나씩 옮겨다녀야 비교가
 * 됐다. 5개를 다 열어 놓고 "어디서 잘하는지" 볼 방법이 없으면 고객은 자기 강점을
 * 모른 채 연습하게 된다.
 *
 * ★§178★
 *   · **금액이 아니라 %로 비교한다.** 원화 1천만 계좌의 +10만원과 달러 7천 계좌의
 *     +100달러 중 어느 쪽이 나은지 금액으로는 알 수 없다.
 *   · **손대지 않은 자산군은 '미사용'** — '수익률 0%'로 섞으면 안 해본 것과
 *     본전인 것이 같아 보인다.
 *   · 표본이 적으면 승률에 물음표를 붙인다 — 청산 2건으로 "승률 100%" 는
 *     거짓말에 가깝다.
 *
 * ★컴플라이언스★ 숫자만 보여준다. "이 자산군이 잘 맞으시네요" 같은 해석을 붙이면
 * 투자자문이 된다. **정렬조차 수익률 기준으로 하지 않는다** — 순위를 매기는 순간
 * 화면이 추천하는 것처럼 읽힌다. 백엔드가 준 순서를 그대로 쓴다.
 */
export default function PaperMarketCompare({
  onPick,
}: {
  /** 행을 누르면 해당 자산군으로 전환. */
  onPick?: (m: PaperMarket) => void;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<MyPaperAllMarkets | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    void (async () => {
      try {
        const r = await api.getMyPaperAllMarkets();
        if (alive) { setData(r.data); setError(''); }
      } catch (e) {
        // §178: 못 불러온 것을 '거래 없음'처럼 보여주지 않는다.
        if (alive) {
          setData(null);
          setError(apiErrorText(e, '비교 정보를 가져오지 못했습니다.'));
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [open]);

  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.title}>자산군별 성과 비교</Text>
        <Text style={styles.toggle}>{open ? '접기' : '펼치기'}</Text>
      </TouchableOpacity>

      {open && (
        <View style={styles.body}>
          {loading && <ActivityIndicator color={Colors.info} />}
          {!!error && <Text style={styles.error}>{error}</Text>}
          {data?.markets.map((row) => (
            <Row key={row.market} row={row} onPick={onPick} />
          ))}
          {!!data?.notice && <Text style={styles.notice}>{data.notice}</Text>}
        </View>
      )}
    </View>
  );
}

function Row({
  row,
  onPick,
}: {
  row: MyPaperMarketSummary;
  onPick?: (m: PaperMarket) => void;
}) {
  const rate = row.total_return_pct;
  // ★한국식 손익 색★ 상승·수익은 빨강(profit), 하락·손실은 파랑(loss) — KRX 표준.
  // 서구식(초록=상승)을 쓰면 국내 사용자가 정반대로 읽는다.
  const color =
    !row.started || rate === null
      ? Colors.textMuted
      : rate > 0 ? Colors.profit : rate < 0 ? Colors.loss : Colors.textSecondary;

  return (
    <TouchableOpacity style={styles.row} onPress={() => onPick?.(row.market)}>
      <View style={styles.rowLeft}>
        <Text style={styles.label}>{row.label}</Text>
        {row.leveraged && <Text style={styles.badge}>레버리지</Text>}
      </View>

      {row.started ? (
        <View style={styles.rowRight}>
          <Text style={[styles.rate, { color }]}>
            {rate === null ? '—' : `${rate > 0 ? '+' : ''}${rate.toFixed(2)}%`}
          </Text>
          <Text style={styles.meta}>
            {row.closed_trades}건
            {row.win_rate !== null && (
              /* ★표본이 적으면 승률을 단정하지 않는다★ */
              ` · ${row.win_rate.toFixed(0)}%${row.reliable ? '' : '?'}`
            )}
          </Text>
          {/* 평가 못 한 종목이 있으면 총자산을 단정하지 않는다 */}
          {row.partial && <Text style={styles.partial}>부분</Text>}
        </View>
      ) : (
        <Text style={styles.unused}>미사용</Text>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    marginBottom: Spacing.md,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  title: { color: Colors.textSecondary, fontSize: FontSize.sm },
  toggle: { color: Colors.textMuted, fontSize: FontSize.xs },
  body: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.md },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { color: Colors.textPrimary, fontSize: FontSize.sm },
  badge: { color: Colors.warning, fontSize: 10 },
  rate: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
  meta: { color: Colors.textMuted, fontSize: 11 },
  partial: { color: Colors.warning, fontSize: 10 },
  unused: { color: Colors.textMuted, fontSize: 11 },
  error: { color: Colors.error, fontSize: FontSize.xs },
  notice: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
});
