/**
 * kstStamp.ts — 서버가 준 시각 한 칸을 ★한국거래소 시간(KST)★ 으로 적는 한 벌.
 *
 * ★왜 새로 짓는가 — 먼저 ⟪있는지⟫ 를 셌다(2026-10-15 · 추측 0건)★
 *  ⑴ 이 앱에 ⟪시각을 적는 한 벌⟫ 이 ★0개★ 였다. `grep -rn "Asia/Seoul" src/` 는
 *    차트 위젯 설정(`TradingViewChart.tsx:82`) 하나뿐이고, 날값 ISO 를 사람 글자로
 *    바꾸는 자리는 화면마다 제 손으로 `toLocaleString` 을 부르고 있었다.
 *  ⑵ ★그 손버릇이 이 앱에서 이미 한 번 틀렸다★ 「⚙ AI 전략 최적화 결과」 가
 *    꼬리표 없는 `run_at` 을 `new Date(...).toLocaleString("ko-KR")` 에 넘겨
 *    ⟪고객 브라우저의 지역 시간⟫ 으로 적었다 — 22:00 UTC 가 「오후 10:00」 으로
 *    서서 참값(이튿날 07:00 KST)과 ★9시간⟫ 어긋났다(`aiReportShape.ts` 머리말 ⑸).
 *  ⑶ 그래서 ★새 규칙을 짓지 않고 PC 한 벌을 그대로 읽어 왔다★ —
 *    `alpha-desktop/src/lib/scheduledFailAt.ts` 의 `parseFailAt`·`scheduledFailAtLabel`
 *    이다(시험이 PC 소스를 읽어 견준다). 내는 글자가 PC 와 한 글자도 다르지 않아야
 *    같은 거절을 두 화면에서 다른 시각으로 읽는 일이 생기지 않는다.
 *
 * ★왜 UTC 로 읽는가★ 서버는 이 자리에 `datetime.now(timezone.utc)` 를 넣는데
 *  (`alpha-backend/app/engine/scheduled_strategy_engine.py` — 장 미개장 갈래·연속실패
 *  갈래), 컬럼이 offset 없는 `TIMESTAMP` 라(`db/runtime_migrations.py`) 응답 문자열에
 *  `+00:00` 가 ★없을 수 있다★. 그대로 `new Date()` 에 넣으면 브라우저가 현지시각으로
 *  오해한다. 꼬리표가 없으면 UTC 로 읽고 KST 로 되돌려 적는다.
 *
 * ★모르는 것은 적지 않는다(§178)★ 값이 없거나 날짜로 안 읽히면 ★빈 글자★ 다 —
 *  화면은 빈 글자면 괄호째 그리지 않는다. 「시각 미상」 같은 말을 지어내지 않는다.
 */

/** `Z` · `+09:00` · `-0500` 처럼 시간대가 붙어 있는가. ★PC 와 같은 꼴이다★ */
const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;

const KST_SHORT = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * 서버가 준 ISO 글자 → `Date`. 못 읽으면 `null`(지어내지 않는다).
 * ★PC `parseFailAt` 과 같은 갈래다★ — 공백 구분(`YYYY-MM-DD HH:MM:SS`)도 받고,
 * 꼬리표가 없으면 UTC 로 읽는다.
 */
export function parseServerInstant(iso?: string | null): Date | null {
  if (typeof iso !== "string") return null;
  const raw = iso.trim();
  if (!raw) return null;
  const t = raw.replace(" ", "T");
  const d = new Date(HAS_OFFSET.test(t) ? t : `${t}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * `09/11 15:42 KST` — 해(年) 없는 한 토막. 못 읽으면 ★빈 글자★.
 * ★PC `scheduledFailAtLabel` 이 내는 그 글자다★(새 꼴 0개 · 시험이 견준다).
 */
export function kstShortStamp(iso?: string | null): string {
  const d = parseServerInstant(iso);
  if (!d) return "";
  const p: Record<string, string> = {};
  for (const part of KST_SHORT.formatToParts(d)) p[part.type] = part.value;
  if (!p.month || !p.day || !p.hour || !p.minute) return "";
  return `${p.month}/${p.day} ${p.hour}:${p.minute} KST`;
}

const KST_TIME = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * `15:42 KST` — 날짜 없이 시:분만. 못 읽으면 ★빈 글자★.
 *
 * ★왜 여기에 더하나(2026-10-15 · 조각 `ᵈʳᵛ-ᶜʳᶜᵗᶠᵃⁱˡʷᵉᵇ ㊁-2ᵇ` 가 시킨 그대로)★
 *  그 조각이 ★「⟪분까지만⟫ 적는 꼴이 따로 필요하면 그 한 벌에 더하라 — 화면 안에
 *  사본을 만들지 마라」★ 고 못박았다. 「🔍 점검 진단」 옆에 붙는 시각은 ⟪지금 도는
 *  전략의 최근 점검⟫ 이라 하루 안의 일이고, PC·폰이 거기에 날짜를 적지 않는다
 *  (`StrategyRunList.tsx:1657` · `alpha-mobile/app/(tabs)/scheduled.tsx:2048`).
 *
 * ★PC `scheduledFailAt.kstTimeLabel` 이 내는 그 글자다★(새 꼴 0개 · 시험이 견준다).
 *  읽는 규칙(`parseServerInstant`)은 위 한 벌 그대로라 ⟪꼬리표 없는 시각⟫ 을
 *  고객 벽시계로 단정하지 않는다.
 */
export function kstTimeStamp(iso?: string | null): string {
  const d = parseServerInstant(iso);
  if (!d) return "";
  const p: Record<string, string> = {};
  for (const part of KST_TIME.formatToParts(d)) p[part.type] = part.value;
  if (!p.hour || !p.minute) return "";
  return `${p.hour}:${p.minute} KST`;
}

/**
 * `09/30 15:30 KST` — 읽히면 위 한 벌 그대로, **날짜로 못 읽히면 원문 그대로**.
 *
 * ★왜 폴백이 있는가 — PC 한 벌을 그대로 가져왔다(2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ ㊃`)★
 *  `alpha-desktop/src/lib/scheduledFailAt.ts` 의 `kstStampOrRaw`(`:291`)가 그 꼴이다 —
 *  유효기간(`expires_at`)은 **컬럼이 `nullable=False`** 라 등록된 전략에는 언제나
 *  있는데(`alpha-backend/app/models/models.py:691` — 등록 시점 + N일), 서버가 내준 글자를
 *  이 앱이 못 읽는 회에 빈칸으로 덮으면 **무엇 때문에 끝날 전략인지 영영 못 본다**.
 *  그래서 ⟪모르면 침묵⟫ 이 아니라 ⟪모르면 서버가 준 그 글자⟫ 다 — 둘을 가르는 것은
 *  ★값이 있는가★ 하나이고, 값이 없으면(빈 글자·`null`) 여전히 ★0픽셀★ 이다(§178).
 *
 * ★새 포맷 규칙 0개★ 꼴을 내는 자리는 위 `kstShortStamp` **한 곳뿐** 이고
 *  이 한 벌은 폴백만 얹는다 — PC 가 그렇게 적어 둔 그대로다.
 */
export function kstShortStampOrRaw(iso?: string | null): string {
  const raw = typeof iso === "string" ? iso.trim() : "";
  if (!raw) return "";
  return kstShortStamp(raw) || raw;
}
