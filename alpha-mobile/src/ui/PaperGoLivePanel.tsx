import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import { Colors, FontSize, Spacing, Radius } from '@/constants/colors';
import api, {
  type GoLiveMarketReadiness,
  type GoLiveRequirement,
  type PaperMarket,
} from '../api/client';
// 실패를 화면에 실을 때 `client.ts:173` 이 붙인 `API Error: <상태코드>` 접두사를
// 걷어낸다 — 조각 ㋔³⁷ 이 만들고 `app/**` 24곳이 이미 쓰는 그 함수다(새 문구 0개).
import { apiErrorText } from '../lib/apiErrorText';
// 준비물 줄이 «어떻게 갖추는가»(`how`)까지 말한다 — PC 가 이미 그리는 두 줄이다.
import { goLiveReqBodyText, goLiveReqHowLine } from '../lib/goLiveRequirementLine';
// 서버가 열 곳을 모른다고 적은 라이선스 줄 하나만, 폰에 실재하는 화면으로 잇는다.
import {
  goLiveOpensLicenseScreen, GO_LIVE_LICENSE_ACTION_LABEL,
} from '../lib/goLiveLicenseAction';
import { LICENSE_EXPIRY_ROUTE } from '../lib/licenseExpiryBanner';
// ★큰글씨 고객의 줄 높이★ 이 패널 다섯 줄은 띠가 **둘**이다 — 넷(`result`·`notice`·
// `reqDetail`·`reqHow`)은 fs 11 / lh 16 이라 **115% 에서 이미** 한글 줄상자(1.3)를
// 밑돌았고, 「다음 할 일」 본문(`nextText`)은 fs 11 / lh 18 이라 **130% 부터** 밑돈다.
// 폭(328·310·316)·갈래별 줄 수 실측과 «왜 이 줄이 안 읽히면 실계좌로 잘못 넘어가는가»
// 는 `lib/paperGoLiveLineHeight` 머리주석에 있다.
import {
  PAPER_GO_LIVE_BODY_LINE_HEIGHTS, PAPER_GO_LIVE_REQ_LINE_HEIGHTS,
  PAPER_GO_LIVE_NEXT_LINE_HEIGHTS,
} from '../lib/paperGoLiveLineHeight';
import { scaledLineHeight } from '../lib/scaledLineHeight';

/**
 * 서버가 준 행동 지점 → 이 앱에서 실제로 여는 화면.
 *
 * ★모바일의 연결 문은 하나다★ 증권사·거래소 모두 `/instance-add` 로 간다 —
 * 온보딩·설정·인스턴스 탭이 쓰는 **같은 길**이다. 여기서만 다른 문을 내면
 * 그 화면들의 규칙(자산군 선택·키 검증)을 우회하게 된다.
 *
 * ★모르는 값이면 버튼을 만들지 않는다★ 서버가 나중에 새 행동 지점을 추가해도
 * 구버전 앱이 없는 화면으로 고객을 보내지 않도록 — 문구만 보여준다.
 */
const ACTION_LABEL: Record<string, string> = {
  connect_broker: '증권사 연결하기',
  connect_exchange: '거래소 연결하기',
};

/**
 * PaperGoLivePanel — 모의로 만져 본 다음 **실전까지 무엇이 남았는지**.
 *
 * ★왜 폰에도 필요한가★ 모의투자는 "실전 전환을 결정하기 전에 만져 보라"고 있는
 * 것인데, 데스크톱에만 넘어갈 길이 있었다(`PaperGoLive.tsx`). 폰 고객은 자기가
 * 무엇을 갖췄고 무엇이 비어 있는지 — 증권사 키를 넣어야 하는지, 라이선스가
 * 남았는지, 그 자산군에 실거래 연결 수단이 있기는 한지조차 알 수 없었고,
 * 키를 다 넣고 주문을 낸 뒤에야 "라이선스 만료" 를 만났다.
 *
 * ★이 화면은 사실 보고이지 투자 판단 제안이 아니다★
 *   · "지금 실전 가세요 / 준비됐으니 시작하세요" 를 붙이지 않는다.
 *     `ready` 는 **준비물이 갖춰졌다**는 뜻일 뿐이다.
 *   · 서버 `notice`(수익 미보장·모의와 실전의 차이)를 **그대로** 띄운다.
 *
 * ★§178★ 실거래 연결 수단이 아직 없는 자산군(글로벌 현물·선물)은 서버가 준
 * 사유를 그대로 보여준다 — "준비 중" 으로 덮지 않는다. 못 불러오면 그 사유를
 * 내고, '준비 안 됨' 처럼 보여주지 않는다.
 *
 * ★여기서 실자금 주문이 나가지 않는다★ 전환 표시(mark/unmark)는 **기록일 뿐**
 * 이며 어떤 주문 권한도 열지 않는다. 실주문 가능 여부는 지금처럼 라이선스·
 * 증권사 실전 키가 정한다.
 *
 * ★낙관적으로 켜지 않는다★ 표시는 서버 응답을 받은 뒤 다시 조회해서 그린다.
 * 준비물이 모자라 거절당한 고객이 '전환됨' 을 본 채로 남으면 성공 위장이다.
 *
 * 기본은 접혀 있고 펼칠 때만 조회한다(셀룰러 회선).
 */
export default function PaperGoLivePanel({ market }: { market: PaperMarket }) {
  const { fontScale } = useWindowDimensions();
  // ★자리마다 따로 든다★ 두 자리 값이 같아도 한쪽이 바뀔 때 나머지가 끌려가지 않게.
  const resultLH = {
    lineHeight: scaledLineHeight(PAPER_GO_LIVE_BODY_LINE_HEIGHTS.result, fontScale),
  };
  const noticeLH = {
    lineHeight: scaledLineHeight(PAPER_GO_LIVE_BODY_LINE_HEIGHTS.notice, fontScale),
  };
  //: 「다음 할 일」은 폭도 밑수도 위 둘과 다르다 — 그래서 한 벌을 따로 든다.
  const nextLH = {
    lineHeight: scaledLineHeight(PAPER_GO_LIVE_NEXT_LINE_HEIGHTS.nextText, fontScale),
  };
  const [open, setOpen] = useState(false);
  const [row, setRow] = useState<GoLiveMarketReadiness | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  //: 전환 표시를 보내는 중 — 두 번 눌러 두 번 보내지 않도록.
  const [busy, setBusy] = useState(false);
  //: 서버가 준 결과 문구(성공 메시지든 거절 사유든) 그대로.
  const [result, setResult] = useState('');

  // 자산군이 바뀌면 이전 자산군의 준비물을 지운다 — 코인 화면에 증권사 안내가
  // 남으면 고객은 엉뚱한 것을 준비한다. 결과 문구도 같이 지운다(다른 자산군의
  // 거절 사유가 남으면 엉뚱한 것을 고치려 든다).
  useEffect(() => { setRow(null); setError(''); setNotice(''); setResult(''); }, [market]);

  const load = useCallback(async () => {
    try {
      const r = await api.getGoLiveReadiness();
      const found = (r.data.markets ?? []).find((m) => m.market === market) ?? null;
      setRow(found);
      setNotice(r.data.notice ?? '');
      // 서버가 이 자산군을 모르면 지어내지 않는다(§178).
      setError(found ? '' : '이 자산군의 준비 상태를 서버가 알려주지 않았습니다.');
    } catch (e) {
      setRow(null);
      setError(apiErrorText(e, '준비 상태를 가져오지 못했습니다.'));
    }
  }, [market]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void (async () => { if (alive) await load(); })();
    return () => { alive = false; };
  }, [open, load]);

  /**
   * 실전 전환 표시를 바꾸고 **서버 응답으로** 다시 그린다.
   *
   * ★거절하면 거절한 대로 보여준다★ 먼저 켜 두고 나중에 되돌리면, 그 사이
   * 고객은 열리지도 않은 권한을 얻었다고 믿는다.
   */
  const toggleLive = async () => {
    if (!row || busy) return;
    setBusy(true);
    setResult('');
    try {
      const r = row.went_live
        ? await api.unmarkGoLive(row.market)
        : await api.markGoLive(row.market);
      setResult(r.data.ok ? (r.data.message ?? '') : (r.data.reason ?? '표시하지 못했습니다.'));
      await load();
    } catch (e) {
      setResult(apiErrorText(e, '표시하지 못했습니다.'));
    } finally {
      setBusy(false);
    }
  };

  const remaining = row ? row.requirements.filter((r) => !r.done).length : 0;

  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.header}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.title}>실전 전환 준비 상태</Text>
        <Text style={styles.toggle}>{open ? '접기' : '펼치기'}</Text>
      </TouchableOpacity>

      {open && (
        <View style={styles.body}>
          {!row && !error && <ActivityIndicator color={Colors.info} />}
          {!!error && <Text style={styles.error}>{error}</Text>}

          {!!row && (
            <>
              <View style={styles.summaryRow}>
                <Text style={styles.marketLabel}>
                  {row.label}
                  {row.leveraged ? ' · 레버리지' : ''}
                </Text>
                <StatusBadge row={row} remaining={remaining} />
              </View>

              {row.requirements.map((rq) => (
                <RequirementRow key={rq.key} rq={rq} />
              ))}

              {/* 다음 할 일 한 가지 — 서버가 고른 것을 그대로 옮긴다. */}
              {!!row.next_step && (
                <View style={styles.nextBox}>
                  <Text style={styles.nextLabel}>다음 할 일</Text>
                  <Text style={[styles.nextText, nextLH]}>{row.next_step}</Text>
                  {!!ACTION_LABEL[row.next_step_action] && (
                    <TouchableOpacity
                      style={styles.actionBtn}
                      onPress={() => router.push('/instance-add' as any)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.actionText}>
                        {ACTION_LABEL[row.next_step_action]}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {/* 전환 표시 — 기록일 뿐 주문 권한이 아니다. */}
              <GoLiveMark row={row} busy={busy} onToggle={toggleLive} />

              {/* ★서버가 준 결과를 그대로★ 거절 사유를 덮지 않는다(§178). */}
              {!!result && <Text style={[styles.result, resultLH]}>{result}</Text>}

              {/* ★서버 문구를 그대로★ — 해석을 덧붙이면 투자자문이 된다. */}
              {!!notice && <Text style={[styles.notice, noticeLH]}>{notice}</Text>}
            </>
          )}
        </View>
      )}
    </View>
  );
}

/**
 * 전환 표시 줄 — 표시하거나 되돌린다. ★기록이지 주문 권한이 아니다★
 *
 * ★준비가 안 됐으면 버튼을 내지 않는다★ 눌러도 서버가 거절할 것을 눌러 보게
 * 하는 대신, 무엇이 남았는지는 위의 준비물 줄이 이미 말하고 있다.
 */
function GoLiveMark({
  row,
  busy,
  onToggle,
}: {
  row: GoLiveMarketReadiness;
  busy: boolean;
  onToggle: () => void;
}) {
  if (row.went_live) {
    return (
      <View style={styles.markRow}>
        <Text style={styles.wentLive}>
          실전 전환함 — {row.went_live_at || '시각 기록 없음'}
        </Text>
        <TouchableOpacity onPress={onToggle} disabled={busy} accessibilityRole="button">
          <Text style={[styles.markLink, busy && styles.markLinkOff]}>
            {busy ? '처리 중…' : '표시 해제'}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (!row.ready) return null;
  return (
    <View style={styles.markRow}>
      <TouchableOpacity onPress={onToggle} disabled={busy} accessibilityRole="button">
        <Text style={[styles.markLink, busy && styles.markLinkOff]}>
          {busy ? '처리 중…' : '이 자산군은 실전으로 전환했습니다 (기록만 남깁니다)'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

/**
 * 상태 한 조각.
 *
 * ★'준비됨' 을 남발하지 않는다★ 연결 수단이 제품에 없는 자산군(`supported:false`)
 * 은 준비물을 갖춰도 못 간다 — 그때는 '연결 수단 없음' 이라고 적는다.
 */
function StatusBadge({ row, remaining }: { row: GoLiveMarketReadiness; remaining: number }) {
  if (!row.supported) {
    return <Text style={[styles.badge, { color: Colors.textMuted }]}>연결 수단 없음</Text>;
  }
  if (row.went_live) {
    // ★넘어갔어도 막힌 것은 막혔다고 말한다★ 라이선스가 만료되면 실주문이 안
    // 나간다 — '실전 전환함' 으로 덮으면 주문을 낼 때가 되어서야 안다.
    return (
      <Text style={[styles.badge, { color: Colors.info }]}>
        실전 전환함
        {remaining > 0 ? `  남은 준비물 ${remaining}` : ''}
      </Text>
    );
  }
  if (row.ready) {
    return <Text style={[styles.badge, { color: Colors.success }]}>준비물 갖춤</Text>;
  }
  return <Text style={[styles.badge, { color: Colors.warning }]}>남은 준비물 {remaining}</Text>;
}

/**
 * 준비물 한 줄 — 갖췄는지 표시 + 지금 상태 문장 + **갖추려면 무엇을 하는가**.
 *
 * ★서버가 준 두 칸을 다 읽는다★ 종전에는 `detail`(지금 상태)만 그려서,
 * 서버가 같이 보내 주는 `how`(방법)를 읽는 자리가 폰에 **0곳**이었다.
 * 판정·고르기는 `lib/goLiveRequirementLine` 한 벌이 한다(PC 와 같은 규칙).
 *
 * ★갈 곳이 있으면 그 줄에서 바로 간다★ 글로만 알려주고 화면을 스스로
 * 찾아가게 하지 않는다. 다만 **서버가 아는 곳만** 연다(`ACTION_LABEL`) —
 * 모르는 값에 버튼을 만들면 구버전 앱이 없는 화면으로 고객을 보낸다.
 */
function RequirementRow({ rq }: { rq: GoLiveRequirement }) {
  // ★폭이 328 이 아니라 310 이다★ 이 칸은 `reqMark`(width 12)와 `gap`(6) 뒤의
  //   `flex: 1` 안이라 위 두 줄과 **셈이 다르다** — 그래서 한 벌을 따로 든다.
  const { fontScale } = useWindowDimensions();
  const reqDetailLH = {
    lineHeight: scaledLineHeight(PAPER_GO_LIVE_REQ_LINE_HEIGHTS.reqDetail, fontScale),
  };
  const reqHowLH = {
    lineHeight: scaledLineHeight(PAPER_GO_LIVE_REQ_LINE_HEIGHTS.reqHow, fontScale),
  };
  const body = goLiveReqBodyText(rq);
  const howLine = goLiveReqHowLine(rq);
  const actionLabel = !rq.done ? ACTION_LABEL[rq.action] : undefined;
  return (
    <View style={styles.reqRow}>
      <Text style={[styles.reqMark, { color: rq.done ? Colors.success : Colors.textMuted }]}>
        {rq.done ? '✓' : '·'}
      </Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.reqLabel}>
          {rq.label}
          {/* 갖추지 않아도 전환을 막지 않는 항목은 그렇다고 적는다 —
              연습 기록이 적다는 이유로 못 넘어간다고 오해하지 않도록. */}
          {!rq.blocking && !rq.done ? ' (필수 아님)' : ''}
        </Text>
        {!!body && <Text style={[styles.reqDetail, reqDetailLH]}>{body}</Text>}
        {!!howLine && <Text style={[styles.reqHow, reqHowLH]}>{howLine}</Text>}
        {!!actionLabel && (
          <TouchableOpacity
            onPress={() => router.push('/instance-add' as any)}
            accessibilityRole="button"
          >
            <Text style={styles.reqLink}>{actionLabel}</Text>
          </TouchableOpacity>
        )}
        {/*
          ★서버가 열 곳을 모르는 줄 하나 — 라이선스★ 종전에는 「갱신 후 실전
          거래를 연결할 수 있습니다」라고만 적히고 **어디서 갱신하는지 물을
          자리가 이 화면에 0곳**이었다(라이선스는 준비물 첫 줄이라 만료되면
          자산군 줄 전부에 선다). 폰에서 그 말을 하는 화면은 「내 라이선스」 하나다.
          ★여기서도 권유하지 않는다★ 「사세요」가 아니라 갈 곳만 적는다.
        */}
        {goLiveOpensLicenseScreen(rq) && (
          <TouchableOpacity
            onPress={() => router.push(LICENSE_EXPIRY_ROUTE as any)}
            accessibilityRole="button"
          >
            <Text style={styles.reqLink}>{GO_LIVE_LICENSE_ACTION_LABEL}</Text>
          </TouchableOpacity>
        )}
      </View>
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
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  marketLabel: { color: Colors.textPrimary, fontSize: FontSize.sm },
  badge: { fontSize: 11 },
  wentLive: { color: Colors.textMuted, fontSize: 11, flex: 1 },
  markRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDark,
    paddingTop: Spacing.sm,
  },
  markLink: {
    color: Colors.info,
    fontSize: 11,
    textDecorationLine: 'underline',
    // 손가락으로 누를 것 — 글자만큼만 잡히면 폰에서 안 눌린다.
    paddingVertical: 6,
  },
  markLinkOff: { color: Colors.textMuted },
  // ★줄 높이는 여기 안 적는다★ 큰글씨 고객에게는 배율만큼 같이 커져야 하므로
  //   `lib/paperGoLiveLineHeight` 한 벌을 `scaledLineHeight` 로 태운다.
  result: { color: Colors.textSecondary, fontSize: 11 },
  reqRow: { flexDirection: 'row', gap: 6 },
  reqMark: { fontSize: FontSize.xs, width: 12 },
  reqLabel: { color: Colors.textPrimary, fontSize: FontSize.xs },
  reqDetail: { color: Colors.textMuted, fontSize: 11, marginTop: 1 },
  // 방법 줄은 상태 줄보다 한 단 흐리게 — 「지금 어떤가」와 「무엇을 하면 되는가」를
  // 눈으로 가를 수 있어야 한다(PC 도 같은 순서·같은 위계로 그린다).
  reqHow: { color: Colors.textMuted, fontSize: 11, marginTop: 1, opacity: 0.85 },
  reqLink: {
    color: Colors.info,
    fontSize: 11,
    textDecorationLine: 'underline',
    // 손가락으로 누를 것 — 글자만큼만 잡히면 폰에서 안 눌린다.
    paddingVertical: 6,
  },
  nextBox: {
    backgroundColor: Colors.surfaceSunken,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    gap: 4,
  },
  nextLabel: { color: Colors.textSecondary, fontSize: 11 },
  nextText: { color: Colors.textPrimary, fontSize: FontSize.xs },
  actionBtn: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    backgroundColor: Colors.info,
  },
  actionText: { color: '#fff', fontSize: FontSize.xs },
  notice: {
    color: Colors.textMuted,
    fontSize: 11,
    borderTopWidth: 1,
    borderTopColor: Colors.borderDark,
    paddingTop: Spacing.sm,
  },
  error: { color: Colors.error, fontSize: FontSize.xs },
});
