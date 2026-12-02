"""무료체험 온보딩 API 라우터"""
import json
import random
import re
import string
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_current_user
from app.db.database import get_db
from app.models.models import User, License, TrialRegistration
from app.core.security import get_password_hash, create_access_token, create_refresh_token
from app.services.license_service import (
    create_license,
    get_active_license,
    upgrade_subscription,
    check_expiry_status,
    renew_license,
    kst_date_str,
    kst_datetime_str,
)
from app.services.notification_service import send_welcome_notification
from app.services.telegram_alert import send_trial_alert
from app.services.trial_bulk_extend import InvalidUntilDate, bulk_extend_trials
from app.services import lead_spam_guard
from app.services.account_provision import ensure_user_account
from app.services.auth_service import resolve_user_by_email

router = APIRouter(prefix="/api/v1/trial", tags=["Trial"])


def _log_access(request: Request | None, event: str, *, user_id=None) -> None:
    """접속 로그(AccessLog) 1행 기록 — best-effort.

    ★왜 생겼나(2026-09-30 · 조각 ᵈʳᵛ-ᵗʳˡᵃᶜˡ)★ `/api/v1/trial/register` 는 홈페이지
    신청서(`_homepage_cafe24/trial.php` · `js/alpha-trial.js` · `doc/experience.php` ·
    `alpha-web-trading/src/components/FreeTrialForm.tsx`)로 들어온 고객에게 **실제
    액세스/리프레시 토큰을 들려 보내는 살아 있는 로그인 길**이다. 그런데
    `record_access` 호출이 **0건**이었다 — 데스크톱 `/api/auth/register` 와
    `/api/auth/trial-signup` 은 둘 다 같은 자리에 `login` 을 적는데(`auth.py:56`·`:224`)
    같은 일을 하는 이 길만 안 적었다.

    그래서 홈페이지로 가입한 고객의 「내 기록 › 접속」에는 **가입한 그 순간**이 0건이고,
    `/api/auth/refresh` 가 적는 「토큰 갱신」만 줄줄이 서서 «이 세션이 언제·어느 기기·
    어느 IP 에서 시작됐나» 를 가를 단서가 없었다. 비밀번호 세 자리(ᵈʳᵛ-ᵖʷᵃᶜˡᵒᵍ)·
    로그아웃(ᵈʳᵛ-ˡᵒᵍᵒᵘᵗᵃᶜˡ)·이메일 변경(ᵈʳᵛ-ᵉᵐᵃⁱˡᵃᶜˡ)·소셜(ᵈʳᵛ-ˢᵒᶜᵃᶜˡ)과 **같은 꼴**이다:
    읽는 쪽은 이름표까지 다 갖춰 놓고(`accessEventLabel('login') === '로그인'`)
    적는 쪽만 0곳이었다.

    ★기록 실패가 무료체험 신청을 절대 막지 않는다★ auth.py `_log_access` 와 같은
    모양으로 전부 삼킨다. 원문 IP 는 저장되지 않고 해시+앞2옥텟만 남는다.
    """
    try:
        from app.api.routes.access_logs import record_access_from_request
        record_access_from_request(request, event=event, user_id=user_id)
    except Exception:  # noqa: BLE001 — 접속 로그 기록이 무료체험 신청을 깨선 안 된다
        pass


# ──────────────────────────────────────────────────────────
# Schemas
# ──────────────────────────────────────────────────────────

class TrialRegisterRequest(BaseModel):
    full_name: str
    investment_amount: str
    phone: str
    broker: str  # 키움증권 / 한국투자증권 / 미래에셋 / NH투자증권 / etc
    email: Optional[str] = None  # 선택 입력 — 미입력 시 phone 기반 자동 생성
    # ── 유입 출처 귀속(선택) — 방문 비콘/랜딩페이지가 전달 (2026-07) ─────────────
    utm_source: Optional[str] = None
    utm_medium: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_term: Optional[str] = None
    utm_content: Optional[str] = None
    referrer: Optional[str] = None
    session_id: Optional[str] = None
    # ── 허니팟(선택) — 사람은 볼 수 없는 칸(`trial.php:418`). 값이 차 있으면 봇이다.
    #   ★안 보내도 동작이 한 줄도 안 달라진다★ 옛 페이지·데스크톱·폰은 이 칸이 없다.
    website_url: Optional[str] = None
    # ── 제출 시각(선택) — 폼을 연 시각(유닉스 타임스탬프, `trial.php:431` 의
    #   `_form_loaded` 히든 칸). 값이 있고 너무 가까우면 걸린다(`lead_spam_guard`).
    #   ★안 보내도 동작이 한 줄도 안 달라진다★ 옛 페이지·데스크톱·폰은 이 칸이 없다.
    form_loaded: Optional[int] = None
    # ── 랜딩 규칙 맥락(선택) — 2026-08-25 ────────────────────────────────────
    # 랜딩에서 규칙을 만들고 실제 시세로 확인까지 해 본 사람의 맥락을 상담으로 넘긴다.
    # 지금까지는 무료체험 페이지에 '보여주기만' 하고 신청서에는 담기지 않아, 상담원이
    # "이 분이 무엇을 보고 왔는지" 를 전혀 알 수 없었다.
    # ★전부 선택값이고, 서버가 화이트리스트로 다시 거른다★ (브라우저 값을 믿지 않는다)
    rule_asset: Optional[str] = None
    rule_entry: Optional[str] = None
    rule_exec: Optional[str] = None
    rule_risk: Optional[str] = None
    rule_entry2: Optional[str] = None
    rule_win: Optional[int] = None
    rule_strict: Optional[str] = None
    rule_market: Optional[str] = None
    rule_market_name: Optional[str] = None
    rule_days: Optional[int] = None
    rule_hits: Optional[int] = None
    rule_scan: Optional[int] = None
    rule_splits: Optional[int] = None   # 분할 매수 횟수(1~20) — 예약매매가 받는 범위와 같다
    rule_px_pct: Optional[float] = None    # 지정가 기준 — 지금 가격 대비 %
    # 화면이 찾아낸 문제(코드 목록, 쉼표 구분). 문장이 아니라 코드만 받는다 —
    # 길이·형식이 흔들리지 않고, 상담 화면에서 같은 말로 풀 수 있다.
    rule_warns: Optional[str] = Field(default=None, max_length=200)
    rule_hold: Optional[float] = None      # 보유선 — 진입가 대비 -N%(손절을 대체)
    rule_ah_first: Optional[float] = None  # 자동보유선 첫 목표 %
    rule_ah_step: Optional[float] = None   # 자동보유선 목표 상향 스텝 %
    rule_ah_scale: Optional[float] = None  # 자동보유선 레벨별 매도 비중 %
    rule_ssell: Optional[int] = None       # 분할 매도 조각 수(1=한 번에)
    rule_ssell_gap: Optional[int] = None   # 분할 매도 간격(초)
    rule_half: Optional[float] = None      # 절반매도 — 평단 대비 +N% (없으면 끄기)
    rule_recur: Optional[int] = None       # 반복매매 사이클 수(0=만료까지 무제한, 없으면 끄기)
    rule_dca_tiers: Optional[int] = None   # 차수 물타기 최대 차수(1=끄기)
    rule_dca_drop: Optional[float] = None  # 다음 차수 트리거 — 직전 체결가 대비 하락 %
    rule_dca_mult: Optional[float] = None  # 차수별 매수금액 배수
    rule_tr_arm: Optional[float] = None   # 추적 손절 발동 %(진입가 대비 최고가)
    rule_tr_dist: Optional[float] = None  # 추적 손절 거리 %(최고가 대비)
    rule_gap: Optional[int] = None      # 분할 매수 간격(초) — 랜딩이 고른 값
    rule_tp: Optional[float] = None     # 목표 수익 %(진입가 대비) — 손절은 짝으로 정해진다
    rule_bar: Optional[str] = None
    rule_from: Optional[str] = None


class TrialRegisterResponse(BaseModel):
    user_id: int
    username: str
    license_key: str
    trial_end: str
    access_token: str
    refresh_token: str
    message: str


class TrialStatusResponse(BaseModel):
    user_id: int
    status: str          # trial / active / expired / locked
    license_type: str
    license_key: str
    trial_end: Optional[str]
    days_left: int
    is_expired: bool


class ConvertRequest(BaseModel):
    user_id: int
    plan: str  # starter / pro / vip


class ConvertResponse(BaseModel):
    user_id: int
    license_key: str
    plan: str
    end_date: str
    message: str


class RenewRequest(BaseModel):
    extra_days: Optional[int] = None  # 미지정 시 기존 플랜 기본 기간으로 갱신


class RenewResponse(BaseModel):
    user_id: int
    license_key: str
    license_type: str
    end_date: str
    message: str


# ──────────────────────────────────────────────────────────
# 헬퍼
# ──────────────────────────────────────────────────────────

def _generate_username(full_name: str) -> str:
    suffix = "".join(random.choices(string.digits, k=5))
    base = full_name.replace(" ", "")[:6]
    return f"{base}{suffix}"


def _generate_temp_password() -> str:
    chars = string.ascii_letters + string.digits + "!@#"
    return "".join(random.choices(chars, k=12))


# ── 랜딩 규칙 맥락 정규화 ────────────────────────────────────────────────────
# 랜딩(finqai.php)의 선택지와 같은 값만 받는다. 여기 없는 값이 오면 **그 항목만 버린다**
# (신청 자체를 막지 않는다 — 상담 참고자료 때문에 가입이 실패하면 본말전도다).
_RULE_ASSET = {"stock", "coin"}
#: 진입 조건. ★지정가 두 종을 더했다★ 예약매매의 **기본** 진입은 지표가 아니라
#  지정가(price_below)인데 랜딩에는 지표 6종뿐이었다.
_RULE_ENTRY = {"rsi", "golden", "volume", "volatility", "bollinger", "macd",
               "px_below", "px_above"}
#: 지정가 기준 — 지금 가격 대비 몇 %. 랜딩 칩과 같은 집합.
_RULE_PX_PCT = {1.0, 3.0, 5.0, 10.0}
#: 절반매도 — 랜딩 칩과 같은 집합(스키마 범위 0.1~100 안에 있다).
#: 분할 매도 — 랜딩 칩과 같은 집합(스키마 1~20 / 0~3600 안에 있다).
#: 보유선 — 랜딩 칩과 같은 집합(스키마 0.1~90 안에 있다).
#  ★손절을 대체한다★ 담을 때 그 사실이 상담 자료에서 드러나야 한다.
_RULE_HOLD = {3.0, 5.0, 10.0, 20.0}
#: 자동보유선 — 랜딩 칩과 같은 집합(스키마 범위 안에 있다).
#  ★셋이 함께여야 계단이 만들어진다★ 하나만 오면 상담 자료에 반쪽 설정이 남는다.
_RULE_AH_FIRST = {2.0, 3.0, 5.0}
_RULE_AH_STEP = {2.0, 3.0, 5.0}
_RULE_AH_SCALE = {20.0, 30.0, 50.0}
_RULE_SSELL = {3, 5, 10}
_RULE_SSELL_GAP = {30, 300, 1800, 3600}
_RULE_HALF = {1.0, 2.0, 3.0, 5.0}
#: 반복매매 사이클 — 0 은 '만료까지 제한 없음' 이다(끄기가 아니다).
_RULE_RECUR = {0, 3, 5, 10}
_RULE_EXEC = {"split", "once", "split5"}
_RULE_RISK = {"both", "target", "trailing", "stop"}
_RULE_STRICT = {"loose", "base", "tight", "custom"}   # custom = 기준값을 직접 조정해 봄
_RULE_BAR = {"day", "week", "month"}   # 랜딩 봉 단위 — 같은 규칙도 주·월봉이면 성격이 다르다
# 분할 매수 간격(초). ★랜딩이 고를 수 있는 값만★ 백엔드 상한은 3600초다.
_RULE_GAP = {30, 300, 1800, 3600}
#: 분할 매수 횟수 — 예약매매(`scheduled_strategy.split_buy_count`)가 받는 범위 그대로.
#  랜딩이 이보다 넓게 고르게 하면, 신청서에 프로그램이 못 돌리는 설정이 담긴다.
_RULE_SPLITS_MIN, _RULE_SPLITS_MAX = 1, 20
#: 추적 손절(트레일링) — 랜딩이 고를 수 있는 값만.
#  ★예약매매는 이 값에 기본값이 없다(nullable)★ 그래서 '기본값' 이 아니라 '고른 값' 이다.
#  랜딩 칩과 같은 집합이어야 상담 자료에 화면에 없던 조합이 들어오지 않는다.
#: 차수 물타기 — 랜딩 칩과 같은 집합. 예약매매 스키마 범위(1~10 / 0~50 / 1~10) 안에 있다.
#  ★셋은 함께여야 뜻이 있다★ 차수만 있고 하락%가 없으면 엔진이 다음 차수를 켜지 않는다.
_RULE_DCA_TIERS = {2, 3, 5, 10}
_RULE_DCA_DROP = {1.0, 2.0, 3.0, 5.0}
_RULE_DCA_MULT = {1.0, 1.5, 2.0}
_RULE_TR_ARM = {0.5, 1.0, 2.0, 3.0}
_RULE_TR_DIST = {0.3, 0.5, 1.0, 2.0}
# 목표/손절 짝. 랜딩이 고를 수 있는 조합만 — 목표만 받고 손절은 여기서 정한다
# (둘을 따로 받으면 화면에 없던 조합이 들어와 상담 자료가 사실과 어긋난다).
_RULE_TP_PAIR = {2.0: 1.5, 3.0: 2.0, 5.0: 3.0, 10.0: 5.0}
_RULE_FROM = {"builder", "check", "scan"}
_RULE_DAYS = {90, 180, 365}
_RULE_MARKET_RE = re.compile(r"^(\d{6}|[A-Z]{1,5}|KRW-[A-Z0-9]{2,12}|[A-Z0-9]{2,20}USDT)$")


# 화면이 찾아낸 문제 코드 — 랜딩·체험 화면이 실제로 띄우는 것만. 모르는 코드는 버린다.
# ★코드와 함께 사람이 읽는 문장도 남긴다★ 어드민에서 코드를 풀어 줄 화면이 아직 없어서,
# 코드만 남기면 상담 담당자가 뜻을 따로 물어야 한다. 여기 한 곳에서 짝을 맞춰 둔다.
_RULE_WARN_TEXT = {
    "ah_replaces": "자동보유선이 목표·절반매도·추적·보유선을 대체함",
    "hold_replaces": "보유선이 손절을 대체함",
    "leverage": "레버리지 자산군 — 이익도 손실도 배로 커짐",
    "min_order": "1회 주문금액이 최소 주문금액에 못 미쳐 거부됨",
    "under_one": "1주 값에 못 미쳐 주문이 나가지 않음",
    "min_sell": "청산 조각이 최소 주문금액에 못 미쳐 그 매도가 거부됨",
    "over_session": "분할 매수가 하루 장에 다 나가지 못함",
    "tier_budget": "투자금으로 차수 물타기를 다 채우지 못함",
    "skipped_fx": "통화가 달라 금액·수량 점검을 건너뜀",
    "min_capital": "지금 투자금으로는 이 설정이 다 돌아가지 않음(필요 최소 투자금 미달)",
}
_RULE_WARNS = set(_RULE_WARN_TEXT)


def build_rule_context(req: "TrialRegisterRequest") -> Optional[str]:
    """신청에 딸려 온 규칙 맥락을 검증해 JSON 문자열로 만든다. 쓸 게 없으면 ``None``.

    ★지어내지 않는다★ 온 값만 담는다. 확인(check)을 안 하고 규칙만 만든 사람은
    규칙 네 칸만 남고, 종목·기간·발생일수는 아예 키가 없다 — 상담 화면에서 '—' 로 보인다.
    """
    ctx: dict = {}

    def _pick(key: str, value: Optional[str], allowed: set) -> None:
        if value and value in allowed:
            ctx[key] = value

    _pick("asset", req.rule_asset, _RULE_ASSET)
    _pick("entry", req.rule_entry, _RULE_ENTRY)
    _pick("exec", req.rule_exec, _RULE_EXEC)
    _pick("risk", req.rule_risk, _RULE_RISK)
    _pick("entry2", req.rule_entry2, _RULE_ENTRY)
    _pick("strict", req.rule_strict, _RULE_STRICT)
    _pick("bar", req.rule_bar, _RULE_BAR)
    _pick("from", req.rule_from, _RULE_FROM)

    # ★화면이 찾아낸 문제★ 아는 코드만 남긴다. 하나도 없으면 키 자체를 넣지 않는다 —
    # 빈 목록은 "문제가 없었다" 로 읽히는데, 화면을 못 본 신청과 구분이 안 된다(§178).
    if req.rule_warns:
        seen: list = []
        for code in str(req.rule_warns).split(","):
            code = code.strip()
            if code in _RULE_WARNS and code not in seen:
                seen.append(code)
        if seen:
            ctx["warns"] = seen
            # 상담 화면이 코드를 못 푸는 동안에도 사람이 바로 읽을 수 있게 한 줄로 남긴다
            ctx["warns_text"] = " · ".join(_RULE_WARN_TEXT[c] for c in seen)

    # 분할 횟수 — 예약매매 스키마(split_buy_count: ge=1, le=20)와 **같은 범위**로 거른다.
    # 여기서 더 넓게 받으면 상담 자료에 프로그램이 못 받는 설정이 남는다.
    if req.rule_splits is not None and _RULE_SPLITS_MIN <= req.rule_splits <= _RULE_SPLITS_MAX:
        ctx["splits"] = int(req.rule_splits)
    # 자동보유선 — 셋이 함께 와야 담는다. 켜면 목표·절반매도·추적·보유선이 쓰이지 않는다.
    if (req.rule_ah_first is not None and req.rule_ah_step is not None
            and req.rule_ah_scale is not None):
        af, ast, asc = float(req.rule_ah_first), float(req.rule_ah_step), float(req.rule_ah_scale)
        if af in _RULE_AH_FIRST and ast in _RULE_AH_STEP and asc in _RULE_AH_SCALE:
            ctx["ah_first"] = af
            ctx["ah_step"] = ast
            ctx["ah_scale"] = asc

    # 보유선 — 있으면 손절 대신 이 선에서 끊는다.
    if req.rule_hold is not None and float(req.rule_hold) in _RULE_HOLD:
        ctx["hold"] = float(req.rule_hold)

    # 분할 매도 — 조각 수와 간격이 함께 있어야 뜻이 있다(간격 없이 조각만 세면 시간표가 없다).
    if req.rule_ssell is not None and req.rule_ssell_gap is not None:
        sc, sg = int(req.rule_ssell), int(req.rule_ssell_gap)
        if sc in _RULE_SSELL and sg in _RULE_SSELL_GAP:
            ctx["ssell"] = sc
            ctx["ssell_gap"] = sg

    # 절반매도 — 화면 칩에 있는 값만. 없으면 담지 않는다(=쓰지 않음).
    if req.rule_half is not None and float(req.rule_half) in _RULE_HALF:
        ctx["half"] = float(req.rule_half)
    # 반복매매 — 0 도 뜻이 있는 값이라(무제한) None 과 구분해서 담는다.
    if req.rule_recur is not None and int(req.rule_recur) in _RULE_RECUR:
        ctx["recur"] = int(req.rule_recur)

    # 지정가 진입은 % 가 있어야 뜻이 있다 — 조건만 있고 값이 없으면 선을 그을 수 없다.
    if req.rule_entry in ("px_below", "px_above") and req.rule_px_pct is not None:
        if float(req.rule_px_pct) in _RULE_PX_PCT:
            ctx["px_pct"] = float(req.rule_px_pct)

    # 차수 물타기 — 셋이 함께 와야 담는다. 엔진은 차수>1 이고 하락%>0 이어야 켠다
    # (`_dca_should_add`). 반쪽짜리를 담으면 켜지지도 않을 설정이 상담 자료에 남는다.
    if (req.rule_dca_tiers is not None and req.rule_dca_drop is not None
            and req.rule_dca_mult is not None):
        t, d, m = int(req.rule_dca_tiers), float(req.rule_dca_drop), float(req.rule_dca_mult)
        if t in _RULE_DCA_TIERS and d in _RULE_DCA_DROP and m in _RULE_DCA_MULT:
            ctx["dca_tiers"] = t
            ctx["dca_drop"] = d
            ctx["dca_mult"] = m

    # 추적 손절 — 둘 다 있어야 의미가 있다(발동만 있고 거리가 없으면 엔진이 켜지 않는다).
    # 한쪽만 오면 그 칸을 통째로 버린다 — 반쪽짜리 설정을 상담 자료에 남기지 않는다.
    if req.rule_tr_arm is not None and req.rule_tr_dist is not None:
        arm, dist = float(req.rule_tr_arm), float(req.rule_tr_dist)
        if arm in _RULE_TR_ARM and dist in _RULE_TR_DIST:
            ctx["tr_arm"] = arm
            ctx["tr_dist"] = dist
    if req.rule_gap in _RULE_GAP:
        ctx["gap"] = int(req.rule_gap)
    if req.rule_tp is not None and float(req.rule_tp) in _RULE_TP_PAIR:
        ctx["tp"] = float(req.rule_tp)
        ctx["sl"] = _RULE_TP_PAIR[float(req.rule_tp)]
    if req.rule_win is not None and 0 <= req.rule_win <= 30:
        ctx["win"] = int(req.rule_win)
    if req.rule_days in _RULE_DAYS:
        ctx["days"] = int(req.rule_days)
    if req.rule_hits is not None and 0 <= req.rule_hits <= 2000:
        ctx["hits"] = int(req.rule_hits)
    if req.rule_scan is not None and 1 <= req.rule_scan <= 200:
        ctx["scan"] = int(req.rule_scan)

    mk = (req.rule_market or "").strip().upper()
    if mk and _RULE_MARKET_RE.match(mk):
        ctx["market"] = mk
        # 이름은 랜딩이 함께 보내 준 표시용 문자열이다. 꺾쇠만 걷어내고 길이를 자른다
        # (어드민은 React 라 그대로 두어도 실행되지 않지만, 저장 단계에서 좁혀 둔다).
        name = (req.rule_market_name or "").replace("<", "").replace(">", "").strip()[:20]
        if name:
            ctx["market_name"] = name

    if not ctx:
        return None
    return json.dumps(ctx, ensure_ascii=False)[:500]


# ──────────────────────────────────────────────────────────
# POST /api/v1/trial/register
# ──────────────────────────────────────────────────────────

@router.post("/register", response_model=TrialRegisterResponse, summary="무료체험 신청")
def register_trial(
    req: TrialRegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    무료체험 신청:
    - 이름 / 이메일 / 전화번호 / 증권사 입력
    - 자동 계정 생성 (상태: trial, 7일)
    - 라이센스 키 자동 발급 (ALPHA-XXXX-XXXX-XXXX)
    - 환영 이메일 + FCM 푸시 발송
    """
    # ★허니팟 — `trial.php:71` 의 `if (!empty($_POST['website_url']))` 를 실제 경로에서 한다★
    #  그 PHP 도 이 신청이 도달하지 않아 한 번도 돌지 않았다(BACKLOG P00 조각 ②).
    #  사람이 볼 수 없는 칸이라 값이 차 있으면 폼을 보지 않고 채운 쪽이다.
    #  ★요청 제한보다 «먼저» 본다(PHP 원본과 같은 순서)★ 자동완성이 이 칸을 채워
    #  잘못 걸린 진짜 고객이, 막힌 시도 때문에 5분치 신청 한도까지 잃으면 안 된다.
    lead_spam_guard.enforce_honeypot(req.website_url, lead_spam_guard.BUCKET_TRIAL)
    # ★제출 시각 — `trial.php:82` 의 "폼을 연 지 3초 안 제출은 막는다" 를 실제
    #  경로에서 한다★ 그 PHP 도 이 신청이 도달하지 않아 한 번도 돌지 않았다
    #  (BACKLOG P00 조각 ④). `form_loaded` 를 안 보내는 옛 페이지·데스크톱·폰·웹
    #  트레이딩은 걸리지 않는다 — 값이 있을 때만 본다.
    #  ★허니팟 «뒤», 요청 제한 «앞»(PHP 원본과 같은 순서)★
    lead_spam_guard.enforce_submit_timing(req.form_loaded, lead_spam_guard.BUCKET_TRIAL)
    # ★IP 당 요청 제한 — 홈페이지 PHP 가 하려다 못 한 일을 실제 경로에서 한다★
    #  `trial.php:16` 의 `alpha_check_ip_limit` 는 이 신청이 그 파일에 POST 되지
    #  않아 한 번도 돌지 않았다(BACKLOG P00). 임계값은 그 함수와 같은 3건/5분이다.
    #  ★계정을 만들기 전에 센다★ 뒤에서 막으면 User·Account 가 이미 생긴다.
    lead_spam_guard.enforce(lead_spam_guard.BUCKET_TRIAL, request)
    # ★전화번호 형식 — `trial.php:96` 의 `preg_match('/^010-\d{4}-\d{4}$/')` 를 실제
    #  경로에서 한다★ 그 PHP 도 이 신청이 도달하지 않아 한 번도 돌지 않았다
    #  (BACKLOG P00 조각 ③). 화면은 이미 같은 규칙으로 막는다(`trial.php:742`) —
    #  즉 여기서 새로 막히는 것은 이 주소를 직접 두드리는 쪽뿐이다.
    #  ★요청 제한 «뒤» 에 본다(PHP 원본과 같은 순서 — 허니팟 → 요청제한 → 전화번호)★
    #  ★아래부터는 이 `phone` 한 벌만 쓴다★ 중복 확인·계정 이메일·저장·알림이 서로
    #  다른 문자열을 보면 같은 사람의 두 번째 신청을 못 잡는다.
    phone = lead_spam_guard.enforce_phone(req.phone, lead_spam_guard.BUCKET_TRIAL)

    # 전화번호 중복 체크
    # (User 모델에 investment_amount 컬럼이 없어 phone 으로 대신한다.)
    if db.query(TrialRegistration).filter(TrialRegistration.phone == phone).first():
        raise HTTPException(status_code=400, detail="이미 무료체험을 신청한 전화번호입니다.")

    # 유니크 username 생성
    for _ in range(10):
        username = _generate_username(req.full_name)
        if not db.query(User).filter(User.username == username).first():
            break

    temp_password = _generate_temp_password()

    # ★고객이 적은 이메일이 «닿는 주소»인지 먼저 본다 (2026-10-01, 조각 `ᵈʳᵛ-ᵗʳˡᵉᵐᵃˡᶠ`)★
    #  종전에는 검사가 **0줄**이었다 — `email: Optional[str]` 이라 `hong.gmail.com`
    #  (`@` 를 빠뜨림)·`hong@gmail`(도메인 덜 침) 같은 글자가 그대로 계정의 이메일이
    #  되었다. 그러면 앞 조각(`4a3e28695`)이 애써 지킨 「고객이 적은 주소를 삼키지
    #  않는다」가 무의미해진다 — 삼키지는 않았는데 **닿지 않는 주소**를 박아 둔 것이라
    #  결과는 같다(환영 메일 0통 · 이메일 로그인 불가 · 이메일 재설정 불가).
    #  ★새로 막히는 «멀쩡한 주소»가 0건이다★ 오타 도메인은 통과시킨다(`lead_spam_guard`
    #  의 주석 참조). 비워 두고 신청하는 길도 종전 그대로다 — `if req.email:` 안이다.
    #  ★값을 받아 쓴다★ 앞뒤 공백을 턴 한 벌을 중복확인·저장·환영 메일이 같이 쓴다.
    #  종전에는 ` hong@gmail.com ` 이 공백째로 저장돼, 나중에 고객이 같은 주소를
    #  공백 없이 쳐도 이메일 로그인이 못 찾았다.
    #  ★공백만 친 회를 «안 적은 것» 으로 본다★ 랜딩 모달은 `form.email || undefined`
    #  라 공백을 턴 적이 없다 — ` ` 한 칸이 그대로 계정 이메일이 되던 자리다. 그 회를
    #  422 로 나무라지 않고 종전처럼 더미 주소 길로 보낸다(새로 막히는 신청 0건).
    if req.email and req.email.strip():
        req.email = lead_spam_guard.enforce_email(req.email, lead_spam_guard.BUCKET_TRIAL)
    else:
        req.email = None

    # 이메일 결정: 입력 없으면 phone 기반 더미 이메일 생성
    email = req.email or f"{phone.replace('-', '')}@trial.alpha.local"

    # ★고객이 적은 이메일을 «닿지 않는 주소»로 조용히 바꿔치지 않는다
    #  (2026-10-01, 조각 `ᵈʳᵛ-ᵗʳˡᵉᵐᵈᵘᵖ`)★
    #  종전 한 줄은 충돌한 회에 **무조건** `…@trial.alpha.local` 을 넣었다. 그 분기는
    #  «전화번호로 지은 더미 주소»를 위해 쓴 것인데(그건 잃을 것이 없다), 고객이
    #  **직접 타이핑한 진짜 주소**까지 같이 삼켰다. 그러면 ::
    #    · 환영 메일이 **없는 주소로** 나간다(`send_welcome_notification(email=email)`
    #      — 아래 `:536`). 그 메일은 `ᵈʳᵛ-ᵗʳˡⁱᵈ` 가 **아이디를 알려 주려고** 만든 편지다.
    #      즉 서버가 지어 준 아이디(`_generate_username`)를 고객이 볼 자리가 다시 0곳이 된다.
    #    · 이메일 로그인(`eff8c4297` · `resolve_login_user`)도 못 구한다 — 고객의 진짜
    #      주소는 **다른(먼저 있던) 계정**을 가리킨다.
    #    · 이메일로 비밀번호 재설정(`da233ea78`)도 같은 이유로 새 계정에 못 닿는다.
    #  → 그래서 고객은 **돌아올 길이 0개**인 계정을 갖게 된다. 앞 다섯 조각이 없애 온
    #    바로 그 실패다.
    #  ★새 정책이 아니다★ 「이미 사용 중인 이메일」을 거절하는 것은 일반 회원가입이
    #  이미 하는 일이고(`auth_service.register_user:48`), 이 라우트도 **같은 사람의 두 번째
    #  신청을 전화번호로 이미 거절한다**(위 `:409`). 그 규율을 이메일에도 같은 눈으로 적용한다.
    #  ★같은 눈으로 센다★ `resolve_user_by_email` 은 적힌 그대로 → 대소문자 무시 순으로
    #  찾는다(로그인·재설정과 **한 벌**). 종전 `User.email == email` 은 글자까지 같아야
    #  걸려서, `Hong@Example.com` 이 있는데 `hong@example.com` 으로 신청하면 **중복을
    #  못 보고** 계정이 둘로 갈렸다 — 그 뒤 이메일 로그인은 둘 중 아무 쪽이나 집었다.
    if req.email:
        if resolve_user_by_email(db, email) is not None:
            raise HTTPException(
                status_code=400,
                detail=(
                    "이미 이 이메일로 만들어진 계정이 있습니다. "
                    "로그인 화면에서 이 이메일로 바로 로그인하실 수 있고, "
                    "비밀번호를 잊으셨다면 「비밀번호 찾기」를 이용해 주세요."
                ),
            )
    elif db.query(User).filter(User.email == email).first():
        # 전화번호로 지은 더미 주소끼리 부딪힌 회 — 잃을 것이 없으니 종전대로 비켜 준다.
        email = f"{phone.replace('-', '')}_{username}@trial.alpha.local"

    # User 생성
    user = User(
        username=username,
        email=email,
        hashed_password=get_password_hash(temp_password),
        full_name=req.full_name,
        is_active=True,
        is_admin=False,
    )
    db.add(user)
    db.flush()

    # ── 모의 계좌 ────────────────────────────────────────────────
    # ★같은 「7일 무료체험」인데 들어온 문에 따라 시드가 갈려 있었다(소스로 셌다)★
    #   앱(폰·PC)의 무료체험 가입은 `/api/auth/trial-signup` → `register_user()` 라
    #   `SEED_CASH`(1,000만원) 계좌를 받는다. 그런데 **홈페이지 무료체험 신청**
    #   (`trial.php` → 이 라우트)만 계좌를 손으로 지으며 전 칸을 **0원**으로 열었다.
    #   그 고객이 발급받은 아이디로 앱에 들어가면 `GET /api/account/summary` 가
    #   총자산·예수금을 **0원**으로 내고(`account.py:312`), 모의 매수는
    #   `order.py:60` 의 잔고 게이트에서 「잔고가 부족합니다」로 막힌다 —
    #   7일 동안 체험할 것이 하나도 없다.
    # ★값을 새로 정하지 않는다★ 시드도 계좌번호 자릿수도 앱 쪽 무료체험이 쓰는
    #   `account_provision` 한 벌 그대로다. 이 라우트가 따로 적던 두 값을 지운다.
    # ★이미 있으면 한 칸도 안 건드린다★ `ensure_user_account` 가 그것을 못 박는다.
    ensure_user_account(db, user.id)

    # 라이센스 생성 (commit은 create_license 내부에서)
    db.commit()
    license_obj = create_license(db, user.id, license_type="trial", days=7)

    # TrialRegistration 저장
    trial_reg = TrialRegistration(
        user_id=user.id,
        full_name=req.full_name,
        email=email,
        phone=phone,
        broker=req.broker,
        # 폼이 받아 놓고 어디에도 남기지 않던 값들 — 상담원이 보는 곳에 남긴다.
        investment_amount=(req.investment_amount or "").strip()[:50] or None,
        rule_context=build_rule_context(req),
    )
    db.add(trial_reg)
    db.commit()

    # CRM lifecycle — 무료체험 신청을 TRIAL 단계로 편입 + 터치포인트(best-effort).
    # (기존엔 trial 신청이 CRM 퍼널에 안 잡혔음 → 2026-07 연동)
    try:
        from app.services.lifecycle_engine import LifecycleEngine
        from app.models.crm import TouchpointChannel, TouchpointDirection
        _engine = LifecycleEngine(db)
        _engine.sync_user_stage(user.id)
        _engine.log_touchpoint(
            user_id=user.id,
            channel=TouchpointChannel.SYSTEM,
            direction=TouchpointDirection.IN,
            content=f"무료체험 신청 (broker={req.broker})",
            created_by="trial_register",
        )
    except Exception:
        pass

    # 가입 출처 귀속(선택) — signup_start 이벤트로 first-touch 기록(best-effort).
    try:
        from app.api.routes.analytics import record_signup_attribution
        record_signup_attribution(
            db, user_id=user.id,
            utm_source=req.utm_source, utm_medium=req.utm_medium,
            utm_campaign=req.utm_campaign, utm_term=req.utm_term,
            utm_content=req.utm_content, referrer=req.referrer,
            session_id=req.session_id, path="/trial/register",
        )
    except Exception:
        pass

    # JWT 토큰 발급
    access_token = create_access_token({"sub": str(user.id), "username": user.username})
    refresh_token = create_refresh_token({"sub": str(user.id)})

    # ★접속 기록 — 토큰을 실제로 발급한 뒤에만 적는다(§178)★
    #  위쪽 갈래(허니팟·요청제한·전화번호 형식·전화번호 중복)는 전부 여기 닿기 전에
    #  예외로 끝나 토큰을 한 개도 주지 않는다 — 고객이 **들어온 적이 없는** 회라
    #  「로그인」 줄이 서면 보안 화면이 거짓을 말한다.
    _log_access(request, "login", user_id=user.id)

    # 고객·운영자 모두 KST 로 읽는다 — UTC 로 적으면 만료일이 하루 어긋나 보인다.
    trial_end_str = kst_datetime_str(license_obj.end_date)

    # 텔레그램 알림 (best-effort)
    try:
        send_trial_alert(
            name=req.full_name,
            phone=phone,
            investment_amount=req.investment_amount,
            broker=req.broker,
        )
    except Exception:
        pass

    # 환영 알림 (비동기 처리 없이 best-effort)
    # ★이 호출은 여태 한 번도 함수 안으로 들어가지 못했다(2026-09-19 · 파서로 셌다)★
    #  `investment_amount` 는 이 함수의 인자가 아니고 필수 인자 `email` 은 빠져 있어
    #  매번 TypeError 로 끝났고, 바로 아래 `except Exception: pass` 가 그것을 삼켰다.
    #  그래서 무료체험 환영 메일(라이센스 키)·푸시가 0통이었고 `welcome_sent` 도
    #  영영 False 였다. 투자금 칸은 이 안내문에 쓰이지 않는다 — 상담원이 보는
    #  `TrialRegistration.investment_amount` 에 이미 남는다.
    try:
        send_welcome_notification(
            db=db,
            user_id=user.id,
            full_name=req.full_name,
            email=email,
            license_key=license_obj.license_key,
            broker=req.broker,
            trial_end=trial_end_str,
            # ★아이디를 같이 보낸다(2026-10-01 · 조각 ᵈʳᵛ-ᵗʳˡⁱᵈ)★ 이 라우트는 아이디를
            #  **서버가 짓는다**(`_generate_username` — `홍길동12345`). 응답에는 담기지만
            #  카페24 홈페이지 성공 화면은 그 값을 0글자 그린다(`js/alpha-trial.js:380`
            #  — 「신청이 완료되었습니다…」 한 줄뿐이다). 메일·알림함에도 없어서 고객이
            #  제 아이디를 **볼 자리가 0곳**이었고, 로그인(`login_user` 는 `username` 만
            #  본다)·휴대폰 재설정(`ResetByPhoneRequest.username`)·아이디 찾기(라우트
            #  0곳)가 전부 막혔다 — 세션이 끊기면 계정으로 돌아갈 길이 없었다.
            username=username,
        )
    except Exception:
        pass  # 알림 실패해도 등록은 성공

    return TrialRegisterResponse(
        user_id=user.id,
        username=username,
        license_key=license_obj.license_key,
        trial_end=trial_end_str,
        access_token=access_token,
        refresh_token=refresh_token,
        message=f"무료체험이 시작되었습니다. 7일간 모든 기능을 무료로 사용하세요!",
    )


# ──────────────────────────────────────────────────────────
# GET /api/v1/trial/status/{user_id}
# ──────────────────────────────────────────────────────────

@router.get("/status/{user_id}", response_model=TrialStatusResponse, summary="체험 상태 확인")
def get_trial_status(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    사용자의 현재 라이센스 / 체험 상태를 반환합니다.
    본인 또는 관리자만 조회 가능 (타인 라이센스 키 노출 차단).
    """
    if user_id != current_user.id and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="본인의 상태만 조회할 수 있습니다.")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="사용자를 찾을 수 없습니다.")

    license_obj = get_active_license(db, user_id)

    # 만료된 라이센스도 확인
    if not license_obj:
        last_license = (
            db.query(License)
            .filter(License.user_id == user_id)
            .order_by(License.created_at.desc())
            .first()
        )
        if not last_license:
            raise HTTPException(status_code=404, detail="라이센스를 찾을 수 없습니다.")

        return TrialStatusResponse(
            user_id=user_id,
            status="locked",
            license_type=last_license.type,
            license_key=last_license.license_key,
            trial_end=kst_date_str(last_license.end_date, fallback=None),
            days_left=0,
            is_expired=True,
        )

    expiry = check_expiry_status(license_obj)

    return TrialStatusResponse(
        user_id=user_id,
        status="expired" if expiry["is_expired"] else license_obj.type,
        license_type=license_obj.type,
        license_key=license_obj.license_key,
        trial_end=kst_date_str(license_obj.end_date, fallback=None),
        days_left=max(0, expiry["days_left"]),
        is_expired=expiry["is_expired"],
    )


# ──────────────────────────────────────────────────────────
# POST /api/v1/trial/convert
# ──────────────────────────────────────────────────────────

@router.post("/convert", response_model=ConvertResponse, summary="정식 회원 전환")
def convert_to_paid(
    req: ConvertRequest,
    current_user: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """
    체험 회원을 정식 구독 회원으로 전환합니다.
    - 기존 trial 라이센스 취소
    - 선택 플랜(starter/pro/vip)으로 신규 라이센스 발급
    - 계정 잠금 해제

    보안: 본인 또는 관리자만 전환 가능 (get_trial_status 와 동일한 대행 패턴).
    관리자가 req.user_id 로 타인을 대행 전환할 수 있고, 비관리자는 본인 id 외
    다른 id 요청 시 403 (타인 계정 전환 차단).
    """
    # ★(2026-10-28) 어드민 전용★ 종전엔 «본인이면 누구나» 통과해 로그인한 고객이
    #   `{"plan":"vip"}` 한 번으로 결제 없이 365일 VIP 를 받을 수 있었다(출시 정찰
    #   P0-S1). 결제는 수기(계좌이체 확인 뒤 어드민 등록)라 이 라우트는 어드민
    #   대행 전환(어드민 웹 TrialManage) 전용이다. 결제 확인 전 고객 호출 경로 0곳.
    user_id = req.user_id

    valid_plans = ["starter", "pro", "vip"]
    if req.plan not in valid_plans:
        raise HTTPException(
            status_code=400,
            detail=f"유효하지 않은 플랜입니다. 선택 가능: {', '.join(valid_plans)}"
        )

    new_license = upgrade_subscription(db, user_id, req.plan)

    end_str = kst_date_str(new_license.end_date, fallback="-")

    plan_labels = {"starter": "스타터 (30일)", "pro": "프로 (90일)", "vip": "VIP (365일)"}

    return ConvertResponse(
        user_id=user_id,
        license_key=new_license.license_key,
        plan=req.plan,
        end_date=end_str,
        message=f"정식 회원 전환 완료! {plan_labels.get(req.plan, req.plan)} 플랜이 활성화되었습니다.",
    )


# ──────────────────────────────────────────────────────────
# POST /api/v1/trial/renew
# ──────────────────────────────────────────────────────────

@router.post("/renew", response_model=RenewResponse, summary="라이센스 갱신")
def renew_current_license(
    req: RenewRequest,
    current_user: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """만료(expired)/취소(cancelled)된 본인 라이센스를 갱신한다.

    - 결제/재계약 후 만료된 라이센스를 재활성화(신규 라이센스 발급 + 계정 잠금 해제).
    - extra_days 미지정 시 기존 플랜의 기본 기간(PLAN_DAYS)으로 갱신.

    보안: 인증된 current_user 본인만 갱신 (타인 계정 갱신 차단).
    """
    new_license = renew_license(db, current_user.id, extra_days=req.extra_days)
    end_str = kst_date_str(new_license.end_date, fallback="-")
    return RenewResponse(
        user_id=current_user.id,
        license_key=new_license.license_key,
        license_type=new_license.type,
        end_date=end_str,
        message="라이센스가 갱신되었습니다.",
    )


# ──────────────────────────────────────────────────────────
# POST /api/v1/trial/extend_all  (관리자 전용)
#
# 어드민 화면의 「체험 일괄 연장」 버튼이 부르는 자리다.
# 같은 일을 하는 `POST /api/admin/maintenance/extend_all_trials` 는 서버토큰
# (`ALPHA_ADMIN_SERVER_TOKEN`)을 요구한다 — 그 값은 브라우저에 둘 수 없으므로
# 운영자가 화면에서 못 눌렀고, curl 을 아는 사람이 붙을 때까지 기다려야 했다.
# 규칙은 `services/trial_bulk_extend.py` 한 곳이고 여기는 인증만 다르다.
# ──────────────────────────────────────────────────────────

class ExtendAllTrialsRequest(BaseModel):
    """`until_date` 의 23:59:59 KST 까지 연장. 기본은 미리보기(dry_run).

    ★`until_date` 에 기본값을 두지 않는다(2026-10-10)★ 전에는 "2026-09-30" 이
    기본값이었다. 작성 시점엔 미래였지만, 그 날이 지나자 관리자가 날짜를 안 넣고
    부르면(또는 화면이 그 값을 그대로 보낸 채 열리면) **전체 체험 라이선스를
    이미 지난 날짜로 밀어버리는** 요청이 조용히 성립했다 — `bulk_extend_trials`
    는 상태와 무관하게 전원의 `end_date` 를 그 값으로 덮어쓴다. 날짜는 매번
    사람이 실제로 보고 고른 값이어야 하므로, 안 보내면 422 로 막는다(지어낸
    기본값으로 조용히 진행하지 않는다 — §178).
    """
    until_date: str
    dry_run: bool = True


@router.post("/extend_all", summary="[관리자] 모든 체험 라이센스를 지정 날짜까지 일괄 연장")
def extend_all_trials_admin(
    req: ExtendAllTrialsRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """체험 라이센스 전원의 만료일을 지정 날짜까지 늘린다(관리자 JWT).

    ★기본은 반영하지 않는다★ `dry_run=True` 면 무엇이 바뀔지만 돌려준다.
    운영자가 대상과 `prev_end_date_kst` → `new_end_date_kst` 를 먼저 보고,
    맞을 때만 `dry_run=False` 로 다시 부른다.
    """
    try:
        return bulk_extend_trials(db, req.until_date, req.dry_run)
    except InvalidUntilDate:
        raise HTTPException(status_code=422, detail="날짜 형식이 올바르지 않습니다(YYYY-MM-DD).")
