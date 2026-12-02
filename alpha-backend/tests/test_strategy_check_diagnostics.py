"""예약매매 점검 진단 — "전략을 걸어놨는데 왜 안 사요?" 에 답한다.

★고친 문제★
    예약매매 엔진은 30초마다 조건을 평가하는데, 대부분의 틱은 **아무 일도 하지
    않고 조용히 끝난다**(조건 미충족·시세 조회 실패·매수정지·브릿지 미가동).
    그런데 그 사유를 어디에도 남기지 않아서
      · 사용자는 전략이 도는지 죽었는지 구분할 수 없고
      · 화면은 "왜 아직 안 샀는지" 를 보여줄 근거가 없었다.
    유료 서비스에서 가장 많이 받을 문의인데 답할 방법이 없는 상태였다.

    → 매 점검마다 `last_check_at` + `last_check_note` 를 남긴다.
      (§178: 조용한 무동작은 장애와 구분되지 않는다 — 사유를 남긴다.)

★기록하되 매매를 방해하지 않는다★
    진단 기록이 실패해도 예외를 삼켜 매매 로직에는 영향을 주지 않는다.
    진단 때문에 주문이 막히면 본말전도다.
"""

import ast
import inspect
import random
from datetime import datetime, timedelta, timezone

import pytest

from app.db.database import Base, SessionLocal, engine
from app.engine import scheduled_strategy_engine as eng
from app.models.models import ScheduledStrategy

Base.metadata.create_all(bind=engine)
# 기존 `alpha.db` 에는 신규 컬럼(last_check_*)이 없다. create_all 은 **테이블이
# 이미 있으면 컬럼을 추가하지 않으므로**, 운영과 동일하게 런타임 마이그레이션을
# 적용한다(Alembic 미사용 환경의 신규 컬럼 추가 경로 — runtime_migrations).
from app.db.runtime_migrations import apply_runtime_migrations  # noqa: E402

apply_runtime_migrations(engine)


def _mk_strategy(**kw) -> int:
    """실제 DB 에 전략 한 건을 만들고 id 를 돌려준다.

    id 는 전역 RNG 오염(다른 테스트의 random.seed)과 `alpha.db` 잔존을 피하려
    SystemRandom 으로 뽑는다 — 과거 UNIQUE 충돌 사고의 재발 방지.
    """
    db = SessionLocal()
    try:
        s = ScheduledStrategy(
            id=random.SystemRandom().randint(10**8, 2 * 10**9),
            user_id=kw.get("user_id", 1),
            instance_id=kw.get("instance_id", 1),
            asset_class=kw.get("asset_class", "stock"),
            symbol=kw.get("symbol", "005930"),
            symbol_name=kw.get("symbol_name", "삼성전자"),
            entry_condition_type=kw.get("entry_condition_type", "price_below"),
            entry_value=kw.get("entry_value", 70000.0),
            status=kw.get("status", "pending_entry"),
            # NOT NULL — 예약매매는 만료 시각이 반드시 있어야 한다(무기한 대기 금지).
            expires_at=kw.get(
                "expires_at", datetime.now(timezone.utc) + timedelta(days=7)
            ),
            # NOT NULL — '사용자가 사전에 명시적으로 동의한 조건만 실행'이 이 기능의
            # 합법성 근거다. 동의 기록 없이 전략이 존재할 수 없다.
            user_consent_at=kw.get("user_consent_at", datetime.now(timezone.utc)),
        )
        db.add(s)
        db.commit()
        return s.id
    finally:
        db.close()


def _read(sid: int):
    db = SessionLocal()
    try:
        return db.query(ScheduledStrategy).filter(ScheduledStrategy.id == sid).first()
    finally:
        db.close()


class TestRecordCheck:
    def test_writes_note_and_time(self):
        sid = _mk_strategy()
        eng._record_check(sid, "진입 조건 대기 중")

        s = _read(sid)
        assert s.last_check_note == "진입 조건 대기 중"
        assert s.last_check_at is not None

    def test_overwrites_previous_note(self):
        """최신 상태만 보여주면 된다 — 이력이 아니라 '지금 왜' 가 목적."""
        sid = _mk_strategy()
        eng._record_check(sid, "첫 번째")
        eng._record_check(sid, "두 번째")
        assert _read(sid).last_check_note == "두 번째"

    def test_long_note_is_truncated(self):
        """컬럼 길이(200)를 넘겨 DB 오류로 매매가 멈추면 안 된다."""
        sid = _mk_strategy()
        eng._record_check(sid, "가" * 500)
        assert len(_read(sid).last_check_note) <= 200

    def test_unknown_strategy_is_silent(self):
        """없는 전략 id 여도 조용히 넘어간다 — 진단이 매매를 막으면 본말전도."""
        eng._record_check(999_999_999, "없는 전략")   # 예외가 나면 실패

    def test_db_failure_does_not_raise(self, monkeypatch):
        """★핵심★ 진단 기록 실패가 매매 로직을 죽이면 안 된다."""
        def _boom():
            raise RuntimeError("DB 다운")

        monkeypatch.setattr(eng, "SessionLocal", _boom)
        eng._record_check(1, "아무거나")   # 예외 전파되면 실패

    def test_empty_note_is_allowed(self):
        sid = _mk_strategy()
        eng._record_check(sid, "")
        assert _read(sid).last_check_note == ""


class TestTimestampIsFresh:
    def test_time_is_recent(self):
        sid = _mk_strategy()
        before = datetime.now(timezone.utc)
        eng._record_check(sid, "점검")
        after = datetime.now(timezone.utc)

        ts = _read(sid).last_check_at
        if ts.tzinfo is None:          # SQLite 는 naive 로 돌려준다
            ts = ts.replace(tzinfo=timezone.utc)
        assert before - timedelta(seconds=5) <= ts <= after + timedelta(seconds=5)


class TestApiExposesDiagnostics:
    """화면이 보여줄 수 있어야 의미가 있다 — 직렬화에 포함되는지 고정."""

    def test_serializer_includes_fields(self):
        import inspect

        from app.api.routes import scheduled_strategy as route

        src = inspect.getsource(route)
        assert '"last_check_at"' in src, "진단 시각이 API 응답에 없다"
        assert '"last_check_note"' in src, "진단 사유가 API 응답에 없다"


# ── 사유 문장이 «실제로 적히는 자리» 에 있는가 ───────────────────────────────
#
# ★주석을 세면 안 된다 (2026-10-04 · 조각 `ᵈʳᵛ-ᵈⁱᵃᵍʷⁱⁿ`)★
#   종전에는 엔진 소스를 통째로 한 덩이 문자열로 보고 `marker in src` ·
#   `src.index(marker)` 로 쟀다. 그런데 **같은 문장이 설명 주석에도 적혀 있다**
#   (`scheduled_strategy_engine.py:1268` — 진입 조건 이름표를 한국어로 바꾼
#    2026-09-27 조각이 남긴 블록). 그래서 ::
#     · 아래 다섯 marker 는 ⟪주석만 남아도 초록⟫ 이었다 — 기록 호출을 통째로
#       지워도 이 시험은 안 깨진다. 지키려던 것을 못 지키고 있었다.
#     · `test_pending_note_includes_current_price` 는 그 주석 블록이 **엔진
#       소스에서 더 앞** 이라 `src.index` 의 첫 일치가 주석으로 옮겨간 순간
#       빨강이 됐다(엔진은 멀쩡한데도 · 전수 pytest 의 빨강 한 건이 이것이다).
#   ⟹ `ast` 로 ⟪문자열 리터럴⟫ 과 ⟪`_record_check` 호출부⟫ 만 본다. 주석은
#     애초에 AST 에 없고, docstring 은 따로 빼서 「설명에만 있는 문장」도 센다.
#     (형제 파일 `test_scheduled_standing_state_note_throttle.py` 가 호출부를
#      ast 로 잘라 보는 것과 같은 방식이다.)

_SRC = inspect.getsource(eng)
_TREE = ast.parse(_SRC)


def _docstring_nodes() -> set:
    """모듈·함수·클래스의 docstring 노드 id — 「설명에만 있는 문장」을 뺀다."""
    out = set()
    for node in ast.walk(_TREE):
        if not isinstance(
            node, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)
        ):
            continue
        first = node.body[0] if node.body else None
        if (
            ast.get_docstring(node, clean=False) is not None
            and isinstance(first, ast.Expr)
            and isinstance(first.value, ast.Constant)
        ):
            out.add(id(first.value))
    return out


def _engine_string_literals() -> str:
    """엔진이 **실제로 쓰는 문자열** 만 이어 붙인다(주석·docstring 제외).

    f-string 은 `ast.JoinedStr` 라 리터럴 조각이 `ast.Constant` 로 들어온다 —
    `f"진입 조건 대기 중 — 현재가 {current_price:,.2f}"` 의 앞 조각이 그것이다.
    """
    skip = _docstring_nodes()
    parts = [
        node.value
        for node in ast.walk(_TREE)
        if isinstance(node, ast.Constant)
        and isinstance(node.value, str)
        and id(node) not in skip
    ]
    return "\n".join(parts)


def _record_check_calls(marker: str) -> list:
    """`_record_check(...)` 호출 중 인자에 `marker` 가 든 것의 소스 조각."""
    out = []
    for call in ast.walk(_TREE):
        if (
            isinstance(call, ast.Call)
            and isinstance(call.func, ast.Name)
            and call.func.id == "_record_check"
        ):
            seg = ast.get_source_segment(_SRC, call) or ""
            if marker in seg:
                out.append(seg)
    return out


class TestEngineRecordsAtKeyPoints:
    """조용히 끝나는 지점마다 사유가 남는지 — 소스 수준으로 고정.

    (엔진 전체 틱을 돌리려면 broker·DB·네트워크가 다 필요해 단위 테스트로는
     과하다. 여기서는 '기록 호출이 그 자리에 있는지' 를 지킨다.)
    """

    @pytest.mark.parametrize(
        "marker",
        [
            "시세를 가져오지 못해",          # 시세 조회 실패
            "매수정지 상태",                  # 매수정지
            "진입 조건 대기 중",              # ★가장 흔한 경우★
            "브릿지가 실행되지 않아",         # OCX 브릿지 미가동
            "연결이 없어",                    # 브로커 없음
        ],
    )
    def test_note_exists_for(self, marker):
        # ★주석·docstring 은 안 센다★ 「연결이 없어」 처럼 호출부가 상수
        #   (`_BROKER_NONE_TRANSIENT`)·헬퍼(`broker_unavailable_note`)를 거치는
        #   갈래가 있어 호출부가 아니라 **문자열 리터럴 전체**로 본다.
        assert marker in _engine_string_literals(), (
            f"'{marker}' 상황에 진단 기록이 없다 (주석에만 있는 것은 안 센다)"
        )

    def test_pending_note_includes_current_price(self):
        """조건 미충족 사유에 현재가·목표값이 함께 있어야 사용자가 판단할 수 있다."""
        # ★창(window)이 아니라 «그 호출부» 를 본다★ 300자 창은 소스가 조금만
        #   움직여도 엉뚱한 자리를 읽는다 — 실제로 그래서 빨강이었다.
        calls = _record_check_calls("진입 조건 대기 중")
        assert calls, "「진입 조건 대기 중」 을 적는 `_record_check` 호출부가 0곳이다"
        for seg in calls:
            assert "current_price" in seg, f"현재가가 빠졌다:\n{seg}"
            assert "entry_value" in seg, f"목표값이 빠졌다:\n{seg}"
