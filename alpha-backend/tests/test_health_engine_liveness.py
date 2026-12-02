"""`/health` 가 매매 엔진 생존을 말한다 (WO-H1, 2026-10-28)."""
import main


def _call_health():
    return main.health()


def test_disabled_when_schedulers_skipped(monkeypatch):
    monkeypatch.setenv("ALPHA_SKIP_SCHEDULERS", "1")
    body = _call_health()
    assert body["engine"]["status"] == "disabled"
    assert body["status"] in ("ok", "degraded")  # 엔진 때문에 떨어지진 않는다


def test_stalled_engine_degrades(monkeypatch):
    monkeypatch.delenv("ALPHA_SKIP_SCHEDULERS", raising=False)
    import app.engine.scheduled_strategy_engine as eng
    monkeypatch.setattr(eng, "engine_poll_age_sec", lambda: 999)
    body = _call_health()
    assert body["engine"]["status"] == "stalled"
    assert body["engine"]["scheduled_poll_age_sec"] == 999
    if body["db"] == "ok" and body["db_init"] == "ok":
        assert body["status"] == "degraded"
        assert "폴링" in body["reason"]


def test_fresh_poll_is_ok(monkeypatch):
    monkeypatch.delenv("ALPHA_SKIP_SCHEDULERS", raising=False)
    import app.engine.scheduled_strategy_engine as eng
    monkeypatch.setattr(eng, "engine_poll_age_sec", lambda: 12)
    body = _call_health()
    assert body["engine"]["status"] == "ok"
    assert isinstance(body["engine"]["coin_runners"], int)


def test_not_started_after_grace(monkeypatch):
    monkeypatch.delenv("ALPHA_SKIP_SCHEDULERS", raising=False)
    import app.engine.scheduled_strategy_engine as eng
    monkeypatch.setattr(eng, "engine_poll_age_sec", lambda: None)
    monkeypatch.setattr(main, "_BOOT_MONO", 0.0)  # 아주 오래 전에 떴다
    body = _call_health()
    assert body["engine"]["status"] == "not_started"


def test_starting_within_grace(monkeypatch):
    monkeypatch.delenv("ALPHA_SKIP_SCHEDULERS", raising=False)
    import time
    import app.engine.scheduled_strategy_engine as eng
    monkeypatch.setattr(eng, "engine_poll_age_sec", lambda: None)
    monkeypatch.setattr(main, "_BOOT_MONO", time.monotonic())
    body = _call_health()
    assert body["engine"]["status"] == "starting"
