"""텔레그램 입금 봇 — 입금 내역을 보내면 어드민에 자동 반영 (2026-07, Fable5)

사장이 텔레그램으로 입금 내역을 보내면 봇이 파싱해서 백엔드 DB(단일 진실 소스)에
즉시 반영한다. 원웨이 구조라 앱/데스크톱/웹/어드민웹이 전부 같은 백엔드를 보므로
별도 배포 없이 모든 프로그램에 바로 반영된다. Cafe24 홈페이지(alpha_license)에도
best-effort 로 동기화한다.

지원 명령 (한국어 자연문 병행):
    /입금 홍길동 500만 3개월 골드     ← 연장 + 등급 + 투자금 한 번에
    /연장 홍길동 3개월
    /등급 홍길동 플래티넘             ← trial/스타터/프로/VIP/골드/플래티넘/다이아
    /투자금 홍길동 5000만
    /증권사 홍길동 키움
    /조회 홍길동
    /도움말
    자연문: "홍길동 입금 500만 3개월 골드" / "홍길동 500만 3개월"

보안:
    - TELEGRAM_ADMIN_CHAT_IDS 화이트리스트(콤마 구분)의 개인 챗만 처리. 그 외 무응답.
    - 봇 토큰은 env: TELEGRAM_DEPOSIT_BOT_TOKEN (없으면 TELEGRAM_BOT_TOKEN 폴백).
    - TELEGRAM_DEPOSIT_BOT_ENABLED=0 으로 끌 수 있음 (기본: 토큰 있으면 켜짐).
    ⚠️ 운영 권장: CS 봇과 별도 봇 토큰 사용(같은 토큰에 webhook/이중 폴링 시 409 —
       409 감지 시 60초 백오프 후 재시도).

법적 참고: 이 봇은 라이센스/CRM 관리 전용이다. 매매 주문을 넣는 기능은 두지 않는다
(자본시장법 §6 — 사전동의 ScheduledStrategy 경로만 합법).
"""
from __future__ import annotations

import asyncio
import logging
import os
import re
import secrets as _secrets
import string
from datetime import datetime, timedelta, timezone
from typing import Optional

import httpx
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.models.models import License, User

from app.services.grade_names import GRADE_NAMES

logger = logging.getLogger(__name__)

API_BASE = "https://api.telegram.org"


# ── 설정 ──────────────────────────────────────────────────────────────────────

def _bot_token() -> str:
    return os.environ.get("TELEGRAM_DEPOSIT_BOT_TOKEN", "") or os.environ.get("TELEGRAM_BOT_TOKEN", "")


def _admin_chat_ids() -> set[str]:
    raw = os.environ.get("TELEGRAM_ADMIN_CHAT_IDS", "") or os.environ.get("TELEGRAM_ALERT_CHAT_ID", "")
    return {c.strip() for c in raw.split(",") if c.strip()}


def _enabled() -> bool:
    if os.environ.get("TELEGRAM_DEPOSIT_BOT_ENABLED", "").lower() in ("0", "false", "no"):
        return False
    return bool(_bot_token()) and bool(_admin_chat_ids())


# ── 파싱 ──────────────────────────────────────────────────────────────────────

GRADE_ALIASES = {
    "골드": "gold", "gold": "gold",
    "플래티넘": "platinum", "플레티넘": "platinum", "platinum": "platinum",
    "다이아": "diamond", "다이아몬드": "diamond", "diamond": "diamond",
    "스타터": "starter", "starter": "starter",
    "프로": "pro", "pro": "pro",
    "vip": "vip", "브이아이피": "vip",
    "체험": "trial", "trial": "trial",
}

#: ★한 벌로 모았다(2026-09-17)★ 이 표가 두 파일에 똑같이 있었다.
#: 세 번째가 필요해진 자리(가상계좌 주문명)에서 또 베끼지 않으려고 `grade_names`
#: 로 옮겼다. 이름은 그대로 두어 아래 호출부를 건드리지 않는다.
GRADE_LABEL = GRADE_NAMES

# 증권사 별칭 → 표준 표기 (키워드 없이 "홍길동 키움" 만 와도 인식)
BROKER_ALIASES = {
    "키움": "키움증권", "키움증권": "키움증권",
    "한투": "한국투자증권", "한국투자": "한국투자증권", "한국투자증권": "한국투자증권",
    "미래에셋": "미래에셋증권", "미래": "미래에셋증권", "미래에셋증권": "미래에셋증권",
    "삼성": "삼성증권", "삼성증권": "삼성증권",
    "ls": "LS증권", "엘에스": "LS증권", "이베스트": "LS증권", "ls증권": "LS증권",
    "nh": "NH투자증권", "농협": "NH투자증권", "nh투자증권": "NH투자증권",
    "토스": "토스증권", "토스증권": "토스증권",
    "db": "DB증권", "대신": "대신증권", "대신증권": "대신증권",
    "업비트": "업비트", "빗썸": "빗썸", "코인원": "코인원", "바이낸스": "바이낸스",
}

# 금액 → 자동 해석 규칙 (사장 관행: "홍길동 5" = 5만원 입금 = 1개월 연장)
def _monthly_fee_manwon() -> int:
    """월 이용료(만원) — 기본 5만원/월. env DEPOSIT_MONTHLY_FEE_MANWON 로 변경."""
    try:
        return max(1, int(os.environ.get("DEPOSIT_MONTHLY_FEE_MANWON", "5")))
    except ValueError:
        return 5


def _grade_months() -> int:
    """등급(패키지) 결제 시 기본 부여 개월 — env DEPOSIT_GRADE_MONTHS (기본 12)."""
    try:
        return max(1, int(os.environ.get("DEPOSIT_GRADE_MONTHS", "12")))
    except ValueError:
        return 12


# 등급 패키지 가격(만원) — 구버전 판매가: 골드 500 / 플래티넘 800 / 다이아 1100 (±10% 허용)
GRADE_PRICE_MANWON = (("diamond", 1100), ("platinum", 800), ("gold", 500))


def infer_from_amount(amount_krw: float) -> dict:
    """금액만으로 의도 추론.

    - 등급 패키지 가격(±10%)이면: 등급 + 기본 개월(12) + 투자금 기록
    - 소액(월요금의 배수권)이면: 개월 = 금액/월요금 (최대 24개월)
    - 그 외 애매한 금액: 투자금만 기록하고 개월 지정 요청
    """
    manwon = amount_krw / 10_000
    for grade, price in GRADE_PRICE_MANWON:
        if abs(manwon - price) <= price * 0.10:
            return {"grade": grade, "months": _grade_months(), "kind": "package"}
    fee = _monthly_fee_manwon()
    months = round(manwon / fee)
    # 정확한 월요금 배수(±20%p 이내)만 자동 해석 — 어중간한 금액은 오적용 방지 위해 안내로
    if 1 <= months <= 24 and abs(manwon - months * fee) <= fee * 0.2:
        return {"months": months, "kind": "monthly"}
    return {"kind": "ambiguous"}


HELP_TEXT = (
    "🤖 <b>알파시스템 입금 봇</b>\n"
    "말하듯 보내면 알아서 해석해 반영합니다. (어드민·앱·프로그램 즉시 적용)\n"
    "────────────────\n"
    "<b>홍길동 5</b> → 5만원 입금 = 1개월 연장 (월 5만원 기준)\n"
    "<b>홍길동 15</b> → 15만원 = 3개월 연장\n"
    "<b>홍길동 500</b> → 500만원 = 골드 12개월 (800=플래티넘, 1100=다이아)\n"
    "<b>홍길동 키움</b> → 증권사 변경\n"
    "<b>홍길동 500만 6개월 플래티넘</b> — 직접 지정도 가능\n"
    "────────────────\n"
    "/조회 홍길동 · /연장 홍길동 3개월 · /등급 홍길동 다이아\n"
    "/투자금 홍길동 5000만 · /증권사 홍길동 키움\n"
    "<b>/되돌리기</b> — 방금 반영한 것 취소\n"
    "<b>/주간보고</b> — 주간 매출/회원 보고서 즉시 발송"
)


def parse_amount(tok: str) -> Optional[float]:
    """'500만' '500만원' '5,000,000' '5000000원' '1.5억' → KRW float."""
    t = tok.replace(",", "").replace("원", "").strip()
    m = re.fullmatch(r"(\d+(?:\.\d+)?)(억|천만|만|천)?", t)
    if not m:
        return None
    val = float(m.group(1))
    unit = m.group(2)
    mult = {"억": 100_000_000, "천만": 10_000_000, "만": 10_000, "천": 1_000}.get(unit, 1)
    amount = val * mult
    # 단위 없이 3자리 이하 숫자는 '만원' 관행으로 해석 (500 → 500만)
    if unit is None and amount <= 10_000:
        amount *= 10_000
    return amount


def parse_months(text: str) -> Optional[int]:
    m = re.search(r"(\d+)\s*(?:개월|달|개월치|month)", text)
    return int(m.group(1)) if m else None


def parse_grade(text: str) -> Optional[str]:
    for alias, grade in GRADE_ALIASES.items():
        if re.search(rf"(?<![가-힣a-zA-Z]){re.escape(alias)}(?![가-힣a-zA-Z])", text, re.IGNORECASE):
            return grade
    return None


# 해석 시 무시하는 불용어 (조사/동사류)
_STOPWORDS = {
    "입금", "결제", "송금", "완료", "됨", "했어", "했음", "함", "처리", "해줘", "해줘요",
    "부탁", "부탁해", "변경", "으로", "로", "원", "님", "고객", "회원", "그리고", "하고",
}


def _parse_broker_token(tok: str) -> Optional[str]:
    """'키움' '키움으로' '키움증권' → 표준 증권사명."""
    low = re.sub(r"(으로|로)$", "", tok.strip()).lower()
    return BROKER_ALIASES.get(low)


def interpret_free(t: str) -> Optional[dict]:
    """자유 문장 해석 — 토큰을 금액/개월/등급/증권사/이름으로 분류.

    예: '홍길동 5' → 이름=홍길동, 5만원 → (핸들러에서) 1개월 연장 추론
        '홍길동 키움으로 변경' → 증권사 변경
        '5만원 홍길동 입금했어' → 순서 무관
    """
    out: dict = {"action": "apply"}
    names: list[str] = []
    for tok in re.split(r"[\s,]+", t):
        tok = tok.strip()
        if not tok or tok in _STOPWORDS:
            continue
        mm = parse_months(tok)
        if mm:
            out["months"] = mm
            continue
        g = parse_grade(tok)
        if g:
            out["grade"] = g
            continue
        b = _parse_broker_token(tok)
        if b:
            out["broker"] = b
            continue
        a = parse_amount(tok)
        if a is not None:
            out["amount"] = a
            continue
        if re.fullmatch(r"[가-힣a-zA-Z0-9_]{2,20}", tok):
            names.append(tok)
    if not names:
        return None
    out["name"] = names[0]
    if len(out) == 2:  # 이름만 → 조회
        return {"action": "lookup", "name": names[0]}
    return out


def parse_command(text: str) -> Optional[dict]:
    """메시지 → {action, name, months?, grade?, amount?, broker?}. 해석 불가면 None."""
    t = text.strip()
    if not t:
        return None
    if t in ("/start", "/시작", "/help", "/도움말", "도움말", "help"):
        return {"action": "help"}
    if t in ("/되돌리기", "/취소", "되돌리기", "/undo"):
        return {"action": "undo"}
    if t in ("/주간보고", "주간보고", "/주간매출", "주간매출", "/weekly"):
        return {"action": "weekly"}

    # 슬래시 명령 (명시 지정 — 자유 해석보다 우선)
    m = re.match(r"^/(입금|연장|등급|투자금|증권사|조회)\s+(\S+)\s*(.*)$", t)
    if m:
        cmd, name, rest = m.group(1), m.group(2), m.group(3).strip()
        if cmd == "조회":
            return {"action": "lookup", "name": name}
        if cmd == "연장":
            months = parse_months(rest)
            return {"action": "apply", "name": name, "months": months} if months else None
        if cmd == "등급":
            grade = parse_grade(rest)
            return {"action": "apply", "name": name, "grade": grade} if grade else None
        if cmd == "투자금":
            amount = parse_amount(rest.split()[0]) if rest else None
            return {"action": "apply", "name": name, "amount": amount} if amount else None
        if cmd == "증권사":
            b = _parse_broker_token(rest) or (rest if rest else None)
            return {"action": "apply", "name": name, "broker": b} if b else None
        if cmd == "입금":
            free = interpret_free(f"{name} {rest}")
            if free and free.get("action") == "apply":
                return free
            return None

    # 자유 문장 (슬래시 없이)
    return interpret_free(t)


# ── DB 반영 ───────────────────────────────────────────────────────────────────

def _find_user(db: Session, name: str, *,
               allow_partial: bool = True) -> tuple[Optional[User], list[User]]:
    """이름(실명/아이디)으로 사용자 검색. (정확일치 1건, 후보목록) 반환.

    `allow_partial=False` 이면 **부분일치로 사람을 고르지 않는다** — 돈이 붙는 경로
    (연장·등급·투자금·증권사)가 「홍길동」을 DB 의 「홍길동성」 하나에 걸어 엉뚱한
    사람의 라이선스를 연장하던 것을 막는다. 후보는 그대로 돌려 주므로 호출부가
    그 사람의 **아이디**를 적어 다시 청할 수 있다(운영자의 탈출구).
    「조회」는 이름을 줄여 치는 편의가 있어야 하므로 기본값을 그대로 둔다.
    """
    exact = (
        db.query(User)
        .filter((User.full_name == name) | (User.username == name))
        .all()
    )
    if len(exact) == 1:
        return exact[0], exact
    if len(exact) > 1:
        return None, exact
    like = (
        db.query(User)
        .filter((User.full_name.like(f"%{name}%")) | (User.username.like(f"%{name}%")))
        .limit(5)
        .all()
    )
    if not allow_partial:
        return None, like
    return (like[0], like) if len(like) == 1 else (None, like)


def _gen_license_key() -> str:
    parts = ["ALPHA"]
    for _ in range(3):
        parts.append("".join(_secrets.choice(string.ascii_uppercase + string.digits) for _ in range(4)))
    return "-".join(parts)


def _latest_license(db: Session, user_id: int) -> Optional[License]:
    return (
        db.query(License)
        .filter(License.user_id == user_id)
        .order_by(License.created_at.desc())
        .first()
    )


def apply_deposit(db: Session, user: User, months: Optional[int] = None,
                  grade: Optional[str] = None, amount: Optional[float] = None,
                  broker: Optional[str] = None) -> dict:
    """입금 내역을 License 에 반영. 라이센스 없으면 생성. 변경 요약 dict 반환."""
    now = datetime.now(timezone.utc)
    lic = _latest_license(db, user.id)
    created = False
    if lic is None:
        lic = License(
            user_id=user.id,
            license_key=_gen_license_key(),
            type=grade or "gold",
            start_date=now,
            end_date=now,
            status="active",
        )
        db.add(lic)
        created = True

    prev_end = lic.end_date
    prev_grade = lic.type
    prev_invest = lic.investment_amount
    prev_broker = lic.broker_name
    prev_status = lic.status
    if months:
        # tz-naive DB 값 방어 (SQLite 는 naive 로 저장될 수 있음)
        base = lic.end_date or now
        if base.tzinfo is None:
            base = base.replace(tzinfo=timezone.utc)
        base = max(base, now)
        lic.end_date = base + timedelta(days=30 * months)
        lic.status = "active"
    if grade:
        lic.type = grade
        lic.status = "active"
    if amount is not None:
        lic.investment_amount = float(amount)
    if broker:
        lic.broker_name = broker.strip()

    db.commit()
    db.refresh(lic)
    return {
        "created": created,
        "license_id": lic.id,
        "license_key": lic.license_key,
        "prev_end": prev_end,
        "new_end": lic.end_date,
        "prev_grade": prev_grade,
        "grade": lic.type,
        "prev_investment": prev_invest,
        "prev_broker": prev_broker,
        "prev_status": prev_status,
        "investment_amount": lic.investment_amount,
        "broker_name": lic.broker_name,
        "status": lic.status,
    }


# ── Cafe24 동기화 (best-effort) ────────────────────────────────────────────────

async def _sync_cafe24(name: str, months: Optional[int], grade: Optional[str],
                       amount: Optional[float], broker: Optional[str]) -> str:
    """홈페이지 alpha_license 에도 반영. 실패해도 백엔드 반영은 유지."""
    key = os.environ.get("CAFE24_API_KEY", "")
    if not key:
        return "스킵(CAFE24_API_KEY 미설정)"
    url = os.environ.get(
        "CAFE24_API_URL",
        "https://alphakai.cafe24.com/adm/alpha_license_api.php",
    )
    payload: dict = {"name": name}
    if months: payload["months"] = months
    if grade: payload["grade"] = grade if grade in ("gold", "platinum", "diamond", "trial") else "gold"
    if amount is not None: payload["investment"] = int(amount)
    if broker: payload["broker"] = broker
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            r = await client.post(url, params={"action": "update_license", "key": key}, json=payload)
            r.raise_for_status()
            data = r.json()
        return "완료" if data.get("ok") else f"실패({data.get('error', '?')})"
    except Exception as e:  # noqa: BLE001
        logger.warning("[deposit-bot] cafe24 동기화 실패: %s", e)
        return f"실패({type(e).__name__})"


# ── 메시지 처리 ────────────────────────────────────────────────────────────────

def _fmt_date(dt) -> str:
    return dt.strftime("%Y-%m-%d") if dt else "-"


# 되돌리기용 — chat 별 마지막 반영 스냅샷 (메모리, 재시작 시 소멸)
LAST_ACTION: dict[str, dict] = {}


def _undo(db: Session, chat_id: str) -> str:
    snap = LAST_ACTION.pop(chat_id, None)
    if not snap:
        return "↩️ 되돌릴 반영 내역이 없습니다."
    lic = db.query(License).filter(License.id == snap["license_id"]).first()
    if lic is None:
        return "↩️ 대상 라이센스를 찾지 못했습니다 (이미 삭제됨)."
    if snap["created"]:
        db.delete(lic)
        db.commit()
        return f"↩️ 되돌리기 완료 — 신규 발급했던 라이센스({snap['name']})를 삭제했습니다."
    lic.end_date = snap["prev_end"]
    lic.type = snap["prev_grade"]
    lic.investment_amount = snap["prev_investment"]
    lic.broker_name = snap["prev_broker"]
    lic.status = snap["prev_status"]
    db.commit()
    return (f"↩️ 되돌리기 완료 — {snap['name']}: 만료 {_fmt_date(lic.end_date)}, "
            f"등급 {GRADE_LABEL.get(lic.type, lic.type)} 로 복원.\n"
            f"(홈페이지 동기값은 다음 반영 때 덮어써집니다)")


async def handle_admin_message(db: Session, text: str, chat_id: str = "") -> str:
    """어드민 메시지 1건 처리 → 답장 텍스트 반환. (텔레그램 I/O 없음 — 테스트 가능)"""
    cmd = parse_command(text)
    if cmd is None:
        return "❓ 형식을 인식하지 못했습니다.\n" + HELP_TEXT
    if cmd["action"] == "help":
        return HELP_TEXT
    if cmd["action"] == "undo":
        return _undo(db, chat_id)
    if cmd["action"] == "weekly":
        from app.services.weekly_report import build_weekly_report
        return build_weekly_report(db)

    name = cmd["name"]
    # 돈이 붙는 경로(연장·등급·투자금·증권사)에서는 부분일치로 사람을 고르지 않는다.
    # 「조회」는 이름을 줄여 쳐도 되던 편의를 그대로 둔다(0줄 변경).
    user, candidates = _find_user(db, name, allow_partial=cmd["action"] != "apply")
    if user is None:
        if len(candidates) > 1:
            names = "\n".join(f"· {u.full_name or u.username} (아이디 {u.username})" for u in candidates)
            return f"⚠️ '{name}' 후보가 여러 명입니다. 정확한 아이디로 다시 보내주세요:\n{names}"
        if candidates:
            only = candidates[0]
            return (f"⚠️ '{name}' 과 정확히 일치하는 회원이 없습니다.\n"
                    f"· {only.full_name or only.username} (아이디 {only.username})\n"
                    f"이 분을 뜻하셨다면 정확한 아이디로 다시 보내주세요.")
        return f"❌ '{name}' 회원을 찾지 못했습니다. (실명 또는 아이디로 검색)"

    if cmd["action"] == "lookup":
        lic = _latest_license(db, user.id)
        if lic is None:
            return f"👤 {user.full_name or user.username} — 라이센스 없음 (체험 상태)"
        return (
            f"👤 <b>{user.full_name or user.username}</b> (아이디 {user.username})\n"
            f"등급: {GRADE_LABEL.get(lic.type, lic.type)}\n"
            f"만료: {_fmt_date(lic.end_date)} ({lic.status})\n"
            f"투자금: {int(lic.investment_amount or 0):,}원\n"
            f"증권사: {lic.broker_name or '-'}\n"
            f"키: {lic.license_key}"
        )

    # apply — 금액만 온 경우 의도 추론 ("홍길동 5" → 5만원 = 1개월 연장)
    months = cmd.get("months")
    grade = cmd.get("grade")
    amount = cmd.get("amount")
    broker = cmd.get("broker")

    interp: list[str] = []
    if amount is not None:
        interp.append(f"{int(amount):,}원 입금")
    if amount is not None and not months and not grade:
        inf = infer_from_amount(amount)
        if inf["kind"] == "package":
            grade, months = inf["grade"], inf["months"]
            interp.append(f"→ <b>{GRADE_LABEL[grade]}</b> 패키지 결제로 해석 ({months}개월 부여)")
        elif inf["kind"] == "monthly":
            months = inf["months"]
            interp.append(f"→ 월 {_monthly_fee_manwon()}만원 기준 <b>{months}개월 연장</b>으로 해석")
        else:
            result = apply_deposit(db, user, amount=amount, broker=broker)
            LAST_ACTION[chat_id] = {
                "name": user.full_name or user.username, "license_id": result["license_id"],
                "created": result["created"], "prev_end": result["prev_end"],
                "prev_grade": result["prev_grade"], "prev_investment": result["prev_investment"],
                "prev_broker": result["prev_broker"], "prev_status": result["prev_status"],
            }
            return (f"🧠 해석: {int(amount):,}원 입금 — 개월 수 판단이 애매해서 <b>투자금만 기록</b>했습니다.\n"
                    f"연장하려면: <code>/연장 {user.full_name or user.username} N개월</code>\n"
                    f"(월 요금 {_monthly_fee_manwon()}만원·패키지 500/800/1100만 기준으로 자동 해석합니다. /되돌리기 가능)")
    elif grade and amount is not None and not months:
        months = _grade_months()
        interp.append(f"→ 등급 결제로 보고 {months}개월 부여")

    result = apply_deposit(db, user, months=months, grade=grade, amount=amount, broker=broker)
    LAST_ACTION[chat_id] = {
        "name": user.full_name or user.username, "license_id": result["license_id"],
        "created": result["created"], "prev_end": result["prev_end"],
        "prev_grade": result["prev_grade"], "prev_investment": result["prev_investment"],
        "prev_broker": result["prev_broker"], "prev_status": result["prev_status"],
    }
    sync = await _sync_cafe24(user.full_name or user.username, months, grade, amount, broker)

    lines = []
    if interp:
        lines.append("🧠 해석: " + " ".join(interp))
    lines.append(f"✅ <b>{user.full_name or user.username}</b> 반영 완료")
    if result["created"]:
        lines.append(f"신규 라이센스 발급: {result['license_key']}")
    if months:
        lines.append(f"연장: {_fmt_date(result['prev_end'])} → <b>{_fmt_date(result['new_end'])}</b> (+{months}개월)")
    if grade:
        lines.append(f"등급: {GRADE_LABEL.get(result['prev_grade'], result['prev_grade'])} → <b>{GRADE_LABEL.get(result['grade'], result['grade'])}</b>")
    if amount is not None:
        lines.append(f"투자금: <b>{int(amount):,}원</b>")
    if broker:
        lines.append(f"증권사: <b>{result['broker_name']}</b>")
    lines.append(f"홈페이지 동기화: {sync}")
    lines.append("📱 앱/데스크톱/웹 즉시 반영 · 잘못됐으면 /되돌리기")
    logger.info("[deposit-bot] %s 반영: months=%s grade=%s amount=%s broker=%s cafe24=%s",
                user.username, months, grade, amount, broker, sync)
    return "\n".join(lines)


# ── 텔레그램 폴링 루프 ─────────────────────────────────────────────────────────

async def _send(client: httpx.AsyncClient, chat_id: str, text: str) -> None:
    try:
        await client.post(f"{API_BASE}/bot{_bot_token()}/sendMessage", json={
            "chat_id": chat_id, "text": text, "parse_mode": "HTML",
            "disable_web_page_preview": True,
        })
    except Exception as e:  # noqa: BLE001
        logger.warning("[deposit-bot] 발송 실패: %s", e)


async def deposit_bot_loop() -> None:
    """getUpdates 롱폴링 — main.py lifespan 에서 기동. 409(이중폴링/webhook) 시 백오프."""
    if not _enabled():
        logger.info("[deposit-bot] 비활성 (토큰/어드민 chat id 미설정 또는 ENABLED=0)")
        return
    admins = _admin_chat_ids()
    logger.info("[deposit-bot] 기동 — 어드민 %d명 화이트리스트", len(admins))
    offset = 0
    async with httpx.AsyncClient(timeout=35) as client:
        while True:
            try:
                r = await client.get(
                    f"{API_BASE}/bot{_bot_token()}/getUpdates",
                    params={"timeout": 25, "offset": offset, "allowed_updates": '["message"]'},
                )
                if r.status_code == 409:
                    logger.warning("[deposit-bot] 409 — 같은 토큰의 webhook/이중 폴링. 60초 대기")
                    await asyncio.sleep(60)
                    continue
                data = r.json()
                for upd in data.get("result", []):
                    offset = max(offset, upd["update_id"] + 1)
                    msg = upd.get("message") or {}
                    chat = msg.get("chat") or {}
                    chat_id = str(chat.get("id", ""))
                    text = msg.get("text", "")
                    if chat_id not in admins or not text:
                        continue  # 화이트리스트 외 무응답
                    db = SessionLocal()
                    try:
                        reply = await handle_admin_message(db, text, chat_id=chat_id)
                    except Exception as e:  # noqa: BLE001
                        logger.exception("[deposit-bot] 처리 오류")
                        reply = f"⚠️ 처리 중 오류: {e}"
                    finally:
                        db.close()
                    await _send(client, chat_id, reply)
            except Exception as e:  # noqa: BLE001
                logger.warning("[deposit-bot] 폴링 오류(10초 후 재시도): %s", e)
                await asyncio.sleep(10)
