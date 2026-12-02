"""만료 안내 메일이 **실제로 나가는 시점**을 못질한다.

── 왜 이 파일이 생겼나 ──────────────────────────────────────────────────────
2026-09-16 실측. 폰의 「내 라이선스」 화면 맨 아래에 이렇게 박혀 있었다:

    ※ 라이선스 만료 D-7 / D-3 / D-1 / D-0 / D+3 시점에 자동 알림 발송됩니다.

다섯 중 **둘은 보내지 않는다.** 소스로 셌다(추측 0건):
  · 발송하는 곳은 `trial_expiry_scheduler` 하나뿐이고 갈래는 **D-3 · D-1 · 만료** 셋.
  · **D-7 은 발송이 아니다.** `lifecycle_engine` 이 D-7 에 하는 일은
    `next_action = "renew_d7_sms"` 를 적는 것 — CRM 화면에 뜨는 «사람이 할 일»이고,
    그것도 `LifecycleStage.RENEW`(유료 갱신)에만 걸려 체험 고객엔 해당 없다.
  · **D+3 은 아무 데도 없다.** 발송 코드 0건.

게다가 그 거짓 문구를 폰의 `licenseExpiryBanner.ts` 머리말이 **근거로 인용**하고
있었다 — 화면이 지어낸 말을 코드가 사실로 믿었다.

── 짝 ──────────────────────────────────────────────────────────────────────
폰 쪽: `alpha-mobile/src/lib/licenseExpiryNotice.test.ts`
       (거기서 «화면이 말하는 시점» 을 세고, 여기서 «실제 발송 시점» 을 센다.)
한쪽만 바뀌면 둘 중 하나가 깨진다 — 그것이 이 파일의 목적이다.

★발송 시점을 늘리는 것 자체는 막지 않는다★ 늘리려면 이 파일의 기대값과 폰 문구를
**같이** 고치면 된다. 막는 것은 «코드는 그대로인데 화면만 늘어나는» 일이다.
"""
import inspect
import re

from app.services import trial_expiry_scheduler


#: 화면(`licenseExpiryNotice.ts`)이 고객에게 약속하는 시점과 같은 뜻의 목록.
EXPECTED_SEND_POINTS = ["D-3", "D-1", "만료"]


def _check_source() -> str:
    return inspect.getsource(trial_expiry_scheduler._run_expiry_check)


# ── 실제 발송 갈래를 센다 ───────────────────────────────────────────────────
def test_경고_메일은_D3_와_D1_에서만_나간다():
    src = _check_source()
    days = sorted({int(m) for m in re.findall(r"days_left\s*==\s*(\d+)", src)})
    assert days == [1, 3], (
        f"발송 갈래가 바뀌었다: days_left == {days}. "
        "폰의 `licenseExpiryNotice.ts` 문구도 같이 고쳐야 한다."
    )


def test_D7_발송_갈래는_없다():
    """★D-7 은 CRM 할 일 표시이지 «발송» 이 아니다★"""
    src = _check_source()
    assert "days_left == 7" not in src, (
        "발송기에 D-7 갈래가 생겼다 — 폰 문구(`licenseExpiryNotice.ts`)에 D-3 앞에 "
        "D-7 을 추가해야 이 시험이 통과한다."
    )


def test_만료_이후_발송_갈래는_없다():
    """D+3 처럼 «만료 뒤» 로 다시 보내는 갈래가 있는지."""
    src = _check_source()
    assert not re.search(r"days_left\s*[=<>]=?\s*-\d", src), (
        "만료 이후 재발송 갈래가 생겼다 — 폰 문구도 같이 고쳐야 한다."
    )


def test_만료_당일에는_만료_알림이_나간다():
    src = _check_source()
    assert "send_expiry_notification" in src


def test_경고_메일_함수는_그대로_쓰인다():
    src = _check_source()
    assert src.count("send_expiry_warning") >= 2, "D-3·D-1 두 갈래가 남아 있어야 한다"


# ── D-7 의 정체 — «발송» 이 아니라 CRM 할 일이라는 사실을 못질한다 ──────────
def test_D7은_CRM_할일_표시이지_발송이_아니다():
    from app.services import lifecycle_engine
    src = inspect.getsource(lifecycle_engine)
    assert "renew_d7_sms" in src, "D-7 자리가 사라졌다면 이 시험의 전제를 다시 확인하라"
    # 그 자리에서 메일/문자를 «직접 보내지» 않는다 — 할 일만 적는다.
    seg = src[src.index("renew_d7_sms") - 400: src.index("renew_d7_sms") + 200]
    for sender in ("send_expiry_warning", "send_expiry_notification", "_sendgrid_send"):
        assert sender not in seg, (
            f"lifecycle_engine 의 D-7 자리에서 {sender} 를 부르기 시작했다 — "
            "그렇다면 D-7 도 «발송» 이므로 폰 문구에 넣어야 한다."
        )


# ── 저장소 전체에 D+3 발송이 정말 없는지 ────────────────────────────────────
def test_전_서비스에_만료후_재발송이_없다():
    import pathlib
    root = pathlib.Path(__file__).resolve().parents[1] / "app" / "services"
    hits = []
    for p in root.rglob("*.py"):
        if "__pycache__" in str(p):
            continue
        text = p.read_text(encoding="utf-8", errors="replace")
        if re.search(r"days_left\s*[=<>]=?\s*-\d", text):
            hits.append(p.name)
    assert hits == [], f"만료 이후 발송으로 보이는 코드가 있다: {hits}"
