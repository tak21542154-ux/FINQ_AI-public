"""홈페이지(그누보드) SSO — 홈페이지 가입 = 프로그램 로그인 (2026-07, Fable5)

문제: 홈페이지 회원과 프로그램 계정이 이원화 — 홈페이지 가입자가 앱/데스크톱/웹에
로그인하려면 별도 가입이 필요했다 (ingest 훅이 만든 User 는 임의 비번이라 로그인 불가).

해결: 백엔드 로그인 실패 시 cafe24 alpha_license_api.php `verify_member` 로
그누보드 아이디/비번을 검증하고, 성공하면 로컬 User 를 자동 발급/동기한 뒤
같은 자격으로 JWT 를 발급한다. 기존 홈페이지 회원 전원이 추가 가입 없이
홈페이지 아이디/비번 그대로 프로그램에 로그인된다 (원웨이 계정 통합).

보안 가드 (계정 탈취 방지):
  - 로컬 admin 계정에는 SSO 폴백을 절대 적용하지 않는다.
  - 로컬 User 가 이미 있으면: 이메일이 홈페이지 회원 이메일과 일치할 때만
    비번 동기(홈페이지가 계정 원천). 불일치면 SSO 거부 → 기존 401 흐름.
  - cafe24 호출은 서버-서버 공유키(CAFE24_API_KEY) — 미설정 시 SSO 비활성(로컬 로그인만).
"""
from __future__ import annotations

import logging
import os
import re
from typing import Optional

import httpx
from sqlalchemy.orm import Session

from app.core.security import get_password_hash
from app.models.models import User
from app.services import lead_spam_guard
from app.services.auth_service import resolve_user_by_email

logger = logging.getLogger(__name__)

TIMEOUT_SEC = 8


def _api_url() -> str:
    return os.environ.get(
        "CAFE24_API_URL",
        "https://alphakai.cafe24.com/adm/alpha_license_api.php",
    )


def _api_key() -> str:
    return os.environ.get("CAFE24_API_KEY", "")


def sso_enabled() -> bool:
    if os.environ.get("HOMEPAGE_SSO_ENABLED", "").lower() in ("0", "false", "no"):
        return False
    return bool(_api_key())


def verify_homepage_member(mb_id: str, password: str) -> Optional[dict]:
    """cafe24 그누보드 회원 검증. 성공 시 {mb_id, name, email, phone, level}, 실패 None."""
    if not sso_enabled():
        return None
    try:
        r = httpx.post(
            _api_url(),
            params={"action": "verify_member", "key": _api_key()},
            json={"mb_id": mb_id, "mb_password": password},
            timeout=TIMEOUT_SEC,
        )
        r.raise_for_status()
        data = r.json()
        if data.get("ok") and data.get("member"):
            return data["member"]
    except Exception as e:  # noqa: BLE001
        logger.warning("[sso] cafe24 verify_member 실패(로컬 로그인만 진행): %s", e)
    return None


def homepage_email(mb_id: str, raw_email) -> str:
    """그누보드가 준 주소를 «저장·대조에 쓸 한 벌의 글자»로 다듬는다.

    ★왜 — 조각 `ᵈʳᵛ-ᵍⁿᵇᵉᵐᵃˡᶠ`(2026-10-01). 소셜 경로가 `7be9c5160` 에서 고친 것과
    같은 결함이 여기 남아 있었다★ 그누보드 `mb_email` 은 `varchar(255)` 인데
    `users.email` 은 `String(100)`(모델 23행) 이다. 길이도 형식도 안 보고 그대로
    넣었으므로, 100자를 넘는 주소를 가진 홈페이지 회원은 저장 단계에서 DB 가 터져
    **한 번도** 로그인하지 못했다(오류만 봤다).

    ★막지 않고 되게 둔다★ 못 담거나 닿지 않는 글자면 종전부터 쓰던 합성 주소
    (`{mb_id}@homepage.local`) 로 보낸다 — 홈페이지 아이디·비번은 맞는 사람이므로
    로그인을 거절할 이유가 없다. 형식 판정은 가입·무료체험·소셜이 이미 쓰는 것을
    그대로 부른다(`lead_spam_guard.email_ok`) — 규칙을 한 벌 더 만들지 않는다.
    """
    email = (raw_email or "").strip()
    if email and lead_spam_guard.email_ok(email):
        return email
    return synthetic_homepage_email(mb_id)


# 합성 주소의 «아이디 부분»에 남길 글자. 그누보드 `mb_id` 는 영숫자·`_` 라 보통
# 한 글자도 안 깎이지만, 이 함수는 «서명 밖에서 온 mb_id」(문 ③ — 브라우저 JS)도
# 받는다. 그 회에도 우리가 짓는 주소가 제 규칙(`email_ok`)을 통과해야 한다.
_MB_ID_SLUG_RE = re.compile(r"[^A-Za-z0-9._-]+")


def synthetic_homepage_email(mb_id, suffix: str = "") -> str:
    """닿지는 않아도 «저장은 되는» 합성 주소를 짓는다 — 형식·길이를 보장한다.

    ★왜 — 조각 `ᵈʳᵛ-ᵍⁿᵇˢˢᵒᵉᵐ`(2026-10-01)★ 종전에는 `f"{mb_id}@homepage.local"`
    한 줄이라, `mb_id` 가 길거나 `@`·공백을 품으면 **우리가 지은 주소가 우리 규칙을
    못 통과**했다. 그러면 `users.email`(`String(100)`) 저장 단계에서 Postgres 가 터져
    그 회원은 홈페이지 로그인 버튼을 눌러도 **서버 오류만** 봤다.
    """
    slug = _MB_ID_SLUG_RE.sub("", str(mb_id or "").strip()).strip(".-_")
    if not slug:
        slug = "member"
    return f"{slug[:40]}{suffix}@homepage.local"


def provision_or_sync_user(db: Session, member: dict, password: str) -> Optional[User]:
    """홈페이지 회원 → 로컬 User 자동 발급/동기. 탈취 가드에 걸리면 None."""
    mb_id = (member.get("mb_id") or "").strip()
    name = (member.get("name") or "").strip() or mb_id
    if not mb_id:
        return None
    email = homepage_email(mb_id, member.get("email"))

    user = db.query(User).filter(User.username == mb_id).first()
    if user is None:
        # ingest 훅이나 홈페이지 무료체험이 email 기준으로 먼저 만들어뒀을 수 있음.
        #
        # ★대조를 소문자 순으로 한다 — 여기만 글자까지 견주고 있었다★
        # 무료체험·가입은 고객이 적은 대로 저장한다(`Hong@Gmail.com`). 그런데 로그인·
        # 비밀번호 찾기는 `func.lower(User.email)` 로 찾고(`auth_service:152`·`:174`),
        # 소셜 경로도 그렇다 — 시스템은 이미 두 글자를 **같은 계정**으로 다룬다.
        # 이 한 자리만 `==` 라서, 그누보드가 대소문자를 다르게 준 회에 매칭이 빗나갔고
        # `unique` 는 글자 단위라 충돌도 안 나 **텅 빈 새 계정**이 하나 더 생겼다.
        # 그 고객은 홈페이지 아이디로 들어갈 때마다 무료체험도 결제 이력도 없는 빈
        # 화면을 봤고, 그때부터 이메일 로그인·재설정은 둘 중 아무거나 집었다.
        #
        # 여섯 줄 아래 탈취 가드는 종전부터 `email.lower()` 로 견줬다 — 한 함수 안에서
        # 대조 기준이 둘이었던 것이다. 그 둘을 맞춘다.
        # ★고르는 «순서»를 한 자리로 모은다 (조각 ᵈʳᵛ-ᵉᵐʳˢˡᵛᵒʳᵈ · 2026-10-01)★
        # 소문자 대조는 이미 맞춰져 있었다. 그러나 ★이미 갈라진 두 행★ 앞에서는
        # `ORDER BY` 가 없어 **아무 행**이나 집었고, 비밀번호 재설정만
        # `resolve_user_by_email` 로 「적힌 그대로 먼저」 골랐다 — 문 마다 답이 달랐다.
        # 같은 함수를 쓴다: 적힌 그대로 → 없으면 소문자 중 가장 오래된 행.
        user = resolve_user_by_email(db, email)

    if user is not None:
        # ── 탈취 가드 ──────────────────────────────────────────────────
        if user.is_admin:
            logger.warning("[sso] admin 계정(%s)에는 SSO 미적용", user.username)
            return None
        local_email = (user.email or "").strip().lower()
        if local_email and "@homepage.local" not in local_email and local_email != email.lower():
            # 로컬 계정이 별도 이메일로 직접 가입한 사용자 — 동일 아이디의 홈페이지
            # 회원이 비번을 덮어쓰지 못하게 차단.
            logger.warning("[sso] username 충돌(이메일 불일치) — SSO 거부: %s", mb_id)
            return None
        # 홈페이지가 원천 — 비번/프로필 동기
        user.hashed_password = get_password_hash(password)
        user.full_name = user.full_name or name
        if not local_email:
            user.email = email
        user.is_active = True
        db.commit()
        db.refresh(user)
        logger.info("[sso] 기존 User 동기: %s", mb_id)
        return user

    user = User(
        username=mb_id,
        email=email,
        full_name=name,
        hashed_password=get_password_hash(password),
        is_active=True,
        is_admin=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    logger.info("[sso] 홈페이지 회원 자동 발급: %s", mb_id)
    return user


def try_homepage_sso(db: Session, username: str, password: str) -> Optional[User]:
    """로그인 실패 시 호출되는 SSO 폴백. 성공 시 인증된 User, 아니면 None."""
    member = verify_homepage_member(username, password)
    if not member:
        return None
    if (member.get("mb_id") or "") != username:
        return None
    return provision_or_sync_user(db, member, password)
