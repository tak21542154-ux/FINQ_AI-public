"""DB 가 죽은 회에 고객에게 할 말 — 라우트 밖의 마지막 한 벌.

★지어낸 문제가 아니다 — 운영에서 실측했다(2026-09-24 · 추측 0건)★

그날 운영 DB(Neon)가 **쿼터 초과로 3일째 죽어 있었고**, `GET /health` 는
`status:"degraded" · db:"error"` 에 사유까지 실어 보내고 있었다. 그런데 돈을 낸
고객이 실제로 만나던 것은 이것이었다 ::

    POST https://api.krai.co.kr/api/auth/login
      → 500 · Content-Type: text/plain · 본문 `Internal Server Error`

`login_user()` 안의 첫 `db.query(...)` 가 `sqlalchemy.exc.OperationalError` 로
터지는데, **백엔드에 `add_exception_handler` 가 0곳**이라 Starlette 기본 평문이
그대로 나간 것이다(`crypto.py` 의 [중지] 주석이 같은 자리를 이미 적어 두었다).
그래서 고객 화면에는 한국어가 한 글자도 없었고, 「내 비밀번호가 틀렸나」와
「서버가 죽었나」를 가를 근거가 0건이었다.

★이 파일이 하는 일★ 라우트가 못 잡은 `OperationalError` 를 **앱 바깥에서** 받아
`503` + 한국어 `detail` 로 바꾼다. 라우트를 한 줄도 안 고친다 — 구멍은 한 라우트가
아니라 **DB 를 타는 모든 라우트**에 있었다.

★규칙 (`upstream_error_text.py` 와 같다)★

- 예외 **원문은 싣지 않는다.** 이 갈래의 원문에는 Neon 접속 호스트·IPv6 주소·
  요금제 문구가 통째로 들어 있다(실측). 그것은 서버 로그의 것이지 고객 화면의
  것이 아니다. 클래스 이름만 참조용으로 붙인다.
- **단정하지 않는다(§178).** `OperationalError` 는 연결 실패만이 아니라 잠금·
  연결 고갈·문 실행 중단에서도 난다. 그래서 「연결하지 못했습니다」라고
  말하지 않는다 — 이 자리에서 우리가 아는 것은 「**끝까지 못 갔다**」 하나다.
- **새 어휘를 짓지 않는다.** 뒷 문장은 제품에 이미 있는 말
  (`upstream_error_text.DATA_AUTH_HINT`)을 그대로 쓴다. 고객이 손댈 자리가
  없다는 점에서 그 갈래와 같은 상태다.
"""
from __future__ import annotations

from app.services.server_error_text import ACTION_NOT_PROCESSED
from app.services.upstream_error_text import DATA_AUTH_HINT

__all__ = ["DB_OUTAGE_STATUS", "db_outage_message"]

# 서버가 **지금** 못 하는 것이지 요청이 틀린 것이 아니다 → 503.
# (500 이면 PC·폰이 「서버 오류」로 뭉뚱그리고, 재시도해도 된다는 정보가 사라진다.)
DB_OUTAGE_STATUS = 503

# 무엇을 하다 실패했는지 — 앱 바깥이라 화면 맥락을 모른다. 그래서 라우트별
# 문구(`"잔고를 불러오지 못했습니다"`)를 흉내내지 않고 한 겹 위에서 말한다.
# ★이 한 줄은 `server_error_text` 와 **한 벌**이다★ 라우트가 못 잡은 예외 전부가
#   같은 말로 시작해야 한다 — 글자가 갈리면 고객은 다른 일이 난 줄 안다.
_ACTION = ACTION_NOT_PROCESSED

# ★「연결하지 못했습니다」가 아니다★ 위 주석의 까닭 — 우리가 아는 것은 여기까지다.
_HEAD = "서버가 데이터베이스 작업을 끝내지 못했습니다."


def db_outage_message(exc: BaseException) -> str:
    """DB 예외 → 고객 화면에 그대로 나갈 한국어 한 문장.

    :param exc: 잡은 예외. **원문은 쓰지 않고 클래스 이름만 본다.**
    """
    return " ".join([_ACTION, _HEAD, DATA_AUTH_HINT, f"(오류 종류: {type(exc).__name__})"])
