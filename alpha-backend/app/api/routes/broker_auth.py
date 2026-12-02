from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from app.db.database import get_db
from app.api.deps import get_current_user, get_current_user_optional
from app.models.broker_credential import BrokerCredential
from app.models.models import User
from datetime import datetime

router = APIRouter(prefix="/api/broker", tags=["broker-auth"])

BROKER_LIST = [
    {"code": "kiwoom", "name": "키움증권"},
    {"code": "hantu", "name": "한국투자증권"},
    {"code": "ebest", "name": "LS증권"},
    {"code": "daishin", "name": "대신증권"},
    {"code": "nh", "name": "NH투자증권"},
    {"code": "samsung", "name": "삼성증권"},
    {"code": "mirae", "name": "미래에셋증권"},
    {"code": "toss", "name": "토스증권"},
    {"code": "db", "name": "DB증권"},
]

#: 실전/모의 중 어느 쪽 키인가. 모델 기본값(`paper`)과 같은 두 낱말만 받는다.
TRADING_MODES = ("paper", "real")

#: 두 자격증명 쌍 중 ⟪하나도⟫ 안 온 회에 돌려주는 사유.
#:
#: ★왜 두 쌍인가 (2026-10-17)★ `BrokerCredential` 은 처음부터 칸이 ⟪둘⟫ 이다 —
#: HTS 갈래(`encrypted_login_id`·`encrypted_password`·`encrypted_cert_pw`)와
#: REST(OpenAPI) 갈래(`encrypted_app_key`·`encrypted_app_secret`·`trading_mode`).
#: 그런데 이 라우트는 ★HTS 갈래만★ 받아 왔다(`login_id`·`password` 필수) ⇒ 웹
#: 가입 2/3 단계에서 고객이 적어 넣은 AppKey·AppSecret 은 ★담을 칸이 없어
#: 버려졌다★(`BrokerSetup.tsx` · `App.tsx` 가 `localStorage` 에 증권사 id 한
#: 글자만 남겼다). `go_live_service:143` 은 그 두 칸이 차 있는 것을 ⟪실전 전환
#: 준비⟫ 의 조건으로 읽으므로, 쓰는 길이 0개인 동안에는 ★어느 고객도 그 조건을
#: 못 채웠다★.
#:
#: ★그래서 ⟪섞지 않는다⟫★ AppKey 를 `login_id` 칸에 흘리면 같은 칸을 HTS 아이디로
#: 읽는 쪽(`BrokerLoginModal`·브릿지)과 뜻이 섞인다 — 전용 칸이 이미 있으므로
#: 그럴 이유가 0개다.
CREDENTIAL_PAIR_REQUIRED = (
    "자격증명이 비어 있습니다 — HTS 아이디·비밀번호 또는 AppKey·AppSecret 중 "
    "한 쌍을 보내주세요."
)

#: `trading_mode` 가 두 낱말이 아닌 회. ⟪모르는 값을 실전으로 읽지 않는다⟫.
TRADING_MODE_INVALID = "trading_mode 는 'paper' 또는 'real' 이어야 합니다."


class CredentialCreate(BaseModel):
    broker_code: str
    # ★두 쌍 다 선택이다 — 아래 라우트가 ⟪적어도 한 쌍⟫ 을 센다★
    #   둘을 필수로 두면 REST 갈래가 빈 글자를 보내게 되고, 빈 글자를 암호화해
    #   저장하면 ⟪등록했는데 아무것도 없는 계정⟫ 이 생긴다.
    login_id: str = ""
    password: str = ""
    cert_pw: Optional[str] = ""
    account_no: Optional[str] = ""
    auto_login: bool = False
    # REST(OpenAPI) 갈래 — 한국투자·NH·삼성·미래에셋·토스·DB금융투자
    app_key: str = ""
    app_secret: str = ""
    trading_mode: Optional[str] = None

class CredentialResponse(BaseModel):
    id: int
    broker_code: str
    broker_name: str
    account_no: Optional[str]
    auto_login: bool
    last_login_at: Optional[datetime]

@router.get("/list")
async def get_broker_list():
    return {"brokers": BROKER_LIST}

@router.post("/credentials")
async def save_credentials(
    data: CredentialCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    has_hts = bool(data.login_id and data.password)
    has_rest = bool(data.app_key and data.app_secret)
    if not has_hts and not has_rest:
        raise HTTPException(status_code=422, detail=CREDENTIAL_PAIR_REQUIRED)
    if data.trading_mode is not None and data.trading_mode not in TRADING_MODES:
        raise HTTPException(status_code=422, detail=TRADING_MODE_INVALID)

    existing = db.query(BrokerCredential).filter(
        BrokerCredential.user_id == current_user.id,
        BrokerCredential.broker_code == data.broker_code,
    ).first()
    if existing:
        # ★안 보낸 쌍은 ⟪지우지 않는다⟫★ 한 증권사에 HTS 와 REST 를 다 걸어 둔
        #   고객이 한쪽만 다시 저장했을 때 다른 쪽이 빈 글자로 덮이면, 그 고객은
        #   ⟪저장했는데 연결이 끊긴⟫ 것을 겪는다.
        if has_hts:
            existing.encrypted_login_id = BrokerCredential.encrypt(data.login_id)
            existing.encrypted_password = BrokerCredential.encrypt(data.password)
            existing.encrypted_cert_pw = BrokerCredential.encrypt(data.cert_pw or "")
        if has_rest:
            existing.encrypted_app_key = BrokerCredential.encrypt(data.app_key)
            existing.encrypted_app_secret = BrokerCredential.encrypt(data.app_secret)
        if data.trading_mode is not None:
            existing.trading_mode = data.trading_mode
        existing.auto_login = data.auto_login
        if data.account_no:
            existing.account_no = data.account_no
        # 비활성(삭제됨)이던 계정에 다시 저장하면 ⟪되살아난다⟫ — 아니면 저장은
        # 됐는데 목록(`is_active == True`)에 안 보여 고객이 또 등록한다.
        existing.is_active = True
    else:
        cred = BrokerCredential(
            user_id=current_user.id,
            broker_code=data.broker_code,
            account_no=data.account_no,
            encrypted_login_id=BrokerCredential.encrypt(data.login_id),
            encrypted_password=BrokerCredential.encrypt(data.password),
            encrypted_cert_pw=BrokerCredential.encrypt(data.cert_pw or ""),
            encrypted_app_key=BrokerCredential.encrypt(data.app_key),
            encrypted_app_secret=BrokerCredential.encrypt(data.app_secret),
            auto_login=data.auto_login,
        )
        if data.trading_mode is not None:
            cred.trading_mode = data.trading_mode
        db.add(cred)
    db.commit()
    return {"status": "ok", "message": f"{data.broker_code} 자격증명 저장됨"}

@router.get("/credentials")
async def get_credentials(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    creds = db.query(BrokerCredential).filter(
        BrokerCredential.user_id == current_user.id,
        BrokerCredential.is_active == True,
    ).all()
    result = []
    for c in creds:
        broker_name = next((b["name"] for b in BROKER_LIST if b["code"] == c.broker_code), c.broker_code)
        # ★보안 — 값·앞자리를 한 글자도 싣지 않는다★ 싣는 것은 ⟪있는가 없는가⟫ 두
        #   참거짓뿐이다. 이 저장소는 시크릿 값을 화면·로그에 내지 않는다.
        #   ⟪왜 필요한가⟫ 종전 여섯 칸만으로는 「증권사 자동로그인」 목록이
        #   ⟪HTS 아이디만 저장된 계정⟫ 과 ⟪API 키가 저장된 계정⟫ 을 같은 모양으로
        #   그렸다 — `go_live_service` 가 ⟪실전 전환 준비⟫ 의 조건으로 읽는 것은
        #   `encrypted_app_key`·`encrypted_app_secret` 쪽이라, 고객은 무엇이 모자라
        #   그 조건이 안 차는지 가릴 길이 0곳이었다.
        result.append({
            "id": c.id,
            "broker_code": c.broker_code,
            "broker_name": broker_name,
            "account_no": c.account_no,
            "auto_login": c.auto_login,
            "last_login_at": c.last_login_at,
            "has_api_key": bool(c.encrypted_app_key and c.encrypted_app_secret),
            "has_hts_login": bool(c.encrypted_login_id),
        })
    return {"credentials": result}

@router.delete("/credentials/{cred_id}")
async def delete_credential(
    cred_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cred = db.query(BrokerCredential).filter(
        BrokerCredential.id == cred_id,
        BrokerCredential.user_id == current_user.id,
    ).first()
    if not cred:
        raise HTTPException(status_code=404, detail="Not found")
    cred.is_active = False
    db.commit()
    return {"status": "ok"}

class BrokerTestRequest(BaseModel):
    broker_code: str
    api_key: str = ""
    api_secret: str = ""

#: 이 라우트가 **실제로 확인한 것**. 화면은 이 값으로 문구를 가른다(§178).
#:
#: ★왜 필요한가 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ)★ 이 라우트가 키움을 뺀 모든 증권사에서 하는 일은
#: `len(api_key) >= 16` 과 `api_secret` 이 비었는지, **둘뿐**이다 — 증권사·거래소에는
#: 한 번도 닿지 않는다. 그런데 화면(`Step2Broker`)은 「백엔드가 답했다」는 것만 보고
#: 「연결 성공! **실계좌가 확인되었습니다.**」 라고 적었다. 그것은 fallback 이
#: 「글자 수만 보고 성공」이라 적던 것과 **같은 거짓말**이다.
#: 무엇을 봤는지는 이 라우트만 안다 — 그래서 여기서 말한다.
#:
#: · `account` — 실계좌(또는 그 연결)를 **실제로** 확인했다.
#: · `format`  — 입력 «형식»만 봤다. 증권사에는 닿지 않았다.
#: · `none`    — 아무것도 확인하지 못했다(실패 갈래).
VERIFIED_ACCOUNT = "account"
VERIFIED_FORMAT = "format"
VERIFIED_NONE = "none"


#: 저장하지 않고도 거래소에 «읽기 전용»으로 물어볼 수 있는 자산군 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹).
#:
#: ★왜 코인만인가★ 코인·글로벌 거래소는 키 한 벌만으로 잔고를 물어볼 수 있고
#: (`/api/instances/{id}/crypto-balance` 가 이미 그 길을 쓴다 — READ-ONLY, 주문 0건),
#: 어댑터 생성이 DB·세션에 아무것도 남기지 않는다(`UnifiedRegistry.get_adapter` 의
#: spot/futures 갈래는 생성자에 키를 넣는 것이 전부다). 주식은 **방금 만든 계좌를
#: 읽을 경로가 없다** — `stock-balance` 는 가동 중인 런타임만 읽는다. 그래서 주식은
#: 종전 그대로 「형식까지만」이라고 말한다(지어내지 않는다 · §178).
COIN_ASSET_CLASSES = ("crypto", "spot", "futures")

#: 거래소에 물어본 결과의 갈래.
#: · `ok`          — 거래소가 잔고를 돌려줬다. 실계좌를 본 것이다.
#: · `rejected`    — 거래소가 **이 키를 거부했다**. 키가 틀렸다고 말해도 되는 유일한 갈래.
#: · `unreachable` — 거래소에 닿지 못했거나 답을 알아볼 수 없었다. **키 이야기를 하지 않는다.**
PROBE_OK = "ok"
PROBE_REJECTED = "rejected"
PROBE_UNREACHABLE = "unreachable"

#: 로그인하지 않은 회에 거래소 조회를 **안 한다**고 말하는 한 줄 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ᶜ).
#:
#: ★왜 로그인을 보는가★ 이 라우트는 이 파일에서 **유일하게** `get_current_user` 가
#: 없는 자리다. 글자 수만 세던 동안에는 바깥 영향이 0 이었지만, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹
#: 이후로는 **고객이 보낸 키로 거래소에 실제 요청이 나간다**(잔고 조회 2회 · 각 10초).
#: 로그인 없이 누구나 부를 수 있고 횟수 제한도 없으므로, 바깥에서 이 서버를
#: ⑴ 키가 살았는지 익명으로 확인하는 판으로 쓰거나 ⑵ 이 제품의 IP 로 거래소를
#: 두드리는 통로로 쓸 수 있다. 거래소가 그 IP 를 막으면 **실제로 쓰는 고객의**
#: 잔고 조회가 함께 막힌다.
#:
#: ★그렇다고 로그인 전 고객을 막지는 않는다★ 이 화면(`Step2Broker`)은 로그인 전에도
#: 열린다(계좌 만들기만 `getAuthToken()` 뒤에 있다). 401 로 끊으면 「백엔드 응답
#: 오류 (401)」만 보게 된다 — 그래서 **거절하지 않고**, 조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹ 이전과
#: 똑같이 「형식까지만」이라고 정직하게 답한다(§178 — 안 한 조회를 했다고 하지 않는다).
LOGIN_REQUIRED_FOR_PROBE_MESSAGE = (
    "로그인 전에는 입력 «형식»까지만 확인합니다 — 거래소에 이 키로 잔고를 물어보는 "
    "조회는 로그인한 뒤에만 나갑니다. 키가 틀렸다는 뜻은 아닙니다."
)

#: 거래소가 «키를 거부했다» 고 읽어도 되는 예외 이름(ccxt 계열).
#: ccxt 의 `PermissionDenied`·`AccountSuspended` 는 `AuthenticationError` 의 하위라
#: MRO 를 훑으면 함께 걸린다. 반대로 `NetworkError`·`RequestTimeout`·`InvalidNonce` 는
#: 여기 없다 — 거래소가 답을 못 준 것을 「키가 틀렸다」로 적으면 멀쩡한 고객을 막는다.
_REJECT_EXC_NAMES = frozenset({
    "AuthenticationError", "PermissionDenied", "AccountSuspended",
})
#: 국내 코인 어댑터(업비트·빗썸·코인원)는 httpx 로 `raise_for_status()` 한다 —
#: 그 예외의 `response.status_code` 가 인증 거부를 말한다.
_REJECT_HTTP_STATUSES = frozenset({401, 403})


def classify_probe_error(exc: BaseException) -> str:
    """거래소 조회가 던진 예외를 «키 거부» 와 «못 닿음» 으로 가른다(순수).

    ★모르면 «못 닿음» 이다★ 이 갈래는 화면에서 고객을 막지 않는다(형식까지만 확인).
    거꾸로 틀리면(못 닿은 것을 거부라고 적으면) 키가 멀쩡한 고객이 계좌를 못 만든다.
    """
    # 어댑터가 «이건 키 거부다» 라고 스스로 판정해 실어 보낸 경우.
    #   ★HTTP 상태로는 못 가르는 거래소가 있다★ 빗썸은 키가 틀려도 200 을 주고,
    #   본문 코드(`status`)만이 거부를 말한다(`BithumbAPIError.is_auth_rejected`).
    #   어댑터가 True 를 실어 보낸 것만 믿는다 — 없으면 종전 규칙 그대로다.
    if getattr(exc, "is_auth_rejected", False) is True:
        return PROBE_REJECTED

    status = getattr(getattr(exc, "response", None), "status_code", None)
    if isinstance(status, int) and status in _REJECT_HTTP_STATUSES:
        return PROBE_REJECTED
    for klass in type(exc).__mro__:
        if klass.__name__ in _REJECT_EXC_NAMES:
            return PROBE_REJECTED
    return PROBE_UNREACHABLE


def redact_secrets(text: str, *secrets: str, limit: int = 180) -> str:
    """거래소가 한 말에서 고객의 키·시크릿을 지우고 길이를 자른다(순수).

    ★거래소 응답은 요청 파라미터를 그대로 되울리는 일이 있다★ 그것을 그대로 화면과
    로그에 실으면 고객의 키가 새어 나간다(보안 원칙: 시크릿 값 출력 금지).
    """
    out = (text or "").strip()
    for sec in secrets:
        s = (sec or "").strip()
        # 너무 짧은 값을 지우면 멀쩡한 문장이 통째로 뭉개진다.
        if len(s) >= 8:
            out = out.replace(s, "***")
    out = " ".join(out.split())
    if len(out) > limit:
        out = out[:limit] + "…"
    return out


async def _probe_coin_account(
    broker_code: str, asset_class: str, api_key: str, api_secret: str,
) -> tuple:
    """거래소에 **잔고만** 한 번 물어본다 — 저장 0건 · 주문 0건 (READ-ONLY).

    돌려주는 것: `(갈래, 고객이 읽을 한 줄)`.

    ★키를 저장하지 않는다★ 여기서 만드는 어댑터는 DB 에 아무것도 남기지 않고
    (`get_adapter` 의 코인 갈래는 생성자에 키를 넣는 것이 전부), 호출이 끝나면 닫는다.
    ★모의 어댑터의 잔고는 실잔고가 아니다★ 그래서 `is_mock=False` 로 만들고, 그래도
    모의로 떨어지면 실계좌를 봤다고 말하지 않는다(`crypto-balance` 가 세운 같은 판정).
    """
    import asyncio

    adapter = None
    try:
        if asset_class == "crypto":
            from app.adapters.crypto_factory import get_crypto_exchange
            adapter = get_crypto_exchange(broker_code)
            # connect() 는 실패해도 False 를 돌려줄 뿐 사유를 안 준다 —
            # 사유는 이어지는 get_balance() 가 예외로 말한다(crypto-balance 와 같은 꼴).
            await asyncio.wait_for(adapter.connect(api_key, api_secret), timeout=10)
            balances = await asyncio.wait_for(adapter.get_balance(), timeout=10)
            if not isinstance(balances, list):
                # 모양을 모르는 답을 «확인됨» 으로 읽지 않는다(§178 — 아래 갈래와 같은 규칙).
                return PROBE_UNREACHABLE, "거래소 응답을 알아볼 수 없습니다"
        else:
            from app.adapters.unified_registry import UnifiedRegistry
            adapter = UnifiedRegistry.get_adapter(
                user_id=0,
                broker_type=broker_code,
                is_mock=False,
                api_key=api_key,
                api_secret=api_secret,
                asset_class=asset_class,
            )
            if adapter is None:
                return PROBE_UNREACHABLE, "이 거래소에 닿을 어댑터가 없습니다"
            if getattr(adapter, "_mock", False):
                return PROBE_UNREACHABLE, "모의 어댑터라 실잔고를 보지 못했습니다"
            balance = await asyncio.wait_for(adapter.get_balance(), timeout=10)
            if not isinstance(balance, dict):
                # 모양을 모르는 답을 «확인됨» 으로 읽지 않는다(§178).
                return PROBE_UNREACHABLE, "거래소 응답을 알아볼 수 없습니다"
        return PROBE_OK, ""
    except Exception as e:  # noqa: BLE001
        return classify_probe_error(e), redact_secrets(
            f"{type(e).__name__}: {e}", api_key, api_secret)
    finally:
        if adapter is not None:
            closer = getattr(adapter, "close", None) or getattr(adapter, "disconnect", None)
            if closer is not None:
                try:
                    await closer()
                except Exception:  # noqa: BLE001
                    pass

@router.post("/test")
async def test_broker_credentials(
    data: BrokerTestRequest,
    current_user: User | None = Depends(get_current_user_optional),
):
    """증권사 API 키 검증.

    - kiwoom: bridge /health 로 OCX 연결 검증
    - 한투/이베스트/삼성 등: 토큰 발급 시도 (간이 검증)
    - 그 외: API 키 형식 검증

    응답의 `verified` 는 **무엇을 확인했는지**를 말한다(위 상수 주석) — 화면이
    「실계좌가 확인되었습니다」를 적어도 되는지는 그 값으로만 갈린다.
    """
    import httpx as _httpx

    # 키움: bridge /health 호출
    if data.broker_code == "kiwoom":
        try:
            async with _httpx.AsyncClient(timeout=3) as client:
                r = await client.get("http://localhost:5000/health")
                if r.status_code == 200:
                    j = r.json()
                    connected = bool(j.get("connected", False))
                    return {
                        "ok": connected,
                        "broker": "kiwoom",
                        "account": j.get("account_no"),
                        # bridge 가 «연결됨» 이라 답한 경우에만 실계좌를 본 것이다.
                        "verified": VERIFIED_ACCOUNT if connected else VERIFIED_NONE,
                        "message": "연결됨" if connected else "OCX 미연결 — ASTx 로그인 필요",
                    }
        except Exception as e:
            return {"ok": False, "broker": "kiwoom", "verified": VERIFIED_NONE, "message": f"bridge 미가동: 핀큐AI EXE 를 실행해주세요"}
        return {"ok": False, "broker": "kiwoom", "verified": VERIFIED_NONE, "message": "bridge 응답 없음"}

    # 형식 검증 (실제 호출은 각 증권사별 어댑터 필요)
    if not data.api_key or len(data.api_key) < 16:
        return {"ok": False, "broker": data.broker_code, "verified": VERIFIED_NONE, "message": "App Key 형식이 올바르지 않습니다 (최소 16자)"}
    if not data.api_secret and data.broker_code != "mock":
        return {"ok": False, "broker": data.broker_code, "verified": VERIFIED_NONE, "message": "App Secret 이 필요합니다"}

    # ── 코인·글로벌 거래소: 저장 «전»에 거래소에 한 번 물어본다 (조각 ㋐-2ᵃ⁵ᵃ′ᵃ¹) ──
    #   종전에는 여기까지 온 모든 증권사가 「키 형식 OK」였다 — 고객은 [연결 테스트] 를
    #   눌러도 그 키가 **진짜 되는 키인지** 끝내 알 수 없었고, 계좌를 만들고 나서야
    #   잔고가 안 읽히는 것으로 알았다. 코인 계열은 이미 잔고를 물어보는 길이 있다.
    from app.adapters.unified_registry import UnifiedRegistry
    _ac = UnifiedRegistry.asset_class_for(data.broker_code)
    if _ac in COIN_ASSET_CLASSES:
        # ★거래소로 나가는 유일한 자리 — 여기만 로그인을 본다★
        #   (형식 검증·키움 bridge 갈래는 바깥으로 안 나가므로 종전 그대로 열려 있다.)
        if current_user is None:
            return {
                "ok": True,
                "broker": data.broker_code,
                "verified": VERIFIED_FORMAT,
                "message": LOGIN_REQUIRED_FOR_PROBE_MESSAGE,
            }
        verdict, detail = await _probe_coin_account(
            data.broker_code, _ac, data.api_key, data.api_secret)
        if verdict == PROBE_OK:
            return {
                "ok": True,
                "broker": data.broker_code,
                "verified": VERIFIED_ACCOUNT,
                "message": "실계좌 확인 — 거래소가 이 키로 잔고를 돌려주었습니다 (조회만 했고 주문은 내지 않았습니다).",
            }
        if verdict == PROBE_REJECTED:
            # ★거래소가 «거부했다» 고 말한 경우에만 키 이야기를 한다★
            return {
                "ok": False,
                "broker": data.broker_code,
                "verified": VERIFIED_NONE,
                "message": (
                    "거래소가 이 키를 거부했습니다 — 키·시크릿과 거래소의 조회 권한·"
                    f"허용 IP 설정을 확인해주세요. (거래소 응답: {detail})"
                    if detail else
                    "거래소가 이 키를 거부했습니다 — 키·시크릿과 거래소의 조회 권한·"
                    "허용 IP 설정을 확인해주세요."
                ),
            }
        # 못 닿았다 — **키가 틀렸다고 말하지 않는다.** 종전과 같은 「형식까지만」이고,
        # 화면도 종전처럼 고객을 막지 않는다(경고 문구 · 확인 버튼은 그대로 열린다).
        return {
            "ok": True,
            "broker": data.broker_code,
            "verified": VERIFIED_FORMAT,
            "message": (
                "거래소에 닿지 못해 입력 «형식»까지만 확인했습니다 — 키가 틀렸다는 뜻은 "
                f"아닙니다. (사유: {detail})" if detail else
                "거래소에 닿지 못해 입력 «형식»까지만 확인했습니다 — 키가 틀렸다는 뜻은 아닙니다."
            ),
        }

    return {
        "ok": True,
        "broker": data.broker_code,
        # ★여기가 «형식» 이다★ 위 두 줄(글자 수·빈 칸)이 본 전부다.
        "verified": VERIFIED_FORMAT,
        "message": "키 형식 OK (실제 발급 검증은 백엔드 어댑터 등록 후)",
    }


@router.get("/session-status")
async def session_status():
    return {
        "connected": False,
        "broker": None,
        "account": None,
        "message": "브릿지 연결 대기 중"
    }
