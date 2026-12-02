# -*- coding: utf-8 -*-
"""실전 전환 준비 상태 — 모의로 만져 본 사람이 **다음에 무엇을 해야 하는지** 안다.

★왜 이게 없으면 안 되나★ 모의투자는 "실전 전환을 결정하기 전에 만져 보라"고 있는
것인데(`paper_market_global.py` 머리말), 만져 본 다음 **넘어갈 길이 화면에
없었다.** 고객은 자기가 무엇을 갖췄고 무엇이 비어 있는지 알 수 없었다 —
증권사 키를 넣어야 하는지, 라이선스가 남았는지, 그 자산군은 아예 실거래
연결 수단이 있는지조차.

★이 응답은 사실 보고이지 투자 판단 제안이 아니다★
  · "실전으로 가라 / 지금이 좋다" 같은 말을 넣지 않는다. 그건 투자자문이다.
  · 수익 전망·기대수익을 말하지 않는다.
  · `ready` 는 **준비물이 갖춰졌다**는 뜻일 뿐, 잘 될 것이라는 뜻이 아니다.

★§178★ 모르는 것은 모른다고 한다. 연결 수단이 제품에 아직 없는 자산군은
`supported: false` 와 **사유**를 그대로 내보낸다 — "곧 됩니다" 로 덮지 않는다.

★실자금 주문 경로는 이 파일이 건드리지 않는다★ 여기는 **안내와 기록**이다.
전환을 표시해도(`mark_went_live`) 어떤 주문 권한도 열리지 않는다 — 고객이
"나는 넘어갔다" 고 남긴 사실을 적을 뿐이다.
"""
from __future__ import annotations

import logging

from sqlalchemy.orm import Session

from app.engine.paper_account import MIN_TRADES_FOR_STATS
from app.models.broker_credential import BrokerCredential
from app.models.exchange_credential import ExchangeCredential
from app.models.go_live import GoLiveTransition
from app.services import license_service
from app.services.paper_trading_service import DEFAULT_CURRENCY, MARKETS, load_account

logger = logging.getLogger(__name__)

#: 실거래 연결을 **화면 어디서** 하는가.
#: ★글로 알려주는 것만으로는 부족했다★ "설정 → 증권사 연결에서 등록합니다" 를
#:   읽은 고객은 그 화면을 스스로 찾아가야 했다. 화면이 이 값을 보고 연결 창을
#:   바로 열 수 있도록 **행동 지점**을 함께 내보낸다.
#:   `connect_broker`·`connect_exchange` 만 쓴다 — 화면이 모르는 값이 오면
#:   버튼을 만들지 않고 문구만 보여준다(없는 화면으로 보내지 않는다).
_ACTION_BY_KIND = {"broker": "connect_broker", "exchange": "connect_exchange"}

#: 실전 연결 수단이 자산군별로 어디에 저장되는가.
#: ★없는 것을 있다고 적지 않는다★ spot·futures 는 모의투자는 되지만 실거래
#:   연결 수단이 아직 제품에 없다 — 그 사실을 사유로 내보낸다(§178).
_CONNECTION = {
    "kr_stock": {
        "kind": "broker",
        "label": "증권사 계좌 연결(한국투자증권)",
        "how": "계좌번호와 실전 API 키(앱키·시크릿)를 등록합니다.",
    },
    "us_stock": {
        "kind": "broker",
        "label": "증권사 계좌 연결(한국투자증권 해외주식)",
        "how": "국내주식과 같은 계좌 연결을 씁니다. 해외주식 거래 신청은 증권사에서 따로 해야 합니다.",
    },
    "crypto": {
        "kind": "exchange",
        "label": "거래소 API 키 연결(업비트·빗썸·코인원)",
        "how": "거래소 API 키를 등록합니다. 출금 권한은 주지 마세요.",
    },
    "spot": {
        "kind": None,
        "label": "글로벌 현물 거래소 연결",
        "why_not": "글로벌 현물은 아직 실거래 연결 수단이 제품에 없습니다. 모의투자로만 연습할 수 있습니다.",
    },
    "futures": {
        "kind": None,
        "label": "글로벌 선물 거래소 연결",
        "why_not": "글로벌 선물은 아직 실거래 연결 수단이 제품에 없습니다. 모의투자로만 연습할 수 있습니다.",
    },
}

#: 국내 코인 실거래가 붙는 거래소.
_CRYPTO_EXCHANGES = ("upbit", "bithumb", "coinone")


def _req(key: str, label: str, done: bool, detail: str,
         how: str = "", blocking: bool = True, action: str = "") -> dict:
    """준비물 한 줄. `blocking=False` 면 갖추지 않아도 전환을 막지 않는다.

    `action` 은 화면이 **그 자리에서 열어 줄 수 있는 곳**이다. 빈 문자열이면
    열어 줄 곳이 없다는 뜻이고, 화면은 문구만 보여준다.
    """
    return {"key": key, "label": label, "done": bool(done),
            "detail": detail, "how": how, "blocking": blocking,
            "action": action}


def _license_requirement(db: Session, user_id: int) -> dict:
    """라이선스 — 만료된 고객은 실주문이 애초에 차단된다(`is_license_valid`).

    그 차단을 **전환 화면에서 미리 말해 준다.** 키를 다 넣고 주문을 낸 뒤에야
    "라이선스가 만료됐습니다" 를 만나는 것이 지금까지의 경로였다.
    """
    lic = license_service.get_active_license(db, user_id)
    if not lic:
        return _req("license", "유효한 라이선스",
                    False, "활성 라이선스가 없습니다.",
                    "결제 또는 라이선스 등록 후 실전 거래를 연결할 수 있습니다.")
    status = license_service.check_expiry_status(lic)
    end_str = license_service.kst_date_str(lic.end_date, fallback="만료일 미설정")
    if status["is_expired"]:
        return _req("license", "유효한 라이선스",
                    False, f"라이선스가 만료됐습니다(만료일 {end_str}).",
                    "갱신 후 실전 거래를 연결할 수 있습니다.")
    days_left = status["days_left"]
    detail = f"유효합니다(만료일 {end_str})."
    if isinstance(days_left, int) and days_left <= 7:
        # 오늘 연결해도 곧 끊긴다는 것을 지금 말한다. 남은 일수는 화면·알림과
        # 같은 자(`license_service.days_left_kst`)로 센 값이다.
        detail = f"유효하지만 {days_left}일 뒤 만료됩니다(만료일 {end_str})."
    return _req("license", "유효한 라이선스", True, detail)


def _connection_requirement(market: str) -> dict:
    """자산군별 실거래 연결 수단의 뼈대. 없는 자산군은 사유를 그대로 돌려준다."""
    conn = _CONNECTION.get(market) or {}
    if conn.get("kind") is None:
        return _req("connection", conn.get("label", "실거래 연결"),
                    False, conn.get("why_not", "실거래 연결 수단이 없습니다."))
    return _req("connection", conn["label"], False, "", conn.get("how", ""),
                action=_ACTION_BY_KIND.get(conn["kind"], ""))


def _broker_state(db: Session, user_id: int) -> dict:
    """증권사 연결 상태 — **실전 모드 키**가 있는지까지 본다.

    ★`trading_mode` 를 봐야 한다★ 증권사 모의투자 키만 넣어 둔 사람은 연결은
    돼 있지만 실전 주문이 나가지 않는다. "연결됨" 이라고만 하면 그 사람은
    무엇이 모자란지 모른 채 기다린다.
    """
    creds = (
        db.query(BrokerCredential)
        .filter(BrokerCredential.user_id == user_id,
                BrokerCredential.is_active.is_(True))
        .all()
    )
    real = [c for c in creds if _broker_is_live_ready(c)]
    return {
        "any": bool(creds),
        "real": real,
        "creds": creds,
        "paper_only": any((c.trading_mode or "").lower() != "real" for c in creds),
    }


def _broker_is_real_mode(c) -> bool:
    return (c.trading_mode or "").lower() == "real"


def _broker_is_live_ready(c) -> bool:
    """그 계정으로 실전 주문이 나갈 수 있는가 — 네 칸이 다 차야 한다."""
    return bool(_broker_is_real_mode(c) and c.encrypted_app_key
                and c.encrypted_app_secret and c.account_no)


def _broker_label(code: str) -> str:
    """「증권사 자동로그인」 목록이 쓰는 ⟪그 이름⟫ 을 그대로 쓴다.

    ★새 이름표를 만들지 않는다★ 같은 계정을 두 화면이 다른 이름으로 부르면
    고객은 그것이 같은 계정인지 가릴 수 없다. 모르는 코드는 코드 그대로
    내보낸다(지어내지 않는다 · §178).
    """
    try:
        from app.api.routes.broker_auth import BROKER_LIST
    except Exception:  # pragma: no cover - 라우트가 없는 환경
        return code or "증권사"
    return next((b["name"] for b in BROKER_LIST if b["code"] == code),
                code or "증권사")


#: 실전 주문에 필요한 칸과 그 **고객이 보는 이름**.
#: ★값은 한 글자도 싣지 않는다★ 싣는 것은 ⟪차 있는가⟫ 뿐이다 —
#:   이 저장소는 시크릿 값·앞자리를 화면·로그에 내지 않는다.
_BROKER_SLOTS = (
    ("encrypted_app_key", "API 앱키"),
    ("encrypted_app_secret", "API 시크릿"),
    ("account_no", "계좌번호"),
)


def _broker_empty_slots(c) -> list:
    """그 계정에서 **비어 있는 칸**의 이름들."""
    return [label for attr, label in _BROKER_SLOTS if not getattr(c, attr, None)]


def _broker_connection_detail(creds: list) -> str:
    """실전 주문 조건에 **무엇이 모자란가** — 칸 이름으로 말한다.

    ★왜 이게 필요했나★ 종전 한 줄은 「계좌번호 또는 실전 API 키가 비어
    있습니다」 였다 — ⟪또는⟫ 이라 고객은 셋 가운데 무엇이 비었는지 가릴 길이
    0곳이었고, 모의투자 모드 갈래는 「실전 API 키가 따로 필요합니다」 라고
    말했다. ★그 말이 참이 아닌 고객이 있다★ 웹 가입 2/3 단계는 2026-10-17
    부터 AppKey·AppSecret 을 저장하지만(`broker_auth` 의 REST 쌍)
    `trading_mode` 는 ⟪묻지 않으므로⟫ 모델 기본값 `paper` 가 그대로 선다 ⇒
    키를 이미 넣은 고객이 「실전 API 키가 따로 필요」 를 읽고 **같은 키를 다시
    넣으러 갔다**. 이제 그 고객에게는 ⟪키는 저장돼 있고 모드가 모의다⟫ 를
    그대로 적는다(§178).

    ★여러 계정이면 가장 많이 갖춰진 하나를 짚는다★ 고객은 그 하나만 채우면
    되므로, 모자란 것이 가장 적은 계정을 기준으로 말한다.
    """
    if not creds:
        return "등록된 증권사 계좌가 없습니다."

    ranked = sorted(
        creds,
        key=lambda c: (len(_broker_empty_slots(c)),
                       0 if _broker_is_real_mode(c) else 1,
                       c.id or 0),
    )
    c = ranked[0]
    name = _broker_label(c.broker_code)
    head = name if len(creds) == 1 else (
        f"등록된 증권사 계정 {len(creds)}개 가운데 가장 많이 갖춰진 {name}"
    )

    gaps = _broker_empty_slots(c)
    parts = []
    if gaps:
        parts.append("비어 있는 칸: " + " · ".join(gaps))
    if not _broker_is_real_mode(c):
        parts.append("모의투자 모드로 등록돼 있습니다")
        if not gaps:
            #: ★여기만 ⟪막다른 자리⟫ 다★ 세 칸이 다 찼는데 모드만 모의인
            #: 고객에게 "키를 등록하세요" 를 다시 말하면 거짓말이 된다.
            #: 앱에서 모드를 바꾸는 자리는 **아직 0곳**이다(웹·PC·폰 전수에서
            #: `trading_mode` 를 보내는 화면이 0건 — 2026-10-17 에 셌다).
            parts.append("앱에서 실전 모드로 바꾸는 자리는 아직 없습니다")

    if not parts:  # pragma: no cover - 네 칸이 다 차면 done 갈래로 간다
        return f"{head} 계정이 등록돼 있습니다."
    return f"{head} — " + " · ".join(parts) + "."


def _exchange_state(db: Session, user_id: int) -> list:
    return (
        db.query(ExchangeCredential)
        .filter(ExchangeCredential.user_id == user_id,
                ExchangeCredential.is_active.is_(True),
                ExchangeCredential.exchange.in_(_CRYPTO_EXCHANGES))
        .all()
    )


def _practice_requirement(perf: dict, started: bool, label: str) -> tuple:
    """그 자산군을 모의로 얼마나 만져 봤나. **사실만** 적는다.

    ★이건 우리 안전 기준이지 투자 판단이 아니다★ 청산 표본이 `MIN_TRADES_FOR_STATS`
    건에 못 미치면 승률·손익비가 통계로서 의미가 없다(`performance().reliable`
    과 같은 기준). "이 정도면 실전 가도 된다" 는 말이 아니라 "연습 기록이
    이만큼 쌓였다" 는 사실 보고다.
    """
    closed = int(perf.get("closed_trades") or 0)
    days = perf.get("days_active")
    if not started:
        detail = f"{label} 모의투자를 아직 시작하지 않았습니다."
    else:
        detail = (f"청산 {closed}건" + (f" · 연습 {days}일째" if days else "")
                  + f" (기준 {MIN_TRADES_FOR_STATS}건)")
    req = _req(
        "practice", f"{label} 모의투자 연습 기록",
        closed >= MIN_TRADES_FOR_STATS, detail,
        f"{label} 모의투자에서 매수·매도를 끝낸 거래가 {MIN_TRADES_FOR_STATS}건 쌓이면 채워집니다.",
    )
    stats = {
        "started": started,
        "closed_trades": closed,
        "days_active": days,
        #: 표본이 적으면 승률을 단정하지 않는다 — 화면은 이 값을 반드시 반영한다.
        "reliable": bool(perf.get("reliable")),
        "win_rate": perf.get("win_rate"),
    }
    return req, stats


def _transitions(db: Session, user_id: int) -> dict:
    """이 회원이 실전으로 넘어갔다고 표시한 자산군 → 그 기록."""
    rows = (
        db.query(GoLiveTransition)
        .filter(GoLiveTransition.user_id == user_id)
        .all()
    )
    return {r.market: r for r in rows}


def get_go_live_readiness(db: Session, user_id: int) -> dict:
    """실전 전환 준비 상태 — 자산군별로 **무엇이 갖춰졌고 무엇이 남았는가**.

    응답은 전부 실데이터에서 나온다. 값이 없으면 없다고 적는다(§178).
    """
    lic_req = _license_requirement(db, user_id)
    broker = _broker_state(db, user_id)
    exchanges = _exchange_state(db, user_id)
    gone = _transitions(db, user_id)

    markets = []
    for market, cfg in MARKETS.items():
        label = cfg["label"]
        acc = load_account(db, user_id, market)
        perf = acc.performance()
        started = bool(acc.trades) or bool(acc.holdings)
        practice_req, practice = _practice_requirement(perf, started, label)

        conn_req = _connection_requirement(market)
        kind = (_CONNECTION.get(market) or {}).get("kind")
        if kind == "broker":
            if broker["real"]:
                names = ", ".join(sorted({c.broker_code for c in broker["real"]}))
                conn_req["done"] = True
                conn_req["detail"] = f"연결됨({names})."
            else:
                #: ★한 갈래로 합쳤다★ 종전 세 갈래(`paper_only`·`any`·없음)는
                #: 서로 다른 ⟪뭉뚱그린⟫ 문장을 냈다. 이제 한 벌이 계정별로
                #: 비어 있는 칸을 세어 그 이름으로 말한다.
                conn_req["detail"] = _broker_connection_detail(broker["creds"])
        elif kind == "exchange":
            if exchanges:
                names = ", ".join(sorted({c.exchange for c in exchanges}))
                conn_req["done"] = True
                conn_req["detail"] = f"연결됨({names})."
            else:
                conn_req["detail"] = "등록된 거래소 API 키가 없습니다."

        reqs = [lic_req, conn_req, practice_req]
        blocking = [r["key"] for r in reqs if r["blocking"] and not r["done"]]

        #: 이미 넘어갔다고 표시한 자산군에는 "다음 할 일" 을 다시 들이밀지 않는다.
        #: ★단, 남은 준비물이 생겼으면(라이선스 만료 등) 다시 보여준다★ —
        #:  실제로 실전 주문이 막히는 상태를 "이미 갔으니 괜찮다" 로 덮으면
        #:  고객은 주문을 낼 때가 되어서야 막힌 것을 안다.
        tr = gone.get(market)
        show_next = not (tr is not None and not blocking)
        first_left = next((r for r in reqs if not r["done"]), None)

        markets.append({
            "market": market,
            "label": label,
            "currency": cfg.get("currency", DEFAULT_CURRENCY),
            "leveraged": float(cfg.get("leverage", 1.0)) > 1.0,
            #: 제품이 이 자산군의 실거래를 지원하는가. false 면 준비물을 갖춰도 못 간다.
            "supported": kind is not None,
            #: 준비물이 갖춰졌다는 뜻일 뿐, 수익이 난다는 뜻이 아니다.
            "ready": kind is not None and not blocking,
            "blocking": blocking,
            "requirements": reqs,
            "practice": practice,
            #: 고객이 이 자산군을 실전으로 넘어갔다고 표시했는가(실데이터).
            #: 표시한 적이 없으면 false — 추측해서 채우지 않는다(§178).
            "went_live": tr is not None,
            #: 표시한 시각. 화면·CS 가 같은 시계로 읽도록 KST 를 명시한다.
            "went_live_at": license_service.kst_datetime_str(tr.went_live_at) if tr else "",
            #: 다음에 할 일 한 가지 — 남은 준비물 중 첫 번째. 없으면 빈 문자열.
            "next_step": (first_left["how"] or first_left["detail"]) if (show_next and first_left) else "",
            #: 그 일을 **화면 어디서** 하는가. 빈 문자열이면 열어 줄 곳이 없다
            #: (라이선스·연습 기록처럼 창 하나로 끝나지 않는 것). 그때 화면은
            #: 문구만 보여주고 버튼을 만들지 않는다.
            "next_step_action": first_left["action"] if (show_next and first_left) else "",
        })

    return {
        "markets": markets,
        "ready_markets": [m["market"] for m in markets if m["ready"]],
        #: 고객이 실전으로 넘어갔다고 표시한 자산군.
        "live_markets": [m["market"] for m in markets if m["went_live"]],
        "license": lic_req,
        #: ★해석을 붙이지 않는다★ 화면도 이 문구를 그대로 쓰고 "지금이 기회" 같은
        #:  말을 덧붙이면 안 된다 — 투자자문이 된다.
        "notice": ("준비물이 갖춰졌다는 것은 실전 거래를 시작할 수 있다는 뜻이며, "
                   "수익을 보장하지 않습니다. 모의투자 성과는 과거 기록이고 "
                   "실전 결과와 다릅니다."),
    }


def mark_went_live(db: Session, user_id: int, market: str) -> dict:
    """고객이 "이 자산군은 실전으로 넘어갔다" 고 표시한다.

    ★이건 기록이지 권한이 아니다★ 여기서 주문이 나가지 않고, 실자금 주문 경로도
    이 행을 보지 않는다. 실주문 가능 여부는 지금처럼 라이선스·증권사 키가
    정한다 — 표시했다고 열리는 문은 하나도 없다.

    ★준비물이 안 갖춰졌으면 적지 않는다(§178)★ 준비되지 않은 상태를 "넘어감"
    으로 남기면 그 기록이 거짓이 되고, 그 거짓 기록 때문에 화면이 남은 준비물을
    숨긴다. 무엇이 모자란지 사유로 돌려준다.

    이미 표시한 자산군을 다시 표시해도 시각을 덮어쓰지 않는다 — **처음 넘어간
    시점**이 CS·환불 문의에서 근거가 되는 값이기 때문이다.
    """
    state = get_go_live_readiness(db, user_id)
    row = next((m for m in state["markets"] if m["market"] == market), None)
    if row is None:
        return {"ok": False, "reason": f"모르는 자산군입니다: {market}"}

    existing = (
        db.query(GoLiveTransition)
        .filter(GoLiveTransition.user_id == user_id,
                GoLiveTransition.market == market)
        .first()
    )
    if existing:
        return {"ok": True, "already": True, "market": market,
                "went_live_at": license_service.kst_datetime_str(existing.went_live_at),
                "message": f"{row['label']}은(는) 이미 실전 전환으로 표시돼 있습니다."}

    if not row["supported"]:
        conn = next((r for r in row["requirements"] if r["key"] == "connection"), None)
        return {"ok": False, "market": market,
                "reason": (conn or {}).get("detail") or "실거래 연결 수단이 없는 자산군입니다."}
    if not row["ready"]:
        left = [r["label"] for r in row["requirements"] if not r["done"]]
        return {"ok": False, "market": market,
                "reason": "아직 갖춰지지 않은 준비물이 있습니다: " + ", ".join(left),
                "blocking": row["blocking"]}

    #: 표시 당시 상태를 사람이 읽을 한 줄로 남긴다 — 나중에 되짚을 때 쓴다.
    conn = next((r for r in row["requirements"] if r["key"] == "connection"), None)
    snapshot = (f"{row['label']} · {(conn or {}).get('detail', '')} · "
                f"연습 청산 {row['practice'].get('closed_trades', 0)}건")[:300]

    tr = GoLiveTransition(user_id=user_id, market=market, snapshot=snapshot)
    db.add(tr)
    db.commit()
    db.refresh(tr)
    logger.info("[go-live] user=%s market=%s 전환 표시", user_id, market)
    return {"ok": True, "already": False, "market": market,
            "went_live_at": license_service.kst_datetime_str(tr.went_live_at),
            "message": f"{row['label']} 실전 전환으로 표시했습니다."}


def unmark_went_live(db: Session, user_id: int, market: str) -> dict:
    """표시를 되돌린다 — 잘못 눌렀을 때 고객이 스스로 지울 수 있어야 한다.

    지우면 남은 준비물 안내가 다시 보인다. 기록을 남겨 두는 것보다 **고객이
    자기 상태를 고칠 수 있는 것**이 중요하다.
    """
    deleted = (
        db.query(GoLiveTransition)
        .filter(GoLiveTransition.user_id == user_id,
                GoLiveTransition.market == market)
        .delete()
    )
    db.commit()
    if not deleted:
        return {"ok": True, "market": market, "message": "표시된 적이 없습니다."}
    logger.info("[go-live] user=%s market=%s 전환 표시 해제", user_id, market)
    return {"ok": True, "market": market, "message": "실전 전환 표시를 해제했습니다."}
