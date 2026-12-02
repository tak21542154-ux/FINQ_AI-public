/**
 * 분할 진행 중인 전략의 **다음 조각이 언제 나가는가** 한 줄 — 폰 몫.
 *
 * ★왜 필요한가(2026-10-03 · 소스로 셌다 · 추측 0건)★
 * ⑴ ★표시용 값이 아니다 — 엔진의 문(gate)이다★ 분할매수·분할매도가 도는 동안
 *   (`status === 'entering'`·`'exiting'`) 엔진은 조각을 체결할 때마다 다음 조각
 *   시각을 제 손으로 적고(`scheduled_strategy_engine.py:3609`·`:3842`)
 *   **그 시각에 닿기 전에는 아무것도 내지 않는다**
 *   (`:4558`·`:4586` → `_due(strategy.split_next_at)` · `:3477`).
 *   간격은 고객이 등록 폼에서 「초」로 직접 적는 칸이고 상한이 없다 —
 *   3600 을 적으면 조각 사이가 한 시간이다.
 * ⑵ ★서버는 진작부터 싣고 있었다★ 조회마다 `split_buy_done`·`split_sell_done`·
 *   `split_next_at` 을 함께 내려준다(`scheduled_strategy.py:_to_dict`) — 폰 DTO 도
 *   그 칸을 **이미 들고 있었다**(`src/api/client.ts:2130`).
 * ⑶ ★그런데 폰 카드는 그 칸을 한 글자도 안 적었다★ 2026-10-03 기준 `alpha-mobile`
 *   전수 grep 에서 `split_next_at` 은 **DTO 한 줄뿐**이었다 — 그리는 자리 0곳.
 *   조각 수(`2/3`)는 배지가 2026-09-27 부터 적지만(`splitTrancheProgressText`),
 *   「그래서 다음은 언제」는 0글자였다. 엔진이 적어 두는 «언제» 문장
 *   (`last_check_note` → 폰은 🔍 줄로 찍는다)은 **휴장·접수 시간대 밖**에 걸린
 *   회에만 쓰인다(`engine:4474`) — 장중에 간격을 기다리는 회에는 아무 문장도
 *   안 남으므로, 폰만 보는 고객은 그 몇 분·몇 시간을 「고장인가 대기인가」를
 *   물을 곳 0곳으로 보낸다.
 *
 * ⑷ ★★그런데 이 줄은 ⟪영영 나가지 않을 조각⟫ 의 시각을 계속 약속했다
 *   (2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ` ㊇ · PC 는 `a572e8720` 가 먼저 닫았다)★★
 *   엔진의 자동 만료 문은 `status == "pending_entry"` 인 회에만 열려
 *   (`scheduled_strategy_engine.py:4296`) ★분할매수 중(`entering`)인 전략은
 *   유효기간이 지나도 status 가 안 바뀐다★ — 그런데 그 회에 `_expired_blocks_buy`
 *   (`:2133`)가 `_split_buy_tranche`(`:3620`) 맨 앞에서 ★조각을 전부 막는다★.
 *   그래서 「남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.」 는
 *   ⟪그 시각이 와도 나가지 않는 조각⟫ 을 약속했고, 고객은 남은 조각을 기다리며
 *   그 돈을 묶어 두었다. ⟹ ★만료된 회의 분할매수에는 침묵한다★ — 같은 카드의
 *   형제 줄(`scheduledExpiredHolding`)이 ⟪추가 매수(…분할매수)는 더 나가지
 *   않습니다⟫ 를 이미 적으므로 같은 사실을 두 번 말하지 않는다.
 *   ★분할매도(`exiting`)는 그대로 적는다★ 그 문은 ⟪매수만⟫ 막는다
 *   (`_expired_blocks_buy` 가 걸린 세 자리는 진입 `:2335`·차수 추가매수 `:3128`·
 *   분할매수 `:3620` 뿐이고 분할매도에는 0건이다) — 만료됐다고 보유분 청산을
 *   멈추는 쪽이 더 위험하다는 그 함수의 머리말 그대로다.
 *
 * ★PC 와 **같은 글자**다★ 판정·문장은 `alpha-desktop/src/lib/splitNextAt.ts` 와
 * 글자까지 같다. 새 낱말 0글자 — 「분할매수」·「분할매도」는 상태 배지
 * (`scheduledStatusLabel`)와 등록 폼이 이미 찍는 그 글자고, 「… 부터 이어집니다」는
 * 엔진이 휴장 회에 제 손으로 적는 그 문장이다(`engine:4474`).
 *
 * ★시각은 KST 한 벌로만 적는다★ 컬럼이 naive `TIMESTAMP` 라 offset 없이 올 수
 * 있고 엔진은 그 자리에 UTC 를 넣는다. 그래서 `lib/scheduledFailAt.scheduledFailAtLabel`
 * (= `kstLabel.kstDayTimeLabel`)을 **그대로** 부른다 — PC 와 같은 꼴이고, 날짜가
 * 붙은 꼴(`10/03 14:05 KST`)이어야 한다: 조각 사이는 휴장·연휴를 건너 **며칠**일
 * 수 있다(`engine:4470`).
 *
 * ★모르면 침묵한다★ 분할을 안 쓴 전략·구버전 서버(칸 없음)·못 읽는 시각·
 * 남은 조각이 없는 회는 **빈 문자열**이다. 「곧 나갑니다」 같은 지어낸 말을
 * 적지 않는다(§178).
 */

import { parseFailAt, scheduledFailAtLabel } from './scheduledFailAt';

/**
 * ★이 줄의 줄 높이(폰 몫)★
 *
 * RN 은 `fontSize` 만 글씨 배율로 곱하고 `StyleSheet` 의 `lineHeight` 는 안 곱한다
 * (`lib/scaledLineHeight` 머리주석). 그래서 값을 여기 한 곳에 두고 화면은
 * `scaledLineHeight(...)` 로만 쓴다 — StyleSheet 에 다시 적으면 갈린다.
 *
 * ★자리와 수의 근거★ 이 줄은 `itemCard` 직속이라 360dp 기기에서 안쪽 폭이
 * **312px** 이고, 글자 크기는 이웃 ⏸ 줄과 같은 **fs 11** 이다. 그래서 같은 폭·같은
 * 크기의 형제(`SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.buyHalted`)가 쓰는 **17** 을 그대로
 * 든다(비 1.545).
 *
 * ★한 줄뿐인 자리가 아니다 — 글꼴로 셌다(`.ai-team/measure-wrap-lines.py` · 312px · fs 11)★
 *   · 「🕒 남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.」(44자)
 *     — 100% 1줄 · **115%부터 2줄**(word·char 같다)
 *   · 「🕒 남은 분할매도 조각(10/10)은 12/31 09:00 KST 부터 이어집니다.」(46자)
 *     — 100% 1줄 · **115%부터 2줄**
 *
 * ★형제 한 벌에 키를 보태지 않았다★ `SCHEDULED_ROW_NOTICE_LINE_HEIGHTS` 는
 * 「배지가 진행 중인데 **주문이 안 나간다**」 세 줄의 묶음이고 그 시험이 세 키를
 * 통째로 못 박고 있다. 이 줄은 그 축이 아니다 — 주문은 **나가는 중**이고 다음
 * 차례를 기다릴 뿐이다. 묶으면 둘 중 하나가 바뀔 때 다른 쪽이 조용히 끌려간다.
 */
export const SPLIT_NEXT_AT_LINE_HEIGHT = 17;

/** 이 모듈이 보는 최소한의 칸(`ScheduledStrategy` 응답의 부분집합). */
export interface SplitNextAtInput {
  status?: string | null;
  /** 엔진이 적은 다음 조각 시각(ISO). 없으면 침묵한다. */
  splitNextAt?: string | null;
  splitBuyDone?: number | null;
  splitBuyCount?: number | null;
  splitSellDone?: number | null;
  splitSellCount?: number | null;
  /**
   * 유효기간(ISO). **분할매수**는 이 시각이 지나면 엔진이 조각을 막으므로
   * (`_expired_blocks_buy` → `_split_buy_tranche`) 그 회에는 침묵한다.
   * 없거나 못 읽으면 막지 않는다 — 엔진이 그 값에 입을 다무는 그대로다.
   */
  expiresAt?: string | null;
}

/**
 * 다음 조각 안내 한 줄 — 그릴 것이 없으면 빈 문자열.
 *
 * 예) `남은 분할매수 조각(2/3)은 10/03 14:05 KST 부터 이어집니다.`
 */
export function splitNextAtNote(input: SplitNextAtInput, now?: Date | number): string {
  const st = String(input.status ?? '').trim();
  const isBuy = st === 'entering';
  const isSell = st === 'exiting';
  // 분할이 도는 상태가 아니면 이 줄은 지금 이야기가 아니다.
  if (!isBuy && !isSell) return '';

  // ★만료된 전략의 분할매수 조각은 영영 나가지 않는다 — 그 회에 시각을 적으면
  //   거짓이다(머리말 ⑷). 아래 「남은 조각이 없으면 침묵한다」 와 같은 문이다.★
  if (isBuy && splitBuyExpired(input.expiresAt, now)) return '';

  const rawDone = isBuy ? input.splitBuyDone : input.splitSellDone;
  const rawCount = isBuy ? input.splitBuyCount : input.splitSellCount;
  // ★구버전 서버는 «모름» 이다★ 0 으로 가정해 「1/3」 을 적으면 지어낸 수다.
  if (rawDone === null || rawDone === undefined) return '';
  if (rawCount === null || rawCount === undefined) return '';
  const done = Number(rawDone);
  const count = Number(rawCount);
  if (!Number.isFinite(done) || !Number.isFinite(count)) return '';
  const d = Math.trunc(done);
  const c = Math.trunc(count);
  // 분할을 안 쓴 전략(`count <= 1`)에는 0픽셀 — 배지의 조각 수와 같은 문이다.
  if (d < 0 || c <= 1) return '';
  // 남은 조각이 없으면 엔진은 이 칸을 비우고 상태를 넘긴다(`:3604`·`:3828`).
  // 그 회에 「다음 조각」을 적으면 거짓이다.
  const next = d + 1;
  if (next > c) return '';

  const at = scheduledFailAtLabel(input.splitNextAt);
  // 시각을 모르면 줄 자체를 그리지 않는다 — 조각 수만 되풀이할 자리가 아니다.
  if (!at) return '';

  const what = isBuy ? '분할매수' : '분할매도';
  return `남은 ${what} 조각(${next}/${c})은 ${at} 부터 이어집니다.`;
}

/**
 * 유효기간이 ⟪이미 지났는가⟫ — 그러면 엔진이 분할매수 조각을 막는다.
 *
 * ★모르면 막지 않는다★ 칸이 없거나(구버전 서버) 날짜로 안 읽히면 `false` 다 —
 * `_expired_blocks_buy` 가 `expires_at is None`·해석 실패를 그대로 통과시키는
 * 그 원칙이다(`scheduled_strategy_engine.py:2155`·`:2165`).
 */
function splitBuyExpired(expiresAt?: string | null, now?: Date | number): boolean {
  const exp = parseFailAt(expiresAt);
  if (!exp) return false;
  const at = now === undefined ? Date.now() : now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(at)) return false;
  return exp.getTime() <= at;
}

export default splitNextAtNote;
