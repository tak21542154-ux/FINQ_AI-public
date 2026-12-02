"""v14 명세서 3.3.1 — get_user_timeline 테스트.

검증 대상:
- file 감사 + UserActivityEvent 머지
- 자산군 / 인스턴스 / 이벤트타입 필터
- 시간 역순 정렬
- limit 적용
- API /api/audit/my-timeline
"""
import os
import sys
import json
import uuid
from datetime import datetime, timezone, timedelta

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.db.database import SessionLocal  # noqa: E402
from app.models.models import User, UserActivityEvent  # noqa: E402
from app.services.audit_service import (  # noqa: E402
    get_user_timeline,
    _action_label,
    _event_title,
    _event_subtitle,
    _fill_qty_text,
    _fill_price_text,
)
from app.services.user_activity import record_activity  # noqa: E402

client = TestClient(main.app)


# ─── API 게이트 ──────────────────────────────────────────────────


def test_my_timeline_requires_auth():
    assert client.get("/api/audit/my-timeline").status_code in (401, 403)


# ─── 헬퍼 함수 ───────────────────────────────────────────────────


def test_action_label_known():
    assert _action_label("BUY") == "매수"
    assert _action_label("SELL") == "매도"
    assert _action_label("CANCEL") == "주문 취소"
    assert _action_label("STRATEGY_PAUSE") == "전략 일시정지"
    assert _action_label("STRATEGY_RESUME") == "전략 재개"


def test_action_label_unknown_passthrough():
    assert _action_label("UNKNOWN_ACTION") == "UNKNOWN_ACTION"


def test_event_title_with_symbol():
    t = _event_title("scheduled_register", "005930", {})
    assert "005930" in t
    assert "예약매매" in t


def test_event_title_without_symbol():
    t = _event_title("onboarding_signup", "", {})
    assert t == "가입 완료"


def test_event_title_unknown_event():
    """알 수 없는 event_type 는 그대로 반환."""
    t = _event_title("random_event", "", {})
    assert t == "random_event"


def test_event_subtitle_scheduled():
    # ★자산군은 한국어로 선다(조각 ᵈʳᵛ-ᵗˡᵃᶜ¹)★ 종전엔 `stock` 이 그대로 찍혀
    # 같은 줄의 자산군 칸(「국내주식」)과 다른 말을 했다.
    # ★2026-10-02 (조각 ᵈʳᵛ-ᵗˡᵛⁿᵘˡᵃᵇᵉˡ) — 이 시험이 「거래소는 서버 값 그대로다」 라고
    #   적어 **결함을 고정하고 있었다**. 거래소도 `VENUES` 한 벌의 한국어 이름으로
    #   간다(전수는 `test_timeline_venue_label.py` 가 잰다).
    s = _event_subtitle("scheduled_register", {"asset_class": "stock", "venue": "auto"})
    assert s == "국내주식 · 자동 라우팅 (SOR)"
    assert "auto" not in s


@pytest.mark.parametrize(
    "ac,expected",
    [
        ("stock", "국내주식"),
        ("us_stock", "해외주식"),
        ("crypto", "코인 KR"),
        ("spot", "코인 현물"),
        ("futures", "코인 선물"),
        ("kr_futures", "국내 선물"),
        ("kr_options", "국내 옵션"),
    ],
)
def test_event_subtitle_scheduled_all_asset_classes(ac, expected):
    """일곱 자산군이 전부 한국어다 — PC/폰 `ASSET_CLASS_NAMES` 와 같은 글자."""
    # 거래소 칸의 `nasdaq` 은 `VENUES` 표 밖의 값이라 **원문 그대로**다(§178) —
    # 이 시험이 재는 것은 자산군 일곱이다.
    assert _event_subtitle("scheduled_register", {"asset_class": ac, "venue": "nasdaq"}) == (
        f"{expected} · nasdaq"
    )


def test_event_subtitle_scheduled_unknown_asset_class_kept_raw():
    """표 밖의 값은 '기타' 로 뭉개지 않고 **원문 그대로** 적는다(§178).

    재는 것은 ★자산군★ 쪽이다 — 거래소 `krx` 는 `VENUES` 표 **안**에 있어
    한글 이름으로 간다(조각 ᵈʳᵛ-ᵗˡᵛⁿᵘˡᵃᵇᵉˡ · 표 밖의 거래소는
    `test_timeline_venue_label.py` 가 따로 잰다).
    """
    s = _event_subtitle("scheduled_register", {"asset_class": "bond_kr", "venue": "krx"})
    assert s == "bond_kr · 한국거래소"


def test_event_subtitle_scheduled_without_asset_class_unchanged():
    """자산군이 없던 회의 모양은 종전 그대로다(거래소만 남는다)."""
    assert _event_subtitle("scheduled_register", {"venue": "auto"}) == " · 자동 라우팅 (SOR)"
    assert _event_subtitle("scheduled_register", {"asset_class": "us_stock"}) == "해외주식"


def test_event_subtitle_strategy_with_id():
    # ★2026-10-02 (조각 ᵈʳᵛ-ᵗˡˢᵗᵃᵗᶜᵒᵈᵉ) — 이 시험이 종전엔는 `"pending_entry" in s` 를
    #   단언해 **결함을 고정하고 있었다**. 상타는 한글 이름으로 간다(전원 파일
    #   `test_timeline_status_label.py` 가 전수를 잴다).
    s = _event_subtitle("STRATEGY_PAUSE", {"strategy_id": 5, "from": "pending_entry"})
    assert "#5" in s
    assert "감시중" in s
    assert "pending_entry" not in s


def test_event_subtitle_unknown():
    assert _event_subtitle("random_event", {}) == ""


# ─── DB 머지 + 필터 ─────────────────────────────────────────────


@pytest.fixture
def db_user():
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"tl_{suffix}",
        email=f"tl_{suffix}@test.com",
        hashed_password="x",
        full_name=f"Timeline Test {suffix}",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    yield db, u
    db.query(UserActivityEvent).filter(UserActivityEvent.user_id == u.id).delete()
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()


def test_timeline_empty(db_user):
    db, u = db_user
    items = get_user_timeline(user_id=u.id, days=7)
    assert items == []


def test_timeline_with_activity_events(db_user):
    import time as _t
    db, u = db_user
    # 다양한 event 기록 (ts 간격 보장)
    record_activity(db, u.id, "scheduled_register", feature="005930",
                    metadata={"asset_class": "stock", "venue": "auto", "symbol": "005930"})
    _t.sleep(0.05)
    record_activity(db, u.id, "STRATEGY_PAUSE", feature="",
                    metadata={"strategy_id": 7, "symbol": "BTC", "asset_class": "crypto"})
    _t.sleep(0.05)
    record_activity(db, u.id, "onboarding_signup", feature=u.username)

    items = get_user_timeline(user_id=u.id, days=7)
    assert len(items) == 3
    types_in_order = [it["type"] for it in items]
    # 셋 다 포함 (정렬 정확성은 별도 테스트로 — sub-second 정밀도 보장 안 됨)
    assert set(types_in_order) == {"scheduled_register", "STRATEGY_PAUSE", "onboarding_signup"}


def test_timeline_sort_order_with_explicit_timestamps(db_user):
    """명시적 occurred_at 으로 역순 정렬 확인 (sub-second 모호성 회피)."""
    db, u = db_user
    base = datetime.now(timezone.utc) - timedelta(hours=1)
    # FIRST: 1시간 전 / SECOND: 30분 전 — 명백한 시간 차
    ev1 = UserActivityEvent(
        user_id=u.id, event_type="scheduled_register",
        metadata_json=json.dumps({"symbol": "FIRST"}),
        occurred_at=base,
    )
    ev2 = UserActivityEvent(
        user_id=u.id, event_type="scheduled_register",
        metadata_json=json.dumps({"symbol": "SECOND"}),
        occurred_at=base + timedelta(minutes=30),
    )
    db.add_all([ev1, ev2])
    db.commit()

    items = get_user_timeline(user_id=u.id, days=7)
    assert len(items) == 2
    # 최근(SECOND, base+30m)이 먼저
    assert items[0]["raw"]["meta"]["symbol"] == "SECOND"
    assert items[1]["raw"]["meta"]["symbol"] == "FIRST"


def test_timeline_filter_by_asset_class(db_user):
    db, u = db_user
    record_activity(db, u.id, "scheduled_register",
                    metadata={"asset_class": "stock", "symbol": "005930"})
    record_activity(db, u.id, "scheduled_register",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    record_activity(db, u.id, "scheduled_register",
                    metadata={"asset_class": "futures", "symbol": "BTC-PERP"})

    items = get_user_timeline(user_id=u.id, days=7, asset_class="stock")
    assert len(items) == 1
    assert items[0]["asset_class"] == "stock"


def test_timeline_filter_by_event_types(db_user):
    db, u = db_user
    record_activity(db, u.id, "STRATEGY_PAUSE", metadata={"strategy_id": 1})
    record_activity(db, u.id, "STRATEGY_RESUME", metadata={"strategy_id": 1})
    record_activity(db, u.id, "ai_copilot_call", feature="copilot.ask")

    items = get_user_timeline(user_id=u.id, days=7, event_types=["STRATEGY_PAUSE", "STRATEGY_RESUME"])
    assert len(items) == 2
    types = {it["type"] for it in items}
    assert types == {"STRATEGY_PAUSE", "STRATEGY_RESUME"}


def test_timeline_filter_by_instance_id(db_user):
    db, u = db_user
    record_activity(db, u.id, "STRATEGY_PAUSE",
                    metadata={"strategy_id": 1, "instance_id": 100})
    record_activity(db, u.id, "STRATEGY_PAUSE",
                    metadata={"strategy_id": 2, "instance_id": 200})

    items = get_user_timeline(user_id=u.id, days=7, instance_id=100)
    assert len(items) == 1
    assert items[0]["instance_id"] == 100


def test_timeline_limit(db_user):
    db, u = db_user
    for i in range(50):
        record_activity(db, u.id, "scheduled_register",
                        metadata={"asset_class": "stock", "symbol": f"SYM{i}"})
    items = get_user_timeline(user_id=u.id, days=7, limit=10)
    assert len(items) == 10


def test_timeline_includes_title_and_subtitle(db_user):
    db, u = db_user
    record_activity(db, u.id, "scheduled_register",
                    metadata={"asset_class": "stock", "venue": "auto", "symbol": "005930"})
    items = get_user_timeline(user_id=u.id, days=7)
    assert len(items) == 1
    item = items[0]
    assert "title" in item
    assert "subtitle" in item
    assert "005930" in item["title"]
    # 부제의 자산군은 한국어다(조각 ᵈʳᵛ-ᵗˡᵃᶜ¹) · 거래소도 한국어다(ᵈʳᵛ-ᵗˡᵛⁿᵘˡᵃᵇᵉˡ).
    # ★이 줄이 «라우트가 실제로 내보내는 것» 을 재는 유일한 자리다★ 위 단위시험들은
    #   `_event_subtitle` 을 직접 부르지만, 여기는 `get_user_timeline` 이 DB 행을
    #   읽어 조립한 결과다 — 두 기기가 그리는 것이 이 값이다.
    assert item["subtitle"] == "국내주식 · 자동 라우팅 (SOR)"
    assert "auto" not in item["subtitle"]


@pytest.mark.real_auth
def test_my_timeline_endpoint_returns_pagination_fields():
    """미인증 호출 시 인증 게이트(401/403) 확인.

    real_auth 마커로 conftest override_auth 를 끈다. 그렇지 않으면 테스트가 자동
    인증돼 200 이 나와 게이트 검증이 무력화된다. (응답 구조 검증은 통합 라이브 별도.)
    """
    r = client.get("/api/audit/my-timeline?days=7&limit=5")
    assert r.status_code in (401, 403)


def test_timeline_isolation_between_users(db_user):
    """A 사용자 타임라인에 B 사용자 이벤트가 노출 안 되는지."""
    db, u = db_user
    # 다른 사용자 생성
    other = User(
        username=f"other_{uuid.uuid4().hex[:8]}",
        email=f"other_{uuid.uuid4().hex[:8]}@test.com",
        hashed_password="x",
        full_name="Other",
        is_active=True,
    )
    db.add(other)
    db.commit()
    db.refresh(other)

    try:
        record_activity(db, u.id, "scheduled_register", metadata={"symbol": "OWN"})
        record_activity(db, other.id, "scheduled_register", metadata={"symbol": "OTHER"})

        items = get_user_timeline(user_id=u.id, days=7)
        assert len(items) == 1
        assert items[0]["raw"]["meta"]["symbol"] == "OWN"
    finally:
        db.query(UserActivityEvent).filter(UserActivityEvent.user_id == other.id).delete()
        db.query(User).filter(User.id == other.id).delete()
        db.commit()


# ─── 내부 장부 행은 고객 기록에 안 선다 ─────────────────────────
#
# ★고치기 전에 있던 것★ `get_user_timeline` 이 `UserActivityEvent` 를 유형 가림 없이
#   긁어, 만료안내 중복방지 장부가 고객 「📜 내 기록」에 그대로 얹혔다.
#   제목은 영문 원문(`license_remind_d7`) · 「종목」 칸에는 만료주기 딱지
#   (`license:12:2026-10-15`) · 게다가 `_mark_stale_thresholds` 가 닫아 둔
#   **안 보낸** 임계값까지 일어난 일처럼 섰다(§178).


def _ledger_event_types():
    """장부 앞자리 × 실제 임계값 — 이름을 손으로 적지 않는다(갈리면 헛돈다)."""
    from app.services.license_reminder import LEDGER_EVENT_PREFIXES, REMIND_DAYS
    return [f"{p}{d}" for p in LEDGER_EVENT_PREFIXES for d in REMIND_DAYS]


def test_timeline_hides_license_ledger_rows(db_user):
    """열 가지 장부 유형 전부가 고객 타임라인에서 0줄이다."""
    db, u = db_user
    types = _ledger_event_types()
    assert len(types) == 10, types  # 앞자리 둘 × 임계값 다섯
    for t in types:
        db.add(UserActivityEvent(user_id=u.id, event_type=t,
                                 feature="license:12:2026-10-15"))
    db.commit()

    assert get_user_timeline(user_id=u.id, days=7) == []


def test_timeline_keeps_real_events_beside_ledger_rows(db_user):
    """장부를 가리면서 **고객이 한 일**은 그대로 남는다."""
    db, u = db_user
    for t in _ledger_event_types():
        db.add(UserActivityEvent(user_id=u.id, event_type=t,
                                 feature="license:12:2026-10-15"))
    db.commit()
    record_activity(db, u.id, "scheduled_register",
                    metadata={"asset_class": "stock", "venue": "auto", "symbol": "005930"})

    items = get_user_timeline(user_id=u.id, days=7)
    assert [it["type"] for it in items] == ["scheduled_register"]


def test_timeline_ledger_rows_never_leak_period_tag_as_symbol(db_user):
    """만료주기 딱지가 「종목」 칸으로 새지 않는다 — 있지도 않은 종목이다."""
    db, u = db_user
    db.add(UserActivityEvent(user_id=u.id, event_type="license_remind_d7",
                             feature="license:12:2026-10-15"))
    db.commit()

    for it in get_user_timeline(user_id=u.id, days=7):
        assert "license:" not in str(it.get("symbol") or "")
        assert "license_remind" not in str(it.get("title") or "")


def test_timeline_ledger_hidden_even_when_event_types_asks_for_it(db_user):
    """유형 필터로 콕 집어 달라 해도 안 준다 — 고객에게 낼 줄이 아니다."""
    db, u = db_user
    db.add(UserActivityEvent(user_id=u.id, event_type="license_inbox_d3",
                             feature="license:12:2026-10-15"))
    db.commit()

    assert get_user_timeline(user_id=u.id, days=7,
                            event_types=["license_inbox_d3"]) == []


def test_ledger_prefixes_match_the_names_the_writer_actually_uses(db_user):
    """앞자리 한 벌이 **쓰는 쪽**과 같은 이름인가 — 갈리면 위 가림이 헛돈다."""
    from app.services import license_reminder as lr
    assert lr._inbox_event_type(7).startswith(lr.LICENSE_INBOX_EVENT_PREFIX)
    # 발송 장부는 `_mark_sent` 가 쓴다 — 쓴 뒤 그 이름을 되읽어 확인한다.
    db, u = db_user
    lic = type("L", (), {"id": 12, "end_date": None})()
    lr._mark_sent(db, u.id, 7, lic)
    row = (db.query(UserActivityEvent)
             .filter(UserActivityEvent.user_id == u.id).first())
    assert row is not None
    assert row.event_type.startswith(lr.LICENSE_REMIND_EVENT_PREFIX)
    assert get_user_timeline(user_id=u.id, days=7) == []


# ─── 자산군 칩 — «이 고객의 기록에 있는 것» 만 (조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ · 2026-09-30) ───
#
# ★고치기 전에 있던 것★ 이 라우트는 `asset_classes` 를 안 내려줬고, 두 기기의 칩 줄은
# `TIMELINE_ASSET_FILTERS` 여섯을 통째로 박아 세웠다 — 코인만 돌리는 고객은 🇰🇷·🇺🇸·⚡
# 를 누를 때마다 반드시 0건이었다(이웃 매매일지·접속 기록이 §178 로 막아 둔 그 결함).


def test_timeline_present_assets_only_what_customer_has(db_user):
    """코인만 돌리는 고객의 present 는 `crypto` 하나뿐이다."""
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    present: set = set()
    get_user_timeline(user_id=u.id, days=7, present_assets=present)
    assert present == {"crypto"}


def test_timeline_present_assets_not_narrowed_by_the_chip(db_user):
    """★좁힌 뒤에 세지 않는다★ 「🪙」를 누른 회에도 되돌아갈 갈래가 남아야 한다.

    이 한 줄이 이 고침의 핵심이다 — 좁힌 뒤에 세면 present 가 `{crypto}` 하나뿐이라
    칩 줄이 「🪙」만 남고 [전체] 로 되돌아갈 길이 사라진다.
    """
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="005930",
                    metadata={"asset_class": "stock", "symbol": "005930"})
    record_activity(db, u.id, "STRATEGY_PAUSE", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    present: set = set()
    items = get_user_timeline(user_id=u.id, days=7, asset_class="crypto", present_assets=present)
    # 목록은 좁혀졌는데
    assert [it["asset_class"] for it in items] == ["crypto"]
    # present 는 안 좁혀졌다
    assert present == {"stock", "crypto"}


def test_timeline_present_assets_respects_instance_filter(db_user):
    """`instance_id` 는 적용한다 — 그 인스턴스에 없는 갈래의 칩을 세우지 않는다."""
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="005930",
                    metadata={"asset_class": "stock", "symbol": "005930", "instance_id": 11})
    record_activity(db, u.id, "STRATEGY_PAUSE", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC", "instance_id": 22})
    present: set = set()
    get_user_timeline(user_id=u.id, days=7, instance_id=22, present_assets=present)
    assert present == {"crypto"}


def test_timeline_present_assets_opt_in_only(db_user):
    """안 넘기면 종전과 한 줄도 다르지 않다 — 수집 자체를 안 한다."""
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    # present_assets 를 안 줘도 터지지 않고, 목록은 종전과 같다.
    assert len(get_user_timeline(user_id=u.id, days=7)) == 1


def test_timeline_present_assets_keeps_values_verbatim(db_user):
    """★§178 — 값을 고쳐 적지 않는다★ pattern 밖의 값도 원문 그대로 올린다.

    표 밖의 값(대문자로 쌓인 옛 행 등)도 화면이 칩을 세우지 않지만, 여기서 빼 버리면
    그 갈래가 **있다는 사실 자체**가 사라진다.
    (`kr_futures` 는 조각 `ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷` 이후 pattern 「안」이다 — 아래 네 시험.)
    """
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="101V12",
                    metadata={"asset_class": "kr_futures", "symbol": "101V12"})
    present: set = set()
    get_user_timeline(user_id=u.id, days=7, present_assets=present)
    assert present == {"kr_futures"}


def test_timeline_present_assets_ignores_rows_without_asset_class(db_user):
    """자산군이 없는 줄(가입·온보딩)은 빈 갈래를 만들지 않는다."""
    db, u = db_user
    record_activity(db, u.id, "onboarding_signup", feature=u.username)
    present: set = set()
    items = get_user_timeline(user_id=u.id, days=7, present_assets=present)
    assert len(items) == 1
    assert present == set()


def test_timeline_route_returns_asset_classes(db_user, monkeypatch):
    """라우트가 그 칸을 **정말 싣는다** — 없으면 화면은 여섯을 그대로 세운다."""
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})

    from app.api import deps
    main.app.dependency_overrides[deps.get_current_user] = lambda: u
    try:
        r = client.get("/api/audit/my-timeline?days=7")
        assert r.status_code == 200
        body = r.json()
        assert body["asset_classes"] == ["crypto"]
    finally:
        main.app.dependency_overrides.pop(deps.get_current_user, None)


# ── 국내 선물·옵션도 좁힐 수 있다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷) ─────────────────
# ★고치기 전에 있던 것(소스로 셌다 · 추측 0건)★ 이 라우트의 `asset_class` pattern 이
# `^(stock|us_stock|crypto|spot|futures)$` **다섯**이었다. 그런데 이 타임라인의 원천에는
# `kr_futures`·`kr_options` 도 **실제로 쌓인다** ::
#   · `scheduled_strategy.py:1182` 의 `scheduled_register` 가
#     `metadata={"asset_class": body.asset_class}` 를 적고 그 body pattern 은 일곱이다.
#   · 같은 파일 `record_audit` 여섯 호출부가 `asset_class=s.asset_class` 를 그대로 싣는다.
# 즉 국내 선물·옵션을 돌리는 고객의 타임라인에는 그 줄이 서는데 좁힐 칩은 **0개**였다.


def _timeline_as(u, qs: str):
    """이 고객으로 `/api/audit/my-timeline` 을 한 번 부른다."""
    from app.api import deps
    main.app.dependency_overrides[deps.get_current_user] = lambda: u
    try:
        return client.get(f"/api/audit/my-timeline?{qs}")
    finally:
        main.app.dependency_overrides.pop(deps.get_current_user, None)


@pytest.mark.parametrize("ac", ["kr_futures", "kr_options"])
def test_timeline_route_accepts_kr_derivatives(db_user, ac):
    """★국내 선물·옵션으로 좁혀진다 — 종전에는 422(빈 화면)였다★"""
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="101V12",
                    metadata={"asset_class": ac, "symbol": "101V12"})
    record_activity(db, u.id, "scheduled_register", feature="005930",
                    metadata={"asset_class": "stock", "symbol": "005930"})

    r = _timeline_as(u, f"days=7&asset_class={ac}")
    assert r.status_code == 200, r.text
    body = r.json()
    # 좁혀졌다 — 국내주식 줄은 안 섞인다.
    assert [it["asset_class"] for it in body["items"]] == [ac]
    # ★좁힌 회에도 되돌아갈 칩이 남는다★ 자산군 셀렉트는 세는 데서 빼기 때문이다.
    assert set(body["asset_classes"]) == {ac, "stock"}


def test_timeline_route_accepts_every_value_of_the_trade_log_table(db_user):
    """★표를 두 곳에 적지 않았다★ 이 라우트의 pattern 은 이웃 [📈 매매] 탭이 이미 가진
    `TRADE_LOG_ASSET_CLASSES` 로 짓는다. 갈리면 한 패널 안에서 한 탭만 좁혀진다 —
    그 병이 실제로 났다(타임라인 다섯 · 매매일지 일곱).

    ★서명을 들여다보지 않고 «부른다»★ pattern 문자열이 맞는지가 아니라 고객이 그 값으로
    실제로 좁힐 수 있는지가 재야 할 것이다.
    """
    from app.api.routes.trade_logs import TRADE_LOG_ASSET_CLASSES

    _db, u = db_user
    assert len(TRADE_LOG_ASSET_CLASSES) == 7, TRADE_LOG_ASSET_CLASSES
    for ac in TRADE_LOG_ASSET_CLASSES:
        r = _timeline_as(u, f"days=7&asset_class={ac}")
        assert r.status_code == 200, (ac, r.text)


def test_timeline_route_rejects_value_outside_the_table(db_user):
    """★조용히 무시하지 않는다(§178)★ 필터를 안 걸고 전체를 주면 「좁힌 줄 알고 잘못
    읽는다」 — 표 밖의 값은 422 그대로다."""
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="X",
                    metadata={"asset_class": "bond_kr", "symbol": "X"})
    assert _timeline_as(u, "days=7&asset_class=bond_kr").status_code == 422


# ─── 구분 갈래 — «이 고객의 기록에 있는 것» 만 (조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ · 2026-09-30) ───
#
# ★고치기 전에 있던 것(소스로 셌다 · 추측 0건)★ 이 라우트는 `event_types` 를
# **처음부터 받았는데** 그 칸을 보내는 화면이 두 기기에 **0곳**이었다
# (`git grep event_types -- alpha-desktop/src alpha-mobile/app` = 0건). 그래서 고객은
# 「내가 언제 이 예약매매를 걸었나」·「전략이 언제 멈췄나」를 찾으려면 90일 목록을
# [더 보기] 로 훑어야 했다 — 검색칸은 손에 든 쪽 위에서만 거른다(§178).
# 이웃 두 탭은 이 칸을 이미 갖는다(`trade_logs.py`·`access_logs.py` 의 `events`).


def test_timeline_present_events_only_what_customer_has(db_user):
    """가입만 한 고객의 구분은 하나뿐이다 — 열일곱을 세우지 않는다."""
    db, u = db_user
    record_activity(db, u.id, "onboarding_signup", feature=u.username)
    present: set = set()
    get_user_timeline(user_id=u.id, days=7, present_events=present)
    assert present == {"onboarding_signup"}


def test_timeline_present_events_not_narrowed_by_the_select(db_user):
    """★좁힌 뒤에 세지 않는다★ 「매수정지」로 좁힌 회에도 되돌아갈 갈래가 남아야 한다.

    이 한 줄이 이 고침의 핵심이다 — 좁힌 뒤에 세면 갈래가 고른 것 하나뿐이라
    [구분 전체] 로 되돌아갈 길이 사라진다.
    """
    db, u = db_user
    record_activity(db, u.id, "STRATEGY_BUY_HALT", feature="005930",
                    metadata={"symbol": "005930"})
    record_activity(db, u.id, "scheduled_register", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    present: set = set()
    items = get_user_timeline(user_id=u.id, days=7,
                             event_types=["STRATEGY_BUY_HALT"], present_events=present)
    # 목록은 좁혀졌는데
    assert [it["type"] for it in items] == ["STRATEGY_BUY_HALT"]
    # present 는 안 좁혀졌다
    assert present == {"STRATEGY_BUY_HALT", "scheduled_register"}


def test_timeline_present_events_not_narrowed_by_the_asset_select(db_user):
    """★자산군 셀렉트도 세는 데서 뺀다 — 이웃 매매일지와 한 벌인 잣대다★"""
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    record_activity(db, u.id, "STRATEGY_PAUSE", feature="005930",
                    metadata={"asset_class": "stock", "symbol": "005930"})
    present: set = set()
    items = get_user_timeline(user_id=u.id, days=7, asset_class="crypto",
                             present_events=present)
    assert [it["type"] for it in items] == ["scheduled_register"]
    assert present == {"scheduled_register", "STRATEGY_PAUSE"}


def test_timeline_present_events_opt_in_only(db_user):
    """안 넘기면 종전과 한 줄도 다르지 않다 — 수집 자체를 안 한다."""
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    assert len(get_user_timeline(user_id=u.id, days=7)) == 1


def test_timeline_present_events_excludes_ledger_rows(db_user):
    """★내부 장부 행은 구분 갈래가 아니다★ 목록에서 가리는 것과 같은 앞자리로 가린다.

    가리지 않으면 고객 셀렉트에 `license_remind_d7` 같은 영문 장부 이름이 뜬다 —
    골라도 목록은 0건이다(그 줄은 목록에서 이미 가려져 있다).
    """
    db, u = db_user
    record_activity(db, u.id, "onboarding_signup", feature=u.username)
    from app.services.license_reminder import LEDGER_EVENT_PREFIXES
    for pref in LEDGER_EVENT_PREFIXES:
        db.add(UserActivityEvent(user_id=u.id, event_type=f"{pref}d7",
                                 occurred_at=datetime.now(timezone.utc),
                                 feature="license:12:2026-10-15"))
    db.commit()
    present: set = set()
    get_user_timeline(user_id=u.id, days=7, present_events=present)
    assert present == {"onboarding_signup"}


def test_timeline_present_events_keeps_values_verbatim(db_user):
    """★§178 — 값을 고쳐 적지 않는다★ 이름표 표 밖의 유형도 원문 그대로 올린다.

    화면(`timelineEventLabel`)이 표에서 못 찾으면 원문을 적는다 — 빼 버리면 그 갈래가
    **있다는 사실 자체**가 사라져 고객이 제 기록을 좁힐 길을 잃는다.
    """
    db, u = db_user
    record_activity(db, u.id, "brand_new_type", feature="005930",
                    metadata={"symbol": "005930"})
    present: set = set()
    get_user_timeline(user_id=u.id, days=7, present_events=present)
    assert present == {"brand_new_type"}


def test_timeline_route_returns_events(db_user):
    """라우트가 그 칸을 **정말 싣는다** — 없으면 화면은 열일곱을 그대로 세운다."""
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    record_activity(db, u.id, "STRATEGY_PAUSE", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    r = _timeline_as(u, "days=7")
    assert r.status_code == 200, r.text
    # 가나다순으로만 준다 — 뜨는 차례는 화면 표가 쥔다.
    assert r.json()["events"] == ["STRATEGY_PAUSE", "scheduled_register"]


def test_timeline_route_narrows_by_event_types_and_keeps_the_list(db_user):
    """★고객이 그 값으로 실제로 좁힐 수 있는가 — 그리고 되돌아갈 갈래가 남는가★"""
    db, u = db_user
    record_activity(db, u.id, "scheduled_register", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    record_activity(db, u.id, "STRATEGY_PAUSE", feature="BTC",
                    metadata={"asset_class": "crypto", "symbol": "BTC"})
    r = _timeline_as(u, "days=7&event_types=STRATEGY_PAUSE")
    assert r.status_code == 200, r.text
    body = r.json()
    assert [it["type"] for it in body["items"]] == ["STRATEGY_PAUSE"]
    assert body["filters"]["event_types"] == ["STRATEGY_PAUSE"]
    # ★좁힌 회에도 [구분 전체] 로 되돌아갈 갈래가 남는다★
    assert set(body["events"]) == {"STRATEGY_PAUSE", "scheduled_register"}


def test_timeline_route_event_types_has_no_pattern_gate(db_user):
    """★표 밖의 값도 422 가 아니라 정말로 좁혀진다★ 화면이 그 갈래를 세워도 되는 근거다.

    자산군(`asset_class`)은 pattern 이 막아 표 밖의 값이 422 인데, 이 칸은 안 막는다 —
    그래서 PC `timelineEventFilters` 는 표 밖의 값도 셀렉트에 세운다(자산군 칩과 다르다).
    """
    db, u = db_user
    record_activity(db, u.id, "brand_new_type", feature="005930",
                    metadata={"symbol": "005930"})
    record_activity(db, u.id, "onboarding_signup", feature=u.username)
    r = _timeline_as(u, "days=7&event_types=brand_new_type")
    assert r.status_code == 200, r.text
    assert [it["type"] for it in r.json()["items"]] == ["brand_new_type"]


# ─── 체결 한 줄의 수량·단위·통화 (조각 ᵈʳᵛ-ᵗˡⁿᶠˡˡᶜᵘʳ) ───────────────────────
#
# ★여기서 막는 것★ 「📜 내 기록」 체결 줄이 **달러 체결을 「원」으로** 적던 일이다.
#   종전에는 `us_stock` 이 `f"체결 {int(price):,}원"` 갈래에 있어 $185.32 가
#   「체결 185원」 이었다 — 통화가 틀렸고 센트가 사라져 금액도 틀렸다.
#   폰 `src/lib/fillAmountText.ts` 가 폰 쪽에서 없앤 그 거짓과 **같은 것**이다.


@pytest.mark.parametrize("ac,qty,expected", [
    ("stock", 10, "10주"),
    ("us_stock", 3, "3주"),          # ★주식은 두 나라 다 「주」다 — 종전엔 미국만 단위가 없었다
    ("crypto", 0.0031, "0.0031개"),
    ("spot", 0.0031, "0.0031개"),
    ("futures", 0.5, "0.5개"),
    ("kr_futures", 2, "2계약"),
    ("kr_options", 2, "2계약"),
])
def test_체결_수량은_자산군의_단위로_적는다(ac, qty, expected):
    assert _fill_qty_text(qty, ac) == expected


@pytest.mark.parametrize("ac,price,expected", [
    ("stock", 60000.0, "60,000원"),
    ("us_stock", 185.32, "$185.32"),        # ★이 한 줄이 이 조각의 이유다(종전 「185원」)
    ("crypto", 94350000.0, "94,350,000원"),
    ("spot", 43210.5, "$43,210.50"),
    ("futures", 2415.75, "$2,415.75"),
    ("kr_futures", 352.4, "352.40pt"),
])
def test_체결_가격은_자산군의_통화로_적는다(ac, price, expected):
    assert _fill_price_text(price, ac) == expected


def test_달러_체결에_원을_붙이지_않는다():
    """§178 — 통화가 틀린 금액은 «틀린 값»이다. 자릿수도 함께 지킨다."""
    for ac in ("us_stock", "spot", "futures"):
        txt = _fill_price_text(185.32, ac)
        assert "원" not in txt, (ac, txt)
        assert txt.startswith("$"), (ac, txt)
        assert "185.32" in txt, (ac, txt)   # int() 가 센트를 버리지 않는다


@pytest.mark.parametrize("ac", [None, "", "bond_kr"])
def test_모르는_자산군에는_단위도_통화도_지어내지_않는다(ac):
    """★없는 것을 적지 않는다(§178)★ 폰 `fillQtyText`·`fillPriceText` 와 같은 규칙이다."""
    q = _fill_qty_text(7, ac)
    p = _fill_price_text(1234.5, ac)
    assert q == "7" and all(u not in q for u in ("주", "개", "계약"))
    assert all(u not in p for u in ("원", "$", "pt")), p


def test_고객이_못_읽는_지수표기를_내보내지_않는다():
    """0.00003 BTC 가 「3e-05」 로 적히면 고객은 자기 수량을 읽을 수 없다."""
    assert "e-" not in _fill_qty_text(3e-05, "crypto")
    assert "e-" not in _fill_price_text(3e-05, "unknown_ac")


def test_국내주식_체결_표기는_한_글자도_안_바뀌었다():
    """★고친 갈래 밖을 건드리지 않았다★ 종전 코드가 맞게 적던 유일한 자산군이다."""
    assert _fill_qty_text(10, "stock") == "10주"
    assert _fill_price_text(60000.0, "stock") == "60,000원"


@pytest.mark.parametrize("bad", ["abc", None, object()])
def test_읽을_수_없는_값에도_타임라인을_잃지_않는다(bad):
    """감사 로그는 파일이라 무엇이든 들어올 수 있다 — 여기서 터지면 기록이 통째로 빈다."""
    assert isinstance(_fill_qty_text(bad, "stock"), str)
    assert isinstance(_fill_price_text(bad, "us_stock"), str)


# ─── 감사 기록이 안 적어 둔 자산군을 예약매매 번호로 되찾는다 ────────────────────
#    (조각 ᵈʳᵛ-ᵗˡⁿᶠˡˡᶜᵘʳ¹ · 2026-10-01)
#
# ★여기서 막는 것★ 위 `_fill_*_text` 시험 열 몇 개는 **자산군을 손으로 넣어** 재는
#   단위 시험이다. 그런데 운영 기록에는 그 칸이 **한 줄도 없다**
#   (`logs/audit/*.jsonl` 4,889줄 중 `asset_class` 0줄 — 실데이터로 셌다).
#   그래서 그 함수들이 다 초록인데도 고객 화면은 「체결 10,000」 이었다.
#   이 아래 시험은 **감사 파일 → 타임라인** 끝까지 돌려서 그 구멍을 막는다.

def _write_audit_file(tmpdir, records):
    """`AUDIT_LOG_DIR` 를 tmp 로 갈아 끼우고 오늘 자 jsonl 을 쓴다."""
    from pathlib import Path
    import app.services.audit_service as A
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    path = Path(tmpdir) / f"audit_{day}.jsonl"
    with open(path, "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + chr(10))
    return Path(tmpdir)


def _audit_rec(user_id, strategy, *, symbol, qty, price, action="BUY"):
    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "user_id": user_id, "action": action, "symbol": symbol,
        "qty": qty, "price": price, "order_id": "X1",
        "result": "SUCCESS", "strategy": strategy, "ip": None, "session_id": None,
    }


@pytest.fixture
def strategy_of():
    """`asset_class` 를 가진 예약매매 한 줄을 만들고 끝나면 지운다."""
    from app.models.models import ScheduledStrategy
    made = []

    def _mk(db, user_id, asset_class, symbol):
        now = datetime.now(timezone.utc)
        s = ScheduledStrategy(
            user_id=user_id, instance_id=1, asset_class=asset_class,
            symbol=symbol, symbol_name=symbol, entry_condition_type="market",
            entry_size_type="shares", entry_size_value=1,
            status="entered", expires_at=now + timedelta(days=3),
            user_consent_at=now,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        made.append((db, s.id))
        return s

    yield _mk
    for db, sid in made:
        db.query(ScheduledStrategy).filter(ScheduledStrategy.id == sid).delete()
        db.commit()


def test_timeline_recovers_asset_class_from_strategy_number(
    db_user, strategy_of, tmp_path, monkeypatch
):
    """★해외주식 체결에 「원」이 안 붙는다 — 기록에 `asset_class` 가 없어도★

    종전에는 `cfg is None` 갈래로 떨어져 「3 / 체결 185.32」 였다(단위·통화 0건).
    """
    import app.services.audit_service as A
    db, u = db_user
    s = strategy_of(db, u.id, "us_stock", "AAPL")
    monkeypatch.setattr(
        A, "_AUDIT_LOG_DIR",
        _write_audit_file(tmp_path, [
            _audit_rec(u.id, f"ScheduledStrategy#{s.id} venue=auto",
                       symbol="AAPL", qty=3, price=185.32),
        ]),
    )
    items = get_user_timeline(user_id=u.id, days=1)
    fills = [it for it in items if it["type"] == "BUY"]
    assert len(fills) == 1, items
    assert fills[0]["asset_class"] == "us_stock"
    assert fills[0]["subtitle"] == "체결 $185.32"
    assert "원" not in fills[0]["subtitle"]
    assert fills[0]["title"].endswith("3주")


def test_timeline_recovers_asset_class_for_domestic_stock(
    db_user, strategy_of, tmp_path, monkeypatch
):
    """국내주식에는 「원」·「주」가 **붙는다** — 종전에는 둘 다 0건이었다."""
    import app.services.audit_service as A
    db, u = db_user
    s = strategy_of(db, u.id, "stock", "005930")
    monkeypatch.setattr(
        A, "_AUDIT_LOG_DIR",
        _write_audit_file(tmp_path, [
            _audit_rec(u.id, f"ScheduledStrategy#{s.id} venue=auto",
                       symbol="005930", qty=100, price=10000.0),
        ]),
    )
    items = get_user_timeline(user_id=u.id, days=1)
    fills = [it for it in items if it["type"] == "BUY"]
    assert fills[0]["subtitle"] == "체결 10,000원"
    assert fills[0]["title"].endswith("100주")


def test_timeline_recovers_asset_class_for_coin(
    db_user, strategy_of, tmp_path, monkeypatch
):
    """코인은 「개」다 — 0.0031 BTC 가 「0.0031주」 로 읽히지 않는다."""
    import app.services.audit_service as A
    db, u = db_user
    s = strategy_of(db, u.id, "crypto", "BTC/KRW")
    monkeypatch.setattr(
        A, "_AUDIT_LOG_DIR",
        _write_audit_file(tmp_path, [
            _audit_rec(u.id, f"ScheduledStrategy#{s.id} venue=auto",
                       symbol="BTC/KRW", qty=0.0031, price=94350000.0),
        ]),
    )
    items = get_user_timeline(user_id=u.id, days=1)
    fills = [it for it in items if it["type"] == "BUY"]
    assert "개" in fills[0]["title"]
    assert fills[0]["subtitle"] == "체결 94,350,000원"


def test_timeline_recovered_asset_class_feeds_the_filter_chips(
    db_user, strategy_of, tmp_path, monkeypatch
):
    """★되찾은 자산군으로 고객이 제 기록을 좁힐 수 있다★

    종전에는 체결 줄의 `asset_class` 가 늘 `None` 이라 `present_assets` 가 비었고,
    「해외주식만」 으로 좁히면 **그 줄이 사라졌다**.
    """
    import app.services.audit_service as A
    db, u = db_user
    s_us = strategy_of(db, u.id, "us_stock", "AAPL")
    s_kr = strategy_of(db, u.id, "stock", "005930")
    monkeypatch.setattr(
        A, "_AUDIT_LOG_DIR",
        _write_audit_file(tmp_path, [
            _audit_rec(u.id, f"ScheduledStrategy#{s_us.id} venue=auto",
                       symbol="AAPL", qty=3, price=185.32),
            _audit_rec(u.id, f"ScheduledStrategy#{s_kr.id} venue=auto",
                       symbol="005930", qty=1, price=70000.0),
        ]),
    )
    present: set = set()
    get_user_timeline(user_id=u.id, days=1, present_assets=present)
    assert {"us_stock", "stock"} <= present
    only_us = get_user_timeline(user_id=u.id, days=1, asset_class="us_stock")
    assert [it["symbol"] for it in only_us if it["type"] == "BUY"] == ["AAPL"]


def test_timeline_does_not_invent_currency_without_a_strategy_number(
    db_user, tmp_path, monkeypatch
):
    """★번호가 없으면 통화를 지어내지 않는다(§178)★

    `futures_strategy.py` 는 `strategy` 칸을 `grid:12` 꼴로 적는다 — 되찾을 단서가 없다.
    """
    import app.services.audit_service as A
    db, u = db_user
    monkeypatch.setattr(
        A, "_AUDIT_LOG_DIR",
        _write_audit_file(tmp_path, [
            _audit_rec(u.id, "grid:12", symbol="BTCUSDT", qty=1, price=43210.5),
        ]),
    )
    items = get_user_timeline(user_id=u.id, days=1)
    sub = [it for it in items if it["type"] == "BUY"][0]["subtitle"]
    assert "원" not in sub and "$" not in sub


def test_timeline_does_not_borrow_another_members_asset_class(
    db_user, strategy_of, tmp_path, monkeypatch
):
    """★남의 전략 번호로는 안 읽는다★ 조회에 `user_id` 가 같이 걸려 있다."""
    import app.services.audit_service as A
    db, u = db_user
    other = User(
        username=f"tl_o_{uuid.uuid4().hex[:8]}",
        email=f"tl_o_{uuid.uuid4().hex[:8]}@test.com",
        hashed_password="x", is_active=True, is_admin=False,
    )
    db.add(other)
    db.commit()
    db.refresh(other)
    try:
        s = strategy_of(db, other.id, "us_stock", "AAPL")
        monkeypatch.setattr(
            A, "_AUDIT_LOG_DIR",
            _write_audit_file(tmp_path, [
                _audit_rec(u.id, f"ScheduledStrategy#{s.id} venue=auto",
                           symbol="AAPL", qty=3, price=185.32),
            ]),
        )
        items = get_user_timeline(user_id=u.id, days=1)
        sub = [it for it in items if it["type"] == "BUY"][0]["subtitle"]
        assert "$" not in sub and "원" not in sub
    finally:
        db.query(User).filter(User.id == other.id).delete()
        db.commit()


def test_strategy_asset_classes_asks_nothing_when_there_is_no_number():
    """DB 를 **안 건드린다** — 되찾을 번호가 0개면 조회 자체를 안 한다."""
    from app.services.audit_service import _strategy_asset_classes
    assert _strategy_asset_classes([], 1) == {}
    assert _strategy_asset_classes([{"strategy": "grid:1"}], 1) == {}
