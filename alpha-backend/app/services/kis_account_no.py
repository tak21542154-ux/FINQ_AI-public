"""KIS(한국투자증권) OpenAPI 계좌번호 한 벌 — 숫자 10자리(계좌 8 + 상품코드 2).

★왜 생겼나 (2026-10-28, 출시 정찰 P0-1)★ KIS 어댑터는 `CANO=account_no[:8]`,
`ACNT_PRDT_CD=account_no[8:]` 로 자른다(`hantu_broker.py`). 그런데
  · PC 계좌 추가 화면은 계좌번호 칸이 없어 `account_no=""` 로 보냈고, 서버는
    `f"{user_id}-default"` 로 메웠다 → 실전 주문·잔고가 **엉뚱한 계좌**로 나갔다.
  · 폰은 예시가 `81012345-01` 이라 하이픈이 그대로 들어가 상품코드가 `-0` 이 됐다.
어느 쪽도 거절이 아니라 **잘못된 계좌로 조용히** 나가는 모양이라, 여기서 한 벌로
정규화·검증한다. 다른 증권사(키움 OCX·코인)는 건드리지 않는다.
"""
from __future__ import annotations

import re
from typing import Optional

#: 백엔드가 KIS REST(OpenAPI) 어댑터로 라우팅하는 broker_type (unified_registry 와 동일 집합)
KIS_OPENAPI_BROKERS = frozenset({"hantu", "kis", "koreainvestment", "korea", "kis_us"})
KIS_ACCOUNT_NO_LEN = 10

_DIGITS = re.compile(r"\D+")


def is_kis_openapi(broker_type: Optional[str], connection_type: Optional[str] = "openapi") -> bool:
    """KIS 계열이고 OCX(키움 HTS 로그인)가 아닌 연결인가."""
    bt = (broker_type or "").strip().lower()
    ct = (connection_type or "openapi").strip().lower()
    return bt in KIS_OPENAPI_BROKERS and ct != "ocx"


def normalize_kis_account_no(raw: Optional[str]) -> str:
    """숫자만 남긴다 — `81012345-01` → `8101234501`. None/빈값은 빈 문자열."""
    return _DIGITS.sub("", raw or "")


def kis_account_no_error(normalized: str, *, required: bool) -> Optional[str]:
    """형식이 틀리면 고객에게 할 말(사유), 맞으면 None.

    required=False(키 없는 로컬 모의)면 빈 값은 허용하되, 적었다면 형식은 맞아야 한다.
    """
    if not normalized:
        if not required:
            return None
        return ("KIS 계좌번호가 비어 있습니다. 숫자 10자리(계좌번호 8자리 + 상품코드 2자리, "
                "예: 8101234501)를 입력해 주세요.")
    if len(normalized) != KIS_ACCOUNT_NO_LEN:
        return (f"KIS 계좌번호는 숫자 10자리(계좌번호 8자리 + 상품코드 2자리)여야 합니다 — "
                f"지금은 {len(normalized)}자리입니다. 예: 8101234501")
    return None
