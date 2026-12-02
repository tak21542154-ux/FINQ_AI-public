/**
 * aiReportShape.ts — 「AI 분석 리포트」 패널이 서버 응답을 ★제 이름으로★ 읽게 하는 한 벌 (순수)
 *   (2026-10-14 · 조각 `ᵈʳᵛ-ᵃⁱʳᵖᵗˢʰᵃᵖᵉ`)
 *
 * ★지어낸 문제가 아니다 — ⟪운영 서버⟫ 를 직접 찔러서 셌다(추측 0건 · 2026-10-14 12:2x KST)★
 *
 * ⑴ `curl https://api.krai.co.kr/api/ai/report/morning` 가 실제로 내려준 칸 이름 ::
 *      report_date · generated_at · market_sentiment · sentiment_reason ·
 *      top_recommendations · sector_highlights · risk_notes · summary · source ·
 *      indices_available · index_as_of · kospi_return_pct · kosdaq_return_pct ·
 *      notice · unavailable · disclaimer
 *    그런데 `AIReport.tsx` 가 읽던 칸은 ★market_outlook · key_points · sentiment ·
 *    recommendations★ 넷이었다 — ⟪서버가 보내지 않는 이름⟫ 넷이다.
 *    ⟹ 고객이 「🤖 AI 분석 리포트」 를 열면 「📊 오늘 시장 브리핑」 상자가
 *      ★통째로 빈 채★ 떠 있었다(`briefing` 이 truthy 라 「데이터 없음」 조차 안 떴다).
 *      그 날 서버는 ⟪정말로 잰 값⟫ 을 싣고 있었다 — 코스피 +0.83% · 코스닥 -0.42%
 *      (`index_as_of: 2026-10-14` · FinanceDataReader 실데이터) · 감성 BEARISH ·
 *      근거 「종목 5/5개 매도 시그널」 · 급락 주의 5건.
 *
 * ⑵ 종목 줄도 ★칸 이름이 갈려 있었다★ `/api/ai/recommendations` 와
 *    `top_recommendations[]` 의 원소는 `stock_code`·`confidence`·`vote_count`·
 *    `signals`·`reasoning` 이다(백엔드 `app/ai/stock_recommender.py:294~`).
 *    화면은 `code`·`name`·`reason` 을 읽었다 — ⟹ 「종목」 칸이 ★빈 칸★,
 *    「근거」 칸이 ★`-`★, 앙상블 「개별 시그널」 의 이름이 ★`undefined`★ 였다.
 *
 * ⑶ ★§178 — 화면이 ⟪재지 않은 수⟫ 를 하나 지어내고 있었다★
 *    `strength: r.confidence || 0.5` — 서버가 「데이터 부족」 으로 `confidence: 0.0`
 *    을 보낸 종목(`stock_recommender.py:240` — 종가가 2개 미만인 종목)에서 JS `||`
 *    가 그 0 을 ★0.5★ 로 바꿨다. 즉 ⟪아무것도 못 잰 종목⟫ 이 화면에서 ★50%★ 막대로
 *    그려졌다. 여기서는 모르면 `null` 이고 화면은 ★막대를 안 그리고 「—」 를 적는다★.
 *
 * ⑷ ★그 수의 이름도 ⟪신뢰도⟫ 가 아니다★ 서버의 `confidence` 는
 *    `agreement = max(vote, 6 - vote) / 6` (`stock_recommender.py:265`) — 지표 6개 중
 *    다수 쪽이 몇 개인가, 즉 ★동의율★ 이고 ★바닥이 50%★ 다(3/6). 「신뢰도」 라고
 *    적으면 ⟪AI 가 모든 종목을 최소 50% 확신한다⟫ 로 읽힌다. BACKLOG 의 P0 항목
 *    「뉴스 감성의 '확신도' 가 점수를 백분율로 되쓴 값이다」 가 ★바로 이 일이 생길
 *    것을 경고해 두었고★(「다음 사람이 이 값을 화면에 붙이면 그 순간 §178 위반」),
 *    데스크톱은 같은 사유로 이미 지웠다(`alpha-desktop/src/data/aiSignal.ts` 머리말).
 *    ⟹ 여기서는 ★지우지 않고 제 이름으로 적는다★ — 동의율은 ⟪잰 값⟫ 이라 정직하다.
 *
 * ★모르는 것은 말하지 않는다(§178)★ 서버는 종목 ⟪이름⟫ 을 보내지 않는다 —
 *   `name` 칸을 지어내지 않고 코드만 적는다. 감성 ⟪점수⟫ 도 보내지 않는다 —
 *   종전 `(sentiment.score * 100)점` 자리는 ★그리지 않는다★.
 */

/** 종목 한 줄 — 서버가 실제로 보내는 칸만 담는다. */
export interface AiRecRow {
  /** `stock_code`(없으면 `code`). 둘 다 없는 원소는 ★줄을 만들지 않는다★. */
  code: string;
  /** `BUY` | `SELL` | `HOLD` — 서버 문자열 그대로. */
  action: string;
  /** 지표 동의율 0~1. ★모르면 `null`★ (0 을 0.5 로 바꾸지 않는다). */
  agreement: number | null;
  /** 강세 지표 개수(`vote_count`). 모르면 `null`. */
  voteCount: number | null;
  /** 센 지표 전체 개수(`signals.length`). 모르면 `null`. */
  voteTotal: number | null;
  /** `reasoning`(없으면 `reason`). 빈 값은 `null`. */
  reason: string | null;
}

/** 「📊 오늘 시장 브리핑」 상자가 그릴 것 — 서버가 준 것만 담는다. */
export interface AiMorningBriefingView {
  /** `summary`(없으면 `market_outlook`). 줄바꿈을 품는다. */
  outlook: string | null;
  /** `sector_highlights`(없으면 `key_points`). */
  keyPoints: string[];
  /** `market_sentiment`(없으면 `sentiment.label`). */
  sentimentLabel: string | null;
  /** `sentiment_reason`(없으면 `sentiment.summary`). */
  sentimentReason: string | null;
  /** `top_recommendations`(없으면 `recommendations`). */
  recommendations: AiRecRow[];
}

type Dict = Record<string, unknown>;

function asDict(v: unknown): Dict | null {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Dict) : null;
}

function asText(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

/** 0 이상 1 이하의 ★유한한★ 수만 통과시킨다. 그 밖(문자열·NaN·undefined)은 `null`. */
function asRatio(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (v < 0 || v > 1) return null;
  return v;
}

function asCount(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (v < 0 || !Number.isInteger(v)) return null;
  return v;
}

/**
 * 서버가 준 종목 배열을 줄로 바꾼다.
 *
 * 받는 꼴은 ⟪둘 다⟫ 다 — `/api/ai/report/morning` 은 `top_recommendations`,
 * `/api/ai/recommendations` 는 `recommendations` 로 ★같은 원소★ 를 보낸다.
 * 배열 자체를 넘겨도 된다.
 */
export function aiRecRows(raw: unknown): AiRecRow[] {
  let arr: unknown = raw;
  const d = asDict(raw);
  if (d) arr = d.top_recommendations ?? d.recommendations;
  if (!Array.isArray(arr)) return [];

  const rows: AiRecRow[] = [];
  for (const item of arr) {
    const o = asDict(item);
    if (!o) continue;
    const code = asText(o.stock_code) ?? asText(o.code);
    if (!code) continue; // 이름을 못 부르는 줄은 그리지 않는다
    rows.push({
      code,
      action: asText(o.action) ?? 'HOLD',
      agreement: asRatio(o.confidence),
      voteCount: asCount(o.vote_count),
      voteTotal: Array.isArray(o.signals) ? o.signals.length : null,
      reason: asText(o.reasoning) ?? asText(o.reason),
    });
  }
  return rows;
}

/** 장전 브리핑 응답을 상자가 그릴 꼴로 바꾼다. 통째로 모르면 `null`. */
export function aiMorningBriefingView(raw: unknown): AiMorningBriefingView | null {
  const d = asDict(raw);
  if (!d) return null;

  const legacySentiment = asDict(d.sentiment);
  const points = Array.isArray(d.sector_highlights)
    ? d.sector_highlights
    : Array.isArray(d.key_points)
      ? d.key_points
      : [];

  return {
    outlook: asText(d.summary) ?? asText(d.market_outlook),
    keyPoints: points.map(asText).filter((t): t is string => t !== null),
    sentimentLabel:
      asText(d.market_sentiment) ?? (legacySentiment ? asText(legacySentiment.label) : null),
    sentimentReason:
      asText(d.sentiment_reason) ?? (legacySentiment ? asText(legacySentiment.summary) : null),
    recommendations: aiRecRows(d),
  };
}

/** 동의율을 적는다 — ★모르면 「—」★ 다(0% 와 ⟪모른다⟫ 를 같게 적지 않는다). */
export function agreementPctLabel(agreement: number | null): string {
  return agreement === null ? '—' : `${Math.round(agreement * 100)}%`;
}

/** 「6개 중 5개 강세」 — 센 것만 적는다. 모르면 `null` 이라 ★0픽셀★ 이다. */
export function voteFractionLabel(row: Pick<AiRecRow, 'voteCount' | 'voteTotal'>): string | null {
  if (row.voteCount === null || row.voteTotal === null || row.voteTotal === 0) return null;
  return `${row.voteTotal}개 중 ${row.voteCount}개 강세`;
}

/* ───────────────────────────────────────────────────────────────────────────
 * 「🔍 이상 감지 알림」 — ★같은 병이 이 상자에도 ⟪그대로⟫ 남아 있었다★
 *   (2026-10-15 · 조각 `ᵈʳᵛ-ᵃⁱʳᵖᵗᵃⁿᵒᵐ`)
 *
 * 위 조각(`ᵈʳᵛ-ᵃⁱʳᵖᵗˢʰᵃᵖᵉ`)은 브리핑·종목 줄만 고치고 ⟪`/api/ai/anomalies` 상자는
 * 0글자⟫ 라고 적어 두었다 — ★그 상자도 서버가 보내지 않는 칸을 읽고 있었다.★
 *
 * ★운영 서버를 직접 찔러서 셌다(추측 0건 · 2026-10-15 09:3x KST)★
 *   `curl https://api.krai.co.kr/api/ai/anomalies` →
 *     checked_at · source · unavailable · total_anomalies · high_count ·
 *     medium_count · anomalies[{ anomaly_type · stock_code · severity ·
 *     message · details · detected_at }]
 *   그런데 `AIReport.tsx` 가 읽던 칸은 ★code · type · description★ 셋 —
 *   ⟪서버가 한 번도 보내지 않는 이름⟫ 이다(백엔드
 *   `app/ai/anomaly_detector.py:226~232` 가 그 여섯 칸만 만든다 ·
 *   `code`·`description` 은 백엔드 전체에 0건).
 *   ⟹ 그 날 운영은 이상 9건(HIGH 4건 — 「005930 가격 급락 — 5봉 내 -19.61%」 ·
 *     「000660 … -24.20%」 …)을 싣고 있었는데, 고객 화면에는 ★「HIGH」 「MEDIUM」
 *     이라고만 적힌 빈 상자 여덟 개★ 가 섰다(종목코드 칸·사유 칸이 둘 다
 *     `undefined` → 0글자).
 *
 * ★같은 응답을 ⟪공개 홈페이지⟫ 는 맞게 읽고 있었다★
 *   `_homepage_cafe24/finqai.php:1717` 이 `it.message` 를 적는다 ⇒ 돈을 안 낸
 *   방문자는 사유를 읽고, ★돈을 낸 고객의 트레이딩 화면만 빈 상자★ 였다.
 *
 * ★모르면 말하지 않는다(§178)★ 심각도를 못 읽은 회는 ⟪LOW⟫ 로 바꿔 적지 않고
 *   `null` 이다(회색 상자 + 그 칸 0픽셀) · 종목코드가 없으면 지어내지 않는다 ·
 *   ⟪적을 것이 하나도 없는 원소⟫(코드·사유 둘 다 없음)는 상자를 만들지 않는다 —
 *   빈 상자가 서는 것이 바로 이 조각이 없앤 결함이다.
 * ─────────────────────────────────────────────────────────────────────────── */

/** 심각도 — 서버가 보내는 세 값(`anomaly_detector.AnomalyEvent.severity`). */
export type AiAnomalySeverity = 'HIGH' | 'MEDIUM' | 'LOW';

/** 이상 감지 한 줄 — 서버가 실제로 보내는 칸만 담는다. */
export interface AiAnomalyRow {
  /** `stock_code`(없으면 `code`). ★모르면 `null`★ — 지어내지 않는다. */
  code: string | null;
  /** `message`(없으면 `description`). 모르면 `null`. */
  message: string | null;
  /** `anomaly_type`(없으면 `type`). 모르면 `null`. */
  type: string | null;
  /** `HIGH`|`MEDIUM`|`LOW` 만. ★그 밖은 `null`★ (LOW 로 바꿔 적지 않는다). */
  severity: AiAnomalySeverity | null;
  /** `detected_at`. 모르면 `null`. */
  detectedAt: string | null;
}

function asSeverity(v: unknown): AiAnomalySeverity | null {
  const t = asText(v);
  if (t === 'HIGH' || t === 'MEDIUM' || t === 'LOW') return t;
  return null;
}

/**
 * 이상 감지 응답을 상자가 그릴 줄로 바꾼다.
 *
 * 응답 전체(`{anomalies: [...]}`)를 넘겨도 되고 배열을 바로 넘겨도 된다.
 * ★적을 것이 하나도 없는 원소는 줄을 만들지 않는다★ — 종전 결함이 바로
 * ⟪적을 것이 없는데도 선 상자⟫ 였다.
 */
export function aiAnomalyRows(raw: unknown): AiAnomalyRow[] {
  let arr: unknown = raw;
  const d = asDict(raw);
  if (d) arr = d.anomalies;
  if (!Array.isArray(arr)) return [];

  const rows: AiAnomalyRow[] = [];
  for (const item of arr) {
    const o = asDict(item);
    if (!o) continue;
    const code = asText(o.stock_code) ?? asText(o.code);
    const message = asText(o.message) ?? asText(o.description);
    if (!code && !message) continue; // 적을 것이 0글자인 상자는 세우지 않는다
    rows.push({
      code,
      message,
      type: asText(o.anomaly_type) ?? asText(o.type),
      severity: asSeverity(o.severity),
      detectedAt: asText(o.detected_at),
    });
  }
  return rows;
}

/* ───────────────────────────────────────────────────────────────────────────
 * 「⚙ AI 전략 최적화 결과」 상자 — ⟪난수로 만든 점수⟫ 를 실적처럼 적지 않는다
 *   (2026-10-15 · 조각 `ᵈʳᵛ-ᵃⁱʳᵖᵗᵒᵖᵗ`)
 *
 * ★지어낸 문제가 아니다 — ⟪운영 서버⟫ 를 직접 찔러서 셌다(추측 0건 · 2026-10-15)★
 *   `curl https://api.krai.co.kr/api/ai/optimization/history?limit=3` ⟹ 이력이
 *   ★2건★ 이고 둘 다 ⟪2026-03-22·03-24⟫ 다. 그 안의 점수 ::
 *     샤프 6.2112 · 총수익률 +33.48% · 승률 59.17% · 최대낙폭 14.04% · 거래 67건
 *
 * ⑴ ★그 수는 ⟪난수⟫ 다★ 지금 백엔드에서 `max_drawdown` 에 값이 들어가는 자리는
 *   ★두 곳뿐⟫ 이고 둘 다 ⟪0.0⟫ 이다 — `BacktestScore.max_drawdown: float = 0.0`
 *   (`strategy_optimizer.py:45`) · `_real_backtest(...) → BacktestScore(…,
 *   max_drawdown=0.0, …)`(`:164`). 즉 ⟪지금 코드가 만든 기록⟫ 의 최대낙폭은
 *   ★언제나 0.0★ 이다. 운영 이력의 13.66·14.04·8.99·11.48 은 그 전(§178 수선 전)
 *   `_heuristic_score()` 가 `random.gauss` 로 ★만들어낸⟫ 값이다 — 그 함수의 경위는
 *   `strategy_optimizer.py:94~98` 이 제 머리말에 적어 두었다.
 * ⑵ ★그런데 화면이 그것을 「AI 전략 최적화 결과」 로 적고 있었다★ `AIReport.tsx` 가
 *   `score_after` 네 칸을 그대로 그렸다 ⟹ ★돈을 낸 고객이 샤프 6.21 · +33.48% 를
 *   ⟪제품이 잰 성과⟫ 로 읽었다★. `note` 줄도 같은 난수를 문장으로 되쓴다.
 * ⑶ ★부호를 손으로 박아 두었다★ `+{total_return_pct}%` · `-{max_drawdown}%` —
 *   음수 수익률이 오면 ★`+-12.34%`★ 로, 안 잰 낙폭 0.0 은 ★`-0.00%`★ 로
 *   ⟪낙폭이 없었다⟫ 고 단정했다.
 * ⑷ ★「이력」 이 시간순이 아니다★ `get_history`(`:392`)는 ⟪파일명⟫ 을 역순 정렬한다 —
 *   파일명이 `{strategy_id}_{ts}.json` 이라 ★전략 이름이 먼저 정렬된다★. 그래서
 *   `limit=1` 이 내려 준 머리가 ⟪`test` 전략의 03-22⟫ 였고 ⟪`default` 의 03-24⟫ 가
 *   아니었다. 여기서는 받은 것 가운데 `run_at` 이 ★가장 늦은 것★ 을 고른다.
 * ⑸ ★시간대를 ⟪모르는⟫ 시각을 고객 벽시계로 단정했다★ 2026-10-15(`7224a7d39`) 전에
 *   UTC 컨테이너가 쌓은 기록의 `run_at` 에는 꼬리표가 0개인데, 화면이 그 글자를
 *   `new Date(...).toLocaleString("ko-KR")` 에 넘겼다 — ES 규격상 ⟪그 브라우저의 지역
 *   시간⟫ 으로 읽혀 22:00 UTC 가 「2026. 3. 24. 오후 10:00」 으로 적혔다(참값은
 *   2026-03-25 07:00 KST · 하루 9시간 어긋남). 여기서는 꼬리표가 없으면 `runAt` 에
 *   담지 않고 ⟪적힌 그대로⟫(`runAtPlain`)와 ★사유⟫(`runAtNote`)를 낸다.
 *
 * ★모르면 숫자를 한 자도 적지 않는다(§178)★ 믿을 수 없는 기록이면 네 칸과 `note`·
 *   `improved` 를 ⟪전부⟫ 비우고 ★사유만★ 낸다 — 점수를 고쳐 적거나 추정하지 않는다.
 * ★상자를 없애지도 않았다★ 전략 이름·실행 시각은 ⟪정말로 그 기록에 있는 것⟫ 이라
 *   그대로 적는다(고객이 ⟪언제 것인지⟫ 를 볼 수 있어야 한다).
 * ★이 한 벌이 ⟪백엔드가 낙폭을 재기 시작하는 날⟫ 빨강으로 알린다★
 *   `aiOptimizerView.contract.test.mjs` 가 `strategy_optimizer.py` 의 그 두 줄을
 *   ⟪소스로⟫ 대조한다 — 실측 낙폭이 들어오면 여기 판정도 같이 고쳐야 한다.
 * ─────────────────────────────────────────────────────────────────────────── */

/** 최적화 이력 한 건이 화면에 서는 꼴. ★숫자 칸은 믿을 수 있을 때만 글자가 든다★ */
export interface AiOptimizerView {
  /** `strategy_id`. 모르면 `null`. */
  strategyId: string | null;
  /**
   * `strategy_name` — ★그 회차에 그 전략이 불린 이름★. 옛 기록에는 이 칸이 없어 `null`.
   * ★없는 이름을 번호로 지어내지 않는다(§178)★ `null` 이면 머리는 번호만 적는다.
   */
  strategyName: string | null;
  /**
   * 머리줄이 적을 ⟪어느 전략인가⟫ 한 토막. 이름을 알면 이름이 서고 번호를 뒤에 달며,
   * 이름을 모르면 종전처럼 번호만, 둘 다 모르면 `null`(화면이 「전략 미표기」 를 적는다).
   * ★낱말과 짜임을 한 자리에 둔다★ 화면 둘이 제 사본으로 적으면 갈라진다.
   */
  strategyText: string | null;
  /**
   * `run_at` — ★시간대 꼬리표가 붙은 회만★ 담는다(그 밖은 `null`).
   * 화면이 이 값을 `toLocaleString` 으로 ⟪고객의 벽시계⟫ 로 그리므로, 꼬리표가 없는
   * 글자를 여기 담으면 ★모르는 시간대를 고객 지역 시간이라고 단정★ 하게 된다.
   */
  runAt: string | null;
  /**
   * 시간대 꼬리표가 ★없는★ 회에 적을 ⟪기록된 그대로의 벽시계 글자⟫. 변환하지 않는다.
   * 꼬리표가 있거나 읽을 수 없는 글자면 `null`.
   */
  runAtPlain: string | null;
  /** 실행 시각의 시간대를 모르는 사유. 알 수 있으면 `null`. */
  runAtNote: string | null;
  /** `improved`. ★믿을 수 없는 기록이면 `null`★ — ▲/▼ 를 그리지 않는다. */
  improved: boolean | null;
  /** `note`. ★믿을 수 없는 기록이면 `null`★ — 그 문장도 같은 난수를 되쓴다. */
  note: string | null;
  /** 샤프 비율 글자. 모르면 `null`. */
  sharpeText: string | null;
  /** 총 수익률 글자 — ★부호는 값에서 나온다★(손으로 박지 않는다). */
  returnText: string | null;
  /** 승률 글자. 모르면 `null`. */
  winRateText: string | null;
  /** 거래 수 글자. 모르면 `null`. */
  tradesText: string | null;
  /** 최대 낙폭 글자. ★지금 백엔드는 이 값을 안 잰다 — 늘 `null`★ */
  mddText: string | null;
  /** 최대 낙폭만 못 적는 사유. 적을 수 있으면 `null`. */
  mddNote: string | null;
  /** 네 칸을 ⟪전부⟫ 못 적는 사유. 적을 수 있으면 `null`. */
  blockNote: string | null;
}

/**
 * `run_at` 글자에 ⟪시간대 꼬리표⟫ 가 붙어 있는가.
 * 날짜의 `-`(`2026-03-24`)와 섞이지 않게 ★`T` 뒤만★ 본다 — `Z`·`+09:00`·`-0500`·`+09`.
 */
function hasZoneTag(iso: string): boolean {
  const t = iso.indexOf('T');
  if (t < 0) return false;
  return /(?:[Zz]|[+-]\d{2}(?::?\d{2})?)$/.test(iso.slice(t + 1));
}

/**
 * 꼬리표 없는 글자를 ⟪적힌 그대로⟫ 읽히게 한다 — `T` 를 빈칸으로 바꾸고 소수점 아래를
 * 버리는 것뿐이다. ★시간대를 보태지 않는다(§178)★ 꼴이 아니면 `null`.
 */
function plainClockText(iso: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2})?)/.exec(iso);
  return m === null ? null : `${m[1]} ${m[2]}`;
}

/** 유한한 수만 통과시킨다(음수 허용 — 수익률·샤프는 음수가 될 수 있다). */
function asFinite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** 값의 부호를 그대로 적는다. ★`+` 를 손으로 박지 않는다★ (0 은 부호 없음) */
function signedPct(v: number, digits: number): string {
  const body = v.toFixed(digits);
  return v > 0 ? `+${body}%` : `${body}%`;
}

/**
 * 최적화 이력 응답을 상자가 그릴 꼴로 바꾼다.
 *
 * 응답 전체(`{history: [...]}`)를 넘겨도 되고 배열을 바로 넘겨도 된다.
 * 기록이 0건이면 `null` — 상자를 세우지 않는다(종전과 같다).
 */
export function aiOptimizerView(raw: unknown): AiOptimizerView | null {
  let arr: unknown = raw;
  const d = asDict(raw);
  if (d) arr = d.history;
  if (!Array.isArray(arr)) return null;

  // ★가장 늦게 실행된 기록을 고른다★ 서버의 「이력」 은 파일명 순이라 시간순이 아니다(⑷).
  let picked: Dict | null = null;
  let pickedAt: string | null = null;
  for (const item of arr) {
    const o = asDict(item);
    if (!o) continue;
    const t = asText(o.run_at);
    const at = t !== null && Number.isFinite(Date.parse(t)) ? t : null;
    if (picked === null) {
      picked = o;
      pickedAt = at;
      continue;
    }
    if (at !== null && (pickedAt === null || at > pickedAt)) {
      picked = o;
      pickedAt = at;
    }
  }
  if (picked === null) return null;

  // ★⑸ 시간대를 모르는 시각을 ⟪고객의 벽시계⟫ 라고 단정하지 않는다(§178)★
  //   `strategy_optimizer.py` 는 2026-10-15(`7224a7d39`)부터 `+00:00` 을 붙이는데,
  //   그 전에 UTC 컨테이너가 쌓은 기록은 꼬리표가 0개다 — 그 글자를 `new Date(...)` 에
  //   넘기면 ES 규격상 ★그 브라우저의 지역 시간★ 으로 읽혀 22:00 UTC 가 「오후 10:00」
  //   으로 적힌다(참값은 이튿날 07:00 KST · 9시간 어긋남).
  const zoned = pickedAt !== null && hasZoneTag(pickedAt);
  const plain = pickedAt !== null && !zoned ? plainClockText(pickedAt) : null;
  // ★⟪어느 전략의 결과인가⟫ 를 고객의 낱말로 적는다★ 종전 머리는 `전략 1`(옛 기록은
  //   `전략 default`)뿐이어서, 전략이 여럿인 고객은 그 상자가 ⟪내 어느 전략의 결과인지⟫
  //   를 고를 길이 0개였다. 백엔드가 2026-10-15 부터 ⟪돈 때의 이름⟫ 을 기록에 싣는다
  //   (`strategy_optimizer.OptimizationLog.strategy_name`).
  //   ★옛 기록에는 그 칸이 없다★ — 그때는 번호만 적고 이름을 지어내지 않는다(§178).
  const strategyId = asText(picked.strategy_id);
  const strategyName = asText(picked.strategy_name);
  const strategyText =
    strategyName !== null
      ? strategyId !== null
        ? `전략 「${strategyName}」 · #${strategyId}`
        : `전략 「${strategyName}」`
      : strategyId !== null
        ? `전략 ${strategyId}`
        : null;
  const base = {
    strategyId,
    strategyName,
    strategyText,
    runAt: zoned ? pickedAt : null,
    runAtPlain: plain,
    runAtNote:
      plain === null
        ? null
        : '이 기록에는 시간대 표시가 없어 어느 지역의 시각인지 알 수 없습니다.',
  };
  const blocked = (blockNote: string): AiOptimizerView => ({
    ...base,
    improved: null,
    note: null,
    sharpeText: null,
    returnText: null,
    winRateText: null,
    tradesText: null,
    mddText: null,
    mddNote: null,
    blockNote,
  });

  const score = asDict(picked.score_after);
  if (score === null) {
    return blocked('이 기록에는 점수 칸(`score_after`)이 없습니다 — 숫자를 적지 않습니다.');
  }

  // ★⑴ 난수로 만든 옛 기록을 걸러낸다★ 지금 백엔드가 쓰는 최대낙폭은 ⟪늘 0.0⟫ 이다.
  //   0 이 아닌 낙폭이 실려 있으면 그 기록은 §178 수선 전 `random.gauss` 산물이고,
  //   같은 기록의 샤프·수익률·승률도 ★같은 난수★ 다 — 한 칸도 적지 않는다.
  const mdd = asFinite(score.max_drawdown);
  if (mdd !== null && mdd !== 0) {
    return blocked(
      '이 기록의 점수는 실제 가격 데이터로 잰 값이 아닙니다(산출 방식이 바뀌기 전의 기록) — 숫자를 적지 않습니다.',
    );
  }

  const sharpe = asFinite(score.sharpe_ratio);
  const ret = asFinite(score.total_return_pct);
  const win = asFinite(score.win_rate);
  const trades = asCount(score.total_trades);

  return {
    ...base,
    improved: typeof picked.improved === 'boolean' ? picked.improved : null,
    note: asText(picked.note),
    sharpeText: sharpe === null ? null : sharpe.toFixed(2),
    returnText: ret === null ? null : signedPct(ret, 2),
    winRateText: win === null ? null : `${win.toFixed(1)}%`,
    tradesText: trades === null ? null : `${trades}건`,
    // ★안 잰 값은 적지 않는다★ `_real_backtest` 가 `max_drawdown=0.0` 을 못박아 둔 탓에
    //   이 칸은 늘 0 이다 — `-0.00%` 로 적으면 ⟪낙폭이 없었다⟫ 는 거짓이 된다.
    mddText: null,
    mddNote: '백엔드가 이 값을 아직 재지 않습니다(항상 0).',
    blockNote: null,
  };
}
