"""브리지 HTTP CORS 정책 — 의존성 없는 순수 모듈(테스트 가능).

배경(보안 결함):
  bridge_server 는 127.0.0.1:5000 에 바인딩된 **실주문 서버**인데
  모든 응답과 preflight 에 `Access-Control-Allow-Origin: *` 를 내보냈고,
  인바운드 요청 인증이 없었다. 그래서 브리지가 떠 있는 동안(=장중)
  사용자가 방문한 **아무 웹페이지나** 다음을 할 수 있었다:
    · GET  /account, /balance … → 계좌·잔고·보유종목을 읽어감(ACAO:* 라 응답 판독 가능)
    · POST /order/buy · /order/sell · /order/cancel → **실계좌 주문 집행**

  ★preflight 차단만으로는 부족하다★ — do_POST 는 Content-Type 을 보지 않고
  본문을 json.loads 한다. 공격자가 `Content-Type: text/plain` 으로 보내면
  브라우저가 preflight 없이 바로 전송하는 'simple request' 가 되어 주문이 나간다.
  따라서 **요청 자체를 Origin 기준으로 거부**해야 한다.

허용 대상:
  · Origin 헤더 없음 — 브라우저가 아닌 클라이언트(Electron 메인 프로세스, curl,
    로컬 스크립트). 웹 공격 벡터가 아니므로 종전 동작 유지.
  · "null" / "file://" — 배포 데스크톱은 loadFile(dist/index.html) 로 뜨므로
    렌더러 fetch 의 Origin 이 null 이다.
  · http://localhost:5173, http://127.0.0.1:5173 — 개발 모드(vite).

  환경변수 BRIDGE_ALLOWED_ORIGINS 로 콤마 구분 재정의 가능(탈출구).
"""

from __future__ import annotations

from typing import Iterable, Optional, Tuple

# 배포 데스크톱(file://) + 개발 vite 서버
DEFAULT_ALLOWED_ORIGINS: Tuple[str, ...] = (
    "null",
    "file://",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
)


def allowed_origins(env_value: Optional[str] = None) -> Tuple[str, ...]:
    """허용 Origin 목록. env_value 가 있으면 그것으로 대체한다."""
    if env_value and env_value.strip():
        parsed = tuple(
            o.strip() for o in env_value.split(",") if o.strip()
        )
        if parsed:
            return parsed
    return DEFAULT_ALLOWED_ORIGINS


def resolve_cors_origin(
    origin: Optional[str], allowed: Iterable[str] = DEFAULT_ALLOWED_ORIGINS
) -> Optional[str]:
    """응답에 넣을 Access-Control-Allow-Origin 값. None 이면 헤더를 넣지 않는다.

    와일드카드('*')는 절대 반환하지 않는다 — 허용된 오리진만 그대로 돌려준다.
    """
    if origin is None:
        return None  # 브라우저 요청이 아님 — CORS 헤더 자체가 불필요
    o = origin.strip()
    if not o:
        return None
    return o if o in tuple(allowed) else None


def is_forbidden_browser_origin(
    origin: Optional[str], allowed: Iterable[str] = DEFAULT_ALLOWED_ORIGINS
) -> bool:
    """상태 변경 요청(POST)을 거부해야 하는가.

    Origin 이 있는데 허용목록에 없다 = 브라우저에서 온 타 사이트 요청 → 거부.
    Origin 이 없으면(네이티브 클라이언트) 거부하지 않는다.
    """
    if origin is None:
        return False
    o = origin.strip()
    if not o:
        return False
    return o not in tuple(allowed)
