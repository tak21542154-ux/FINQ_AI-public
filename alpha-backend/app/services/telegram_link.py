"""텔레그램 chat_id ↔ 사용자 계정 안전 링크 (단기 코드 방식) — 2026-07.

목적:
  다중 사용자가 각자 텔레그램으로 전략 제안을 승인해 **본인 계정**에 등록되도록,
  chat_id 를 사용자 계정에 연결한다. 연결은 반드시 **인증된 사용자 본인**만 자기
  chat_id 를 연결할 수 있어야 한다(공격자가 피해자 계정에 자기 chat_id 를 링크 =
  계정 하이재킹 → 금지).

방식(단기 코드):
  1. 인증된 사용자가 `POST /api/user/telegram/link-code` 호출 → 6자리 코드 발급
     (인메모리, TTL 5분, code → user_id). 사용자에게 "봇에게 이 코드를 보내세요" 안내.
  2. 사용자가 그 코드를 봇에 전송 → 봇 메시지 핸들러가 `consume_link_code(code, chat_id)`
     호출 → 코드 유효하면 그 chat_id 를 code 의 user_id 에 연결(`User.telegram_chat_id`).
     코드는 1회용(소비 즉시 폐기). 잘못된/만료 코드는 무시.

보안 근거:
  - 코드는 **인증 세션에서만** 발급된다(get_current_user). 따라서 코드를 아는 자 =
    그 계정 소유자. 코드를 봇에 보낸 chat_id 를 그 계정에 연결 → 본인 확인 성립.
  - TTL 5분 + 1회용 + 6자리(백만분의 1) + 사용자별 활성 코드 1개(재발급 시 이전 것 폐기)
    로 무차별 대입/재사용을 억제.
  - 재시작 시 코드 소멸(휘발성) — 미완료 링크는 재발급하면 됨.

이 모듈은 API(user_settings)·봇 메시지 핸들러(telegram_chatbot) 양쪽에서 공유한다.
순환 임포트를 피하기 위해 상위 서비스에 의존하지 않는다(User 모델 + Session 만 사용).
"""
from __future__ import annotations

import logging
import secrets
import threading
import time
from dataclasses import dataclass
from typing import Dict, Optional

from sqlalchemy.orm import Session

from app.models.models import User

logger = logging.getLogger(__name__)

# 코드 TTL (초) — 기본 5분
LINK_CODE_TTL_SEC = 300

# 6자리 숫자 코드 범위
_CODE_MIN = 100000
_CODE_MAX = 999999


@dataclass
class _CodeEntry:
    user_id: int
    created_ts: float


# code(str) -> _CodeEntry. 인메모리(재시작 시 소멸).
_CODES: Dict[str, _CodeEntry] = {}
# user_id -> code : 사용자별 활성 코드 1개만 유지(재발급 시 이전 것 폐기).
_USER_ACTIVE: Dict[int, str] = {}
_LOCK = threading.Lock()


def _now() -> float:
    return time.time()


def _gc_locked() -> None:
    """만료 코드 정리 (호출자가 _LOCK 보유 상태)."""
    cutoff = _now() - LINK_CODE_TTL_SEC
    stale = [c for c, e in _CODES.items() if e.created_ts < cutoff]
    for c in stale:
        e = _CODES.pop(c, None)
        if e is not None and _USER_ACTIVE.get(e.user_id) == c:
            _USER_ACTIVE.pop(e.user_id, None)


def issue_link_code(user_id: int) -> tuple[str, int]:
    """사용자에 대한 6자리 링크 코드 발급. (code, ttl_sec) 반환.

    같은 사용자가 재요청하면 이전 코드는 폐기하고 새 코드를 발급한다.
    """
    with _LOCK:
        _gc_locked()
        # 이전 활성 코드 폐기
        prev = _USER_ACTIVE.pop(user_id, None)
        if prev is not None:
            _CODES.pop(prev, None)
        # 충돌 없는 코드 생성 (secrets 로 예측 불가)
        for _ in range(20):
            code = str(secrets.randbelow(_CODE_MAX - _CODE_MIN + 1) + _CODE_MIN)
            if code not in _CODES:
                break
        _CODES[code] = _CodeEntry(user_id=user_id, created_ts=_now())
        _USER_ACTIVE[user_id] = code
        logger.info("[tg-link] 링크 코드 발급 user_id=%s (ttl=%ss)", user_id, LINK_CODE_TTL_SEC)
        return code, LINK_CODE_TTL_SEC


def _pop_valid_user_id(code: str) -> Optional[int]:
    """코드 유효성 확인 + 소비(1회용). 유효하면 user_id, 아니면 None."""
    with _LOCK:
        _gc_locked()
        entry = _CODES.get(code)
        if entry is None:
            return None
        if entry.created_ts < _now() - LINK_CODE_TTL_SEC:
            _CODES.pop(code, None)
            if _USER_ACTIVE.get(entry.user_id) == code:
                _USER_ACTIVE.pop(entry.user_id, None)
            return None
        # 소비
        _CODES.pop(code, None)
        if _USER_ACTIVE.get(entry.user_id) == code:
            _USER_ACTIVE.pop(entry.user_id, None)
        return entry.user_id


def consume_link_code(db: Session, code: str, chat_id: str) -> Optional[User]:
    """봇이 수신한 코드로 chat_id 를 사용자 계정에 연결.

    - code 가 유효(미만료·미소비)하면 그 user 의 `telegram_chat_id = chat_id` 설정 후 commit.
    - 코드 소비(1회용). 유효하지 않으면 None 반환(봇은 무시).
    - 같은 chat_id 가 다른 계정에 이미 연결돼 있으면, 그 이전 연결을 해제하고
      코드 소유자에게 재연결(본인 인증을 통과한 요청이므로 우선). chat_id 는 유니크하게 유지.

    반환: 연결된 User (성공) 또는 None (코드 무효).
    """
    chat_id = str(chat_id or "").strip()
    if not code or not chat_id:
        return None

    user_id = _pop_valid_user_id(code)
    if user_id is None:
        return None

    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()  # noqa: E712
    if user is None:
        logger.warning("[tg-link] 코드 유효하나 사용자 없음 user_id=%s", user_id)
        return None

    # chat_id 유니크 유지: 이 chat_id 가 다른 계정에 붙어 있으면 떼어낸다.
    others = (
        db.query(User)
        .filter(User.telegram_chat_id == chat_id, User.id != user.id)
        .all()
    )
    for o in others:
        o.telegram_chat_id = None

    user.telegram_chat_id = chat_id
    db.commit()
    logger.info("[tg-link] chat_id 연결 완료 user_id=%s chat_id=%s", user.id, chat_id)
    return user
