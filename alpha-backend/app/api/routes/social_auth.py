"""
social_auth.py — SNS OAuth 로그인 (카카오 / 네이버 / 구글)
1초 가입: 소셜 계정으로 자동 회원가입 + JWT 발급
"""
import html
import json
import logging
import os
import random
import secrets
import string
from typing import Optional
from urllib.parse import urlsplit, urlunsplit
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.routing import APIRoute
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.models.models import User, SocialAccount
from app.core.security import create_access_token, create_refresh_token, get_password_hash
from app.services import lead_spam_guard
from app.services.account_provision import ensure_user_account
from app.services.auth_service import resolve_user_by_email

logger = logging.getLogger(__name__)


# ── 오류 응답: JSON 대신 사람이 읽을 한국어 HTML ─────────────────────────────
# OAuth 는 데스크톱의 OAuth BrowserWindow(브라우저 창)에서 열리므로, 오류를
# JSON 으로 내리면 사용자에게 pretty-print 된 raw JSON 이 그대로 노출된다.
# → 한국어 안내 HTML 페이지로 변환하고, <script> 로 location.hash 에
#   social_error= 를 실어 electron 메인(did-navigate-in-page)이 감지해
#   창을 닫고 친절한 오류 메시지를 renderer 에 반환하게 한다.

_RETURN_URL_MAX_LEN = 500


def _allowed_return_origins() -> set:
    """돌아갈 곳으로 인정하는 오리진 = 우리 웹 프론트 허용 목록(CORS_ORIGINS).

    ★오픈 리다이렉트 방지★ 임의 호스트를 링크로 만들지 않는다. 목록을 읽지
    못하면 아무 곳도 인정하지 않는다(모르면 링크를 안 만든다).
    """
    try:
        from app.core.config import settings
        origins = list(getattr(settings, "CORS_ORIGINS", []) or [])
    except Exception:  # noqa: BLE001 — 설정을 못 읽으면 링크를 포기한다
        return set()
    out = set()
    for o in origins:
        try:
            parsed = urlsplit(str(o).strip())
        except ValueError:
            continue
        if parsed.scheme in ("http", "https") and parsed.netloc:
            out.add(f"{parsed.scheme}://{parsed.netloc}")
    return out


def _validate_return_url(raw: Optional[str]) -> Optional[str]:
    """돌아갈 곳으로 써도 되는 URL 인지 검사. 아니면 None.

    ★오픈 리다이렉트 방지★ 허용 오리진(CORS_ORIGINS) 안의 http/https 만 통과한다.
    프래그먼트는 버린다(서버에 오지도 않는다). 경로·쿼리는 그대로 둬야 사용자가
    있던 그 화면(예: /trial.php)으로 정확히 돌아간다.
    """
    if not raw or len(raw) > _RETURN_URL_MAX_LEN:
        return None
    try:
        parsed = urlsplit(raw)
    except ValueError:
        return None
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return None
    if f"{parsed.scheme}://{parsed.netloc}" not in _allowed_return_origins():
        return None
    return urlunsplit((parsed.scheme, parsed.netloc, parsed.path, parsed.query, ""))


def _referer_return_url(request: Optional[Request]) -> Optional[str]:
    """Referer 로 잡히는 '직전 우리 페이지'. 없으면 None.

    브라우저 탭 전체가 이동해 온 **시작 다리**(홈페이지 trial.php 의 <a href> →
    /api/auth/kakao)에서만 잡힌다. 데스크톱 OAuth 창·제공자 콜백은 Referer 가
    없거나 남의 호스트다.
    """
    if request is None:
        return None
    try:
        ref = request.headers.get("referer") or ""
    except Exception:  # noqa: BLE001
        return None
    return _validate_return_url(ref)


def _safe_return_url(request: Optional[Request]) -> Optional[str]:
    """오류 화면에서 사용자를 돌려보낼 곳(=직전 우리 페이지). 없으면 None.

    ★콜백 다리가 막다른 화면이던 자리★ 제공자에서 돌아오는
    /api/auth/{provider}/callback 은 Referer 가 제공자 호스트이거나 아예 없어서
    Referer 만 보면 **항상** None 이었다. 신청서를 다 쓰고 소셜 로그인을 눌렀다가
    콜백에서 실패한 사용자는 「이 창은 잠시 후 자동으로 닫힙니다」라는 (탭 전체
    이동에서는 사실이 아닌) 안내만 보고 갇혔다. 그래서 시작 다리에서 심어 둔
    왕복 쿠키를 **다시 검증해서** 두 번째 근거로 쓴다.
    """
    url = _referer_return_url(request)
    if url:
        return url
    if request is None:
        return None
    try:
        raw = request.cookies.get(_RETURN_COOKIE)
    except Exception:  # noqa: BLE001
        return None
    return _validate_return_url(raw)


def _error_page(
    message: str,
    status_code: int = 400,
    return_url: Optional[str] = None,
) -> HTMLResponse:
    """한국어 오류 HTML 페이지 (+ 프래그먼트로 electron 에 오류 전달).

    return_url 이 있으면(=브라우저 탭이 우리 페이지에서 넘어온 경우) 막다른
    화면으로 두지 않고 그 페이지로 돌아가는 버튼을 그린다.
    """
    safe_html = html.escape(message)
    # JS 문자열 리터럴 안전 주입 — '<' 이스케이프로 </script> 조기 종료 차단
    safe_js = json.dumps(message, ensure_ascii=False).replace("<", "\\u003c")
    if return_url:
        # ★막다른 화면으로 두지 않는다★ 브라우저 탭이 우리 페이지(예: 홈페이지
        # 신청서)에서 통째로 넘어온 경우다. 창을 닫으라는 안내는 여기서 거짓이다.
        safe_url = html.escape(return_url, quote=True)
        tail_html = (
            "<p>소셜 로그인 대신 <b>직접 입력</b>으로 신청을 이어가실 수 있습니다.</p>"
            f'<a class="back" id="back" href="{safe_url}">&#8592; 이전 화면으로 돌아가기</a>'
        )
        # 뒤로 가면 브라우저가 작성 중이던 입력을 되살려 준다(bfcache). 되살릴 수
        # 없거나 뒤로 갈 곳이 없으면 그냥 링크로 이동한다 — 어느 쪽이든 갇히지 않는다.
        back_js = (
            "(function(){var a=document.getElementById('back');if(!a)return;"
            "a.addEventListener('click',function(ev){"
            "if(document.referrer!==a.href||history.length<=__hashSteps)return;"
            "ev.preventDefault();var href=a.href;"
            "setTimeout(function(){try{location.href=href;}catch(e){}},600);"
            "try{history.go(-__hashSteps);}catch(e){location.href=href;}});})();"
        )
    else:
        # 데스크톱 OAuth 창·제공자 콜백 등 — 돌아갈 우리 페이지를 모른다.
        tail_html = (
            "<p>이 창은 잠시 후 자동으로 닫힙니다.<br/>"
            "닫히지 않으면 창을 닫고 다시 시도해 주세요.</p>"
        )
        back_js = ""
    doc = f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>소셜 로그인 오류</title>
<style>
  body {{ margin:0; background:#0B0F1A; color:#E2E8F0;
         font-family:'Malgun Gothic','Apple SD Gothic Neo',sans-serif;
         display:flex; align-items:center; justify-content:center; min-height:100vh; }}
  .card {{ background:#111725; border:1px solid #28324A; border-radius:12px;
          padding:32px 36px; max-width:420px; text-align:center; }}
  .icon {{ font-size:32px; margin-bottom:12px; }}
  h1 {{ font-size:16px; margin:0 0 10px; color:#F8FAFC; }}
  p  {{ font-size:13px; line-height:1.7; margin:0; color:#94A3B8; }}
  .msg {{ color:#DE7A8B; margin-bottom:10px; }}
  .back {{ display:inline-block; margin-top:18px; padding:10px 18px; border-radius:8px;
          background:#1E293B; border:1px solid #3B4A66; color:#E2E8F0;
          font-size:13px; text-decoration:none; }}
</style>
</head>
<body>
  <div class="card">
    <div class="icon">&#9888;&#65039;</div>
    <h1>소셜 로그인을 진행할 수 없습니다</h1>
    <p class="msg">{safe_html}</p>
    {tail_html}
  </div>
  <script>
var __hashSteps=1;
try{{var __h0=location.hash;location.hash='social_error='+encodeURIComponent({safe_js});if(location.hash!==__h0){{__hashSteps=2;}}}}catch(e){{}}
{back_js}
</script>
</body>
</html>"""
    resp = HTMLResponse(content=doc, status_code=status_code)
    resp.delete_cookie(_STATE_COOKIE, path="/api/auth")
    resp.delete_cookie(_RETURN_COOKIE, path="/api/auth")
    return resp


class _HTMLErrorRoute(APIRoute):
    """이 라우터의 모든 오류를 한국어 HTML 페이지로 변환하는 route class.

    엔드포인트 함수 자체는 기존대로 HTTPException 을 raise 한다(단위 테스트
    호환). HTTP 레이어에서만 JSON → HTML 로 바꾸므로 OAuth 창에 raw JSON 이
    노출되지 않는다.
    """

    def get_route_handler(self):
        original_handler = super().get_route_handler()

        async def custom_handler(request: Request) -> Response:
            try:
                return await original_handler(request)
            except HTTPException as exc:
                detail = exc.detail if isinstance(exc.detail, str) else "소셜 로그인 처리 중 오류가 발생했습니다."
                return _error_page(detail, exc.status_code, _safe_return_url(request))
            except RequestValidationError:
                # 예: 제공자가 code 없이 ?error= 로 돌아온 경우(사용자 취소 등)
                return _error_page("소셜 로그인이 취소되었거나 요청 정보가 올바르지 않습니다. 다시 시도해 주세요.", 400, _safe_return_url(request))
            except Exception:  # noqa: BLE001 — OAuth 창에 raw 500 JSON 노출 방지
                logger.exception("social auth 처리 중 예기치 못한 오류")
                return _error_page("소셜 로그인 처리 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.", 500, _safe_return_url(request))

        return custom_handler


router = APIRouter(prefix="/api/auth", tags=["Social Auth"], route_class=_HTMLErrorRoute)

# ── OAuth CSRF state ─────────────────────────────────────────────────────────
# state 를 HttpOnly 쿠키로 심고(로그인 시작) 콜백에서 쿼리 state 와 대조한다.
# 서버 세션 스토어 없이 CSRF(로그인 고정/위조 콜백)를 차단하는 표준 패턴.
_STATE_COOKIE = "alpha_oauth_state"
_STATE_MAX_AGE = 600  # 10분

# ── 돌아갈 곳(왕복 쿠키) ─────────────────────────────────────────────────────
# 시작 다리(우리 페이지 → /api/auth/{provider})에서만 Referer 로 알 수 있는
# '직전 우리 페이지'를, 제공자를 다녀오는 동안 들고 있기 위한 쿠키. 콜백에서
# 오류가 났을 때 막다른 화면 대신 돌아가는 버튼을 그리는 데만 쓴다.
_RETURN_COOKIE = "alpha_oauth_return"


def _log_access(request: Optional[Request], event: str, *, user_id=None) -> None:
    """접속 기록 — best-effort. ★기록 실패가 소셜 로그인을 절대 막지 않는다★.

    ★왜 여기에 있는가(2026-09-30 · 조각 ᵈʳᵛ-ˢᵒᶜᵃᶜˡ)★ 이 파일은 카카오·네이버·구글
    세 갈래로 **실제 액세스/리프레시 토큰을 발급하는 살아 있는 로그인 길**인데
    (`_homepage_cafe24/trial.php` · PC `components/login/SocialLoginButtons.tsx` 가 부른다)
    `record_access` 호출이 **0건**이었다(`grep -c` — auth.py 14 · password_reset.py 7 ·
    이 파일 0). 그래서 소셜로만 들어오는 고객의 「내 기록 › 접속」에는 「로그인」 줄이
    **한 줄도** 서지 않았다 — `/api/auth/refresh` 가 적는 「토큰 갱신」만 줄줄이 서서
    «이 세션이 언제·어느 기기에서 시작됐나» 를 가를 단서가 0곳이었다.

    IP/UA 는 `record_access_from_request` 내부에서 추출되며, 원문 IP 는 저장되지 않고
    해시(ip_hash)+앞2옥텟(ip_prefix)으로만 남는다(개인정보 최소화 — 종전 그대로).
    """
    try:
        from app.api.routes.access_logs import record_access_from_request
        record_access_from_request(request, event=event, user_id=user_id)
    except Exception:  # noqa: BLE001 — 접속 기록이 로그인 흐름을 깨선 안 된다
        pass


def _new_state() -> str:
    return secrets.token_urlsafe(24)


def _set_state_cookie(resp: RedirectResponse, state: str) -> None:
    resp.set_cookie(
        _STATE_COOKIE,
        state,
        max_age=_STATE_MAX_AGE,
        httponly=True,
        secure=True,
        samesite="lax",
        path="/api/auth",
    )


def _set_return_cookie(resp: RedirectResponse, request: Optional[Request]) -> None:
    """돌아갈 곳을 OAuth 왕복 동안만 들고 간다(state 쿠키와 같은 수명·범위).

    ★모르면 아무것도 심지 않는다★ Referer 가 없거나 허용 오리진이 아니면
    쿠키를 만들지 않는다 — 콜백 오류 화면은 그때 링크를 그리지 않는다.
    """
    url = _referer_return_url(request)
    if not url:
        return
    resp.set_cookie(
        _RETURN_COOKIE,
        url,
        max_age=_STATE_MAX_AGE,
        httponly=True,
        secure=True,
        samesite="lax",
        path="/api/auth",
    )


def _verify_state(request: Request, state: str) -> None:
    """콜백 state 가 로그인 시 심어둔 쿠키와 일치하는지 검증(불일치 시 400)."""
    expected = request.cookies.get(_STATE_COOKIE)
    if not expected or not state or not secrets.compare_digest(state, expected):
        raise HTTPException(status_code=400, detail="유효하지 않은 OAuth state (CSRF 차단)")

# ── 환경변수 ──────────────────────────────────────────────────────────────────
KAKAO_CLIENT_ID     = os.getenv("KAKAO_CLIENT_ID", "")
KAKAO_CLIENT_SECRET = os.getenv("KAKAO_CLIENT_SECRET", "")
KAKAO_REDIRECT_URI  = os.getenv("KAKAO_REDIRECT_URI", "https://yourdomain.com/api/auth/kakao/callback")

NAVER_CLIENT_ID     = os.getenv("NAVER_CLIENT_ID", "")
NAVER_CLIENT_SECRET = os.getenv("NAVER_CLIENT_SECRET", "")
NAVER_REDIRECT_URI  = os.getenv("NAVER_REDIRECT_URI", "https://yourdomain.com/api/auth/naver/callback")

GOOGLE_CLIENT_ID     = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")
GOOGLE_REDIRECT_URI  = os.getenv("GOOGLE_REDIRECT_URI", "https://yourdomain.com/api/auth/google/callback")

# 로그인 성공 후 프론트엔드 리다이렉트
FRONTEND_CALLBACK_URL = os.getenv("FRONTEND_CALLBACK_URL", "https://yourdomain.com/auth/social-callback")

# ★위 네 개의 기본값은 «설정 안 됨» 이라는 뜻의 자리표시자다★ 실제로 존재하는
# 주소가 아니다(yourdomain.com 은 우리 도메인이 아니다). 그런데 지금까지 화면은
# client_id 하나만 보고 고객을 카카오/네이버/구글 로그인 화면으로 보냈다 —
# 고객은 아이디·비번을 넣고 «동의» 까지 누른 뒤에야 없는 도메인으로 튕겼다.
# 값이 없으면 «없다» 고 먼저 말한다(§178). 아래 판정은 그 자리표시자만 가려낸다.
_PLACEHOLDER_HOST = "yourdomain.com"


def _is_unset_url(url: Optional[str]) -> bool:
    """이 주소가 «설정 안 됨» 인가.

    빈 값이거나, 이 파일이 기본값으로 넣어 둔 자리표시자 호스트면 True.
    ★설정된 주소를 함부로 «틀렸다» 고 판정하지 않는다★ 여기서 하는 일은
    「서버에 값이 안 들어왔다」를 알아보는 것뿐이고, 실제 콜백 주소가 제공자
    콘솔에 등록됐는지는 서버가 알 수 없다(그건 제공자만 안다).
    """
    if not url or not url.strip():
        return True
    try:
        parsed = urlsplit(url.strip())
    except ValueError:
        return True
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return True
    host = parsed.netloc.split("@")[-1].split(":")[0].lower()
    return host == _PLACEHOLDER_HOST


def _require_redirect_uri(provider_ko: str, redirect_uri: str) -> None:
    """이 로그인이 «끝까지 갈 수 있는지» 를 시작 전에 확인한다.

    ★왜 시작 전인가★ 여기서 막으면 고객은 버튼을 누른 자리에서 바로 사유를 보고
    직접 입력으로 넘어간다. 안 막으면 제공자 로그인 화면까지 가서 자격증명을
    입력하고 동의한 뒤에 실패한다 — 잃는 시간과 신뢰가 훨씬 크다.

    두 주소가 다 있어야 로그인이 끝난다:
      · redirect_uri — 제공자가 우리 서버로 돌아올 주소(없으면 콜백 자체가 안 온다)
      · FRONTEND_CALLBACK_URL — 우리 서버가 고객을 돌려보낼 화면(없으면 토큰을
        들려 보낼 곳이 없어 `_issue_tokens_redirect` 가 마지막에 실패한다)
    둘 중 하나만 없어도 결과는 같으므로 **둘 다 시작 전에** 본다.
    """
    if _is_unset_url(redirect_uri):
        raise HTTPException(
            status_code=503,
            detail=(
                f"{provider_ko} 로그인이 아직 서버에 연결되지 않았습니다"
                "(콜백 주소 미설정). 지금은 직접 입력으로 진행해 주세요."
            ),
        )
    if _is_unset_url(FRONTEND_CALLBACK_URL):
        raise HTTPException(
            status_code=503,
            detail=(
                f"{provider_ko} 로그인이 아직 서버에 연결되지 않았습니다"
                "(로그인 후 돌아갈 화면 미설정). 지금은 직접 입력으로 진행해 주세요."
            ),
        )



# ── 헬퍼 ─────────────────────────────────────────────────────────────────────

def _random_password() -> str:
    chars = string.ascii_letters + string.digits + "!@#$%"
    return "".join(random.choices(chars, k=16))


def _generate_username(base: str) -> str:
    base = (base or "user").replace(" ", "")[:8]
    suffix = "".join(random.choices(string.digits, k=5))
    return f"{base}{suffix}"


def _get_or_create_user(
    db: Session,
    provider: str,
    provider_id: str,
    email: str | None,
    full_name: str | None,
    email_verified: bool = True,
) -> User:
    """소셜 계정 기반으로 기존 유저 조회 또는 신규 생성.

    email_verified: 제공자가 '소유가 확인된 이메일'이라고 보증할 때만 True.
      미검증 이메일로 기존 User.email 에 매칭하면 타인 이메일을 등록한 소셜
      계정으로 남의 계정에 로그인하는 계정탈취가 가능하므로, 검증된 이메일일
      때만 기존 아이디 통합 로그인을 허용한다. 매칭이 없으면 기존대로 신규 생성.
    """
    social = (
        db.query(SocialAccount)
        .filter(SocialAccount.provider == provider, SocialAccount.provider_id == provider_id)
        .first()
    )
    if social:
        user = db.query(User).filter(User.id == social.user_id).first()
        if user is not None:
            # ★기존 소셜 고객도 여기서 메운다★ 이 경로는 그동안 `Account` 를 한 줄도
            # 만들지 않았다(조각 `ᵈʳᵛ-h⁴ᵐ³`). 이미 가입해 둔 고객은 다시 가입하지
            # 않으므로, 로그인하는 회에 채워 주지 않으면 영영 계좌가 없다.
            # 이미 있으면 한 칸도 안 건드린다 — `ensure_user_account` 참조.
            ensure_user_account(db, user.id)
            db.commit()
        return user

    # ★제공자가 준 주소를 «저장·대조에 쓸 한 벌의 글자»로 먼저 다듬는다★
    #   ⑴ 앞뒤 공백을 턴다 — 가입 경로(`enforce_email`)가 이미 그렇게 저장한다.
    #   ⑵ `users.email` 은 `String(100)` 이다(모델 23행). 넘는 주소를 그대로 넣으면
    #      저장 단계에서 DB 가 터져 고객은 소셜 로그인 자체를 **한 번도** 못 한다.
    #      닿지 않는 글자도 같다 — 그런 회는 합성 주소로 보내고 로그인은 되게 둔다.
    email = (email or "").strip() or None
    if email and not lead_spam_guard.email_ok(email):
        email = None
        email_verified = False

    # 검증된 이메일일 때만 기존 계정 통합 로그인 (미검증 매칭 금지 — 계정탈취 위험)
    #
    # ★대조를 소문자 순으로 한다 — 여기만 글자까지 견주고 있었다★
    # 가입은 고객이 적은 대로 저장한다(`Hong@Gmail.com`). 그런데 로그인·비밀번호
    # 찾기는 `func.lower(User.email)` 로 찾으므로(`auth_service:152`·`:174`) 시스템은
    # 이미 두 글자를 **같은 계정**으로 다룬다. 이 한 자리만 `==` 라서, 제공자가 대소문자를
    # 다르게 준 회(네이버·카카오는 고객이 적은 대로 준다)에 **매칭이 빗나가고**
    # `unique` 는 글자 단위라 충돌도 안 나 **텅 빈 새 계정**이 하나 더 생겼다.
    # 그 고객은 소셜로 들어갈 때마다 전략도 결제 이력도 없는 빈 화면을 봤다.
    user = None
    if email and email_verified:
    # ★고르는 «순서»를 한 자리로 모은다 (조각 ᵈʳᵛ-ᵉᵐʳˢˡᵛᵒʳᵈ · 2026-10-01)★
    # 소문자 대조는 이미 맞춰져 있었다. 그러나 ★이미 갈라진 두 행★ 앞에서는
    # `ORDER BY` 가 없어 **아무 행**이나 집었고, 비밀번호 재설정만
    # `resolve_user_by_email` 로 「적힌 그대로 먼저」 골랐다 — 문 마다 답이 달랐다.
    # 같은 함수를 쓴다: 적힌 그대로 → 없으면 소문자 중 가장 오래된 행.
        user = resolve_user_by_email(db, email)

    if not user:
        # 신규 1초 가입
        for _ in range(10):
            username = _generate_username(full_name or provider)
            if not db.query(User).filter(User.username == username).first():
                break
        new_email = email or f"{provider}_{provider_id}@social.alpha"
        # 미검증 이메일이 이미 다른 계정에 있으면 unique 충돌 방지 — 합성 주소 사용
        # (여기도 소문자 순이다 — `==` 면 충돌을 못 보고 저장 단계에서 터진다)
        if (
            email
            and not email_verified
            and db.query(User).filter(func.lower(User.email) == email.lower()).first()
        ):
            new_email = f"{provider}_{provider_id}@social.alpha"
        user = User(
            username=username,
            email=new_email,
            hashed_password=get_password_hash(_random_password()),
            full_name=full_name or "",
            is_active=True,
            is_admin=False,
        )
        db.add(user)
        db.flush()

    # ★계좌 행을 여기서 보장한다★ 아이디로 가입한 고객은 `auth_service.register()`
    # 가 만들어 주는데 이 경로는 안 만들었다 — 그 고객은 `POST /api/orders` 가
    # `account.cash_balance` 에서 AttributeError 로 터지고(`order.py:57`),
    # `/api/account/summary` 는 지어낸 0 을 냈다(조각 `ᵈʳᵛ-h⁴ᵐ³`).
    ensure_user_account(db, user.id)

    # SocialAccount 연결
    social = SocialAccount(
        user_id=user.id,
        provider=provider,
        provider_id=provider_id,
    )
    db.add(social)
    db.commit()
    db.refresh(user)
    return user


def _issue_tokens_redirect(user: User, request: Optional[Request] = None) -> Response:
    # ★돌아갈 화면이 설정 안 됐으면 토큰을 들려 보내지 않는다★
    # FRONTEND_CALLBACK_URL 이 자리표시자면 그 주소는 우리 것이 아니다. 토큰은
    # 프래그먼트(#)라 서버로 전송되진 않지만, 그 페이지의 스크립트는 브라우저에서
    # location.hash 를 그대로 읽을 수 있다 — 남의 도메인에 액세스/리프레시 토큰을
    # 넘겨 주는 셈이다. 로그인을 못 마쳤다고 말하는 편이 낫다(§178: 모르면 모른다고).
    if _is_unset_url(FRONTEND_CALLBACK_URL):
        logger.error(
            "FRONTEND_CALLBACK_URL 미설정 — 소셜 로그인 성공 후 돌려보낼 화면이 없어 토큰을 발급하지 않았습니다"
        )
        return _error_page(
            "로그인은 확인됐지만, 로그인 후 돌아갈 화면이 서버에 설정되지 않아 "
            "로그인을 마칠 수 없습니다. 지금은 아이디·비밀번호로 로그인해 주세요.",
            503,
            _safe_return_url(request),
        )
    # 토큰 버전(tv) 클레임 — 비번 변경/강제 로그아웃 시 token_version 이 올라가고
    # deps/refresh 에서 tv 를 대조하므로, 소셜 토큰에도 포함해야 로그인이 유지된다.
    # (auth_service.py 의 로그인 토큰 발급과 동일 패턴)
    tv = int(getattr(user, "token_version", 0) or 0)
    # ★여기가 «로그인이 성립한» 자리다(2026-09-30 · 조각 ᵈʳᵛ-ˢᵒᶜᵃᶜˡ)★
    #   위 `_is_unset_url` 문에서 되돌아가는 회는 토큰을 한 개도 안 들려 보낸다 —
    #   고객은 로그인을 마치지 못했다. 그 회에 「로그인」 줄을 적으면 거짓이다(§178).
    #   그래서 그 문 **뒤**·토큰 발급과 **같은 자리**에 둔다. 세 제공자
    #   (카카오·네이버·구글) 콜백이 전부 이 함수 하나로 모이므로 적는 자리도 한 곳이다 —
    #   제공자가 늘어도 따라온다.
    #   ★제공자 이름은 아직 안 적는다★ `VALID_EVENTS` 에 없는 값은 `unknown` 으로
    #   갈려 저장되고, 두 기기의 `accessEventLabel` 이 영문 원문을 그대로 찍는다.
    #   새 어휘를 세우는 일은 읽는 쪽 둘을 같이 고쳐야 한다 — 조각 `ᵈʳᵛ-ˢᵒᶜᵃᶜˡ²` 몫이다.
    _log_access(request, "login", user_id=user.id)
    access_token = create_access_token({"sub": str(user.id), "username": user.username, "tv": tv})
    refresh_token = create_refresh_token({"sub": str(user.id), "tv": tv})
    # ★토큰은 쿼리(?)가 아니라 프래그먼트(#)로 전달★ — 프래그먼트는 서버로
    # 전송되지 않아 액세스 로그/Referer 헤더에 토큰이 남지 않는다(누출 차단).
    redirect_url = (
        f"{FRONTEND_CALLBACK_URL}"
        f"#access_token={access_token}"
        f"&refresh_token={refresh_token}"
        f"&user_id={user.id}"
    )
    resp = RedirectResponse(url=redirect_url)
    # 1회용 쿠키 제거(state · 돌아갈 곳)
    resp.delete_cookie(_STATE_COOKIE, path="/api/auth")
    resp.delete_cookie(_RETURN_COOKIE, path="/api/auth")
    return resp


# ── 카카오 ────────────────────────────────────────────────────────────────────

@router.get("/kakao", summary="카카오 OAuth 시작")
def kakao_login(request: Request = None):
    if not KAKAO_CLIENT_ID:
        raise HTTPException(status_code=503, detail="카카오 OAuth 미설정")
    _require_redirect_uri("카카오", KAKAO_REDIRECT_URI)
    state = _new_state()
    url = (
        "https://kauth.kakao.com/oauth/authorize"
        f"?client_id={KAKAO_CLIENT_ID}"
        f"&redirect_uri={KAKAO_REDIRECT_URI}"
        "&response_type=code"
        "&scope=profile_nickname,account_email"
        f"&state={state}"
    )
    resp = RedirectResponse(url=url)
    _set_state_cookie(resp, state)
    # 제공자를 다녀오는 동안 «돌아갈 곳» 을 들고 간다 — 콜백에서 실패해도
    # 막다른 화면이 되지 않게(신청서를 통째로 잃지 않게) 하기 위한 것뿐이다.
    _set_return_cookie(resp, request)
    return resp


@router.get("/kakao/callback", summary="카카오 OAuth 콜백")
def kakao_callback(request: Request, code: str, state: str = "", db: Session = Depends(get_db)):
    _verify_state(request, state)
    # 토큰 교환
    token_resp = httpx.post(
        "https://kauth.kakao.com/oauth/token",
        data={
            "grant_type": "authorization_code",
            "client_id": KAKAO_CLIENT_ID,
            "client_secret": KAKAO_CLIENT_SECRET,
            "redirect_uri": KAKAO_REDIRECT_URI,
            "code": code,
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        timeout=10,
    )
    if token_resp.status_code != 200:
        raise HTTPException(status_code=400, detail="카카오 토큰 교환 실패")

    access_token = token_resp.json().get("access_token")

    # 사용자 정보
    profile_resp = httpx.get(
        "https://kapi.kakao.com/v2/user/me",
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=10,
    )
    if profile_resp.status_code != 200:
        raise HTTPException(status_code=400, detail="카카오 프로필 조회 실패")

    data     = profile_resp.json()
    kakao_id = str(data.get("id"))
    kakao_acc = data.get("kakao_account", {})
    email    = kakao_acc.get("email")
    name     = kakao_acc.get("profile", {}).get("nickname") or kakao_acc.get("name")
    # 카카오가 검증했다고 보증한 이메일만 기존 계정 통합 로그인에 사용
    email_verified = bool(email) and bool(kakao_acc.get("is_email_verified"))

    user = _get_or_create_user(db, "kakao", kakao_id, email, name, email_verified=email_verified)
    return _issue_tokens_redirect(user, request)


# ── 네이버 ────────────────────────────────────────────────────────────────────

@router.get("/naver", summary="네이버 OAuth 시작")
def naver_login(request: Request = None):
    if not NAVER_CLIENT_ID:
        raise HTTPException(status_code=503, detail="네이버 OAuth 미설정")
    _require_redirect_uri("네이버", NAVER_REDIRECT_URI)
    state = _new_state()
    url = (
        "https://nid.naver.com/oauth2.0/authorize"
        f"?client_id={NAVER_CLIENT_ID}"
        f"&redirect_uri={NAVER_REDIRECT_URI}"
        "&response_type=code"
        f"&state={state}"
    )
    resp = RedirectResponse(url=url)
    _set_state_cookie(resp, state)
    # 제공자를 다녀오는 동안 «돌아갈 곳» 을 들고 간다 — 콜백에서 실패해도
    # 막다른 화면이 되지 않게(신청서를 통째로 잃지 않게) 하기 위한 것뿐이다.
    _set_return_cookie(resp, request)
    return resp


@router.get("/naver/callback", summary="네이버 OAuth 콜백")
def naver_callback(request: Request, code: str, state: str = "", db: Session = Depends(get_db)):
    _verify_state(request, state)
    token_resp = httpx.post(
        "https://nid.naver.com/oauth2.0/token",
        data={
            "grant_type": "authorization_code",
            "client_id": NAVER_CLIENT_ID,
            "client_secret": NAVER_CLIENT_SECRET,
            "redirect_uri": NAVER_REDIRECT_URI,
            "code": code,
            "state": state,
        },
        timeout=10,
    )
    if token_resp.status_code != 200:
        raise HTTPException(status_code=400, detail="네이버 토큰 교환 실패")

    access_token = token_resp.json().get("access_token")

    profile_resp = httpx.get(
        "https://openapi.naver.com/v1/nid/me",
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=10,
    )
    if profile_resp.status_code != 200:
        raise HTTPException(status_code=400, detail="네이버 프로필 조회 실패")

    info    = profile_resp.json().get("response", {})
    naver_id = info.get("id")
    email   = info.get("email")
    name    = info.get("name")
    # 네이버 response.email 은 네이버가 소유 확인한 회원 이메일(별도 플래그 없음)
    email_verified = bool(email)

    user = _get_or_create_user(db, "naver", str(naver_id), email, name, email_verified=email_verified)
    return _issue_tokens_redirect(user, request)


# ── 구글 ──────────────────────────────────────────────────────────────────────

@router.get("/google", summary="구글 OAuth 시작")
def google_login(request: Request = None):
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=503, detail="구글 OAuth 미설정")
    _require_redirect_uri("구글", GOOGLE_REDIRECT_URI)
    state = _new_state()
    url = (
        "https://accounts.google.com/o/oauth2/v2/auth"
        f"?client_id={GOOGLE_CLIENT_ID}"
        f"&redirect_uri={GOOGLE_REDIRECT_URI}"
        "&response_type=code"
        "&scope=openid%20email%20profile"
        "&access_type=offline"
        f"&state={state}"
    )
    resp = RedirectResponse(url=url)
    _set_state_cookie(resp, state)
    # 제공자를 다녀오는 동안 «돌아갈 곳» 을 들고 간다 — 콜백에서 실패해도
    # 막다른 화면이 되지 않게(신청서를 통째로 잃지 않게) 하기 위한 것뿐이다.
    _set_return_cookie(resp, request)
    return resp


@router.get("/google/callback", summary="구글 OAuth 콜백")
def google_callback(request: Request, code: str, state: str = "", db: Session = Depends(get_db)):
    _verify_state(request, state)
    token_resp = httpx.post(
        "https://oauth2.googleapis.com/token",
        data={
            "grant_type": "authorization_code",
            "client_id": GOOGLE_CLIENT_ID,
            "client_secret": GOOGLE_CLIENT_SECRET,
            "redirect_uri": GOOGLE_REDIRECT_URI,
            "code": code,
        },
        timeout=10,
    )
    if token_resp.status_code != 200:
        raise HTTPException(status_code=400, detail="구글 토큰 교환 실패")

    access_token = token_resp.json().get("access_token")

    profile_resp = httpx.get(
        "https://www.googleapis.com/oauth2/v2/userinfo",
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=10,
    )
    if profile_resp.status_code != 200:
        raise HTTPException(status_code=400, detail="구글 프로필 조회 실패")

    info      = profile_resp.json()
    google_id = info.get("id")
    email     = info.get("email")
    name      = info.get("name")
    # v2 userinfo 는 verified_email, OIDC userinfo 는 email_verified — 둘 다 수용.
    # 구글이 검증했다고 보증한 이메일만 기존 계정 통합 로그인에 사용.
    email_verified = bool(email) and bool(info.get("email_verified") or info.get("verified_email"))

    user = _get_or_create_user(db, "google", str(google_id), email, name, email_verified=email_verified)
    return _issue_tokens_redirect(user, request)
