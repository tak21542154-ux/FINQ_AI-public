"""인스턴스 주문 취소·정정 — 어댑터 호출 인자 맞춤 + 결과 정직 해석 (WO-B5, 2026-10-28).

`POST /api/instances/{id}/order` 는 `Order` 표에 행을 남기지 않아 `/api/order/cancel` 로는
앱에서 낸 주문을 취소할 수 없었다. 인스턴스 어댑터의 `cancel_order`/`modify_order` 를
직접 부르는 길이 이 모듈 + `routes/instances.py` 끝의 두 라우트다.

★어댑터마다 시그니처가 다르다(소스로 셌다)★
  · 증권사   `cancel_order(order_no[, org_branch_no][, code])` · `modify_order(order_no, qty, price[, org_branch_no][, code])`
  · 업비트   `cancel_order(order_id)` (정정 없음)
  · 빗썸·코인원 `cancel_order(order_id, market, side)` — side 는 `bid`/`ask`
  · ccxt    `cancel_order(order_id, symbol)` (정정 없음)
그래서 `inspect.signature` 로 «받는 이름만» 넘긴다. 없는 메서드는 호출하지 않고 라우트가 501 로 답한다.

★성공은 기본 False(§178)★ 어댑터가 `success=True` 를 명시한 회만 ok 다.
"""
from __future__ import annotations

import inspect
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional

#: 취소·정정을 시도하는 자산군 — `instance_open_orders.SUPPORTED_ASSET_CLASSES` 와 같다.
MANAGE_ASSET_CLASSES = ("stock", "us_stock", "crypto", "spot", "futures")

#: 모의 엔진(제품 안 가상엔진)은 접수 즉시 체결/미체결이 확정되어 걸려 있는 주문이 없다.
PAPER_NO_RESTING_MESSAGE = (
    "모의투자(제품 안 가상엔진)는 접수 즉시 체결/미체결이 확정되어 "
    "취소·정정할 주문이 없습니다."
)

#: 접수 여부를 모를 때 — 「실패」로 못 박지 않는다(이미 처리됐을 수 있다).
UNCONFIRMED_MESSAGE = (
    "요청을 보냈지만 증권사·거래소 응답을 확인하지 못했습니다. "
    "처리됐을 수 있으니 미체결 목록을 다시 조회해 확인해 주세요."
)

_CANCEL_OK_STATES = {"cancel", "canceled", "cancelled", "canceling", "pending_cancel"}
_OPEN_STATES = {"open", "new", "wait", "partially_filled"}


@dataclass
class ManageOutcome:
    ok: bool
    message: str
    order_no: Optional[str] = None


def to_crypto_side(side: Optional[str]) -> Optional[str]:
    """buy/bid → bid, sell/ask → ask. 모르면 None (지어내지 않는다)."""
    s = (side or "").strip().lower()
    if s in ("buy", "bid", "매수"):
        return "bid"
    if s in ("sell", "ask", "매도"):
        return "ask"
    return None


def clean_message(text: Any) -> str:
    """브로커 원문 한 줄 — URL·긴 토큰(키)은 지운다. 원문이 비면 빈 문자열."""
    from app.services.instance_open_orders import safe_error_detail

    return safe_error_detail(Exception(str(text or "")))


def plan_call(fn: Callable, order_no: str, candidates: Dict[str, Any]):
    """`fn` 이 받는 이름만 골라 `(kwargs, missing)` 을 만든다.

    첫 인자(주문번호)는 위치로 넘기므로 건너뛴다. 기본값 없는 필수 인자를 못 채우면
    `missing` 에 이름이 담긴다 — 호출하지 않고 라우트가 400 으로 답한다.
    """
    try:
        params: List[inspect.Parameter] = list(inspect.signature(fn).parameters.values())
    except (TypeError, ValueError):
        return {}, []
    kwargs: Dict[str, Any] = {}
    missing: List[str] = []
    for p in params[1:]:
        if p.kind in (p.VAR_POSITIONAL, p.VAR_KEYWORD):
            continue
        val = candidates.get(p.name)
        if val is None or val == "":
            if p.default is inspect.Parameter.empty:
                missing.append(p.name)
            continue
        kwargs[p.name] = val
    return kwargs, missing


def build_candidates(
    *, asset_class: str, symbol: Optional[str], side: Optional[str],
    qty: Optional[float], price: Optional[float], org_branch_no: Optional[str],
) -> Dict[str, Any]:
    """어댑터 인자 이름 → 값. 같은 «종목» 이 어댑터마다 market/symbol/code 로 불린다."""
    sym = (symbol or "").strip() or None
    if sym and asset_class == "crypto" and not sym.upper().startswith(
        ("KRW-", "BTC-", "USDT-")
    ):
        sym = f"KRW-{sym.upper()}"
    side_val = to_crypto_side(side) if asset_class == "crypto" else ((side or "").strip().lower() or None)
    return {
        "market": sym, "symbol": sym, "code": sym,
        "side": side_val,
        "qty": int(qty) if (qty is not None and asset_class in ("stock", "us_stock")) else qty,
        "price": price,
        "org_branch_no": (org_branch_no or "").strip() or None,
    }


def interpret_result(result: Any) -> ManageOutcome:
    """어댑터 반환값 → 정직한 결과. 성공을 가정하지 않는다."""
    if isinstance(result, dict):
        if result.get("mock"):
            return ManageOutcome(
                False, "모의(인메모리) 어댑터라 거래소에 걸린 주문이 없어 취소되지 않았습니다.")
        oid = result.get("id") or result.get("order_no") or result.get("uuid")
        status = str(result.get("status") or "").strip().lower()
        if status in _OPEN_STATES:
            return ManageOutcome(
                False, "거래소가 취소 완료로 답하지 않았습니다. 미체결 목록을 다시 조회해 확인해 주세요.",
                str(oid) if oid else None)
        ok = bool(oid) and (status in _CANCEL_OK_STATES or status == "")
        return ManageOutcome(
            ok, clean_message(result.get("message") or result.get("msg")) or ("" if ok else "거래소가 취소를 확인하지 않았습니다."),
            str(oid) if oid else None)
    if result is None:
        return ManageOutcome(False, "증권사·거래소가 결과를 돌려주지 않았습니다.")
    ok = getattr(result, "success", False) is True
    oid = getattr(result, "order_no", None) or getattr(result, "order_id", None)
    msg = clean_message(getattr(result, "message", ""))
    return ManageOutcome(ok, msg, str(oid) if oid else None)
