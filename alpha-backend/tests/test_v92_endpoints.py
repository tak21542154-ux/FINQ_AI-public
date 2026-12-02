"""v9.2 AI 통합 엔드포인트 스모크 테스트.

- 시장 브리핑 (v9.1)
- AI 자동연구 (autoresearch)
- AI 워크플로우
- 실전 모의투자 (paper trading)
- 인증 게이트 + 자산군 분리 + 데이터 영속화

실행: cd alpha-backend && python -m pytest tests/test_v92_endpoints.py -v
"""
import os
import sys
import shutil

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient
import main

client = TestClient(main.app)


# ─────────────────────────────────────────────────────────────────
# v9.1 — 시장 브리핑
# ─────────────────────────────────────────────────────────────────
def test_briefing_latest_public():
    r = client.get("/api/briefing/latest")
    assert r.status_code == 200
    body = r.json()
    # 첫 호출 직후엔 시드 안 됐을 수 있음 → available False/True 둘 다 OK
    assert "available" in body or "cards_total" in body


def test_briefing_today_returns_date():
    r = client.get("/api/briefing/today")
    assert r.status_code == 200
    body = r.json()
    assert "date" in body
    assert "morning" in body and "evening" in body


# ─────────────────────────────────────────────────────────────────
# v9.2 — AI 자동연구
# ─────────────────────────────────────────────────────────────────
def test_autoresearch_best_kospi_default():
    r = client.get("/api/ai/autoresearch/best")
    assert r.status_code == 200
    body = r.json()
    assert body["asset_class"] == "kospi"
    assert body["champion"]["score"] > 0
    assert "🏆" in body["grade"] or "🟢" in body["grade"] or "🟡" in body["grade"] or "🔵" in body["grade"]


def test_autoresearch_best_crypto_separate():
    r = client.get("/api/ai/autoresearch/best?asset_class=crypto")
    assert r.status_code == 200
    body = r.json()
    assert body["asset_class"] == "crypto"
    # exp102 시드는 score 20.6, 챔피언 등급
    assert body["champion"]["score"] >= 15
    assert "🏆" in body["grade"]


def test_autoresearch_experiments_list():
    r = client.get("/api/ai/autoresearch/experiments?limit=10")
    assert r.status_code == 200
    body = r.json()
    assert "count" in body
    assert "items" in body
    assert isinstance(body["items"], list)


def test_autoresearch_experiments_filter_by_asset_class():
    r = client.get("/api/ai/autoresearch/experiments?asset_class=crypto&limit=5")
    assert r.status_code == 200
    items = r.json()["items"]
    for it in items:
        # crypto 만 필터링되어야 함
        assert it.get("asset_class") == "crypto"


def test_autoresearch_signals_returns_champion_branch():
    r = client.get("/api/ai/autoresearch/signals?asset_class=kospi")
    assert r.status_code == 200
    body = r.json()
    assert body["asset_class"] == "kospi"
    assert "champion_branch" in body
    assert "live_signals" in body


def test_autoresearch_admin_run_requires_auth():
    r = client.post("/api/admin/ai/autoresearch/run?asset_class=kospi")
    assert r.status_code in (401, 403)


def test_autoresearch_admin_anthropic_status_requires_auth():
    r = client.get("/api/admin/ai/autoresearch/anthropic-status")
    assert r.status_code in (401, 403)


# ─────────────────────────────────────────────────────────────────
# v9.2 — AI 워크플로우
# ─────────────────────────────────────────────────────────────────
def test_workflows_list_public():
    r = client.get("/api/ai/workflows")
    assert r.status_code == 200
    items = r.json()["items"]
    names = {wf["name"] for wf in items}
    expected = {"pre-market-briefing", "post-market-debrief", "weekly-portfolio-review", "signal-scan", "news-watch"}
    assert expected.issubset(names), f"누락 워크플로우: {expected - names}"


def test_workflows_enable_requires_auth():
    r = client.post("/api/ai/workflows/pre-market-briefing/enable")
    assert r.status_code in (401, 403)


def test_workflows_run_requires_auth():
    r = client.post("/api/ai/workflows/pre-market-briefing/run")
    assert r.status_code in (401, 403)


def test_workflows_logs_404_for_unknown():
    r = client.get("/api/ai/workflows/this-does-not-exist/logs")
    assert r.status_code == 404


def test_workflows_logs_requires_auth():
    """실행 로그는 ★로그인 없이 못 본다★.

    2026-10-02 실측 — 이 자리는 인증이 0건이어서 이름만 알면 남의 `output_md` 와
    `user_id` 를 그대로 받아 갔다(`/run` 기록은 user_id 를 박아 저장한다).
    """
    r = client.get("/api/ai/workflows/pre-market-briefing/logs")
    assert r.status_code in (401, 403)


def test_workflows_logs_hides_other_users_runs():
    """남의 실행은 가리고, 「정의된 시각」 공용 실행(user_id=None)은 보인다."""
    from app.ai.workflows.executor import is_run_visible_to

    me, other = 1, 2
    assert is_run_visible_to({"user_id": None}, me) is True       # 스케줄러 공용 실행
    assert is_run_visible_to({"user_id": me}, me) is True          # 내 「지금 실행」
    assert is_run_visible_to({"user_id": other}, me) is False      # ★남의 결과★
    assert is_run_visible_to({}, me) is True                       # user_id 키 없음 = 공용
    assert is_run_visible_to({"user_id": other}, None) is True     # 서버 내부 집계


WF_UNDER_TEST = "pre-market-briefing"


def _lay_runs(tmp_path, monkeypatch, enabled_for_1):
    """기록 셋을 깔고 사용자 1 의 켜짐 목록을 세운다 — 라우트가 둘을 다 읽는다.

    aaa = 「정의된 시각」 공용 실행(user_id None) · bbb = 내 「지금 실행」 ·
    ccc = ★남의★ 실행.
    """
    import json
    from app.ai.workflows import executor, registry

    monkeypatch.setattr(executor, "RUNS_DIR", tmp_path)
    monkeypatch.setattr(registry, "ENABLE_FILE", tmp_path / "user_enables.json")
    (tmp_path / "user_enables.json").write_text(
        json.dumps({"1": enabled_for_1}), encoding="utf-8",
    )
    for rid, uid in (("aaa", None), ("bbb", 1), ("ccc", 2)):
        (tmp_path / f"{rid}.json").write_text(
            json.dumps({
                "run_id": rid, "workflow": WF_UNDER_TEST, "user_id": uid,
                "status": "completed", "output_md": f"out-{rid}",
            }),
            encoding="utf-8",
        )


def test_workflows_logs_scoped_to_caller(tmp_path, monkeypatch):
    """라우트가 실제로 viewer_id 를 끼워 넣는지 — 파일을 깔고 응답을 센다."""
    # ★켜 둔 회★ 공용 실행이 내려온다(끈 회는 아래 시험이 센다).
    _lay_runs(tmp_path, monkeypatch, [WF_UNDER_TEST])

    # conftest override 로 current_user.id == 1
    r = client.get(f"/api/ai/workflows/{WF_UNDER_TEST}/logs")
    assert r.status_code == 200
    got = {run["run_id"] for run in r.json()["runs"]}
    assert got == {"aaa", "bbb"}, f"남의 실행이 섞였다: {got}"


def test_workflows_logs_respects_switch_off(tmp_path, monkeypatch):
    """★스위치를 끈 고객에게 「정의된 시각」 결과가 가지 않는다★.

    2026-10-02 실측 — 스위치는 `user_enables.json` 에만 쌓이고 ★읽는 코드가 0곳★
    이었다(스케줄러도 라우트도). 그래서 끈 워크플로우의 공용 실행이 끈 고객
    화면에도 날마다 쌓였다 — 스위치를 내린 것이 화면에서 0번 반영됐다.
    ★본인이 직접 누른 「지금 실행」 결과(bbb)는 꺼 둔 채로도 그대로 보인다.★
    """
    _lay_runs(tmp_path, monkeypatch, [])

    r = client.get(f"/api/ai/workflows/{WF_UNDER_TEST}/logs")
    assert r.status_code == 200
    got = {run["run_id"] for run in r.json()["runs"]}
    assert got == {"bbb"}, f"꺼 둔 자동화 결과가 내려왔다: {got}"


def test_run_visible_to_enable_gate():
    """판정 규칙만 — 파일 없이 못질한다."""
    from app.ai.workflows.executor import is_run_visible_to

    me = 1
    pub = {"user_id": None, "workflow": "signal-scan"}
    mine = {"user_id": me, "workflow": "signal-scan"}
    theirs = {"user_id": 2, "workflow": "signal-scan"}

    # ★목록을 주지 않으면 종전과 똑같다★ — 서버 내부·다른 호출자 영향 0건
    assert is_run_visible_to(pub, me) is True
    assert is_run_visible_to(pub, me, None) is True

    # 켜 둔 회 / 끈 회
    assert is_run_visible_to(pub, me, ["signal-scan"]) is True
    assert is_run_visible_to(pub, me, []) is False
    assert is_run_visible_to(pub, me, ["news-watch"]) is False

    # ★내가 직접 누른 결과는 꺼 둔 채로도 보인다★
    assert is_run_visible_to(mine, me, []) is True
    # 남의 결과는 켜 뒀어도 안 보인다
    assert is_run_visible_to(theirs, me, ["signal-scan"]) is False
    # 서버 내부 집계는 전체를 본다
    assert is_run_visible_to(pub, None, []) is True


# ─────────────────────────────────────────────────────────────────
# v9.2 — 실전 모의투자 (Paper Trading)
# ─────────────────────────────────────────────────────────────────
def test_paper_summary_default_kospi():
    r = client.get("/api/ai/paper/summary")
    assert r.status_code == 200
    body = r.json()
    assert "started" in body
    assert body.get("asset_class") == "kospi"


def test_paper_trades_list_structure():
    r = client.get("/api/ai/paper/trades?asset_class=kospi&limit=5")
    assert r.status_code == 200
    body = r.json()
    assert "trades" in body
    assert isinstance(body["trades"], list)


def test_paper_equity_history_structure():
    r = client.get("/api/ai/paper/equity-history?asset_class=kospi&limit=10")
    assert r.status_code == 200
    body = r.json()
    assert "series" in body
    series = body["series"]
    assert isinstance(series, list)
    if series:
        first = series[0]
        for key in ("ts", "equity", "cash", "positions"):
            assert key in first, f"누락 키: {key}"


def test_paper_admin_tick_requires_auth():
    r = client.post("/api/admin/ai/paper/tick?asset_class=kospi")
    assert r.status_code in (401, 403)


def test_paper_admin_reset_requires_auth():
    r = client.post("/api/admin/ai/paper/reset?asset_class=kospi")
    assert r.status_code in (401, 403)


# ─────────────────────────────────────────────────────────────────
# 자산군 라우팅 — 잘못된 값은 422
# ─────────────────────────────────────────────────────────────────
def test_invalid_asset_class_rejected():
    r = client.get("/api/ai/autoresearch/best?asset_class=invalid")
    assert r.status_code == 422

    r2 = client.get("/api/ai/paper/summary?asset_class=foo")
    assert r2.status_code == 422


# ─────────────────────────────────────────────────────────────────
# v9.3 — Venues (KRX / NXT / auto)
# ─────────────────────────────────────────────────────────────────
def test_venues_list():
    r = client.get("/api/venues")
    assert r.status_code == 200
    body = r.json()
    ids = {v["id"] for v in body["venues"]}
    assert {"krx", "nxt", "auto"}.issubset(ids)
    assert "nxt_member_brokers" in body
    # NXT 회원 증권사 핵심 멤버 확인
    members = body["nxt_member_brokers"]
    for must_have in ("kiwoom", "korea", "samsung"):
        assert must_have in members


def test_venues_nxt_members_match_nextrade_disclosure():
    """★고객이 읽는 값이다 — 공시와 어긋나면 화면이 거짓을 적는다★

    `nxt_member_brokers` 는 PC 매매화면(`StrategyForm` → `nxtVenueNote`)·예약 목록·
    폰 「거래소 정보」가 그대로 읽는다. 목록에 없는 증권사에는 붉은 경고
    「15:30 이후 주문이 거절될 수 있습니다 … 3회 연속이면 전략이 영구 정지됩니다」
    가 붙으므로, **회원인데 빠지면 고객이 쓸 수 있는 08:00~20:00 접수를 포기한다.**

    대조 원본: 넥스트레이드 「NXT 참여 증권사」 공시(2026-09-11 · 36곳)
    https://www.nextrade.co.kr/stockFirm/content.do
    """
    members = client.get("/api/venues").json()["nxt_member_brokers"]

    # ㉠ 공시에 있고 **고객이 앱에서 고를 수 있는** 국내주식 증권사는 전부 있어야 한다.
    #    (`db` 는 2026-09-11 까지 빠져 있어 DB 계좌에 거짓 경고가 나갔다.)
    for selectable in ("kiwoom", "korea", "samsung", "mirae", "ebest", "kb", "db"):
        assert selectable in members, f"공시 회원인데 빠졌다 — {selectable} 계좌에 거짓 경고가 나간다"

    # ㉡ 공시 36곳에 0건이고 국내 금융투자업자도 아닌 것은 없어야 한다.
    #    (이 둘은 이 저장소의 증권사 이름표 표에도 원본이 0건이라 화면에 내부 id 가 그대로 섰다.)
    for not_a_member in ("korea_post", "etoro"):
        assert not_a_member not in members, f"공시에 없다 — {not_a_member}"

    # ㉢ 주문을 막는 목록이 아니다. 엔진·어댑터가 이 이름을 읽지 않는다는 전제가 깨지면
    #    위 두 판정의 위험도가 완전히 달라지므로, 목록 자체가 문자열 목록임을 못박는다.
    assert all(isinstance(m, str) and m == m.strip().lower() for m in members)
    assert len(set(members)) == len(members), "중복이 있으면 화면이 곳 수를 부풀린다"


def test_venue_status_krx():
    r = client.get("/api/venues/krx/status")
    assert r.status_code == 200
    body = r.json()
    assert body["id"] == "krx"
    assert body["open_time"] == "09:00"
    assert body["close_time"] == "15:30"


def test_venue_status_nxt():
    r = client.get("/api/venues/nxt/status")
    assert r.status_code == 200
    body = r.json()
    assert body["id"] == "nxt"
    assert body["open_time"] == "08:00"
    assert body["close_time"] == "20:00"


# ─────────────────────────────────────────────────────────────────
# v9.2 — Anthropic dummy fallback (키 없을 때도 워크플로우 실행 가능)
# ─────────────────────────────────────────────────────────────────
def test_anthropic_dummy_fallback_executor():
    """ANTHROPIC_API_KEY 미설정 환경에서 run_workflow 가 더미 출력 반환하는지 확인."""
    import os
    saved = os.environ.pop("ANTHROPIC_API_KEY", None)
    try:
        from app.ai.workflows.executor import run_workflow
        rec = run_workflow("pre-market-briefing", user_id=None)
        assert rec["status"] == "completed"
        assert rec["tokens_in"] == 0
        assert rec["tokens_out"] == 0
        assert "ANTHROPIC_API_KEY" in rec["output_md"]
        assert "pre-market-briefing" in rec["output_md"]
    finally:
        if saved is not None:
            os.environ["ANTHROPIC_API_KEY"] = saved


def test_anthropic_status_endpoint_requires_auth():
    r = client.get("/api/admin/ai/autoresearch/anthropic-status")
    assert r.status_code in (401, 403)


# ─────────────────────────────────────────────────────────────────
# v9.4 — KIS 검증 엔드포인트 (어드민 게이트)
# ─────────────────────────────────────────────────────────────────
def test_kis_status_requires_auth():
    r = client.get("/api/admin/brokers/kis/status")
    assert r.status_code in (401, 403)


def test_kis_test_endpoint_requires_auth():
    r = client.post("/api/admin/brokers/kis/test")
    assert r.status_code in (401, 403)
