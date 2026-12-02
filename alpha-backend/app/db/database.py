"""
데이터베이스 연결 및 세션 관리

SQLAlchemy 엔진, 세션 팩토리, Base 모델 클래스를 제공한다.
"""
import os
from typing import Generator

from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

# SQLite 는 check_same_thread 인자가 필요하지만, Postgres(psycopg2)에서는
# 해당 인자가 없으므로 드라이버 종류에 따라 분기한다. Render 배포는 Postgres 사용.
_is_sqlite = settings.DATABASE_URL.startswith("sqlite")

#: Postgres 접속 대기 상한(초). ★없으면 무한 대기★ — 아래 사고 기록 참조.
DB_CONNECT_TIMEOUT_SEC = int(os.getenv("ALPHA_DB_CONNECT_TIMEOUT", "10"))

def build_engine_kwargs(database_url: str, connect_timeout: int = None) -> dict:
    """DB URL 에 맞는 create_engine 인자를 만든다.

    ★2026-08-09 실장애 사후조치 — 백엔드 전면 무응답의 원인★
      psycopg2 는 `connect_timeout` 을 주지 않으면 **무한정 기다린다.**
      그런데 앱 기동(lifespan)이 서비스를 열기 **전에**
      `Base.metadata.create_all(bind=engine)` 로 DB 에 붙는다. 따라서 DB 호스트가
      응답하지 않으면(무료 Postgres 만료·삭제·네트워크 단절) 기동이 그 자리에서
      영원히 멈추고, **포트를 열지 못해 /health 조차 뜨지 않는다.**
      밖에서 보면 TLS 는 붙는데(엣지가 받아줌) 응답이 0바이트로 무한 대기 —
      실제로 3분을 기다려도 한 바이트도 오지 않았고, keepalive 크론은 "실패"
      메일만 계속 보냈다. 원인은 로그에도 남지 않는다(로그를 남길 기회조차 없이
      멈춰 있으므로).
      → 접속 대기에 상한을 둔다. 죽더라도 **빨리, 이유를 남기고** 죽어야 한다.
    """
    if connect_timeout is None:
        connect_timeout = DB_CONNECT_TIMEOUT_SEC
    if database_url.startswith("sqlite"):
        # SQLite 는 로컬 파일이라 접속 대기 개념이 없다. connect_timeout 은
        # psycopg2 전용 인자이므로 넘기면 TypeError 가 난다.
        return {"connect_args": {"check_same_thread": False}}
    # ★잠금·문장 대기 상한(2026-10-28 운영 멎음 사고)★ 이벤트 루프 스레드가 `INSERT` 로
    #   다른 트랜잭션의 행 잠금을 **영원히** 기다렸다 — 그 트랜잭션은 요청 스레드가 쥐고
    #   있었고, 그 요청은 루프가 돌아야 끝난다 → 교착. Postgres 가 5초 뒤 `lock_timeout`
    #   오류를 내면 루프가 풀리고 호출부가 다시 읽는다. 문장 상한은 폭주 쿼리 방어용.
    lock_ms = int(os.getenv("ALPHA_DB_LOCK_TIMEOUT_MS", "5000"))
    stmt_ms = int(os.getenv("ALPHA_DB_STATEMENT_TIMEOUT_MS", "60000"))
    return {
        # Render Postgres — 유휴 커넥션 끊김(서버측 타임아웃) 대비
        "pool_pre_ping": True,
        "pool_recycle": 300,
        "connect_args": {
            "connect_timeout": connect_timeout,
            "options": f"-c lock_timeout={lock_ms} -c statement_timeout={stmt_ms}",
        },
    }


_engine_kwargs: dict = build_engine_kwargs(settings.DATABASE_URL)

engine = create_engine(settings.DATABASE_URL, **_engine_kwargs)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db() -> Generator[Session, None, None]:
    """FastAPI 의존성 주입용 DB 세션 제너레이터.

    요청 처리 종료 후 세션을 자동으로 닫는다.

    Yields:
        SQLAlchemy Session 인스턴스
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
