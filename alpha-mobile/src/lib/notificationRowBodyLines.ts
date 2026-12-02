/**
 * ★폰 알림함 «알림 본문» 을 몇 줄까지 보여 주는가 — 한 벌★
 *
 * ★왜 있나 — 2026-10-08 실측(BACKLOG `ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹` ㈐ · 추측 0건)★
 * `app/notifications.tsx` 의 본문 줄은 `numberOfLines={2}` 로 **붙박이 2줄**이었다.
 * 그 칸은 그 알림이 실제로 무슨 일이었는지를 말하는 **유일한 자리**다 — 제목은
 * 갈래만 적는다(`notificationRowLineHeight` 머리주석이 세어 둔 그대로).
 * 그런데 2026-10-02 에 ⟪차단⟫ 갈래가 생기면서 이 줄에 **사유 문장**이 실렸고
 * (`routes/notifications.py` 의 `msg = f"{sym_text} — {reason}"`), 그 문장은
 * 2줄에 들어가지 않는다 ::
 *
 *   `.ai-team/measure-wrap-lines.py <폭> 12 "<본문>"` (Noto Sans KR · fs 12) ::
 *   ┌ 본문                                                 폭  100%  115% 130% 145%
 *   │ 「삼성전자(005930) — 라이선스가 만료되었거나 유효하지
 *   │   않습니다 — 보유분의 손절·익절은 계속 관리합니다.」  268   ★3★   3    3    4
 *   │   (61자 · `BLOCKED_LICENSE`)                          288    2    ★3★  3    3
 *   │ 「… — 일일 매수 한도 초과 (오늘 8,000,000원 + 이번
 *   │   1,200,000원 > 10,000,000원)」 (72자)                268    2    ★3★  3    3
 *   │   (`BLOCKED_LIMIT`)                                   288    2    2   ★3★  3
 *   │ 「… — 종목당 주문 한도 초과 (1,200,000원 >
 *   │   1,000,000원)」 (53자)                               268    2    2    2    3
 *   │ ⟪대조⟫ 체결 성공 「삼성전자(005930) 10주 @ 70,000원」 268    1    1    1    1
 *   └ (26자) → ★이 고침은 체결 줄을 한 픽셀도 안 바꾼다★
 *
 * ★폭이 둘인 까닭★ 안 읽은 알림은 `unreadDot` 때문에 **268px**, 읽은 알림은 288px 다
 * (`notificationRowLineHeight` 머리주석이 조상까지 세어 둔 수를 그대로 쓴다).
 * ⟹ ★방금 온 그 알림이 더 좁다★ — 라이선스 갈래는 **100% 에서 이미 잘렸다.**
 *
 * ★무엇을 잃었나★ 잘려 나간 꼬리가 하필 「보유분의 손절·익절은 계속 관리합니다.」 다 —
 * 만료된 고객이 ⟪내 보유분이 방치된다⟫ 고 읽고 손으로 팔아 버릴 수 있는 자리다.
 * 한도 갈래에서는 **한도 금액 자체**가 잘려, 얼마에 막혔는지를 볼 곳이 0곳이 된다.
 *
 * ★왜 전부 풀지 않나 — 공지·브리핑은 «열린» 글귀다★ 저장된 알림(`Message.content`)은
 * 어드민·스케줄러가 짓는 글이라 이 저장소에 정본이 없고 길이에 상한도 없다. 통째로
 * 풀면 한 줄이 화면을 먹는다. 그래서 종전 2줄에 **그대로** 둔다.
 * 반대로 차단 사유는 ⟪이 저장소가 짓는 닫힌 집합⟫ 이다 — `_blocked_reason` 이
 * « — » 경계에서 문장 **하나만** 취하므로(등급 미상 한 마디는 안 붙는다) 위 표가
 * 그 길이를 다 센다. 최악(긴 종목명 + 일일 한도 + 145%)이 **4줄**이라 거기까지 연다.
 *
 * ★새 판정 0개★ 「차단인가」는 `timelineListState.timelineBlockedRow` **그 한 벌**을
 * 부른다 — 서버 `audit_service.is_blocked_result` 와 같은 규칙이고,
 * `scripts/check_qty_text_parity.py` 가 PC 사본과 글자까지 견주는 그 함수다.
 * 알림함은 그 칸이 **문자열**(`raw_result`)이고 타임라인은 **객체**(`raw.result`) 라
 * 꼴만 맞춰 넘긴다(판정 0줄 복사).
 *
 * ★모르면 종전 그대로다(§178)★ `raw_result` 를 안 주는 회(구버전 백엔드·저장된 알림)
 * 에는 2줄이다 — 「차단이 아니다」라고 단정하는 것이 아니라, 아는 것이 없으면 화면을
 * 안 건드린다는 뜻이다.
 */
import { timelineBlockedRow } from './timelineListState';

export const NOTIFICATION_ROW_BODY_LINES = {
  /** 종전 그대로. 공지·브리핑처럼 길이를 모르는 글귀가 여기 머문다. */
  default: 2,
  /** 차단 줄 — 실측한 최악이 4줄이다(머리주석 표). */
  blocked: 4,
} as const;

/**
 * 알림 한 줄의 본문을 몇 줄까지 보여 줄까.
 *
 * @param rawResult 서버가 그 알림에 실어 보낸 감사 기록 원문(`raw_result`).
 *                  안 주면 종전 줄 수를 돌려준다.
 */
export function notificationRowBodyLines(rawResult?: unknown): number {
  // ★꼴만 맞춘다★ 판정은 저쪽 한 곳이다 — 접두 문자열을 여기 다시 적지 않는다.
  return timelineBlockedRow({ result: rawResult })
    ? NOTIFICATION_ROW_BODY_LINES.blocked
    : NOTIFICATION_ROW_BODY_LINES.default;
}

export default notificationRowBodyLines;
