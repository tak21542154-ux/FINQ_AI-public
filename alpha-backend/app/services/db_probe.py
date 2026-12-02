"""**지금 이 순간** DB 에 닿는가 — 판정 한 벌.

★지어낸 문제가 아니다 — 운영 장애를 겪고 소스로 셌다(2026-09-24 · 추측 0건)★

루트 `/health` 의 `db` 칸은 `app.state.db_ready` 를 읽었고, 그 값을 **쓰는 자리는
기동 갈래 둘뿐**이었다(`main.py:210` `False` · `main.py:220` `True`). 갱신하는
자리가 **0곳**이라 두 갈래가 거짓이 됐다 ::

- **DB 가 기동 «뒤에» 죽으면** `/health` 는 `status:"ok"`·`db:"ok"` 를 계속 냈다.
  30분 감시(`.ai-team/prod-smoke.ps1`)가 보는 것이 정확히 그 두 칸이라,
  **돈을 낸 고객이 로그인을 못 하는데 감시는 초록이었다.** 2026-09-22 의 Neon
  쿼터 초과가 잡힌 것은 DB 가 죽은 «뒤에» 재배포가 있어 기동 판정이 `False` 로
  굳었기 때문이고, 순서가 반대였으면 못 봤다.
- **DB 가 살아난 뒤에도** 재배포 전까지 `db:"error"` 로 남았다 — 들어올 수 있는
  고객에게 「못 들어온다」고 말하는 쪽이다(§178).

★새 판정을 짓지 않았다★ 여기서 하는 일은 `app/api/routes/health.py` 의
`/api/health/ready` 가 이미 하던 것(`engine.connect()` + `SELECT 1`)과 같다.
그쪽이 사유를 **클래스 이름만** 남기고 버리므로, 원문을 살려 두는 이 한 벌을
따로 둔다 — 루트 `/health` 는 그 원문을 `reason` 으로 그대로 실어 보낸다.

★2026-10-23 · `/api/health/ready` 도 이 한 벌로 묶었다(조각 `ᵈʳᵛ-ʰᵐᵗʳ¹`)★
같은 `SELECT 1` 질의가 두 파일에 따로 있었다. 그쪽이 고객 화면(PC·폰 로그인
배너 `backendReadyNote`)에 보내는 글자는 `error_type`(클래스 이름만)이고,
`error`(원문)는 여전히 루트 `/health` 전용이다 — 칸 하나만 추가했다.

★얼마나 걸리나★ `engine` 은 `connect_timeout`(기본 10초, `ALPHA_DB_CONNECT_TIMEOUT`)
이 걸려 있다(`app/db/database.py:26` — 안 주면 psycopg2 는 무한정 기다린다).
쿼터 초과 상태의 운영에서 직접 재니 **1.4초**였다.

★사유 원문을 고객에게 보내는 자리가 아니다★ 이 문자열에는 접속 호스트·IPv6
주소·요금제 문구가 통째로 들어 있다(실측). 루트 `/health` 는 감시·관제용이고
(`git grep` — PC·폰·어드민 화면 중 이 칸을 읽는 곳은 0곳이다), 고객 화면으로
나가는 말은 `db_outage_text.py` 가 따로 만든다.
"""
from __future__ import annotations

from dataclasses import dataclass

__all__ = ["DbProbe", "probe_db"]


@dataclass(frozen=True)
class DbProbe:
    """`ok` = 방금 한 번 닿았다. `error` = 못 닿은 사유 원문(닿았으면 빈 문자열).

    `error_type` = 그 예외의 클래스 이름만(닿았으면 빈 문자열) — 접속 호스트·
    IPv6·요금제 문구가 섞인 `error` 원문을 고객 화면으로 내보내지 않는 자리가 쓴다.
    """

    ok: bool
    error: str = ""
    error_type: str = ""


def probe_db(engine=None) -> DbProbe:
    """DB 에 한 번 붙어 ``SELECT 1`` 을 돌린다. **던지지 않는다.**

    :param engine: 시험에서 갈아 끼우기 위한 자리. 안 주면 앱이 쓰는 한 벌.

    ★예외를 통째로 삼키는 까닭★ 부르는 자리가 `/health` 라서다 — 사유를 말하려고
    부른 검사가 예외로 터지면 응답 자체가 없어지고, 그때 관제에 남는 것은
    「서버가 죽었다」뿐이라 **DB 인지 앱인지 갈 수 없다.**
    """
    if engine is None:
        from app.db.database import engine as _engine

        engine = _engine

    from sqlalchemy import text

    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001 — 사유를 말하는 것이 이 함수의 일이다
        type_name = type(exc).__name__
        return DbProbe(False, f"{type_name}: {exc}", type_name)
    return DbProbe(True, "", "")
