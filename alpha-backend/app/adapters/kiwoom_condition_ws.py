"""키움 조건검색 WebSocket 클라이언트 (S8 — 2026-07 매매 안정성 스프린트).

★확정 사실(HANDOFF/09_TRADING_STABILITY_RESEARCH.md §11.1, 확인 3-0)★
조건검색 4종(ka10171~74)은 **전부 단일 WebSocket 세션** 기반이다.
"일반=REST 폴링" 서술은 폐기된 오류 — REST 폴링 구현 금지.

  운영 도메인:   wss://api.kiwoom.com:10000/api/dostk/websocket
  모의투자 도메인: wss://mockapi.kiwoom.com:10000/api/dostk/websocket (KRX만 지원)

프로토콜(trnm):
  LOGIN   — 접속 직후 토큰 인증 프레임 {"trnm":"LOGIN","token":<접근토큰>}
  CNSRLST — ka10171 조건검색 목록조회
  CNSRREQ — ka10172(search_type="0" 일반) / ka10173(search_type="1" 실시간)
  CNSRCLR — ka10174 조건검색 실시간 해제
  PING    — 서버 keepalive. 수신한 메시지를 그대로 echo 하면 된다.
  REAL    — 실시간 편입/이탈 push (ka10173 등록 후 서버가 밀어줌)

── 공식 가이드 원문 열람 결과 (2026-07-09, S8 착수 시 직접 fetch — §11.1 남은 갭 해소) ──
근거 URL (키움 공식 REST API 가이드, jobTpCode=15 = WEBSOCKET/조건검색 카테고리):
  ka10171: https://openapi.kiwoom.com/m/guide/apiguide?jobTpCode=15&apiId=ka10171
  ka10172: https://openapi.kiwoom.com/m/guide/apiguide?jobTpCode=15&apiId=ka10172
  ka10173: https://openapi.kiwoom.com/m/guide/apiguide?jobTpCode=15&apiId=ka10173
  ka10174: https://openapi.kiwoom.com/m/guide/apiguide?jobTpCode=15&apiId=ka10174

[ka10172 조건검색 요청 일반] — 요청 Body:
  trnm(String,Y,7)="CNSRREQ" 고정 · seq(String,Y,3)=조건검색식 일련번호
  search_type(String,Y)="0":조건검색 · stex_tp(String,Y,1)="K":KRX
  cont_yn(String,N,1)="Y" 연속조회요청/"N" 미요청 · next_key(String,N,20)=연속조회키
응답 Body:
  return_code(int, 정상:0 나머지:에러) · return_msg · trnm="CNSRREQ" · seq
  cont_yn(연속 데이터 존재 시 "Y") · next_key · data[](검색결과):
    "9001" 종목코드(12: 접두어 1자리+종목코드 6자리, 접두어 A:주식/J:ELW/Q:ETN)
    "302"  종목명(20)
    "10"   현재가(9: 좌측 0-padding 부호 포함, 단위 원)
    "25"   전일대비기호(1:상한 2:상승 3:보합 4:하한 5:하락)
    "11"   전일대비(9: 0-padding 부호 포함)
    "12"   등락율(8: 0-padding 부호 포함 — '00001500'=+1.50%, '-0001500'=-1.50%)
    "13"   누적거래량(10) · "16" 시가(9) · "17" 고가(9) · "18" 저가(9)

[ka10173 조건검색 요청 실시간] — 요청 Body:
  trnm(Y,7)="CNSRREQ" 고정 · seq(Y,3) · search_type(Y)="1":조건검색+실시간조건검색
  stex_tp(Y,1)="K":KRX   (※ cont_yn/next_key 없음 — 일반과 달리 연속조회 개념 없음)
  ★공식 주의문★ "조건검색 실시간 조회는 시스템 내부구조상 조건검색 목록 조회를
  먼저 진행한 후에 실시간 조회를 이용할 수 있습니다." → CNSRLST 선행 필수.
응답 Body(조회 데이터): return_code/return_msg/trnm="CNSRREQ"/seq +
  data[]: "jmcode" 종목코드(접두어 1자리+6자리, A:주식/J:ELW/Q:ETN)
응답 Body(실시간 데이터 push): trnm(Y)="REAL" · data(LIST,Y)[]:
  type(String,Y,2)=실시간 항목("TR 명(0A,0B....)")
  name(String,Y)=실시간 항목명 · values(Object,Y):
    "841"  일련번호(=조건식 seq)
    "9001" 종목코드
    "843"  삽입삭제 구분
    "20"   체결시간
    "907"  매도/수 구분
    "9081" 거래소 구분   (※ 908 아님 — 9081 이 원문)

[ka10174 조건검색 실시간 해제] — 요청: trnm(Y,7)="CNSRCLR" 고정 · seq(Y)
응답: return_code(Y)/return_msg(Y)/trnm="CNSRCLR"(Y)/seq(Y)

── 미확정(공식 원문에 열거값 없음 — §178 정직 표기, 추측 단정 금지) ──
  · "843" 삽입삭제 구분의 실제 열거값: 공식 페이지는 필드명만 명시.
    커뮤니티/구 OCX(OnReceiveRealCondition) 관례는 "I"=편입/"D"=이탈이며 본
    구현도 I/D 를 인식하지만, 그 외 값은 inserted=None + raw 보존으로 정직 처리.
  · REAL push 의 type 값: 공식 표기는 "TR 명(0A,0B....)"뿐 — 조건검색 이벤트의
    구체 코드(커뮤니티에선 "02")는 원문 미확정. 본 구현은 type 으로 게이트하지
    않고 values 에 "841"(조건식 일련번호)이 있는 항목을 조건검색 이벤트로 판별.
  · "907" 매도/수 구분·"9081" 거래소 구분의 열거값: 원문 미확정 — raw 그대로 노출.
  · LOGIN/PING 프레임: 공식 가이드 실시간시세 공통 규약 + 실측 블로그
    (pabburi.co.kr 키움 REST API 실시간시세·조건검색, PHP 구현 검증) 기준 —
    LOGIN 응답도 return_code 0=정상, PING 은 받은 메시지 그대로 echo.

── 교차 대조 참고 소스 ──
  · younghwan91/kiwoom-rest-api `src/kiwoom_rest_api/domestic/condition_search.py`
    (raw.githubusercontent.com 에서 fetch, 2026-07-09): 4개 메서드 전부 HTTP 호출
    없이 dict 를 기존 WS 세션으로 전송 — WebSocket 단일 세션 구조 재확인.
    단 필드는 kwargs 패스스루라 스키마 근거로는 공식 가이드 원문을 사용했다.

── 설계 (핀큐AI 규약) ──
  · 재연결: S7 공용 유틸 `app/services/ws_reconnect.ReconnectingWSClient` 재사용.
    끊김 → 지수 백오프+jitter → ★재연결 시 등록돼 있던 실시간 조건(seq)들의
    CNSRREQ(search_type="1") 재등록 프레임을 실제로 전송★ (resubscribe 콜백).
  · §178 정직: 연결/로그인 상태를 그대로 노출(get_status). 끊김 중 요청은
    즉시 정직 실패. 응답 return_code!=0 은 예외로 표면화(성공 판정 기본 False).
  · 조건식은 HTS(영웅문)에서만 생성/편집 가능(확인 3-0) — 이 클라이언트는
    목록조회/실행/실시간 감시/해제만 제공한다. 생성 API/UI 는 설계하지 않는다.
  · 라이브 접속 금지(앱키 없음 — 블로커 B-A): 기본 ws_connect 는 실서버용이지만
    테스트/개발에서는 반드시 가짜 팩토리를 주입한다. 유닛테스트는 mock WS 전용.
  · 용어: '조건검색'(시스템트레이딩 신호원). 이 모듈은 시세/신호 수신 전용 —
    주문 경로 없음. 실주문은 기존 ScheduledStrategy(사전동의) 경로만(절대 규칙 1).
"""
from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple, Union

from app.services.ws_reconnect import BackoffPolicy, ReconnectingWSClient

logger = logging.getLogger(__name__)

# 공식 가이드 기본정보 표 원문 (ka10171~74 공통)
PROD_WS_URL = "wss://api.kiwoom.com:10000/api/dostk/websocket"
MOCK_WS_URL = "wss://mockapi.kiwoom.com:10000/api/dostk/websocket"  # KRX만 지원

# trnm 상수 (공식 가이드 고정값)
TRNM_LOGIN = "LOGIN"
TRNM_COND_LIST = "CNSRLST"   # ka10171
TRNM_COND_REQ = "CNSRREQ"    # ka10172(일반) / ka10173(실시간) — search_type 으로 구분
TRNM_COND_CLEAR = "CNSRCLR"  # ka10174
TRNM_PING = "PING"
TRNM_REAL = "REAL"

# search_type (공식 가이드 원문)
SEARCH_TYPE_GENERAL = "0"    # ka10172: 조건검색
SEARCH_TYPE_REALTIME = "1"   # ka10173: 조건검색+실시간조건검색

# 종목코드 접두어 (공식: A=주식, J=ELW, Q=ETN)
_CODE_PREFIXES = ("A", "J", "Q")

DEFAULT_REQUEST_TIMEOUT = 10.0


class KiwoomConditionError(Exception):
    """조건검색 WS 프로토콜 오류 (return_code != 0, 타임아웃, 미연결 등)."""


class KiwoomConditionNotConnected(KiwoomConditionError):
    """미연결 상태에서의 요청 — §178 정직 실패(연결된 척 금지)."""


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _norm_seq(seq: Any) -> str:
    return str(seq).strip()


def _strip_code_prefix(raw_code: str) -> str:
    """'A005930' → '005930'. 접두어(A/J/Q)가 아닌 형식은 그대로 반환(정직 보존)."""
    s = (raw_code or "").strip()
    if len(s) >= 7 and s[0] in _CODE_PREFIXES:
        return s[1:]
    return s


def _parse_padded_int(v: Any) -> Optional[int]:
    """공식 표기 '좌측 0-padding 처리된 부호 포함 숫자' 파싱.

    '000075000'→75000, '-0001500'→-1500. 파싱 불가면 None(임의값 조작 금지).
    """
    if v is None:
        return None
    s = str(v).strip()
    if not s:
        return None
    try:
        return int(s)
    except ValueError:
        return None


def _parse_change_rate(v: Any) -> Optional[float]:
    """등락율 8자리 → % 값.

    공식 원문 예시 그대로: "'00001500' 값은 +1.50%, '-0001500' 값은 -1.50%를
    의미합니다." → 1500 ↔ 1.50% 이므로 환산 계수는 1/1000 (원문 예시 기준).
    """
    n = _parse_padded_int(v)
    if n is None:
        return None
    return n / 1000.0


@dataclass
class ConditionExpr:
    """ka10171 응답 data 항목 — 조건검색식 (seq=일련번호, name=조건명)."""

    seq: str
    name: str


@dataclass
class ConditionHit:
    """ka10172 응답 data 항목 1건 (필드 번호는 공식 원문 그대로 — 모듈 docstring 참조)."""

    raw_code: str                     # "9001" 원본 (접두어 포함)
    code: str                         # 접두어 제거 6자리
    name: str                         # "302"
    price: Optional[int]              # "10"
    change_sign: str                  # "25" (1:상한 2:상승 3:보합 4:하한 5:하락)
    change: Optional[int]             # "11"
    change_rate: Optional[float]      # "12" (% 단위 환산)
    volume: Optional[int]             # "13"
    open_price: Optional[int]         # "16"
    high: Optional[int]               # "17"
    low: Optional[int]                # "18"
    raw: Dict[str, Any] = field(default_factory=dict)

    @classmethod
    def from_data(cls, item: Dict[str, Any]) -> "ConditionHit":
        raw_code = str(item.get("9001", "")).strip()
        return cls(
            raw_code=raw_code,
            code=_strip_code_prefix(raw_code),
            name=str(item.get("302", "")).strip(),
            price=_parse_padded_int(item.get("10")),
            change_sign=str(item.get("25", "")).strip(),
            change=_parse_padded_int(item.get("11")),
            change_rate=_parse_change_rate(item.get("12")),
            volume=_parse_padded_int(item.get("13")),
            open_price=_parse_padded_int(item.get("16")),
            high=_parse_padded_int(item.get("17")),
            low=_parse_padded_int(item.get("18")),
            raw=dict(item),
        )


@dataclass
class ConditionSearchResult:
    """ka10172 일반 조건검색 응답 (연속조회 정보 포함)."""

    seq: str
    hits: List[ConditionHit]
    cont_yn: str = "N"     # 연속 데이터 존재 시 "Y"
    next_key: str = ""


@dataclass
class ConditionRealtimeSnapshot:
    """ka10173 등록 직후의 조회 데이터(현재 충족 종목 스냅샷 — jmcode 목록)."""

    seq: str
    raw_codes: List[str]                       # 접두어 포함 원본
    codes: List[str] = field(default_factory=list)  # 접두어 제거

    def __post_init__(self) -> None:
        if not self.codes:
            self.codes = [_strip_code_prefix(c) for c in self.raw_codes]


@dataclass
class ConditionRealtimeEvent:
    """trnm=REAL push 1건 — 조건검색 실시간 편입/이탈.

    inserted: True=편입("I") / False=이탈("D") / None=미확정 값(공식 열거 없음 —
    raw_ins_del 로 원본을 정직 보존, 소비측이 판단 가능).
    """

    seq: str                       # values["841"] 일련번호
    raw_code: str                  # values["9001"] 종목코드(접두어 포함 가능)
    code: str                      # 접두어 제거
    inserted: Optional[bool]
    raw_ins_del: str               # values["843"] 원본
    exec_time: str                 # values["20"] 체결시간 (원본 문자열 그대로)
    side: str                      # values["907"] 매도/수 구분 (열거값 미확정 — raw)
    exchange: str                  # values["9081"] 거래소 구분 (열거값 미확정 — raw)
    received_at: datetime = field(default_factory=_utcnow)  # tz-aware UTC
    raw_values: Dict[str, Any] = field(default_factory=dict)

    @classmethod
    def from_values(cls, values: Dict[str, Any]) -> "ConditionRealtimeEvent":
        raw_ins_del = str(values.get("843", "")).strip()
        if raw_ins_del == "I":
            inserted: Optional[bool] = True
        elif raw_ins_del == "D":
            inserted = False
        else:
            # 미확정 값 — 추측 단정 금지(§178). raw 보존 + None.
            inserted = None
        raw_code = str(values.get("9001", "")).strip()
        return cls(
            seq=_norm_seq(values.get("841", "")),
            raw_code=raw_code,
            code=_strip_code_prefix(raw_code),
            inserted=inserted,
            raw_ins_del=raw_ins_del,
            exec_time=str(values.get("20", "")).strip(),
            side=str(values.get("907", "")).strip(),
            exchange=str(values.get("9081", "")).strip(),
            raw_values=dict(values),
        )


# 편입/이탈 콜백 — 동기/비동기 모두 허용
ConditionEventCallback = Callable[
    [ConditionRealtimeEvent], Union[None, Awaitable[None]]
]
# 기본 ws 연결 팩토리 시그니처: (url, token) -> 연결객체(send/recv/close)
WSConnectFn = Callable[[str, str], Awaitable[Any]]


async def _default_ws_connect(url: str, token: str) -> Any:
    """실서버용 기본 연결 팩토리 — websockets 라이브러리 사용.

    ⚠️ 라이브 키움 접속은 REST 모의 앱키 발급(블로커 B-A) 후에만.
    유닛테스트는 반드시 가짜 팩토리를 주입한다(이 함수 호출 금지).
    인증은 접속 후 LOGIN 프레임으로 하므로(공식 규약) 여기선 순수 연결만.
    """
    import websockets  # 지연 임포트 — 테스트 경로에서 불필요한 의존 방지

    return await websockets.connect(url)


class KiwoomConditionWSClient:
    """키움 조건검색 단일 WebSocket 세션 클라이언트.

    사용(전 흐름이 한 WS 세션 — §11.1 확정):
        client = KiwoomConditionWSClient(token="...", is_mock=True)
        await client.start()                      # 접속 + LOGIN 인증
        exprs = await client.get_condition_list() # ka10171
        res = await client.search(exprs[0].seq)   # ka10172 (일반)
        await client.register_realtime(seq, cb)   # ka10173 (스냅샷 + push 구독)
        ...편입/이탈 push → cb(ConditionRealtimeEvent)...
        await client.unregister_realtime(seq)     # ka10174
        await client.stop()

    재연결(S7 ws_reconnect 재사용): 끊김 감지 → 백오프 재연결 → LOGIN →
    등록돼 있던 실시간 조건들의 CNSRREQ(search_type="1") 프레임 재전송.
    """

    def __init__(
        self,
        *,
        token: str,
        is_mock: bool = True,
        url: Optional[str] = None,
        ws_connect: Optional[WSConnectFn] = None,
        backoff: Optional[BackoffPolicy] = None,
        max_consecutive_failures: Optional[int] = None,
        request_timeout: float = DEFAULT_REQUEST_TIMEOUT,
        stex_tp: str = "K",
    ) -> None:
        self._token = token
        self.is_mock = is_mock
        self.url = url or (MOCK_WS_URL if is_mock else PROD_WS_URL)
        self._ws_connect: WSConnectFn = ws_connect or _default_ws_connect
        self.request_timeout = request_timeout
        self.stex_tp = stex_tp  # 공식: "K"=KRX (모의는 KRX만 지원)

        # 요청↔응답 상관: trnm(+seq) 키 → future
        self._pending: Dict[Tuple[str, str], "asyncio.Future[Dict[str, Any]]"] = {}
        self._send_lock = asyncio.Lock()
        self._active_conn: Any = None
        self._ready = asyncio.Event()   # 세션 수신 루프 가동 = 요청 가능 상태
        self._logged_in = False
        self._list_fetched = False      # 공식: 실시간 조회 전 CNSRLST 선행 필수
        self._callbacks: Dict[str, ConditionEventCallback] = {}
        self._task: Optional["asyncio.Task[None]"] = None

        # S7 공용 재연결 감독자 — 구독 진실원장 = supervisor 레지스트리
        self._supervisor = ReconnectingWSClient(
            name="kiwoom-condition",
            connect=self._connect_and_login,
            run_session=self._session_loop,
            resubscribe=self._resubscribe_realtime,
            close_conn=self._close_conn,
            backoff=backoff,
            max_consecutive_failures=max_consecutive_failures,
        )

    # ── 수명주기 ────────────────────────────────────────────────────
    async def start(self, timeout: float = 15.0) -> None:
        """감독 루프 시작 + 첫 연결/LOGIN 완료까지 대기. 실패 시 정직 예외."""
        if self._task is not None and not self._task.done():
            raise KiwoomConditionError("이미 시작된 클라이언트입니다")
        self._task = self._supervisor.start()
        try:
            await asyncio.wait_for(self._ready.wait(), timeout)
        except asyncio.TimeoutError:
            status = self._supervisor.get_status()
            await self.stop()
            raise KiwoomConditionError(
                f"접속/LOGIN 실패 — {timeout}s 내 준비되지 않음 "
                f"(§178 정직 실패, status={status})"
            )

    async def stop(self) -> None:
        await self._supervisor.shutdown()
        if self._task is not None:
            try:
                await asyncio.wait_for(self._task, 5.0)
            except (asyncio.TimeoutError, asyncio.CancelledError):
                self._task.cancel()
            self._task = None

    def get_status(self) -> Dict[str, Any]:
        """§178 — 연결/로그인/구독 상태를 실제 값 그대로 노출."""
        st = self._supervisor.get_status()
        st.update(
            {
                "logged_in": self._logged_in,
                "ready": self._ready.is_set(),
                "realtime_seqs": sorted(self._callbacks.keys()),
                "is_mock": self.is_mock,
                "url": self.url,
            }
        )
        return st

    @property
    def connected(self) -> bool:
        return self._ready.is_set() and self._supervisor.connected

    # ── 공개 API (ka10171~74) ──────────────────────────────────────
    async def get_condition_list(self) -> List[ConditionExpr]:
        """ka10171 조건검색 목록조회 (trnm=CNSRLST — 요청 Body 는 trnm 뿐)."""
        resp = await self._request(
            key=(TRNM_COND_LIST, ""), frame={"trnm": TRNM_COND_LIST}
        )
        self._raise_if_error(resp, "조건검색 목록조회(ka10171)")
        exprs = [
            ConditionExpr(seq=_norm_seq(d.get("seq", "")), name=str(d.get("name", "")))
            for d in (resp.get("data") or [])
        ]
        self._list_fetched = True
        return exprs

    async def search(
        self, seq: str, *, cont_yn: str = "N", next_key: str = ""
    ) -> ConditionSearchResult:
        """ka10172 조건검색 요청 일반 (search_type="0", 연속조회 지원)."""
        seq = _norm_seq(seq)
        frame: Dict[str, Any] = {
            "trnm": TRNM_COND_REQ,
            "seq": seq,
            "search_type": SEARCH_TYPE_GENERAL,
            "stex_tp": self.stex_tp,
        }
        # cont_yn/next_key 는 Required=N — 연속조회 시에만 의미
        if cont_yn == "Y":
            frame["cont_yn"] = "Y"
            frame["next_key"] = next_key
        else:
            frame["cont_yn"] = "N"
            frame["next_key"] = ""
        resp = await self._request(key=(TRNM_COND_REQ, seq), frame=frame)
        self._raise_if_error(resp, f"조건검색 일반(ka10172, seq={seq})")
        hits = [ConditionHit.from_data(d) for d in (resp.get("data") or [])]
        return ConditionSearchResult(
            seq=seq,
            hits=hits,
            cont_yn=str(resp.get("cont_yn", "N") or "N"),
            next_key=str(resp.get("next_key", "") or ""),
        )

    async def register_realtime(
        self, seq: str, callback: ConditionEventCallback
    ) -> ConditionRealtimeSnapshot:
        """ka10173 조건검색 요청 실시간 (search_type="1").

        공식 주의문: 실시간 조회는 **목록조회(CNSRLST) 선행 필수** — 미조회면
        여기서 자동으로 목록을 먼저 조회한다(시스템 내부구조 요건).
        반환: 등록 시점 충족 종목 스냅샷(jmcode). 이후 편입/이탈은 callback 으로.
        """
        seq = _norm_seq(seq)
        if not self._list_fetched:
            await self.get_condition_list()
        resp = await self._request(
            key=(TRNM_COND_REQ, seq), frame=self._realtime_frame(seq)
        )
        self._raise_if_error(resp, f"조건검색 실시간 등록(ka10173, seq={seq})")
        # 등록 성공 후에만 콜백/재구독 원장에 반영 (성공 판정 기본 False — §178)
        self._callbacks[seq] = callback
        self._supervisor.subscribe(seq, {"seq": seq, "stex_tp": self.stex_tp})
        raw_codes = [
            str(d.get("jmcode", "")).strip() for d in (resp.get("data") or [])
        ]
        return ConditionRealtimeSnapshot(seq=seq, raw_codes=raw_codes)

    async def unregister_realtime(self, seq: str) -> None:
        """ka10174 조건검색 실시간 해제 (trnm=CNSRCLR)."""
        seq = _norm_seq(seq)
        resp = await self._request(
            key=(TRNM_COND_CLEAR, seq),
            frame={"trnm": TRNM_COND_CLEAR, "seq": seq},
        )
        self._raise_if_error(resp, f"조건검색 실시간 해제(ka10174, seq={seq})")
        self._callbacks.pop(seq, None)
        self._supervisor.unsubscribe(seq)

    # ── 감독자 콜백 (connect / resubscribe / session) ───────────────
    def _realtime_frame(self, seq: str) -> Dict[str, Any]:
        """ka10173 요청 프레임 (공식 원문: trnm/seq/search_type/stex_tp 4필드)."""
        return {
            "trnm": TRNM_COND_REQ,
            "seq": seq,
            "search_type": SEARCH_TYPE_REALTIME,
            "stex_tp": self.stex_tp,
        }

    async def _connect_and_login(self) -> Any:
        """접속 + LOGIN 인증. LOGIN 실패는 연결 실패로 취급(감독자가 백오프)."""
        conn = await self._ws_connect(self.url, self._token)
        self._logged_in = False
        try:
            await conn.send(json.dumps({"trnm": TRNM_LOGIN, "token": self._token}))
            # LOGIN 응답까지는 이 연결에서 직접 수신(세션 루프 가동 전).
            # 그 사이 PING 이 오면 echo(공식 keepalive 규약).
            while True:
                raw = await asyncio.wait_for(conn.recv(), self.request_timeout)
                msg = json.loads(raw)
                trnm = msg.get("trnm")
                if trnm == TRNM_PING:
                    await conn.send(raw if isinstance(raw, str) else json.dumps(msg))
                    continue
                if trnm == TRNM_LOGIN:
                    code = msg.get("return_code")
                    if code != 0:
                        raise KiwoomConditionError(
                            f"LOGIN 실패 return_code={code} "
                            f"return_msg={msg.get('return_msg', '')}"
                        )
                    self._logged_in = True
                    return conn
                logger.warning(
                    f"[kiwoom-cond] LOGIN 대기 중 예상외 프레임 무시: trnm={trnm}"
                )
        except BaseException:
            await self._close_conn(conn)
            raise

    async def _resubscribe_realtime(self, conn: Any, subs: Dict[str, Any]) -> None:
        """★재연결 시 실시간 조건 재등록 — 실제 CNSRREQ(search_type=1) 프레임 전송★

        응답은 이후 세션 루프에서 수신된다(대기 future 없음 → 재등록 스냅샷 로그).
        """
        for seq in subs.keys():
            await conn.send(json.dumps(self._realtime_frame(_norm_seq(seq))))
            logger.info(f"[kiwoom-cond] 재연결 — 조건 seq={seq} 실시간 재등록 프레임 전송")

    async def _session_loop(self, conn: Any) -> Optional[str]:
        """수신 루프 — 끊길 때까지. 예외/종료는 감독자가 끊김으로 집계."""
        self._active_conn = conn
        self._ready.set()
        try:
            while True:
                raw = await conn.recv()
                try:
                    msg = json.loads(raw)
                except (TypeError, ValueError):
                    logger.warning(f"[kiwoom-cond] JSON 파싱 불가 프레임 무시: {raw!r:.200}")
                    continue
                await self._handle_message(conn, raw, msg)
        finally:
            # §178: 끊김을 숨기지 않는다 — ready 해제 + 대기 요청 정직 실패
            self._ready.clear()
            self._active_conn = None
            self._logged_in = False
            self._fail_pending("DISCONNECTED: WS 세션 종료 — 응답 수신 불가(접수 여부 불명)")

    async def _handle_message(self, conn: Any, raw: Any, msg: Dict[str, Any]) -> None:
        trnm = msg.get("trnm")
        if trnm == TRNM_PING:
            # 공식 keepalive: 수신 메시지를 그대로 echo
            await conn.send(raw if isinstance(raw, str) else json.dumps(msg))
            return
        if trnm == TRNM_REAL:
            await self._dispatch_real(msg)
            return
        if trnm in (TRNM_COND_LIST, TRNM_COND_REQ, TRNM_COND_CLEAR):
            seq = _norm_seq(msg.get("seq", "")) if trnm != TRNM_COND_LIST else ""
            fut = self._pending.pop((trnm, seq), None)
            if fut is not None and not fut.done():
                fut.set_result(msg)
                return
            if trnm == TRNM_COND_REQ and seq in self._callbacks:
                # 재연결 재등록의 스냅샷 응답(대기 future 없음) — 정상 케이스
                n = len(msg.get("data") or [])
                logger.info(
                    f"[kiwoom-cond] 재등록 스냅샷 수신 seq={seq} (종목 {n}건, "
                    f"return_code={msg.get('return_code')})"
                )
                return
            logger.warning(f"[kiwoom-cond] 대기 요청 없는 응답 무시: trnm={trnm} seq={seq}")
            return
        logger.warning(f"[kiwoom-cond] 알 수 없는 trnm 무시: {trnm}")

    async def _dispatch_real(self, msg: Dict[str, Any]) -> None:
        """trnm=REAL push 처리 — values 에 '841'(조건식 일련번호)이 있는 항목만
        조건검색 이벤트로 판별(공식 원문의 type 열거값이 미확정이므로 type 게이트 금지)."""
        for item in msg.get("data") or []:
            values = item.get("values") or {}
            if "841" not in values:
                continue  # 조건검색 외 실시간 항목(주식체결 등)은 이 클라이언트 소관 아님
            event = ConditionRealtimeEvent.from_values(values)
            if event.inserted is None:
                logger.warning(
                    f"[kiwoom-cond] '843' 미확정 값 수신 — raw={event.raw_ins_del!r} "
                    f"(I/D 외 — 공식 열거 미확인, inserted=None 으로 전달)"
                )
            cb = self._callbacks.get(event.seq)
            if cb is None:
                logger.warning(
                    f"[kiwoom-cond] 콜백 미등록 조건 push 무시: seq={event.seq}"
                )
                continue
            try:
                result = cb(event)
                if asyncio.iscoroutine(result):
                    await result
            except Exception as e:  # noqa: BLE001 — 콜백 오류가 세션을 죽이면 안 됨
                logger.exception(f"[kiwoom-cond] 편입/이탈 콜백 오류 seq={event.seq}: {e}")

    # ── 요청/응답 상관 내부 ─────────────────────────────────────────
    async def _request(
        self, *, key: Tuple[str, str], frame: Dict[str, Any]
    ) -> Dict[str, Any]:
        if not self.connected or self._active_conn is None:
            raise KiwoomConditionNotConnected(
                f"WS 미연결 — {key[0]} 요청 불가 (§178: 연결된 척 금지, "
                f"status={self._supervisor.get_status()})"
            )
        if key in self._pending:
            raise KiwoomConditionError(f"동일 요청이 이미 대기 중: {key}")
        loop = asyncio.get_running_loop()
        fut: "asyncio.Future[Dict[str, Any]]" = loop.create_future()
        self._pending[key] = fut
        try:
            async with self._send_lock:
                await self._active_conn.send(json.dumps(frame))
            return await asyncio.wait_for(fut, self.request_timeout)
        except asyncio.TimeoutError:
            raise KiwoomConditionError(
                f"{key[0]} 응답 타임아웃({self.request_timeout}s, seq={key[1] or '-'})"
            )
        finally:
            self._pending.pop(key, None)

    def _fail_pending(self, reason: str) -> None:
        pending, self._pending = self._pending, {}
        for key, fut in pending.items():
            if not fut.done():
                fut.set_exception(
                    KiwoomConditionError(f"{key[0]}(seq={key[1] or '-'}) — {reason}")
                )

    @staticmethod
    def _raise_if_error(resp: Dict[str, Any], what: str) -> None:
        """공식: return_code 정상:0, 나머지:에러 — 성공 판정 기본 False(§178)."""
        code = resp.get("return_code")
        if code != 0:
            raise KiwoomConditionError(
                f"{what} 실패 — return_code={code!r} return_msg={resp.get('return_msg', '')!r}"
            )

    @staticmethod
    async def _close_conn(conn: Any) -> None:
        try:
            result = conn.close()
            if asyncio.iscoroutine(result):
                await result
        except Exception as e:  # noqa: BLE001
            logger.debug(f"[kiwoom-cond] close 중 무시된 오류: {e}")
