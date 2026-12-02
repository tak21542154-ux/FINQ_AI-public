"""브리지 로그 마스킹 — 의존성 없는 순수 모듈(테스트 가능).

브리지는 고객 PC 에서 콘솔·로그파일로 출력이 남는다. 계좌번호가 평문으로 남으면
로그 공유·화면 캡처만으로 유출된다. 백엔드
`app/services/trade_log_service.mask_account_no` 와 동일한 관례를 쓴다
(앞 4자·뒤 2자만 노출).
"""

from __future__ import annotations

from typing import Optional


def mask_account(account_no: Optional[str]) -> Optional[str]:
    """계좌번호 마스킹 — 앞 4자·뒤 2자만 노출, 중간은 '*'.

    · None/빈값 → 그대로 반환
    · 6자 이하(마스킹 여지 부족) → 첫 글자만 남기고 마스킹(원문 유출 방지)
    """
    if not account_no:
        return account_no
    s = str(account_no)
    if len(s) <= 6:
        return s[:1] + "*" * (len(s) - 1)
    return f"{s[:4]}{'*' * (len(s) - 6)}{s[-2:]}"
