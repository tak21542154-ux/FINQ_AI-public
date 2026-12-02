"""ai_usage — 「내 라이선스 › AI 코파일럿 (최근 30일)」이 읽는 그 한 칸을 적는다.

★왜 이 파일이 생겼나(2026-09-30 · 소스로 셌다 · 추측 0건)★
  바로 앞 회차(`3d386d707`)가 형제 칸 `backtest_used_30d` 를 살리면서
  `services/backtest_usage.py` 에 규칙을 하나 적었다 ::
  ★§178 — 안 돌아간 백테스트를 돌아간 것처럼 세지 않는다★
  이 회차는 **그 잣대를 형제 칸에 그대로 대 보았다.** 어긋나 있었다.

  · `POST /api/ai/copilot/ask`(`app/api/routes/ai_copilot.py`)는
    `record_activity(db, uid, "ai_copilot_call", ...)` 를 **LLM 을 부르기 전에**
    적었다. 그래서 고객이 **답을 못 받은 회차도 한도에서 깎였다** ::
      ⓐ `anthropic_client.is_available()` 가 거짓(`ANTHROPIC_API_KEY` 없음)
         → `_mock_response()` 의 **미리 적어 둔 문장**이 `mock: True` 로 나간다.
      ⓑ `complete()` 가 빈 값을 돌려준 회차 → 역시 `_mock_response()` · `mock: True`.
      ⓒ `complete()` 가 터진 회차 → **HTTP 500 「AI 응답 실패」**. 고객은 답이 0글자다.
  · ★이 수를 읽는 곳이 둘인데 둘 다 고객에게 보인다★
      ⑴ `GET /api/account/license` 의 `usage.ai_used_30d`
         (`app/api/routes/account.py`) — 폰 `app/my-license.tsx` 와
         PC `src/lib/myLicenseView.ts` 가 「N회 / 100회」 + 진행 막대로 그린다.
      ⑵ ★같은 핸들러가 이 수로 **429 로 막는다**★(`ai_copilot.py` 한도 검증).
         즉 못 받은 답이 고객의 **다음 질문을 실제로 끊는다.**
  · 무료체험 한도는 `LICENSE_TIERS['trial']['ai_monthly_limit'] = 100` 이고
    체험은 7일이다 — 키가 빠진 배포에서는 고객이 **캔드 문장 100번**으로 제
    한도를 다 쓰고 429 를 맞을 수 있었다.

★무엇을 세는가 — 「고객이 AI 의 답을 실제로 받은 회차」 하나뿐★
  정책 거부(`policy_refused`)는 종전에도 **이 자리에 닿기 전에** 돌아가므로
  0줄 안 바뀐다 — 그 갈래는 여태도 안 셌고 앞으로도 안 센다.

★한도를 새로 막지도, 풀지도 않았다★ 429 판정 코드는 0줄 안 건드렸다. 세는 수가
  참이 되면 그 판정이 **저절로** 맞아진다.
"""
from __future__ import annotations

import logging
from typing import Any, Optional

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

#: `account.py` 의 `ai_used_30d` 와 `ai_copilot.py` 의 429 한도 검증이 세는 이름과
#: **한 글자도 달라선 안 된다**. 여기 한 곳에만 둔다.
AI_COPILOT_CALL_EVENT = "ai_copilot_call"

#: 종전 값 그대로다 — 「📜 내 기록」·어드민 행동 분석이 이미 이 문자열을 본다.
AI_COPILOT_FEATURE = "copilot.ask"


def record_ai_copilot_call(
    db: Session,
    user_id: int,
    *,
    metadata: Optional[dict[str, Any]] = None,
) -> None:
    """코파일럿이 **고객에게 실제 답을 돌려준 회차에만** 부른다.

    부르는 쪽이 「답이 나갔는가」를 이미 판정한 뒤에 부르는 것이 규칙이다 —
    이 함수는 응답을 다시 들여다보지 않는다(`backtest_usage.record_backtest_run`
    과 같은 규칙이다).

    실패해도 본 흐름을 막지 않는다 — 고객이 받은 AI 답을 사용량 기록 때문에
    잃는 일은 없어야 한다.
    """
    try:
        from app.services.user_activity import record_activity

        record_activity(
            db,
            user_id,
            AI_COPILOT_CALL_EVENT,
            feature=AI_COPILOT_FEATURE,
            metadata=metadata or None,
        )
    except Exception as exc:  # noqa: BLE001
        logger.debug("ai_copilot_call 기록 실패 (silent): %s", exc)


# ────────────────────────────────────────────────────────────────────────────
# ★한도에 막힌 고객에게 «언제부터 다시 쓸 수 있는지» 말한다 (2026-09-30)★
#
# ★지어낸 문제가 아니다 — 소스로 셌다(추측 0건)★
#   `ai_copilot.py:211` 의 429 사유 문장은 이랬다 ::
#       「AI 월 사용 한도 초과 (100/100회). 등급 업그레이드 또는 다음 달까지 대기.」
#   그 문장이 고객에게 **글자 그대로** 닿는다 — 폰 `app/copilot.tsx:85` 의
#   `Alert.alert('AI 응답 실패', apiErrorText(e, …))` 가 서버 `detail` 을
#   접두사만 떼고 그대로 싣는다(`src/lib/apiErrorText.ts` 의 ①).
#
#   ★그런데 「다음 달까지 대기」가 **틀렸다**★ 이 한도는 달력 달이 아니라
#   **굴러가는 30일 창**이다 — 세는 자리가 둘인데 둘 다 `now - timedelta(days=30)`
#   이다(`account.py:231` · `ai_copilot.py:198`). 9월 28일에 100회를 다 쓴 고객은
#   10월 1일(=「다음 달」)에도 **여전히 막혀** 있고, 실제로 풀리는 것은 10월 28일이다.
#   즉 제품이 고객에게 **언제 풀리는지를 말하면서 틀린 날을 말했다.**
#
# ★`used > limit` 이 실제로 닿는다 — 그래서 「가장 오래된 한 건」으로는 못 푼다★
#   등급이 내려가면(예: `pro` 500회 → `trial` 100회) 창 안에 이미 300회가 남아 있을
#   수 있다. 그 회차에 가장 오래된 한 건이 창을 벗어나도 `used`(299) 는 여전히
#   `limit`(100) 이상이라 고객은 **막힌 그대로**다. 그래서 풀리는 시각은
#   ★`used - limit + 1` 번째로 오래된 회차★ + 30일이다(`ai_limit_release_index`).
#
# ★모르는 것은 말하지 않는다(§178)★ 셀 회차를 못 찾은 회(한도가 0인 등급·기록이
#   사라진 회)는 **날짜를 지어내지 않고** 그 문장만 뺀다.

#: 세는 창 — `account.py` 의 `ai_used_30d` 와 `ai_copilot.py` 의 429 판정이 같은 수를
#: 세야 한다. 두 곳의 `30` 은 이 상수가 생기기 전부터 있었고, 여기가 그 뜻을 적는 곳이다.
AI_USAGE_WINDOW_DAYS = 30


def ai_limit_release_index(used: int, limit: int) -> int:
    """한도가 풀리려면 **몇 번째로 오래된** 회차가 창을 벗어나야 하는가 (1-based).

    `used == limit` 인 보통의 회는 1(=가장 오래된 한 건)이다. 등급이 내려가
    `used > limit` 인 회는 그만큼 더 벗어나야 한다. 0·음수를 내지 않는다.
    """
    return max(1, int(used) - int(limit) + 1)


def ai_limit_exceeded_detail(
    used: int,
    limit: int,
    release_at,
    *,
    unknown_grade_note: str = "",
) -> str:
    """429 로 막을 때 **고객이 읽을 한 문장**.

    `release_at` 은 「그 회차가 창을 벗어나는 시각」(=그 회차의 `occurred_at` +
    `AI_USAGE_WINDOW_DAYS`)이다. 모르면 `None` 을 넘긴다 — 그 회는 날짜를 말하지
    않는다(§178).

    ★문구를 라우터에서 만들지 않는다★ 이 문장은 폰 경고창에 그대로 실린다.
    한 곳에서만 고쳐지도록 여기 둔다.

    ── `unknown_grade_note` — ★돈을 낸 고객에게 «등급을 올려 주세요» 라고 말하지
    않는다 (BACKLOG `ᵈʳᵛ-ᵘⁿᵍʳᵈᵃⁱˡⁱᵐ¹` · 2026-10-01 실측)★ ─────────────────────
    `LICENSE_TIERS` 의 여덟 등급 중 **`trial` 만** `ai_monthly_limit=100` 이고
    유료는 200·500·무제한이다. 그런데 `get_ai_monthly_limit` 의 **기본값이 100**
    이라, 표에 없는 `License.type` 은 전부 **체험 한도**를 받는다. 쟀다 ::
      · `get_ai_monthly_limit("paid")` → **100** (= `trial` 과 똑같다)
      · `"paid"` 는 월요금 결제(`admin_payment.UNGRADED_LICENSE_TYPE`)와
        이관 유료회원(`admin_members.MIGRATED_LICENSE_TYPE`)이 **실제로** 적는 값이다
    ★그리고 이 한도는 «실제로 막는» 자리다★ `ai_copilot.py` 가 `used >= limit` 에서
    **HTTP 429** 로 끊는다(백테스트 한도는 강제하는 코드가 0곳인데 이쪽은 아니다).
    그 사유 문장이 폰 `app/copilot.tsx` 의 `Alert.alert('AI 응답 실패', apiErrorText(…))`
    로 **글자 그대로** 나가고, 거기 적혀 있던 말이 「그 전에 쓰시려면 **등급을 올려
    주세요**」였다 — 커밋 `fab6f9924`·`12a166c08`·`167e73469`·`f31258c0f` 가 네 자리에서
    없앤 바로 그 말이고, ★이미 돈을 낸 고객이 읽는다★. 원인(등급이 안 적혀 있다)을
    말하는 자리는 **0곳**이었다.

    그래서 등급이 권한표에 없는 회에는 ⑴ 권유 문장을 **떼고** ⑵ 원인을 붙인다.
    문장은 `instance_manager.unknown_grade_tier_note` ★한 벌★ 이다 — 인스턴스 생성
    거부·PC·폰 「내 라이선스」가 쓰는 것과 같은 함수라 상담이 갈라질 수 없다.

    ★한도를 올려 주지 않았다★ `LICENSE_TIERS` 의 값·`get_ai_monthly_limit` 의 기본값·
    `used >= limit` 판정은 **0줄** 안 바꿨다. `"paid"` 가 몇 회인가는 여전히
    «사람이 정할 몫» 이다(BACKLOG `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`) — 이 자리가 하는 것은 그 결정을
    고객·상담원 눈에 보이게 하는 것뿐이고 「올려·열어 준다」는 약속은 0글자다(§178).
    """
    head = f"AI 사용 한도를 다 쓰셨습니다 (최근 {AI_USAGE_WINDOW_DAYS}일 {int(used)}/{int(limit)}회)."
    note = (unknown_grade_note or "").strip()

    from app.services.license_service import kst_datetime_str

    when = kst_datetime_str(release_at, fallback="") if release_at is not None else ""

    if note:
        # ★원인을 아는 회에는 «등급을 올려 주세요» 를 한 글자도 쓰지 않는다★
        #   풀리는 시각은 알면 그대로 말한다 — 참인 것을 빼지 않는다.
        if when:
            return f"{head} {when} 부터 다시 쓸 수 있습니다. {note}"
        return f"{head} {note}"

    if not when:
        return f"{head} 지금 더 쓰시려면 등급을 올려 주세요."
    return f"{head} {when} 부터 다시 쓸 수 있습니다 — 그 전에 쓰시려면 등급을 올려 주세요."
