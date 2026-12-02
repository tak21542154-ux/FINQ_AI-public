/**
 * ★폰 「📜 내 기록」(타임라인) «보충줄» 을 몇 줄까지 보여 주는가 — 한 벌★
 *
 * ★왜 있나 — 2026-10-08 실측(BACKLOG `ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹` ㊂ 가 「그 폭을 아직 안 쟀다」
 *   라고 세워 둔 자리다 · 추측 0건)★
 * `app/timeline.tsx` 의 보충줄은 `numberOfLines={2}` 로 **붙박이 2줄**이었다.
 * 그 칸은 그 기록이 ⟪왜 그렇게 되었는가⟫ 를 말하는 **유일한 자리**다 — 제목은
 * 「{종목} {구분}」 까지만 적고, 차단 줄에서는 수량조차 안 적는다(`audit_service`
 * `title += " 차단"` · 수량은 체결 수량이 아니라서 뺀 자리다).
 * 그런데 2026-10-02 에 ⟪차단⟫ 갈래가 이 줄에 **사유 문장**을 실었고
 * (`audit_service._blocked_reason`), 그 문장은 2줄에 안 들어가는 배율이 있다.
 *
 * ★쟀다 — 저장소가 이미 가진 자로 쟀다★
 *   `python .ai-team/measure-wrap-lines.py <폭> 12 "<보충줄>"` (Noto Sans KR · fs 12)
 *   ┌ 보충줄(서버가 짓는 글자 그대로)                   폭  100% 115% 130% 145%
 *   │ `BLOCKED_LICENSE` 46자                            260   2    2   ★3★  3
 *   │ 「라이선스가 만료되었거나 유효하지 않습니다 —      220   2   ★3★   3   3
 *   │   보유분의 손절·익절은 계속 관리합니다.」
 *   │ `BLOCKED_LIMIT` 일일 매수 54자                    260   2    2    2  ★3★
 *   │ 「일일 매수 한도 초과 (현재 8,000,000원 +          220   2    2   ★3★  3
 *   │   1,200,000원 > 10,000,000원)」
 *   │ `BLOCKED_LIMIT` 일일 손실 46자                    260   2    2    2    2
 *   │ `BLOCKED_LIMIT` 종목당 38자                       260   1    2    2    2
 *   │ `BLOCKED_LIMIT` 동시 보유 23자                    260   1    1    1    1
 *   │ ⟪대조⟫ 체결 「체결 70,000원」 10자                260   1    1    1    1
 *   └ 최악 ★3줄★ — 네 글자배율 × 두 폭을 다 세어 **4줄이 되는 칸이 0개**다.
 *
 * ★폭을 조상까지 셌다(베끼지 않았다)★ `app/timeline.tsx` ::
 *   SectionList `contentContainerStyle={{ padding: Spacing.lg }}` 24 ·
 *   `styles.row` `padding: Spacing.lg` 24 · `gap: 12` · `styles.iconBox` 40 ⟹
 *   · 폰 360px → 360 − 24 − 24 − 40 − 12 = **260px**
 *   · 좁은 기기 320px → **220px**
 *   보충줄에는 알림함의 `unreadDot` 같은 갈림이 없어 ★폭이 한 값★ 이다.
 *
 * ★왜 알림함의 한 벌(`notificationRowBodyLines`)을 그대로 안 쓰나 — 수가 다르다★
 *   그쪽은 본문이 `f"{sym_text} — {reason}"` 라 **종목 이름이 앞에 붙고**(61~72자)
 *   실측 최악이 **4줄**이다. 타임라인 보충줄은 종목이 제목으로 빠져 사유만 남아
 *   (23~54자) 최악이 **3줄**이다. 저쪽 수를 베껴 오면 ★안 쓰는 넷째 줄★ 을 열어
 *   두는 셈이고, 그것은 이 화면에서 재서 얻은 수가 아니다(§178).
 *
 * ★새 판정 0개★ 「차단인가」는 `timelineListState.timelineBlockedRow` **그 함수**를
 *   부른다 — 서버 `audit_service.is_blocked_result` 와 같은 규칙이고
 *   `scripts/check_qty_text_parity.py` 가 PC 사본과 글자까지 견주는 그 자리다.
 *   이 화면의 아이콘·색도 이미 같은 함수로 차단을 가린다(`eventIcon`·`eventColor`).
 *
 * ★모르면 종전 그대로다(§178)★ `raw` 가 없는 회(구버전 서버·활동 기록 줄)는 2줄이다 —
 *   「차단이 아니다」 라고 단정하는 것이 아니라, 아는 것이 없으면 화면을 안 건드린다.
 */
import { timelineBlockedRow } from './timelineListState';

export const TIMELINE_ROW_SUBTITLE_LINES = {
  /** 종전 그대로. 체결·사유·활동 기록처럼 두 줄에 드는 글귀가 여기 머문다. */
  default: 2,
  /** 차단 줄 — 실측한 최악이 3줄이다(머리주석 표). */
  blocked: 3,
} as const;

/**
 * 타임라인 한 줄의 보충줄을 몇 줄까지 보여 줄까.
 *
 * @param raw 서버가 그 줄에 실어 보낸 감사 기록 원문(`item.raw`).
 *            안 주면 종전 줄 수를 돌려준다.
 */
export function timelineRowSubtitleLines(raw?: unknown): number {
  return timelineBlockedRow(raw)
    ? TIMELINE_ROW_SUBTITLE_LINES.blocked
    : TIMELINE_ROW_SUBTITLE_LINES.default;
}

export default timelineRowSubtitleLines;
