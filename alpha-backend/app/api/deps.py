from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from app.db.database import get_db
from app.core.security import decode_token
from app.models.models import User

security = HTTPBearer()
security_optional = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db),
) -> User:
    token = credentials.credentials
    payload = decode_token(token)
    if not payload or payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="유효하지 않은 토큰입니다.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user_id = int(payload.get("sub"))
    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="사용자를 찾을 수 없습니다.")
    # 토큰 버전 대조 — 비번 변경/재설정 시 token_version 이 올라가 기존 토큰은 폐기된다.
    # (tv 클레임 없는 구 토큰은 0 으로 간주 → 최초 비번변경 전까지 하위호환)
    if int(payload.get("tv") or 0) != int(getattr(user, "token_version", 0) or 0):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="세션이 만료되었습니다. 다시 로그인해주세요.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_current_user_optional(
    credentials: HTTPAuthorizationCredentials | None = Depends(security_optional),
    db: Session = Depends(get_db),
) -> User | None:
    """토큰이 있으면 사용자를, 없거나 무효면 None 을 반환하는 선택적 인증.

    공개 조회 엔드포인트(커뮤니티 목록/상세 등)에서 '로그인했으면 개인화
    (차단 필터 등), 아니면 공개 기본 뷰'를 제공하기 위한 의존성.
    무효 토큰이어도 401 을 던지지 않고 익명으로 처리한다(기존 공개 계약 유지).
    """
    if credentials is None:
        return None
    payload = decode_token(credentials.credentials)
    if not payload or payload.get("type") != "access":
        return None
    try:
        user_id = int(payload.get("sub"))
    except (TypeError, ValueError):
        return None
    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
    if not user:
        return None
    if int(payload.get("tv") or 0) != int(getattr(user, "token_version", 0) or 0):
        return None
    return user


def get_current_viewer(
    credentials: HTTPAuthorizationCredentials | None = Depends(security_optional),
    db: Session = Depends(get_db),
) -> User | None:
    """토큰을 **안 실은** 회만 익명으로 본다 — 실었는데 무효면 401.

    `get_current_user_optional` 과 갈리는 자리는 한 군데다: 클라이언트가
    `Authorization` 을 실었는데 그 토큰이 무효인 회(서명 불일치·만료·`tv` 어긋남).
    그쪽은 그 회를 **조용히 익명으로** 떨어뜨리는데, 개인화가 걸린 조회
    (커뮤니티 차단 필터)에서는 그러면 «차단해 둔 작성자의 글이 다시 보이는» 답이
    200 으로 나간다 — 화면은 실패한 줄 모르고, 고객은 자기가 로그아웃된 줄도 모른다.
    401 이면 양쪽 앱이 **이미 가진** 「재발급 한 번, 재시도 한 번」이 그대로 돈다
    (PC `authedFetch` · 폰 `ApiClient.request`). 재발급이 거절되면 세션이 정직하게 끝난다.

    ★비로그인 공개 조회는 한 글자도 안 바뀐다★ 헤더가 아예 없으면 `None`(200 · 공개 뷰).
    ★판정을 두 벌로 두지 않는다★ 토큰을 푸는 몫도 401 문구도 `get_current_user` 그대로다.
    """
    if credentials is None:
        return None
    return get_current_user(credentials=credentials, db=db)


def get_current_admin(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="관리자 권한이 필요합니다.")
    return current_user
