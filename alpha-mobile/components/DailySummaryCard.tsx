// 오늘의 요약 카드 (Phase B4) — 매일 앱을 여는 습관 훅.
//   한 장에: 오늘 체결 건수 · 오늘 실현손익 · 보유 평가손익 · (있으면) 활성 시그널 수.
//
// ★ §178 실데이터 정책: 전부 백엔드 실데이터 조합. 가짜/랜덤/하드코딩 수치 금지.
//   - 조회 실패 → 스켈레톤/정직한 빈상태("—"). 시그널은 실엔드포인트 성공 시에만 표기(데모 금지).
//   - 색: 수익=빨강(profit) / 손실=파랑(loss) — 한국 KRX 관례 유지.
//
// 재사용 엔드포인트 (신규 백엔드 라우트 추가 없음):
//   GET /api/account/summary                       → total_profit / total_profit_rate (평가손익)
//   GET /api/account/executed                      → 오늘(KST) 체결 건수
//   GET /api/account/profit                        → 오늘 실현손익(ScheduledStrategy 청산 realized_pnl 일별)
//   GET /api/ai/autoresearch/signals?asset_class=… → 활성 시그널 수 (live-signals 화면과 동일 소스)
//   GET /api/account/profit/lifetime               → 전 기간 누적 실현손익(창 밖의 과거까지)
//
// 홈의 당겨서 새로고침과 연동: reloadKey prop 이 바뀌면 재조회.

import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Colors, FontSize, FontWeight, Spacing, Radius } from '@/constants/colors';
import { Skeleton } from '@/src/ui';
import api, { type AutoresearchSignalsResp, type LifetimeRealized } from '@/src/api/client';
import { lifetimeCardView } from '@/src/lib/lifetimeRealizedCard';
import { pickFxNote, fxNoteTextToday } from '@/src/lib/fxNote';
import { executedCountView } from '@/src/lib/executedCountScope';
import {
  SUMMARY_OFFLINE_TEXT,
  TILE_LABEL_EXECUTED,
  TILE_LABEL_TODAY_REALIZED,
  TILE_LABEL_EVAL,
  TILE_LABEL_LIFETIME,
  isAllCoreError,
  partialLoadFailText,
  lifetimeRejectedState,
  summaryFailReasonText,
} from '@/src/lib/dailySummaryLoadNote';
import type { LifetimeLoadState } from '@/src/lib/dailySummaryLoadNote';
// 상태코드를 읽는 판정은 이미 한 벌 있다 — 여기서 정규식을 두 벌로 만들지 않는다.
import { apiErrorStatus } from '@/src/lib/apiErrorText';
// 큰글씨 고객의 줄 높이 — RN 은 `lineHeight` 를 배율로 안 곱한다(아래 한 벌의 머리말).
import { scaledLineHeight } from '@/src/lib/scaledLineHeight';
import { DAILY_SUMMARY_SCOPE_NOTE_LINE_HEIGHTS } from '@/src/lib/dailySummaryScopeNoteLineHeight';
import {
  REALIZED_SCOPE_NOTE_TODAY,
  shouldShowRealizedScopeNote,
  shouldShowTodayMissingNote,
  todayRealizedProfit,
  realizedCoverageEndDate,
  todayMissingNoteCardText,
  lifetimeNoteCardText,
  todayPaperNote,
  todayUnconfirmedNote,
  kstTodayIso,
} from '@/src/lib/realizedScope';

// ── 백엔드 응답 계약 (alpha-backend/app/schemas/schemas.py) ──────────────────
interface AccountSummaryLite {
  total_profit: number;
  total_profit_rate: number;
}
interface ExecutedLite {
  created_at: string;
  executed_at: string | null;
}
interface ProfitLite {
  date: string; // ISO 'YYYY-MM-DD' (★KST 기준★ — aggregator 가 KST 로 일자를 자른다)
  profit: number;
  profit_rate: number;
  // 그 날 달러 실현손익을 원화로 환산했을 때만 채워진다(환산이 없으면 null).
  fx_usd_krw?: number | null;
  // 그 날 실현손익 중 «모의투자(연습) 계좌» 몫과 청산 건수.
  // ★`profit` 에서 빼지 않은 값이다★ — 갈라 적기만 한다. 못 갈랐으면 null,
  // 이 필드를 모르는 구버전 백엔드면 undefined — 둘 다 화면은 아무 말도 안 한다.
  paper_profit?: number | null;
  paper_exit_count?: number | null;
  // 그 날 `profit` 에 섞인 «증권사가 체결을 아직 확인해 주지 않은 청산» 건수와,
  // 그 사실을 밝히는 **서버가 지은 한 줄**.
  // ★`profit` 에서 빼지 않은 값이다★ — 갈라 적기만 한다(`paper_profit` 과 같은 규약).
  // 이 칸을 모르는 구버전 백엔드면 undefined — 화면은 그때 아무 말도 안 한다(§178).
  unconfirmed_exits?: number | null;
  unconfirmed_notice?: string | null;
}

type Load = 'loading' | 'ready' | 'error';

// UTC 시각 문자열 → KST(UTC+9, DST 없음) 일자 키. 오늘 체결 판별용.
function kstDayKey(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const k = new Date(t + 9 * 3600 * 1000);
  return `${k.getUTCFullYear()}-${k.getUTCMonth() + 1}-${k.getUTCDate()}`;
}

function signed(n: number): string {
  return `${n >= 0 ? '+' : ''}${Math.round(n).toLocaleString()}`;
}
function signedPct(n: number): string {
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}
function pnlColor(n: number): string {
  return n > 0 ? Colors.profit : n < 0 ? Colors.loss : Colors.textMuted;
}

interface Props {
  /** 홈 당겨서 새로고침과 연동 — 값이 바뀌면 재조회 */
  reloadKey?: number;
}

export default function DailySummaryCard({ reloadKey = 0 }: Props) {
  const router = useRouter();
  // ★범위 고지 여섯 자리의 줄 높이만 배율을 따라간다★ 값은 `StyleSheet` 에 다시 적지
  //   않는다 — 두 곳에 적으면 갈린다(`dailySummaryScopeNoteLineHeight` 머리말).
  const { fontScale } = useWindowDimensions();
  const scopeNoteLH = {
    lineHeight: scaledLineHeight(DAILY_SUMMARY_SCOPE_NOTE_LINE_HEIGHTS.scopeNote, fontScale),
  };
  const [loading, setLoading] = useState(true);

  const [summaryS, setSummaryS] = useState<Load>('loading');
  const [summary, setSummary] = useState<AccountSummaryLite | null>(null);

  const [execS, setExecS] = useState<Load>('loading');
  const [execCount, setExecCount] = useState(0);
  // 서버가 **몇 줄을 줬는지**. 오늘로 거른 수(`execCount`)와 다른 값이다 —
  // 하드캡(50)에 닿았는지는 이것으로만 알 수 있다(`executedCountScope` 머리말).
  // null = 못 셌다(조회 실패). 잘렸다고도 안 잘렸다고도 단정하지 않는다.
  const [execReceived, setExecReceived] = useState<number | null>(null);
  // 그 회의 응답 헤더 — 서버가 **못 물어본 계좌 수**를 여기 싣는다(`X-Executed-Unreachable`).
  // ★목록과 «같은 회» 의 것이라야 한다★ 어긋나면 지난 사정을 지금 일로 말한다
  //   (`app/mock-trading.tsx` 가 보유 헤더에 같은 주의를 이미 적어 두었다).
  const [execHeaders, setExecHeaders] = useState<Headers | null>(null);

  const [profitS, setProfitS] = useState<Load>('loading');
  const [todayRealized, setTodayRealized] = useState<{ profit: number; rate: number } | null>(null);
  // 오늘 실현손익에 환산이 섞였을 때만 적용 환율 문구. 없으면 null → 문구 없음(§178).
  const [todayFx, setTodayFx] = useState<string | null>(null);
  // 오늘을 못 찾았을 때 "집계는 ~까지입니다" 로 밝힐 창의 끝날. 모르면 null.
  const [coverageEnd, setCoverageEnd] = useState<string | null>(null);
  // 오늘 실현손익에 연습으로 낸 몫이 섞였을 때만 한 줄. 없으면 빈 문자열 → 줄 없음.
  const [todayPaper, setTodayPaper] = useState('');
  const [todayUnconfirmed, setTodayUnconfirmed] = useState('');

  // 전 기간 누적 실현손익. null = 못 받음 → `lifetimeCardView` 가 `absent` 를 내고
  // 타일 자체가 안 그려진다(구버전 백엔드는 이 라우트가 404 다 — §178).
  const [lifetime, setLifetime] = useState<LifetimeRealized | null>(null);
  // 그 조회가 «못 받은 것» 인지 «없는 칸» 인지. 위 `lifetime` 만으로는 못 가른다 —
  // 둘 다 `null` 이라 타일이 조용히 사라졌다(2026-09-26 · `dailySummaryLoadNote` 머리말).
  const [lifetimeS, setLifetimeS] = useState<LifetimeLoadState>('loading');

  // null = 시그널 항목 생략 (엔드포인트 실패 등). §178: 데모/가짜 수치 금지.
  const [signalCount, setSignalCount] = useState<number | null>(null);

  // 못 불러온 조회들이 **입을 모아** 말한 사유 한 문장. 없으면 빈 문자열 → 줄이 0픽셀이다.
  // ★종전에는 이 사유가 손안에 있는데 버려졌다(2026-09-26 · `dailySummaryLoadNote` 머리말)★
  const [failReason, setFailReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [s, e, p, sig, lf] = await Promise.allSettled([
      api.getAccountSummary(),
      api.getExecuted(),
      api.getProfit(),
      api.get<AutoresearchSignalsResp>('/api/ai/autoresearch/signals?asset_class=kospi'),
      api.getLifetimeRealized(),
    ]);

    // 평가손익
    if (s.status === 'fulfilled') {
      setSummary(s.value.data as AccountSummaryLite);
      setSummaryS('ready');
    } else {
      setSummary(null);
      setSummaryS('error');
    }

    // 오늘 체결 건수 (KST 기준)
    if (e.status === 'fulfilled') {
      const rows = (e.value.data as ExecutedLite[]) ?? [];
      const today = kstDayKey(new Date().toISOString());
      const n = rows.filter((r) => {
        const key = kstDayKey(r.executed_at ?? r.created_at);
        return key !== null && key === today;
      }).length;
      setExecCount(n);
      setExecReceived(rows.length);
      setExecHeaders(e.value.headers ?? null);
      setExecS('ready');
    } else {
      setExecCount(0);
      setExecReceived(null);
      // ★못 받은 회의 헤더는 버린다★ 남겨 두면 앞 회의 「계좌 N개」가 `—` 옆에 선다.
      setExecHeaders(null);
      setExecS('error');
    }

    // 오늘 실현손익 (백엔드 aggregator 는 ★KST 일자★ 기준 · realized_pnl 실데이터)
    if (p.status === 'fulfilled') {
      const rows = (p.value.data as ProfitLite[]) ?? [];
      const todayKst = kstTodayIso();
      const rec = rows.find((r) => r.date === todayKst) ?? null;
      // ★못 찾은 것을 0 원으로 그리지 않는다(§178)★ 예전에는 오늘 레코드가 없으면
      // `+0원` 을 찍었다. 백엔드는 청산이 없는 날도 `profit: 0` 으로 채워 보내므로
      // (`compute_user_daily_profit`), 못 찾았다는 것은 '오늘 0 원' 이 아니라
      // **오늘 날짜를 집계에서 못 찾았다**는 뜻이다 — 기기 날짜가 서버와 어긋났거나
      // 응답이 비었을 때다. 그 자리에 0 을 그리면 손으로 넣은 주문으로 벌고도
      // '오늘 한 푼도 못 벌었다' 로 읽힌다. 데스크톱은 이미 사유를 낸다.
      setTodayRealized(todayRealizedProfit(rows, todayKst));
      // 오늘을 못 찾았을 때 고객이 다음 수를 둘 수 있게 — 받은 창이 어디까지인지만 밝힌다.
      // 원인(기기 날짜/서버 지연/다른 창)은 말하지 않는다. 우리는 그것을 모른다.
      setCoverageEnd(realizedCoverageEndDate(rows, todayKst));
      // 오늘 숫자에 모의투자 청산이 섞였으면 얼마인지 밝힌다 — 타일의 수는 그대로 둔다.
      setTodayPaper(todayPaperNote(rows, todayKst));
      // 그 수에 ⟪아직 확정 안 된 청산⟫ 이 섞였으면 서버가 지은 한 줄을 그대로 그린다.
      // ★타일의 수는 그대로 둔다★ 확정 전 손익을 빼 버리는 것도 거짓이다(§178).
      setTodayUnconfirmed(todayUnconfirmedNote(rows, todayKst));
      // 오늘 레코드에 환산이 있었을 때만 적용 환율을 밝힌다 — 고객이 검산할 수 있어야 한다.
      const fx = rec ? pickFxNote([rec]) : null;
      setTodayFx(fx ? fxNoteTextToday(fx) : null);
      setProfitS('ready');
    } else {
      setTodayRealized(null);
      setTodayFx(null);
      setCoverageEnd(null);
      // ★못 받은 회에 앞 회의 고지를 남기지 않는다★ 남겨 두면 숫자가 사라진 자리에
      // 「확인 중인 2건이 포함된 수」 만 떠서 무엇을 두고 하는 말인지 알 수 없다.
      setTodayPaper('');
      setTodayUnconfirmed('');
      setProfitS('error');
    }

    // 활성 시그널 수 — 실엔드포인트 성공 시에만. 실패/미제공 시 항목 생략.
    if (sig.status === 'fulfilled') {
      const d = sig.value.data;
      const c = d?.signal_count ?? d?.live_signals?.length ?? null;
      setSignalCount(typeof c === 'number' ? c : null);
    } else {
      setSignalCount(null);
    }

    // 전 기간 누적 실현손익 — 못 받으면 null. 0 원으로 그리지 않는다(§178).
    setLifetime(lf.status === 'fulfilled' ? ((lf.value.data as LifetimeRealized) ?? null) : null);
    // ★못 받은 회를 «그 칸이 없는 서버» 와 가른다(2026-09-26)★ 종전에는 둘 다 `null` 이라
    // 타일이 조용히 사라졌고, 카드가 다른 세 칸에는 붙여 주는 「…을 불러오지 못했습니다 ·
    // 다시 시도」 줄이 이 칸에는 0줄이었다. 404·405 는 그 라우트가 없는 구버전 백엔드라
    // 종전 그대로 아무 말도 안 한다(`absent`) — 없는 칸을 「못 불러왔다」고 하면 그것이 거짓이다.
    const lifetimeState: LifetimeLoadState =
      lf.status === 'fulfilled' ? 'ready' : lifetimeRejectedState(apiErrorStatus(lf.reason));
    setLifetimeS(lifetimeState);

    // ★버리던 `.reason` 을 읽는다★ 어느 칸이 비었는지는 위 줄들이 이미 말한다 —
    // 여기서 모으는 것은 **왜** 비었는가다. 판정·문장은 순수함수 한 벌이 한다.
    // ★말할 것이 없는 갈래는 안 넣는다★ 라우트가 없는 서버의 누적 실현손익(`absent`)은
    // 못 불러온 것이 아니라 애초에 없는 칸이고, 활성 시그널은 원래 조용한 칸이다.
    const rejected: unknown[] = [];
    if (s.status === 'rejected') rejected.push(s.reason);
    if (e.status === 'rejected') rejected.push(e.reason);
    if (p.status === 'rejected') rejected.push(p.reason);
    if (lf.status === 'rejected' && lifetimeState === 'error') rejected.push(lf.reason);
    setFailReason(summaryFailReasonText(rejected));

    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load, reloadKey]);

  // 판정은 순수함수 한 벌이 한다(`dailySummaryLoadNote`) — 「셋 다 실패」와
  // 「일부만 실패」가 서로 겹치거나 둘 다 비는 일이 없도록.
  const loadStates = { summary: summaryS, executed: execS, profit: profitS, lifetime: lifetimeS };
  const allCoreError = isAllCoreError(loadStates);
  // 하나·둘만 못 불러온 회에 그 사실을 말하는 줄. 없으면 빈 문자열이라 0픽셀이다.
  const partialFailText = partialLoadFailText(loadStates);

  // 판정은 데스크톱 사본(`src/lib/lifetimeRealizedCard.ts`)이 한다 — 홈과 수익현황 탭이
  // 같은 계좌에 다른 성과를 말하지 않도록.
  // 「오늘 체결」 타일이 재 본 범위 — 캡에 안 닿았으면 종전과 글자까지 같다.
  const execCountView = executedCountView({
    state: execS,
    received: execReceived,
    today: execCount,
    headers: execHeaders,
  });
  const lifetimeCard = lifetimeCardView(lifetime);
  const lifetimeNote = lifetimeNoteCardText(lifetimeCard.state, lifetimeCard.note);

  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.headRow}
        activeOpacity={0.7}
        onPress={() => router.push('/(tabs)/account' as any)}
      >
        <Text style={styles.title}>오늘의 요약</Text>
        <View style={{ flex: 1 }} />
        <Text style={styles.detailLink}>내 계좌</Text>
        <Ionicons name="chevron-forward" size={13} color={Colors.textMuted} />
      </TouchableOpacity>

      {loading ? (
        <View style={styles.grid}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.tile}>
              <Skeleton width={54} height={11} />
              <Skeleton width={80} height={18} style={{ marginTop: Spacing.md }} />
            </View>
          ))}
        </View>
      ) : allCoreError ? (
        <TouchableOpacity style={styles.offline} onPress={load} activeOpacity={0.7}>
          <Ionicons name="cloud-offline-outline" size={16} color={Colors.warning} />
          <Text style={styles.offlineText}>{SUMMARY_OFFLINE_TEXT}</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.grid}>
          {/* 오늘 체결 — 서버가 최신 50건까지만 주므로(`account.py:33 EXECUTED_LIMIT`)
              캡에 닿았으면 이 수는 **바닥**이다. 판정은 순수함수가 한다. */}
          <Tile
            label={TILE_LABEL_EXECUTED}
            value={execCountView.value}
            unit={execCountView.unit ?? undefined}
          />

          {/* 오늘 실현손익 */}
          <Tile
            label={TILE_LABEL_TODAY_REALIZED}
            value={profitS === 'error' || !todayRealized ? '—' : `${signed(todayRealized.profit)}원`}
            valueColor={todayRealized ? pnlColor(todayRealized.profit) : undefined}
            sub={profitS === 'error' || !todayRealized ? undefined : signedPct(todayRealized.rate)}
            subColor={todayRealized ? pnlColor(todayRealized.profit) : undefined}
          />

          {/* 전 기간 누적 실현손익 — 창(이번달치) 밖의 과거까지 더한 값.
              ★못 받았으면 타일을 아예 그리지 않는다★ 구버전 백엔드(404)에서 `0원` 을
              그리면 홈 첫 화면이 거짓을 말한다. 청산이 한 건도 없으면 `—` 와 사유다. */}
          {lifetimeCard.state !== 'absent' && (
            <Tile
              label={TILE_LABEL_LIFETIME}
              value={lifetimeCard.state === 'ready' ? `${signed(lifetimeCard.amount)}원` : '—'}
              valueColor={lifetimeCard.state === 'ready' ? pnlColor(lifetimeCard.amount) : undefined}
            />
          )}

          {/* 보유 평가손익 */}
          <Tile
            label={TILE_LABEL_EVAL}
            value={summaryS === 'error' || !summary ? '—' : `${signed(summary.total_profit)}원`}
            valueColor={summary ? pnlColor(summary.total_profit) : undefined}
            sub={summaryS === 'error' || !summary ? undefined : signedPct(summary.total_profit_rate)}
            subColor={summary ? pnlColor(summary.total_profit) : undefined}
          />

          {/* 활성 시그널 — 실데이터 있을 때만 (§178) */}
          {signalCount !== null && (
            <Tile label="활성 시그널" value={String(signalCount)} unit="개" />
          )}
        </View>
      )}

      {/* 일부만 못 불러온 회 — 어느 칸이 비었는지 말하고 **다시 부를 자리**를 준다.
          ★종전에는 이 회에 사유도 다시 시도할 자리도 0줄이었다(2026-09-24)★ 다시 시도
          줄은 `allCoreError` 갈래 **안에만** 있었고, 사유 줄들은 전부 `ready` 갈래에만
          붙어서, 셋 중 하나만 죽으면 `—` 하나가 아무 말 없이 서 있었다.
          누르는 일은 위 줄과 같은 `load` 다 — 고객이 두 자리에서 다른 일을 배우지 않도록. */}
      {!loading && partialFailText ? (
        <TouchableOpacity style={styles.offline} onPress={load} activeOpacity={0.7}>
          <Ionicons name="cloud-offline-outline" size={16} color={Colors.warning} />
          <Text style={styles.offlineText}>{partialFailText}</Text>
        </TouchableOpacity>
      ) : null}

      {/* 왜 못 불러왔는지 — 위 두 줄(요약 전체 · 일부)이 **어느 칸**인지만 말하므로
          그 밑에 사유 한 줄을 붙인다. ★종전에는 0줄이었다(2026-09-26)★ 세션이 만료된
          날에도 「불러오지 못했습니다 · 다시 시도」만 떠서, 다시 로그인하면 풀릴 일에
          고객이 새로고침만 되풀이했다(계좌 탭이 `accountFailNote` 로 이미 고친 결함이다).
          실패한 조회들이 **서로 다른 말**을 주면 이 줄은 빈 문자열이라 0픽셀이다(§178). */}
      {!loading && failReason ? (
        <Text style={[styles.scopeNote, scopeNoteLH]}>{failReason}</Text>
      ) : null}

      {/* 「오늘 체결」 이 **바닥**일 때만 — 아닌 화면엔 0픽셀이다. 사유는 둘이고
          (서버 하드캡 · 서버가 못 물어본 계좌) 문장은 둘 다 이미 있는 한 벌을 쓴다
          (`executedList.executedCapNote` · `executedCoverage.executedUnreachableClause`). */}
      {!loading && !allCoreError && execCountView.note ? (
        <Text style={[styles.scopeNote, scopeNoteLH]}>{execCountView.note}</Text>
      ) : null}

      {/* 집계 범위 고지 — 실현손익 숫자를 실제로 그리고 있을 때만.
          데스크톱 수익현황 탭과 같은 문구다(`src/lib/realizedScope.ts` 머리말). */}
      {!loading && !allCoreError && shouldShowRealizedScopeNote(profitS, todayRealized !== null) ? (
        <Text style={[styles.scopeNote, scopeNoteLH]}>{REALIZED_SCOPE_NOTE_TODAY}</Text>
      ) : null}

      {/* 오늘 레코드를 못 찾았을 때의 사유 — `—` 를 설명 없이 두지 않는다.
          문구는 데스크톱 `REALIZED_TODAY_MISSING_NOTE` 와 한 글자도 같다. */}
      {!loading && !allCoreError && shouldShowTodayMissingNote(profitS, todayRealized !== null) ? (
        <Text style={[styles.scopeNote, scopeNoteLH]}>{todayMissingNoteCardText(coverageEnd)}</Text>
      ) : null}

      {/* 환산 고지 — 오늘 실제로 환산이 일어났을 때만 (§178: 없는 환산은 밝히지 않는다).
          ★누적 줄보다 «먼저» 그린다(2026-09-03)★ 이 줄의 환율은 **오늘 레코드 하나**의
          것이고(`rec` 의 `fx_usd_krw`), 아래 누적 줄이 말하는 환율은 조회 시점의 것이라
          (`profit_aggregator.py:275 get_usd_krw()`) 재료가 다르다. 누적 줄 밑에 두면
          그 줄에 딸린 것으로 읽혀 고객이 누적 값을 이 환율로 나눠 검산하고 틀린다.
          수익현황 탭(`app/(tabs)/account.tsx`)도 같은 이유로 창 고지를 전 기간 카드 앞에 둔다. */}
      {!loading && !allCoreError && profitS === 'ready' && todayFx ? (
        <Text style={styles.fxNote}>{todayFx}</Text>
      ) : null}

      {/* 오늘 실현손익에 섞인 연습분 — 숫자를 그리고 있을 때만(§178: 못 갈랐으면 침묵).
          ★타일의 수는 이 줄로 바뀌지 않는다★ 빼지 않고 갈라 적기만 한다 — 전 기간
          카드(`lifetimePaperNote`)·장 마감 알림(`closing_pnl`)과 같은 규칙이다. */}
      {!loading && !allCoreError && profitS === 'ready' && todayRealized && todayPaper ? (
        <Text style={[styles.scopeNote, scopeNoteLH]}>{todayPaper}</Text>
      ) : null}

      {/* 위 숫자가 ⟪확정된 수인가⟫ — 숫자를 그리고 있을 때만(§178: 모르면 침묵).
          ★타일의 수는 이 줄로 바뀌지 않는다★ 실전 엔진은 매도가 **접수(ack)만 된**
          회에도 행을 청산으로 닫고 `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 적으므로,
          진짜 체결가가 확인되면 이 수가 **말없이 바뀐다** — 밝히지 않으면 가정값을
          확정된 실현손익이라 말하는 셈이다.
          ★문장은 서버가 지은 것을 그대로 쓴다★ 「통합 포트폴리오」·텔레그램 `/잔고`·
          `/수익`·AI 코파일럿·PC 전 기간 카드와 한 벌이다(글머리 `⚠ ` 까지 같다). */}
      {!loading && !allCoreError && profitS === 'ready' && todayRealized && todayUnconfirmed ? (
        <Text style={[styles.scopeNote, scopeNoteLH]}>{todayUnconfirmed}</Text>
      ) : null}

      {/* 누적 실현손익의 구간·집계 범위 — 타일이 실제로 그려질 때만.
          어느 숫자를 두고 하는 말인지 접두어로 밝힌다(옆 타일까지 예약매매만 센
          값으로 읽히지 않도록 — `REALIZED_SCOPE_NOTE_TODAY` 와 같은 이유다). */}
      {!loading && !allCoreError && lifetimeNote ? (
        <Text style={[styles.scopeNote, scopeNoteLH]}>{lifetimeNote}</Text>
      ) : null}
    </View>
  );
}

function Tile({
  label, value, unit, sub, valueColor, subColor,
}: {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  valueColor?: string;
  subColor?: string;
}) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel} numberOfLines={1}>{label}</Text>
      <View style={styles.tileValueRow}>
        <Text style={[styles.tileValue, valueColor ? { color: valueColor } : null]} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
        {unit ? <Text style={styles.tileUnit}>{unit}</Text> : null}
      </View>
      {sub ? (
        <Text style={[styles.tileSub, subColor ? { color: subColor } : null]} numberOfLines={1}>{sub}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    padding: Spacing.xl,
    marginBottom: 14,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.lg },
  title: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  detailLink: { fontSize: FontSize.xs, color: Colors.textMuted, marginRight: 2 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  tile: {
    width: '47%',
    flexGrow: 1,
    backgroundColor: Colors.surfaceSunken,
    borderRadius: Radius.md,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.lg,
  },
  tileLabel: { fontSize: FontSize.xs, color: Colors.textMuted, fontWeight: FontWeight.medium },
  tileValueRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: Spacing.sm },
  tileValue: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary, letterSpacing: -0.3 },
  tileUnit: { fontSize: FontSize.xs, color: Colors.textSecondary, marginLeft: 3, marginBottom: 2 },
  tileSub: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold, color: Colors.textMuted, marginTop: 3 },
  // ★줄 높이는 여기 없다★ 배율을 따라가야 해서 화면이 `scopeNoteLH` 로 얹는다.
  scopeNote: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: Spacing.md },
  fxNote: { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: Spacing.sm },

  offline: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    paddingVertical: Spacing.lg,
  },
  offlineText: { fontSize: FontSize.sm, color: Colors.warning, fontWeight: FontWeight.medium },
});
