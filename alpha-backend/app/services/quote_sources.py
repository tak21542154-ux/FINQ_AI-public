"""자산군별 「지금 이 서버가 실제로 쓰는 시세 출처」 — 순수 판정.

★왜 있나 — BACKLOG ⓐ-3″(2026-09-07)★ 인스턴스를 만들기 전에 보는 자산군 비교표
(`assetSupportMatrix`)에 **'시세' 칸이 없다.** 모의·실전 두 칸만 있고, 그 시세가
실시간인지 전일 종가인지는 어디에도 안 적힌다. 그런데 국내주식은 **운영에 KIS
시세 키가 없으면 전일 종가(FDR 일봉)로 떨어진다** — 고객은 어제 가격을 보며
오늘 매매하는데 화면은 아무 말도 하지 않았다.

프론트가 이 사실을 스스로 알 방법은 없다. 출처는 **서버 환경변수**가 정하기
때문이다(`KIS_REAL_APP_KEY_A` 등). 그래서 서버가 답해 준다.

★진실원본 — 추측 0건, 소스로 셌다(2026-09-07)★
  · 어느 모듈이 무슨 자산군을 대는지: `paper_trading_service.snapshot()` 의 분기.
      kr_stock→`paper_market` · crypto→`paper_market_crypto` ·
      us_stock/spot/futures→`paper_market_global`
  · 국내주식 폴백 순서: `paper_market.get_snapshot()` =
      live_cache → `_from_kis_rest`(**장중에만** · KIS 시세 키 필요) →
      `_from_daily_close`(`source="fdr_daily"`, `delayed=True`)
  · 코인 KR: 업비트 **공개 REST**(`paper_market_crypto` — 키 불필요, 실호가 15호가)
  · 해외주식: Yahoo 공개 차트(`paper_market_global`) — 그 모듈을 부르는
      `paper_trading_service.snapshot` 독스트링이 **"호가 없음·지연 가능"** 이라고
      적어 둔다. 그래서 '실시간' 이라고 말하지 않는다.
  · 코인 현물/선물: 거래소 공개 API(`SPOT_EXCHANGES`/`FUTURES_EXCHANGES` —
      바이낸스→OKX→바이빗 순, 키 불필요)

★§178 — 모르는 자산군은 줄을 만들지 않는다★ 국내 선물·옵션(`kr_futures`/
`kr_options`)은 위 분기에 **없다**(모의 시세 조달 경로가 없다). 여기서 지어내면
화면이 없는 사실을 주장하게 되므로 아예 답하지 않는다 — 화면은 빈 칸으로 둔다.

★키 값은 어디에도 담기지 않는다★ 오직 "설정돼 있는가" 라는 참/거짓만 본다.
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List

logger = logging.getLogger(__name__)

#: 시세가 실시간인가 — 화면이 색을 고르는 데 쓴다.
#:   realtime  실시간(또는 실시간 캐시)
#:   near      근실시간 · 지연될 수 있음(공개 무료 소스)
#:   delayed   지연 — 전일 종가 등 실시간이 아님
STATE_REALTIME = "realtime"
STATE_NEAR = "near"
STATE_DELAYED = "delayed"


def _kis_quote_key_configured() -> bool:
    """KIS **시세용** 키가 서버에 설정돼 있는가. 값은 읽어서 버린다.

    판정이 터지면 **없는 것으로 본다** — 여기서 True 로 잘못 말하면 화면이
    "실시간" 이라고 거짓말한다(§178).
    """
    try:
        from app.adapters.hantu_broker import has_quote_credentials

        return bool(has_quote_credentials())
    except Exception:  # noqa: BLE001
        logger.info("[quote_sources] KIS 시세 키 확인 실패 — 미설정으로 본다")
        return False


def quote_source_rows() -> List[Dict[str, Any]]:
    """자산군별 시세 출처 한 줄씩. 모르는 자산군은 **줄이 없다.**"""
    kis = _kis_quote_key_configured()
    rows: List[Dict[str, Any]] = [
        {
            "asset_class": "stock",
            "state": STATE_REALTIME if kis else STATE_DELAYED,
            "text": (
                "장중 실시간(KIS) · 장이 닫히면 전일 종가"
                if kis
                else "전일 종가(일봉) · 이 서버에는 실시간 시세 키가 없습니다"
            ),
            "source": "kis_rest" if kis else "fdr_daily",
            "needs_server_key": True,
            "server_key_configured": kis,
        },
        {
            "asset_class": "crypto",
            "state": STATE_REALTIME,
            "text": "업비트 실시간 · 15호가까지 받습니다",
            "source": "upbit",
            "needs_server_key": False,
            "server_key_configured": True,
        },
        {
            # ★2026-10-29 장중 실측★ KIS 해외 시세가 Yahoo 실시간 체결가(2~12초 전)와 같이
            #   움직였다(`paper_market_global._kis_us_snapshot` 독스트링). 서버에 KIS 시세 키가
            #   있으면 실시간이고, 없을 때만 Yahoo(체결시각 1분 넘으면 지연 표시)로 내려간다.
            "asset_class": "us_stock",
            "state": STATE_REALTIME if kis else STATE_NEAR,
            "text": (
                "장중 실시간(KIS 해외) · 호가는 없습니다"
                if kis
                else "Yahoo 공개 시세 · 체결시각이 1분 넘게 지나면 지연으로 표시 · 호가 없음"
            ),
            "source": "kis_overseas" if kis else "yahoo",
            "needs_server_key": True,
            "server_key_configured": kis,
        },
        {
            "asset_class": "spot",
            "state": STATE_REALTIME,
            "text": "거래소 공개 시세(바이낸스·OKX·바이빗 순) · 호가 포함",
            "source": "exchange_public",
            "needs_server_key": False,
            "server_key_configured": True,
        },
        {
            "asset_class": "futures",
            "state": STATE_REALTIME,
            "text": "거래소 공개 시세(바이낸스·OKX·바이빗 순) · 호가 포함",
            "source": "exchange_public",
            "needs_server_key": False,
            "server_key_configured": True,
        },
    ]
    return rows


def quote_sources_payload() -> Dict[str, Any]:
    """라우트가 그대로 돌려주는 본문."""
    rows = quote_source_rows()
    return {
        "sources": rows,
        # ★화면이 '검증된 체결' 로 읽지 않게 한다★ 이 표는 **어디서 값을 받아오는가**
        #   이지, 그 값으로 체결까지 확인했다는 뜻이 아니다.
        "notice": "시세를 어디서 받아오는지입니다. 국내 선물·옵션은 이 목록에 없습니다.",
    }
