"""종목 공시 출처가 ⟪살아 있는 곳⟫ 을 가리키는지 못 박는다 (2026-10-17).

★왜 이 시험이 생겼나★ PC 「종목정보 > 공시」 탭이 ⟪어느 종목을 골라도⟫ 「표시할
공시가 없습니다」 를 적고 있었다. 까닭은 종전 출처(네이버 금융 공시 iframe
`item/news_notice.naver`)가 ★HTTP 410(Gone)★ 이라 `_naver_get` 이 `None` 을
돌리고 라우트가 그것을 `[]` 로 돌려준 것이다 — ★못 받은 것을 ⟪없다⟫ 로 말했다★
(§178). 출처를 형제 뉴스 라우트와 같은 곳(`m.stock.naver.com/api/...`)으로 옮겼고,
★죽은 경로로 되돌아가면 여기가 빨개진다★.

이 시험은 ★망을 타지 않는다★ — 응답을 가짜로 끼워 넣고 ⟪우리 쪽 해석⟫ 만 센다.
"""
import re
from pathlib import Path

import pytest

from app.api.routes import market as m


MARKET_SRC = Path(m.__file__).read_text(encoding="utf-8")
# 라우트 본문만 잘라 센다 — 머리말 주석에는 ⟪죽은 경로⟫ 가 까닭으로 적혀 있다.
_BODY = MARKET_SRC[MARKET_SRC.index("def get_stock_disclosures("):]
_BODY = _BODY[: _BODY.index(chr(10) + "@router.get")]
DISC_BODY = _BODY[_BODY.index('"""', _BODY.index('"""') + 3) + 3 :]


class TestSourceMoved:
    def test_dead_iframe_path_is_gone_from_route_body(self):
        """★죽은 경로(410)로 되돌아가지 않는다★"""
        assert "news_notice" not in DISC_BODY

    def test_uses_live_json_api(self):
        """살아 있는 출처를 부른다 — 형제 뉴스 라우트와 ⟪같은 출처군⟫ 이다."""
        assert "m.stock.naver.com/api/stock/" in DISC_BODY
        assert "/disclosure" in DISC_BODY

    def test_news_sibling_still_on_same_source_family(self):
        """형제도 같은 곳이다 — 한쪽만 옮겨 두면 다음 사람이 헷갈린다."""
        assert "m.stock.naver.com/api/news/stock" in MARKET_SRC

    def test_disclosure_body_is_not_crawled(self):
        """저작권 — 상세 API 에 본문(`contents`)이 있지만 ★긁지 않는다★."""
        assert "contents" not in DISC_BODY

    def test_cache_key_changed(self):
        """종전 키에 남은 `[]` 를 10분간 다시 내지 않는다(고객이 먼저 보는 10분)."""
        assert '"disc:' not in DISC_BODY
        assert '"disc2:' in DISC_BODY


class TestFmtDisclosureDate:
    @pytest.mark.parametrize(
        "raw,want",
        [
            ("2026-10-15T06:50:25", "2026-10-15"),
            ("2026-10-15", "2026-10-15"),
            ("", ""),
            (None, ""),
            ("26.10.15", "26.10.15"),   # 꼴이 다르면 ★원문 그대로★ (가짜 금지)
        ],
    )
    def test_date_only(self, raw, want):
        assert m._fmt_disclosure_date(raw) == want

    def test_time_is_not_printed(self):
        """★시각을 적지 않는다★ KST/UTC 를 재지 못했다(§178)."""
        out = m._fmt_disclosure_date("2026-10-15T06:50:25")
        assert ":" not in out


class _Resp:
    def __init__(self, status, payload):
        self.status_code = status
        self._payload = payload

    def json(self):
        return self._payload


def _patch(monkeypatch, status, payload):
    m._cache.clear()
    monkeypatch.setattr("requests.get", lambda *a, **k: _Resp(status, payload))


_ROW = {
    "itemCode": "005930",
    "disclosureId": 156772010,
    "title": "삼성전자(주) 기업설명회(IR) 개최(안내공시)",
    "datetime": "2026-10-15T06:50:25",
    "author": "KOSCOM",
}


class TestRouteMapping:
    def test_maps_every_column(self, monkeypatch):
        _patch(monkeypatch, 200, [_ROW])
        (it,) = m.get_stock_disclosures("005930", 10, current_user=None)
        assert it.title == _ROW["title"]
        assert it.date == "2026-10-15"
        assert it.source == "KOSCOM"
        assert it.url == (
            "https://m.stock.naver.com/domestic/stock/005930/disclosure/156772010"
        )

    def test_limit_is_respected(self, monkeypatch):
        _patch(monkeypatch, 200, [dict(_ROW, disclosureId=i) for i in range(1, 21)])
        assert len(m.get_stock_disclosures("005930", 3, current_user=None)) == 3

    def test_empty_source_stays_empty(self, monkeypatch):
        """★정말 없는 종목은 그대로 0건★ (우선주 `001527` 이 실제로 그렇다)"""
        _patch(monkeypatch, 200, [])
        assert m.get_stock_disclosures("001527", 10, current_user=None) == []

    def test_non_200_does_not_invent_rows(self, monkeypatch):
        """출처가 막히면 ⟪빈 배열⟫ — 합성 금지(§178 · 형제 뉴스와 같은 잣대)."""
        _patch(monkeypatch, 410, [])
        assert m.get_stock_disclosures("005930", 10, current_user=None) == []

    def test_rows_without_id_or_title_are_skipped(self, monkeypatch):
        """id·제목이 없는 행으로 ★링크가 깨진 단추★ 를 만들지 않는다."""
        _patch(
            monkeypatch,
            200,
            [dict(_ROW, disclosureId=None), dict(_ROW, title="  "), _ROW],
        )
        assert len(m.get_stock_disclosures("005930", 10, current_user=None)) == 1
