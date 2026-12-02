import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Colors, FontSize, Spacing, Radius } from '@/constants/colors';
import api, { type PaperMarket } from '../api/client';
// 실패를 화면에 실을 때 `client.ts:173` 이 붙인 `API Error: <상태코드>` 접두사를
// 걷어낸다 — 조각 ㋔³⁷ 이 만들고 `app/**` 24곳이 이미 쓰는 그 함수다(새 문구 0개).
import { apiErrorText } from '../lib/apiErrorText';
import { scaledLineHeight } from '../lib/scaledLineHeight';
// ★큰글씨 고객의 줄 높이★ 본문은 fs 날수 11 / lh 16 이라 115% 에서 이미 한글
// 줄상자(1.3)를 밑돌아 줄끼리 붙었다. 폭 320(★재는 글자 **자신**의 `paddingLeft` 가
// 8 을 깎는다★)·갈래 스물의 줄 수 실측과 «안 읽히면 모의 성적을 실전 성적으로
// 읽는다» 는 `lib/paperDisclosuresLineHeight` 머리주석에 있다.
import { PAPER_DISCLOSURES_LINE_HEIGHTS } from '../lib/paperDisclosuresLineHeight';

/**
 * PaperDisclosures — 모의투자가 실전과 **어디서 다른지**.
 *
 * ★왜 필요한가★ 모의투자의 목적은 "실제 프로그램을 체험" 하는 것이다. 무엇이
 * 실전과 다른지 모르면 체험이 아니라 오해가 된다.
 *
 * ★컴플라이언스★ 차이만 보여준다. "그러니 실전에서는 이렇게 하세요" 를 붙이면
 * 투자자문이 된다.
 *
 * 기본은 접혀 있고 펼칠 때만 조회한다.
 */
export default function PaperDisclosures({ market }: { market: PaperMarket }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<{ title: string; detail: string }[] | null>(null);
  const [error, setError] = useState('');
  // 큰글씨 고객의 본문 줄 높이를 배율만큼 같이 키운다(`lib/paperDisclosuresLineHeight`).
  const { fontScale } = useWindowDimensions();
  const itemDetailLH = {
    lineHeight: scaledLineHeight(PAPER_DISCLOSURES_LINE_HEIGHTS.itemDetail, fontScale),
  };

  // 자산군이 바뀌면 이전 안내를 지운다 — 코인 화면에 국내장 시간이 남으면 안 된다.
  useEffect(() => { setItems(null); setError(''); }, [market]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void (async () => {
      try {
        const r = await api.getMyPaperDisclosures(market);
        if (alive) { setItems(r.data.items ?? []); setError(''); }
      } catch (e) {
        // §178: 못 불러온 것을 '차이 없음' 처럼 보여주지 않는다.
        if (alive) {
          setItems(null);
          setError(apiErrorText(e, '안내를 불러오지 못했습니다.'));
        }
      }
    })();
    return () => { alive = false; };
  }, [open, market]);

  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.title}>실전과 다른 점</Text>
        <Text style={styles.toggle}>{open ? '접기' : '펼치기'}</Text>
      </TouchableOpacity>

      {open && (
        <View style={styles.body}>
          {!items && !error && <ActivityIndicator color={Colors.info} />}
          {!!error && <Text style={styles.error}>{error}</Text>}
          {items?.map((it) => (
            <View key={it.title} style={styles.item}>
              <Text style={styles.itemTitle}>· {it.title}</Text>
              <Text style={[styles.itemDetail, itemDetailLH]}>{it.detail}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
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
  body: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.md, gap: Spacing.sm },
  item: { gap: 2 },
  itemTitle: { color: Colors.textPrimary, fontSize: FontSize.xs },
  // ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
  //   `lib/paperDisclosuresLineHeight` 한 벌을 `scaledLineHeight` 로 태운다.
  //   ★`fontSize` 는 **날수 11** 이다★ 바로 위 `itemTitle` 의 `FontSize.xs` 와 값이
  //   같아 눈으로는 구분이 안 되지만, 토큰을 고쳐도 이쪽은 안 움직인다.
  //   ★`paddingLeft: 8` 은 **한쪽 변뿐**이다★ 폭을 세는 회차는 ×2 하지 마라(320px).
  itemDetail: { color: Colors.textMuted, fontSize: 11, paddingLeft: 8 },
  error: { color: Colors.error, fontSize: FontSize.xs },
});
