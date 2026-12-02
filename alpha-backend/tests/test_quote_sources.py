"""자산군별 시세 출처 — 「모르면 말하지 않는다」와 「키 유무로 갈린다」를 못박는다.

★왜 이 테스트인가★ 이 표는 고객이 인스턴스를 만들기 전에 보는 화면에 그대로
나간다. 여기서 실시간이라고 잘못 말하면 고객은 전일 종가로 오늘 매매하면서
그 사실을 모른다(§178).
"""
import importlib

import pytest

from app.services import quote_sources as qs


def _row(rows, ac):
    for r in rows:
        if r["asset_class"] == ac:
            return r
    return None


def test_국내주식은_키가_없으면_지연이라고_말한다(monkeypatch):
    monkeypatch.setattr(qs, "_kis_quote_key_configured", lambda: False)
    r = _row(qs.quote_source_rows(), "stock")
    assert r["state"] == qs.STATE_DELAYED
    assert r["source"] == "fdr_daily"
    assert r["server_key_configured"] is False
    assert "전일 종가" in r["text"]


def test_국내주식은_키가_있으면_장중_실시간이라고_말한다(monkeypatch):
    monkeypatch.setattr(qs, "_kis_quote_key_configured", lambda: True)
    r = _row(qs.quote_source_rows(), "stock")
    assert r["state"] == qs.STATE_REALTIME
    assert r["source"] == "kis_rest"
    assert r["server_key_configured"] is True
    # 장외까지 실시간이라고 말하면 거짓이다 — 그 단서가 문구에 남아 있어야 한다.
    assert "장" in r["text"]


def test_국내_선물옵션은_아예_답하지_않는다():
    """모의 시세 조달 경로가 없는 자산군은 줄을 만들지 않는다(§178)."""
    acs = {r["asset_class"] for r in qs.quote_source_rows()}
    assert "kr_futures" not in acs
    assert "kr_options" not in acs


def test_공개_소스는_서버_키를_요구하지_않는다():
    rows = qs.quote_source_rows()
    for ac in ("crypto", "spot", "futures"):
        r = _row(rows, ac)
        assert r is not None, ac
        assert r["needs_server_key"] is False, ac


def test_해외주식은_KIS_시세키가_있으면_실시간(monkeypatch):
    """2026-10-29 장중 실측 — KIS 해외 시세가 Yahoo 실시간 체결가와 같이 움직였다."""
    monkeypatch.setattr(qs, "_kis_quote_key_configured", lambda: True)
    r = _row(qs.quote_source_rows(), "us_stock")
    assert r["state"] == qs.STATE_REALTIME and r["source"] == "kis_overseas"


def test_해외주식은_KIS_시세키가_없으면_실시간이라고_단정하지_않는다(monkeypatch):
    """Yahoo 로 내려가면 체결시각이 1분 넘을 때 지연 — 줄은 '조건부(near)' 로 말한다."""
    monkeypatch.setattr(qs, "_kis_quote_key_configured", lambda: False)
    r = _row(qs.quote_source_rows(), "us_stock")
    assert r["state"] == qs.STATE_NEAR and r["server_key_configured"] is False


def test_모든_줄이_화면이_쓸_필드를_갖춘다():
    for r in qs.quote_source_rows():
        assert r["state"] in (qs.STATE_REALTIME, qs.STATE_NEAR, qs.STATE_DELAYED)
        assert r["text"].strip()
        assert r["source"].strip()


def test_응답에_키_값이_섞여_들어가지_않는다(monkeypatch):
    monkeypatch.setenv("KIS_REAL_APP_KEY_A", "SECRET-APPKEY-XYZ")
    monkeypatch.setenv("KIS_REAL_APP_SECRET_A", "SECRET-SECRET-XYZ")
    body = qs.quote_sources_payload()
    dumped = repr(body)
    assert "SECRET-APPKEY-XYZ" not in dumped
    assert "SECRET-SECRET-XYZ" not in dumped


def test_키_확인이_터지면_미설정으로_본다(monkeypatch):
    import app.adapters.hantu_broker as hb

    def boom():
        raise RuntimeError("x")

    monkeypatch.setattr(hb, "has_quote_credentials", boom)
    assert qs._kis_quote_key_configured() is False


def test_hantu_has_quote_credentials_는_참거짓만_돌려준다(monkeypatch):
    import app.adapters.hantu_broker as hb

    for k, s, *_ in hb._QUOTE_KEY_CHAIN:
        monkeypatch.delenv(k, raising=False)
        monkeypatch.delenv(s, raising=False)
    assert hb.has_quote_credentials() is False
    monkeypatch.setenv("KIS_APP_KEY", "a")
    monkeypatch.setenv("KIS_APP_SECRET", "b")
    assert hb.has_quote_credentials() is True


def test_payload_에_notice_가_있다():
    body = qs.quote_sources_payload()
    assert body["sources"]
    assert body["notice"].strip()
