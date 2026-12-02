"""
인증 서비스 — Phase 7 Security 강화
- 로그인 실패 5회 → 계정 일시 잠금 (30분)
- Refresh Token rotation (매번 새 토큰 발급)
- JWT RS256 지원은 app/core/security.py 에서 자동 처리
"""

from datetime import datetime, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
import random
import string

from app.models.models import User, Account
from app.core.security import (
    verify_password,
    get_password_hash,
    create_access_token,
    create_refresh_token,
    decode_token,
)
from app.schemas.schemas import UserRegister, UserLogin, TokenResponse, UserOut
from app.services.account_provision import ensure_user_account

# ─── 설정 ─────────────────────────────────────────────────────────────────────
MAX_LOGIN_ATTEMPTS = 5          # 최대 로그인 실패 횟수
LOCKOUT_DURATION_MINUTES = 30   # 잠금 시간 (분)


# ─── 회원가입 ──────────────────────────────────────────────────────────────────
def register_user(db: Session, data: UserRegister) -> TokenResponse:
    """신규 사용자를 등록하고 토큰을 반환한다.

    Args:
        db: SQLAlchemy 데이터베이스 세션
        data: 회원가입 요청 데이터 (username, email, password, full_name)

    Returns:
        access_token + refresh_token 포함 TokenResponse

    Raises:
        HTTPException 422: 적힌 그대로는 닿지 않는 이메일 주소
        HTTPException 400: 중복 아이디/이메일
    """
    # ── 닿지 않는 이메일을 계정에 박지 않는다 (2026-10-01 · 조각 ᵈʳᵛ-ʳᵉᵍᵉᵐᵃˡᶠ) ──
    # ★왜 — 이 자리에 검사가 0줄이었다★ `UserRegister.email` 은 그냥 `str` 이고
    #   저장소 전체에 `EmailStr`·이메일 정규식이 0곳이었다. 그래서 `hong.gmail.com`
    #   (`@` 빠뜨림)·`hong@gmail`(도메인 덜 침)·앞뒤 공백이 붙은 주소가 **그대로**
    #   `User.email` 이 됐다. 그 칸은 `unique·nullable=False` 라 영구다.
    # ★고객이 무엇을 잃었나★ 일반·앱 가입 고객은 비밀번호를 직접 정하므로 «지금»은
    #   들어올 수 있다. 잊은 뒤가 문제다 — 비밀번호 재설정은 이 주소로만 가고
    #   (`/api/auth/password-reset/email`), 이메일 인증도 이 주소로 간다. 둘 다
    #   안 닿으면 **비밀번호를 잊은 순간 돌아올 길이 0개**다.
    # ★같은 한 벌을 쓴다 — 새 정책 0벌★ 홈페이지 무료체험이 이미 쓰는 판정
    #   (`lead_spam_guard.enforce_email`)을 그대로 부른다. 이유 한 줄만 가입용이다.
    # ★한 자리에서 막는다★ 일반 가입(`/api/auth/register`)과 앱 무료체험
    #   (`/api/auth/trial-signup`) 이 **둘 다** 이 함수를 지난다.
    from app.services import lead_spam_guard
    email = lead_spam_guard.enforce_email(
        data.email, lead_spam_guard.BUCKET_SIGNUP,
        why=lead_spam_guard.EMAIL_WHY_SIGNUP_NOTICE,
    )

    if db.query(User).filter(User.username == data.username).first():
        raise HTTPException(status_code=400, detail="이미 사용 중인 아이디입니다.")
    # ★공백을 턴 값으로 견준다★ 종전에는 `data.email` 그대로여서 ` a@b.com ` 이
    #   `a@b.com` 과 다른 주소로 통과해 한 사람에게 계정이 둘 생길 수 있었다.
    # ★대소문자도 같은 눈으로 센다 (2026-10-01 · 조각 ᵈʳᵛ-ʳᵉᵍᵉᵐᵈᵘᵖ)★ 종전
    #   `User.email == email` 은 **글자까지** 같아야 걸렸다. 그런데 이 주소를 **쓰는**
    #   쪽은 전부 대소문자를 무시한다 — 이메일 로그인(`resolve_login_user:152`)·
    #   비밀번호 재설정(`resolve_user_by_email:174`)·소셜 통합(`social_auth:446`)·
    #   홈페이지 SSO(`sso:125`). 그래서 `Hong@Gmail.com` 으로 이미 가입한 고객이
    #   `hong@gmail.com` 으로 다시 가입하면 **중복을 못 보고 계정이 둘로 갈렸고**,
    #   그 뒤 이메일 로그인·재설정은 `.first()`(ORDER BY 없음)라 **둘 중 아무 쪽**을
    #   집었다. 결제로 붙은 라이선스는 한 행에만 서므로, 돈을 낸 고객이 다른 행으로
    #   들어가 **그대로 만료된 화면**을 보는 회가 생긴다.
    # ★새 정책 0벌★ 무료체험 신청(`trial.py:462`)이 이미 **같은 함수**로 센다.
    if resolve_user_by_email(db, email) is not None:
        raise HTTPException(
            status_code=400,
            detail=(
                "이미 사용 중인 이메일입니다. "
                "이 이메일로 바로 로그인하실 수 있고, "
                "비밀번호를 잊으셨다면 「비밀번호 찾기」를 이용해 주세요."
            ),
        )

    user = User(
        username=data.username,
        email=email,
        hashed_password=get_password_hash(data.password),
        full_name=data.full_name,
        login_fail_count=0,
        locked_until=None,
    )
    db.add(user)
    db.flush()

    account_number = "".join(random.choices(string.digits, k=12))
    account = Account(
        user_id=user.id,
        account_number=account_number,
        total_assets=10_000_000,
        cash_balance=10_000_000,
        invested_amount=0,
        total_profit=0,
        total_profit_rate=0,
        daily_profit=0,
        daily_profit_rate=0,
    )
    db.add(account)
    db.commit()
    db.refresh(user)

    # v11: 온보딩 1단계 (signup) 기록 — 실패해도 가입 흐름엔 영향 X
    try:
        from app.services.onboarding_service import record_step
        record_step(db, user.id, "signup", feature=user.username)
    except Exception:
        pass

    # v17: 이메일 인증 토큰 발급 + 발송 (SMTP 미설정 시 mock)
    try:
        from app.services.email_verification import issue_verification
        issue_verification(db, user)
    except Exception:
        pass

    tv = int(getattr(user, "token_version", 0) or 0)
    access_token = create_access_token({"sub": str(user.id), "username": user.username, "tv": tv})
    refresh_token = create_refresh_token({"sub": str(user.id), "tv": tv})

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user_id=user.id,
        username=user.username,
        user=UserOut.model_validate(user),
    )


# ─── 로그인 ───────────────────────────────────────────────────────────────────
def resolve_login_user(db: Session, identifier: str) -> User | None:
    """로그인 칸에 적힌 한 줄로 계정을 찾는다 — ★아이디 먼저, 없으면 이메일★.

    ★왜 생겼나(2026-10-01 · 조각 ᵈʳᵛ-ˡᵍⁿᵉᵐᵃⁱˡ)★ 홈페이지로 무료체험을 신청한 고객은
    **아이디를 고른 적이 없다** — `trial.py:_generate_username` 이 `홍길동12345` 처럼
    서버가 지어 준다. 고객이 직접 적어서 아는 유일한 식별자는 **제 이메일**인데
    로그인은 `User.username` 한 칸만 봤다. 그래서 이메일을 넣으면 언제나
    「아이디 또는 비밀번호가 올바르지 않습니다」였다.

    ★종전 로그인은 한 줄도 안 바뀐다★ 아이디 조회를 **먼저 그대로** 하고, 그 결과가
    없을 때만 — 그리고 입력에 `@` 가 있을 때만 — 이메일로 한 번 더 찾는다.
    대소문자는 무시한다(`Hong@X.com` == `hong@x.com`) — 메일 주소를 대문자로 적어
    두고 소문자로 치는 고객이 가장 흔한 실패였다.

    ★아이디 칸은 `strip()` 하지 않는다★ 종전 조회와 **완전히 같은 값**으로 찾아야
    이미 되던 로그인이 안 바뀐다. 공백 정리는 이메일 갈래에서만 한다.

    ★이메일 갈래는 `resolve_user_by_email` 한 자리를 쓴다 (조각 ᵈʳᵛ-ᵉᵐʳˢˡᵛᵒʳᵈ ·
    2026-10-01)★ `users.email` 의 `unique` 는 **글자 단위**라 「맞는 계정은 하나」가
    아니다 — `Hong@X.com` 과 `hong@x.com` 은 **둘 다 설 수 있다**(앞 조각
    `a27737e0c` 가 새로 서는 것을 막았을 뿐, 이미 갈라진 행은 그대로 있다).
    종전에는 이 자리가 곧장 소문자 대조라 `ORDER BY` 없이 **아무 행**을 집었고,
    재설정은 「적힌 그대로 먼저」를 집었다 — ★재설정한 계정과 로그인되는 계정이
    서로 달랐다★. 이제 두 문이 같은 함수를 쓴다.
    """
    user = db.query(User).filter(User.username == identifier).first()
    if user is not None:
        return user
    ident = (identifier or "").strip()
    if "@" not in ident:
        return None
    return resolve_user_by_email(db, ident)


def resolve_user_by_email(db: Session, email: str) -> User | None:
    """이메일 한 줄로 계정을 찾는다 — ★적힌 그대로 먼저, 없으면 대소문자 무시★.

    ★왜 생겼나(2026-10-01 · 조각 ᵈʳᵛ-ᵖʷʳˢᵗᵉᵐᵃⁱˡ)★ 비밀번호 재설정은 이메일을
    `User.email == email` **글자까지 똑같이** 대조했다. 그런데 `resolve_login_user`
    는 이미 대소문자를 무시한다 — 즉 ★로그인은 되는 주소로 재설정은 안 되는★
    비대칭이 있었다. 재설정 요청은 enumeration 방지로 **성공과 실패가 같은 응답**
    이라, 못 찾은 회에도 「보냈습니다」가 떠서 고객은 메일함만 하염없이 봤다.

    ★종전 조회는 한 줄도 안 바뀐다★ 적힌 그대로의 조회를 **먼저 그대로** 하고,
    그 결과가 없을 때만 소문자로 한 번 더 찾는다. 그래서 대소문자만 다른 두 행이
    (DB 유일성은 대소문자를 가린다) 있어도 **종전에 찾히던 쪽이 계속 이긴다**.

    ★소문자 갈래는 `ORDER BY id` 다 (조각 ᵈʳᵛ-ᵉᵐʳˢˡᵛᵒʳᵈ · 2026-10-01)★ 없으면
    Postgres 가 **아무 행**이나 돌려주므로, 같은 주소로 같은 요청을 두 번 해도
    다른 계정이 열릴 수 있었다. 가장 오래된 행 — 즉 **결제·라이선스가 붙어 있는
    원래 계정** — 이 이긴다. ★계정을 합치지는 않는다★(사람이 정할 몫이다).
    """
    ident = (email or "").strip()
    if not ident:
        return None
    user = db.query(User).filter(User.email == ident).first()
    if user is not None:
        return user
    return (
        db.query(User)
        .filter(func.lower(User.email) == ident.lower())
        .order_by(User.id)
        .first()
    )


def login_user(db: Session, data: UserLogin) -> TokenResponse:
    """사용자 인증 후 토큰을 발급한다.

    5회 연속 실패 시 30분 계정 잠금 처리.

    Args:
        db: SQLAlchemy 데이터베이스 세션
        data: 로그인 요청 (username, password)

    Returns:
        access_token + refresh_token 포함 TokenResponse

    Raises:
        HTTPException 401: 인증 실패
        HTTPException 429: 로그인 시도 횟수 초과 또는 계정 잠금
        HTTPException 403: 비활성 계정
    """
    user = resolve_login_user(db, data.username)

    # ── 계정 잠금 확인 ─────────────────────────────────────────────────────
    if user and user.locked_until:
        now = datetime.now(timezone.utc)
        locked_until = user.locked_until
        # timezone-aware 변환 (DB에서 naive datetime이 올 수 있음)
        if locked_until.tzinfo is None:
            locked_until = locked_until.replace(tzinfo=timezone.utc)
        if now < locked_until:
            remaining = int((locked_until - now).total_seconds() // 60) + 1
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"로그인 시도가 너무 많습니다. {remaining}분 후 다시 시도하세요.",
            )
        else:
            # 잠금 해제
            user.locked_until = None
            user.login_fail_count = 0
            db.commit()

    # ── 인증 실패 처리 ─────────────────────────────────────────────────────
    if not user or not verify_password(data.password, user.hashed_password):
        # 홈페이지(그누보드) SSO 폴백 — 홈페이지 가입 = 프로그램 로그인 (원웨이 계정 통합).
        # 홈페이지 아이디/비번이 맞으면 로컬 User 자동 발급/동기 후 정상 로그인 흐름 재개.
        from app.services.gnuboard_sso import try_homepage_sso
        sso_user = try_homepage_sso(db, data.username, data.password)
        if sso_user is not None:
            user = sso_user
        else:
            if user:
                user.login_fail_count = (user.login_fail_count or 0) + 1
                if user.login_fail_count >= MAX_LOGIN_ATTEMPTS:
                    user.locked_until = datetime.now(timezone.utc) + timedelta(
                        minutes=LOCKOUT_DURATION_MINUTES
                    )
                    db.commit()
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail=f"로그인 실패 {MAX_LOGIN_ATTEMPTS}회 초과. "
                               f"{LOCKOUT_DURATION_MINUTES}분간 계정이 잠깁니다.",
                    )
                db.commit()
            # 사용자 존재 여부를 노출하지 않는 일반 에러 메시지
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="아이디 또는 비밀번호가 올바르지 않습니다.",
            )

    if not user.is_active:
        raise HTTPException(status_code=403, detail="비활성화된 계정입니다.")

    # ── 로그인 성공 → 실패 카운터 초기화 ──────────────────────────────────
    user.login_fail_count = 0
    user.locked_until = None

    # ★계좌 행이 없는 고객을 여기서 메운다★ (2026-09-24 · 조각 `ᵈʳᵛ-h⁴ᵐ³²`)
    #   앞 조각(`ᵈʳᵛ-h⁴ᵐ³`)은 `Account` 를 만드는 자리를 **둘**로 셌는데
    #   (`register()` · `trial.py:411`) 실제로는 `User` 를 짓는 자리가 **아홉**이고
    #   그중 **다섯**이 계좌를 한 줄도 안 만든다(`git grep 'User('` 로 셌다) ::
    #
    #       services/gnuboard_sso.py:106      홈페이지(그누보드) 회원 자동 발급
    #                                          ← **바로 위 SSO 폴백이 부르는 그 자리다**
    #       api/routes/sso.py:112             /api/sso/gnuboard-login
    #       api/routes/gnuboard_ingest.py:59  홈페이지 가입 동기
    #       api/routes/admin_members.py:444   회원 이관 배치
    #       api/routes/admin_payment.py:99    결제 등록 시 신규 회원
    #
    #   ★홈페이지 가입이 곧 이 제품의 가입이다★ 위 폴백 주석이 적어 둔 그대로
    #   「홈페이지 가입 = 프로그램 로그인」이라, 홈페이지로 들어온 고객은 계좌 행
    #   **없이** 로그인에 성공해 왔다. 그 고객이 만나던 것은 소셜 고객과 같다 —
    #   `POST /api/orders` 가 `order.py:57` 의 `account.cash_balance` 에서
    #   `account is None` 으로 **AttributeError** 가 되고, 마지막 한 벌은
    #   `OperationalError` 만 받으므로(`db_outage_text.py`) **500 · 평문
    #   `Internal Server Error`** 가 그대로 나갔다.
    #
    #   ★가입 자리마다 따로 붙이지 않고 로그인 한 곳에서 메운다★ 다섯 자리는
    #   전부 「이 고객은 곧 로그인한다」로 끝나고, 이미 가입해 둔 고객은 다시
    #   가입하지 않는다 — 여기서 메우지 않으면 영영 계좌가 없다.
    #   (`social_auth.py:398` 이 기존 소셜 고객에게 쓰는 것과 같은 수다.)
    #
    #   ★이미 있으면 한 칸도 안 건드린다★ `ensure_user_account` 가 그것을 못 박는다 —
    #   그러지 않으면 로그인할 때마다 고객이 굴린 돈이 시드로 되돌아간다.
    #   무료체험이 0원으로 연 계좌도 그래서 안전하다(`trial.py:411`).
    ensure_user_account(db, user.id)

    db.commit()

    tv = int(getattr(user, "token_version", 0) or 0)
    access_token = create_access_token({"sub": str(user.id), "username": user.username, "tv": tv})
    refresh_token = create_refresh_token({"sub": str(user.id), "tv": tv})

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user_id=user.id,
        username=user.username,
        user=UserOut.model_validate(user),
    )


# ─── 토큰 갱신 (Refresh Token Rotation) ──────────────────────────────────────
def refresh_access_token(db: Session, refresh_token: str) -> TokenResponse:
    """
    Refresh Token Rotation:
    - 유효한 refresh token 검증
    - 새 access token + 새 refresh token 발급
    - 이전 refresh token은 무효화 (stateless JWT → 만료로 대체)
    """
    payload = decode_token(refresh_token)
    if not payload or payload.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="유효하지 않은 리프레시 토큰입니다.")

    try:
        user_id = int(payload.get("sub"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=401, detail="토큰 형식이 올바르지 않습니다.")

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="사용자를 찾을 수 없습니다.")

    # 토큰 버전 대조 — 비번 변경/재설정으로 token_version 이 올라갔으면 이 refresh 는 폐기.
    # (tv 클레임 없는 구 refresh 는 0 으로 간주 → 하위호환)
    tv = int(getattr(user, "token_version", 0) or 0)
    if int(payload.get("tv") or 0) != tv:
        raise HTTPException(status_code=401, detail="세션이 만료되었습니다. 다시 로그인해주세요.")

    # Rotation: 새 토큰 쌍 발급
    new_access = create_access_token({"sub": str(user.id), "username": user.username, "tv": tv})
    new_refresh = create_refresh_token({"sub": str(user.id), "tv": tv})

    return TokenResponse(
        access_token=new_access,
        refresh_token=new_refresh,
        user_id=user.id,
        username=user.username,
        user=UserOut.model_validate(user),
    )
