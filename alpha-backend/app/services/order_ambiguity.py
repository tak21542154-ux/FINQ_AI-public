"""주문 전송 뒤 «접수 여부 불명» 판정 한 벌 (2026-10-28, 출시 정찰 P0-2).

★무엇이 문제였나★ KIS 는 `RemoteProtocolError` 만 「접수 여부 불명」으로 다뤘고,
10초 `ReadTimeout` 은 예외로 올라가 예약매매 행이 `failed` 가 됐다. `failed` 는
«접수 안 됨이 확정» 으로 취급돼 다음 평가 주기(10~30초 뒤)에 **같은 주문을 다시
냈다**(최대 3회). 코인 어댑터는 예외를 삼켜 `success=False` 로 돌려주는데 메시지에
불명 표식이 없어 `rejected` → 역시 재주문. 증권사엔 이미 접수된 주문이 두 번 나간다.

규칙: 요청이 **서버에 닿았을 수 있는** 네트워크 예외(읽기·쓰기 타임아웃, 읽기 오류,
응답 없이 끊김)는 실패가 아니라 **불명**이다. 연결 자체가 안 된 것(ConnectError·
ConnectTimeout·PoolTimeout)은 보내지지 않았음이 확실하므로 종전대로 실패다.
"""
from __future__ import annotations

#: 엔진 `_is_disconnect_result` 가 이 글자를 보고 `submitting` 으로 남긴다.
AMBIGUOUS_MARK = "접수 여부 불명"
AMBIGUOUS_ORDER_MESSAGE = (
    "주문을 보낸 뒤 응답을 받지 못했습니다 — 주문 접수 여부 불명(재전송 안 함, "
    "체결 조회로 확정합니다)"
)


def is_ambiguous_network_error(exc: BaseException) -> bool:
    """요청이 상대 서버에 닿았을 수 있는 예외인가."""
    try:
        import httpx
    except Exception:  # noqa: BLE001
        httpx = None  # type: ignore[assignment]
    if httpx is not None:
        if isinstance(exc, (httpx.ReadTimeout, httpx.WriteTimeout, httpx.ReadError,
                            httpx.WriteError, httpx.RemoteProtocolError)):
            return True
        if isinstance(exc, (httpx.ConnectTimeout, httpx.ConnectError, httpx.PoolTimeout)):
            return False
    msg = str(exc or "")
    return AMBIGUOUS_MARK in msg or "server disconnected" in msg.lower()
