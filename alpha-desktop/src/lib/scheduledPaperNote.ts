/**
 * ★PC 사본이다 — 정본은 폰이다★
 * `alpha-mobile/src/lib/scheduledPaperNote.ts` 와 **같은 글자**여야 한다
 * (`scripts/check_qty_text_parity.py` 의 짝 「예약매매 성과 연습분 한 줄」).
 * 옮겨 온 사유는 같은 폴더 `scheduledPerfState.ts` 머리말에 적어 두었다.
 *
 * 아래 머리말은 폰 정본 그대로다.
 */
/**
 * 폰 「예약매매」 탭 '전략 성과' 카드의 **«이 중 연습분» 한 줄**.
 *
 * ★고치기 전에 있던 것(2026-09-19 · BACKLOG `ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵈ³³ᶜ⁴ᵇ³ᵃ²ᵅ¹²ᵃ¹ᵇ`)★
 * 이 카드의 여섯 타일은 모의투자(연습) 청산과 실계좌 청산을 **한 수로** 더해
 * 「총 실현손익」 이라고 적었다. 모의로 +125만원을 본 고객은 그 돈을 어디서도
 * 찾을 수 없다(§178) — 카드는 그 돈이 연습이었다고 한 글자도 말하지 않았다.
 *
 * ★빼지 않는다 — 갈라 적는다★ 합계에서 빼면 그 청산이 화면에서 통째로 사라지고,
 * 여섯 타일의 문구(승률·평균·최고/최저)를 전부 다시 정해야 한다. 전 기간 카드
 * (`lifetimePaperNote`)·수익현황(`todayPaperNote`·`windowPaperNote`)·장 마감 알림
 * (`closing_pnl`)이 먼저 고른 길과 **같은 길**이다 — 타일의 수는 한 원도 안 바뀌고
 * 아래에 한 줄이 붙을 뿐이다.
 *
 * ★연습분이 0건이면 한 글자도 안 낸다★ 실계좌만 굴린 고객(대다수)의 카드는
 * 종전과 한 글자도 다르지 않다. 서버가 계좌를 **못 갈랐을 때**(`null`·구버전
 * 백엔드의 `undefined`)도 같다 — 0건이라고 말하지 않는다.
 *
 * 이 모듈은 문장만 만든다. 조회·등록·취소 경로는 한 줄도 건드리지 않는다.
 */

/** 머리말. 전 기간 카드(`LIFETIME_PAPER_NOTE_HEAD`)와 같은 어휘로 맞춘다. */
export const SCHEDULED_PAPER_NOTE_HEAD = '이 중 모의투자 청산';

/** 카드가 실제로 읽는 두 칸만 받는다(순수 모듈로 두기 위해). */
export interface ScheduledPaperLike {
  paper_closed_trades?: number | null;
  paper_realized_pnl?: number | null;
}

/**
 * 「이 중 모의투자 청산 1건 · +1,250,000원 포함」.
 * 연습분이 없거나 못 갈랐으면 빈 문자열(화면은 그때 줄을 안 그린다).
 */
export function scheduledPaperNote(
  perf: ScheduledPaperLike | null | undefined,
): string {
  if (!perf) return '';
  const n = perf.paper_closed_trades;
  // `null`/`undefined`(가르지 못함)과 `0`(연습분 없음) 모두 말할 것이 없다.
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return '';
  const amount = perf.paper_realized_pnl;
  // 건수는 아는데 금액을 못 받은 회는 **건수만** 적는다 — 0원이라고 적지 않는다.
  const money =
    typeof amount === 'number' && Number.isFinite(amount)
      ? ` · ${amount > 0 ? '+' : ''}${Math.round(amount).toLocaleString()}원`
      : '';
  return `${SCHEDULED_PAPER_NOTE_HEAD} ${n.toLocaleString()}건${money} 포함`;
}
