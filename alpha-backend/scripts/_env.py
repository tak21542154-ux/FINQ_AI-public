"""검증 스크립트용 .env 로더.

★왜 필요한가★ `main.py` 는 기동 시 `load_dotenv()` 를 하지만 검증 스크립트는
앱을 기동하지 않는다. 그래서 KIS 시세 키가 있는데도 없는 것처럼 보여, **되는
기능을 '키 미설정' 으로 오진**했다(2026-08-24 개장 검증에서 실제로 그랬다:
국내 호가가 실제로는 붙는데 안 붙는다고 보고).

`override=False` 라 **호출자가 명시한 환경변수가 이긴다** — `KIS_APP_KEY=... python
scripts/verify_kis_mock.py` 처럼 계좌를 골라 넘기는 사용법이 그대로 유지된다.
"""
from __future__ import annotations

import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent


def load() -> bool:
    """`.env` 를 읽는다. 읽었으면 True. 없거나 실패해도 예외를 던지지 않는다."""
    try:
        from dotenv import load_dotenv
    except Exception:  # noqa: BLE001 — python-dotenv 미설치 환경도 있다
        return False
    path = ROOT / ".env"
    if not path.exists():
        return False
    return bool(load_dotenv(path, override=False))
