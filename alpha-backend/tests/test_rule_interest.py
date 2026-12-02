"""규칙 빌더 관심도 수집·집계 테스트 (2026-08).

핵심 계약(깨지면 홈페이지가 위험해진다):
  1. 화이트리스트 밖 값은 저장하지 않는다(임의 문자열 저장 금지).
  2. 어떤 예외에도 200 {"ok": true} — DB 장애 중에도 랜딩이 깨지면 안 된다.
  3. 원문 IP 저장 금지 — sha256(ip+salt) 해시만.
  4. 데이터가 없으면 빈 배열/0 을 정직하게 반환(§178 — 가짜 수치 금지).

DB 없이 sqlite in-memory 로만 돈다(프로덕션 DB 접속 없음).
"""
import hashlib

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.deps import get_current_admin
from app.api.routes.analytics import _IP_SALT
from app.api.routes.rule_interest import admin_router, public_router
from app.db.database import Base, get_db
from app.models.rule_interest import RuleInterestEvent


@pytest.fixture
def db_engine():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    yield engine
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def SessionLocal(db_engine):
    return sessionmaker(bind=db_engine)


def _admin():
    class _U:
        id, is_admin, is_active, username = 999, True, True, "admin"
    return _U()


def _build_app(SessionLocal):
    app = FastAPI()
    app.include_router(public_router)
    app.include_router(admin_router)

    def _get_db():
        s = SessionLocal()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_current_admin] = lambda: _admin()
    return app


@pytest.fixture
def client(SessionLocal):
    app = _build_app(SessionLocal)
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


VALID = {"asset": "stock", "entry": "rsi", "exec": "split", "risk": "both"}


def test_valid_selection_is_stored(client, SessionLocal):
    r = client.post("/api/track/rule-interest", json={**VALID, "source": "builder"})
    assert r.status_code == 200
    assert r.json() == {"ok": True}

    s = SessionLocal()
    try:
        rows = s.query(RuleInterestEvent).all()
        assert len(rows) == 1
        row = rows[0]
        assert (row.asset, row.entry, row.exec_mode, row.risk) == ("stock", "rsi", "split", "both")
        assert row.source == "builder"
    finally:
        s.close()


@pytest.mark.parametrize("bad", [
    {**VALID, "asset": "gold"},              # 허용되지 않은 자산
    {**VALID, "entry": "drop table users"},  # 임의 문자열
    {**VALID, "exec": "triple"},
    {**VALID, "risk": ""},
    {"asset": "stock"},                      # 필드 누락
])
def test_whitelist_rejects_bad_values(client, SessionLocal, bad):
    """화이트리스트 밖 값은 저장하지 않되, 응답은 200 (사이트 무중단)."""
    r = client.post("/api/track/rule-interest", json=bad)
    assert r.status_code == 200
    assert r.json() == {"ok": True}

    s = SessionLocal()
    try:
        assert s.query(RuleInterestEvent).count() == 0
    finally:
        s.close()


def test_always_200_on_bad_body(client):
    """JSON 이 아니어도(sendBeacon text/plain 등) 200 — 랜딩을 깨지 않는다."""
    r = client.post("/api/track/rule-interest", content=b"not-json")
    assert r.status_code == 200
    assert r.json() == {"ok": True}


def test_unknown_source_falls_back_to_builder(client, SessionLocal):
    client.post("/api/track/rule-interest", json={**VALID, "source": "해킹시도"})
    s = SessionLocal()
    try:
        assert s.query(RuleInterestEvent).one().source == "builder"
    finally:
        s.close()


def test_ip_is_hashed_not_stored_raw(client, SessionLocal):
    """★원문 IP 저장 금지★ — sha256(ip+salt) 해시만 저장한다."""
    ip = "203.0.113.9"
    client.post("/api/track/rule-interest", json=VALID, headers={"X-Forwarded-For": ip})

    s = SessionLocal()
    try:
        row = s.query(RuleInterestEvent).one()
        assert row.ip_hash == hashlib.sha256((ip + _IP_SALT).encode("utf-8")).hexdigest()
        assert row.ip_hash != ip
    finally:
        s.close()


def test_summary_empty_is_honest(client):
    """데이터가 없으면 0/빈 배열 — 가짜 수치를 만들지 않는다(§178)."""
    r = client.get("/api/admin/rule-interest/summary")
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 0
    assert body["top_combos"] == []
    assert body["by_asset"] == []


def test_summary_aggregates_counts(client):
    for _ in range(3):
        client.post("/api/track/rule-interest", json=VALID)
    client.post("/api/track/rule-interest",
                json={"asset": "coin", "entry": "golden", "exec": "once", "risk": "target"})

    body = client.get("/api/admin/rule-interest/summary").json()
    assert body["total"] == 4
    assert body["top_combos"][0]["count"] == 3
    assert body["top_combos"][0]["entry"] == "rsi"
    assert {d["value"]: d["count"] for d in body["by_asset"]} == {"stock": 3, "coin": 1}


@pytest.mark.parametrize("combo", [
    {"asset": "stock", "entry": "bollinger", "exec": "split5", "risk": "trailing"},
    {"asset": "coin", "entry": "macd", "exec": "once", "risk": "stop"},
])
def test_newly_added_options_are_accepted(client, SessionLocal, combo):
    """2026-08 추가 옵션(볼린저·MACD·5회분할·추적손절·손절만)도 저장돼야 한다.

    랜딩 빌더에 옵션을 늘리면서 여기 화이트리스트를 같이 넓히지 않으면
    선택은 되는데 집계에서 조용히 버려진다 — 그 회귀를 막는 테스트.
    """
    r = client.post("/api/track/rule-interest", json=combo)
    assert r.status_code == 200

    s = SessionLocal()
    try:
        row = s.query(RuleInterestEvent).one()
        assert (row.asset, row.entry, row.exec_mode, row.risk) == (
            combo["asset"], combo["entry"], combo["exec"], combo["risk"],
        )
    finally:
        s.close()


def test_check_source_is_accepted_and_aggregated(client, SessionLocal):
    """랜딩에서 '실제 시세로 확인'까지 해 본 방문자는 source='check' 로 구분해 집계된다.

    규칙만 만든 사람과 실제로 조건을 확인해 본 사람은 관심도가 다르다.
    화이트리스트에 없으면 조용히 'builder' 로 뭉개져 그 구분이 사라진다.
    """
    client.post("/api/track/rule-interest", json={**VALID, "source": "check"})
    client.post("/api/track/rule-interest", json={**VALID, "source": "builder"})

    s = SessionLocal()
    try:
        assert {r.source for r in s.query(RuleInterestEvent).all()} == {"check", "builder"}
    finally:
        s.close()

    body = client.get("/api/admin/rule-interest/summary").json()
    assert {d["value"]: d["count"] for d in body["by_source"]} == {"check": 1, "builder": 1}


def test_by_day_fills_empty_days_with_zero(client):
    """일자별 추이는 요청한 기간 전체를 채운다.

    ★이벤트가 없는 날을 빼면 그래프가 실제보다 촘촘해 보여 추세를 오독한다★
    없었던 날은 0 으로 정직하게 표시해야 한다.
    """
    client.post("/api/track/rule-interest", json={**VALID, "source": "check"})

    body = client.get("/api/admin/rule-interest/summary", params={"days": 7}).json()
    days = body["by_day"]
    assert len(days) == 7, "요청한 일수만큼 항목이 없다(빈 날이 빠졌다)"
    assert all(set(d) == {"date", "count", "check"} for d in days)
    assert sum(d["count"] for d in days) == 1
    assert sum(d["check"] for d in days) == 1
    dates = [d["date"] for d in days]
    assert dates == sorted(dates), "날짜가 시간순이 아니다"


def test_by_day_separates_check_from_total(client):
    """전체 건수와 '실제 확인까지 한' 건수를 날짜별로 구분해 준다."""
    client.post("/api/track/rule-interest", json={**VALID, "source": "builder"})
    client.post("/api/track/rule-interest", json={**VALID, "source": "check"})

    body = client.get("/api/admin/rule-interest/summary", params={"days": 3}).json()
    total = sum(d["count"] for d in body["by_day"])
    checks = sum(d["check"] for d in body["by_day"])
    assert total == 2 and checks == 1


def test_checked_context_is_whitelisted_and_optional(client, SessionLocal):
    """조건 확인 맥락(종목·기간)은 화이트리스트만 저장하고, 없으면 NULL 로 둔다.

    임의 문자열이 쌓이면 집계가 오염되고, 확인하지 않은 기록에 값을 채우면
    '확인했다'는 거짓이 된다(§178).
    """
    client.post("/api/track/rule-interest",
                json={**VALID, "source": "check", "market": "005930", "days": 180})
    client.post("/api/track/rule-interest",
                json={**VALID, "source": "check", "market": "해킹", "days": 7})
    client.post("/api/track/rule-interest", json={**VALID, "source": "builder"})

    s = SessionLocal()
    try:
        rows = s.query(RuleInterestEvent).order_by(RuleInterestEvent.id).all()
        assert (rows[0].checked_market, rows[0].checked_days) == ("005930", 180)
        assert (rows[1].checked_market, rows[1].checked_days) == (None, None), "화이트리스트 밖이 저장됨"
        assert (rows[2].checked_market, rows[2].checked_days) == (None, None), "확인 안 했는데 값이 채워짐"
    finally:
        s.close()


def test_summary_reports_checked_markets_only(client):
    """집계는 실제로 확인한 기록만 센다(확인 안 한 건은 빠진다)."""
    client.post("/api/track/rule-interest",
                json={**VALID, "source": "check", "market": "KRW-BTC", "days": 90})
    client.post("/api/track/rule-interest",
                json={**VALID, "source": "check", "market": "KRW-BTC", "days": 365})
    client.post("/api/track/rule-interest", json={**VALID, "source": "builder"})

    body = client.get("/api/admin/rule-interest/summary").json()
    assert {d["value"]: d["count"] for d in body["by_checked_market"]} == {"KRW-BTC": 2}
    assert body["total"] == 3


# ── 전 종목 확인 기록 — 2026-08 추가 ────────────────────────────────────────
# 랜딩이 국내주식 전 종목을 확인할 수 있게 열렸는데 집계 화이트리스트는 칩 13개
# 그대로여서, 검색으로 확인한 종목이 전부 조용히 버려지고 있었다.

def _last_row(SessionLocal):
    s = SessionLocal()
    try:
        return s.query(RuleInterestEvent).order_by(RuleInterestEvent.id.desc()).first()
    finally:
        s.close()


def test_records_kr_stock_outside_chip_whitelist(client, SessionLocal):
    r = client.post("/api/track/rule-interest", json={
        "asset": "stock", "entry": "golden", "exec": "split", "risk": "both",
        "source": "check", "market": "042660", "days": 90,
    })
    assert r.status_code == 200
    assert _last_row(SessionLocal).checked_market == "042660", "검색으로 확인한 종목이 버려지면 안 된다"


def test_rejects_arbitrary_market_string(client, SessionLocal):
    """열되 아무 문자열이나 쌓이게 두지는 않는다."""
    client.post("/api/track/rule-interest", json={
        "asset": "stock", "entry": "golden", "exec": "split", "risk": "both",
        "source": "check", "market": "<script>alert(1)</script>", "days": 90,
    })
    assert _last_row(SessionLocal).checked_market is None


def test_scan_source_is_recorded(client, SessionLocal):
    client.post("/api/track/rule-interest", json={
        "asset": "coin", "entry": "macd", "exec": "once", "risk": "stop",
        "source": "scan", "market": "KRW-BTC", "days": 180,
    })
    assert _last_row(SessionLocal).source == "scan"


def test_summary_attaches_market_names(client, monkeypatch):
    """★어드민에서 코드만 보이면 무슨 종목인지 알 수 없다★ 이름을 붙이되 모르면 None."""
    monkeypatch.setattr("app.services.kr_stock_search.resolve_name",
                        lambda code: "한화오션" if code == "042660" else None)
    client.post("/api/track/rule-interest", json={
        "asset": "stock", "entry": "golden", "exec": "split", "risk": "both",
        "source": "check", "market": "042660", "days": 90})
    client.post("/api/track/rule-interest", json={
        "asset": "coin", "entry": "rsi", "exec": "once", "risk": "stop",
        "source": "check", "market": "KRW-BTC", "days": 90})
    body = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
    got = {m["value"]: m.get("name") for m in body["by_checked_market"]}
    assert got.get("042660") == "한화오션"
    assert got.get("KRW-BTC") == "비트코인"


def test_summary_name_is_none_when_unknown(client, monkeypatch):
    """이름을 모르면 지어내지 않는다(§178)."""
    monkeypatch.setattr("app.services.kr_stock_search.resolve_name", lambda code: None)
    client.post("/api/track/rule-interest", json={
        "asset": "stock", "entry": "golden", "exec": "split", "risk": "both",
        "source": "check", "market": "999999", "days": 90})
    body = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
    got = {m["value"]: m.get("name") for m in body["by_checked_market"]}
    assert "999999" in got and got["999999"] is None


# ── 조건 강도 — 2026-08 추가 ────────────────────────────────────────────────
# 랜딩에 강도(느슨/기본/엄격)를 넣으면서 집계에 안 넘기면, 방문자가 조건을 얼마나
# 조여 보는지 알 수 없다. 선택지를 넓혔으면 받는 쪽도 같이 넓혀야 한다.

def test_strict_is_recorded(client, SessionLocal):
    for lv in ("loose", "base", "tight"):
        client.post("/api/track/rule-interest", json={
            "asset": "coin", "entry": "volatility", "exec": "once", "risk": "stop",
            "source": "check", "market": "KRW-BTC", "days": 90, "strict": lv})
    s = SessionLocal()
    try:
        got = [r.checked_strict for r in s.query(RuleInterestEvent).order_by(RuleInterestEvent.id).all()][-3:]
    finally:
        s.close()
    assert got == ["loose", "base", "tight"]


def test_unknown_strict_is_dropped_not_stored(client, SessionLocal):
    client.post("/api/track/rule-interest", json={
        "asset": "coin", "entry": "volatility", "exec": "once", "risk": "stop",
        "source": "check", "market": "KRW-BTC", "days": 90, "strict": "extreme"})
    assert _last_row(SessionLocal).checked_strict is None


def test_missing_strict_stays_null(client, SessionLocal):
    """강도를 안 보낸 예전 클라이언트도 그대로 동작해야 한다(값을 지어내지 않는다)."""
    client.post("/api/track/rule-interest", json={
        "asset": "coin", "entry": "volatility", "exec": "once", "risk": "stop",
        "source": "builder"})
    assert _last_row(SessionLocal).checked_strict is None


def test_summary_groups_by_strict(client):
    for lv, n in (("tight", 3), ("loose", 1)):
        for _ in range(n):
            client.post("/api/track/rule-interest", json={
                "asset": "coin", "entry": "macd", "exec": "once", "risk": "stop",
                "source": "check", "market": "KRW-BTC", "days": 90, "strict": lv})
    body = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
    got = {r["value"]: r["count"] for r in body["by_checked_strict"]}
    assert got.get("tight") == 3 and got.get("loose") == 1


# ── 확인 종목 × 조건 조합 — 2026-08 추가 ────────────────────────────────────
# '삼성전자를 많이 봤다' 와 '골든크로스를 많이 봤다' 를 각각 알아도, 삼성전자에 무슨
# 조건을 걸어 봤는지는 알 수 없다. 상담·기획에 쓰이는 건 그 조합이다.

def test_summary_groups_market_and_entry(client, monkeypatch):
    monkeypatch.setattr("app.services.kr_stock_search.resolve_name",
                        lambda code: "한화오션" if code == "042660" else None)
    for _ in range(3):
        client.post("/api/track/rule-interest", json={
            "asset": "stock", "entry": "golden", "exec": "split", "risk": "both",
            "source": "check", "market": "042660", "days": 90})
    client.post("/api/track/rule-interest", json={
        "asset": "stock", "entry": "macd", "exec": "split", "risk": "both",
        "source": "check", "market": "042660", "days": 90})
    client.post("/api/track/rule-interest", json={
        "asset": "coin", "entry": "golden", "exec": "once", "risk": "stop",
        "source": "check", "market": "KRW-BTC", "days": 90})

    body = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
    rows = body["top_checked_combos"]
    top = rows[0]
    assert (top["market"], top["entry"], top["count"]) == ("042660", "golden", 3)
    assert top["name"] == "한화오션"          # 코드만 보이면 어드민에서 알 수 없다
    got = {(r["market"], r["entry"]): r["count"] for r in rows}
    assert got[("042660", "macd")] == 1
    assert got[("KRW-BTC", "golden")] == 1


def test_summary_combo_excludes_events_without_market(client):
    """확인하지 않고 규칙만 만든 사람은 이 표에 들어가면 안 된다(조합이 없다)."""
    client.post("/api/track/rule-interest", json={
        "asset": "stock", "entry": "rsi", "exec": "split", "risk": "both",
        "source": "builder"})
    body = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
    assert all(r["market"] for r in body["top_checked_combos"])


def test_summary_combo_empty_is_honest(client):
    """수집된 게 없으면 빈 목록 — 지어내지 않는다."""
    body = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
    assert body["top_checked_combos"] == []


# ── 해외주식 전 종목 개방 — 2026-08 추가 ────────────────────────────────────
# 랜딩을 해외 전 종목으로 열면서 집계를 안 열면, 같은 실수를 네 번째로 하는 것이다.

def test_records_us_symbol_outside_chip_whitelist(client, SessionLocal):
    client.post("/api/track/rule-interest", json={
        "asset": "stock", "entry": "golden", "exec": "split", "risk": "both",
        "source": "check", "market": "AMZN", "days": 90})
    assert _last_row(SessionLocal).checked_market == "AMZN"


def test_rejects_lowercase_or_long_symbol(client, SessionLocal):
    """대문자 1~5자만 심볼로 본다 — 임의 문자열이 쌓이지 않게."""
    for bad in ("amzn", "TOOLONGSYM", "AB-CD"):
        client.post("/api/track/rule-interest", json={
            "asset": "stock", "entry": "golden", "exec": "split", "risk": "both",
            "source": "check", "market": bad, "days": 90})
        assert _last_row(SessionLocal).checked_market is None, bad


def test_summary_resolves_us_name(client, monkeypatch):
    monkeypatch.setattr("app.services.us_stock_search.search",
                        lambda q, limit: {"items": [{"code": "AMZN", "name": "Amazon.com Inc",
                                                     "market": "NAS"}], "available": True})
    client.post("/api/track/rule-interest", json={
        "asset": "stock", "entry": "golden", "exec": "split", "risk": "both",
        "source": "check", "market": "AMZN", "days": 90})
    body = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
    got = {m["value"]: m.get("name") for m in body["by_checked_market"]}
    assert got.get("AMZN") == "Amazon.com Inc"


# ══════════════════════════════════════════════════════════════════════════════
# 봉 단위(일봉/주봉) — 랜딩이 주봉 확인을 열면서 함께 넓혔다 (2026-08-25)
#
#   같은 규칙도 일봉과 주봉은 성격이 완전히 다르다. 어느 쪽으로 보고 갔는지를 모으지
#   않으면, 어느 조건이 인기 있었는지는 알아도 '어떻게 보고 있었는지' 는 알 수 없다.
# ══════════════════════════════════════════════════════════════════════════════

class TestCheckedBar:
    def test_week_is_stored(self, client):
        from app.api.routes.rule_interest import ALLOWED_CHECK_BAR
        assert ALLOWED_CHECK_BAR == {"day", "week", "month"}
        r = client.post("/api/track/rule-interest", json={
            "asset": "stock", "entry": "golden", "exec": "split", "risk": "both",
            "source": "check", "market": "005930", "days": 365, "strict": "base",
            "bar": "week",
        })
        assert r.status_code == 200
        rows = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
        got = {x["value"]: x["count"] for x in rows["by_checked_bar"]}
        assert got.get("week") == 1

    def test_unknown_bar_is_dropped_not_rejected(self, client):
        """랜딩에 없는 봉 단위가 오면 그 칸만 버린다 — 수집 자체를 막지 않는다."""
        r = client.post("/api/track/rule-interest", json={
            "asset": "coin", "entry": "rsi", "exec": "once", "risk": "stop",
            "source": "check", "bar": "hourly",
        })
        assert r.status_code == 200
        rows = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
        assert all(x["value"] != "hourly" for x in rows["by_checked_bar"])
        assert rows["total"] >= 1          # 이벤트 자체는 저장됐다

    def test_no_bar_means_null(self):
        """봉 단위를 안 보냈으면 NULL — 기본값을 지어내지 않는다(§178)."""
        from app.models.rule_interest import RuleInterestEvent
        assert RuleInterestEvent.__table__.c.checked_bar.nullable is True


# ══════════════════════════════════════════════════════════════════════════════
# 기준값 직접 조정 — 프리셋 3단계 밖 (2026-08-25)
#
#   랜딩이 RSI 기준선·이평 조합 같은 숫자를 직접 조정할 수 있게 되면서 함께 넓혔다.
#   ★숫자 자체는 받지 않는다★ 계산은 브라우저 안에서 끝나고, 여기엔 '직접 조정했다' 는
#   사실만 남는다. 'base' 로 뭉뚱그리면 "기본값을 쓰는 사람이 많다" 는 잘못된 그림이 된다.
# ══════════════════════════════════════════════════════════════════════════════

class TestCheckedStrictCustom:
    def test_custom_is_accepted(self, client):
        from app.api.routes.rule_interest import ALLOWED_CHECK_STRICT
        assert "custom" in ALLOWED_CHECK_STRICT
        r = client.post("/api/track/rule-interest", json={
            "asset": "stock", "entry": "rsi", "exec": "split", "risk": "both",
            "source": "check", "market": "005930", "days": 90,
            "strict": "custom", "bar": "day",
        })
        assert r.status_code == 200
        rows = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
        got = {x["value"]: x["count"] for x in rows["by_checked_strict"]}
        assert got.get("custom") == 1

    def test_preset_levels_still_work(self, client):
        """기존 세 단계가 그대로 살아 있어야 한다 — 넓힌 것이지 바꾼 게 아니다."""
        for lv in ("loose", "base", "tight"):
            r = client.post("/api/track/rule-interest", json={
                "asset": "coin", "entry": "macd", "exec": "once", "risk": "stop",
                "source": "check", "strict": lv,
            })
            assert r.status_code == 200
        rows = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
        got = {x["value"]: x["count"] for x in rows["by_checked_strict"]}
        assert got.get("loose") == 1 and got.get("base") == 1 and got.get("tight") == 1

    def test_trial_accepts_custom_strict(self):
        """무료체험 상담 맥락에도 같은 값이 통과해야 한다(랜딩 CTA 가 st=custom 을 보낸다)."""
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                   rule_entry="rsi", rule_strict="custom")
        assert _json.loads(build_rule_context(req))["strict"] == "custom"


class TestCheckedBarMonth:
    """월봉 — 주봉과 같은 자리에서 함께 넓혔다 (2026-08-25)."""

    def test_month_is_stored(self, client):
        r = client.post("/api/track/rule-interest", json={
            "asset": "stock", "entry": "bollinger", "exec": "split", "risk": "both",
            "source": "check", "market": "005930", "days": 365, "bar": "month",
        })
        assert r.status_code == 200
        rows = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
        got = {x["value"]: x["count"] for x in rows["by_checked_bar"]}
        assert got.get("month") == 1

    def test_trial_accepts_month(self):
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                   rule_entry="golden", rule_bar="month")
        assert _json.loads(build_rule_context(req))["bar"] == "month"


class TestExecGap:
    """분할 매수 간격 — 랜딩이 "3회 분할" 만 보여 주고 간격은 안 밝히던 것을 열면서 함께 모은다.

    ★분할은 '초' 단위 시간 분할이다★ 기본 30초, 백엔드 상한 3600초. 며칠에 걸쳐 나누는
    방식으로 읽히면 완전히 다른 규칙이 된다.
    """

    def test_gap_is_stored(self, client):
        from app.api.routes.rule_interest import ALLOWED_EXEC_GAP
        assert ALLOWED_EXEC_GAP == {30, 300, 1800, 3600}
        r = client.post("/api/track/rule-interest", json={
            "asset": "stock", "entry": "rsi", "exec": "split", "risk": "both",
            "source": "builder", "gap": 1800,
        })
        assert r.status_code == 200
        rows = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
        got = {x["value"]: x["count"] for x in rows["by_exec_gap"]}
        assert got.get("1800") == 1

    def test_unknown_gap_is_dropped_not_rejected(self, client):
        """랜딩에 없는 값(예: 7초)은 그 칸만 버린다 — 수집 자체를 막지 않는다."""
        r = client.post("/api/track/rule-interest", json={
            "asset": "coin", "entry": "macd", "exec": "split5", "risk": "stop",
            "source": "builder", "gap": 7,
        })
        assert r.status_code == 200
        rows = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
        assert all(x["value"] != "7" for x in rows["by_exec_gap"])
        assert rows["total"] >= 1

    def test_trial_context_accepts_gap(self):
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                   rule_exec="split", rule_gap=300)
        assert _json.loads(build_rule_context(req))["gap"] == 300

    def test_trial_context_drops_unknown_gap(self):
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                   rule_exec="split", rule_gap=7)
        assert "gap" not in _json.loads(build_rule_context(req))


def test_gap_choices_are_within_backend_limit():
    """★랜딩 선택지가 백엔드 상한을 넘으면 안 된다★ 상한은 3600초(scheduled_strategy)."""
    from app.api.routes.rule_interest import ALLOWED_EXEC_GAP
    assert max(ALLOWED_EXEC_GAP) <= 3600
    assert min(ALLOWED_EXEC_GAP) >= 0


class TestTargetPct:
    """목표·손절 — 랜딩이 '목표·손절' 이라고만 하고 숫자를 안 밝히던 것을 열면서 함께 모은다.

    ★목표만 받고 손절은 짝으로 정한다★ 둘을 따로 받으면 화면에 없던 조합(+2%/-5% 같은)이
    들어와 상담 자료가 사실과 어긋난다.
    """

    def test_target_is_stored(self, client):
        from app.api.routes.rule_interest import ALLOWED_TARGET_PCT
        assert ALLOWED_TARGET_PCT == {2.0, 3.0, 5.0, 10.0}
        r = client.post("/api/track/rule-interest", json={
            "asset": "stock", "entry": "rsi", "exec": "split", "risk": "both",
            "source": "builder", "tp": 5,
        })
        assert r.status_code == 200
        rows = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
        got = {x["value"]: x["count"] for x in rows["by_target_pct"]}
        assert got.get("5.0") == 1

    def test_unknown_target_is_dropped(self, client):
        r = client.post("/api/track/rule-interest", json={
            "asset": "coin", "entry": "macd", "exec": "once", "risk": "target",
            "source": "builder", "tp": 7,
        })
        assert r.status_code == 200
        rows = client.get("/api/admin/rule-interest/summary", params={"days": 30}).json()
        assert all(x["value"] != "7.0" for x in rows["by_target_pct"])
        assert rows["total"] >= 1

    def test_trial_pairs_stop_with_target(self):
        """손절은 목표에 딸려 정해진다 — 화면에 없던 조합이 생기지 않는다."""
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context, _RULE_TP_PAIR
        assert _RULE_TP_PAIR == {2.0: 1.5, 3.0: 2.0, 5.0: 3.0, 10.0: 5.0}
        for tp, sl in _RULE_TP_PAIR.items():
            req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c",
                                       broker="d", rule_risk="both", rule_tp=tp)
            ctx = _json.loads(build_rule_context(req))
            assert ctx["tp"] == tp and ctx["sl"] == sl

    def test_trial_drops_unknown_target(self):
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c",
                                   broker="d", rule_risk="both", rule_tp=7)
        ctx = _json.loads(build_rule_context(req))
        assert "tp" not in ctx and "sl" not in ctx


def test_landing_defaults_match_backend_defaults():
    """★랜딩이 '기본값' 이라고 적은 숫자는 백엔드 기본값이어야 한다★

    용어 설명에 "기본값은 목표 +2%, 손절 -1.5%" 라고 적었다. 예약매매 스키마의 기본값이
    바뀌면 그 문장이 거짓이 된다 — 여기서 잡는다.
    """
    import inspect
    from app.api.routes import scheduled_strategy as ss
    src = inspect.getsource(ss)
    assert "take_profit_pct: float = 2.0" in src
    assert "stop_loss_pct: float = 1.5" in src


class TestSplitCount:
    """분할 **횟수** — 랜딩이 칩 세 개(1·3·5)만 주던 것을 1~20 으로 열면서 함께 잇는다.

    ★범위는 지어낸 것이 아니다★ 예약매매가 실제로 받는 범위
    (`scheduled_strategy.ScheduledStrategyCreate.split_buy_count`: ge=1, le=20)와 같아야 한다.
    랜딩이 더 넓게 고르게 하면 신청서에 프로그램이 못 돌리는 설정이 담긴다.
    """

    def test_range_matches_scheduled_strategy_schema(self):
        """랜딩·신청서가 쓰는 범위가 예약매매 스키마와 어긋나면 여기서 잡는다."""
        from app.api.routes.trial import _RULE_SPLITS_MIN, _RULE_SPLITS_MAX
        from app.api.routes.scheduled_strategy import ScheduledStrategyCreate

        f = ScheduledStrategyCreate.model_fields["split_buy_count"]
        meta = {type(m).__name__: m for m in f.metadata}
        assert meta["Ge"].ge == _RULE_SPLITS_MIN
        assert meta["Le"].le == _RULE_SPLITS_MAX

    def test_splits_is_stored(self):
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                   rule_exec="split", rule_splits=7)
        assert _json.loads(build_rule_context(req))["splits"] == 7

    def test_out_of_range_splits_is_dropped_not_rejected(self):
        """범위 밖(0·21)은 그 칸만 버린다 — 신청 자체를 막지 않는다."""
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        for bad in (0, 21, -3, 999):
            req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                       rule_entry="rsi", rule_splits=bad)
            ctx = _json.loads(build_rule_context(req))
            assert "splits" not in ctx, f"{bad} 가 통과했다"
            assert ctx["entry"] == "rsi"        # 나머지는 그대로 담긴다

    def test_boundaries_pass(self):
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        for n in (1, 20):
            req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                       rule_splits=n)
            assert _json.loads(build_rule_context(req))["splits"] == n

    def test_splits_does_not_disturb_exec(self):
        """exec 는 그대로 남는다 — 옛 공유 링크·기존 상담 화면이 계속 동작해야 한다."""
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                   rule_exec="split5", rule_splits=12)
        ctx = _json.loads(build_rule_context(req))
        assert ctx["exec"] == "split5" and ctx["splits"] == 12


class TestTrailingContext:
    """추적 손절 — 랜딩이 '앱에서 설정' 이라고만 하고 아무 숫자도 못 고르게 하던 것을 연다.

    ★둘은 짝으로만 의미가 있다★ 엔진은 발동·거리가 **둘 다** 있어야 트레일링을 켠다
    (`_check_exit_condition`: ``if strategy.trailing_arm_pct and strategy.trailing_distance_pct``).
    한쪽만 담으면 상담 자료에 켜지지도 않을 설정이 남는다.
    """

    def test_pair_is_stored(self):
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                   rule_risk="trailing", rule_tr_arm=1.0, rule_tr_dist=0.5)
        ctx = _json.loads(build_rule_context(req))
        assert ctx["tr_arm"] == 1.0 and ctx["tr_dist"] == 0.5

    def test_half_pair_is_dropped(self):
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        for arm, dist in ((1.0, None), (None, 0.5)):
            req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                       rule_entry="rsi", rule_tr_arm=arm, rule_tr_dist=dist)
            ctx = _json.loads(build_rule_context(req))
            assert "tr_arm" not in ctx and "tr_dist" not in ctx
            assert ctx["entry"] == "rsi"

    def test_values_outside_landing_chips_are_dropped(self):
        """화면에 없던 조합(예: 발동 7%)은 그 칸만 버린다 — 신청은 통과시킨다."""
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                   rule_entry="macd", rule_tr_arm=7.0, rule_tr_dist=0.5)
        ctx = _json.loads(build_rule_context(req))
        assert "tr_arm" not in ctx and ctx["entry"] == "macd"

    def test_trailing_does_not_remove_target_and_stop(self):
        """★랜딩이 감추던 사실★ 트레일링을 골라도 목표·손절은 그대로 담긴다."""
        import json as _json
        from app.api.routes.trial import TrialRegisterRequest, build_rule_context
        req = TrialRegisterRequest(full_name="a", investment_amount="b", phone="c", broker="d",
                                   rule_risk="trailing", rule_tp=3.0,
                                   rule_tr_arm=2.0, rule_tr_dist=1.0)
        ctx = _json.loads(build_rule_context(req))
        assert ctx["risk"] == "trailing"
        assert ctx["tp"] == 3.0 and ctx["sl"] == 2.0      # 목표·손절은 살아 있다
        assert ctx["tr_arm"] == 2.0 and ctx["tr_dist"] == 1.0
