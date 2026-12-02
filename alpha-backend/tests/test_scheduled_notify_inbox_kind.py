"""예약매매 알림이 폰 알림함에서 **사건마다 다른 아이콘**을 단다 (조각 ᵈʳᵛ-ⁱⁿᵇˣᵏⁱⁿᵈ).

★무엇이 있었나(2026-09-30 · 소스로 셌다 · 추측 0건)★
`scheduled_strategy_engine._notify` 는 사건마다 **맞는 카테고리를 이미 쥐고** 있다 ::

  · 매수 체결·물타기·분할매수 — 기본값 `CATEGORY_EXECUTION`
  · 목표수익 도달        — `category=CATEGORY_TARGET`(`:3425`)
  · 청산                — `category=exit_push_category(reason)`(`:3909`·`:4688`)
                          → `take_profit`=`target` · `stop_loss`/`hold_line_stop`=`stop_loss`
  · 라이센스 만료 정지·서킷브레이커 정지 — `category=CATEGORY_SYSTEM`(`:1511`·`:4145`)

그 값으로 FCM 토글은 가리면서 **알림함 행에는 한 글자도 안 넘겼다** —
`save_user_inbox_message` 의 기본값 `BOT_ALERT_TYPE`(`"ALERT"`) 로 적혀
`_MESSAGE_TYPE_MAP` 이 **전부 `signal`** 로 돌려주었다.

★그래서 고객 화면이 이랬다★ 폰 알림함(`alpha-mobile/app/notifications.tsx`)은
타입마다 아이콘·색을 다르게 그린다 :: `execution`=`swap-horizontal`(초록) ·
`target`=`trending-up`(수익색) · `stop_loss`=`trending-down`(손실색) ·
`system`=`settings`(경고색) · `signal`=`notifications`(파란 종). 예약매매가 낸 줄은
**매수 체결이든 손절 청산이든 파란 종 하나**였다 — 그 셋은 한 번도 안 섰다.

이 시험이 깨지면 = 그 다섯 갈래가 다시 한 갈래로 뭉개졌거나, 서버가 폰 아이콘 표
밖의 타입을 적기 시작했다는 뜻이다(그 회는 `system` 으로 떨어져 체결이 공지와 같은
아이콘을 단다).
"""

from __future__ import annotations

import asyncio
import pathlib

import pytest

import app.engine.scheduled_strategy_engine as eng
import app.services.app_inbox as app_inbox
import app.services.telegram_alert as telegram_alert
from app.api.routes.notifications import _MESSAGE_TYPE_MAP
from app.services.app_inbox import BOT_ALERT_TYPE, inbox_type_for_category
from app.services.user_push import (CATEGORY_EXECUTION, CATEGORY_SIGNAL,
                                    CATEGORY_STOP_LOSS, CATEGORY_SYSTEM,
                                    CATEGORY_TARGET, exit_push_category)

#: 폰이 아이콘·색을 아는 다섯 — 표를 베껴 적지 않고 라우터 표의 «값» 으로 잰다.
PHONE_KINDS = {"execution", "target", "stop_loss", "system", "signal"}


class TestPureVerdict:
    """판정은 순수 함수다 — DB·소켓·소켓매니저를 모른다."""

    @pytest.mark.parametrize("category, expected", [
        (CATEGORY_EXECUTION, "execution"),
        (CATEGORY_TARGET, "target"),
        (CATEGORY_STOP_LOSS, "stop_loss"),
        (CATEGORY_SYSTEM, "system"),
        (CATEGORY_SIGNAL, "signal"),
    ])
    def test_카테고리마다_폰_아이콘_갈래가_갈린다(self, category, expected):
        kind = _MESSAGE_TYPE_MAP.get(inbox_type_for_category(category).upper())
        assert kind == expected

    def test_다섯이_서로_다른_갈래다(self):
        kinds = {
            _MESSAGE_TYPE_MAP.get(inbox_type_for_category(c).upper())
            for c in (CATEGORY_EXECUTION, CATEGORY_TARGET, CATEGORY_STOP_LOSS,
                      CATEGORY_SYSTEM, CATEGORY_SIGNAL)
        }
        assert kinds == PHONE_KINDS

    @pytest.mark.parametrize("raw", [None, "", "  ", "지어낸값", "EXECUTION!!"])
    def test_모르는_카테고리는_종전_그대로다(self, raw):
        """★§178 — 지어낸 값을 적지 않는다★ 표 밖 타입은 `system` 으로 떨어진다."""
        assert inbox_type_for_category(raw) == BOT_ALERT_TYPE

    @pytest.mark.parametrize("raw, expected", [
        ("EXECUTION", "EXECUTION"),
        ("  Stop_Loss  ", "STOP_LOSS"),
    ])
    def test_대소문자와_공백을_흘려_보내지_않는다(self, raw, expected):
        assert inbox_type_for_category(raw) == expected

    def test_적는_타입이_전부_폰_표_안이다(self):
        """서버가 적을 수 있는 값이 하나라도 표 밖이면 그 줄은 아이콘이 빈다."""
        for value in app_inbox.INBOX_TYPE_BY_CATEGORY.values():
            assert _MESSAGE_TYPE_MAP.get(value.upper()) in PHONE_KINDS

    @pytest.mark.parametrize("reason, expected", [
        ("take_profit", "target"),
        ("stop_loss", "stop_loss"),
        ("hold_line_stop", "stop_loss"),
        ("close_time", "execution"),        # 표에 없는 사유는 종전 그대로 체결이다
        ("trailing_stop", "execution"),
    ])
    def test_청산_사유가_아이콘까지_이어진다(self, reason, expected):
        """`exit_push_category` → 알림함 타입 → 폰 갈래가 한 줄로 이어지는가."""
        kind = _MESSAGE_TYPE_MAP.get(
            inbox_type_for_category(exit_push_category(reason)).upper())
        assert kind == expected


class TestEngineWiring:
    """엔진이 그 판정을 **실제로** 알림함 행에 넘기는가."""

    @pytest.fixture
    def written(self, monkeypatch):
        rows: list = []
        monkeypatch.setattr(
            app_inbox, "save_user_inbox_message",
            lambda user_id, title, content, **kw: rows.append(
                (user_id, title, kw.get("message_type"))) or True,
        )
        monkeypatch.setattr(telegram_alert, "send_telegram_alert",
                            lambda *a, **kw: True)
        return rows

    def test_기본값은_체결이다(self, written):
        """카테고리를 안 넘기는 자리(매수 체결·물타기·분할매수)의 갈래다."""
        asyncio.run(eng._notify("🎯 예약 매수 체결 — SK하이닉스", "체결가 200,000",
                                user_id=7))
        assert written == [(7, "🎯 예약 매수 체결 — SK하이닉스", "EXECUTION")]

    def test_손절_청산은_손절_갈래로_적힌다(self, written):
        asyncio.run(eng._notify("🔔 손절 청산 — 삼성전자", "청산가 60,000",
                                user_id=7,
                                category=exit_push_category("stop_loss")))
        assert written[0][2] == "STOP_LOSS"
        assert _MESSAGE_TYPE_MAP[written[0][2]] == "stop_loss"

    def test_목표수익_청산은_목표_갈래로_적힌다(self, written):
        asyncio.run(eng._notify("🎯 목표수익 도달 — 네이버", "청산가 220,000",
                                user_id=7,
                                category=exit_push_category("take_profit")))
        assert written[0][2] == "TARGET"
        assert _MESSAGE_TYPE_MAP[written[0][2]] == "target"

    def test_정지는_시스템_갈래로_적힌다(self, written):
        asyncio.run(eng._notify("🛑 서킷브레이커 정지 — 네이버", "연속 거절 3회",
                                user_id=7, category=CATEGORY_SYSTEM))
        assert written[0][2] == "SYSTEM"
        assert _MESSAGE_TYPE_MAP[written[0][2]] == "system"

    def test_주인을_모르면_한_줄도_안_적는다(self, written):
        """★§178★ 좁히기가 이 갈래를 넓히지 않았음을 못 박는다."""
        asyncio.run(eng._notify("🛑 정지", "사유", user_id=None,
                                category=CATEGORY_SYSTEM))
        assert written == []


class TestNothingIsAssumed:
    """★위 시험들은 표를 «가정» 한다 — 여기서는 양쪽 정본을 열어 잰다(§178)★"""

    def test_폰_아이콘_표에_그_셋이_실제로_서_있다(self):
        """★서버만 갈라도 폰이 그 키를 모르면 아이콘이 빈다★

        위 시험들은 백엔드 `_MESSAGE_TYPE_MAP` 까지만 본다. 그 값을 그리는 것은
        폰이므로 **폰 소스를 직접 열어** 세 갈래가 서 있는지 잰다.
        """
        tsx = (pathlib.Path(__file__).resolve().parents[2]
               / "alpha-mobile" / "app" / "notifications.tsx")
        assert tsx.exists(), f"폰 알림 화면을 못 찾았다: {tsx}"
        src = tsx.read_text(encoding="utf-8")
        for line in ("execution: 'swap-horizontal'", "target: 'trending-up'",
                     "stop_loss: 'trending-down'"):
            assert line in src, line

    def test_나중에_생긴_카테고리도_표에_들어야_한다(self):
        """★다섯을 베껴 적지 않고 `user_push` 를 훑는다★

        `CATEGORY_*` 가 여섯째로 늘어나는 날, 이 시험이 먼저 빨강이 되어 그 회차가
        `INBOX_TYPE_BY_CATEGORY` 에 한 줄을 더하게 한다. 안 더하면 그 사건은 폰에서
        파란 종(`signal`)으로 떨어져 **또 뭉개진다** — 이 조각이 없앤 그 결함이다.
        """
        import app.services.user_push as user_push

        categories = sorted({v for k, v in vars(user_push).items()
                             if k.startswith("CATEGORY_") and isinstance(v, str)})
        assert len(categories) >= 5, "훑개가 헛돌았다 — CATEGORY_* 를 못 찾았다"
        missing = [c for c in categories
                   if c not in app_inbox.INBOX_TYPE_BY_CATEGORY]
        assert missing == [], f"알림함 표에 없는 푸시 카테고리: {missing}"

    @pytest.mark.parametrize("reason, expected", [
        ("take_profit", "target"),
        ("stop_loss", "stop_loss"),
        ("hold_line_stop", "stop_loss"),
    ])
    def test_실제_DB_행으로_적히고_그_갈래로_읽힌다(self, monkeypatch, reason, expected):
        """★`TestEngineWiring` 은 저장을 가로챈다 — 여기서는 «진짜 표에» 적어 본다★

        `message_type` 은 `Message.message_type` = `String(20)` 이다. 넘치면 조용히
        잘려 `_MESSAGE_TYPE_MAP` 이 못 찾고 `system` 으로 떨어진다.
        """
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool

        import app.db.database as database
        from app.models.models import Message

        # ★한 연결을 모든 스레드가 함께 쓴다★ `_notify` 는 `asyncio.to_thread` 로
        #   저장을 부른다 — 기본 풀이면 그 스레드가 **다른 빈 메모리 DB** 를 열어
        #   「no such table」 이 나고, 실패가 조용히 False 로 삼켜진다.
        engine = create_engine("sqlite://",
                               connect_args={"check_same_thread": False},
                               poolclass=StaticPool)
        Message.__table__.create(bind=engine)
        Session = sessionmaker(bind=engine)
        monkeypatch.setattr(database, "SessionLocal", Session)
        monkeypatch.setattr(telegram_alert, "send_telegram_alert", lambda *a, **kw: True)

        asyncio.run(eng._notify("🔻 청산 — 카카오", "실현 -12,000", user_id=7,
                                category=exit_push_category(reason)))

        db = Session()
        try:
            row = db.query(Message).filter(Message.user_id == 7).one()
        finally:
            db.close()
        assert len(row.message_type) <= 20, row.message_type
        assert _MESSAGE_TYPE_MAP.get((row.message_type or "").upper()) == expected
