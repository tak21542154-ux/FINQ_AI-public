/**
 * scheduledExpiredHolding — **진입한 뒤 유효기간이 지난** 예약 전략 카드가,
 * ⟪추가 매수는 더 나가지 않는다⟫ 는 사실을 스스로 말하게 한다 (순수)
 *
 * ★무슨 결함을 막는가(2026-10-14 · 조각 `ᵈʳᵛ-ᵉˣᵖᵃᵗˡˢᵗ` ㊅-ⓐ · 소스로 셌다 · 추측 0건)★
 * 형제 한 벌 `scheduledPausedExpiry` 의 머리말은 「돌고 있는 전략의 만료는 엔진이
 * 제때 판정한다」 고 적어 두었다 — ★그 말은 ⟪진입 전⟫ 에만 맞다★ ::
 *   ⑴ 엔진의 자동 만료 문은 `status == "pending_entry"` 인 회에만 열린다
 *      (`scheduled_strategy_engine.py:4296`) ⇒ ★진입한 전략은 유효기간이 지나도
 *      status 가 안 바뀐다★(`entered`·`entering`·`exiting` 이 그대로 `ACTIVE_STATUSES`).
 *   ⑵ 그런데 그 회에 엔진은 ★매수를 전부 막는다★ — `_expired_blocks_buy`(`:2133`)
 *      가 진입(`:2335`)·차수 추가매수(`:3128`)·분할매수(`:3620`) 세 자리에 걸린다.
 *   ⑶ ★그래서 폰 카드가 거짓말을 했다★ 같은 카드의 「만료」 칸
 *      (`app/(tabs)/scheduled.tsx` · `scheduledExpiresText`)은 ⟪이미 지난 시각⟫ 을
 *      멀쩡한 앞날처럼 적고, 바로 옆 「분할매수 중 1/3」·「다음 조각 …」 줄은
 *      ★영영 나가지 않을 조각★ 의 시각을 계속 약속했다 — 고객은 남은 조각을
 *      기다리며 그 돈을 묶어 둔다.
 *
 * ★PC 와 **글자까지** 같은 한 벌이다★ 판정·문장을 PC
 * `alpha-desktop/src/lib/scheduledExpiredHolding.ts`(`2ec95bc87`) 에서 그대로
 * 옮겼다 — 새 어휘 **0글자**다. 두 화면이 같은 전략을 두고 다른 말을 하면 고객은
 * 어느 쪽을 믿을지 모르게 되는데, 그게 틀린 문장 하나보다 나쁘다(§178).
 * 시험(`scheduledExpiredHolding.test.ts`)이 PC 원본 소스를 읽어 두 문장이 갈리지
 * 않았음을 못 박는다 — 형제 한 벌의 시험이 그렇게 적혀 있는 그대로다.
 *
 * ★말하는 집합 — 엔진이 막는 집합과 같게 둔다★
 *   · `entered`·`entering`·`exiting` — 진입분을 들고 있는 세 status.
 *   · `paused` 는 ★재개 자리가 `entered` 인 회만★ 이다(보유분을 들고 멈춘 전략).
 *     재개 자리가 `pending_entry` 인 회는 형제 한 벌 `scheduledPausedExpiryLine` 이
 *     같은 카드에서 이미 제 문장으로 말한다(`scheduled.tsx` [재개] 단추 위) —
 *     두 줄이 같은 사실을 두 번 말하게 두지 않는다.
 *   · `pending_entry`(멈추지 않은) 는 ★0글자★ 다 — 그 회는 엔진이 다음 평가에
 *     `expired` 로 바꾼다(위 ⑴). 지나가는 한 틱을 경고로 적지 않는다.
 *
 * ★모르는 것은 적지 않는다(§178)★ `expires_at` 이 없거나(구버전 서버·옛 행)
 * 날짜로 안 읽히면 0글자다 — 형제 한 벌과 같은 원칙이고, 손상된 값 하나로
 * 「매수가 멈췄다」 고 적는 쪽이 더 나쁘다.
 *
 * ★값을 바꾸지 않는다★ 이 파일은 **문장만** 만든다. 단추를 잠그지도, 전략을
 * 세우지도 않는다 — 막는 것은 엔진이고 이 줄은 그 사실을 옮긴다.
 *
 * ★시간대★ `expires_at` 컬럼은 offset 이 안 붙어 올 수 있다(naive `TIMESTAMP`) —
 * 그대로 `new Date()` 에 넣으면 9시간 어긋난다. 같은 카드의 「만료」·「거절」 줄과
 * **한 벌**인 `parseFailAt`·`scheduledFailAtLabel`(고정 +09:00) 을 그대로 쓴다.
 */

import { parseFailAt, scheduledFailAtLabel } from './scheduledFailAt';
import { scheduledPausedResumeTarget, type PausedExpiryRow } from './scheduledPausedExpiry';

/**
 * 이 한 줄의 줄 높이 — `fontSize` 11 · bold · `itemCard` 직속(312px) 이라
 * **형제 줄 `pausedExpiryText` 와 글자 생김새가 같다.** 그 자리는
 * `.ai-team/measure-lineheight-ratio.py` 가 이미 재어 `lh 17`(비 1.545)로 못 박아
 * 둔 자리다(`SCHEDULED_ROW_NOTICE_LINE_HEIGHTS.buyHalted` ·
 * `SCHEDULED_PAUSED_EXPIRY_LINE_HEIGHT`) — 새로 잰 수가 **아니고**, 같은 생김새의
 * 이미 잰 수를 그대로 쓴다(§178 — 안 센 것을 적지 않는다).
 * 배율은 화면에서 `scaledLineHeight` 가 곱한다 — RN 은 `lineHeight` 를 글씨 배율로
 * 곱하지 않는다(`lib/scaledLineHeight` 머리주석).
 */
export const SCHEDULED_EXPIRED_HOLDING_LINE_HEIGHT = 17;

/** 이 판정에 필요한 칸만 — 형제 한 벌과 **같은 넷**이고 카드 행이 그대로 들어맞는다. */
export type ExpiredHoldingRow = PausedExpiryRow;

export interface ExpiredHoldingLine {
  tone: 'warn';
  text: string;
}

/**
 * 유효기간이 지난 뒤에도 보유분을 들고 **살아 있는** status 셋.
 * 엔진의 `ACTIVE_STATUSES` 에서 `pending_entry` 를 뺀 그 집합이다
 * (`scheduled_strategy_engine.py:72` — 진입 전은 엔진이 `expired` 로 바꾼다).
 */
const HOLDING_STATUSES = ['entered', 'entering', 'exiting'];

/**
 * 「유효기간이 지났다 — 추가 매수는 안 나간다」 한 줄. 적을 것이 없으면 `null`
 * (화면은 줄째 안 그린다).
 *
 * @param now 재는 때. 안 넘기면 지금.
 */
export function scheduledExpiredHoldingLine(
  row: ExpiredHoldingRow,
  now?: Date | number,
): ExpiredHoldingLine | null {
  const status = String(row.status || '').trim();
  const holding =
    HOLDING_STATUSES.includes(status) ||
    (status === 'paused' && scheduledPausedResumeTarget(row) === 'entered');
  if (!holding) return null;
  const exp = parseFailAt(row.expires_at);
  if (!exp) return null;
  const stamp = scheduledFailAtLabel(row.expires_at);
  if (!stamp) return null;
  const at = now === undefined ? Date.now() : now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(at)) return null;
  if (exp.getTime() > at) return null;
  return {
    tone: 'warn',
    //: ★낱말은 엔진이 적는 그 말이다 — 새 어휘 0단어★ `_expired_blocks_buy` 의
    //  점검 사유가 「전략 기간이 만료되어 … 보유분의 손절·익절은 계속 관리합니다」 다.
    text:
      `⏰ 유효기간이 지났습니다(만료 ${stamp}) — 추가 매수(진입·물타기·분할매수)는 ` +
      '더 나가지 않습니다. 보유분의 손절·익절은 계속 관리합니다.',
  };
}
