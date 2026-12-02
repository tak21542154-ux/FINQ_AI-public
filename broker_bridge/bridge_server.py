"""
Alpha System Kiwoom Bridge v3.1 (긴급 패치)
- PyQt5 QAxWidget + 이벤트 콜백 기반
- OnReceiveTrData, OnReceiveRealData, OnReceiveChejanData 처리
- REST localhost:5000
- WebSocket localhost:5001  (--ws 플래그로 활성화)

v3 추가:
- 주문 정정/취소 API (/order/modify, /order/cancel)
- 잔고 조회 opw00018 (보유종목 포함)
- 체결 내역 opt10076
- OnReceiveChejanData 콜백 (실시간 체결/잔고 알림)
- WebSocket으로 체결/잔고 push
- 모의투자 계좌 자동 선택

v3.1 긴급 패치:
- OCX Debouncing (100ms 중복 요청 병합)
- WebSocket Heartbeat (30초 ping/pong)
- 메모리 관리 (5분 주기 GC + 1시간 캐시 정리)
- 텔레그램 에러 알림 (Critical 오류 실시간 통보)
"""
import sys, os, json, re, threading, time, queue, argparse, collections, gc
from http.server import HTTPServer, ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

# CORS 정책(순수 모듈 — 실주문 서버가 아무 웹페이지에나 열리지 않도록)
try:
    from cors_policy import (
        allowed_origins,
        is_forbidden_browser_origin,
        resolve_cors_origin,
    )
except ImportError:  # PyInstaller 등에서 경로가 다를 때
    from broker_bridge.cors_policy import (  # type: ignore
        allowed_origins,
        is_forbidden_browser_origin,
        resolve_cors_origin,
    )

# 시세·호가 캐시 나이 관리(순수 모듈 — 표준 라이브러리만)
try:
    from quote_cache_ttl import prune as _prune_cache, touch as _touch_cache
except ImportError:  # PyInstaller 등에서 경로가 다를 때
    from broker_bridge.quote_cache_ttl import (  # type: ignore
        prune as _prune_cache,
        touch as _touch_cache,
    )

# 장운영구분(FID 215) → 장 구간 판정(순수 모듈 — 표준 라이브러리만)
try:
    from market_session import next_market_closed, next_market_session
except ImportError:  # PyInstaller 등에서 경로가 다를 때
    from broker_bridge.market_session import (  # type: ignore
        next_market_closed,
        next_market_session,
    )

# GetServerGubun 원문 → 모의투자/실서버 판정(순수 모듈 — 표준 라이브러리만)
try:
    from server_kind import server_kind_from_gubun
except ImportError:  # PyInstaller 등에서 경로가 다를 때
    from broker_bridge.server_kind import server_kind_from_gubun  # type: ignore

# 텔레그램 긴급 알림
try:
    from error_notifier import send_error_alert, wrap_critical_section
    ERROR_ALERT_ENABLED = True
except ImportError:
    ERROR_ALERT_ENABLED = False
    def send_error_alert(*args, **kwargs): pass
    def wrap_critical_section(f): return f

# Windows cp949 콘솔에서 Unicode 박스문자(═, ─ 등) UnicodeEncodeError 회피
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

def _log(msg):
    """즉시 flush 되는 단계별 로깅."""
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


try:
    from masking import mask_account as _mask_account
except ImportError:  # PyInstaller 등에서 경로가 다를 때
    from broker_bridge.masking import mask_account as _mask_account  # type: ignore

# 잔고 캐시 병합(순수 모듈 — 「주문가능금액」과 「추정예탁자산」이 같은 키를 다투지 않게)
try:
    from balance_cache import (
        DEPOSIT_FIELD_ORDERABLE,
        merge_balance_snapshot,
        orderable_deposit,
    )
except ImportError:  # PyInstaller 등에서 경로가 다를 때
    from broker_bridge.balance_cache import (  # type: ignore
        DEPOSIT_FIELD_ORDERABLE,
        merge_balance_snapshot,
        orderable_deposit,
    )

_log("[bridge] python startup, importing PyQt5...")

from PyQt5.QtWidgets import QApplication
from PyQt5.QAxContainer import QAxWidget
from PyQt5.QtCore import QEventLoop, pyqtSlot, QTimer

_log("[bridge] PyQt5 imported, creating QApplication...")
app = QApplication(sys.argv)
_log("[bridge] QApplication created")

connected = False
accounts = []
account_no = ""

# 모의투자 계좌번호 우선 선택 — ★env 전용★
# 보안감사(2026-11-15): 종전에는 소유자의 실제 계좌번호가 소스에 박혀 있었고,
# 이 파일은 고객 PC 로 배포되는 설치파일에 함께 들어간다(개인정보 유출).
# 고객 PC 에는 애초에 이 계좌가 없으므로 기능도 하지 않았다 — 제거가 곧 정합.
PREFERRED_ACCOUNT = os.environ.get("KIWOOM_PREFERRED_ACCOUNT", "").strip()

# 데이터 캐시
_cache = {
    "quotes": {},       # {code: {price, name, change, ...}}
    "orderbooks": {},   # {code: {asks, bids}}
    "balance": {},      # {deposit, holdings: [...]}
    "executions": [],   # 체결 내역 리스트
    # opt10076 이 한 번에 다 주지 않는다 — 키움이 마지막 응답에서 준 '연속조회 여부'.
    # True=더 있다 / False=이게 전부 / None=아직 모른다(TR 을 받은 적이 없다).
    # ★지어내지 않는다★ 몇 건이 잘렸는지는 키움이 말해 주지 않으므로 세지 않는다.
    "executions_more": None,
    "chejan": [],       # 실시간 체결 알림 (최근 50건)
}

# 「이 종목에 마지막으로 값이 들어온 시각」 — 5분 주기 정리가 쓴다.
# ★엔트리 안에 넣지 않는다★ `quotes`·`orderbooks` 엔트리는 그대로 REST 응답과
# WebSocket push 의 payload 라서, 관리용 필드를 넣으면 고객 쪽으로 새 필드가
# 실려 나간다(차트 캐시는 `_ts` 를 내보내기 전에 떼는 자리가 있지만 이 둘엔 없다).
_cache_seen = {"quotes": {}, "orderbooks": {}}

# 장 운영 상태 (FID 215 watcher 가 업데이트) — True 일 때 실시간성 TR 단락
market_closed = False

# 장 구간 (FID 215 watcher 가 업데이트) — `'pre_open'|'open'|'closed'`, 모르면 None.
# ★`market_closed` 와 뜻이 다르다★ 저건 TR 단락 스위치이고 이건 **화면이 값의 이름을
# 고르는 근거**다. 개장 전(`'pre_open'`)에도 TR 은 그대로 나간다 — 대신 그때 받는
# 값이 어제 종가라는 사실을 화면이 말할 수 있게 된다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ).
market_session = None

# 지금 로그인해 있는 서버 종류 — `'mock'|'real'`, 모르면 None(조각 ⓐ-3ᵖ³⁸ᵈ).
# ★로그인 콜백에서만 채워진다★ 그전에는 None 이고, 그 뜻은 「아직 모른다」다.
# 판정 규칙은 `server_kind.py` 에 있다 — 빈 문자열을 실서버라고 단정하지 않는다(§178).
server_kind = None


class TimeWindowRateLimiter:
    """키움 TR 호출 throttle — 공식 한도 초당 5회.
    sliding window: 최근 N 호출 timestamp 를 deque 에 저장하고
    한도 도달 시 가장 오래된 호출 + period 까지만 sleep."""
    def __init__(self, calls: int = 5, period: float = 1.0):
        self.calls = calls
        self.period = period
        self._timestamps = collections.deque(maxlen=calls)
        self._lock = threading.Lock()

    def acquire(self):
        with self._lock:
            now = time.monotonic()
            if len(self._timestamps) >= self.calls:
                oldest = self._timestamps[0]
                wait = self.period - (now - oldest)
                if wait > 0:
                    time.sleep(wait)
                    now = time.monotonic()
            self._timestamps.append(now)


class ScreenPool:
    """키움 화면번호 풀 — 200개 한도 + 목적별 prefix 분리.
    호가=90xx, 체결=91xx, 차트=92xx, 주문=93xx.
    같은 종목 재호출 시 같은 화면번호 재사용 (호가/차트 짝 보장)."""
    def __init__(self, prefix: str, start: int = 1, end: int = 99):
        self.prefix = prefix
        self._available = list(range(start, end + 1))
        self._inuse = {}   # code -> screen
        self._lock = threading.Lock()

    def acquire(self, code: str) -> str:
        with self._lock:
            if code in self._inuse:
                return self._inuse[code]
            if not self._available:
                old_code, old_screen = next(iter(self._inuse.items()))
                self._available.append(int(old_screen[2:]))
                del self._inuse[old_code]
            n = self._available.pop(0)
            screen = f"{self.prefix}{n:02d}"
            self._inuse[code] = screen
            return screen

    def release(self, code: str):
        with self._lock:
            screen = self._inuse.pop(code, None)
            if screen:
                self._available.append(int(screen[2:]))
            return screen


# 이벤트 수신 대기 큐
_tr_queue = queue.Queue()

# 메인 Qt 스레드 디스패처 — 워커 스레드(WS handler 등)가 TR 호출을 안전하게 메인 스레드에서 실행하도록 함
# 키움 OCX(QAxWidget)는 스레드 안전하지 않아 OnReceiveTrData 시그널이 메인 스레드로만 전달됨.
_main_thread_queue: "queue.Queue" = queue.Queue()

def submit_main_thread(fn):
    """워커 스레드에서 호출 — fn 을 메인 Qt 스레드에서 실행하도록 큐에 넣음"""
    _main_thread_queue.put(fn)


def _opt_int(raw) -> int | None:
    """
    키움 TR 칸 하나를 정수로. **못 읽으면 0 이 아니라 None 이다.**

    `GetCommData` 는 없는 칸 이름을 물어도 예외 없이 빈 문자열을 준다 — 그때 0 을
    적으면 '0 주' 라는 없는 사실이 생긴다(§178). 부호는 키움이 매도에 '-' 를
    붙여 주므로 절댓값으로 편다(수량·가격에 음수는 없다).
    """
    try:
        t = str(raw).strip().replace(",", "").replace("+", "")
    except Exception:
        return None
    if not t:
        return None
    try:
        return abs(int(t))
    except ValueError:
        return None


def _synth_orderbook_from_quote(code: str) -> dict | None:
    """⚠ 자본시장법 §178 위험 — 합성 호가 송출 영구 차단 (v18.3, 2026-05-22).

    이전 구현은 가격 기준 random 으로 가짜 호가 10단계 생성 → ws push.
    이는 시세조종 오인 + 사용자에게 잘못된 매매 의사결정 유도 위험.

    호가는 키움 OCX OnReceiveTrData("opt10004") 의 실데이터만 사용.
    모의투자 환경에서 호가 미수신은 정상 (모의서버는 호가 데이터 미제공).
    프론트는 "호가 미수신 — 모의투자 환경" 안내 표시가 안전.
    """
    return None


class KiwoomOCX(QAxWidget):
    def __init__(self):
        _log("[KiwoomOCX] super().__init__() ...")
        super().__init__()
        _log("[KiwoomOCX] setControl(KHOPENAPI.KHOpenAPICtrl.1) ...")
        self.setControl("KHOPENAPI.KHOpenAPICtrl.1")
        _log("[KiwoomOCX] OCX loaded, connecting signals ...")
        # QAxWidget 시그널 hash 캐싱 이슈 — silent fail 방어
        for sig_name, handler in [
            ("OnEventConnect",     self._on_connect),
            ("OnReceiveTrData",    self._on_tr_data),
            ("OnReceiveRealData",  self._on_real_data),
            ("OnReceiveChejanData", self._on_chejan_data),
            ("OnReceiveMsg",       self._on_receive_msg),
        ]:
            try:
                getattr(self, sig_name).connect(handler)
            except AttributeError as e:
                _log(f"[KiwoomOCX] ❌ 시그널 {sig_name} 누락: {e}. 키움 OpenAPI+ 재설치 (제거→설치) 필요.")
                raise
        # TR rate limit + 화면번호 풀 (호가/체결/차트/주문 분리)
        self._rate_limiter = TimeWindowRateLimiter(calls=5, period=1.0)
        self._screen_hoga  = ScreenPool("90")   # 9001~9099 호가/실시간
        self._screen_chej  = ScreenPool("91")   # 9101~9199 체결 보조
        self._screen_chart = ScreenPool("92")   # 9201~9299 차트
        self._screen_order = ScreenPool("93")   # 9301~9399 주문/잔고
        self._login_loop = QEventLoop()
        self._tr_loops = {}  # rqname -> QEventLoop

        # v18.3 패치 — COM 메시지 펌프 보조 타이머
        # PyQt5 QEventLoop 는 Qt 메시지만 처리하고 COM 메시지(WM_COPYDATA 등)는 누락
        # → OCX 콜백 (OnEventConnect) 이 사용자 로그인 후에도 도착 안 함
        # → pythoncom.PumpWaitingMessages() 50ms 주기로 호출하면 COM 큐 비워줌
        # reference: https://github.com/breadum/kiwoom/blob/main/tutorials/2.%20Login.py
        try:
            import pythoncom as _pythoncom
            def _pump_com():
                try:
                    _pythoncom.PumpWaitingMessages()
                except Exception:
                    pass
                QTimer.singleShot(50, _pump_com)
            QTimer.singleShot(50, _pump_com)
            _log("[KiwoomOCX] pythoncom 메시지 펌프 활성화 (50ms 주기)")
        except ImportError:
            _log("[KiwoomOCX] ⚠️  pythoncom 미설치 — pywin32 설치 권장 (OnEventConnect 누락 위험)")

        # 메모리 관리 타이머 (5분 주기 GC + 캐시 정리)
        def _memory_maintenance():
            try:
                # 오래된 캐시 정리 (1시간 이상 값이 안 들어온 종목)
                # ★판정은 quote_cache_ttl 에 있다★ 나이를 엔트리가 아니라 옆 표
                #   (`_cache_seen`)로 세므로 payload 는 그대로다. 과거엔 엔트리에
                #   없는 `_ts` 를 읽어 조건이 항상 참이었고 5분마다 통째로 비었다.
                now = time.time()
                removed = 0
                for cache_name in ["quotes", "orderbooks"]:
                    removed += len(_prune_cache(
                        _cache[cache_name], _cache_seen[cache_name], now))
                # 명시적 GC
                gc.collect()
                _log(f"[메모리] GC 완료 (제거: {removed} 종목)")
            except Exception as e:
                _log(f"[메모리] 정리 오류: {e}")
            QTimer.singleShot(300000, _memory_maintenance)  # 5분 후 재실행
        QTimer.singleShot(300000, _memory_maintenance)

        _log("[KiwoomOCX] init complete")

    # ──────────────────────────────────────────────────────────
    # 이벤트 핸들러
    # ──────────────────────────────────────────────────────────

    def _on_connect(self, err_code):
        global connected, accounts, account_no, server_kind
        if err_code == 0:
            connected = True
            raw = self.dynamicCall("GetLoginInfo(QString)", "ACCNO")
            accounts = [a for a in raw.strip(";").split(";") if a]
            # 모의투자 계좌 우선 선택
            if PREFERRED_ACCOUNT and PREFERRED_ACCOUNT in accounts:
                account_no = PREFERRED_ACCOUNT
            else:
                account_no = accounts[0] if accounts else ""
            server_type = self.dynamicCall("GetLoginInfo(QString)", "GetServerGubun")
            # ★콘솔 한 줄로 끝내지 않는다(조각 ⓐ-3ᵖ³⁸ᵈ)★ 종전에는 이 값이 지역변수라
            # `/balance` 어느 응답에도 안 실렸고, 데스크톱 「체결」 표는 거기 뜬 체결이
            # 모의투자 로그인으로 낸 것인지 실계좌로 낸 것인지 알 방법이 없었다.
            # 판정은 순수 모듈에 있다 — 아는 값이 아니면 None(= 모른다)이다.
            server_kind = server_kind_from_gubun(server_type)
            server_name = "모의투자" if server_type == "1" else "실서버"
            print(f"\n  ✅ CONNECTED! [{server_name}]")
            # ★보안감사(2026-11-15)★ 종전엔 계좌번호를 그대로 찍었다 - 브리지 콘솔을
            # 파일로 리다이렉트하면 평문 계좌가 로그에 남는다(교보재 #8 CWE-532).
            print(f"     Accounts: {[_mask_account(a) for a in accounts]}")
            print(f"     Selected: {_mask_account(account_no)}\n")
        else:
            print(f"\n  ❌ Login failed: {err_code}\n")
        self._login_loop.quit()

    def _on_receive_msg(self, screen, rqname, trcode, msg):
        """주문/TR 관련 서버 메시지"""
        print(f"  💬 [{rqname}] {msg}")

    def _on_tr_data(self, screen, rqname, trcode, record, prev_next, *args):
        """TR 데이터 수신 콜백"""
        try:
            if trcode == "opt10001":  # 주식기본정보
                code = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "종목코드").strip()
                name = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "종목명").strip()
                price = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "현재가").strip() or "0"))
                change = int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "전일대비").strip() or "0")
                change_rate = float(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "등락율").strip() or "0")
                open_p = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "시가").strip() or "0"))
                high_p = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "고가").strip() or "0"))
                low_p = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "저가").strip() or "0"))
                volume = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "거래량").strip() or "0"))
                _cache["quotes"][code] = {
                    "ok": True, "code": code, "name": name, "price": price,
                    "change": change, "changeRate": change_rate,
                    "open": open_p, "high": high_p, "low": low_p, "volume": volume,
                }
                _touch_cache(_cache_seen["quotes"], code, time.time())
                print(f"  📈 {name}({code}) = {price:,}원 ({change_rate:+.2f}%)")

            elif trcode == "opt10004":  # 주식호가
                asks, bids = [], []
                for i in range(1, 11):
                    ap = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, f"매도{i}호가").strip() or "0"))
                    av = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, f"매도{i}호가수량").strip() or "0"))
                    bp = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, f"매수{i}호가").strip() or "0"))
                    bv = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, f"매수{i}호가수량").strip() or "0"))
                    if ap > 0: asks.append({"price": ap, "volume": av})
                    if bp > 0: bids.append({"price": bp, "volume": bv})
                code_key = rqname.replace("호가", "")
                _cache["orderbooks"][code_key] = {
                    "ok": True, "asks": asks, "bids": bids,
                    "currentPrice": bids[0]["price"] if bids else 0
                }
                _touch_cache(_cache_seen["orderbooks"], code_key, time.time())
                print(f"  📊 호가 수신: {len(asks)}매도/{len(bids)}매수")

            elif trcode == "opw00001":  # 예수금
                # ★이 TR 만이 「주문에 쓸 수 있는 돈」을 안다★ opw00018 의 「추정예탁자산」은
                # 보유주식 평가금액까지 더한 계좌 총액이라 매수 예산이 아니다.
                raw_deposit = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "주문가능금액")
                dep = orderable_deposit(raw_deposit)
                if dep is None:
                    # 못 읽었으면 0 으로 채우지 않는다(§178) — 「매수가능 0원」이 사실로 읽힌다.
                    _cache["balance"].pop("deposit", None)
                    _cache["balance"].pop("deposit_field", None)
                    print("  ⚠️ 예수금: 「주문가능금액」 칸을 읽지 못했습니다 — 값을 지어내지 않습니다")
                else:
                    _cache["balance"]["deposit"] = dep
                    _cache["balance"]["deposit_field"] = DEPOSIT_FIELD_ORDERABLE

            elif trcode == "opw00018":  # 계좌평가잔고내역
                # 계좌 요약
                total_buy = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "총매입금액").strip() or "0"))
                total_eval = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "총평가금액").strip() or "0"))
                total_profit = int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "총평가손익금액").strip() or "0")
                total_profit_rate = float(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "총수익률(%)").strip() or "0")
                # ★이 값은 예수금이 아니다★ 「추정예탁자산」 = 현금 + 보유주식 평가금액.
                # 종전에는 이 숫자가 `deposit` 키로 실려 나가 PC 주문패널의
                # 「매수가능 (예수금)」·[100%] 수량 기준이 됐다. 제 이름으로 싣는다.
                estimated_assets = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, 0, "추정예탁자산").strip() or "0"))

                # 보유종목 리스트
                cnt = self.dynamicCall("GetRepeatCnt(QString,QString)", trcode, rqname)
                holdings = []
                for i in range(cnt):
                    hname = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "종목명").strip()
                    shcode = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "종목번호").strip().replace("A", "")
                    qty = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "보유수량").strip() or "0"))
                    avg_price = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "매입가").strip() or "0"))
                    current_price = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "현재가").strip() or "0"))
                    profit = int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "평가손익").strip() or "0")
                    profit_rate = float(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "수익률(%)").strip() or "0")
                    eval_amount = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "평가금액").strip() or "0"))
                    # 매매가능수량 — 「보유수량」에서 미체결 매도 등으로 묶인 주수를 뺀 값.
                    # ★없으면 키를 아예 안 싣는다(0 으로 채우지 않는다)★ 계좌·펌웨어에 따라
                    # 이 칸이 비어 올 수 있는데, 그때 0 을 실어 보내면 화면이 「팔 게 없다」로
                    # 읽어 매도 % 버튼이 통째로 막힌다. 못 읽었으면 못 읽었다고 두고(키 없음)
                    # 받는 쪽이 종전대로 보유수량을 쓰게 한다.
                    sellable_raw = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "매매가능수량").strip()
                    try:
                        sellable = abs(int(sellable_raw)) if sellable_raw else None
                    except ValueError:
                        sellable = None

                    if qty > 0:
                        row = {
                            "shcode": shcode,
                            "hname": hname,
                            "qty": qty,
                            "avg_price": avg_price,
                            "current_price": current_price,
                            "profit": profit,
                            "profit_rate": profit_rate / 100.0 if abs(profit_rate) > 100 else profit_rate,
                            "eval_amount": eval_amount,
                        }
                        if sellable is not None:
                            row["sellable_qty"] = sellable
                        holdings.append(row)

                # ★통째로 덮지 않는다★ 종전 `_cache["balance"] = {…}` 는 opw00001 이 읽어 둔
                # 「주문가능금액」을 매번 지우고 그 자리에 계좌 총액을 앉혔다.
                _cache["balance"] = merge_balance_snapshot(_cache.get("balance"), {
                    "total_buy": total_buy,
                    "total_eval": total_eval,
                    "total_profit": total_profit,
                    "total_profit_rate": total_profit_rate / 100.0 if abs(total_profit_rate) > 100 else total_profit_rate,
                    # 제 이름으로. `total_asset` 은 백엔드 어댑터가 이미 찾던 키인데
                    # 브리지가 한 번도 실어 보내지 않아 늘 0 이었다
                    # (`app/adapters/kiwoom_bridge_broker.py:153`).
                    "estimated_assets": estimated_assets,
                    "total_asset": estimated_assets,
                    "holdings": holdings,
                })
                dep_now = _cache["balance"].get("deposit")
                dep_txt = f"{dep_now:,}원" if dep_now is not None else "미조회"
                print(f"  💰 잔고: 추정예탁자산{estimated_assets:,}원 | 평가{total_eval:,}원 | "
                      f"종목{len(holdings)}개 | 주문가능 {dep_txt}")

            elif trcode == "opt10081":  # 일봉차트
                cnt = self.dynamicCall("GetRepeatCnt(QString,QString)", trcode, rqname)
                count_limit = min(cnt, 60)
                candles = []
                for i in range(count_limit):
                    date = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "일자").strip()
                    open_p = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "시가").strip() or "0"))
                    high_p = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "고가").strip() or "0"))
                    low_p = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "저가").strip() or "0"))
                    close_p = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "현재가").strip() or "0"))
                    volume = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "거래량").strip() or "0"))

                    if date and close_p > 0:
                        candles.append({
                            "date": f"{date[:4]}-{date[4:6]}-{date[6:8]}",
                            "open": open_p, "high": high_p, "low": low_p,
                            "close": close_p, "volume": volume,
                        })

                candles.reverse()  # 오래된 날짜부터

                code_key = rqname.replace("일봉_", "")
                if "chart" not in _cache:
                    _cache["chart"] = {}
                _cache["chart"][code_key] = {
                    "ok": True, "code": code_key,
                    "count": len(candles), "candles": candles,
                    "_ts": time.time(),
                }
                print(f"  📊 일봉 {code_key}: {len(candles)}개")

            elif trcode == "opt10076":  # 체결내역
                cnt = self.dynamicCall("GetRepeatCnt(QString,QString)", trcode, rqname)
                executions = []
                for i in range(cnt):
                    exec_time = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "체결시간").strip()
                    code = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "종목코드").strip()
                    name = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "종목명").strip()
                    order_type = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "매매구분").strip()
                    qty = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "체결량").strip() or "0"))
                    price = abs(int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "체결가").strip() or "0"))
                    order_no = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "주문번호").strip()
                    status = self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "주문상태").strip()
                    # ★'체결량/체결가' 는 미체결 주문에서 0 이다★ 위 두 칸은 이 주문에서
                    # **이미 체결된 만큼**이라, 아직 안 붙은 지정가 주문은 둘 다 0 으로 온다.
                    # 그 0 을 그대로 '주문 수량·가격' 처럼 쓰면 화면이 「0주 @ 0원」을 적고
                    # 취소도 0 주로 나간다. 그래서 주문 자체의 칸을 함께 싣는다.
                    # ★기존 키는 한 글자도 안 바꿨다★ 아래 셋은 **덧붙인** 칸이고,
                    # 옛 화면은 이 칸을 안 보므로 그대로 돈다.
                    order_qty = _opt_int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "주문수량"))
                    unfilled_qty = _opt_int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "미체결수량"))
                    order_price = _opt_int(self.dynamicCall("GetCommData(QString,QString,int,QString)", trcode, rqname, i, "주문가격"))

                    executions.append({
                        "time": exec_time,
                        "code": code,
                        "name": name,
                        "type": order_type,
                        "qty": qty,
                        "price": price,
                        "order_no": order_no,
                        "status": status,
                        # 못 읽은 칸은 0 이 아니라 None 이다 — '0 주 남았다' 와
                        # '얼마 남았는지 모른다' 는 화면이 할 일이 다르다(§178).
                        "order_qty": order_qty,
                        "unfilled_qty": unfilled_qty,
                        "order_price": order_price,
                    })
                _cache["executions"] = executions
                # 키움 연속조회 표식: "2" 면 다음 페이지가 남아 있다.
                # 우리는 연속조회를 걸지 않으므로(CommRqData prev_next=0) 이 표는 첫 페이지뿐이다.
                _cache["executions_more"] = str(prev_next).strip() == "2"
                print(f"  📋 체결내역: {len(executions)}건 (더 있음={_cache['executions_more']})")

        except Exception as e:
            print(f"  ⚠️ TR 처리 오류: {e}")
        finally:
            if rqname in self._tr_loops:
                self._tr_loops[rqname].quit()

    def _on_real_data(self, code, real_type, real_data):
        """실시간 데이터 콜백 — 캐시 갱신 + WebSocket 브로드캐스트"""
        try:
            if real_type == "주식체결":
                price = abs(int(self.dynamicCall("GetCommRealData(QString,int)", code, 10).strip() or "0"))
                change = int(self.dynamicCall("GetCommRealData(QString,int)", code, 11).strip() or "0")
                change_rate = float(self.dynamicCall("GetCommRealData(QString,int)", code, 12).strip() or "0")
                volume = abs(int(self.dynamicCall("GetCommRealData(QString,int)", code, 13).strip() or "0"))
                if code in _cache["quotes"]:
                    _cache["quotes"][code].update({
                        "price": price, "change": change,
                        "changeRate": change_rate, "volume": volume
                    })
                    _touch_cache(_cache_seen["quotes"], code, time.time())
                    print(f"  ⚡ 실시간 {code}: {price:,}원", end="\r")
                    _ws_broadcast({"type": "quote", "code": code, "data": _cache["quotes"][code]})

            elif real_type == "주식호가잔량":
                asks, bids = [], []
                for i in range(1, 11):
                    ap = abs(int(self.dynamicCall("GetCommRealData(QString,int)", code, 41 + (i-1)).strip() or "0"))
                    av = abs(int(self.dynamicCall("GetCommRealData(QString,int)", code, 61 + (i-1)).strip() or "0"))
                    bp = abs(int(self.dynamicCall("GetCommRealData(QString,int)", code, 51 + (i-1)).strip() or "0"))
                    bv = abs(int(self.dynamicCall("GetCommRealData(QString,int)", code, 71 + (i-1)).strip() or "0"))
                    if ap > 0: asks.append({"price": ap, "volume": av})
                    if bp > 0: bids.append({"price": bp, "volume": bv})
                _cache["orderbooks"][code] = {
                    "ok": True, "asks": asks, "bids": bids,
                    "currentPrice": bids[0]["price"] if bids else 0
                }
                _touch_cache(_cache_seen["orderbooks"], code, time.time())
                _ws_broadcast({"type": "orderbook", "code": code, "data": _cache["orderbooks"][code]})

            elif real_type == "장시작시간":
                # FID 215 (장운영구분): 0=장시작전, 2=장종료전, 3=장시작, 4/8=장종료, 9=장마감
                global market_closed, market_session
                status = self.dynamicCall("GetCommRealData(QString,int)", code, 215).strip()
                # ★판정은 market_session.py 에 있다★ 단락 스위치의 갈래(4/8/9 · 3)는
                # 종전과 한 글자도 다르지 않다 — 0(장시작전)은 여기서도 TR 을 막지 않는다.
                was_closed, was_session = market_closed, market_session
                market_closed = next_market_closed(status, was_closed)
                market_session = next_market_session(status, was_session)
                if market_closed and not was_closed:
                    _log(f"[market] 장 마감 신호 (FID 215={status}) — 실시간성 TR 단락")
                elif was_closed and not market_closed:
                    _log(f"[market] 장 시작 신호 — TR 재개")
                elif market_session != was_session:
                    _log(f"[market] 장 구간 {was_session} → {market_session} (FID 215={status})")
                _ws_broadcast({
                    "type": "market_status", "status": status,
                    "closed": market_closed, "session": market_session,
                })
        except Exception as e:
            pass

    def _on_chejan_data(self, gubun, item_cnt, fid_list):
        """
        실시간 체결/잔고 콜백
        gubun: "0"=주문체결, "1"=잔고변경, "3"=특이신호
        """
        try:
            if gubun == "0":  # 주문체결 통보
                order_no = self.dynamicCall("GetChejanData(int)", 9203).strip()
                code = self.dynamicCall("GetChejanData(int)", 9001).strip().replace("A", "")
                name = self.dynamicCall("GetChejanData(int)", 302).strip()
                order_type = self.dynamicCall("GetChejanData(int)", 905).strip()  # +매수, -매도
                order_status = self.dynamicCall("GetChejanData(int)", 913).strip()  # 접수/확인/체결
                order_qty = abs(int(self.dynamicCall("GetChejanData(int)", 900).strip() or "0"))
                order_price = abs(int(self.dynamicCall("GetChejanData(int)", 901).strip() or "0"))
                exec_qty = abs(int(self.dynamicCall("GetChejanData(int)", 911).strip() or "0"))
                exec_price = abs(int(self.dynamicCall("GetChejanData(int)", 910).strip() or "0"))
                remain_qty = abs(int(self.dynamicCall("GetChejanData(int)", 902).strip() or "0"))
                orig_order_no = self.dynamicCall("GetChejanData(int)", 904).strip()

                chejan_data = {
                    "type": "chejan",
                    "gubun": "order",
                    "order_no": order_no,
                    "orig_order_no": orig_order_no,
                    "code": code,
                    "name": name,
                    "order_type": order_type,
                    "order_status": order_status,
                    "order_qty": order_qty,
                    "order_price": order_price,
                    "exec_qty": exec_qty,
                    "exec_price": exec_price,
                    "remain_qty": remain_qty,
                    "timestamp": time.strftime("%H:%M:%S"),
                }

                # 캐시에 저장 (최근 50건)
                _cache["chejan"].append(chejan_data)
                if len(_cache["chejan"]) > 50:
                    _cache["chejan"] = _cache["chejan"][-50:]

                status_emoji = "🟢" if order_status == "체결" else "🟡"
                side = "매수" if "매수" in order_type or order_type.startswith("+") else "매도"
                print(f"\n  {status_emoji} [{order_status}] {side} {name}({code}) "
                      f"주문{order_qty}주@{order_price:,} → 체결{exec_qty}주@{exec_price:,} "
                      f"잔량{remain_qty}주 (주문번호:{order_no})")

                # WebSocket 브로드캐스트
                _ws_broadcast(chejan_data)

                # 체결 발생 시 잔고 자동 갱신
                if order_status == "체결":
                    def _refresh_balance():
                        time.sleep(0.5)
                        if kiwoom and connected:
                            kiwoom.get_full_balance()
                    threading.Thread(target=_refresh_balance, daemon=True).start()

            elif gubun == "1":  # 잔고 변경
                code = self.dynamicCall("GetChejanData(int)", 9001).strip().replace("A", "")
                name = self.dynamicCall("GetChejanData(int)", 302).strip()
                qty = abs(int(self.dynamicCall("GetChejanData(int)", 930).strip() or "0"))
                avg_price = abs(int(self.dynamicCall("GetChejanData(int)", 931).strip() or "0"))
                current_price = abs(int(self.dynamicCall("GetChejanData(int)", 10).strip() or "0"))
                profit = int(self.dynamicCall("GetChejanData(int)", 8019).strip() or "0")
                profit_rate = float(self.dynamicCall("GetChejanData(int)", 8019).strip() or "0")
                total_qty = abs(int(self.dynamicCall("GetChejanData(int)", 930).strip() or "0"))

                balance_data = {
                    "type": "chejan",
                    "gubun": "balance",
                    "code": code,
                    "name": name,
                    "qty": qty,
                    "avg_price": avg_price,
                    "current_price": current_price,
                    "profit": profit,
                    "timestamp": time.strftime("%H:%M:%S"),
                }

                print(f"\n  💼 [잔고변경] {name}({code}) 보유{qty}주 @{avg_price:,}원")

                # WebSocket 브로드캐스트
                _ws_broadcast(balance_data)

        except Exception as e:
            print(f"  ⚠️ 체결알림 오류: {e}")

    # ──────────────────────────────────────────────────────────
    # TR 요청 헬퍼
    # ──────────────────────────────────────────────────────────

    @wrap_critical_section
    def _tr_request(self, rqname, trcode, input_data: dict, screen="0101", timeout_ms: int = 3000):
        """TR 요청 + 콜백 대기 — rate limit + 장마감 단락 + 짧은 timeout."""
        # 장 마감 시 실시간성 TR (현재가/호가/잔고) 단락. 차트(opt10081)는 허용.
        if market_closed and trcode not in ("opt10081",):
            _log(f"[tr] {rqname}({trcode}) — 장마감 단락")
            return
        self._rate_limiter.acquire()
        loop = QEventLoop()
        self._tr_loops[rqname] = loop
        for k, v in input_data.items():
            self.dynamicCall("SetInputValue(QString,QString)", k, v)
        self.dynamicCall("CommRqData(QString,QString,int,QString)", rqname, trcode, 0, screen)
        QTimer.singleShot(timeout_ms, loop.quit)
        loop.exec_()
        if rqname in self._tr_loops:
            del self._tr_loops[rqname]

    # ──────────────────────────────────────────────────────────
    # 공개 API 메서드
    # ──────────────────────────────────────────────────────────

    def login(self, max_retries: int = 3, login_timeout_ms: int = 300_000):
        """OCX 로그인 — timeout 발생 시 재시도 + 명확한 진단.

        - login_timeout_ms 기본 5분 (이전 2분에서 늘림 — 사용자 입력 시간 + 보안 모듈 다운로드 고려)
        - timeout 시 opstarter 강제 종료 후 max_retries 회 재시도
        - 모든 종료 사유 명확히 로그
        """
        import subprocess

        for attempt in range(1, max_retries + 1):
            _log(f"[login] attempt {attempt}/{max_retries} — CommConnect() 호출")
            ret = self.dynamicCall("CommConnect()")
            _log(f"[login] CommConnect 반환: {ret} (0=요청수락, 음수=실패)")
            if ret != 0:
                _log(f"[login] ❌ CommConnect 거부 ({ret}) — 키움 OpenAPI+ 미설치/미신청/OCX 미등록")
                return False

            # 이전 login_loop 가 quit 상태일 수 있으니 재생성
            self._login_loop = QEventLoop()
            _log(f"[login] OnEventConnect 대기 ({login_timeout_ms // 1000}초)...")
            QTimer.singleShot(login_timeout_ms, self._login_loop.quit)
            self._login_loop.exec_()

            if connected:
                # 계좌번호는 마스킹해서 남긴다 — 로그 파일·콘솔 캡처로 유출되면 안 된다
                # (백엔드 trade_log_service.mask_account_no 와 동일한 관례).
                _log(f"[login] ✅ 성공 (attempt={attempt}, account={_mask_account(account_no)})")
                return True

            _log(f"[login] ⏱ timeout (attempt={attempt}) — opstarter 정리 후 재시도")
            try:
                subprocess.run(["taskkill", "/F", "/IM", "opstarter.exe"],
                               capture_output=True, timeout=5)
            except Exception:
                pass
            time.sleep(2)

        _log(f"[login] ❌ {max_retries}회 시도 후 실패. 점검 가이드:")
        _log(f"        1) 영웅문4 HTS 한 번 직접 로그인 (ASTx 보안 모듈 초기화)")
        _log(f"        2) https://www3.kiwoom.com → OpenAPI+ 서비스 신청 활성화 확인")
        _log(f"        3) C:\\OpenAPI\\khopenapi.ocx + opstarter.exe 존재 여부")
        _log(f"        4) 32-bit Python 3.10 사용 여부 (64bit 는 OCX load 불가)")
        return False

    def get_quote(self, code):
        self._tr_request("주식기본정보", "opt10001", {"종목코드": code})
        return _cache["quotes"].get(code, {"ok": False, "error": "no data"})

    def get_orderbook(self, code):
        # 호가 전용 화면번호 풀 사용 — 같은 종목은 같은 화면 재사용 (차트와 분리)
        screen = self._screen_hoga.acquire(code)
        self._tr_request(f"호가{code}", "opt10004", {"종목코드": code}, screen)
        return _cache["orderbooks"].get(code, {"ok": False, "error": "no data"})

    def get_deposit(self):
        """예수금만 조회 (opw00001)"""
        self._tr_request("예수금", "opw00001", {
            "계좌번호": account_no,
            "비밀번호입력매체구분": "00",
            "조회구분": "1",
        }, "0101")
        # 못 읽었으면 0 이 아니라 None — 「매수가능 0원」은 지어낸 사실이다(§178).
        dep = _cache["balance"].get("deposit")
        if dep is None:
            return {"ok": False, "error": "no data", "deposit": None}
        return {"ok": True, "deposit": dep, "deposit_field": DEPOSIT_FIELD_ORDERABLE}


    def get_daily_chart(self, code, count=60):
        """일봉 차트 데이터 (opt10081) — 최근 count일"""
        if code in _cache.get("chart", {}):
            cached = _cache["chart"][code]
            # 캐시가 1시간 이내면 재사용
            if time.time() - cached.get("_ts", 0) < 3600:
                result = dict(cached)
                result.pop("_ts", None)
                return result

        rqname = f"일봉_{code}"
        # 차트 전용 화면번호 풀 — 같은 종목은 같은 화면 (호가와 분리)
        screen = self._screen_chart.acquire(code)
        self._tr_request(rqname, "opt10081", {
            "종목코드": code,
            "기준일자": "",
            "수정주가구분": "1",
        }, screen, timeout_ms=5000)  # 차트는 데이터량 많아 5초

        if code in _cache.get("chart", {}):
            result = dict(_cache["chart"][code])
            result.pop("_ts", None)
            return result

        return {"ok": True, "code": code, "count": 0, "candles": []}

    def get_full_balance(self):
        """잔고 전체 조회 (opw00001 예수금 + opw00018 계좌평가잔고내역).

        ★예수금을 먼저 읽는다★ `/balance` 를 두드리는 쪽(데스크톱 1초 폴링·30초
        `?refresh=1`·백엔드 어댑터·릴레이)은 전부 이 메서드를 거친다. 그런데 opw00018 은
        「주문가능금액」을 읽지 않는다 — 여기서 opw00001 을 부르지 않으면 `deposit` 은
        아무도 두드리지 않는 `/deposit?refresh=1` 에서만 채워지고, 실제로는 계속 비어 있다.
        """
        # 실패해도 잔고 조회는 계속한다 — 예수금을 못 읽으면 키가 없을 뿐이고,
        # 받는 쪽은 '아직 못 읽음'으로 그린다(없는 숫자를 만들지 않는다).
        try:
            self.get_deposit()
        except Exception as e:
            print(f"  ⚠️ 예수금 조회 실패: {e}")
        self._tr_request("계좌잔고", "opw00018", {
            "계좌번호": account_no,
            "비밀번호": "",
            "비밀번호입력매체구분": "00",
            "조회구분": "1",
        }, "0102")
        result = dict(_cache["balance"])
        result["ok"] = True
        result["account_no"] = account_no
        # ★장 마감이면 위 두 TR 은 아예 나가지 않았다(`_tr_request` 단락)★
        # 그런데 이 dict 는 `ok: True` 로 나간다 — 받는 쪽은 방금 읽은 값으로 오해한다.
        # 그래서 「이 응답은 장 마감 단락 뒤의 캐시」라는 사실을 **함께** 싣는다.
        # 값은 한 글자도 바꾸지 않는다(없는 숫자를 만들지도, 있는 숫자를 지우지도 않는다).
        result["market_closed"] = market_closed
        # ★개장 **전**도 같은 사정이다(조각 ㋿¹⁹⁵ᶠ′³ᶜ¹⁗⁶′ᵇ)★ 그때는 TR 이 나가지만
        # 돌아오는 값은 직전 정규장이 남긴 것이다. 단락 스위치로는 그 회를 가릴 수
        # 없어(`market_closed` 가 False 다) 구간을 **따로** 싣는다. 값은 그대로다.
        result["market_session"] = market_session
        # ★이 계좌가 어느 서버의 것인지 함께 싣는다(조각 ⓐ-3ᵖ³⁸ᵈ)★ 브리지는 한 번에
        # 키움 한 계좌에만 로그인하므로, 로그인 때 읽은 이 값이 곧 이 응답의 출처다.
        # 모르면 None 이 그대로 나간다 — 받는 쪽은 그때 아무 말도 하지 않는다(§178).
        result["server_kind"] = server_kind
        return result

    def get_executions(self):
        """당일 체결 내역 조회 (opt10076)"""
        self._tr_request("체결내역", "opt10076", {
            "계좌번호": account_no,
            "전체종목구분": "0",
            "매매구분": "0",
            "종목코드": "",
            "체결구분": "1",
        }, "0103")
        return {"ok": True, "executions": _cache["executions"],
                "has_more": _cache.get("executions_more")}

    def get_chejan_history(self):
        """실시간 체결 알림 히스토리 (메모리 캐시)"""
        return {"ok": True, "chejan": _cache["chejan"]}

    def register_realtime(self, code):
        """실시간 데이터 등록 — 호가/체결 + FID 215(장운영구분) 통합.
        opt_type="1" 누적 등록으로 기존 구독 유지."""
        screen = self._screen_hoga.acquire(code)
        # FID 10=현재가, 11=전일대비, 12=등락율, 13=거래량
        #     41~50=매도호가1~10, 51~60=매수호가1~10, 61~70=매도잔량, 71~80=매수잔량
        #     215=장운영구분 (장마감 hang 능동 차단)
        fid_list = "10;11;12;13;41;51;61;71;215"
        self.dynamicCall("SetRealReg(QString,QString,QString,QString)", screen, code, fid_list, "1")
        print(f"  🔴 실시간 등록: {code} (screen={screen})")

    def unregister_realtime(self, code):
        """종목별 실시간 해제 — ScreenPool 회수 + SetRealRemove(screen, code)"""
        screen = self._screen_hoga.release(code)
        if screen:
            self.dynamicCall("SetRealRemove(QString,QString)", screen, code)
            print(f"  ⚪ 실시간 해제: {code} (screen={screen})")

    def order_buy(self, code, qty, price, order_type="00"):
        """
        매수 주문 (Debouncing 적용)
        order_type: "00"=지정가, "03"=시장가
        시장가일 경우 price=0
        """
        # Debouncing: 100ms 내 동일 요청 병합
        key = f"buy:{code}:{qty}:{price}:{order_type}"
        pending = _order_debouncer.get_or_wait(key)
        if pending:
            # 기존 요청 완료 대기 (최대 1초)
            for _ in range(10):
                if pending["ready"]:
                    return pending["result"]
                time.sleep(0.1)
            return {"ok": False, "error": "debounce timeout"}
        
        actual_price = 0 if order_type == "03" else price
        ret = self.dynamicCall(
            "SendOrder(QString,QString,QString,int,QString,int,int,QString,QString)",
            "매수주문", "0201", account_no, 1, code, qty, actual_price, order_type, ""
        )
        print(f"  🛒 매수주문: {code} {qty}주 @{actual_price:,} (type={order_type}) → ret={ret}")
        result = {"ok": ret == 0, "result": ret, "code": code, "qty": qty, "price": actual_price}
        _order_debouncer.complete(key, result)
        return result

    def order_sell(self, code, qty, price, order_type="00"):
        """
        매도 주문 (Debouncing 적용)
        order_type: "00"=지정가, "03"=시장가
        """
        # Debouncing: 100ms 내 동일 요청 병합
        key = f"sell:{code}:{qty}:{price}:{order_type}"
        pending = _order_debouncer.get_or_wait(key)
        if pending:
            for _ in range(10):
                if pending["ready"]:
                    return pending["result"]
                time.sleep(0.1)
            return {"ok": False, "error": "debounce timeout"}
        
        actual_price = 0 if order_type == "03" else price
        ret = self.dynamicCall(
            "SendOrder(QString,QString,QString,int,QString,int,int,QString,QString)",
            "매도주문", "0202", account_no, 2, code, qty, actual_price, order_type, ""
        )
        print(f"  🛒 매도주문: {code} {qty}주 @{actual_price:,} (type={order_type}) → ret={ret}")
        result = {"ok": ret == 0, "result": ret, "code": code, "qty": qty, "price": actual_price}
        _order_debouncer.complete(key, result)
        return result

    def order_modify(self, orig_order_no, code, qty, price, order_type="00"):
        """
        주문 정정
        orig_order_no: 원주문번호
        """
        actual_price = 0 if order_type == "03" else price
        ret = self.dynamicCall(
            "SendOrder(QString,QString,QString,int,QString,int,int,QString,QString)",
            "정정주문", "0203", account_no, 5, code, qty, actual_price, order_type, orig_order_no
        )
        print(f"  ✏️ 정정주문: 원주문#{orig_order_no} {code} {qty}주 @{actual_price:,} → ret={ret}")
        return {"ok": ret == 0, "result": ret, "orig_order_no": orig_order_no}

    def order_cancel(self, orig_order_no, code, qty):
        """
        주문 취소
        orig_order_no: 원주문번호
        """
        ret = self.dynamicCall(
            "SendOrder(QString,QString,QString,int,QString,int,int,QString,QString)",
            "취소주문", "0204", account_no, 3, code, qty, 0, "00", orig_order_no
        )
        print(f"  ❌ 취소주문: 원주문#{orig_order_no} {code} {qty}주 → ret={ret}")
        return {"ok": ret == 0, "result": ret, "orig_order_no": orig_order_no}


kiwoom = None


# ──────────────────────────────────────────────────────────────
# Debouncer — 중복 요청 방지 (긴급 패치 1)
# ──────────────────────────────────────────────────────────────

class RequestDebouncer:
    """100ms 내 동일 요청 병합으로 OCX 과부하 방지"""
    def __init__(self, window_ms=100):
        self.window = window_ms / 1000.0
        self._pending = {}  # key -> (timestamp, result_future)
        self._lock = threading.Lock()
    
    def get_or_wait(self, key):
        """
        같은 key 요청이 이미 처리 중이면 기존 결과 대기.
        없으면 None 반환 → 호출자가 실제 작업 수행.
        """
        with self._lock:
            now = time.monotonic()
            if key in self._pending:
                ts, future = self._pending[key]
                if now - ts < self.window:
                    _log(f"[debounce] 중복 요청 병합: {key}")
                    return future  # 기존 요청 결과 대기
                else:
                    del self._pending[key]
            # 새 요청 등록
            future = {"result": None, "ready": False}
            self._pending[key] = (now, future)
            return None
    
    def complete(self, key, result):
        """요청 완료 후 결과 저장"""
        with self._lock:
            if key in self._pending:
                _, future = self._pending[key]
                future["result"] = result
                future["ready"] = True
                # 100ms 후 자동 정리
                threading.Timer(self.window, lambda: self._cleanup(key)).start()
    
    def _cleanup(self, key):
        with self._lock:
            self._pending.pop(key, None)

_order_debouncer = RequestDebouncer(window_ms=100)


# ──────────────────────────────────────────────────────────────
# 주문 파라미터 검증 (2026-11-15 보안감사)
# ──────────────────────────────────────────────────────────────
# 종전에는 `/order/*` 가 `int(b["qty"])` 만 하고 나머지를 그대로 OCX 로 넘겼다.
# 그래서 ⑴ 종목코드에 아무 문자열(`"'; DROP"`, `"005930\n"` 등)이 들어가도
# SendOrder 까지 갔고(키움은 거부하지만 로그·감사 기록이 오염된다),
# ⑵ qty 상한·price 부호 검사가 없어 **음수/수십억 주**가 그대로 시도됐다.
# 실주문 경로이므로 경계를 코드로 못 박는다. 거부는 400 + 사유다.
_ORDER_CODE_RE = re.compile(r"^\d{6}$")
_MAX_ORDER_QTY = 1_000_000          # 100만 주 — 상한가 100만원 종목도 1조라 사실상 무제한
_MAX_ORDER_PRICE = 10_000_000       # 1천만원/주 — 국내 상한가 상한을 크게 웃돈다(오타 차단용)


def _validated_order(b: dict, require_price: bool = True) -> tuple:
    """(code, qty, price, order_type) 로 정규화하거나 ValueError(사유).

    `require_price=False` 는 **취소** 전용 — 취소는 가격을 쓰지 않으므로
    데스크톱이 보내지 않는다(price 미전송을 오류로 만들면 취소가 죽는다).
    """
    code = str(b.get("code", "")).strip()
    if not _ORDER_CODE_RE.match(code):
        raise ValueError("종목코드는 6자리 숫자입니다")
    try:
        qty = int(b.get("qty", 0))
        price = int(b.get("price", 0) or 0)
    except (TypeError, ValueError):
        raise ValueError("qty·price 는 정수여야 합니다")
    if qty <= 0 or qty > _MAX_ORDER_QTY:
        raise ValueError(f"qty 는 1~{_MAX_ORDER_QTY} 입니다")
    # 문자열 "00"/"03" 만 받는다. 숫자로 오면(0/3) 문자열로 맞춰 준다.
    raw_type = b.get("order_type")
    if raw_type is None or raw_type == "":
        order_type = "00"
    elif raw_type in (0, 3, "0", "3"):
        order_type = f"0{raw_type}"
    else:
        order_type = str(raw_type)
    if order_type not in ("00", "03"):
        raise ValueError("order_type 은 '00'(지정가) 또는 '03'(시장가) 입니다")
    if order_type == "03" or not require_price:
        price = 0 if order_type == "03" else price
    elif price <= 0 or price > _MAX_ORDER_PRICE:
        raise ValueError(f"지정가 price 는 1~{_MAX_ORDER_PRICE} 입니다")
    return code, qty, price, order_type


def _validated_order_no(b: dict) -> str:
    """원주문번호 — 키움은 숫자 문자열을 돌려준다. 형식 밖은 거부한다."""
    v = str(b.get("orig_order_no", "")).strip()
    if not v.isdigit() or len(v) > 20:
        raise ValueError("orig_order_no 는 숫자 문자열입니다")
    return v


# ──────────────────────────────────────────────────────────────
# REST API 핸들러
# ──────────────────────────────────────────────────────────────

class H(BaseHTTPRequestHandler):
    def _cors_origin(self):
        """이 요청에 돌려줄 ACAO 값(허용 안 되면 None). '*' 는 절대 쓰지 않는다."""
        return resolve_cors_origin(
            self.headers.get("Origin"),
            allowed_origins(os.environ.get("BRIDGE_ALLOWED_ORIGINS")),
        )

    def _send_cors(self):
        origin = self._cors_origin()
        if origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type,Authorization")

    def _j(self, d, s=200):
        self.send_response(s)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        # ★ACAO:* 제거★ — 실주문 서버라 아무 웹페이지나 응답(계좌·잔고·보유)을
        # 읽어갈 수 있었다. 허용된 오리진에만 헤더를 내보낸다.
        self._send_cors()
        self.end_headers()
        self.wfile.write(json.dumps(d, ensure_ascii=False).encode())

    def do_OPTIONS(self):
        self.send_response(200)
        self._send_cors()
        self.end_headers()

    def do_GET(self):
        p = urlparse(self.path).path
        q = parse_qs(urlparse(self.path).query)
        code = q.get("code", ["005930"])[0]

        if p == "/health":
            self._j({
                "ok": True,
                "connected": connected,
                "accounts": accounts,
                "account_no": account_no,
                "version": "v3",
                "relay": dict(_relay_state),  # S10 outbound relay 상태 (additive)
            })
        elif p == "/quote":
            if not connected: return self._j({"ok": False, "error": "not connected"})
            self._j(kiwoom.get_quote(code))
        elif p == "/orderbook":
            if not connected: return self._j({"ok": False, "error": "not connected"})
            self._j(kiwoom.get_orderbook(code))
        elif p == "/balance":
            # 1초 폴링에 견디도록 캐시에서 즉시 응답 — 백그라운드에서 5초마다 refresh
            if not connected: return self._j({"ok": False, "error": "not connected"})
            qs = parse_qs(urlparse(self.path).query)
            if qs.get("refresh") == ["1"]:
                self._j(kiwoom.get_full_balance())
            else:
                bal = dict(_cache.get("balance") or {})
                bal["ok"] = True
                bal["account_no"] = account_no
                # `?refresh=1` 갈래(`get_full_balance`)와 같은 표식을 캐시 갈래에도 싣는다 —
                # 데스크톱은 1초마다 이쪽을 두드리므로 여기 없으면 30초에 한 번만 알게 된다.
                bal["market_closed"] = market_closed
                bal["market_session"] = market_session
                bal["server_kind"] = server_kind
                self._j(bal)
        elif p == "/deposit":
            if not connected: return self._j({"ok": False, "error": "not connected"})
            qs = parse_qs(urlparse(self.path).query)
            if qs.get("refresh") == ["1"]:
                self._j(kiwoom.get_deposit())
            else:
                # 캐시에 없으면 0 을 만들어 내지 않는다(§178) — 아직 안 읽은 것뿐이다.
                _dep = _cache.get("balance", {}).get("deposit")
                self._j({"ok": _dep is not None, "deposit": _dep,
                         **({"deposit_field": DEPOSIT_FIELD_ORDERABLE} if _dep is not None else {"error": "no data"})})
        elif p == "/executions":
            if not connected: return self._j({"ok": False, "error": "not connected"})
            qs = parse_qs(urlparse(self.path).query)
            if qs.get("refresh") == ["1"]:
                self._j(kiwoom.get_executions())
            else:
                self._j({"ok": True, "executions": _cache.get("executions", []),
                         "has_more": _cache.get("executions_more")})
        elif p == "/chejan":
            # 실시간 체결 알림 히스토리
            self._j(kiwoom.get_chejan_history() if connected else {"ok": False, "error": "not connected"})
        elif p == "/realtime/register":
            if connected:
                kiwoom.get_quote(code)
                kiwoom.get_orderbook(code)
                kiwoom.register_realtime(code)
            self._j({"ok": connected, "code": code})
        elif p == "/history":
            if not connected: return self._j({"ok": False, "error": "not connected"})
            count = int(parse_qs(urlparse(self.path).query).get("count", ["60"])[0])
            self._j(kiwoom.get_daily_chart(code, count))
        elif p == "/switch":
            # 종목 전환 — 새 종목 호가+체결 로드
            if connected:
                kiwoom.get_quote(code)
                kiwoom.get_orderbook(code)
                kiwoom.register_realtime(code)
                self._j({"ok": True, "code": code, "data": _cache["quotes"].get(code, {})})
            else:
                self._j({"ok": False})
        elif p == "/cache":
            self._j({
                "quotes": _cache["quotes"],
                "orderbooks": list(_cache["orderbooks"].keys()),
                "chejan_count": len(_cache["chejan"]),
            })
        else:
            self._j({"error": "not found", "endpoints": [
                "GET /health", "GET /quote?code=", "GET /orderbook?code=",
                "GET /balance", "GET /deposit", "GET /executions", "GET /chejan",
                "GET /history?code=&count=60", "GET /realtime/register?code=",
                "GET /switch?code=", "GET /cache",
                "POST /order/buy", "POST /order/sell",
                "POST /order/modify", "POST /order/cancel",
            ]}, 404)

    def do_POST(self):
        p = urlparse(self.path).path
        # ★상태 변경 요청은 Origin 으로 직접 거부★ — preflight 차단만으로는 부족하다.
        # 아래에서 Content-Type 을 보지 않고 본문을 json.loads 하므로, 공격자가
        # `Content-Type: text/plain` 으로 보내면 preflight 없는 simple request 가 되어
        # 그대로 주문이 나간다. 실주문(/order/*)을 받는 서버이므로 요청 자체를 막는다.
        if is_forbidden_browser_origin(
            self.headers.get("Origin"),
            allowed_origins(os.environ.get("BRIDGE_ALLOWED_ORIGINS")),
        ):
            _log(f"[http] 차단: 허용되지 않은 Origin={self.headers.get('Origin')!r} path={p}")
            return self._j({"ok": False, "error": "forbidden origin"}, 403)
        try:
            n = int(self.headers.get("Content-Length", 0))
            b = json.loads(self.rfile.read(n)) if n > 0 else {}
        except (json.JSONDecodeError, ValueError) as e:
            return self._j({"ok": False, "error": f"Invalid JSON: {e}"}, 400)

        if not connected:
            return self._j({"ok": False, "error": "not connected"})

        try:
            if p == "/order/buy":
                code, qty, price, order_type = _validated_order(b)
                self._j(kiwoom.order_buy(code, qty, price, order_type))

            elif p == "/order/sell":
                code, qty, price, order_type = _validated_order(b)
                self._j(kiwoom.order_sell(code, qty, price, order_type))

            elif p == "/order/modify":
                code, qty, price, order_type = _validated_order(b)
                self._j(kiwoom.order_modify(
                    _validated_order_no(b), code, qty, price, order_type
                ))

            elif p == "/order/cancel":
                code, qty, _price, _order_type = _validated_order(b, require_price=False)
                self._j(kiwoom.order_cancel(
                    _validated_order_no(b), code, qty
                ))
            else:
                self._j({"error": "not found"}, 404)

        except (KeyError, TypeError, ValueError) as e:
            self._j({"ok": False, "error": f"파라미터 오류: {e}"}, 400)
        except Exception as e:
            self._j({"ok": False, "error": f"서버 오류: {e}"}, 500)

    def log_message(self, *a): pass


def start_http():
    try:
        _log("[http] ThreadingHTTPServer 바인딩 시도 127.0.0.1:5000 ...")
        # ThreadingHTTPServer: 각 request 를 별도 thread 에서 처리
        # → 키움 TR 동기 대기 중에도 /health 등 다른 endpoint 응답 가능
        server = ThreadingHTTPServer(("127.0.0.1", 5000), H)
        server.daemon_threads = True
        _log("[http] 🌐 Bridge: http://localhost:5000 LISTEN")
        server.serve_forever()
    except OSError as e:
        _log(f"[http] ❌ 5000 바인딩 실패: {e}  (이미 사용중이거나 권한 문제)")
    except Exception as e:
        _log(f"[http] ❌ 예외: {type(e).__name__}: {e}")


# ──────────────────────────────────────────────────────────────
# WebSocket 브릿지 (--ws 플래그로 활성화)
# 포트 5001 / 실시간 체결·호가·체결알림 데이터를 연결된 클라이언트에 브로드캐스트
# ──────────────────────────────────────────────────────────────
_ws_clients = set()
_ws_lock    = threading.Lock()
_ws_loop    = None  # WS 서버 asyncio 이벤트 루프 — PyQt 스레드에서 send 스케줄용

# v18.2 backend HTTP push — WSL2 ↔ Windows host 통신 단절 우회
# bridge (Windows) → alpha-backend (WSL localhost:8000) HTTP POST 로 직접 forward
# 사용자가 매매 메시지가 EXE/admin-web/mobile 어디서든 보이도록 단일 channel 보장
_backend_url = os.environ.get("ALPHA_BACKEND_URL", "http://localhost:8000")
# ★기본값 없음★ 종전 기본값 `dev-local` 은 **소스에 박힌 공용 비밀**이었다.
# 백엔드는 미설정 시 fail-closed 이므로 이 기본값은 운영에서 아무 데도 닿지
# 않았고, 개발에서만 «되는 것처럼» 보이게 했다. 값을 비우면 릴레이가 명시적으로
# 꺼지고 그 사실을 로그에 남긴다(아래 run_relay_client).
_bridge_token = os.environ.get("BRIDGE_INTERNAL_TOKEN", "").strip()
_backend_batch: list = []
_backend_lock = threading.Lock()
_backend_last_flush = 0.0
_backend_session = None  # urllib3 session for HTTP keep-alive

def _backend_push_worker():
    """배치 worker — 100ms 마다 _backend_batch 모아서 backend HTTP POST."""
    import urllib.request as _req
    import urllib.error as _err
    global _backend_last_flush
    while True:
        time.sleep(0.1)
        with _backend_lock:
            if not _backend_batch:
                continue
            items = list(_backend_batch)
            _backend_batch.clear()
        try:
            body = json.dumps({"items": items}, ensure_ascii=False).encode("utf-8")
            req = _req.Request(
                f"{_backend_url}/api/internal/bridge-push",
                data=body,
                headers={"Content-Type": "application/json", "X-Bridge-Token": _bridge_token},
                method="POST",
            )
            with _req.urlopen(req, timeout=3) as resp:
                _backend_last_flush = time.time()
        except _err.URLError as e:
            # backend 죽었거나 미가동 — silent (ws broadcast 는 계속 동작)
            pass
        except Exception:
            pass

# worker thread 시작 (모듈 import 시 1회)
threading.Thread(target=_backend_push_worker, daemon=True, name="backend-push").start()


def _ws_broadcast(msg: dict):
    """PyQt 등 다른 스레드에서 호출 안전한 브로드캐스트.

    websockets 라이브러리의 send 는 코루틴이므로 동기 스레드에서 직접 호출하면
    메시지가 전송되지 않는다. 반드시 WS 서버의 asyncio 루프에 스케줄해야 한다.

    v18.2: backend HTTP POST 도 같이 enqueue (WSL backend 가 받아 ws_manager 로 forward)
    """
    # 1) backend batch 큐에 enqueue (별도 worker thread 가 100ms 마다 flush)
    with _backend_lock:
        _backend_batch.append(dict(msg))
        # 너무 커지면 오래된 것 drop (메모리 보호)
        if len(_backend_batch) > 500:
            del _backend_batch[:-300]

    # 2) ws 직접 클라이언트 broadcast
    data = json.dumps(msg, ensure_ascii=False)
    loop = _ws_loop
    if loop is None:
        return
    try:
        import asyncio as _asyncio
    except Exception:
        return

    async def _send_all():
        with _ws_lock:
            clients = list(_ws_clients)
        dead = []
        for ws in clients:
            try:
                await ws.send(data)
            except Exception:
                dead.append(ws)
        if dead:
            with _ws_lock:
                for d in dead:
                    _ws_clients.discard(d)

    try:
        _asyncio.run_coroutine_threadsafe(_send_all(), loop)
    except Exception:
        pass


def run_ws_bridge(port: int = 5001):
    """WebSocket 서버 실행 (websockets 패키지 필요: pip install websockets)"""
    global _ws_loop
    _log(f"[ws] run_ws_bridge 시작 port={port}")
    try:
        import asyncio
        import websockets
        _log("[ws] websockets 모듈 import OK")

        async def handler(websocket, path=None):
            with _ws_lock:
                _ws_clients.add(websocket)
            print(f"  🔌 WS 연결: {websocket.remote_address}")
            
            # Heartbeat 태스크 시작
            async def heartbeat():
                """30초 주기 ping 전송"""
                try:
                    while True:
                        await asyncio.sleep(30)
                        await websocket.send(json.dumps({"type": "ping"}))
                except asyncio.CancelledError:
                    pass
                except Exception:
                    pass
            
            heartbeat_task = asyncio.create_task(heartbeat())
            
            try:
                # 연결 즉시 현재 캐시 스냅샷 전송
                snapshot = {
                    "type": "snapshot",
                    "quotes": _cache["quotes"],
                    "orderbooks": list(_cache["orderbooks"].keys()),
                    "balance": _cache["balance"],
                    "chejan": _cache["chejan"][-10:],  # 최근 10건
                }
                await websocket.send(json.dumps(snapshot, ensure_ascii=False))
                # 클라이언트 메시지 수신 루프 (subscribe 명령 처리)
                async for raw in websocket:
                    try:
                        msg = json.loads(raw)
                        if msg.get("action") == "subscribe" and "code" in msg:
                            code = msg["code"]
                            def _fetch_on_main(_c=code):
                                # 메인 Qt 스레드에서 실행됨 (TR 콜백이 정상 동작하는 유일한 컨텍스트)
                                if kiwoom and connected:
                                    try:
                                        kiwoom.get_quote(_c)
                                    except Exception as ex:
                                        _log(f"  ⚠️ subscribe get_quote({_c}) 실패: {ex}")
                                    if _c in _cache["quotes"]:
                                        _ws_broadcast({"type": "quote", "code": _c, "data": _cache["quotes"][_c]})
                                    try:
                                        kiwoom.get_orderbook(_c)
                                    except Exception as ex:
                                        _log(f"  ⚠️ subscribe get_orderbook({_c}) 실패: {ex}")
                                    # 호가 누락/공백이면 시세 기반 합성
                                    ob = _cache["orderbooks"].get(_c)
                                    if not ob or not ob.get("asks") or not ob.get("bids"):
                                        synth = _synth_orderbook_from_quote(_c)
                                        if synth:
                                            _cache["orderbooks"][_c] = synth
                                            _log(f"  🧪 subscribe 호가 미수신 (모의투자 정상): {_c}")
                                    if _c in _cache["orderbooks"]:
                                        _ws_broadcast({"type": "orderbook", "code": _c, "data": _cache["orderbooks"][_c]})
                                    try:
                                        kiwoom.register_realtime(_c)
                                    except Exception as ex:
                                        _log(f"  ⚠️ subscribe register_realtime({_c}) 실패: {ex}")
                                    _log(f"  📡 subscribe 응답 broadcast: {_c}")
                            submit_main_thread(_fetch_on_main)
                        elif msg.get("action") == "balance":
                            def _fetch_balance_on_main():
                                if kiwoom and connected:
                                    result = kiwoom.get_full_balance()
                                    _ws_broadcast({"type": "balance", "data": result})
                            submit_main_thread(_fetch_balance_on_main)
                        elif msg.get("action") == "ping":
                            try:
                                await websocket.send(json.dumps({"type": "pong"}))
                            except Exception:
                                pass
                    except Exception:
                        pass
            except websockets.exceptions.ConnectionClosed:
                pass
            finally:
                heartbeat_task.cancel()  # Heartbeat 정리
                with _ws_lock:
                    _ws_clients.discard(websocket)
                print(f"  🔌 WS 연결 해제: {websocket.remote_address}")

        async def main_ws():
            async with websockets.serve(handler, "127.0.0.1", port):
                print(f"  🔌 WS Bridge: ws://localhost:{port}")
                await asyncio.Future()  # run forever

        # 루프 객체를 글로벌에 저장해 PyQt 스레드에서 run_coroutine_threadsafe 가능하게 함
        loop = asyncio.new_event_loop()
        _ws_loop = loop
        asyncio.set_event_loop(loop)
        try:
            loop.run_until_complete(main_ws())
        finally:
            loop.close()
            _ws_loop = None

    except ImportError:
        print("  ⚠️  websockets 패키지 미설치. pip install websockets")
    except Exception as e:
        print(f"  ❌ WS 서버 오류: {e}")


def _patch_realtime_broadcast():
    """No-op — WS broadcast is now done directly inside _on_real_data.

    PyQt 시그널 슬롯은 인스턴스 생성 시점에 원본 메서드에 바인딩되기 때문에,
    이전처럼 _on_real_data 참조만 바꿔도 시그널은 옛 메서드를 계속 호출했다.
    그래서 WS 브로드캐스트가 한 번도 호출되지 않는 버그가 있었다.
    이제 _on_real_data 자체가 _ws_broadcast 를 호출하므로 별도 패치가 필요 없다.
    """
    pass


# ──────────────────────────────────────────────────────────────
# S10 — 백엔드 릴레이 outbound 접속 (NAT/방화벽 우회, 2026-07)
#
# 기존 토폴로지(백엔드 → 사용자 PC :5000 인바운드 호출)는 NAT/방화벽 뒤에서
# 도달 불가. 이 클라이언트는 방향을 뒤집어 사용자 PC 가 백엔드 릴레이
# (WS /api/internal/bridge-relay/ws) 에 ★outbound 접속·세션 유지★ 하고,
# 백엔드의 주문/조회 요청(type=request)을 받아 기존 로컬 키움 핸들러로
# 위임한 뒤 응답(type=response, req_id 매칭)을 회신한다.
#
# 기존 로컬 REST :5000 / WS :5001 은 하위호환으로 그대로 유지.
#
# 재연결: 백엔드 S7 ws_reconnect 패턴(지수 백오프 + jitter, 상한 30s)을
# 자체 구현 — 이 파일은 고객 PC 단독 실행 파일이라 백엔드 모듈
# (app.services.ws_reconnect) 을 import 할 수 없다.
#
# 인증: BRIDGE_INTERNAL_TOKEN (백엔드 fail-closed 와 동일 토큰).
# ──────────────────────────────────────────────────────────────
_relay_state = {"connected": False, "last_error": None, "reconnect_count": 0, "url": None}
_main_queue_active = False  # 메인 Qt 스레드 드레이너 가동 여부 (__main__ 에서 True 설정)


def _relay_url() -> str:
    """백엔드 릴레이 WS 주소 — env ALPHA_RELAY_WS 우선, 없으면 ALPHA_BACKEND_URL 파생."""
    explicit = os.environ.get("ALPHA_RELAY_WS", "").strip()
    if explicit:
        return explicit
    base = _backend_url.rstrip("/")
    if base.startswith("https://"):
        base = "wss://" + base[len("https://"):]
    elif base.startswith("http://"):
        base = "ws://" + base[len("http://"):]
    return f"{base}/api/internal/bridge-relay/ws"


def _call_for_relay(fn, timeout: float = 10.0):
    """키움 핸들러 호출을 안전한 스레드로 라우팅.

    - 실제 OCX(KiwoomOCX — dynamicCall 보유)는 스레드 안전하지 않으므로
      메인 Qt 스레드 드레이너(submit_main_thread)로 위임 후 결과 대기.
    - mock shim 등 스레드 안전 핸들러는 직접 호출.
    - 드레이너 미가동(초기화 중) 시 정직한 실패 반환 — 다른 스레드에서
      OCX 를 직접 부르는 위험한 우회는 하지 않는다.
    """
    if not hasattr(kiwoom, "dynamicCall"):
        return fn()
    if not _main_queue_active:
        return {"ok": False, "error": "메인스레드 디스패처 미가동 — 브릿지 초기화 중"}
    result = {}
    done = threading.Event()

    def _wrapper():
        try:
            result["value"] = fn()
        except Exception as e:
            result["error"] = f"{type(e).__name__}: {e}"
        finally:
            done.set()

    submit_main_thread(_wrapper)
    if not done.wait(timeout):
        return {"ok": False, "error": f"메인스레드 처리 {timeout:.0f}s 초과"}
    if "error" in result:
        return {"ok": False, "error": result["error"]}
    return result.get("value")


def _relay_dispatch(op: str, params: dict) -> dict:
    """백엔드 릴레이 요청(op/params) → 기존 로컬 키움 핸들러 위임.

    REST 핸들러(class H)와 동일한 검증/의미 — 새 매매 경로가 아니라
    같은 핸들러의 전송로만 outbound 로 바뀐 것.
    """
    p = params or {}
    if op in ("health", "status"):
        return {"ok": True, "connected": connected, "account_no": account_no,
                "accounts": accounts, "market_closed": market_closed}
    if not connected or kiwoom is None:
        return {"ok": False, "error": "not connected"}

    code = str(p.get("code") or "").strip()

    if op == "quote":
        return _call_for_relay(lambda: kiwoom.get_quote(code))
    if op == "orderbook":
        return _call_for_relay(lambda: kiwoom.get_orderbook(code))
    if op == "balance":
        if p.get("refresh"):
            return _call_for_relay(lambda: kiwoom.get_full_balance())
        bal = dict(_cache.get("balance") or {})
        bal["ok"] = True
        bal["account_no"] = account_no
        return bal
    if op == "deposit":
        if p.get("refresh"):
            return _call_for_relay(lambda: kiwoom.get_deposit())
        _dep = _cache.get("balance", {}).get("deposit")
        return {"ok": _dep is not None, "deposit": _dep,
                **({"deposit_field": DEPOSIT_FIELD_ORDERABLE} if _dep is not None else {"error": "no data"})}
    if op == "executions":
        if p.get("refresh"):
            return _call_for_relay(lambda: kiwoom.get_executions())
        return {"ok": True, "executions": _cache.get("executions", []),
                "has_more": _cache.get("executions_more")}
    if op == "chejan":
        return {"ok": True, "chejan": _cache.get("chejan", [])}
    if op == "chart":
        count = int(p.get("count") or 60)
        return _call_for_relay(lambda: kiwoom.get_daily_chart(code, count), timeout=15.0)
    if op == "realtime.register":
        def _reg():
            kiwoom.get_quote(code)
            kiwoom.get_orderbook(code)
            kiwoom.register_realtime(code)
            return {"ok": True, "code": code}
        return _call_for_relay(_reg)

    if op in ("order.buy", "order.sell"):
        if not code or not p.get("qty"):
            return {"ok": False, "error": "code, qty 필수"}
        qty = int(p["qty"])
        price = int(p.get("price") or 0)
        order_type = str(p.get("order_type") or "00")
        if qty <= 0:
            return {"ok": False, "error": "qty must be > 0"}
        if order_type == "00" and price <= 0:
            return {"ok": False, "error": "지정가 주문은 price 필수"}
        if op == "order.buy":
            return _call_for_relay(lambda: kiwoom.order_buy(code, qty, price, order_type))
        return _call_for_relay(lambda: kiwoom.order_sell(code, qty, price, order_type))

    if op == "order.modify":
        if not p.get("orig_order_no") or not code or not p.get("qty"):
            return {"ok": False, "error": "orig_order_no, code, qty 필수"}
        return _call_for_relay(lambda: kiwoom.order_modify(
            str(p["orig_order_no"]).strip(), code, int(p["qty"]),
            int(p.get("price") or 0), str(p.get("order_type") or "00")))

    if op == "order.cancel":
        if not p.get("orig_order_no") or not code or not p.get("qty"):
            return {"ok": False, "error": "orig_order_no, code, qty 필수"}
        return _call_for_relay(lambda: kiwoom.order_cancel(
            str(p["orig_order_no"]).strip(), code, int(p["qty"])))

    return {"ok": False, "error": f"unknown op: {op}"}


def run_relay_client(relay_url_override: str = ""):
    """outbound 접속 루프 — connect → register → 요청 처리 → 끊김 시 백오프 재접속.

    daemon thread 로 실행 (threading.Thread(target=run_relay_client)).
    """
    try:
        import asyncio as _aio
        import random as _rnd
        import websockets as _wslib
    except ImportError:
        _log("[relay] websockets 미설치 — outbound relay 비활성 (pip install websockets)")
        return

    token = (_bridge_token or "").strip()
    if not token:
        # 백엔드 fail-closed 와 짝 — 토큰 없이 접속 시도해봐야 거부됨
        _log("[relay] BRIDGE_INTERNAL_TOKEN 미설정 — outbound relay 비활성")
        return

    url = (relay_url_override or "").strip() or _relay_url()
    _relay_state["url"] = url
    _log(f"[relay] outbound relay 시작 → {url}")

    _BACKOFF_STEPS = [1, 2, 4, 8, 16, 30]  # S7 지수 백오프 패턴 (상한 30s)

    async def _session(ws):
        bridge_id = os.environ.get("ALPHA_BRIDGE_ID", "").strip() \
            or (account_no or "bridge-default")
        await ws.send(json.dumps({
            "type": "register", "token": token, "bridge_id": bridge_id,
            "connected": connected, "account_no": account_no,
            "accounts": accounts, "version": "bridge-v3.1-s10",
        }, ensure_ascii=False))
        ack = json.loads(await _aio.wait_for(ws.recv(), timeout=10))
        if not (ack.get("type") == "registered" and ack.get("ok")):
            raise ConnectionError(f"register 거부: {ack}")
        _relay_state["connected"] = True
        _relay_state["last_error"] = None
        _log(f"[relay] ✅ 백엔드 릴레이 세션 등록 (bridge_id={bridge_id})")

        loop = _aio.get_running_loop()

        async def _status_pusher():
            # OCX 로그인 상태 변화(늦은 로그인 등)를 주기 보고
            while True:
                await _aio.sleep(15)
                await ws.send(json.dumps({
                    "type": "status", "connected": connected,
                    "account_no": account_no, "accounts": accounts,
                }, ensure_ascii=False))

        status_task = _aio.create_task(_status_pusher())
        try:
            async for raw in ws:
                try:
                    msg = json.loads(raw)
                except Exception:
                    continue
                mtype = msg.get("type")
                if mtype == "request":
                    req_id = msg.get("req_id")
                    op = str(msg.get("op") or "")
                    prm = msg.get("params") or {}

                    def _work(_op=op, _prm=prm):
                        try:
                            data = _relay_dispatch(_op, _prm)
                            return data if isinstance(data, dict) else \
                                {"ok": False, "error": "핸들러 응답 형식 오류"}
                        except Exception as e:
                            return {"ok": False, "error": f"{type(e).__name__}: {e}"}

                    # 블로킹 TR/주문 처리는 executor 로 — 수신 루프 비블로킹 유지
                    data = await loop.run_in_executor(None, _work)
                    await ws.send(json.dumps(
                        {"type": "response", "req_id": req_id, "data": data},
                        ensure_ascii=False))
                elif mtype == "ping":
                    await ws.send(json.dumps({"type": "pong"}))
                # registered/pong 등은 무시
        finally:
            status_task.cancel()

    async def _run_forever():
        consecutive_failures = 0
        while True:
            reason = "closed"
            try:
                async with _wslib.connect(url, ping_interval=20, ping_timeout=10) as ws:
                    await _session(ws)
                consecutive_failures = 0  # 정상 세션 후 끊김 → 백오프 처음부터
            except Exception as e:
                reason = f"{type(e).__name__}: {e}"
            _relay_state["connected"] = False
            _relay_state["last_error"] = reason
            _relay_state["reconnect_count"] += 1
            consecutive_failures += 1
            base = _BACKOFF_STEPS[min(consecutive_failures - 1, len(_BACKOFF_STEPS) - 1)]
            delay = base * _rnd.uniform(0.7, 1.3)  # jitter ±30% (S7 동일)
            _log(f"[relay] 연결 종료({reason}) — {delay:.1f}s 후 재접속")
            await _aio.sleep(delay)

    loop = _aio.new_event_loop()
    _aio.set_event_loop(loop)
    try:
        loop.run_until_complete(_run_forever())
    finally:
        loop.close()


# ──────────────────────────────────────────────────────────────
# Mock 모드 — 키움 OpenAPI+ 없이 가짜 데이터를 송출 (시각적 검증용)
# ──────────────────────────────────────────────────────────────

def _run_mock_pump(code: str = "005930", interval_sec: float = 1.0):
    """가짜 시세/호가를 주기적으로 broadcast.

    EXE 가 ws://localhost:5001 에 연결하면 _on_real_data 와 동일한
    포맷의 quote/orderbook 메시지가 1초마다 push 된다.
    """
    import random
    global connected, account_no
    base_price = 72000

    # mock 도 "연결됨" 으로 표시되도록 — 프론트가 connected 여부로 화면 분기
    connected = True
    if not account_no:
        account_no = "MOCK-ACCOUNT"

    # 캐시 초기화
    _cache["quotes"][code] = {
        "name": "삼성전자(MOCK)", "price": base_price, "change": 0,
        "changeRate": 0.0, "open": base_price, "high": base_price,
        "low": base_price, "base": base_price, "volume": 0,
        "per": 0, "pbr": 0, "marketCap": 0,
    }

    # ws 연결 클라이언트들에게 mock 연결 알림
    _ws_broadcast({"type": "connection", "status": "connected", "mode": "mock", "code": code})

    _log(f"[mock] start — {code} interval={interval_sec}s")

    while True:
        time.sleep(interval_sec)
        # 가격을 ±0.5% 랜덤 워크
        delta_pct = random.uniform(-0.5, 0.5)
        last = _cache["quotes"][code]["price"]
        new_price = max(1, int(last * (1 + delta_pct / 100)))
        change = new_price - base_price
        change_rate = (change / base_price) * 100
        volume = _cache["quotes"][code]["volume"] + random.randint(100, 5000)

        _cache["quotes"][code].update({
            "price": new_price, "change": change,
            "changeRate": round(change_rate, 2), "volume": volume,
            "high": max(_cache["quotes"][code]["high"], new_price),
            "low": min(_cache["quotes"][code]["low"], new_price),
        })
        _ws_broadcast({"type": "quote", "code": code, "data": _cache["quotes"][code]})

        # 호가 10단계 — 현재가 기준 ±10틱 (틱당 100원 가정)
        asks, bids = [], []
        for i in range(1, 11):
            asks.append({"price": new_price + i * 100, "volume": random.randint(10, 1000)})
            bids.append({"price": new_price - i * 100, "volume": random.randint(10, 1000)})
        _cache["orderbooks"][code] = {
            "ok": True, "asks": asks, "bids": bids,
            "currentPrice": new_price,
        }
        _ws_broadcast({"type": "orderbook", "code": code, "data": _cache["orderbooks"][code]})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Alpha System Kiwoom Bridge v3")
    parser.add_argument("--ws",      action="store_true", help="WebSocket 모드 활성화 (ws://localhost:5001)")
    parser.add_argument("--ws-port", type=int, default=5001, help="WebSocket 포트 (기본 5001)")
    parser.add_argument("--account", type=str, default="", help="사용할 계좌번호 (기본: 모의투자 계좌 자동선택)")
    parser.add_argument("--no-relay", action="store_true", help="백엔드 릴레이 outbound 접속 비활성 (기본: 토큰 설정 시 자동 접속)")
    parser.add_argument("--relay-url", type=str, default="", help="백엔드 릴레이 WS 주소 override (기본: ALPHA_BACKEND_URL 파생)")
    parser.add_argument("--mock",    action="store_true", help="키움 없이 가짜 데이터를 송출 (UI 검증용)")
    parser.add_argument("--mock-code", type=str, default="005930", help="--mock 시 사용할 종목코드")
    parser.add_argument("--mock-interval", type=float, default=1.0, help="--mock 데이터 push 간격(초)")
    args = parser.parse_args()

    if args.account:
        PREFERRED_ACCOUNT = args.account

    print("\n  ═══════════════════════════════════")
    print("   α Alpha System Bridge v3")
    print("   Kiwoom Real-time Data + Trading")
    if args.ws:
        print(f"   WebSocket: ws://localhost:{args.ws_port}")
    print("  ═══════════════════════════════════\n")

    threading.Thread(target=start_http, daemon=True).start()

    if args.ws:
        threading.Thread(target=run_ws_bridge, args=(args.ws_port,), daemon=True).start()

    # S10 — 백엔드 릴레이 outbound 접속 (NAT/방화벽 우회). 토큰 미설정 시
    # run_relay_client 내부에서 스스로 비활성(로그만 남김) — 기존 동작 무변.
    if not args.no_relay:
        threading.Thread(target=run_relay_client, args=(args.relay_url,),
                         daemon=True, name="relay-outbound").start()

    # ── MOCK 모드 ─────────────────────────────────────────────
    if args.mock:
        # WS 서버가 뜰 때까지 잠시 대기
        time.sleep(1.0)

        # HTTP handler 의 kiwoom.xxx() 호출이 cache 로 응답하도록 dummy shim
        class _MockKiwoomShim:
            def get_quote(self, code):
                return _cache["quotes"].get(code, {"ok": False, "error": "no data"})
            def get_orderbook(self, code):
                ob = _cache["orderbooks"].get(code)
                if ob: return ob
                synth = _synth_orderbook_from_quote(code)
                return synth or {"ok": False, "error": "no data"}
            def get_daily_chart(self, code, count=60):
                ch = _cache.get("chart", {}).get(code)
                if ch:
                    result = dict(ch); result.pop("_ts", None); return result
                # mock 일봉 30일 생성
                import random as _rnd
                q = _cache["quotes"].get(code, {"price": 70000})
                base = q.get("price", 70000)
                candles = []
                p = base
                for i in range(min(count, 60)):
                    open_p = p; high_p = int(p * (1 + _rnd.uniform(0, 0.02)))
                    low_p = int(p * (1 - _rnd.uniform(0, 0.02)))
                    close_p = int(_rnd.uniform(low_p, high_p))
                    candles.append({"date": f"2026-05-{(i%30)+1:02d}", "open": open_p,
                                    "high": high_p, "low": low_p, "close": close_p,
                                    "volume": _rnd.randint(1000000, 5000000)})
                    p = close_p
                return {"ok": True, "code": code, "count": len(candles), "candles": candles}
            def get_full_balance(self):
                return {"ok": True, "account_no": account_no, "deposit": 10_000_000,
                        "total_buy": 0, "total_eval": 0, "total_profit": 0,
                        "total_profit_rate": 0.0, "holdings": []}
            def get_deposit(self):
                return {"ok": True, "deposit": 10_000_000}
            def get_executions(self):
                return {"ok": True, "executions": [], "has_more": False}
            def get_chejan_history(self):
                return {"ok": True, "chejan": _cache.get("chejan", [])}
            def register_realtime(self, code):
                _log(f"[mock] register_realtime({code}) — no-op (mock pump 이 단일 종목만 push)")
            def unregister_realtime(self, code):
                _log(f"[mock] unregister_realtime({code}) — no-op")
            def order_buy(self, *a, **k):  return {"ok": False, "error": "mock — no real order"}
            def order_sell(self, *a, **k): return {"ok": False, "error": "mock — no real order"}
            def order_modify(self, *a, **k): return {"ok": False, "error": "mock — no real order"}
            def order_cancel(self, *a, **k): return {"ok": False, "error": "mock — no real order"}

        # module top-level scope 이라 global 키워드 불필요
        kiwoom = _MockKiwoomShim()

        try:
            _run_mock_pump(args.mock_code, args.mock_interval)
        except KeyboardInterrupt:
            print("\n  🛑 mock 종료")
        sys.exit(0)

    kiwoom = KiwoomOCX()
    print("  Opening Kiwoom login window...\n")
    kiwoom.login()

    # 메인 스레드 디스패처 타이머 (정의만, 시작은 초기 로드 후)
    # 키움 OCX 의 _tr_request 는 rqname 기반 QEventLoop 를 사용해 nested TR 호출 시 충돌함.
    # 따라서 초기 로드가 끝난 뒤에 드레이너를 가동시킨다.
    def _drain_main_queue():
        try:
            while True:
                fn = _main_thread_queue.get_nowait()
                try:
                    fn()
                except Exception as ex:
                    _log(f"[main-queue] error: {ex}")
        except queue.Empty:
            pass
        QTimer.singleShot(100, _drain_main_queue)

    if connected:
        if args.ws:
            _patch_realtime_broadcast()

        # 초기 데이터 로드 — 기본 워치리스트 전체
        print("\n  Loading initial data...")
        WATCH_CODES = ["005930", "000660", "035720"]
        for _code in WATCH_CODES:
            # 시세
            try:
                kiwoom.get_quote(_code)
            except Exception as e:
                _log(f"  ⚠️ {_code} get_quote 실패: {e}")
            # 시세 broadcast
            if _code in _cache["quotes"]:
                _ws_broadcast({"type": "quote", "code": _code, "data": _cache["quotes"][_code]})
            time.sleep(0.25)
            # 호가 — 장 마감이면 hang/empty. 짧은 시도 후 synth fallback
            try:
                kiwoom.get_orderbook(_code)
            except Exception as e:
                _log(f"  ⚠️ {_code} get_orderbook 실패: {e}")
            ob = _cache["orderbooks"].get(_code)
            if not ob or not ob.get("asks") or not ob.get("bids"):
                synth = _synth_orderbook_from_quote(_code)
                if synth:
                    _cache["orderbooks"][_code] = synth
                    _log(f"  🧪 {_code} 호가 미수신 (모의투자 정상)")
            if _code in _cache["orderbooks"]:
                _ws_broadcast({"type": "orderbook", "code": _code, "data": _cache["orderbooks"][_code]})
            time.sleep(0.25)
            # 실시간 등록 (장 마감이라도 무해)
            try:
                kiwoom.register_realtime(_code)
            except Exception as e:
                _log(f"  ⚠️ {_code} register_realtime 실패: {e}")
            _log(f"  📡 초기 로드 완료: {_code}")
        try:
            time.sleep(0.3)
            kiwoom.get_full_balance()
        except Exception as e:
            print(f"  ⚠️ 잔고 조회 실패: {e}")
        try:
            time.sleep(0.3)
            kiwoom.get_executions()
        except Exception as e:
            print(f"  ⚠️ 체결 조회 실패: {e}")

        # 초기 데이터 로드 종료 — 이제 워커 스레드 → 메인 스레드 디스패처 가동
        QTimer.singleShot(100, _drain_main_queue)
        _main_queue_active = True  # S10: 릴레이 dispatch 가 메인스레드 위임 가능
        _log("  🔄 메인 스레드 큐 드레이너 가동")

        # 1초 틱 heartbeat — 등록된 종목들의 시세+호가 캐시를 매초 broadcast
        # 장 마감이라도 UI 가 죽어보이지 않게 함. 장중에는 _on_real_data 가 더 빨리 push 하므로 중복은 무해.
        _registered_codes_for_tick = set()
        for _c in WATCH_CODES:
            _registered_codes_for_tick.add(_c)

        def _heartbeat_tick():
            try:
                # WS subscribe 로 추가된 코드도 캐시에 들어있을 가능성 있음 → 캐시 키 전체 사용
                for code in list(_cache["quotes"].keys()):
                    _registered_codes_for_tick.add(code)
                for code in _registered_codes_for_tick:
                    if code in _cache["quotes"]:
                        _ws_broadcast({"type": "quote", "code": code, "data": _cache["quotes"][code]})
                    if code in _cache["orderbooks"]:
                        _ws_broadcast({"type": "orderbook", "code": code, "data": _cache["orderbooks"][code]})
            except Exception as ex:
                _log(f"[heartbeat] error: {ex}")
            QTimer.singleShot(1000, _heartbeat_tick)
        QTimer.singleShot(1000, _heartbeat_tick)
        _log("  ⏱️  1초 틱 heartbeat 가동")

        # 백엔드 잔고 refresh — 사용자 요청 시에만 (?refresh=1) TR 호출.
        # 자동 주기 refresh 는 Kiwoom 핸들 손실 사례가 있어 비활성화.
        # 실시간 체결/잔고 변동은 OnReceiveChejanData 가 담당하므로 주기 TR 불필요.
        _log("  💡 잔고 refresh: on-demand (사용자가 ?refresh=1 또는 30초+ 간격으로 요청 시에만 TR)")

        print("\n  ✅ Ready! Do not close this window.\n")
        print("  ─────────────────────────────────")
        print(f"  Account:  {account_no}")
        print(f"  Accounts: {accounts}")
        print(f"  Bridge:   http://localhost:5000")
        if args.ws:
            print(f"  WS:       ws://localhost:{args.ws_port}")
        print("  ─────────────────────────────────")
        print("\n  API Endpoints:")
        print("    GET  /health              - 연결 상태")
        print("    GET  /quote?code=005930   - 시세 조회")
        print("    GET  /orderbook?code=     - 호가 조회")
        print("    GET  /balance             - 잔고 조회 (보유종목 포함)")
        print("    GET  /deposit             - 예수금 조회")
        print("    GET  /executions          - 당일 체결 내역")
        print("    GET  /chejan              - 실시간 체결 알림 히스토리")
        print("    POST /order/buy           - 매수 주문")
        print("    POST /order/sell          - 매도 주문")
        print("    POST /order/modify        - 주문 정정")
        print("    POST /order/cancel        - 주문 취소")
        print("  ─────────────────────────────────\n")
        # app.exec_() 가 OCX 핸들 에러 등으로 비정상 종료되어도 exit 0 으로 — main.cjs 재시작 루프 방지
        try:
            ret = app.exec_()
        except Exception as ex:
            _log(f"[bridge] app.exec_() 예외: {ex}")
            ret = 0
        sys.exit(0 if ret in (0, None) else 0)  # 항상 0 (재시작 루프 방지)
    else:
        # 로그인 실패 — bridge 가 main.cjs 에 의해 무한 재시작되는 것 방지.
        # exit code 0 으로 종료하면 main.cjs 의 if (code !== 0) 분기에서 재시작 안 함.
        _log("\n[login] ❌ 로그인 실패 — Kiwoom OCX 상태 확인 필요 (영웅문 HTS 한 번 직접 로그인 후 재시도)")
        sys.exit(0)
