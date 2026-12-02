"""lead_spam_guard — 홈페이지 신청서(무료체험·1:1 상담)의 **서버측** 요청 제한 (순수·프로세스 내)

★왜 있나 — BACKLOG P00 「trial.php·consult.php 맨 위 PHP POST 핸들러 전체가 죽은
코드다」의 남은 조각 ①(2026-09-09). 추측 0건, 소스로 셌다★

홈페이지 두 신청서의 방어 코드는 **한 번도 실행된 적이 없다.** 브라우저 JS 가
`preventDefault()` 하고 백엔드로 직행하므로 그 PHP 파일 자신에게는 POST 가 도달하지
않는다(`_homepage_cafe24/js/alpha-trial.js` · `consult.php` 인라인 스크립트).
그래서 실제 신청 경로는

  · `POST /api/v1/trial/register`
  · `POST /api/v1/consult/submit`

두 개뿐인데, 이 두 라우터에는 요청 제한이 **0건**이었다(grep). API 주소는 개발자
도구에 그대로 보인다 — 즉 한 대의 기계가 같은 신청서를 몇 백 건이든 밀어 넣을 수
있었고, 그 사이에 들어온 **진짜 신청은 상담 목록·텔레그램 알림에 묻힌다.**

★규칙을 새로 짓지 않았다 — PHP 원본과 같은 한 벌이다★
  · `trial.php:16`   `alpha_check_ip_limit($ip, $max = 3, $window = 300)`
  · `consult.php:12` `alpha_consult_check_ip($ip, $max = 3, $window = 300)`
같은 숫자를 쓴다. 두 곳이 다른 답을 내면 어느 쪽이 진짜 규칙인지 아무도 모르게 된다.
칸(`bucket`)은 신청서별로 따로 센다 — PHP 도 파일을 따로 썼고, 상담을 한 건 냈다는
이유로 무료체험 신청이 막히면 안 된다.

★정직하게 적는 한계(§178)★
  · 이 계수는 **프로세스 메모리**에 있다. 서버를 재시작하면 0 으로 돌아가고,
    인스턴스를 여러 벌 띄우면 벌마다 따로 센다. 대량 자동 제출을 늦추는 것이지
    "차단했다"고 말할 수 있는 물건이 아니다. 영구적인 계수가 필요해지면 DB·Redis 로
    옮긴다 — 그때도 임계값은 위 PHP 한 벌을 따른다.
  · IP 를 못 읽으면(프록시 헤더도 클라이언트 주소도 없음) **막지 않는다.** 못 읽었다는
    이유로 진짜 고객의 신청을 거절하면, 서버가 받아 줬을 신청을 우리가 버리는 것이다.
"""
from __future__ import annotations

import logging
import re
import time
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)

# PHP 원본과 같은 값 — 한쪽만 바꾸지 마라(위 독스트링 참고).
MAX_REQUESTS = 3
WINDOW_SEC = 300

# 칸 이름은 신청서 하나에 하나씩. `bucket:ip` 로 키를 만든다.
BUCKET_TRIAL = "trial"
BUCKET_CONSULT = "consult"
# 회원가입(일반 `/api/auth/register` · 앱 무료체험 `/api/auth/trial-signup`) —
# 두 경로 모두 `auth_service.register_user()` 한 자리를 지난다. 그 자리에서 센다.
BUCKET_SIGNUP = "signup"

# ── 걸린 건수를 센다 ────────────────────────────────────────────────────────
# ★왜 — 「막았다」만 알고 「얼마나」를 몰랐다(BACKLOG 조각 ②″)★
#   이 파일의 방어 셋(횟수·허니팟·전화번호)은 걸리면 조용히 4xx 를 던지고 끝났다.
#   그 수를 아무 데도 안 남기니 두 가지를 알 수 없었다 —
#     ⑴ 임계(3건/5분)가 맞는지. 0건이면 너무 느슨한지 아무도 안 오는지 모른다.
#     ⑵ **진짜 고객이 잘못 걸리고 있는지.** 허니팟은 비밀번호 관리자가 채우는
#        일이 드물게 있고, 그때 막히는 것은 사람이다. 그 사람은 다시 오지 않는다.
#   그래서 «무엇에 몇 건» 을 센다. 이 수를 보고 임계를 조정하는 것이 목적이다.
#
# ★「봇 N건 차단」이라고 부르지 않는다(§178)★ 우리가 아는 것은 「이 규칙에 걸렸다」
#   뿐이다. 걸린 쪽이 사람인지 기계인지는 여기서 알 수 없다.
#
# ★한계는 위 계수와 같다★ **프로세스 메모리**다 — 재시작하면 0 이고 인스턴스가
#   여러 벌이면 벌마다 따로 센다. 읽는 쪽이 그 사실을 함께 받도록 `since` 를 준다.
REASON_RATE = "rate_limit"        # 같은 IP 에서 창 안에 너무 많이
REASON_HONEYPOT = "honeypot"      # 사람은 볼 수 없는 칸이 채워짐
REASON_PHONE = "phone_format"     # 전화번호 형식이 아님
REASON_EMAIL = "email_format"     # 이메일 주소 형식이 아님(적힌 그대로는 닿지 않는다)
REASON_TOO_FAST = "too_fast"      # 폼을 연 지 너무 빨리 제출됨(가장 단순한 자동 제출)

_blocked: Dict[str, int] = {}
_blocked_since: float = time.time()
_blocked_last: Dict[str, float] = {}


def _count_block(bucket: str, reason: str) -> None:
    """걸린 건수를 세고 한 줄 남긴다. ★개인정보는 남기지 않는다★ IP·이름·번호 없이
    「어느 신청서가 어느 규칙에 걸렸다」만 적는다 — 그 이상은 이 수를 보는 데 필요 없다."""
    key = f"{bucket}:{reason}"
    _blocked[key] = _blocked.get(key, 0) + 1
    _blocked_last[key] = time.time()
    logger.warning("[LeadSpamGuard] %s 신청이 %s 규칙에 걸렸다 (누적 %d건)",
                   bucket, reason, _blocked[key])


def blocked_counts() -> dict:
    """지금까지 걸린 건수. 어드민이 읽는다.

    ★「0건」과 「안 세고 있었다」는 다른 말이다★ `since` 를 함께 준다 — 프로세스가
    방금 떴으면 0 은 「조용했다」가 아니라 「아직 잴 시간이 없었다」는 뜻이다.
    """
    return {
        "counts": dict(_blocked),
        "since": _blocked_since,
        "last_at": dict(_blocked_last),
        "note": ("이 수는 프로세스 메모리다 — 재시작하면 0 으로 돌아가고 "
                 "인스턴스가 여러 벌이면 벌마다 따로 센다. "
                 "「걸렸다」는 뜻이지 「봇이었다」는 뜻이 아니다."),
    }

# key -> 요청 시각(monotonic) 목록. 벽시계가 아니라 monotonic 이다 — 시각 보정(NTP)이
# 창을 뒤로 밀어 이미 센 요청을 없던 일로 만들지 않게 한다.
_hits: Dict[str, List[float]] = {}

# 키가 무한정 늘지 않게 하는 상한. 넘으면 만료된 키부터 버린다.
_MAX_KEYS = 20000


def client_ip(request) -> str:
    """요청을 낸 쪽의 IP. 못 읽으면 빈 문자열.

    ★프록시 뒤에서 `request.client.host` 는 **프록시의 주소**다★ 운영 백엔드는
    프록시 뒤에 있어서 그 값만 보면 모든 고객이 한 IP 로 뭉쳐 서로의 몫을 잡아먹는다.
    그래서 `X-Forwarded-For` 의 **맨 왼쪽**(원 클라이언트)을 먼저 본다.
    """
    headers = getattr(request, "headers", None)
    if headers is not None:
        xff = headers.get("x-forwarded-for") or ""
        first = xff.split(",")[0].strip()
        if first:
            return first[:64]
        real = (headers.get("x-real-ip") or "").strip()
        if real:
            return real[:64]
    client = getattr(request, "client", None)
    host = getattr(client, "host", None) if client is not None else None
    return (host or "")[:64]


def _prune(now: float) -> None:
    """창 밖으로 나간 키를 버린다. 키 수가 상한을 넘을 때만 훑는다."""
    if len(_hits) <= _MAX_KEYS:
        return
    dead = [k for k, ts in _hits.items() if not ts or now - ts[-1] >= WINDOW_SEC]
    for k in dead:
        _hits.pop(k, None)


def check_and_record(
    bucket: str,
    ip: str,
    *,
    max_requests: int = MAX_REQUESTS,
    window_sec: int = WINDOW_SEC,
) -> Optional[int]:
    """이 IP 가 지금 한 건 더 낼 수 있으면 `None`, 막히면 **몇 초 뒤에 되는지**.

    통과한 회차만 센다(PHP 원본과 같다) — 막힌 요청이 창을 계속 뒤로 미는 구조면
    한 번 막힌 사람이 영영 못 내게 된다.

    ★IP 를 못 읽으면 막지 않는다(§178)★ 빈 문자열이면 `None`.
    """
    if not ip:
        return None

    now = time.monotonic()
    key = f"{bucket}:{ip}"
    hits = [t for t in _hits.get(key, ()) if now - t < window_sec]

    if len(hits) >= max_requests:
        _hits[key] = hits
        # 가장 오래된 것이 창을 벗어나면 한 자리가 난다.
        return max(1, int(window_sec - (now - hits[0])) + 1)

    hits.append(now)
    _hits[key] = hits
    _prune(now)
    return None


def reset() -> None:
    """계수를 비운다 — 테스트 격리용(프로세스 전역 상태라 회차마다 되돌린다)."""
    global _blocked_since
    _hits.clear()
    _blocked.clear()
    _blocked_last.clear()
    _blocked_since = time.time()


def enforce(bucket: str, request) -> None:
    """라우터에서 부르는 한 줄 — 막히면 429 를 던진다.

    ★문구는 한 벌이다★ 두 신청서가 같은 규칙에 걸리므로 같은 말을 한다. 무엇에
    걸렸는지(같은 인터넷 연결·몇 분)를 숨기지 않는다 — 고객이 다시 시도할 시점을
    스스로 판단할 수 있어야 한다.
    """
    from fastapi import HTTPException  # 순수 계수 로직과 웹 계층을 섞지 않는다

    retry_after = check_and_record(bucket, client_ip(request))
    if retry_after is None:
        return
    _count_block(bucket, REASON_RATE)
    raise HTTPException(
        status_code=429,
        detail=(
            f"신청이 잠시 제한되었습니다 — 같은 인터넷 연결에서 "
            f"{WINDOW_SEC // 60}분 안에 {MAX_REQUESTS}건까지 신청할 수 있습니다. "
            f"약 {retry_after}초 뒤에 다시 시도해 주세요."
        ),
        headers={"Retry-After": str(retry_after)},
    )


# ── 허니팟(`website_url`) ────────────────────────────────────────────────────
# ★왜 여기에 함께 두나★ 위 요청 제한과 **같은 PHP 블록**에서 같이 죽어 있던 방어다
# (`trial.php:71` · `consult.php:42` — `if (!empty($_POST['website_url']))`).
# 그 블록의 조각 ① 을 여기에 옮겼으므로 ② 도 같은 한 곳에 둔다. 두 신청서가 서로
# 다른 판정을 갖지 않게 하는 것이 요점이다.
#
# ★사람은 이 칸을 볼 수 없다★ 두 폼 모두 `display:none` · `tabindex="-1"` ·
# `autocomplete="off"` 인 히든 입력이다(`trial.php:418` · `consult.php:206`).
# 즉 값이 차 있다는 것은 폼을 «보지 않고» 채운 쪽이라는 뜻이다.
#
# ★프론트에서 판정하지 않는다★ 브라우저 코드는 봇이 그대로 읽는다. 판정은 서버가
# 한다 — 화면은 값을 «실어 보내기만» 한다.
HONEYPOT_FIELD = "website_url"


def honeypot_filled(value) -> bool:
    """이 값이 «사람이 아닌 쪽» 의 흔적인가.

    ★없으면 없는 것이다(§178)★ `None`·빈 문자열·공백뿐인 값은 **전부 통과**다.
    칸을 아예 안 보내는 옛 페이지·데스크톱·폰이 조용히 막히면 안 된다 —
    이 칸은 홈페이지 두 신청서에만 있다.
    """
    if value is None:
        return False
    if not isinstance(value, str):
        # 문자열이 아닌 값을 «봇이다» 로 단정하지 않는다. 판정 기준은 하나뿐이다.
        return bool(value)
    return bool(value.strip())


def enforce_honeypot(value, bucket: str = "unknown") -> None:
    """라우터에서 부르는 한 줄 — 걸리면 400 을 던진다.

    ★막힌 사람에게 빠져나갈 길을 준다★ PHP 원본은 영어로 `Bot detected.` 만 냈다.
    비밀번호 관리자·자동완성 확장이 히든 칸을 채우는 일이 드물게 있고, 그때 막히는
    것은 **진짜 고객**이다. 무엇에 걸렸는지와 사람이 할 수 있는 다음 걸음을 적는다.
    ★대표전화를 적지 않는다(2026-10-18 · 토니 지시)★ 전에는 사업자정보의
    대표전화(1833-2018)를 적었는데, 제품 전역의 옛 대표번호를 치우기로 했다.
    여기는 번호가 없어도 다음 걸음(다시 시도)이 이미 있는 자리다 — 번호가 «꼭
    있어야 하는» 자리가 아니다.
    """
    from fastapi import HTTPException  # 순수 판정과 웹 계층을 섞지 않는다

    if not honeypot_filled(value):
        return
    _count_block(bucket, REASON_HONEYPOT)
    raise HTTPException(
        status_code=400,
        detail=(
            "자동 제출로 보여 접수하지 않았습니다. "
            "직접 신청하신 것이라면 브라우저 자동완성·확장 프로그램을 끄고 다시 시도해 주세요."
        ),
    )


# ── 전화번호 형식(`010-XXXX-XXXX`) ──────────────────────────────────────────
# ★왜 여기에 함께 두나★ 위 둘과 **같은 PHP 블록**의 네 번째 방어이고, 같은 이유로
# 한 번도 돈 적이 없다(`trial.php:96` · `consult.php:54` · `doc/experience.php:73`
# — `preg_match('/^010-\d{4}-\d{4}$/')`). 조각 ①·② 를 여기에 옮겼으므로 ③ 도 같은
# 한 곳에 둔다 — 두 신청서가 서로 다른 답을 내지 않게 하는 것이 요점이다.
#
# ★규칙을 새로 짓지 않았다★ 위 PHP 세 곳과 **글자 하나까지 같은 정규식**이다.
# 브라우저 쪽도 이미 같은 규칙으로 막고 있다 — `trial.php:742`(`setCustomValidity`) ·
# `consult.php:479` · `doc/experience.php:510` · `doc/consultant.php:389`.
# 즉 **카페24 홈페이지를 거쳐 오는 신청은 이 규칙을 이미 통과한 것**이다.
#
# ★앞 회차가 "부르는 곳은 그 네 페이지뿐" 이라고 적었는데 그건 틀렸다 — 다시 셌다★
# 데스크톱·폰·어드민은 맞다(`/api/v1/trial/register`·`/api/v1/consult/submit` 호출
# **0건** — 두 앱에 나오는 그 주소는 고객게시판 주석에서 «이쪽과 다르다» 고 견주는
# 글일 뿐이다). 그런데 **웹 트레이딩의 무료체험 폼이 다섯 번째 호출자다** —
# `alpha-web-trading/src/components/FreeTrialForm.tsx:97`. 이쪽은 살아 있다
# (2026-09-06 출시 커밋이 API 주소를 `api.krai.co.kr` 로 바꾸며 함께 손댔다).
# 그 폼은 입력하는 대로 하이픈을 넣어 주므로(`formatPhone`) 보통은 이 규칙을
# 그대로 통과한다. 다만 제 검사가 「하이픈 뺀 자릿수 ≥ 10」(`:85`)이라 **여기보다
# 느슨하다** — 10자리를 적으면 화면은 보내 놓고 서버가 422 를 낸다. 막는 판정이
# 틀린 게 아니라 **알려 주는 시점이 늦다**. 그 한 줄은 따로 잰다(BACKLOG ③′).
# `landing-page/app/components/TrialSignupModal.tsx:38` 도 부르지만 2026-03-27 이후
# 손대지 않았고 출시 때 API 주소 교체에서도 빠졌다 — 살아 있는 경로로 세지 않는다.
#
# ★왜 서버가 또 봐야 하나★ 브라우저 코드는 봇이 그대로 건너뛴다. 형식이 아닌 번호로
# 들어온 신청은 **상담원이 전화를 걸 수 없는 신청**이고, 무료체험 쪽은 그런 신청마다
# 계정과 라이선스 키까지 실제로 발급된다(`trial.py` 의 계정 생성 구간).
PHONE_RE = re.compile(r"^010-\d{4}-\d{4}$")


def phone_ok(value) -> bool:
    """이 값이 우리가 전화를 걸 수 있는 형식인가.

    ★허니팟과 반대다 — 여기서는 «없으면 없는 것» 이 아니다★ 전화번호는 두 신청서
    모두 필수 칸이고, 비어 있으면 접수해도 연락할 방법이 없다. PHP 원본도
    `trim($_POST['phone'] ?? '')` 로 받아 같은 정규식에 건다 — 빈 값은 걸린다.
    앞뒤 공백만 털어 낸다(숫자를 바꾸거나 빠진 자리를 채우지 않는다).
    """
    if not isinstance(value, str):
        return False
    return bool(PHONE_RE.match(value.strip()))


def enforce_phone(value, bucket: str = "unknown") -> str:
    """라우터에서 부르는 한 줄 — 통과하면 **앞뒤 공백을 턴 값**을 돌려주고,
    아니면 422 를 던진다.

    ★값을 돌려주는 이유★ 저장·중복확인이 같은 한 벌의 문자열을 쓰게 하려는 것이다.
    무료체험의 중복 확인은 `TrialRegistration.phone` 을 **글자 그대로** 견주므로
    (`trial.py`), 저장되는 값이 그때그때 다르면 같은 사람이 두 번 신청해도 못 잡는다.

    ★막힌 사람에게 빠져나갈 길을 준다(§178)★ PHP 원본은 형식만 알려 주고 끝났다.
    번호를 010 으로 쓰지 않는 분(사무실 번호 등)이 여기서 막히면 신청할 길이
    없어지므로, 사람이 할 수 있는 다음 걸음을 함께 적는다.
    ★대표전화를 적지 않는다(2026-10-18 · 토니 지시)★ 전에는 사업자정보의
    대표전화(1833-2018)를 적었는데, 제품 전역의 옛 대표번호를 치우기로 했다 —
    여기는 번호가 «꼭 있어야 하는» 자리가 아니라 그냥 안내문구다. 다만 번호만
    지우고 길을 안 남기면 §178 의 취지(빠져나갈 길)가 그대로 사라진다 — 그래서
    번호 대신 `consult.php`(홈페이지 상담 신청, `customer_links.SUPPORT_URL`과
    같은 자리)를 적는다. `_homepage_cafe24/js/alpha-trial.js` 의
    `PHONE_NON_MOBILE_NOTICE` 가 같은 문구를 쓴다 — 한쪽만 바꾸면
    `phone-rule.contract.test.mjs` 가 갈라진 걸 잡는다.
    """
    from fastapi import HTTPException  # 순수 판정과 웹 계층을 섞지 않는다

    if phone_ok(value):
        return value.strip()
    _count_block(bucket, REASON_PHONE)
    raise HTTPException(
        status_code=422,
        detail=(
            "휴대폰 번호를 010-1234-5678 형식으로 적어 주세요. "
            "휴대폰 번호가 아닌 연락처로 상담을 원하시면 고객센터로 문의해 주세요(consult.php)."
        ),
    )


# ── 제출 시각(«폼을 연 지 몇 초 만에 냈나») ──────────────────────────────────
# ★왜 여기에 함께 두나★ 같은 PHP 블록의 **두 번째** 방어다(`trial.php:82` ·
# `consult.php:49` — `$form_loaded = (int)($_POST['_form_loaded'] ?? 0); if
# ($form_loaded > 0 && (time() - $form_loaded) < 3) { ... }`). 위 조각 ①②③(요청
# 제한·허니팟·전화번호)을 여기에 옮겼으므로 이것도 같은 곳에 둔다 — BACKLOG P00
# 「제출 시각 검사만 아직 서버에 없다」(조각 ④).
#
# ★프론트는 이미 2초로 막고 있다 — PHP 원본의 3초가 아니다★
# `_homepage_cafe24/js/alpha-trial.js` 의 `submittedTooFast()` · `consult.php`
# 인라인 스크립트가 이미 브라우저에서 **2초**로 막는다(2026-09-06 실측 — 이름
# 한 칸만 자동완성으로 채워도 넘는 여유 값으로 고른 값이다). 서버가 죽어 있던
# PHP 원본의 3초를 그대로 쓰면, 프론트는 통과시켰는데(2~3초 사이) 서버가 막는
# **진짜 고객**이 생긴다 — 그래서 서버도 프론트와 같은 2초를 쓴다.
#
# ★프론트가 이 칸을 실어 보내야 뜻이 있다★ 폼을 연 시각은 서버가 알 수 없다 —
# 폼이 `form_loaded` 를 payload 에 실어야 한다(`_homepage_cafe24` 쪽 조치,
# 홈페이지 FTP 라이브 배포는 이 레인 권한 밖이지만 **소스를 고치는 것**은 된다).
MIN_ELAPSED_SEC = 2


def submitted_too_fast(form_loaded) -> bool:
    """폼을 연 지 `MIN_ELAPSED_SEC` 안에 낸 제출인가.

    ★값이 없으면 막지 않는다(§178)★ 칸이 없는 옛 페이지·데스크톱·폰·웹 트레이딩은
    `None`·`0`을 보낸다(또는 아예 안 보낸다) — '아직 모른다'를 '봇이다'로
    단정하지 않는다.
    """
    try:
        loaded = int(form_loaded or 0)
    except (TypeError, ValueError):
        return False
    if loaded <= 0:
        return False
    return (time.time() - loaded) < MIN_ELAPSED_SEC


def enforce_submit_timing(form_loaded, bucket: str = "unknown") -> None:
    """라우터에서 부르는 한 줄 — 너무 빠르면 400 을 던진다.

    ★문구는 프론트가 같은 회에 보여 주는 것과 글자까지 같다★ 자바스크립트를
    실행하지 않고 API 주소를 바로 두드리는 요청만 여기서 걸린다 — 프론트는 이미
    같은 조건으로 제출을 막으므로, 서버까지 닿는 「너무 빠른」 요청은 이 길로 온
    자동 제출일 가능성이 높다.
    """
    from fastapi import HTTPException  # 순수 판정과 웹 계층을 섞지 않는다

    if not submitted_too_fast(form_loaded):
        return
    _count_block(bucket, REASON_TOO_FAST)
    raise HTTPException(status_code=400, detail="잠시 후 다시 시도해주세요.")


# ── 이메일 형식 ────────────────────────────────────────────────────────────
#
# ★왜 이 규칙이 필요한가 (2026-10-01 · 조각 `ᵈʳᵛ-ᵗʳˡᵉᵐᵃˡᶠ`)★
# `POST /api/v1/trial/register` 의 `email` 은 `Optional[str]` 이라 **아무 글자나**
# 그대로 계정의 이메일이 됐다(`trial.py` — 검사 0줄. 저장소 전체에 `EmailStr`·
# 이메일 정규식은 **0곳**이었다). 고객이 `@` 를 빠뜨리거나(`hong.gmail.com`)
# 도메인을 덜 치면(`hong@gmail`) 그 주소가 **영구히 그 계정의 이메일**이 되고 ::
#   · 아이디를 알려 주는 환영 메일이 **없는 주소로** 나간다(`send_welcome_notification`)
#   · 이메일 로그인(`resolve_login_user`)은 입력에 `@` 가 있을 때만 이메일로 찾으므로
#     `@` 없이 저장된 주소는 **영원히 못 찾는다**
#   · 이메일로 비밀번호 재설정도 같은 이유로 안 닿는다
# → 서버가 지은 아이디를 볼 자리가 0곳인 고객이 **돌아올 길 0개**인 계정을 갖는다.
# 앞 여섯 조각이 없애 온 바로 그 실패다.
#
# ★느슨하게 잡는다 — 못 보내는 것만 막는다★ 배달 가능성을 판정하지 않는다(그건
# 메일을 보내 봐야 안다). `@` 가 정확히 하나이고, 앞뒤가 비어 있지 않고, 도메인에
# 점이 있고 끝이 글자 두 자 이상인가 — 이 넷만 본다. 오타 도메인(`gmail.con`)은
# 통과한다. 그건 여기서 가릴 수 없고, 가리려 들면 멀쩡한 주소를 막는다.
#
# ★100자★ `User.email` 은 `String(100)`(`models.py:23`)이다. 넘으면 저장 단계에서
# DB 가 터져 고객은 «서버 오류» 만 본다 — 그 전에 읽을 수 있는 말로 돌려준다.
EMAIL_MAX_LEN = 100
EMAIL_RE = re.compile(
    r"^[^\s@]+@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?"
    r"(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*"
    r"\.[A-Za-z]{2,}$"
)

# 고객이 칸 아래에서 읽는 말과 **글자까지 같다** — 화면(`emailRule.ts`)이 이 두 줄을
# 그대로 옮겨 적고, 계약 시험이 두 파일을 견준다.
EMAIL_FORMAT_NOTICE = "이메일 주소를 example@email.com 형식으로 적어 주세요."
EMAIL_WHY_NOTICE = (
    "이 주소로 아이디 안내 메일이 가고, 나중에 이 주소로 로그인·비밀번호 찾기를 하실 수 있습니다."
)
EMAIL_TOO_LONG_NOTICE = f"이메일 주소는 {EMAIL_MAX_LEN}자까지 적을 수 있습니다."

# ★가입은 쓰임새가 다르다★ 무료체험 신청서의 이메일은 «서버가 지어 준 아이디를
# 알려 주는 편지»가 가는 자리다. 일반·앱 가입은 고객이 아이디와 비밀번호를 **직접**
# 정하므로 그 편지는 값이 작다. 대신 **비밀번호를 잊었을 때 돌아올 유일한 길**이
# 이 주소다(`/api/auth/password-reset/email`). 그래서 이유를 그 말로 적는다.
EMAIL_WHY_SIGNUP_NOTICE = (
    "나중에 비밀번호를 잊으셨을 때 이 주소로만 재설정 링크를 보낼 수 있고, "
    "이 주소로 로그인하실 수 있습니다."
)


def email_ok(value) -> bool:
    """이 값으로 고객에게 메일을 **보낼 수는 있는** 형식인가.

    ★전화번호와 반대다 — 여기서는 «없으면 없는 것» 이다★ 무료체험의 이메일은
    **선택 칸**이라 비워 두고 신청하는 길이 종전부터 있었다(그 회는 서버가
    `…@trial.alpha.local` 더미를 짓는다). 그 길을 막지 않는다 — `None`·빈 문자열은
    여기 오지 않는다(라우터가 `if req.email:` 로 가른다). 이 함수는 «적긴 적었는데
    닿지 않는 글자» 만 본다.
    """
    if not isinstance(value, str):
        return False
    v = value.strip()
    if not v or len(v) > EMAIL_MAX_LEN:
        return False
    return bool(EMAIL_RE.match(v))


def enforce_email(value, bucket: str = "unknown", *, why: str | None = None) -> str:
    """라우터에서 부르는 한 줄 — 통과하면 **앞뒤 공백을 턴 값**을 돌려주고,
    아니면 422 를 던진다. `enforce_phone` 과 같은 모양이다.

    ★값을 돌려주는 이유★ 중복 확인(`resolve_user_by_email`)·저장·환영 메일이
    **같은 한 벌의 문자열**을 써야 한다. 종전에는 `req.email` 을 그대로 썼는데,
    앞뒤 공백이 붙은 채 저장되면 나중에 고객이 같은 주소를 공백 없이 쳐도
    이메일 로그인이 못 찾는다(`resolve_login_user` 는 적힌 그대로 → 소문자 순이다).

    ★막힌 사람에게 다음 걸음을 준다(§178)★ 「형식이 틀렸다」로 끝내지 않고, 이 칸이
    나중에 **무엇에 쓰이는지**를 함께 적는다 — 그래야 고객이 «대충 아무거나»가 아니라
    «받아 볼 수 있는 주소»를 적는다. 이 칸은 선택이므로, 적을 주소가 없으면 비우고
    신청하는 길도 그대로 열려 있다.
    """
    from fastapi import HTTPException  # 순수 판정과 웹 계층을 섞지 않는다

    if email_ok(value):
        return value.strip()
    _count_block(bucket, REASON_EMAIL)
    too_long = isinstance(value, str) and len(value.strip()) > EMAIL_MAX_LEN
    why_line = why or EMAIL_WHY_NOTICE
    raise HTTPException(
        status_code=422,
        detail=(
            f"{EMAIL_TOO_LONG_NOTICE} {why_line}"
            if too_long
            else f"{EMAIL_FORMAT_NOTICE} {why_line}"
        ),
    )
