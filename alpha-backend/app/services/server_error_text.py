"""라우트가 못 잡은 **아무 예외**에 고객이 읽을 것 — 앱 바깥의 마지막 한 벌.

★지어낸 문제가 아니다 — 같은 자리를 이 제품이 두 번 실측했다(추측 0건)★

⑴ 2026-09-24 운영 실측(BACKLOG `ᵈʳᵛ-h⁴ᵐ²`) ::

       POST https://api.krai.co.kr/api/auth/login
         → 500 · Content-Type: text/plain · 본문 `Internal Server Error`

   그 갈래(`sqlalchemy.exc.OperationalError`)는 `db_outage_text` 가 닫았다.

⑵ 그런데 **같은 평문이 나가는 갈래가 하나 더 실측돼 있었다**(BACKLOG `ᵈʳᵛ-h⁴ᵐ³` ①) ::
   소셜 로그인으로 가입한 고객에게는 `Account` 행이 없어 `POST /api/order/buy`
   (`api/routes/order.py` 의 `account.cash_balance`)가 **AttributeError** 로 터졌고,
   마지막 한 벌이 `OperationalError` 만 받으므로 그 회도 **500 · 평문
   「Internal Server Error」** 로 나갔다. 그 가입 구멍 자체는 `ᵈʳᵛ-h⁴ᵐ³` 가 메웠지만,
   **평문으로 나가는 길은 그대로 남았다** — 구멍은 한 라우트가 아니라 「라우트가
   예외를 못 잡은 모든 회」다. BACKLOG `ᵈʳᵛ-h⁴ᵐ²¹` ⑴ 이 적어 둔 그 자리다.

★이 파일이 하는 일★ 라우트가 못 잡은 예외를 **앱 바깥에서** 받아 `500` +
한국어 `detail`(JSON)로 바꾼다. 라우트를 한 줄도 안 고친다.

★규칙 (`db_outage_text`·`upstream_error_text` 와 같다)★

- 예외 **원문은 싣지 않는다.** 라우트 안에서 난 예외의 원문에는 SQL·내부 경로·
  토큰 조각이 섞일 수 있다. 그것은 서버 로그의 것이지 고객 화면의 것이 아니다.
  클래스 이름만 참조용으로 붙인다(고객이 문의할 때 운영자가 그 줄을 찾는 열쇠다).
- **단정하지 않는다(§178).** 무엇이 왜 터졌는지 이 자리는 모른다. 그래서
  「서버가 …하지 못했습니다」 같은 원인 문장을 **한 줄도 짓지 않는다** —
  아는 것은 「요청이 끝까지 가지 못했다」 하나다.
  (DB 갈래는 그보다 하나 더 알아서 `db_outage_text` 가 따로 말한다.)
- **새 어휘를 짓지 않는다.** 두 문장 모두 제품에 이미 있는 말이다 —
  앞은 `db_outage_message` 가 쓰는 그 한 줄(아래 `ACTION_NOT_PROCESSED` 가
  **한 벌**이다), 뒤는 `upstream_error_text.DATA_AUTH_HINT`.
- **상태코드는 503 이 아니라 500 이다.** `db_outage` 는 「서버가 **지금** 못
  한다」를 안 상태라 재시도를 권하는 503 이었다. 여기는 그것을 모른다 —
  다시 눌러 될 일인지 아닌지 모르는 채로 503 을 주면 그 자체가 단정이다.
"""
from __future__ import annotations

from app.services.upstream_error_text import DATA_AUTH_HINT

__all__ = ["SERVER_ERROR_STATUS", "ACTION_NOT_PROCESSED", "server_error_message"]

# 요청이 틀린 것인지 서버가 지금 못 하는 것인지 **모른다** → 500.
SERVER_ERROR_STATUS = 500

# 무엇을 하다 실패했는지 — 앱 바깥이라 화면 맥락을 모른다. 그래서 라우트별
# 문구를 흉내내지 않고 한 겹 위에서 말한다.
# ★한 벌이다★ `db_outage_text` 가 이 상수를 그대로 쓴다 — 같은 사실을 두 갈래가
#   다른 글자로 말하면 고객은 다른 일이 난 줄 안다.
ACTION_NOT_PROCESSED = "요청을 처리하지 못했습니다."


def server_error_message(exc: BaseException) -> str:
    """라우트가 못 잡은 예외 → 고객 화면에 그대로 나갈 한국어 한 문장.

    :param exc: 잡은 예외. **원문은 쓰지 않고 클래스 이름만 본다.**
    """
    return " ".join([ACTION_NOT_PROCESSED, DATA_AUTH_HINT, f"(오류 종류: {type(exc).__name__})"])
