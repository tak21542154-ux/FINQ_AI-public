/**
 * staleOrderbookNote(폰) — 화면에 떠 있는 10호가가 **지금 값이 아닐 때** 그렇다고
 * 말하게 하는 판정 한 벌 (순수)
 *
 * ★왜 생겼나 — 2026-09-17 실측, 추측 0건·소스로 셌다★
 * 백엔드 `GET /api/market/orderbook/{code}` 는 실호가 단계가 하나도 없으면
 * **마지막으로 받아 둔 호가 스냅샷**을 내보낸다(`market.py:260` — `stale=True` ·
 * `orderbook_source="snapshot"` · `orderbook_notice="마지막 정규장 호가입니다 —
 * 지금 값이 아닙니다."` · `orderbook_saved_at`). 합성이 아니라 실제로 받았던 값이라
 * 내보내는 것 자체는 옳다.
 *
 * 문제는 **폰이 그 세 칸을 하나도 읽지 않았다**는 것이다.
 *   · `useLivePrice.ts` 의 응답 계약에는 `stale` 도 `orderbook_saved_at` 도 **없었다**
 *     (`orderbook_source` 는 칸만 있고 읽는 줄이 0건).
 *   · 서버가 준 `orderbook_notice` 는 **단계가 0 일 때만** 쓰였다
 *     (`asks.length === 0 && bids.length === 0` 갈래). 스냅샷 회는 단계가 **있으므로**
 *     그 사유가 통째로 버려졌다.
 *   · 그 회에 화면은 `priceSource: 'realtime'` 을 세우고 `updatedAt` 을 **지금**으로
 *     찍는다 — 즉 며칠 묵은 호가가 **방금 받은 호가와 완전히 같은 얼굴**로 떴다.
 * PC 는 이미 말한다(`stockOrderbookState.ts` · `c902f5475`·`05cbe8ad2`). 폰만 남아
 * 있었고, 그 회차 기록이 스스로 「폰에는 이 배지가 없다(grep 0건)」고 적어 두었다.
 *
 * ★문구는 PC 와 한 벌이다★ 같은 사실을 기기마다 다르게 말하지 않는다.
 * ★「장마감」이라고 하지 않는다(§178)★ 서버가 스냅샷으로 가는 조건은 마감이 아니라
 * 「실호가가 한 단계도 없다」 하나다(`market.py:254`). 게다가 폰에는 장 상태를 말해 줄
 * 브리지가 없다 — PC 가 마감을 «아는 회» 에만 마감이라 적는 것과 같은 규약으로,
 * 폰은 언제나 모르는 쪽 문구를 쓴다.
 * ★모르면 한 글자도 안 붙인다(§178)★ 시각 칸이 비었거나 읽을 수 없거나, 시계가
 * 어긋나 **미래**로 오면 「9/18 기준」이라고 말하느니 아무 말도 안 한다.
 */

/** 마감인지 모르는 회의 머리말. PC `STALE_BOOK_LABEL_UNKNOWN` 과 같은 글자. */
export const STALE_BOOK_LABEL = '지난 호가 · 지금 값이 아닙니다';

/** 눈에 걸리는 표식 — 빈 호가(‘데이터 없음’)와 달리 **값은 떠 있는** 자리다. */
export const STALE_BOOK_MARK = '⚠';

/** 서버 시계가 앞서 있어도 이 정도까지는 «지금»으로 본다(초 단위 오차·왕복 지연). */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

/**
 * 그 스냅샷이 «언제» 것인가 — 「9/16 15:20 기준」. 모르면 `null`.
 * 시각은 **고객 폰의 지역 시간**으로 적는다(서버는 UTC 로 보낸다).
 */
export function staleOrderbookAsOf(savedAt?: string | null, now: number = Date.now()): string | null {
  if (!savedAt) return null;
  const t = new Date(savedAt).getTime();
  if (!Number.isFinite(t)) return null;
  if (t > now + FUTURE_TOLERANCE_MS) return null;
  const d = new Date(t);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm} 기준`;
}

export interface StaleOrderbookInput {
  /** 백엔드 `stale`. 이 칸이 없는 옛 서버면 `undefined` 다. */
  stale?: boolean | null;
  /** 백엔드 `orderbook_source` — 스냅샷 회는 `'snapshot'`. */
  source?: string | null;
  /** 백엔드 `orderbook_saved_at`(UTC ISO-8601). 이 칸이 생기기 전 스냅샷은 없다. */
  savedAt?: string | null;
  /** 지금 화면에 **호가 단계가 실제로 떠 있는가**. 비었으면 빈 상태가 이미 말한다. */
  hasLevels: boolean;
}

/**
 * 호가창 머리에 적을 한 줄. 지금 호가면 **아무 말도 하지 않는다**(`null`).
 *
 * ★단계가 비어 있으면 여기서 말하지 않는다★ 그 자리는 `EmptyState` 가 서버 사유를
 * 그대로 적는 갈래다(`orderbookEmptyHint`). 두 곳이 같은 자리에서 서로 다른 말을
 * 하지 않게 한다.
 */
export function staleOrderbookNote(
  input: StaleOrderbookInput,
  now: number = Date.now(),
): string | null {
  if (!input.hasLevels) return null;
  const src = typeof input.source === 'string' ? input.source.trim().toLowerCase() : '';
  // `stale` 과 `orderbook_source` 는 백엔드에서 **같은 갈래가 함께** 세운다
  // (`market.py:260`). 옛 서버가 한쪽만 실어도 사실은 같으므로 둘 중 하나면 말한다.
  if (input.stale !== true && src !== 'snapshot') return null;
  const asOf = staleOrderbookAsOf(input.savedAt, now);
  return asOf ? `${STALE_BOOK_MARK} ${STALE_BOOK_LABEL} · ${asOf}` : `${STALE_BOOK_MARK} ${STALE_BOOK_LABEL}`;
}
