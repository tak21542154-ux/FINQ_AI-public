"""모바일 조건식 편집기가 실제로 보내는 페이로드의 왕복 검증.

화면(ConditionEditorModal)이 만드는 그대로:
  - 새 조건식: source_preset = null
  - 프리셋 복제: source_preset = 원본 key, 값만 바꿈
  - 수정: name/rules/universe 3개 동시 PUT
  - 삭제: DELETE
"""
from tests.test_s12_condition import api_ctx  # noqa: F401  (같은 격리 앱/DB 픽스처 재사용)


def test_new_condition_with_null_source_preset(api_ctx):
    c = api_ctx["client"]
    # 화면 기본 규칙(DEFAULT_RULE) + bb_pos(소수 파라미터 num_std=2)
    body = {
        "name": "RSI 25 과매도",
        "universe": "coin",
        "rules": [
            {"indicator": "rsi", "op": "<", "value": 25, "params": {"period": 14}},
            {"indicator": "bb_pos", "op": "<=", "value": 0.15,
             "params": {"period": 20, "num_std": 2}},
        ],
        "source_preset": None,          # ← 화면이 null 을 보낸다
    }
    r = c.post("/api/condition", json=body)
    assert r.status_code == 200, r.text
    got = r.json()
    assert got["source_preset"] is None
    assert got["universe"] == "coin"
    assert got["rules"][1]["params"]["num_std"] == 2
    assert got["rules"][1]["value"] == 0.15   # 소수 기준값이 뭉개지지 않는다

    # 목록에 내 조건식으로 나온다(화면이 이 목록을 그린다)
    lst = c.get("/api/condition").json()
    assert any(i["id"] == got["id"] for i in lst["items"])


def test_clone_preset_then_edit_then_delete(api_ctx):
    c = api_ctx["client"]
    preset = c.get("/api/condition").json()["presets"][0]

    # ① 복제 — 화면은 원본 rules 를 그대로 싣고 이름에 '(내 조건식)' 을 붙인다
    r = c.post("/api/condition", json={
        "name": f"{preset['name']} (내 조건식)",
        "universe": preset["universe"],
        "rules": preset["rules"],
        "source_preset": preset["key"],
    })
    assert r.status_code == 200, r.text
    cid = r.json()["id"]
    assert r.json()["source_preset"] == preset["key"]

    # 원본 프리셋은 그대로 남아 있어야 한다(복제가 원본을 건드리지 않는다)
    after = c.get("/api/condition").json()["presets"][0]
    assert after == preset

    # ② 수정 — 화면은 name/rules/universe 를 함께 보낸다
    edited = [dict(preset["rules"][0], value=99)]
    r = c.put(f"/api/condition/{cid}", json={
        "name": "고친 이름", "rules": edited, "universe": "stock",
    })
    assert r.status_code == 200, r.text
    assert r.json()["name"] == "고친 이름"
    assert r.json()["universe"] == "stock"
    assert r.json()["rules"][0]["value"] == 99

    # ③ 삭제
    assert c.delete(f"/api/condition/{cid}").status_code == 200
    assert all(i["id"] != cid for i in c.get("/api/condition").json()["items"])


def test_screen_side_limits_match_backend(api_ctx):
    """화면이 미리 막는 상한(규칙 10개)이 백엔드와 같은 값인지."""
    c = api_ctx["client"]
    rule = {"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}
    assert c.post("/api/condition", json={
        "name": "열개", "universe": "all", "rules": [rule] * 10,
    }).status_code == 200
    r = c.post("/api/condition", json={
        "name": "열한개", "universe": "all", "rules": [rule] * 11,
    })
    assert r.status_code == 400 and "10" in r.text
