"""
감사 추적 서비스 (Audit Trail Service)
- append-only JSON Lines 파일 저장
- DB 저장 (OrderLog 재사용)
- S3 업로드 준비 (AWS_S3_BUCKET 환경변수 설정 시 자동 활성화)
"""
import json
import logging
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sqlalchemy.orm import Session

from app.models.models import OrderLog
from app.services.asset_class_label import asset_class_label

logger = logging.getLogger(__name__)

# 감사 로그 파일 경로
_AUDIT_LOG_DIR = Path(os.getenv("AUDIT_LOG_DIR", "logs/audit"))
_AUDIT_LOG_DIR.mkdir(parents=True, exist_ok=True)


def _get_audit_log_path() -> Path:
    """오늘 날짜 기반 감사 로그 파일 경로"""
    date_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    return _AUDIT_LOG_DIR / f"audit_{date_str}.jsonl"


def _append_to_file(record: dict) -> None:
    """JSON Lines 형식으로 append-only 파일 저장"""
    path = _get_audit_log_path()
    try:
        with open(path, "a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")
    except Exception as e:
        logger.error(f"[Audit] 파일 저장 실패: {e}")


def _save_to_db(db: Optional[Session], record: dict, user_id: int, order_number: Optional[str]) -> None:
    """DB에 감사 로그 저장 (OrderLog 테이블)"""
    if db is None:
        return
    try:
        log = OrderLog(
            order_number=order_number,
            user_id=user_id,
            action=record.get("action", "AUDIT"),
            message=json.dumps(record, ensure_ascii=False),
        )
        db.add(log)
        db.commit()
    except Exception as e:
        logger.error(f"[Audit] DB 저장 실패: {e}")
        db.rollback()


def _upload_to_s3(record: dict) -> None:
    """S3 업로드 (AWS_S3_BUCKET 환경변수 설정 시 활성화)"""
    bucket = os.getenv("AWS_S3_BUCKET")
    if not bucket:
        return  # S3 미설정 시 스킵

    try:
        import boto3  # type: ignore

        s3 = boto3.client(
            "s3",
            region_name=os.getenv("AWS_REGION", "ap-northeast-2"),
            aws_access_key_id=os.getenv("AWS_ACCESS_KEY_ID"),
            aws_secret_access_key=os.getenv("AWS_SECRET_ACCESS_KEY"),
        )
        date_str = datetime.now(timezone.utc).strftime("%Y/%m/%d")
        ts = record.get("timestamp", datetime.now(timezone.utc).isoformat())
        key = f"audit/{date_str}/{ts}_{record.get('user_id', 'unknown')}.json"

        s3.put_object(
            Bucket=bucket,
            Key=key,
            Body=json.dumps(record, ensure_ascii=False).encode("utf-8"),
            ContentType="application/json",
        )
        logger.debug(f"[Audit] S3 업로드 완료: s3://{bucket}/{key}")
    except ImportError:
        logger.warning("[Audit] boto3 미설치 — S3 업로드 건너뜀")
    except Exception as e:
        logger.error(f"[Audit] S3 업로드 실패: {e}")


def log_order_audit(
    user_id: int,
    action: str,
    symbol: str,
    qty: int,
    price: float,
    order_id: Optional[str] = None,
    result: Optional[str] = None,
    strategy: Optional[str] = None,
    ip: Optional[str] = None,
    session_id: Optional[str] = None,
    db: Optional[Session] = None,
) -> dict:
    """
    주문 감사 로그 기록 (변경 불가능 append-only)

    Args:
        user_id:    사용자 ID
        action:     동작 (BUY / SELL / CANCEL / MODIFY / LOGIN / etc.)
        symbol:     종목 코드
        qty:        수량
        price:      가격
        order_id:   주문 번호 (옵션)
        result:     결과 (SUCCESS / FAILED / PENDING)
        strategy:   전략명 (옵션)
        ip:         클라이언트 IP (옵션)
        session_id: 세션 ID (옵션)
        db:         SQLAlchemy 세션 (DB 저장 시 필요)

    Returns:
        감사 레코드 dict
    """
    now = datetime.now(timezone.utc)
    record = {
        "timestamp": now.isoformat(),
        "user_id": user_id,
        "action": action,
        "symbol": symbol,
        "qty": qty,
        "price": price,
        "order_id": order_id,
        "result": result,
        "strategy": strategy,
        "ip": ip,
        "session_id": session_id,
    }

    # 1. 파일 저장 (append-only)
    _append_to_file(record)

    # 2. DB 저장
    _save_to_db(db, record, user_id, order_id)

    # 3. S3 업로드 (환경변수 설정 시)
    _upload_to_s3(record)

    logger.info(
        f"[Audit] user={user_id} action={action} symbol={symbol} "
        f"qty={qty} price={price} result={result}"
    )
    return record


def get_audit_logs_today() -> list[dict]:
    """오늘 감사 로그 전체 반환"""
    path = _get_audit_log_path()
    if not path.exists():
        return []
    records = []
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                try:
                    records.append(json.loads(line))
                except json.JSONDecodeError:
                    pass
    return records


def get_audit_logs(
    *, days: int = 7, action: Optional[str] = None,
    user_id: Optional[int] = None, limit: int = 500,
) -> list[dict]:
    """기간 + 동작 필터링 — 최근 N 일 감사 로그."""
    from datetime import timedelta
    base = _get_audit_log_path().parent   # 감사 로그 디렉토리
    if not base.exists():
        return []
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)

    records: list[dict] = []
    # 최근 N+1 일 파일 스캔
    for i in range(days + 1):
        d = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        path = base / f"audit_{d}.jsonl"
        if not path.exists():
            continue
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                except json.JSONDecodeError:
                    continue
                # 시각 필터
                try:
                    ts = datetime.fromisoformat(rec.get("timestamp", "").replace("Z", "+00:00"))
                    if ts < cutoff:
                        continue
                except Exception:
                    pass
                # action 필터
                if action and rec.get("action") != action:
                    continue
                # user 필터
                if user_id is not None and rec.get("user_id") != user_id:
                    continue
                records.append(rec)

    records.sort(key=lambda r: r.get("timestamp", ""), reverse=True)
    return records[:limit]


def record_audit(
    db: Optional[Session],
    *,
    user_id: int,
    action: str,
    instance_id: Optional[int] = None,
    meta: Optional[dict] = None,
):
    """예약매매·인스턴스 조작을 «본인 타임라인» 에 남긴다.

    Why: 다섯 호출부(`routes/scheduled_strategy.py` 넷 · `routes/instances.py` 하나)가
    2026-09-19 까지 **없는 이름**을 import 하고 있었고, 바로 아래 `except Exception: pass`
    가 그 ImportError 를 삼켰다 — 고객이 예약매매를 일시정지/재개/조건변경/거래소변경
    해도 `/api/audit/my-timeline` 에는 **한 줄도 남지 않았다**(같은 병이
    `wild_sniper._notify` · `scheduled_strategy_engine:3790` 에 이어 세 번째다).

    쓰는 표는 `UserActivityEvent` **한 벌**이고 쓰는 함수도
    `user_activity.record_activity` **한 벌**이다 — 따로 쓰면 어드민 행동 분석과
    고객 타임라인이 서로 다른 장부를 보게 된다. 그 함수가 실패를 스스로 삼키므로
    (메인 흐름 영향 X) 여기서 더 감싸지 않는다.
    """
    from app.services.user_activity import record_activity

    if db is None:
        logger.warning("[Audit] db 세션이 없어 타임라인에 남기지 못했다: action=%s user=%s", action, user_id)
        return None

    payload = dict(meta or {})
    if instance_id is not None:
        payload.setdefault("instance_id", instance_id)
    feature = str(payload.get("symbol") or "")
    return record_activity(db, user_id, action, feature=feature, metadata=payload)


# ── 체결 한 줄의 수량·가격 — ★단위와 통화를 지어내지 않는다(§178)★ ──────────────
# ★무엇이 거짓이었나(2026-10-01 · 조각 ᵈʳᵛ-ᵗˡⁿᶠˡˡᶜᵘʳ · 돌려서 쟀다 · 추측 0건)★
#   「📜 내 기록」 타임라인의 체결 줄은 자산군을 **두 개만** 알아봤다 ::
#     · 수량 `f" {qty}주" if ac == "stock" else f" {qty}"`
#     · 가격 `f"체결 {int(price):,}원" if ac in ("stock","us_stock") else f"체결 {price}"`
#   그래서 돌려 보면 이렇게 적힌다(왼쪽이 실제·오른쪽이 참값) ::
#     us_stock   「3 / 체결 185원」          ← 참값 「3주 @ $185.32」
#       ★통화가 틀렸고(달러를 원으로) `int()` 가 센트를 버려 금액도 틀렸다★
#     spot       「0.0031 / 체결 43210.5」   ← 참값 「0.0031개 @ $43,210.50」
#     futures    「0.5 / 체결 2415.75」      ← 참값 「0.5개 @ $2,415.75」
#     crypto     「0.0031 / 체결 94350000.0」← 참값 「0.0031개 @ 94,350,000원」
#   `stock` 만 종전과 똑같다(「10주 / 체결 60,000원」) — 그 한 갈래로 쟀기에 살아남았다.
#
# ★왜 서버가 고쳐야 하나★ 폰은 제 쪽에서 같은 거짓을 이미 없앴다
#   (`alpha-mobile/src/lib/fillAmountText.ts` — 「달러 체결에 「원」을 붙이는 것이
#   이 함수가 없애는 거짓이다」). 그런데 이 두 줄은 **서버가 완성해 보내는 글자**라
#   PC `components/logs/MyLogsPanel.tsx:970` 과 폰 `app/timeline.tsx:283` 이
#   둘 다 `{item.subtitle}` 를 **그대로** 그린다 — 서버가 고쳐야 바뀐다.
#
# ★이름표·표를 새로 짓지 않았다★ 자산군별 `integer_qty`·`currency` 는 백엔드 정본
#   `paper_trading_service.MARKETS` 를 읽고, 적는 꼴은 `paper_fill` 의 세 함수
#   (`format_qty`·`qty_unit`·`format_money`)를 그대로 쓴다 — 모의체결 결과문·계좌
#   안내가 쓰는 그 한 벌이다. 국내 선물·옵션의 「계약」·「pt」도 이 저장소가 이미
#   쓰는 글자다(`engine/scheduled_strategy_engine.py:3119` · 폰 `scheduledPriceText`).

#: 감사 로그가 적는 자산군 이름 → `MARKETS` 키. 국내주식만 이름이 다르다.
_MARKET_KEY = {"stock": "kr_stock"}

#: `MARKETS` 밖인 국내 선물·옵션 — 정수 「계약」 수량에 지수(「pt」)다.
_KR_DERIVATIVES = ("kr_futures", "kr_options")


def _fill_qty_text(qty: object, asset_class: object) -> str:
    """체결 수량 + 단위. ★모르는 자산군에는 단위를 안 붙인다(§178)★

    폰 `fillQtyText` 와 같은 규칙이다 — 자산군을 알면 그 단위로, 모르면 **수만** 적는다.
    「주」·「개」를 찍어 두면 코인 0.0031 BTC 가 「0.0031주」 로 읽힌다.
    """
    try:
        v = float(qty)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return f"{qty}"
    ac = str(asset_class or "").strip().lower()
    from app.engine.paper_fill import format_qty, qty_unit
    if ac in _KR_DERIVATIVES:
        return f"{format_qty(v, True)}계약"
    from app.services.paper_trading_service import MARKETS
    cfg = MARKETS.get(_MARKET_KEY.get(ac, ac))
    if cfg is None:
        return f"{qty}"
    integer_qty = bool(cfg["integer_qty"])
    return f"{format_qty(v, integer_qty)}{qty_unit(integer_qty)}"


def _fill_price_text(price: object, asset_class: object) -> str:
    """체결 가격 + 통화. ★모르는 자산군에는 통화를 안 붙인다(§178)★

    폰 `fillPriceText` 와 같은 규칙이다. 달러 체결에 「원」을 붙이지 않고, 모르는
    줄에는 통화를 지어내지 않는다(지수표기만 편다 — 고객이 못 읽는다).
    """
    try:
        v = float(price)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return f"{price}"
    ac = str(asset_class or "").strip().lower()
    if ac in _KR_DERIVATIVES:
        return f"{v:,.2f}pt"
    from app.services.paper_trading_service import MARKETS, DEFAULT_CURRENCY
    cfg = MARKETS.get(_MARKET_KEY.get(ac, ac))
    if cfg is None:
        return f"{v:,.8f}".rstrip("0").rstrip(".") or "0"
    from app.engine.paper_fill import format_money
    return format_money(v, str(cfg.get("currency", DEFAULT_CURRENCY)))


# ── 감사 기록이 «자산군을 한 줄도 안 적는다» — 되찾아 읽는다 ────────────────────
#
# ★무엇이 거짓이었나(2026-10-01 · 조각 ᵈʳᵛ-ᵗˡⁿᶠˡˡᶜᵘʳ¹ · 실데이터로 쟀다 · 추측 0건)★
#   바로 위 `_fill_qty_text`·`_fill_price_text` 는 `asset_class` 를 받아 단위·통화를
#   가른다. 그런데 그 값을 **감사 기록이 안 들고 있다** ::
#     · `log_order_audit` 이 적는 칸은 열하나뿐이고(`:124~135`) 그 안에 `asset_class`
#       가 **없다** · 유일한 실주문 호출부 `_audit_real_order`
#       (`engine/scheduled_strategy_engine.py:4004` — 호출 스물한 자리가 다 여기로 모인다)
#       도 안 넘긴다.
#     · 실제 파일로 셌다 :: `logs/audit/*.jsonl` **4,889줄 중 `asset_class` 0줄**.
#   그래서 운영에서 「📜 내 기록」 체결 줄은 `cfg is None` 갈래로 떨어져 ::
#       「005930 매수 100 / 체결 10,000」  ← ★단위 0건 · 통화 0건★
#   앞 조각이 세운 두 함수가 **한 번도 제 일을 못 했다**(§178 — 고친 것처럼 적지 않는다).
#   덤으로 자산군 칩(`present_assets`)도 체결 줄에서는 늘 비어, 고객이 「해외주식만」
#   으로 제 기록을 좁힐 길이 없었다.
#
# ★왜 쓰는 쪽을 고치나 — 주문 경로를 안 건드린다★ 적는 쪽을 고치면 호출 스물한 자리
#   (실주문 전송 경로)를 건드리고, 그래도 **이미 쌓인 4,889줄은 영영 모른다.** 읽는
#   쪽에서 되찾으면 ⑴ 주문 경로 0줄 ⑵ 지난 기록까지 같이 고쳐진다.
#
# ★단서는 이미 기록 안에 있다★ `_audit_real_order` 가 `strategy` 칸에
#   `f"ScheduledStrategy#{strategy_id} venue={venue}"` 를 적어 둔다. 그 번호의
#   `ScheduledStrategy.asset_class` 가 **NOT NULL 정본**이다(`models.py:551`).
#
# ★없는 값을 지어내지 않는다(§178)★ 번호가 안 적힌 기록(`futures_strategy.py:114`
#   의 `FUTURES_STRATEGY_LIVE_CONSENT` 처럼 꼴이 다른 줄) · 지워진 전략 · DB 가 죽은
#   회(운영이 지금 그렇다 — Neon 쿼터)에는 **종전 그대로** 통화를 안 붙인다.
#
# ★남의 전략을 긁지 않는다★ 조회에 `user_id` 를 같이 걸어, 번호가 겹쳐도 다른 회원의
#   자산군이 내 기록에 들어오지 않는다.

_AUDIT_STRATEGY_RE = re.compile(r"ScheduledStrategy#(\d+)")


def _audit_strategy_id(rec: dict) -> Optional[int]:
    """감사 기록의 `strategy` 칸에서 예약매매 번호. 없으면 None(지어내지 않는다)."""
    m = _AUDIT_STRATEGY_RE.search(str(rec.get("strategy") or ""))
    return int(m.group(1)) if m else None


def _strategy_asset_classes(records: list[dict], user_id: int) -> dict:
    """기록 더미에 적힌 예약매매 번호 → `asset_class`. ★한 번만 묻는다★

    낱줄마다 묻지 않고 번호를 모아 `IN` 한 번으로 받는다(한 화면에 200줄까지 온다).
    실패하면 빈 표를 돌려준다 — 타임라인은 종전과 똑같이 뜬다(통화만 안 붙는다).
    """
    ids = {sid for sid in (_audit_strategy_id(r) for r in records) if sid}
    if not ids:
        return {}
    from app.db.database import SessionLocal
    from app.models.models import ScheduledStrategy

    db = SessionLocal()
    try:
        rows = (
            db.query(ScheduledStrategy.id, ScheduledStrategy.asset_class)
            .filter(
                ScheduledStrategy.id.in_(ids),
                ScheduledStrategy.user_id == user_id,
            )
            .all()
        )
        return {int(sid): str(ac) for sid, ac in rows if ac}
    except Exception as exc:  # noqa: BLE001 — 타임라인이 DB 때문에 비면 안 된다
        logger.warning("[Timeline] 예약매매 자산군 조회 실패(통화 생략): %s", exc)
        return {}
    finally:
        try:
            db.close()
        except Exception:  # noqa: BLE001
            pass


# ── 🏷️ 체결 줄의 «무슨 종목인가» — 두 화면이 쓸 한 벌 ────────────────────────
#
# ★고객이 읽던 것(2026-10-02 · 실로그로 셌다 · 추측 0건)★ 감사 기록의 `symbol` 은
#   **종목코드**다(`log_order_audit` 의 열한 칸에 이름 칸이 0개다). 그 값이 🔔 알림함
#   본문에 가공 없이 그대로 서서, 국내주식 고객은 「005930 10주 @ 70,000원」 을 읽었다 —
#   제 알림함에서 **무슨 종목을 샀는지** 를 코드로 외워야 알 수 있었다.
#   ★지어낸 걱정이 아니다★ `logs/audit/*.jsonl` 의 BUY·SELL **4,903줄** 중
#   **894줄**이 여섯자리 숫자 코드다(전부 `005930`). 해외·코인 줄(`AAPL`·`KRW-BTC`)은
#   티커가 고객이 쓰는 그 말이라 손대지 않는다.
#
# ★이름을 «지어내지» 않는다 — 고객이 제 손으로 적어 둔 그 이름을 쓴다(§178)★
#   예약매매 행에는 `ScheduledStrategy.symbol_name` 이 있고(「표시용 이름('삼성전자')」
#   — `models.py:553`), 고객이 전략 카드·목록에서 **이미 보는 그 글자**다. 외부
#   종목명 조회(`kr_stock_search.resolve_name`)를 쓰지 않는 까닭은 그것이 KRX 조달에
#   매달려 있어(첫 조달 실측 60~90초) 알림함 한 화면이 거기 묶이기 때문이다.
#
# ★코드를 버리지 않는다★ 「삼성전자(005930)」 꼴로 **이름과 코드를 함께** 적는다 —
#   고객센터에 물을 때 쓰는 값이 코드이고, 종전에 그 줄을 코드로 외워 둔 고객의
#   읽는 법도 그대로 남는다.
#
# ★한 번만 묻는다★ 옆자리 `_strategy_asset_classes` 와 같은 꼴로 번호를 모아 `IN`
#   한 번으로 받는다(한 화면에 200줄까지 온다). 실패하면 빈 표 — 종전과 똑같이
#   코드만 선다(이름이 없다고 줄이 사라지지 않는다).


def _strategy_symbol_names(records: list[dict], user_id: int) -> dict:
    """기록 더미에 적힌 예약매매 번호 → ``(종목코드, 표시용 이름)``. ★한 번만 묻는다★

    이름이 빈 행은 아예 담지 않는다 — 부르는 쪽이 「모른다」와 「빈 이름」을 가를
    일이 없게 한다(§178).
    """
    ids = {sid for sid in (_audit_strategy_id(r) for r in records) if sid}
    if not ids:
        return {}
    from app.db.database import SessionLocal
    from app.models.models import ScheduledStrategy

    db = SessionLocal()
    try:
        rows = (
            db.query(ScheduledStrategy.id, ScheduledStrategy.symbol,
                     ScheduledStrategy.symbol_name)
            .filter(
                ScheduledStrategy.id.in_(ids),
                ScheduledStrategy.user_id == user_id,
            )
            .all()
        )
        return {int(sid): (str(sym or ""), str(name).strip())
                for sid, sym, name in rows if name and str(name).strip()}
    except Exception as exc:  # noqa: BLE001 — 알림함이 DB 때문에 비면 안 된다
        logger.warning("[알림] 예약매매 종목명 조회 실패(코드만 표시): %s", exc)
        return {}
    finally:
        try:
            db.close()
        except Exception:  # noqa: BLE001
            pass


def _symbol_name(symbol: object, sid_names: dict | None,
                 strategy_id: object = None) -> str:
    """이 기록의 종목 **이름만** — 모르면 ``""``. ★판정은 여기 한 곳이다★

    ★순수 함수다★ DB 를 모른다(표는 `_strategy_symbol_names` 가 한 번에 만든다).
    ★엉뚱한 이름을 붙이지 않는다(§178)★ 그 전략 행의 `symbol` 이 이 기록의 코드와
    **같을 때만** 이름을 쓴다 — 전략의 종목이 뒤에 바뀌었으면 옛 체결 줄에 새 이름이
    서면 안 된다. 이름이 코드와 같은 행(이름을 안 적은 고객)도 종전 그대로 둔다.

    ★왜 이름만 따로 내는가★ 🔔 알림함은 **본문 한 줄**이라 「{이름}({코드})」 가
    맞고(`_symbol_text`), 「📜 내 기록」 표의 「종목」 칸은 **560px 서랍의 다섯 칸
    중 하나**라 이름과 코드를 위아래로 나눠 그린다(이웃 「매매 로그」 탭이 이미
    그렇게 그린다 — `MyLogsPanel.tsx`). 두 화면이 **같은 판정**을 쓰게 두고 꼴만
    각자 고른다.
    """
    code = str(symbol if symbol is not None else "").strip()
    if not code:
        return ""
    try:
        key = int(strategy_id)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return ""
    pair = (sid_names or {}).get(key)
    if not pair:
        return ""
    sym, name = pair
    if not name or name == code or str(sym or "").strip() != code:
        return ""
    return name


def _symbol_text(symbol: object, sid_names: dict | None,
                 strategy_id: object = None) -> str:
    """체결 줄에 적을 종목 — 이름을 알면 「{이름}({코드})」, 모르면 **코드 그대로**.

    판정은 `_symbol_name` 한 곳이 쥔다 — 꼴만 여기서 짓는다.
    """
    code = str(symbol if symbol is not None else "").strip()
    if not code:
        return code
    name = _symbol_name(code, sid_names, strategy_id)
    return f"{name}({code})" if name else code


def get_user_timeline(
    *,
    user_id: int,
    days: int = 7,
    asset_class: Optional[str] = None,
    instance_id: Optional[int] = None,
    event_types: Optional[list[str]] = None,
    limit: int = 200,
    present_assets: Optional[set] = None,
    present_events: Optional[set] = None,
) -> list[dict]:
    """v14 명세서 3.3.1 — 본인 전략/체결 타임라인.

    file-based 주문 감사(BUY/SELL/CANCEL) + UserActivityEvent (STRATEGY_*, scheduled_*) 머지.
    시간 역순 정렬 + 필터.

    ★`present_assets` — «이 고객의 기록에 실제로 있는 자산군» 을 담아 준다★
    (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ)

    빈 `set()` 을 넘기면 여기에 채워 넣는다. 왜 반환값이 아니라 out-파라미터인가 —
    이 함수를 `== []` 로 견주는 시험이 열 곳 넘게 있어(`tests/test_user_timeline.py` ·
    `tests/test_audit_record_audit.py`) 반환 꼴을 바꾸면 그쪽이 통째로 깨진다.
    안 넘기면 **종전과 한 줄도 다르지 않다**(수집 자체를 안 한다).

    ★잣대는 매매일지 `asset_classes` 와 한 벌이다★ 기간(`days`)·`instance_id` 는
    적용하고 **자산군 셀렉트는 빼고** 센다 — 좁힌 뒤에 세면 고른 갈래가 목록에서
    빠져 「전체」로 되돌아갈 칩이 사라진다(`trade_logs.py:180` 의 같은 주석).
    ★그래서 창(`limit`)에 잘리기 **전에** 센다★ `timeline[:limit]` 뒤에 세면 페이지
    밖으로 밀린 갈래의 칩이 사라져, 고객이 제 기록을 좁힐 길을 잃는다.

    ★`present_events` — «이 고객의 기록에 실제로 있는 구분» 을 담아 준다★
    (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ)

    `present_assets` 와 **같은 out-파라미터 꼴**이고 까닭도 같다(반환 꼴을 `== []` 로
    견주는 시험이 열 곳 넘는다). 잣대도 한 벌이다 — 셀렉트 두 칸(`asset_class` ·
    `event_types`)을 **빼고** 센다. 좁힌 뒤에 세면 고른 갈래가 목록에서 빠져 [전체] 로
    되돌아갈 칸이 사라진다.

    ★한 자리만 잣대가 갈린다 — 적어 둔다(§178 · 추측 0건)★ DB 쪽 목록은 `instance_id`
    를 **안 적용한다**. 그 값은 `metadata_json` 안이라 SQL 로 못 걸리고, 파이썬 루프에서
    세면 `event_types` 가 SQL 에 걸린 회에 이미 좁혀진 줄만 남는다(그래서 아래는 별도
    `distinct` 조회다 — `.limit(1000)` 창에도 안 걸린다). 파일 쪽 루프는 `present_assets`
    와 **같은 자리**에서 세므로 `instance_id` 가 적용된다.
    지금 `instance_id` 를 타임라인에 보내는 화면은 **0곳**이다(2026-09-30 · `git grep`
    으로 셌다 — PC `fetchMyTimeline` 은 `days`·`limit`·`before`·`asset_class` 넷만,
    폰 `getMyTimeline` 부르는 두 자리도 같다). 보내는 화면이 생기면 이 자리가 먼저다.
    """
    from datetime import timedelta
    from app.db.database import SessionLocal
    from app.models.models import UserActivityEvent

    timeline: list[dict] = []

    # 1) file-based 주문 감사
    file_records = get_audit_logs(days=days, user_id=user_id, limit=1000)
    # ★기록이 안 적어 둔 자산군을 예약매매 번호로 되찾는다★ (조각 ᵈʳᵛ-ᵗˡⁿᶠˡˡᶜᵘʳ¹)
    #   위 `_strategy_asset_classes` 머리말이 왜 읽는 쪽인지 적어 두었다.
    _sid_assets = _strategy_asset_classes(file_records, user_id)
    # ★「종목」 칸이 코드만 찍던 자리★ (조각 ᵈʳᵛ-ᵗˡˢʸᵐⁿᵐ · 앞 회차 ㈏)
    #   감사 기록의 `symbol` 은 코드다(`log_order_audit` 에 이름 칸이 0개다) — 🔔
    #   알림함은 `cb610bd23` 계열에서 이름을 되찾았는데 「📜 내 기록」 표는 그대로
    #   「005930」 이었다. **같은 표**(`_strategy_symbol_names`)를 한 번만 묻는다.
    _sid_names = _strategy_symbol_names(file_records, user_id)
    for r in file_records:
        meta = r.get("meta") or {}
        # 기록에 직접 적힌 값이 **먼저**다 — 되찾은 값은 비었을 때만 쓴다
        # (뒷날 적는 쪽이 `asset_class` 를 싣기 시작하면 그것이 정본이다).
        ac = (
            meta.get("asset_class")
            or r.get("asset_class")
            or _sid_assets.get(_audit_strategy_id(r) or -1)
        )
        iid = meta.get("instance_id") or r.get("instance_id")
        # ★순서를 바꿨다 — «센다» 가 «좁힌다» 앞에 와야 한다★ (조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ)
        #   종전에는 `asset_class` 검사가 맨 앞이었다. 그 자리에서 세면 「코인 현물」로
        #   좁힌 회에 present 가 `{crypto}` 하나뿐이라 되돌아갈 칩이 사라진다.
        if instance_id is not None and iid != instance_id:
            continue
        if present_assets is not None and ac:
            present_assets.add(ac)
        action = r.get("action", "?")
        # ★구분도 «좁히기 전에» 센다 — 위 자산군과 같은 자리다★ (조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ)
        #   `asset_class`·`event_types` 두 셀렉트 앞에 있어야 「거절」로 좁힌 회에
        #   그 갈래가 목록에서 빠지지 않는다(§178 — 되돌아갈 칸을 없애지 않는다).
        if present_events is not None and action and action != "?":
            present_events.add(action)
        if asset_class and ac != asset_class:
            continue
        if event_types and action not in event_types:
            continue
        sym = r.get("symbol", "")
        qty = r.get("quantity") or r.get("qty")
        price = r.get("price")
        title = f"{sym} {_action_label(action)}".strip()
        subtitle = ""
        # ★«막혀서 안 나간» 줄은 「체결」이 아니다 — 위 `is_blocked_result` 머리말★
        #   (2026-10-02 · 조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㈏) 종전에는 이 두 줄이 `result` 를
        #   **아예 안 읽어서** `BLOCKED_LIMIT` 기록이 ★「005930 매수 10주 /
        #   체결 70,000원」★ 으로 섰다 — 수량·금액은 «내려던» 값이고 주문은 0건
        #   나갔다. 라이선스 갈래(`qty=0`·`price=0`)는 수량 칸이 비어 제목만
        #   「매수」였고, 사유는 두 줄 어디에도 0글자였다.
        if is_blocked_result(r.get("result")):
            # 수량은 안 적는다 — 체결 수량이 아니다(🔔 알림함과 같은 까닭).
            title += " 차단"
            subtitle = _blocked_reason(r.get("result") or "")
        else:
            if qty:
                title += f" {_fill_qty_text(qty, ac)}"
            if price:
                try:
                    subtitle = f"체결 {_fill_price_text(price, ac)}"
                except Exception:
                    subtitle = ""
            else:
                # ★«체결이 아닌» 행의 보충줄이 빈 칸이었다 — 아래 `_result_text` 머리말★
                #   (2026-10-02 · 조각 ᵈʳᵛ-ᵃᶜᵗⁿˡᵃᵇᵉˡ¹ ㈏) `qty=0`·`price=0` 인 행
                #   (사전동의)은 제목만 섰고 사유가 0글자였다. 🔔 알림함과 **같은 표**를
                #   쓰므로 한 사건을 두 화면이 다른 말로 부르지 않는다.
                #   ★표 밖의 값은 종전처럼 빈 칸이다(§178)★
                subtitle = _result_text(r.get("result"))
        timeline.append({
            "ts": r.get("timestamp"),
            "type": action,
            # ★`symbol` 은 코드 그대로다 — 기계가 읽는 칸이다(🔔 알림함과 같은 까닭)★
            #   이름은 **새 칸**으로 따로 보낸다. 모르면 `""` 라, 낡은 화면·이름을
            #   안 적은 고객은 종전과 한 글자도 같다(§178).
            "symbol": sym,
            "symbol_name": _symbol_name(sym, _sid_names, _audit_strategy_id(r)),
            "asset_class": ac,
            "instance_id": iid,
            "title": title,
            "subtitle": subtitle,
            "raw": r,
        })

    # 2) UserActivityEvent (STRATEGY_PAUSE/RESUME, scheduled_register, onboarding 등)
    db = SessionLocal()
    try:
        since = datetime.now(timezone.utc) - timedelta(days=days)
        q = (
            db.query(UserActivityEvent)
            .filter(
                UserActivityEvent.user_id == user_id,
                UserActivityEvent.occurred_at >= since,
            )
        )
        # ★내부 장부 행은 고객 기록이 아니다 — 여기서 걸러 낸다★
        #   `UserActivityEvent` 는 «고객 행동» 과 «서버가 저에게 적는 중복방지 장부» 를
        #   **한 표에** 담는다. 종전에는 이 조회가 유형을 가리지 않아 만료안내 장부가
        #   고객 「📜 내 기록」에 그대로 얹혔다 — 제목은 영문 원문(`license_remind_d7`),
        #   「종목」 칸에는 만료주기 딱지(`license:12:2026-10-15`), 그리고 **안 보낸**
        #   임계값까지(`_mark_stale_thresholds`) 일어난 일처럼 섰다(§178).
        #   앞자리 한 벌은 그 행을 **만드는 쪽**(`license_reminder`)이 갖는다 —
        #   여기 베껴 두면 새 임계값이 생길 때 두 곳이 갈린다.
        #   ★거르는 이유가 «이름표가 없다» 가 아니다★ 이름 없는 유형을 통째로 숨기면
        #   고객이 정말 한 일도 말없이 사라진다. 그러므로 **내부 장부로 증명된 것만**
        #   가린다 — 이름표 없는 고객 행동은 종전처럼 영문이라도 보인다(뒷 회차가 이름을
        #   붙일 자리다).
        #   ★SQL 에서 거르는 이유★ 아래 `.limit(1000)`·`limit` 이 장부 행에 먹히면
        #   고객의 진짜 줄이 창 밖으로 밀려난다(한 만료주기에 최대 열 줄이다).
        from app.services.license_reminder import LEDGER_EVENT_PREFIXES
        for _prefix in LEDGER_EVENT_PREFIXES:
            q = q.filter(~UserActivityEvent.event_type.like(f"{_prefix}%"))
        # ★구분 목록은 «좁히기 전» 의 `q` 에서 따로 센다★ (조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ)
        #   여기까지의 `q` 는 «나 · 기간 · 장부행 제외» 셋만 걸린 것이다 — 아래
        #   `event_types` 셀렉트가 붙기 **전**이라 「매수정지」로 좁힌 회에도
        #   되돌아갈 갈래가 다 남는다.
        #   ★`distinct` 로 따로 묻는 까닭★ 아래 `.limit(1000)` 창에 안 걸린다 —
        #   루프 안에서 세면 창 밖으로 밀린 갈래의 칸이 사라져, 90일을 켠 고객이
        #   제 기록을 좁힐 길을 잃는다(자산군 쪽이 창 «전에» 세는 것과 같은 까닭).
        #   ★§178 — 값을 고쳐 적지 않는다★ 이름표 표(`_event_title`) 밖의 값도
        #   **원문 그대로** 담는다. 화면이 표에서 못 찾으면 원문을 그대로 적는다.
        if present_events is not None:
            for (_t,) in q.with_entities(UserActivityEvent.event_type).distinct().all():
                if _t:
                    present_events.add(_t)
        if event_types:
            q = q.filter(UserActivityEvent.event_type.in_(event_types))
        events = q.order_by(UserActivityEvent.occurred_at.desc()).limit(1000).all()
        for ev in events:
            meta: dict = {}
            try:
                if ev.metadata_json:
                    meta = json.loads(ev.metadata_json) or {}
            except Exception:
                meta = {}
            ac = meta.get("asset_class")
            iid = meta.get("instance_id")
            # 위 파일 루프와 **같은 순서**다 — 좁히기 전에 센다.
            if instance_id is not None and iid != instance_id:
                continue
            if present_assets is not None and ac:
                present_assets.add(ac)
            if asset_class and ac != asset_class:
                continue
            sym = _event_symbol(ev.event_type, ev.feature, meta)
            # ★이쪽은 번호로 되찾지 않는다 — 기록이 **직접 적어 둔** 이름만 쓴다(§178)★
            #   이 줄들의 종목은 `meta["symbol"]`·`feature` 에서 오고 예약매매 번호가
            #   없는 갈래가 섞여 있다. 적혀 있지 않으면 종전처럼 코드만 선다.
            _nm = str(meta.get("symbol_name") or "").strip()
            timeline.append({
                "ts": ev.occurred_at.isoformat() if ev.occurred_at else None,
                "type": ev.event_type,
                "symbol": sym,
                "symbol_name": _nm if (sym and _nm != sym) else "",
                "asset_class": ac,
                "instance_id": iid,
                "title": _event_title(ev.event_type, sym, meta),
                "subtitle": _event_subtitle(ev.event_type, meta, ev.feature),
                "raw": {"feature": ev.feature, "meta": meta},
            })
    finally:
        db.close()

    timeline.sort(key=lambda x: x.get("ts") or "", reverse=True)
    return timeline[:limit]


def _action_label(action: str) -> str:
    """감사 기록의 `action` → 고객이 읽는 말. ★표 밖의 값은 원문 그대로다(§178)★

    ★영문 내부 이름이 고객 기록에 그대로 찍히던 자리(2026-10-02 · 실파일로 셌다)★
      이 표는 다섯 줄이었는데, `log_order_audit` 을 부르는 자리는 **둘**이고 그 둘이
      적는 `action` 은 넷이다 ::
        · `engine/scheduled_strategy_engine.py:4011` `_audit_real_order` → BUY/SELL/CANCEL
        · `api/routes/futures_strategy.py:116` → ★`FUTURES_STRATEGY_LIVE_CONSENT`★
      그 넷째가 표에 없어서 `.get(action, action)` 이 원문을 돌려줬다 — 고객 「📜 내
      기록」에 「BTC/USDT:USDT FUTURES_STRATEGY_LIVE_CONSENT」 가 섰다.
      ★지어낸 걱정이 아니다★ `logs/audit/*.jsonl` 4,889줄 중 **27줄**이 그 action 이다
      (`result="CONSENT"` · `qty=0`·`price=0` 이라 체결 줄로는 안 선다 — 제목만 영문이었다).
    ★말은 새로 짓지 않았다★ 「실거래」·「사전동의」는 그 라우트가 이미 쓰는 낱말이다
      (`futures_strategy.py:51·110` — 거절 문구가 고객에게 그렇게 나간다).
    """
    return {
        "BUY": "매수", "SELL": "매도", "CANCEL": "주문 취소",
        "STRATEGY_PAUSE": "전략 일시정지", "STRATEGY_RESUME": "전략 재개",
        "FUTURES_STRATEGY_LIVE_CONSENT": "선물 실거래 사전동의",
    }.get(action, action)


# ── 🚫 «나가지도 않은» 주문을 「체결」로 적지 않는다 — 두 화면이 쓰는 한 벌 ──────
#
# ★여기 사는 까닭(2026-10-02 · 조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㈏)★ 아래 두 짝은 처음
#   `api/routes/notifications.py` 에 섰다(조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ). 그런데 **같은 감사 기록**
#   이 흐르는 화면이 둘이다 ::
#     · 🔔 알림함      `api/routes/notifications._audit_to_notification`
#     · 📜 내 기록     `get_user_timeline` (이 파일)
#   한 사건을 두 화면이 다른 말로 부르면 안 되는 자리라, 이름표 한 벌
#   (`_action_label`·`_fill_qty_text`·`_fill_price_text`)이 이미 사는 이 파일로
#   내렸다. 라우트 쪽은 이것을 **그대로 부른다**(그쪽 정의는 0줄 남았다).
#
# ★왜 「차단」인가★ 엔진이 **같은 사건을 전략 카드에 적을 때** 쓰는 낱말이다
#   (`engine/scheduled_strategy_engine.py:2215` `_record_check(… f"{label} 차단 — {reason}")`).
#   새 어휘를 짓지 않았다.
_BLOCKED_REASON_TEXT = {
    # 엔진 `_license_blocks_buy` 가 카드에 적는 문장과 **같은 사실·같은 말**이다
    # (「…유효하지 않아 {label}를 하지 않습니다」 — 「무엇을 안 했는가」는 이 자리
    #  에서는 제목(「매수 차단」)이 말하므로 사유만 남긴다).
    "BLOCKED_LICENSE": (
        "라이선스가 만료되었거나 유효하지 않습니다 — "
        "보유분의 손절·익절은 계속 관리합니다."
    ),
}


def is_blocked_result(result: object) -> bool:
    """이 감사 기록은 «주문이 0건 나간» 줄인가.

    엔진에서 `BLOCKED_` 접두를 적는 자리는 둘이고 **둘 다 주문을 보내기 전에**
    되돌아온다(`_license_blocks_buy` `:2117` · `_limit_blocks_buy` `:2213` — 제
    독스트링이 「True 면 차단(호출부는 즉시 중단)」 이라고 적어 둔 그대로다).
    그러므로 이 줄은 「체결」도 「실패」도 아니다.

    ★`action` 을 안 본다★ 지금 그 둘은 `action="BUY"` 만 적지만(2026-10-02 ·
    `grep -rn BLOCKED app/` 로 셌다 — 두 자리뿐이다), 뒷날 매도 쪽에 같은 문이
    생겨도 「매도 체결」이라는 거짓이 서지 않게 접두만 본다.
    """
    return str(result or "").startswith("BLOCKED")


def _blocked_reason(result: str) -> str:
    """차단 사유 — 기록에 적힌 한글이 **먼저**다. 없으면 표, 표에도 없으면 빈 문자열(§178).

    ★글자 수로 자르지 않고 « — » 경계에서 끊는다★ `BLOCKED_LIMIT` 의 사유에는
    등급을 못 찾은 회에만 `unknown_grade_note` 가 « — » 로 한 마디(99자)를 더
    잇는다(`middleware/order_validator.py:155`). 통짜 최악은 **153자**인데, 60자
    에서 끊으면 하필 ★금액 숫자 가운데★ 가 잘린다(「… > 3,000,00」) — 끊긴
    숫자는 안 적는 것보다 나쁘다. 그래서 문장 하나를 **온전히** 쓴다(등급 미상
    한 마디는 엔진이 전략 카드에 이미 적고 있다).
    """
    parts = (result or "").split(" — ")
    if len(parts) > 1 and parts[1].strip():
        return parts[1].strip()
    return _BLOCKED_REASON_TEXT.get(parts[0].strip(), "")


# ── 🧾 «체결이 아닌» 감사 기록의 사유 — 두 화면이 쓰는 한 벌 ──────────────────
#
# ★고객이 읽던 것(2026-10-02 · 조각 ᵈʳᵛ-ᵃᶜᵗⁿˡᵃᵇᵉˡ¹ ㈏)★ BUY·SELL 밖의 감사 기록은
#   🔔 알림함 본문이 `f"{symbol} — {result[:50]}"` 였다 — 서버가 적어 둔 값 원문이
#   그대로 고객에게 섰다(「BTC/USDT:USDT — CONSENT」). 같은 기록이 흐르는
#   「📜 내 기록」은 `price` 가 0 이라 보충줄이 **빈 칸**이었다(사유 0글자).
#
# ★표를 크게 세울 일이 아니었다 — 이 갈래의 `result` 우주는 ★값 하나★ 다★
#   `log_order_audit` 을 부르는 자리는 둘이고(`git grep 'log_order_audit('` — 정의 빼고
#   둘) 엔진 쪽 스물한 자리가 적는 `action` 은 BUY·SELL 뿐이다(CANCEL 은 독스트링에만
#   있고 부르는 자리가 0곳). 그러므로 BUY·SELL 밖으로 오는 것은
#   `api/routes/futures_strategy.py:116` 한 줄뿐이고 그 `result` 는 `"CONSENT"` 다.
#   실로그로도 셌다 :: `logs/audit/*.jsonl` 의 비-BUY/SELL 행 **27줄 전부**가
#   `("FUTURES_STRATEGY_LIVE_CONSENT", "CONSENT")` 다(2026-10-02 · 추측 0건).
#
# ★말은 새로 짓지 않았다★ 「실거래」·「시뮬레이션」·「사전동의」는 그 라우트가 고객에게
#   이미 쓰는 낱말이다(`futures_strategy.py:48` `dry_run` 설명 「True=시뮬레이션,
#   False=실거래」 · `:51` · `:110` 403 거절 문구).
# ★«시작했다» 고 적지 않는다(§178)★ 이 기록은 실전 어댑터 초기화 **전에** 남는다 —
#   초기화가 실패하면 라우트가 503 으로 끝나 전략은 **돌지 않는다**
#   (`futures_strategy.py:128`~`:136`). 그래서 동의 사실까지만 적는다.
# ★«주문 기록이 아니다» 를 밝힌다★ 이 행은 `qty=0`·`price=0` 이다. 밝히지 않으면
#   「차단」 건과 같은 오해(없던 체결을 있다고 읽는 것)가 선다.
_RESULT_TEXT = {
    "CONSENT": "실거래(시뮬레이션 아님)에 동의한 기록입니다 — 주문 체결 기록이 아닙니다.",
}


def _result_text(result: object) -> str:
    """BUY·SELL 밖 감사 기록의 `result` → 고객이 읽는 말. ★표 밖은 빈 문자열(§178)★

    표에 없는 값에 뜻을 지어내지 않는다 — 부르는 쪽이 원문으로 되돌아간다.
    """
    return _RESULT_TEXT.get(str(result or "").strip(), "")


def _event_title(event_type: str, symbol: str, meta: dict) -> str:
    labels = {
        "scheduled_register": "예약매매 등록",
        "STRATEGY_PAUSE": "전략 일시정지",
        "STRATEGY_RESUME": "전략 재개",
        # ★두 기기 화면이 이미 쓰는 말 그대로다(새 어휘 0글자)★ 데스크톱·폰 카드의
        #   「⏸ 매수정지」·「🔓 매수정지 해제」(`strategyRunPausedSummary` ·
        #   `scheduledRunSummary`). 라벨이 없으면 고객 「📜 내 기록」에
        #   `STRATEGY_BUY_HALT` 가 그대로 찍힌다.
        "STRATEGY_BUY_HALT": "매수정지",
        "STRATEGY_BUY_RESUME": "매수정지 해제",
        "onboarding_signup": "가입 완료",
        "onboarding_broker_added": "증권사 연결",
        "onboarding_paper_run": "모의투자 체험",
        "onboarding_ai_used": "AI 코파일럿 사용",
        "STRATEGY_ENTRY_CONDITION_RETARGET": "진입 조건 변경",
        "STRATEGY_VENUE_RETARGET": "거래소 변경",
        "INSTANCE_RESUME_STRATEGIES": "예약매매 일괄 재개",
        "onboarding_real_run": "첫 실거래 등록",
        "ai_copilot_call": "AI 코파일럿 질문",
        # ★이 회차부터 실제로 적히기 시작한 이벤트다★ 라벨이 없으면 고객
        #   「📜 내 기록」에 `backtest_run` 이 영문 그대로 찍힌다(바로 위
        #   `STRATEGY_BUY_HALT` 주석과 같은 까닭). 적는 자리는
        #   `services/backtest_usage.record_backtest_run` 한 곳이다.
        "backtest_run": "백테스트 실행",
    }
    base = labels.get(event_type, event_type)
    return f"{symbol} {base}".strip() if symbol else base


# ── 📦 「종목」 칸에 종목 아닌 것을 적지 않는다 — 두 기기가 그대로 그린다 ──────
#
# ★고객이 읽던 것(2026-10-02 · 조각 ᵈʳᵛ-ᵉᵛᶠᵉᵃᵗˢʸᵐ · 소스로 셌다 · 추측 0건)★
#   `UserActivityEvent.feature` 는 **적는 쪽마다 뜻이 다른 칸**인데, 타임라인은 그것을
#   `meta["symbol"]` 이 없으면 통째로 `symbol`(종목)로 썼다. PC 「📜 내 기록」 표의
#   머리글은 글자 그대로 **「종목」** 이고(`MyLogsPanel.tsx:948`) 그 칸에 `it.symbol` 을
#   찍는다(`:972`) — 게다가 `_event_title` 이 같은 값을 **제목 앞에도** 붙인다.
#   그래서 고객 기록에 이런 줄이 섰다 ::
#     · `onboarding_signup`       종목 칸 = ★자기 로그인 아이디★ (`auth_service.py:120`
#                                 `feature=user.username`) — ★가입한 고객 전원의 줄이다★
#     · `ai_copilot_call`         종목 칸 = `copilot.ask` (`ai_usage.AI_COPILOT_FEATURE`)
#     · `backtest_run`            종목 칸 = `backtest.simulate · 005930`
#                                 (`backtest_usage.backtest_run_feature` — 경로 + 종목)
#     · `onboarding_broker_added` 종목 칸 = `kis`·`upbit` (`instances.py:415`
#                                 `feature=data.broker_type`)
#     · `onboarding_ai_used`      종목 칸 = `copilot` (`ai_copilot.py:162`)
#     · `onboarding_paper_run`    종목 칸 = 클라이언트가 보낸 `body.feature` 아무 값
#                                 (`routes/onboarding.py:334`)
#   ★종목인 자리는 그대로 둔다★ `scheduled_register`·`onboarding_real_run` 의 `feature`
#   는 `body.symbol` 이고(`scheduled_strategy.py:1205`·`:1219`), `STRATEGY_*`·
#   `INSTANCE_RESUME_STRATEGIES` 는 `record_audit` 이 `payload["symbol"]` 을 넣는다
#   (`:248`) — 이 다섯은 한 글자도 안 바뀐다.
#
# ★§178 — 모르는 것을 지어내지 않는다★ 종목이 아닌 값은 **빈 칸**으로 둔다(PC 는
#   종전처럼 `-` 를 그린다). 억지로 다른 말을 넣지 않는다.
# ★`backtest_run` 만 «꺼낸다»★ 그 `feature` 는 「{경로} · {종목}」 로 조립된 것이라
#   뒤쪽이 **진짜 종목**이다. 종목을 모르는 회차에는 경로만 적힌다(그 함수 독스트링) —
#   ` · ` 가 없으면 빈 칸이다 — 경로 이름을 종목이라고 적지 않는다.
#: `feature` 가 **종목이 아닌** 이벤트 유형 — 종목 칸을 비운다.
_NON_SYMBOL_FEATURE_EVENTS: frozenset = frozenset({
    "onboarding_signup",        # 로그인 아이디
    "onboarding_broker_added",  # 증권사·거래소 내부 코드 (이름은 아래 보충줄이 적는다)
    "onboarding_ai_used",       # "copilot"
    "onboarding_paper_run",     # 클라이언트가 보낸 임의 값
    "ai_copilot_call",          # "copilot.ask"
})


def _event_symbol(event_type: str, feature: object, meta: dict) -> str:
    """이 이벤트 줄의 「종목」 칸 — ★종목이 아니면 빈 칸이다(§178)★ 위 머리말 참고."""
    sym = str(meta.get("symbol") or "").strip()
    if sym:
        return sym
    raw = str(feature or "").strip()
    if not raw:
        return ""
    if event_type == "backtest_run":
        # 「{경로} · {종목}」 의 뒤쪽만 — ` · ` 가 없으면 경로뿐이라 비운다.
        _head, sep, tail = raw.partition(" · ")
        return tail.strip() if sep else ""
    if event_type in _NON_SYMBOL_FEATURE_EVENTS:
        return ""
    return raw


def _event_subtitle(event_type: str, meta: dict, feature: object = "") -> str:
    """이 이벤트 줄의 보충줄.

    ★`feature` 는 기본값이 있는 선택 칸이다★ 이 함수를 `(event_type, meta)` 두
    칸으로 부르는 시험이 열다섯 곳이라(`test_user_timeline`·
    `test_audit_record_audit`) 필수로 두면 그쪽이 통째로 깨진다. 이 칸을 읽는
    갈래는 `onboarding_broker_added` 하나다.
    """
    if event_type == "scheduled_register":
        # ★영문 원문을 고객에게 내밀지 않는다(조각 ᵈʳᵛ-ᵗˡᵃᶜ¹)★ 종전에는 meta 의
        # `asset_class` 를 그대로 합쳐 「예약매매 등록」 줄의 부제가 두 기기에서
        # `us_stock · nasdaq` 처럼 섰다 — 같은 줄의 자산군 칸·칩은 「해외주식」이라
        # 부르는데도. 부제는 서버가 **합쳐 보내는 한 문장**이라 화면이 가를 수 없어
        # 여기서 이름을 붙인다. 표 밖의 값은 원문 그대로다(§178).
        # ★거래소도 한국어로 선다(2026-10-02 · 조각 ᵈʳᵛ-ᵗˡᵛⁿᵘˡᵃᵇᵉˡ)★ 바로 위 자산군은
        #   2026-09 에 이름을 얻었는데 **거래소 칸은 서버 값 그대로 남아 있었다**
        #   (그 회차의 시험이 「거래소는 서버 값 그대로다」 라고 적어 고정해 두었다).
        #   그래서 고객의 「예약매매 등록」 줄이 「국내주식 · auto」·「국내주식 · nxt」 로
        #   섰다 — `nxt` 가 ★넥스트레이드★ 라는 것은 그 글자로는 알 길이 없다.
        #   ★이 줄은 예약매매를 등록한 고객 **전원**의 기록이다★ 등록 폼이 이 값을
        #   항상 싣는다(`scheduled_strategy.py:1210`·`:1224` · 기본 `"auto"`).
        from app.core.venues import venue_display_name
        venue = venue_display_name(meta.get("venue", ""))
        ac = asset_class_label(meta.get("asset_class", ""))
        return f"{ac} · {venue}" if venue else ac
    if event_type == "onboarding_broker_added":
        # ★위 `_event_symbol` 이 「종목」 칸에서 내린 값을 **이 줄이 받는다**★
        #   그 칸에 섰던 것은 `kis`·`upbit` 같은 내부 코드라 종목이 아니지만,
        #   «어디를 연결했는가» 는 고객이 읽어야 하는 사실이다 — 그렇지 않으면 증권사를
        #   여러 곳 쓴 고객의 「증권사 연결」 줄이 서로 구분되지 않는다.
        #   ★지어내는 것이 아니다 — 같은 행에 이미 실려 있는 값이다★ `instances.py:415`
        #   가 `feature=data.broker_type` 로 적어 둔 그 값이다(지나간 행도 같다).
        # ★말을 새로 짓지 않는다★ 이름은 랜딩의 「지원 증권사·거래소」 가 이미 쓰는
        #   레지스트리 한 벌(`public_candles._BROKER_LABEL`)이 정한다 — `coin_portfolio.py:96`·
        #   `crypto.py:288` 도 같은 자리를 그 한 벌에게 부른다(새 표를 세우면 갈린다).
        # ★§178★ 레지스트리 밖의 코드는 이름을 지어내지 않고 **빈 칸**이다 — 내부
        #   값(`mock`·`db_broker`)도 그 한 벌이 «화면에 안 낸다» 고 적어 둔 그대로 둔다.
        code = str(meta.get("broker_type") or feature or "").strip().lower()
        if not code:
            return ""
        from app.api.routes.public_candles import _BROKER_HIDDEN, _BROKER_LABEL
        if code in _BROKER_HIDDEN:
            return ""
        return _BROKER_LABEL.get(code, "")
    if event_type == "STRATEGY_VENUE_RETARGET":
        # 무엇이 무엇으로 바뀌었는지만 적는다 — 한쪽을 모르면 그 줄을 안 적는다(§178).
        # ★두 쪽 다 한국어 이름으로 적는다(조각 ᵈʳᵛ-ᵗˡᵛⁿᵘˡᵃᵇᵉˡ)★ 종전에는 내부 id 를
        #   그대로 양쪽에 넣어 「거래소 auto → nxt」 가 섰다. 이 줄은 고객이 **제 손으로
        #   누른** 버튼의 결과이고(`POST /{id}/venue`), 그 요청이 거절될 때의 사유문은
        #   같은 라우터에서 이미 한국어 이름표를 쓴다(`_strategy_status_label`) —
        #   한 화면이 같은 사실을 두 글자로 말하지 않게 모은다.
        # ★값의 우주는 셋으로 닫혀 있다★ 쓰는 쪽·받는 쪽 둘 다
        #   `pattern="^(krx|nxt|auto)$"` 다(`scheduled_strategy.py:85`·`:1747`) — 그래서
        #   세 이름이 전부 `VENUES` 에 있다. 그래도 표 밖의 값(지나간 행·뒷날 새 id)은
        #   `venue_display_name` 이 원문 그대로 둔다(§178 — 이름을 지어내지 않는다).
        from app.core.venues import venue_display_name
        frm, to = meta.get("from_venue"), meta.get("to_venue")
        if not (frm and to):
            return ""
        return f"거래소 {venue_display_name(frm)} → {venue_display_name(to)}"
    if event_type == "STRATEGY_ENTRY_CONDITION_RETARGET":
        to_name = meta.get("to_condition_name") or ""
        return f"진입 조건 → {to_name}" if to_name else ""
    if event_type == "INSTANCE_RESUME_STRATEGIES":
        resumed = meta.get("resumed")
        # 「0건」 과 「못 셌다」 는 다른 말이다 — 셀 수 없으면 아무 말도 안 한다.
        return f"재개 {len(resumed)}건" if isinstance(resumed, (list, tuple)) else ""
    if event_type.startswith("STRATEGY_"):
        # ★전략 상태를 영문 내부 이름으로 고객에게 내밀지 않는다(조각 ᵈʳᵛ-ᵗˡˢᵗᵃᵗᶜᵒᵈᵉ)★
        #   종전에는 `meta["from"]`·`meta["to"]` 를 **원문 그대로** 괄호에 넣어
        #   「📜 내 기록」에 `전략 #11 (pending_entry)` 가 섰다. 그 값을 싣는 자리는
        #   둘뿐이고(`routes/scheduled_strategy.py:1511` 일시정지 `from=prev_status` ·
        #   `:1553` 재개 `to=resume_to`) 둘 다 `pending_entry`·`entered` 로 좁혀져 있다
        #   (`:1490` 가드 · `engine.resume_strategy_row` 반환값) — 즉 ★고객이 전략을
        #   일시정지·재개할 때마다★ 읽던 글자다.
        # ★말을 새로 짓지 않았다 — 같은 요청이 이미 쓰는 한 벌이다★ 같은 두 엔드포인트가
        #   400 사유문에서 `_strategy_status_label(s.status)` 로 「감시중」·「보유중」 이라
        #   적는다(`:1491`·`:1534`) — 같은 전략의 같은 상태를 한 요청 안에서 두 낱말로
        #   부르지 않는다. 그 표는 PC·폰 배지 세 벌을 읽어 옮긴 정본이다
        #   (`engine/scheduled_strategy_engine.py:1315` 머리말).
        # ★§178 — 표 밖의 상태는 저장값 그대로다★ 그 함수가 모르는 값을 지어내지 않는다.
        # ★늦게 불러오는 까닭★ 이 파일은 engine 을 모듈 수준에서 안 읽는다 — 이웃
        #   `telegram_chatbot.py:174` 가 같은 꼴로 `_entry_condition_label` 을 받는다.
        from app.engine.scheduled_strategy_engine import _strategy_status_label
        raw_status = meta.get("from") or meta.get("to") or ""
        frm = _strategy_status_label(raw_status) if raw_status else ""
        sid = meta.get("strategy_id")
        return f"전략 #{sid}" + (f" ({frm})" if frm else "") if sid else frm
    return ""
