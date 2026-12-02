"""한국투자증권 API 어댑터 (OpenAPI)
문서: https://apiportal.koreainvestment.com/
"""
import httpx
import os
import time
from typing import Optional
from .broker_base import BrokerAdapter, OrderResult, AccountBalance, StockQuote
# ★이 앱이 이미 가진 ⟪인증 거절⟫ 예외 한 벌★ `app/brokers/base.py:40`.
#   `upstream_error_text.upstream_error_kind` 가 ⟪클래스 이름⟫ 으로 `auth` 를
#   가르므로(`_AUTH_MARKS` 에 `"auth"`), 이 클래스로 올린 거절만이 계좌 목록의
#   ⚠ 한 줄(`get_runtime_auth_note`)에 닿는다. 새 예외를 짓지 않는다.
#   (그 모듈은 stdlib 만 임포트한다 — 순환 임포트 0건.)
from app.brokers.base import BrokerAuthError

BASE_URL = "https://openapi.koreainvestment.com:9443"
MOCK_URL = "https://openapivts.koreainvestment.com:29443"  # 모의투자

# ── KIS 게이트웨이 에러코드(msg_cd) 명시 매칭 ─────────────────────────────────
# 근거: 09_TRADING_STABILITY_RESEARCH.md §5 [확인 3-0] — KIS 공식 저장소
# (koreainvestment/open-trading-api)가 EGW00201(초당 거래건수 초과)을 문서화.
# 모의투자는 실전보다 제한이 낮다(실측: 모의 ≈2~3/초, 실전 20/초 여유).
KIS_RATE_LIMIT_CODES = {"EGW00201"}   # 초당 거래건수 초과 → 백오프 후 재시도
KIS_TOKEN_ERROR_CODES = {"EGW00121"}  # 유효하지 않은 token → 재발급 후 재시도
#   (다른 토큰류 코드는 실측에서 발견 시 여기에 추가 — 추측으로 넣지 않는다)

# 폴백 텍스트 매칭 — msg_cd 가 없거나 게이트웨이 버전에 따라 코드가 다를 때 대비.
# 문구 변경에 취약하므로 코드 매칭이 항상 우선이다.
_RATE_LIMIT_TEXT = "초당 거래건수"


class HantuBroker(BrokerAdapter):
    """한국투자증권 OpenAPI 어댑터.

    토큰 수명: 24시간 (KIS 정책). expires_at 추적 + ensure_token() 으로 자동 재발급.
    """

    def __init__(self, is_mock: bool = True):
        self.is_mock = is_mock
        self.base = MOCK_URL if is_mock else BASE_URL
        self.token = ""
        self.token_issued_at: float = 0.0
        self.token_expires_at: float = 0.0
        self.app_key = ""
        self.app_secret = ""
        self.account_no = ""
        self.client = httpx.AsyncClient(timeout=10)

    async def connect(self, app_key: str, app_secret: str, account_no: str) -> bool:
        self.app_key = app_key
        self.app_secret = app_secret
        self.account_no = account_no
        # 이미 유효한(만료 10분 이상 남은) 토큰이 있으면 재발급 생략 — KIS 토큰 발급
        # rate-limit(1분 내 재발급 거부) 회피. 레지스트리가 connect 한 뒤 호출측이 다시
        # connect 하는 이중 연결에서 False 로 떨어지던 문제 방지.
        if self.token and (self.token_expires_at - time.time()) > 600:
            return True
        return await self._issue_token()

    async def _issue_token(self) -> bool:
        """OAuth2 토큰 발급 + expires_at 갱신."""
        res = await self.client.post(f"{self.base}/oauth2/tokenP", json={
            "grant_type": "client_credentials",
            "appkey": self.app_key,
            "appsecret": self.app_secret,
        })
        if res.status_code != 200:
            return False
        body = res.json()
        self.token = body.get("access_token", "")
        # KIS 응답의 'expires_in' (초) 또는 expired_at 사용. 기본 24시간.
        expires_in = int(body.get("expires_in") or 86400)
        self.token_issued_at = time.time()
        self.token_expires_at = self.token_issued_at + expires_in
        return bool(self.token)

    async def ensure_token(self, *, refresh_threshold: int = 600) -> bool:
        """만료 임박 시 자동 재발급. refresh_threshold 초 이내면 재발급."""
        if not self.token:
            return await self._issue_token()
        if time.time() + refresh_threshold >= self.token_expires_at:
            return await self._issue_token()
        return True

    def token_status(self) -> dict:
        """토큰 상태 정보 — 어드민 모니터링용."""
        now = time.time()
        remaining = max(0, self.token_expires_at - now) if self.token_expires_at else 0
        return {
            "has_token": bool(self.token),
            "issued_at": self.token_issued_at,
            "expires_at": self.token_expires_at,
            "expires_in_seconds": int(remaining),
            "expires_in_hours": round(remaining / 3600, 2),
            "is_expired": remaining <= 0,
            "needs_refresh": remaining < 600,
        }

    def is_connected(self) -> bool:
        """오버라이드 — 토큰 보유 + 미만료."""
        if not self.token:
            return False
        return time.time() < self.token_expires_at

    async def disconnect(self) -> None:
        await self.client.aclose()

    def _headers(self, tr_id: str) -> dict:
        return {
            "authorization": f"Bearer {self.token}",
            "appkey": self.app_key,
            "appsecret": self.app_secret,
            "tr_id": tr_id,
            "custtype": "P",  # 개인 — 주문 TR 이 요구
            "Content-Type": "application/json; charset=utf-8",
        }

    async def _order_headers(self, tr_id: str, body: dict) -> dict:
        """주문 POST 전용 헤더 — 본문 무결성 hashkey 포함(KIS 주문 규격).

        시세(GET)엔 불필요하나 주문(order-cash/credit/rvsecncl)은 hashkey 를 요구한다.
        누락 시 게이트웨이가 응답 없이 연결을 끊는다(httpx RemoteProtocolError:
        'Server disconnected'). 2026-07 실주문 테스트에서 발견·수정.
        """
        h = self._headers(tr_id)
        try:
            r = await self.client.post(
                f"{self.base}/uapi/hashkey",
                headers={
                    "appkey": self.app_key,
                    "appsecret": self.app_secret,
                    "Content-Type": "application/json; charset=utf-8",
                },
                json=body,
            )
            hk = r.json().get("HASH", "")
            if hk:
                h["hashkey"] = hk
        except Exception:
            pass  # hashkey 실패해도 주문은 시도
        return h

    @staticmethod
    def _is_rate_limited(data: dict) -> bool:
        """KIS rate-limit 거절 판정 — msg_cd 코드 매칭 우선, 텍스트 매칭은 폴백."""
        if str(data.get("msg_cd", "")).strip() in KIS_RATE_LIMIT_CODES:
            return True
        return _RATE_LIMIT_TEXT in str(data.get("msg1", ""))

    @staticmethod
    def _is_token_error(data: dict) -> bool:
        """KIS 토큰류 거절 판정 — 재발급 후 재시도 대상."""
        return str(data.get("msg_cd", "")).strip() in KIS_TOKEN_ERROR_CODES

    def _balance_failure(self, data: dict, *, after_fresh_token: bool = False) -> Exception:
        """잔고 조회 거절 → 올릴 예외. **고객이 읽는 문구는 종전과 한 글자도 같다.**

        ★왜 갈래를 가르는가(2026-10-14 · 소스로 셌다 · 추측 0건)★
        [시작] 때는 통한 KIS 계좌의 앱키가 **도는 중에** 폐기·변경되거나 IP 허용
        목록이 바뀌면, 고객이 그것을 읽는 자리가 ★0곳★ 이었다 — 주기로 다시 묻는
        자리(`instance_sync_engine._sync_one`)는 `upstream_error_kind(exc) == "auth"`
        인 회에만 계좌 목록의 ⚠ 한 줄을 세우는데, 이 어댑터는 **모든** 거절을
        `RuntimeError` 로 올려 그 잣대가 언제나 `unknown` 이었다. 그래서 목록은 그
        계좌를 멀쩡한 계좌와 한 픽셀도 다르지 않게 그렸고, 고객은 주문이 전부
        거절될 때까지 그것을 몰랐다.

        ★`auth` 로 올리는 회는 ⟪하나⟫ 다 — 넓히지 않는다(§178)★
        **갓 발급받은 토큰**을 KIS 가 **그 자리에서 다시 토큰류로 거절한** 회뿐이다.
        판정 둘은 전부 이 파일이 이미 가진 것이다 ::
          · `_is_token_error(data)` — `msg_cd ∈ KIS_TOKEN_ERROR_CODES`
            (`{"EGW00121"}` 「유효하지 않은 token」). ★새 코드를 추측으로 더하지
            않았다★ 이 저장소가 실측으로 적어 둔 토큰류 코드는 그 하나다.
          · `after_fresh_token` — 바로 위에서 `_issue_token()` 이 **성공**했다
            (= KIS 가 이 앱키·시크릿으로 방금 토큰을 내줬다).
        KIS 가 자기가 1초 전에 내준 토큰을 거절한다면 남는 설명은 ⟪이 자격증명으로는
        이 조회를 할 수 없다⟫ 뿐이다(IP 허용 목록·계좌 권한·키 폐기). 그래서 이
        회에만 「키·시크릿·IP 허용 목록을 확인해 주세요」 가 참이 된다.

        ★나머지는 전부 종전과 한 바이트도 같다(§178)★ 낡은 토큰을 보내 거절당한
        회(재발급으로 풀린다) · 재발급 자체가 실패한 회(KIS 500·네트워크일 수
        있다 — `_issue_token` 은 그것을 가리지 않고 `False` 하나로 돌려준다) ·
        rate-limit · 파라미터 오류 · `rt_cd` 가 없는 응답. 가릴 근거가 없는 것을
        「키를 확인하세요」 로 말하면 멀쩡한 계좌에 ★없는 병★ 을 적는다.
        """
        msg = (
            f"KIS 잔고 조회 실패 — {data.get('msg1') or '사유 미상'} "
            f"(rt_cd={data.get('rt_cd') if 'rt_cd' in data else '응답에 없음'})"
        )
        if after_fresh_token and self._is_token_error(data):
            return BrokerAuthError(msg)
        return RuntimeError(msg)

    @staticmethod
    def _retry_backoff(attempt: int) -> float:
        """지수 백오프 + jitter (초). attempt=0 → 0.5~0.8, 1 → 1.0~1.3, 상한 5초.

        모의투자 초당 ≈2~3건 제한(실전 20/초 실측)을 넘기기 충분한 간격이면서
        thundering-herd 를 피하려 jitter 를 더한다.
        """
        import random
        return min(0.5 * (2 ** attempt), 5.0) + random.uniform(0.0, 0.3)

    async def _send_order(self, path: str, tr_id: str, body: dict) -> dict:
        """주문 POST 공통 — hashkey 헤더 + 재시도(최대 3회, 지수 백오프+jitter).

        재시도 대상(그 외 거절은 즉시 실패 반환 — 재시도 없음):
        - rate-limit: msg_cd==EGW00201 (폴백: msg1 텍스트 '초당 거래건수').
          모의투자는 초당 거래건수가 매우 낮아(≈2~3/초) 엔진이 quote+hashkey+order 를
          연속 호출하면 주문이 반려된다. (실계좌는 20/초 여유 — 방어적으로 동일 적용.)
          rate-limit 거절은 KIS 가 주문을 '반려'한 것이 확실하므로 재전송이 안전하다.
        - 토큰류(msg_cd==EGW00121): 토큰 재발급 후 재시도. 토큰 거절 역시 주문이
          접수되지 않았음이 확실한 경우라 재전송이 안전하다.

        ★ disconnect(httpx.RemoteProtocolError)는 재전송하지 않는다 ★
        POST 후 응답 없이 연결이 끊기면 KIS 가 주문을 이미 접수했을 수도 있다(결과
        불명). KIS 는 클라이언트 주문ID(브로커측 멱등키)가 없어 재전송=신규주문이라
        이중주문 위험 — msg_cd=DISCONNECTED 로 식별 가능하게 즉시 실패 반환하고,
        접수 여부 확정은 상위 대사(reconciliation, 스프린트 S3)가 체결/미체결 조회로
        수행한다. (2026-07-09 어드버서리얼 리뷰에서 맹목 재전송의 이중주문 위험 지적.)
        반환: KIS 응답 dict(rt_cd/msg1/output).
        """
        import asyncio
        data: dict = {"rt_cd": "1", "msg1": "주문 실패"}
        for attempt in range(3):
            try:
                r = await self.client.post(
                    f"{self.base}{path}",
                    headers=await self._order_headers(tr_id, body),
                    json=body,
                )
                data = r.json()
            except httpx.RemoteProtocolError:
                # 접수 여부 불명 — 재전송 금지(이중주문 위험). 상위에서 대사 필요.
                return {"rt_cd": "1", "msg_cd": "DISCONNECTED",
                        "msg1": "server disconnected — 주문 접수 여부 불명(재전송 안 함, 대사 필요)"}
            except (httpx.ReadTimeout, httpx.WriteTimeout, httpx.ReadError, httpx.WriteError) as _net:
                # ★(2026-10-28) 읽기·쓰기 타임아웃도 «불명»이다★ 요청은 KIS 에 닿았을 수
                #   있다(10초 안에 응답만 못 받은 것). 종전엔 예외로 올라가 엔진이 `failed`
                #   로 적고 다음 주기에 **같은 주문을 또 냈다**. 연결 자체가 안 된
                #   ConnectTimeout/ConnectError 는 안 보내진 것이 확실하므로 그대로 올린다.
                return {"rt_cd": "1", "msg_cd": "DISCONNECTED",
                        "msg1": (f"{type(_net).__name__} — 주문 접수 여부 불명"
                                 "(재전송 안 함, 대사 필요)")}
            if data.get("rt_cd") == "0":
                return data
            if self._is_token_error(data):
                # 토큰 무효 — 재발급 후 재시도(_headers 가 self.token 을 다시 읽음).
                # 재발급 자체의 네트워크 예외는 삼키고 백오프 후 재시도, 상한 도달 시
                # 정직하게 실패 반환.
                try:
                    await self._issue_token()
                except Exception:
                    pass
            elif not self._is_rate_limited(data):
                return data  # 일반 거절(잔고부족 등) — 재시도해도 결과 동일, 즉시 실패
            if attempt < 2:
                await asyncio.sleep(self._retry_backoff(attempt))
        return data

    async def _get_inquiry(self, path: str, tr_id: str, params: dict) -> dict:
        """조회 GET 공통 — rate-limit(EGW00201) 수신 시 백오프 후 재시도(최대 3회).

        ★주문과 달리 조회는 재전송이 안전하다★ 읽기 전용이라 부작용이 없고,
        `_send_order` 가 이중주문 때문에 피하는 '접수 여부 불명' 문제가 없다.
        그래서 여기서는 disconnect 재전송 금지 규칙이 필요 없다 — 다만 이 메서드는
        네트워크 예외를 삼키지 않고 그대로 올린다(종전 동작 그대로).

        판정·간격은 주문 경로와 **같은 한 벌**을 쓴다(`_is_rate_limited`·
        `_retry_backoff`) — 새 규칙 0개. rate-limit 이 아닌 거절(파라미터 오류 등)은
        재시도해도 답이 같으므로 첫 응답을 그대로 돌려준다.

        ★왜 필요한가(실측)★ 운영 KIS 점검이 2026-09-21·09-28 두 번 다 같은 자리에서
        넘어졌다 :: `3.잔고 조회 KIS 잔고 조회 실패 — 원장에서 허용 가능한 초당
        거래건수를 초과하였습니다. (rt_cd=1)` (`.ai-team/KIS_VERIFY.md`).
        주문 경로는 2026-07 부터 이 재시도를 갖고 있었고 조회만 0회였다.
        """
        res = await self._get_inquiry_res(path, tr_id, params)
        return res.json()

    async def _get_inquiry_res(self, path: str, tr_id: str, params: dict,
                               extra_headers: dict | None = None):
        """`_get_inquiry` 와 **같은 한 벌**이되 응답 객체를 그대로 돌려준다.

        연속조회(`tr_cont`) 를 쓰는 조회는 본문(`output1`) 말고 **응답 헤더**
        (`tr_cont`)도 읽어야 다음 페이지가 있는지 안다 — 그래서 json 만 돌려주는
        `_get_inquiry` 로는 옮길 수 없었다. 판정·간격·횟수는 한 글자도 다르지 않다.
        `extra_headers` 는 `_headers(tr_id)` 위에 덮는다(페이지 2회차의 `tr_cont=N`).
        """
        import asyncio
        res = None
        for attempt in range(3):
            headers = self._headers(tr_id)
            if extra_headers:
                headers.update(extra_headers)
            res = await self.client.get(
                f"{self.base}{path}", headers=headers, params=params,
            )
            if not self._is_rate_limited(res.json()):
                return res
            if attempt < 2:
                await asyncio.sleep(self._retry_backoff(attempt))
        return res

    async def get_balance(self) -> AccountBalance:
        # VTTC8434R (모의) / TTTC8434R (실전)
        tr_id = "VTTC8434R" if self.is_mock else "TTTC8434R"
        cano = self.account_no[:8]
        acnt = self.account_no[8:]

        # ★초당 거래건수 초과는 '잔고 없음' 도 '조회 실패' 도 아니다 — 잠깐 기다리면
        #   같은 요청이 그대로 성공한다★ 종전에는 한 번 던지고 끝이라, 엔진·화면이
        #   같은 초에 몇 건을 겹쳐 부르면 고객 잔고 화면이 통째로 비었다.
        path = "/uapi/domestic-stock/v1/trading/inquire-balance"
        params = {"CANO": cano, "ACNT_PRDT_CD": acnt, "AFHR_FLPR_YN": "N",
                  "OFL_YN": "", "INQR_DVSN": "02", "UNPR_DVSN": "01",
                  "FUND_STTL_ICLD_YN": "N", "FNCG_AMT_AUTO_RDPT_YN": "N",
                  "PRCS_DVSN": "00", "CTX_AREA_FK100": "", "CTX_AREA_NK100": ""}
        data = await self._get_inquiry(path, tr_id, params)

        # ★토큰류 거절은 ⟪먼저 다시 발급해 본다⟫ — 주문 경로가 2026-07 부터 그렇게
        #   한다(`_send_order` 의 `_is_token_error` → `_issue_token` 갈래)★ 조회에는
        #   그 한 벌이 ★0줄★ 이어서, 토큰이 늙은 회의 거절이 ⟪키가 죽었다⟫ 와
        #   구별되지 않았다. 다시 발급해 보면 그 둘이 갈린다 ::
        #     · 새 토큰으로 통하면 — 우리 토큰이 늙은 것이었다(고객에게 할 말 0글자).
        #     · 새 토큰도 같은 토큰류 거절이면 — ⟪이 자격증명으로는 안 된다⟫ 다
        #       (아래 `_balance_failure` 가 그 회에만 `BrokerAuthError` 로 올린다).
        #   ★증권사 호출은 ⟪거절당한 회에만⟫ 는다★ 통한 회는 종전과 한 바이트도
        #   같다(여기까지 안 내려온다) · 한 번만 더 묻는다(재시도 루프 0개).
        fresh_token = False
        if str(data.get("rt_cd", "")) != "0" and self._is_token_error(data):
            try:
                fresh_token = await self._issue_token()
            except Exception:  # noqa: BLE001 - 재발급의 네트워크 예외가 판정을 바꾸지 않는다
                fresh_token = False
            if fresh_token:
                data = await self._get_inquiry(path, tr_id, params)
        # ★조회 실패를 '0원' 으로 말하지 않는다(§178)★ 예전에는 rt_cd 를 보지 않아
        #   요청 제한·파라미터 오류로 output2 가 비면 예수금 0원·총평가 0원을
        #   돌려줬다. 실제로 예수금 4억 6,455만원인 계좌가 '0원' 으로 보고됐다
        #   (2026-08-24 실측). 매매 앱에서 이 거짓말은 '살 돈이 없다' 로 읽힌다.
        #   자매 메서드 get_holdings 는 이미 실패와 '없음' 을 구분하고 있었다.
        #   rt_cd 가 '0' 이 아니거나 아예 없으면 성공을 확인할 수 없다 → 실패로 알린다.
        #   rt_cd='0' 인데 행이 없으면 '조회 성공 + 잔고 행 없음' 이므로 0원이 맞다
        #   (자매 메서드 get_holdings 가 rt_cd=0 + output1 없음을 '미보유'로 보는 것과 같다).
        if str(data.get("rt_cd", "")) != "0":
            # ★문장은 한 글자도 바뀌지 않는다 — 갈래만 가른다★ 아래 `_balance_failure`
            #   가 고객이 읽는 그 문구를 그대로 만들고, ⟪증권사가 우리 자격증명을
            #   거절한 회⟫ 에만 `BrokerAuthError` 로 올린다(그 회에만 계좌 목록의
            #   ⚠ 한 줄이 선다). 나머지는 종전대로 `RuntimeError` 다.
            raise self._balance_failure(data, after_fresh_token=fresh_token)
        rows = data.get("output2") or []
        output2 = rows[0] if rows else {}

        return AccountBalance(
            total_asset=float(output2.get("tot_evlu_amt", 0)),
            available_cash=float(output2.get("dnca_tot_amt", 0)),
            stock_value=float(output2.get("scts_evlu_amt", 0)),
            total_pnl=float(output2.get("evlu_pfls_smtl_amt", 0)),
            pnl_rate=0.0,
        )

    async def get_holdings(self):
        """종목별 보유 목록(inquire-balance output1). 조회 실패 시 None(§178 — []와 구분).

        각 행: {symbol, qty, avg_price, eval_amount}. 연속조회(NK100)로 전 종목 수집,
        도중 실패/페이지 상한 초과 시 None(불완전=판단 불가) — get_holding_qty 가
        '보유 없음'을 fill 미확정 근거로 오용하지 않도록 list_day_orders 와 동일 규약.
        """
        if not await self.ensure_token():
            return None
        tr_id = "VTTC8434R" if self.is_mock else "TTTC8434R"
        cano, acnt = self.account_no[:8], self.account_no[8:]
        out, fk, nk, cont = [], "", "", ""
        MAX_PAGES = 10
        for _page in range(MAX_PAGES):
            # ★같은 화면(잔고)인데 이 쪽만 한 번 묻고 끝이었다★ `get_balance` 는
            #   2026-10-04 에 `_get_inquiry` 로 옮겼는데, 종목 목록을 그리는 이 조회는
            #   그대로 GET 한 번이라 같은 초에 겹쳐 부르면 「초당 거래건수」 한 번에
            #   None(=보유 판단 불가)으로 떨어졌다. 페이지 루프 때문에 `tr_cont`
            #   헤더·응답 헤더를 함께 봐야 해서 `_get_inquiry_res` 를 쓴다.
            try:
                res = await self._get_inquiry_res(
                    "/uapi/domestic-stock/v1/trading/inquire-balance", tr_id,
                    {"CANO": cano, "ACNT_PRDT_CD": acnt, "AFHR_FLPR_YN": "N",
                     "OFL_YN": "", "INQR_DVSN": "02", "UNPR_DVSN": "01",
                     "FUND_STTL_ICLD_YN": "N", "FNCG_AMT_AUTO_RDPT_YN": "N",
                     "PRCS_DVSN": "00", "CTX_AREA_FK100": fk, "CTX_AREA_NK100": nk},
                    extra_headers={"tr_cont": cont} if cont else None,
                )
                data = res.json()
            except Exception:  # noqa: BLE001
                return None
            if str(data.get("rt_cd", "")) != "0":
                return None
            for row in data.get("output1", []) or []:
                qty = int(float(row.get("hldg_qty") or 0))
                if qty <= 0:
                    continue
                item = {
                    "symbol": str(row.get("pdno", "")),
                    # ★`code` 를 함께 싣는다(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ, 2026-09-05)★
                    #   `/api/account/holdings` 는 종목코드를 `code`·`stock_code`·`shcode`
                    #   에서만 찾는다(`app/api/routes/account.py:391`). 이 어댑터는
                    #   `symbol` 하나만 실어서, 그 라우트의 `if not code: continue` 가
                    #   **한투 실계좌 보유를 한 줄도 남기지 않고 버렸다** — 고객 계좌
                    #   화면이 통째로 비어 있었고, 바로 아래에서 싣는 주문가능수량도
                    #   같은 자리에서 함께 버려졌다. `symbol` 은 그대로 둔다(이 값을
                    #   읽는 기존 호출부 `get_holding_qty` 등이 한 자도 안 바뀐다).
                    "code": str(row.get("pdno", "")),
                    # 아래 네 칸의 이름은 **같은 KIS `inquire-balance` output1** 을 읽는
                    # 형제 어댑터에서 그대로 가져왔다(`nh_broker.py:104`·`db_broker.py:85`).
                    # 지어낸 이름이 하나도 없다. 없으면 종전대로 0 이다.
                    "name": str(row.get("prdt_name", "")),
                    "cur_price": float(row.get("prpr") or 0),
                    "pnl": float(row.get("evlu_pfls_amt") or 0),
                    "pnl_rate": float(row.get("evlu_pfls_rt") or 0),
                    "qty": qty,
                    "avg_price": float(row.get("pchs_avg_pric") or 0),
                    "eval_amount": float(row.get("evlu_amt") or 0),
                }
                # 주문가능수량(조각 ㋿¹⁹³′ᵃ³‴) — 총 보유(`hldg_qty`)와 다른 칸이다.
                # 미체결 매도가 걸린 만큼은 여기서 빠져 온다. 못 읽으면 **키를 안 만든다**
                # (0 으로 채우면 '팔 것이 없다', qty 로 채우면 '전량 팔 수 있다' 는
                #  거짓이 된다 — 둘 다 §178 위반이다).
                try:
                    item["available"] = float(row["ord_psbl_qty"])
                except (KeyError, TypeError, ValueError):
                    pass
                out.append(item)
            try:
                cont_resp = str(res.headers.get("tr_cont", "") or "").strip()
            except Exception:
                cont_resp = ""
            fk = str(data.get("ctx_area_fk100", "") or "").strip()
            nk = str(data.get("ctx_area_nk100", "") or "").strip()
            if not (cont_resp in ("F", "M") or (cont_resp == "" and bool(nk))):
                return out
            cont = "N"
        return None  # 페이지 상한 초과 = 불완전

    async def get_holding_qty(self, symbol: str):
        """특정 종목 보유수량(주). 조회 실패/불완전 시 None(0 아님 — 판단 불가와 무보유 구분).

        S3 대사/fill 재폴링의 ★보조 신호★ — KIS 모의는 당일체결 조회(VTTC8001R)가
        지연돼도 잔고(주식평가)엔 즉시 반영되므로, daily-ccld 가 stale 일 때 매수 체결을
        교차확인한다(2026-07-09 S6 라이브에서 확인).
        """
        holdings = await self.get_holdings()
        if holdings is None:
            return None
        h = self._match_holding(holdings, symbol)
        return h["qty"] if h is not None else 0  # 없으면 미보유 확정(0)

    @staticmethod
    def _match_holding(holdings: list, symbol: str):
        """보유 줄에서 그 종목 줄을 찾는다 — 없으면 `None`.

        ★한 벌로 둔 까닭(2026-10-04)★ 선행 0 을 무시하는 이 매칭 규칙을 서브클래스가
        제 손으로 베껴 쓰면 ⟪두 자리가 서로 어긋나게 바뀐다⟫ — `KisDerivativesBroker`
        가 방향(숏)을 가리려고 이 메서드를 override 하면서 되묻는 자리다.
        """
        s = str(symbol).strip()
        for h in holdings:
            if h["symbol"] == s or h["symbol"].lstrip("0") == s.lstrip("0"):
                return h
        return None

    @staticmethod
    def _round_tick(price: float) -> int:
        """국내주식 호가단위(tick)로 내림 — 지정가 임의값이 'KIS 호가단위 오류'로 반려되는 것 방지.
        2023 KRX 개정 호가단위 기준(단일 체계). 2026-07 실주문 테스트에서 발견·수정."""
        p = int(price)
        if p < 1000:      t = 1
        elif p < 5000:    t = 5
        elif p < 20000:   t = 10
        elif p < 50000:   t = 50
        elif p < 200000:  t = 100
        elif p < 500000:  t = 500
        else:             t = 1000
        return max(t, (p // t) * t)

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가",
                  credit: bool = False) -> OrderResult:
        """현금/신용 매수. credit=True 면 신용융자 매수(order-credit TR, ⚠️ 실계좌 증거금 필요)."""
        if not await self.ensure_token():
            return OrderResult(success=False, message="KIS 토큰 발급 실패 — 앱키/시크릿·네트워크·토큰 발급 rate-limit 확인")
        cano = self.account_no[:8]
        acnt = self.account_no[8:]
        # 2026-07: 'limit'(엔진/인스턴스 라우트 표기)도 지정가로 인식 — 이전엔 'limit' 이
        # 시장가(01)로 실주문되는 사고 경로였음. 시장가는 '시장가'/'market' 만.
        ord_dvsn = "00" if str(order_type).lower() in ("지정가", "limit") else "01"
        # 지정가는 호가단위 정렬, 시장가는 ORD_UNPR="0" (KIS '호가단위 오류' 방지).
        ord_unpr = "0" if ord_dvsn == "01" else str(self._round_tick(price))
        if credit:
            # 신용융자 매수 — 모의투자 미지원. 실전 TR TTTC0852U.
            tr_id = "TTTC0852U"
            endpoint = "/uapi/domestic-stock/v1/trading/order-credit"
            body = {
                "CANO": cano, "ACNT_PRDT_CD": acnt,
                "PDNO": code, "ORD_DVSN": ord_dvsn,
                "CRDT_TYPE": "21",           # 21: 자기융자신규
                "LOAN_DT": "",
                "ORD_QTY": str(qty), "ORD_UNPR": ord_unpr,
            }
        else:
            tr_id = "VTTC0802U" if self.is_mock else "TTTC0802U"
            endpoint = "/uapi/domestic-stock/v1/trading/order-cash"
            body = {
                "CANO": cano, "ACNT_PRDT_CD": acnt,
                "PDNO": code, "ORD_DVSN": ord_dvsn,
                "ORD_QTY": str(qty), "ORD_UNPR": ord_unpr,
            }
        data = await self._send_order(endpoint, tr_id, body)
        if data.get("rt_cd") == "0":
            return OrderResult(success=True, order_no=data.get("output", {}).get("ODNO", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("msg1", "주문 실패"))

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        if not await self.ensure_token():
            return OrderResult(success=False, message="KIS 토큰 발급 실패 — 앱키/시크릿·네트워크·토큰 발급 rate-limit 확인")
        tr_id = "VTTC0801U" if self.is_mock else "TTTC0801U"
        cano = self.account_no[:8]
        acnt = self.account_no[8:]
        # 2026-07: 'limit' 도 지정가 인식 (buy 와 동일)
        ord_dvsn = "00" if str(order_type).lower() in ("지정가", "limit") else "01"
        ord_unpr = "0" if ord_dvsn == "01" else str(self._round_tick(price))

        body = {
            "CANO": cano, "ACNT_PRDT_CD": acnt,
            "PDNO": code, "ORD_DVSN": ord_dvsn,
            "ORD_QTY": str(qty), "ORD_UNPR": ord_unpr,
            "SLL_TYPE": "01",
        }
        data = await self._send_order("/uapi/domestic-stock/v1/trading/order-cash", tr_id, body)
        if data.get("rt_cd") == "0":
            return OrderResult(success=True, order_no=data.get("output", {}).get("ODNO", ""),
                               filled_qty=qty, filled_price=price)
        return OrderResult(success=False, message=data.get("msg1", "주문 실패"))

    async def modify_order(self, order_no: str, qty: int, price: float,
                           org_branch_no: str = "") -> OrderResult:
        """KIS 정정 주문 (order-rvsecncl, RVSE_CNCL_DVSN_CD=01).

        org_branch_no(KRX_FWDG_ORD_ORGNO)는 원주문 채번지점 번호. 미지정 시 빈값으로
        전송(계좌·주문에 따라 KIS가 허용). 실패 시 정직하게 success=False + 사유 반환.
        """
        tr_id = "VTTC0803U" if self.is_mock else "TTTC0803U"
        cano = self.account_no[:8]
        acnt = self.account_no[8:]
        ord_unpr = str(self._round_tick(price))  # 정정 가격도 호가단위 정렬
        body = {
            "CANO": cano, "ACNT_PRDT_CD": acnt,
            "KRX_FWDG_ORD_ORGNO": org_branch_no,
            "ORGN_ODNO": order_no,
            "ORD_DVSN": "00",
            "RVSE_CNCL_DVSN_CD": "01",   # 01: 정정
            "ORD_QTY": str(int(qty)),
            "ORD_UNPR": ord_unpr,
            "QTY_ALL_ORD_YN": "N",       # 일부 정정(수량 지정)
        }
        data = await self._send_order("/uapi/domestic-stock/v1/trading/order-rvsecncl", tr_id, body)
        if data.get("rt_cd") == "0":
            return OrderResult(success=True,
                               order_no=data.get("output", {}).get("ODNO", order_no),
                               filled_qty=0, filled_price=price)
        return OrderResult(success=False, order_no=order_no,
                           message=data.get("msg1", "정정 실패"))

    async def cancel_order(self, order_no: str, org_branch_no: str = "") -> OrderResult:
        """KIS 취소 주문 (order-rvsecncl, RVSE_CNCL_DVSN_CD=02, 잔량 전부 취소)."""
        tr_id = "VTTC0803U" if self.is_mock else "TTTC0803U"
        cano = self.account_no[:8]
        acnt = self.account_no[8:]
        body = {
            "CANO": cano, "ACNT_PRDT_CD": acnt,
            "KRX_FWDG_ORD_ORGNO": org_branch_no,
            "ORGN_ODNO": order_no,
            "ORD_DVSN": "00",
            "RVSE_CNCL_DVSN_CD": "02",   # 02: 취소
            "ORD_QTY": "0",
            "ORD_UNPR": "0",
            "QTY_ALL_ORD_YN": "Y",       # 잔량 전부 취소
        }
        data = await self._send_order("/uapi/domestic-stock/v1/trading/order-rvsecncl", tr_id, body)
        if data.get("rt_cd") == "0":
            return OrderResult(success=True,
                               order_no=data.get("output", {}).get("ODNO", order_no))
        return OrderResult(success=False, order_no=order_no,
                           message=data.get("msg1", "취소 실패"))

    async def get_order_fills(self, order_no: str, date_yyyymmdd: str = "") -> dict:
        """주문번호로 당일 체결 조회 (TTTC8001R/VTTC8001R).

        접수=체결 가정을 제거하기 위한 대사(reconcile)용 — 반환:
        {found, filled_qty, filled_price, order_qty, status_name}
        """
        import time as _time
        # 토큰 없음/만료 시 빈 'Bearer ' 로 401/크래시하지 않도록 가드(buy/sell/get_quote 와 일관).
        if not await self.ensure_token():
            return {"found": False, "filled_qty": 0, "filled_price": 0.0,
                    "order_qty": 0, "status_name": "토큰 발급 실패"}
        tr_id = "VTTC8001R" if self.is_mock else "TTTC8001R"
        d = date_yyyymmdd or _time.strftime("%Y%m%d")
        # ★이 자리는 대사(reconcile)의 ①번 갈래 — `list_day_orders` 보다 먼저,
        #   미결 행 수만큼 연달아 불린다★ 그래서 「초당 거래건수」에 가장 잘 걸리는
        #   자리인데도 재시도가 0회였다. 한 번 막히면 `output1` 이 없는 거절 본문이
        #   그대로 읽혀 `found: False` 가 되고, 대사는 ★이미 체결된 주문을
        #   「체결 미확정」(유지+경고)★ 으로 남긴다 — 고객 주문 내역에 접수·체결
        #   여부가 확정되지 않은 줄이 그대로 머문다. 기다렸다 다시 물으면 그대로
        #   성공하는 거절이다. `list_day_orders`(`1582583b2`)와 ★같은 TR★ 이고
        #   여기는 연속조회를 쓰지 않으므로(한 페이지) json 만 주는 `_get_inquiry`
        #   한 벌로 족하다 — 판정·간격·횟수는 주문 경로와 한 글자도 다르지 않다.
        # ★반환 규약 0글자 바뀜★ 세 번까지 막히면 종전과 같은 모양으로
        #   `found: False` + 사유(`msg1`)를 돌려준다(§178 — 체결을 위조하지 않는다).
        #
        # ★2026-10-04: 이 조회는 당일 주문 «첫 쪽» 만 보고 있었다★ KIS 는 이 TR 을
        #   ~100건 단위로 쪽을 나눠 준다(연속조회 `tr_cont` 헤더 + `CTX_AREA_FK100`/
        #   `NK100`). 그래서 당일 주문이 100건을 넘는 계좌에서는 ★막 낸 주문이 2쪽에
        #   있어★ 첫 쪽에서 못 찾고 `found: False` 가 됐다 — 체결 폴링
        #   (`order_engine._check_fill`·`_poll_fill_once`)과 재기동 대사가 그것을
        #   「판단 불가 · 유지+경고」로 받아, ★이미 체결된 주문이 「체결 미확정」★
        #   으로 고객 주문 내역에 그대로 머물렀다. 같은 TR 을 쓰는 `list_day_orders`
        #   는 처음부터 전 쪽을 따라갔다(`MAX_PAGES=10`) — ★그 루프를 그대로 베꼈다★.
        #   다만 ⟪찾으면 즉시 멈춘다⟫ — 전 쪽을 다 읽을 필요가 없고 한도를 덜 먹는다.
        params = {"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
                  "INQR_STRT_DT": d, "INQR_END_DT": d,
                  "SLL_BUY_DVSN_CD": "00", "INQR_DVSN": "00", "PDNO": "",
                  "CCLD_DVSN": "00", "ORD_GNO_BRNO": "", "ODNO": "",
                  "INQR_DVSN_3": "00", "INQR_DVSN_1": "",
                  "CTX_AREA_FK100": "", "CTX_AREA_NK100": ""}
        tr_cont_req = ""      # 첫 요청은 공백, 연속조회는 "N"
        data: dict = {}
        MAX_PAGES = 10        # ~1000건 상한 — `list_day_orders` 와 같은 수
        for _page in range(MAX_PAGES):
            # 네트워크 예외는 종전대로 올려 보낸다(호출부의 `except` 가 「유지」로 받는다).
            res = await self._get_inquiry_res(
                "/uapi/domestic-stock/v1/trading/inquire-daily-ccld", tr_id, params,
                extra_headers={"tr_cont": tr_cont_req} if tr_cont_req else None,
            )
            data = res.json()
            for row in data.get("output1", []) or []:
                if str(row.get("odno", "")).lstrip("0") == str(order_no).lstrip("0"):
                    return {
                        "found": True,
                        "filled_qty": int(float(row.get("tot_ccld_qty") or 0)),
                        "filled_price": float(row.get("avg_prvs") or row.get("ord_unpr") or 0),
                        "order_qty": int(float(row.get("ord_qty") or 0)),
                        "status_name": row.get("prcs_stat_name", ""),
                    }
            # 연속조회 판정 — `list_day_orders` 와 ★같은 판정★(tr_cont 응답 헤더가
            # 정본: F/M=계속, D/E=마지막 · 헤더가 없으면 NK100 비공백을 '계속'으로).
            # 거절 본문(rt_cd != '0')에는 커서가 없어 여기서 자연히 멈춘다 →
            # 종전과 똑같이 `found: False` + `msg1` 이다.
            try:
                tr_cont_resp = str(res.headers.get("tr_cont", "") or "").strip()
            except Exception:  # noqa: BLE001 — 헤더를 못 읽으면 커서만 본다
                tr_cont_resp = ""
            nk = str(data.get("ctx_area_nk100", "") or "").strip()
            if not (tr_cont_resp in ("F", "M") or (tr_cont_resp == "" and bool(nk))):
                break
            params = dict(params)
            params["CTX_AREA_FK100"] = str(data.get("ctx_area_fk100", "") or "").strip()
            params["CTX_AREA_NK100"] = nk
            tr_cont_req = "N"
        # 전 쪽을 다 훑었는데(또는 쪽 상한에 걸렸는데) 그 주문번호가 없었다 —
        # ★체결을 위조하지 않는다★ 종전과 같은 모양으로 `found: False` + 사유다.
        return {"found": False, "filled_qty": 0, "filled_price": 0.0,
                "order_qty": 0, "status_name": data.get("msg1", "")}

    async def list_day_orders(self, date_yyyymmdd: str = ""):
        """당일 주문 전체(체결+미체결) 목록 — S3 재기동 대사(reconciliation)용.

        주문번호를 모르는 AMBIGUOUS_DISCONNECT(submitting) 행을 종목/방향/수량으로
        매칭해 접수 여부를 확정하기 위해 쓴다. get_order_fills 와 같은
        inquire-daily-ccld TR(CCLD_DVSN=00: 체결+미체결 전체)을 쓰되 전 행을 반환.

        ★반환 규약(§178·규칙 6)★: 조회 '실패'는 None, 조회 '성공+주문 없음'은 [].
        빈 리스트는 "접수 안 됨 확정"의 근거가 되므로 실패를 [] 로 위장하면 안 된다.
        ★불완전 조회도 None★ — KIS 는 ~100건 단위 연속조회(tr_cont 헤더 +
        CTX_AREA_FK100/NK100)를 쓰므로 후속 페이지를 전부 따라가고, 페이지 상한에
        걸리거나 도중 실패하면 None(판단 불가). 첫 페이지만 보고 "없음=rejected"로
        오확정하면 재무장→이중주문 창구가 된다(2026-07-09 어드버서리얼 리뷰 지적).
        각 행: {order_no, symbol, side(BUY/SELL), order_qty, filled_qty,
               filled_price, status_name}
        """
        import time as _time
        if not await self.ensure_token():
            return None
        tr_id = "VTTC8001R" if self.is_mock else "TTTC8001R"
        d = date_yyyymmdd or _time.strftime("%Y%m%d")
        out = []
        fk, nk = "", ""
        tr_cont_req = ""      # 첫 요청은 공백, 연속조회는 "N"
        MAX_PAGES = 10        # ~1000건 상한 — 초과 잔여는 불완전(None) 처리
        for _page in range(MAX_PAGES):
            # ★재기동 대사는 미결 행 수만큼 이 조회를 연달아 부른다★ 그래서 「초당
            #   거래건수」에 가장 잘 걸리는 자리인데도 재시도가 0회였다. 한 번
            #   막히면 그 행은 `None`(판단 불가) → 「유지+경고」로 남고, 고객의
            #   주문 내역에는 접수 여부가 확정되지 않은 줄이 그대로 머문다.
            #   그 거절은 기다렸다 다시 물으면 그대로 성공하는 거절이다.
            #   `get_open_orders`(`052bf6b0b`)와 ★같은 TR·같은 연속조회 루프★ 라
            #   같은 `_get_inquiry_res` 한 벌을 쓴다 — 응답 헤더(`tr_cont`)를 함께
            #   봐야 해서 json 만 주는 `_get_inquiry` 로는 옮길 수 없다.
            try:
                res = await self._get_inquiry_res(
                    "/uapi/domestic-stock/v1/trading/inquire-daily-ccld", tr_id,
                    {"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
                     "INQR_STRT_DT": d, "INQR_END_DT": d,
                     "SLL_BUY_DVSN_CD": "00", "INQR_DVSN": "00", "PDNO": "",
                     "CCLD_DVSN": "00", "ORD_GNO_BRNO": "", "ODNO": "",
                     "INQR_DVSN_3": "00", "INQR_DVSN_1": "",
                     "CTX_AREA_FK100": fk, "CTX_AREA_NK100": nk},
                    extra_headers={"tr_cont": tr_cont_req} if tr_cont_req else None,
                )
                data = res.json()
            except Exception:  # noqa: BLE001 — 네트워크/파싱 실패 = 조회 실패(None)
                return None    # 이미 모은 페이지가 있어도 불완전이므로 통째로 None
            if str(data.get("rt_cd", "")) != "0":
                return None
            for row in data.get("output1", []) or []:
                out.append({
                    "order_no": str(row.get("odno", "")),
                    "symbol": str(row.get("pdno", "")),
                    # KIS sll_buy_dvsn_cd: 01=매도, 02=매수
                    "side": "SELL" if str(row.get("sll_buy_dvsn_cd", "")) == "01" else "BUY",
                    "order_qty": int(float(row.get("ord_qty") or 0)),
                    "filled_qty": int(float(row.get("tot_ccld_qty") or 0)),
                    "filled_price": float(row.get("avg_prvs") or row.get("ord_unpr") or 0),
                    "status_name": row.get("prcs_stat_name", ""),
                })
            # 연속조회 판정 — tr_cont 응답 헤더가 정본(F/M=계속, D/E=마지막).
            # 헤더가 없으면 NK100 비공백을 보수적으로 '계속'으로 해석.
            try:
                tr_cont_resp = str(res.headers.get("tr_cont", "") or "").strip()
            except Exception:
                tr_cont_resp = ""
            fk = str(data.get("ctx_area_fk100", "") or "").strip()
            nk = str(data.get("ctx_area_nk100", "") or "").strip()
            has_more = tr_cont_resp in ("F", "M") or (tr_cont_resp == "" and bool(nk))
            if not has_more:
                return out
            tr_cont_req = "N"
        # 페이지 상한 도달 — 잔여 데이터가 있는데 다 못 읽음 = 불완전(판단 불가)
        return None

    async def get_open_orders(self) -> list:
        """국내주식 «걸려 있는» 주문 목록 (TTTC8001R/VTTC8001R · CCLD_DVSN=02 · READ-ONLY).

        ★왜 냈나(조각 ᵒᵐᶜ-b¹ᵇ²ᶜ, 2026-09-17)★ `/api/instances/{id}/open-orders` 는
        코인 셋·해외주식까지 답하는데 **국내주식만** 「여기서는 확인할 수 없다」였다.
        막고 있던 것은 이 어댑터에 미체결 조회가 **0개**였던 것 하나다 —
        라우트·정규화·폰 화면은 이미 있었다(해외주식이 같은 길을 먼저 갔다).

        ★새 TR 을 뚫지 않았다★ `list_day_orders` 가 이미 부르는 `inquire-daily-ccld`
        에 `CCLD_DVSN` 만 `02`(미체결)로 준다. 그쪽은 `00`(체결+미체결 전체)이라
        재기동 대사용이고, 그대로 화면에 그리면 **이미 체결된 주문까지** 「걸려
        있다」고 말하게 된다.

        ★실패를 `[]` 로 삼키지 않는다(§178)★ 빈 목록은 화면에 「걸린 주문이
        없습니다」로 나가고, 그것을 보고 한 번 더 내면 **실자금 이중주문**이다.
        토큰·통신·응답코드 어느 쪽이 막혀도 **올려 보낸다** — 라우트가
        `items: null` + 사유로 적는다.

        ★페이지를 다 못 읽으면 «없다»고 하지 않는다★ KIS 는 ~100건 단위 연속조회다.
        상한에 걸리면 모아 둔 것을 버리고 올려 보낸다 — `list_day_orders` 가 `None`
        으로 하는 그 판단과 같은 규칙이다(여기서는 `None` 을 쓸 수 없다. 라우트가
        `[]` 와 뭉치지 않으려면 예외여야 한다).
        """
        import time as _time

        if not await self.ensure_token():
            raise RuntimeError("국내주식 토큰 발급 실패 — 미체결을 확인하지 못했습니다")

        tr_id = "VTTC8001R" if self.is_mock else "TTTC8001R"
        d = _time.strftime("%Y%m%d")
        out: list = []
        fk, nk = "", ""
        tr_cont_req = ""
        MAX_PAGES = 10
        for _page in range(MAX_PAGES):
            # ★이 조회만 「초당 거래건수」 한 번에 예외로 넘어졌다★ 같은 파일의
            #   `get_balance`·`get_holdings` 는 2026-10-04 에 재시도를 얻었는데,
            #   미체결은 GET 한 번이라 엔진·화면이 같은 초에 겹쳐 부르면
            #   「국내주식 미체결 조회 실패 — 원장에서 허용 가능한 초당 거래건수를
            #   초과하였습니다」로 떨어졌다. 그 거절은 기다렸다 다시 물으면 그대로
            #   성공하는 거절이다. 연속조회라 응답 헤더(`tr_cont`)를 함께 봐야 해서
            #   `get_holdings` 와 같은 `_get_inquiry_res` 를 쓴다.
            res = await self._get_inquiry_res(
                "/uapi/domestic-stock/v1/trading/inquire-daily-ccld", tr_id,
                {"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
                 "INQR_STRT_DT": d, "INQR_END_DT": d,
                 "SLL_BUY_DVSN_CD": "00", "INQR_DVSN": "00", "PDNO": "",
                 "CCLD_DVSN": "02",      # ★미체결만★
                 "ORD_GNO_BRNO": "", "ODNO": "",
                 "INQR_DVSN_3": "00", "INQR_DVSN_1": "",
                 "CTX_AREA_FK100": fk, "CTX_AREA_NK100": nk},
                extra_headers={"tr_cont": tr_cont_req} if tr_cont_req else None,
            )
            data = res.json()
            # ★rt_cd 를 보고 «빈 목록»과 «실패»를 가른다★ KIS 는 실패도 200 으로 준다.
            if str(data.get("rt_cd", "")) != "0":
                raise RuntimeError(data.get("msg1") or "국내주식 미체결 조회 실패")
            rows = data.get("output1", []) or []
            if isinstance(rows, list):
                out.extend(rows)
            try:
                tr_cont_resp = str(res.headers.get("tr_cont", "") or "").strip()
            except Exception:  # noqa: BLE001
                tr_cont_resp = ""
            fk = str(data.get("ctx_area_fk100", "") or "").strip()
            nk = str(data.get("ctx_area_nk100", "") or "").strip()
            has_more = tr_cont_resp in ("F", "M") or (tr_cont_resp == "" and bool(nk))
            if not has_more:
                return out
            tr_cont_req = "N"
        raise RuntimeError("국내주식 미체결이 너무 많아 다 읽지 못했습니다 — 증권사 앱에서 확인해 주세요")

    async def get_quote(self, code: str) -> StockQuote:
        # ⚠️ KIS 2026 개정: 시장구분 파라미터가 FID_COND_MRKT_DIV_CD → FID_COND_MRKT_DIV_CODE 로
        # 변경됨(NXT 통합). 구명칭만 보내면 "INPUT FIELD NOT FOUND" rt_cd=2 → 현재가 0원.
        # 신·구 둘 다 전송해 게이트웨이 버전 무관하게 동작 (2026-07-03 실키 검증에서 발견·수정).
        # 토큰 없음/만료 시 빈 'Bearer ' 헤더로 httpx 크래시하지 않도록 ensure_token 가드 → 실패 시 0원 시세.
        if not await self.ensure_token():
            return StockQuote(code=code, name="", price=0, change=0, change_rate=0,
                              volume=0, open_price=0, high=0, low=0)
        # ★「초당 거래건수 초과」는 '0원' 이 아니다 — 잠깐 기다리면 같은 요청이 그대로
        #   성공한다★ 종전에는 GET 한 번이라, 그 거절 본문에 `output` 이 없어 아래
        #   `.get("output", {})` 가 빈 dict 를 읽고 **현재가 0원**이 되었다. 0원은
        #   엔진에서 '시세 없음' 으로 읽혀(`_get_current_price` → `current_price <= 0`)
        #   그 회차 점검이 통째로 건너뛰어지고 고객 화면에 「시세를 가져오지 못해
        #   이번 점검을 건너뛰었습니다」 가 찍힌다 — 시세는 멀쩡한데 말이다.
        #   판정·간격은 잔고·보유·미체결·당일주문·체결 조회와 **같은 한 벌**이다
        #   (`_get_inquiry` → `_is_rate_limited`·`_retry_backoff`). 연속조회를 쓰지
        #   않는 한 페이지 조회라 응답 헤더를 볼 필요가 없어 `_get_inquiry` 로 족하다.
        # ★0원 규약은 한 글자도 바뀌지 않는다(§178)★ 세 번까지 물어도 끝내 막히거나
        #   rate-limit 이 아닌 거절(종목코드 오류 등)이면 종전과 똑같이 0원 시세를
        #   돌려준다 — 가짜 가격을 지어내지 않는다. 0원을 받은 호출부는 이미 '시세
        #   없음' 으로 보류하도록 쓰여 있다.
        data = (await self._get_inquiry(
            "/uapi/domestic-stock/v1/quotations/inquire-price",
            "FHKST01010100",
            {"FID_COND_MRKT_DIV_CODE": "J", "FID_COND_MRKT_DIV_CD": "J",
             "FID_INPUT_ISCD": code},
        )).get("output", {})
        return StockQuote(
            code=code, name=data.get("hts_kor_isnm", ""),
            price=float(data.get("stck_prpr", 0)),
            change=float(data.get("prdy_vrss", 0)),
            change_rate=float(data.get("prdy_ctrt", 0)),
            volume=int(data.get("acml_vol", 0)),
            open_price=float(data.get("stck_oprc", 0)),
            high=float(data.get("stck_hgpr", 0)),
            low=float(data.get("stck_lwpr", 0)),
        )

    async def get_orderbook(self, code: str) -> dict:
        # KIS 2026 개정 파라미터명 신·구 병행 전송 (get_quote 와 동일 이슈)
        res = await self.client.get(
            f"{self.base}/uapi/domestic-stock/v1/quotations/inquire-asking-price-exp-ccn",
            headers=self._headers("FHKST01010200"),
            params={"FID_COND_MRKT_DIV_CODE": "J", "FID_COND_MRKT_DIV_CD": "J",
                    "FID_INPUT_ISCD": code},
        )
        data = res.json().get("output1", {})
        asks = [{"price": float(data.get(f"askp{i}", 0)), "qty": int(data.get(f"askp_rsqn{i}", 0))} for i in range(1, 6)]
        bids = [{"price": float(data.get(f"bidp{i}", 0)), "qty": int(data.get(f"bidp_rsqn{i}", 0))} for i in range(1, 6)]
        return {"code": code, "asks": asks, "bids": bids}


# ═══════════════════════════════════════════════════════════════════════════
# KIS 국내주식 당일 분봉 시세 (주식당일분봉조회 TR: FHKST03010200) — Phase D1
#
# ★ 시세 조회 전용 — 주문 코드 경로(HantuBroker.buy/sell 등)와 완전 분리.
#   계좌번호 불필요, hashkey 불필요. 실자금 주문과 무관한 읽기 전용 TR.
#
# ★ 도메인 판단 (2026-07-12):
#   코드베이스(주석/문서/커밋)에 모의투자 도메인(openapivts)의 FHKST03010200 지원
#   근거가 없다 → 기본은 '실전 도메인 시세 TR 사용' (시세 조회는 주문이 아니므로
#   실전 도메인이어도 자금 위험 없음). 모의투자 전용 키만 있는 배포는
#   KIS_QUOTE_USE_MOCK=1 로 모의 도메인 시도 가능(지원 여부는 KIS 응답이 결정 —
#   미지원이면 정직하게 빈 캔들 + KIS 사유 반환).
#
# ★ 정직 정책 (자본시장법 §178):
#   - 이 TR 은 당일(장중) 1분봉만 제공한다(과거 일자 분봉 없음). 과거 분봉을
#     합성/보간해 채우지 않는다 — 호출자에게 notice 로 '당일 한정'을 명시.
#   - 키 미설정/토큰 실패/장외 빈 응답 → 빈 candles + 사유 notice. mock 캔들 금지.
#
# ★ 레이트리밋 배려:
#   - KIS 는 1회 호출당 최대 30행(1분봉)만 반환 → 필요한 구간만 연속조회.
#     정규장 390분(09:00~15:30) = 최대 13페이지 상한.
#   - 페이지 간 지연(_MINUTE_PAGE_DELAY_SEC)으로 초당 요청수 억제,
#     EGW00201(초당 거래건수 초과) 수신 시 지수 백오프 후 재시도.
#   - 상위(market 라우트)에서 30초 TTL 캐시로 재조회 억제.
# ═══════════════════════════════════════════════════════════════════════════

PATH_MINUTE_CANDLES = "/uapi/domestic-stock/v1/quotations/inquire-time-itemchartprice"
TR_ID_MINUTE_CANDLES = "FHKST03010200"
MINUTE_INTERVALS = (1, 3, 5, 10, 15, 30, 60)

_MINUTE_PAGE_ROWS = 30        # KIS 호출당 최대 행수(1분봉)
_MINUTE_MAX_PAGES = 13        # 정규장 390분 / 30행 = 13페이지 상한
_MINUTE_PAGE_DELAY_SEC = 0.12  # 페이지 간 지연(~8req/s, 실전 20/s 대비 여유)
_MINUTE_CANDLE_MAX_COUNT = 120

_KRX_OPEN_HHMMSS = "090000"
_KRX_CLOSE_HHMMSS = "153000"

# 시세용 토큰 캐시 (주문용 HantuBroker 인스턴스 토큰과 별도 — 서버 env 키 전용)
_quote_state = {"token": "", "expires_at": 0.0, "last_fail_at": 0.0, "base": ""}
_QUOTE_FAIL_COOLDOWN_SEC = 60.0  # 발급 실패 후 재시도 대기(KIS 토큰 발급 rate-limit 회피)


def _quote_base() -> str:
    """시세 도메인.

    ★도메인은 키를 따라간다★ 모의 키로 실전 도메인을 부르면 인증이 통째로
    거절된다. 폴백으로 모의 키가 선택됐으면 도메인도 모의여야 한다.
    KIS_QUOTE_USE_MOCK=1 은 그 위에서 강제로 모의로 돌린다.
    """
    if os.environ.get("KIS_QUOTE_USE_MOCK", "").strip().lower() in ("1", "true", "y", "yes"):
        return MOCK_URL
    _k, _v, use_mock, _label = _quote_credentials()
    return MOCK_URL if use_mock else BASE_URL


#: 시세 전용 자격증명 폴백 순서 — (앱키 env, 시크릿 env, 모의도메인 여부, 표기).
#:
#: ★왜 폴백이 필요한가★ 이 경로는 `KIS_APP_KEY` 만 읽었는데 이 프로젝트의 실제
#: env 이름은 `KIS_REAL_APP_KEY_A` / `KIS_MOCK_APP_KEY_B` 다. 그래서 키가 다
#: 있는데도 "키 미설정" 으로 국내 분봉·호가가 통째로 비어 있었다.
#:
#: ★실전 키를 여기 쓰는 것이 왜 안전한가★ 이 경로는 **시세 조회 전용**이다.
#: 계좌번호도 hashkey 도 쓰지 않고, 주문 TR 을 부르지 않는다. 주문은
#: `HantuBroker` 인스턴스가 자기 자격증명으로 따로 낸다 — 이 토큰은 주문 경로에
#: 흘러들지 않는다. (회장님 지시로 실전 시세 키 사용, 2026-08-24)
#:
#: ★모의 키가 마지막인 이유★ 모의 도메인은 시세 TR 지원이 들쭉날쭉하다. 지원
#: 여부는 KIS 응답이 결정하고, 미지원이면 정직하게 빈 값 + 사유가 나간다.
_QUOTE_KEY_CHAIN = (
    ("KIS_APP_KEY", "KIS_APP_SECRET", False, "KIS_APP_KEY"),
    ("KIS_REAL_APP_KEY_A", "KIS_REAL_APP_SECRET_A", False, "실전A"),
    ("KIS_REAL_APP_KEY_B", "KIS_REAL_APP_SECRET_B", False, "실전B"),
    ("KIS_MOCK_APP_KEY_B", "KIS_MOCK_APP_SECRET_B", True, "모의B"),
)


def _quote_credentials() -> tuple:
    """시세용 (앱키, 시크릿, 모의도메인여부, 출처표기). 없으면 ('','',False,'').

    ★값은 절대 로그에 남기지 않는다★ 돌려주는 '출처표기' 는 어느 env 를 썼는지
    가리키는 이름일 뿐이고, 키 값이 아니다.
    """
    for key_env, sec_env, use_mock, label in _QUOTE_KEY_CHAIN:
        k = os.environ.get(key_env, "").strip()
        v = os.environ.get(sec_env, "").strip()
        if k and v:
            return k, v, use_mock, label
    return "", "", False, ""


def has_quote_credentials() -> bool:
    """시세용 키가 설정돼 있는가 — **참/거짓만.** 키 값은 돌려주지 않는다.

    ★왜 공개 함수인가★ 국내주식 시세가 실시간(KIS)인지 전일 종가(FDR 일봉)인지는
    이 키의 유무가 정한다. 그 사실을 고객 화면에 정직하게 적으려면 라우터가
    물어볼 자리가 있어야 한다(`app/services/quote_sources.py`).
    """
    k, v, _mock, _label = _quote_credentials()
    return bool(k and v)


def _quote_keys() -> tuple:
    """시세용 앱키/시크릿만. 값은 절대 로그에 남기지 않는다."""
    k, v, _mock, _label = _quote_credentials()
    return k, v


def _ensure_quote_token(client: httpx.Client) -> str:
    """시세용 access token — 24h 캐시(HantuBroker 와 동일 정책), 만료 10분 전 재발급.
    실패 시 '' 반환(호출측이 정직하게 빈 캔들 + 사유 처리). 예외를 밖으로 던지지 않는다.
    """
    now = time.time()
    base = _quote_base()
    if base != _quote_state["base"]:
        # 도메인이 바뀌면(env 변경) 기존 토큰 무효 — 재발급
        _quote_state.update({"token": "", "expires_at": 0.0, "base": base})
    if _quote_state["token"] and (_quote_state["expires_at"] - now) > 600:
        return _quote_state["token"]
    if (now - _quote_state["last_fail_at"]) < _QUOTE_FAIL_COOLDOWN_SEC:
        return ""  # 직전 발급 실패 — 쿨다운 중(KIS 는 1분 내 재발급을 거부)
    app_key, app_secret = _quote_keys()
    if not app_key or not app_secret:
        return ""
    try:
        res = client.post(f"{base}/oauth2/tokenP", json={
            "grant_type": "client_credentials",
            "appkey": app_key,
            "appsecret": app_secret,
        })
        body = res.json() if res.status_code == 200 else {}
    except Exception:  # noqa: BLE001 — 네트워크/파싱 실패 = 토큰 없음(정직 처리)
        body = {}
    token = str(body.get("access_token") or "")
    if not token:
        _quote_state["last_fail_at"] = now
        return ""
    _quote_state["token"] = token
    _quote_state["expires_at"] = now + int(body.get("expires_in") or 86400)
    return token


def _minute_page(client: httpx.Client, token: str, symbol: str, hhmmss: str):
    """FHKST03010200 1회 호출 — 기준시각(hhmmss) 이전 당일 1분봉 최대 30행.

    반환: output2 행 리스트(성공), None(실패). rate-limit(EGW00201)은 백오프 후
    최대 2회 재시도. 앱키/시크릿 값은 로그에 출력하지 않는다.
    """
    app_key, app_secret = _quote_keys()
    headers = {
        "authorization": f"Bearer {token}",
        "appkey": app_key,
        "appsecret": app_secret,
        "tr_id": TR_ID_MINUTE_CANDLES,
        "custtype": "P",
        "Content-Type": "application/json; charset=utf-8",
    }
    # KIS 2026 개정 파라미터명 신·구 병행 전송 (get_quote 와 동일 이슈)
    params = {
        "FID_COND_MRKT_DIV_CODE": "J",
        "FID_COND_MRKT_DIV_CD": "J",
        "FID_INPUT_ISCD": symbol,
        "FID_INPUT_HOUR_1": hhmmss,
        "FID_PW_DATA_INCU_YN": "Y",  # 기준시각 이전(당일 과거) 데이터 포함
        "FID_ETC_CLS_CODE": "",
    }
    for attempt in range(3):
        try:
            res = client.get(f"{_quote_base()}{PATH_MINUTE_CANDLES}",
                             headers=headers, params=params)
            data = res.json()
        except Exception:  # noqa: BLE001 — 네트워크/파싱 실패 = 페이지 실패
            return None
        if str(data.get("rt_cd", "")) == "0":
            return data.get("output2") or []
        if HantuBroker._is_rate_limited(data) and attempt < 2:
            time.sleep(HantuBroker._retry_backoff(attempt))
            continue
        return None  # 일반 거절(TR 미지원/파라미터 오류 등) — 재시도해도 동일
    return None


def _aggregate_minute_rows(rows, interval_min: int, count: int):
    """KIS 1분봉 행(output2)을 interval_min 분봉으로 집계·정규화.

    - 버킷: 분(minute-of-day) 기준 floor — KRX 개장 09:00(540분)은 1/3/5/10/15/30/60
      전부의 배수라 자연히 09:00 정렬이 된다.
    - OHLCV: open=버킷 내 첫 1분봉 시가, close=마지막 1분봉 종가,
      high/low=최대/최소, volume=합.
    - 중복 행(연속조회 페이지 겹침)은 (일자, 시각) 키로 제거.
    반환: 시간 오름차순 [{date, time, open, high, low, close, volume}] (뒤에서 count개)
    """
    seen = set()
    parsed = []
    for row in rows or []:
        d = str(row.get("stck_bsop_date", "")).strip()
        t = str(row.get("stck_cntg_hour", "")).strip()
        if len(d) != 8 or len(t) < 4 or not d.isdigit() or not t[:4].isdigit():
            continue  # 형식 불량 행은 버린다(§178 — 추측으로 채우지 않음)
        key = (d, t[:6])
        if key in seen:
            continue
        seen.add(key)
        try:
            parsed.append({
                "date": d,
                "hhmm": t[:4],
                "open": float(row.get("stck_oprc") or 0),
                "high": float(row.get("stck_hgpr") or 0),
                "low": float(row.get("stck_lwpr") or 0),
                "close": float(row.get("stck_prpr") or 0),
                "volume": int(float(row.get("cntg_vol") or 0)),
            })
        except (TypeError, ValueError):
            continue

    parsed.sort(key=lambda r: (r["date"], r["hhmm"]))

    buckets = {}   # (date, bucket_min) → aggregate
    order = []
    for r in parsed:
        minute_of_day = int(r["hhmm"][:2]) * 60 + int(r["hhmm"][2:4])
        bucket_min = (minute_of_day // interval_min) * interval_min
        key = (r["date"], bucket_min)
        agg = buckets.get(key)
        if agg is None:
            buckets[key] = {
                "date": r["date"], "bucket_min": bucket_min,
                "open": r["open"], "high": r["high"],
                "low": r["low"], "close": r["close"],
                "volume": r["volume"],
            }
            order.append(key)
        else:
            agg["high"] = max(agg["high"], r["high"])
            agg["low"] = min(agg["low"], r["low"])
            agg["close"] = r["close"]  # parsed 는 시간 오름차순 — 마지막 종가
            agg["volume"] += r["volume"]

    out = []
    for key in sorted(order):
        a = buckets[key]
        d, m = a["date"], a["bucket_min"]
        out.append({
            "date": f"{d[0:4]}-{d[4:6]}-{d[6:8]}",
            "time": f"{m // 60:02d}:{m % 60:02d}",
            "open": a["open"],
            "high": a["high"],
            "low": a["low"],
            "close": a["close"],
            "volume": a["volume"],
        })
    return out[-max(1, count):]


def _prev_minute_hhmmss(hhmmss: str) -> str:
    """'093000' → '092900'. 연속조회 다음 페이지 기준시각."""
    h, m = int(hhmmss[0:2]), int(hhmmss[2:4])
    total = h * 60 + m - 1
    if total < 0:
        total = 0
    return f"{total // 60:02d}{total % 60:02d}00"


def fetch_minute_candles(symbol: str, interval_min: int = 1, count: int = 120) -> dict:
    """KIS 주식당일분봉조회(FHKST03010200) → 정규화 분봉 캔들.

    Args:
        symbol: 종목코드 6자리 (예: "005930")
        interval_min: 1|3|5|10|15|30|60 (분)
        count: 최대 캔들 수 (상한 120)

    Returns:
        {"candles": [{date, time, open, high, low, close, volume} ... 시간 오름차순],
         "notice": str}  # 당일 한정 안내 또는 빈 데이터/실패 사유 (§178 정직 처리)

    - KIS 이 TR 은 **당일(장중) 1분봉만** 제공 — 과거 일자 분봉을 합성하지 않는다.
    - 키 미설정/토큰 실패/장외 빈 응답 → 빈 candles + 사유 notice. mock 캔들 금지.
    - 실자금 주문 경로와 무관(읽기 전용 시세 TR, 계좌번호 미사용).
    """
    if interval_min not in MINUTE_INTERVALS:
        raise ValueError(f"지원하지 않는 분봉 주기: {interval_min} (지원: {MINUTE_INTERVALS})")
    count = max(1, min(int(count), _MINUTE_CANDLE_MAX_COUNT))

    app_key, app_secret = _quote_keys()
    if not app_key or not app_secret:
        return {"candles": [],
                "notice": "KIS API 키 미설정(KIS_APP_KEY 또는 KIS_REAL_APP_KEY_A/KIS_MOCK_APP_KEY_B) — 분봉 시세를 제공할 수 없습니다"}

    rows = []
    with httpx.Client(timeout=10) as client:
        token = _ensure_quote_token(client)
        if not token:
            return {"candles": [],
                    "notice": "KIS 토큰 발급 실패 — 앱키/시크릿·네트워크·토큰 발급 rate-limit 확인"}

        # 기준시각: 지금(장중) 또는 장마감 시각(153000) — 미래 시각 조회 방지
        now_hhmmss = time.strftime("%H%M%S")
        query_hhmmss = min(now_hhmmss, _KRX_CLOSE_HHMMSS)

        # 필요한 1분봉 수(요청 구간)만 연속조회 — 정규장 상한 13페이지
        need_minutes = min(interval_min * count, _MINUTE_MAX_PAGES * _MINUTE_PAGE_ROWS)
        seen_keys = set()
        for page in range(_MINUTE_MAX_PAGES):
            page_rows = _minute_page(client, token, symbol, query_hhmmss)
            if page_rows is None:
                if page == 0:
                    return {"candles": [],
                            "notice": "KIS 분봉 조회 실패 — TR 거절 또는 네트워크 오류(잠시 후 재시도)"}
                break  # 이후 페이지 실패 — 지금까지 모은 실데이터만 사용(합성 금지)
            if not page_rows:
                break  # 더 이상 데이터 없음(개장 전 도달 또는 장외)
            new_rows = 0
            earliest = None
            for row in page_rows:
                k = (str(row.get("stck_bsop_date", "")), str(row.get("stck_cntg_hour", "")))
                if k in seen_keys:
                    continue
                seen_keys.add(k)
                rows.append(row)
                new_rows += 1
                t = str(row.get("stck_cntg_hour", "")).strip()
                if len(t) >= 6 and (earliest is None or t < earliest):
                    earliest = t
            if new_rows == 0:
                break  # 전부 중복 — 진전 없음(무한 루프 방지)
            if len(rows) >= need_minutes:
                break
            if len(page_rows) < _MINUTE_PAGE_ROWS:
                break  # 마지막 페이지(개장까지 도달)
            if earliest is None or earliest <= _KRX_OPEN_HHMMSS:
                break
            query_hhmmss = _prev_minute_hhmmss(earliest)
            if _MINUTE_PAGE_DELAY_SEC > 0:
                time.sleep(_MINUTE_PAGE_DELAY_SEC)  # 레이트리밋 배려

    candles = _aggregate_minute_rows(rows, interval_min, count)
    if not candles:
        return {"candles": [],
                "notice": "당일 체결 데이터 없음(장 운영시간 외 또는 휴장) — 빈 캔들 반환(가짜 생성 금지)"}
    return {"candles": candles,
            "notice": "KIS 당일분봉 — 당일(장중) 데이터만 제공됩니다(과거 일자 분봉 미제공)"}


# ═══════════════════════════════════════════════════════════════════════════
# KIS 국내주식 실시간 호가 (주식현재가 호가/예상체결 TR: FHKST01010200)
#
# ★왜 필요한가★ 내장 모의투자에서 국내주식은 호가창 없이 **현재가 단일가**로만
#   체결됐다(`fill_model='last_price'`). 코인은 업비트 30호가를 실제로 소진하며
#   체결되는데 국내만 그렇지 못했다. 시장가가 현재가에 정확히 체결되면 모의가
#   실전보다 유리해진다 — 체험에서 배운 것이 실전에서 어긋나는 지점이다.
#
# ★시세 조회 전용★ 계좌번호도 hashkey 도 필요 없다. 위 분봉 조회와 같은 키·토큰·
#   도메인 정책을 그대로 쓴다(주문 경로와 완전 분리).
#
# ★정직 정책(§178)★ 키 미설정·토큰 실패·장외 빈 응답이면 **빈 호가 + 사유**를
#   돌려준다. 가짜 호가를 만들지 않는다. 구 구현이 기준가 ±100원에 난수 잔량을
#   채워 가짜 호가창을 그린 전례가 있다.
# ═══════════════════════════════════════════════════════════════════════════

PATH_ASKING_PRICE = "/uapi/domestic-stock/v1/quotations/inquire-asking-price-exp-ccn"
TR_ID_ASKING_PRICE = "FHKST01010200"
#: KIS 국내 호가는 10단계까지 준다.
ASKING_PRICE_LEVELS = 10


def fetch_orderbook(symbol: str) -> dict:
    """KIS 국내주식 10호가. 실패하면 빈 호가 + 사유(가짜 생성 금지).

    Returns:
        {"asks": [{"price", "qty"} …], "bids": […], "available": bool, "notice": str}
        asks 는 낮은 가격부터(최우선 매도호가가 첫 번째),
        bids 는 높은 가격부터(최우선 매수호가가 첫 번째).
    """
    app_key, app_secret = _quote_keys()
    if not app_key or not app_secret:
        return {"asks": [], "bids": [], "available": False,
                "notice": "KIS API 키 미설정(KIS_APP_KEY 또는 KIS_REAL_APP_KEY_A/KIS_MOCK_APP_KEY_B) — 실시간 호가를 제공할 수 없습니다"}

    try:
        with httpx.Client(timeout=10.0) as client:
            token = _ensure_quote_token(client)
            if not token:
                return {"asks": [], "bids": [], "available": False,
                        "notice": "KIS 토큰 발급 실패 — 실시간 호가를 제공할 수 없습니다"}
            headers = {
                "authorization": f"Bearer {token}",
                "appkey": app_key,
                "appsecret": app_secret,
                "tr_id": TR_ID_ASKING_PRICE,
                "custtype": "P",
                "Content-Type": "application/json; charset=utf-8",
            }
            # KIS 2026 개정 파라미터명 신·구 병행 전송 (get_quote 와 동일 이슈)
            params = {"FID_COND_MRKT_DIV_CODE": "J", "FID_COND_MRKT_DIV_CD": "J",
                      "FID_INPUT_ISCD": symbol}
            for attempt in range(3):
                res = client.get(f"{_quote_base()}{PATH_ASKING_PRICE}",
                                 headers=headers, params=params)
                data = res.json()
                if str(data.get("rt_cd", "")) == "0":
                    break
                if HantuBroker._is_rate_limited(data) and attempt < 2:
                    time.sleep(HantuBroker._retry_backoff(attempt))
                    continue
                return {"asks": [], "bids": [], "available": False,
                        "notice": f"KIS 호가 조회 거절 — {data.get('msg1') or '사유 미상'}"}
            else:
                return {"asks": [], "bids": [], "available": False,
                        "notice": "KIS 호가 조회 반복 실패(요청 제한)"}
    except Exception:  # noqa: BLE001 — 네트워크/파싱 실패 = 호가 없음(정직 처리)
        return {"asks": [], "bids": [], "available": False,
                "notice": "KIS 호가 조회 실패(네트워크)"}

    out = data.get("output1") or {}

    def _levels(price_key: str, qty_key: str) -> list:
        rows = []
        for i in range(1, ASKING_PRICE_LEVELS + 1):
            try:
                price = float(out.get(f"{price_key}{i}") or 0)
                qty = float(out.get(f"{qty_key}{i}") or 0)
            except (TypeError, ValueError):
                continue
            # ★0 은 담지 않는다★ 시간대에 따라 일부 또는 전 단계가 0 으로 온다.
            #   (실측 2026-08-24: 08:37 시간외 종가매매 중에는 3단계가 왔고,
            #    08:54 장전에는 0단계였다.) 그대로 담으면 '0원에 무한 물량' 이라는
            #   가짜 호가창이 된다.
            if price > 0 and qty > 0:
                rows.append({"price": price, "qty": qty})
        return rows

    asks = _levels("askp", "askp_rsqn")
    bids = _levels("bidp", "bidp_rsqn")
    if not asks and not bids:
        return {"asks": [], "bids": [], "available": False,
                "notice": "호가 없음(장 운영시간 외 또는 휴장) — 빈 호가 반환(가짜 생성 금지)"}
    return {"asks": asks, "bids": bids, "available": True,
            "notice": f"KIS 실시간 {ASKING_PRICE_LEVELS}호가"}


# ═══════════════════════════════════════════════════════════════════════════
# KIS 국내주식 현재가 (주식현재가 시세 TR: FHKST01010100) — 시세 조회 전용
#
# ★왜 필요한가★ 내장 모의투자의 국내 실시간 시세는 KIS WebSocket 캐시
#   (`live_price_cache`)에서만 왔다. 구독이 없으면 캐시가 비고 FDR **일봉**으로
#   떨어진다. 그래서 **장중인데도 전일 종가로 체결**됐다(2026-08-24 09:07 실측:
#   출처 fdr_daily, delayed=True). 체험 고객은 어제 가격으로 오늘 매매한 셈이다.
#
#   WS 는 구독 종목 수 제한이 있고 구독하지 않은 종목은 영원히 캐시가 비어 있다.
#   REST 는 종목 제한이 없다 — 둘은 대체가 아니라 보완이다.
#
# ★위 호가 조회와 같은 계약★ 계좌번호·hashkey 불필요, 주문 TR 아님, 같은 키·토큰·
#   도메인 정책. 실패하면 0원 + 사유(가짜 시세 금지, §178).
# ═══════════════════════════════════════════════════════════════════════════

PATH_CURRENT_PRICE = "/uapi/domestic-stock/v1/quotations/inquire-price"
TR_ID_CURRENT_PRICE = "FHKST01010100"


def fetch_quote(symbol: str) -> dict:
    """KIS 국내주식 현재가. 실패하면 price=0 + 사유(가짜 시세 금지).

    Returns:
        {"price", "change_pct", "volume", "open", "high", "low",
         "available": bool, "notice": str}
        조회되지 않은 항목은 ``None`` 이다 — 0 으로 메우면 '보합·거래량 0' 이라는
        거짓이 된다.
    """
    empty = {"price": 0.0, "change_pct": None, "volume": None,
             "open": None, "high": None, "low": None, "available": False}

    app_key, app_secret = _quote_keys()
    if not app_key or not app_secret:
        return {**empty, "notice": "KIS API 키 미설정(KIS_APP_KEY 또는 "
                                   "KIS_REAL_APP_KEY_A/KIS_MOCK_APP_KEY_B) "
                                   "— 실시간 현재가를 제공할 수 없습니다"}
    try:
        with httpx.Client(timeout=10.0) as client:
            token = _ensure_quote_token(client)
            if not token:
                return {**empty, "notice": "KIS 토큰 발급 실패 — 실시간 현재가를 제공할 수 없습니다"}
            headers = {
                "authorization": f"Bearer {token}",
                "appkey": app_key,
                "appsecret": app_secret,
                "tr_id": TR_ID_CURRENT_PRICE,
                "custtype": "P",
                "Content-Type": "application/json; charset=utf-8",
            }
            # KIS 2026 개정 파라미터명 신·구 병행 전송 (get_quote 와 동일 이슈)
            params = {"FID_COND_MRKT_DIV_CODE": "J", "FID_COND_MRKT_DIV_CD": "J",
                      "FID_INPUT_ISCD": symbol}
            for attempt in range(3):
                res = client.get(f"{_quote_base()}{PATH_CURRENT_PRICE}",
                                 headers=headers, params=params)
                data = res.json()
                if str(data.get("rt_cd", "")) == "0":
                    break
                if HantuBroker._is_rate_limited(data) and attempt < 2:
                    time.sleep(HantuBroker._retry_backoff(attempt))
                    continue
                return {**empty,
                        "notice": f"KIS 현재가 조회 거절 — {data.get('msg1') or '사유 미상'}"}
            else:
                return {**empty, "notice": "KIS 현재가 조회 반복 실패(요청 제한)"}
    except Exception:  # noqa: BLE001 — 네트워크/파싱 실패 = 시세 없음(정직 처리)
        return {**empty, "notice": "KIS 현재가 조회 실패(네트워크)"}

    out = data.get("output") or {}

    def _num(key):
        """숫자로 읽히면 값, 아니면 None. **0 으로 메우지 않는다.**"""
        raw = out.get(key)
        if raw in (None, "", "-"):
            return None
        try:
            return float(raw)
        except (TypeError, ValueError):
            return None

    price = _num("stck_prpr") or 0.0
    if price <= 0:
        return {**empty, "notice": "현재가 0 — 거래 정지이거나 장 운영시간 외입니다"}
    return {
        "price": price,
        "change_pct": _num("prdy_ctrt"),
        "volume": _num("acml_vol"),
        "open": _num("stck_oprc"),
        "high": _num("stck_hgpr"),
        "low": _num("stck_lwpr"),
        "available": True,
        "notice": "KIS 실시간 현재가",
    }


# ═══════════════════════════════════════════════════════════════════════════
# KIS 해외주식 현재가 (HHDFS00000300) — 시세 조회 전용
#
# ★왜 필요한가★ 해외주식 모의투자 시세를 Yahoo 공개 차트로 받고 있었는데, 그 값이
#   **전일 종가**였다. 2026-08-24 18:38 실측: Yahoo AAPL 309.35 = KIS 가 주는
#   base(전일종가) 309.35 와 정확히 일치했고, KIS 의 last 는 310.73 이었다.
#   국내에서 FDR 일봉을 쓰던 것과 같은 구조다.
#
# ★지연 여부는 단정하지 않는다(§178)★ KIS 해외 시세는 기본이 지연이고 실시간은
#   별도 신청 사항이다. 응답만으로는 구분할 수 없으므로 호출부가 delayed=True 로
#   표시한다 — 실시간이라고 말하려면 장중에 값이 실제로 움직이는지 확인해야 한다.
#
# 계좌번호·hashkey 불필요. 위 국내 시세 조회와 같은 키·토큰·도메인 정책.
# ═══════════════════════════════════════════════════════════════════════════

PATH_OVERSEAS_PRICE = "/uapi/overseas-price/v1/quotations/price"
TR_ID_OVERSEAS_PRICE = "HHDFS00000300"
#: 거래소 코드 — 종목이 어디 상장인지 모르므로 순차 시도한다(나스닥→뉴욕→아멕스).
OVERSEAS_EXCHANGES = ("NAS", "NYS", "AMS")
#: 심볼 → 거래소 캐시. 한 번 찾으면 다음부터 한 번에 맞춘다.
_overseas_excd: dict = {}


def fetch_overseas_quote(symbol: str, exchange: Optional[str] = None) -> dict:
    """KIS 해외주식 현재가. 실패하면 price=0 + 사유(가짜 시세 금지).

    Returns:
        {"price", "prev_close", "change_pct", "volume", "open", "high", "low",
         "exchange", "available", "notice"}
        조회되지 않은 항목은 ``None`` — 0 으로 메우면 '보합·거래량 0' 이 거짓이 된다.
    """
    empty = {"price": 0.0, "prev_close": None, "change_pct": None, "volume": None,
             "open": None, "high": None, "low": None, "exchange": None,
             "available": False}

    app_key, app_secret = _quote_keys()
    if not app_key or not app_secret:
        return {**empty, "notice": "KIS API 키 미설정 — 해외 실시세를 제공할 수 없습니다"}

    sym = (symbol or "").upper().strip()
    if not sym:
        return {**empty, "notice": "종목 심볼이 비어 있습니다"}

    # ★아는 거래소가 있으면 한 번에 맞춘다★ 모르면 NAS→NYS→AMS 를 순차로
    #   두드려 최대 3배로 부른다. 상장목록이 거래소를 알려주므로 그걸 우선 쓴다.
    hint = (exchange or "").upper().strip() or _overseas_excd.get(sym)
    order = ([hint] + [e for e in OVERSEAS_EXCHANGES if e != hint]) if hint         else list(OVERSEAS_EXCHANGES)
    try:
        with httpx.Client(timeout=10.0) as client:
            token = _ensure_quote_token(client)
            if not token:
                return {**empty, "notice": "KIS 토큰 발급 실패 — 해외 실시세를 제공할 수 없습니다"}
            headers = {
                "authorization": f"Bearer {token}",
                "appkey": app_key,
                "appsecret": app_secret,
                "tr_id": TR_ID_OVERSEAS_PRICE,
                "custtype": "P",
                "Content-Type": "application/json; charset=utf-8",
            }
            last_msg = ""
            for excd in order:
                res = client.get(f"{_quote_base()}{PATH_OVERSEAS_PRICE}", headers=headers,
                                 params={"AUTH": "", "EXCD": excd, "SYMB": sym})
                data = res.json()
                if str(data.get("rt_cd", "")) != "0":
                    last_msg = (data.get("msg1") or "").strip()
                    if HantuBroker._is_rate_limited(data):
                        time.sleep(HantuBroker._retry_backoff(0))
                    continue
                out = data.get("output") or {}

                def _num(key):
                    raw = out.get(key)
                    if raw in (None, "", "-"):
                        return None
                    try:
                        return float(raw)
                    except (TypeError, ValueError):
                        return None

                price = _num("last") or 0.0
                if price <= 0:
                    # 이 거래소에는 없는 심볼이다 — 다음 거래소를 본다.
                    continue
                _overseas_excd[sym] = excd
                return {
                    "price": price,
                    "prev_close": _num("base"),
                    "change_pct": _num("rate"),
                    "volume": _num("tvol"),
                    "open": _num("open"),
                    "high": _num("high"),
                    "low": _num("low"),
                    "exchange": excd,
                    "available": True,
                    "notice": f"KIS 해외 시세({excd})",
                }
    except Exception:  # noqa: BLE001 — 네트워크/파싱 실패 = 시세 없음(정직 처리)
        return {**empty, "notice": "KIS 해외 시세 조회 실패(네트워크)"}

    return {**empty,
            "notice": f"해외 시세 없음 — {last_msg or '상장 거래소를 찾지 못했습니다'}"}
