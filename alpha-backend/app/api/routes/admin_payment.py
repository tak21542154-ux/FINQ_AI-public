"""어드민 결제·라이센스 등록 API.

가계부봇 (`@kaimoneych1_bot`) 또는 어드민 콘솔이 이 API 를 호출하면:
- 회원 자동 생성/검색 (이름 기반)
- 라이센스 자동 연장 (개월)
- 회원관리 목록에 자동 등록 (이미 User 테이블에 들어감)
- customer_lifecycle 갱신
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional
import secrets
import string

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.api.deps import get_current_admin
from app.models.models import User, License, CustomerLifecycle, CustomerTouchpoint
from app.core.security import get_password_hash
from app.middleware.order_validator import DEFAULT_LIMITS, unknown_grade_admin_note
from app.services.deposit_telegram_bot import GRADE_ALIASES, infer_from_amount

router = APIRouter(prefix="/api/admin/payment", tags=["어드민-결제"])


def _gen_username(name: str, db: Session) -> str:
    """이름 기반 username 생성 (충돌 시 4자리 random suffix)."""
    base = (name or "user").strip().replace(" ", "")
    for _ in range(5):
        suffix = "".join(secrets.choice(string.digits) for _ in range(4))
        candidate = f"{base}{suffix}"
        if not db.query(User).filter(User.username == candidate).first():
            return candidate
    return f"{base}{secrets.token_hex(4)}"


#: 「후보가 여러 명」일 때 보여 주는 최대 인원. 넘으면 «N명 이상» 으로 적는다(§178).
_CANDIDATE_SHOW_MAX = 10


def _resolve_user(db: Session, name: str) -> tuple[Optional[User], list[User]]:
    """실명 또는 아이디로 회원 하나를 고른다 — ★후보가 둘 이상이면 고르지 않는다★

    반환: `(고른 회원 | None, 후보 목록)`

    ★새 정책을 짓지 않는다★ 이 표현은 **같은 운영자가 쓰는** 텔레그램 입금 경로
    (`deposit_telegram_bot._find_user`)가 이미 쓰는 것과 같다 — 실명 **또는 아이디**로
    찾고, 후보가 둘 이상이면 고르지 않고 「정확한 아이디로 다시」를 청한다.
    그 함수를 그대로 부르지 않는 이유는 그쪽에 `LIKE '%name%'` 폴백이 있어
    「홍길동」이 「홍길동성」에 걸릴 수 있기 때문이다 — **돈이 붙는 경로에서는
    부분일치로 사람을 고르지 않는다.**
    """
    rows = (
        db.query(User)
        .filter(or_(User.full_name == name, User.username == name))
        .order_by(User.id)
        .limit(_CANDIDATE_SHOW_MAX + 1)
        .all()
    )
    return (rows[0] if len(rows) == 1 else None), rows


def _gen_license_key() -> str:
    parts = ["ALPHA"]
    for _ in range(3):
        parts.append("".join(secrets.choice(string.ascii_uppercase + string.digits) for _ in range(4)))
    return "-".join(parts)


class PaymentRegisterRequest(BaseModel):
    name: str
    amount: float          # 만원 단위
    months: int = 1
    phone: Optional[str] = None
    memo: Optional[str] = None
    source: str = "manual"  # manual / payment_bot / cafe24_webhook
    grade: Optional[str] = None  # 골드/플래티넘/다이아… — 안 적으면 금액으로 추론


#: 이 경로가 등급을 모를 때 써 온 값. `License.type` 에 그대로 적혀 왔고,
#: `order_validator.DEFAULT_LIMITS` 에도 `instance_manager.LICENSE_TIERS` 에도 없어
#: 돈을 낸 회원이 **체험판 한도**로 떨어졌다(종목당 50만원).
#: 어느 등급인지 적힌 곳이 0곳이라 이 값 자체의 한도는 사람이 정할 몫이다 —
#: 그래서 **없애지 않고**, 등급을 알 수 있을 때만 이 값을 안 쓴다(아래 `_resolve_grade`).
UNGRADED_LICENSE_TYPE = "paid"


def _resolve_grade(req: "PaymentRegisterRequest") -> Optional[str]:
    """이 결제가 어느 등급인지 — ★새 정책을 짓지 않는다★

    둘 다 이 저장소가 **이미 쓰고 있는** 규칙이다 ::
      ⋅ `grade` 를 명시하면 `deposit_telegram_bot.GRADE_ALIASES` 로 옮긴다
        (텔레그램 입금 봇의 `/등급 홍길동 플래티넘` 와 같은 표).
      ⋅ 안 적으면 `infer_from_amount` — 패키지 가격(500/800/1100만 ±10%)이면
        그 등급이다. 지금 운영이 쓰는 텔레그램 경로가 똑같이 해석한다.
    둘 다 아니면(월요금·애매한 금액) `None` — 이 경로가 등급을 **지어내지 않는다**.
    """
    raw = (req.grade or "").strip().lower()
    if raw:
        grade = GRADE_ALIASES.get(raw)
        if not grade:
            raise HTTPException(
                400,
                f"알 수 없는 등급: {req.grade} "
                f"(쓸 수 있는 값: 골드/플래티넘/다이아/스타터/프로/VIP/체험)",
            )
        return grade
    inferred = infer_from_amount(float(req.amount or 0) * 10_000)
    return inferred.get("grade")


class PaymentRegisterResponse(BaseModel):
    ok: bool
    user_id: int
    username: str
    new_user_created: bool
    license_id: int
    license_key: str
    prev_end_date: Optional[str] = None
    new_end_date: str
    months: int
    amount: float
    license_type: str
    message: str
    #: 등급이 한도표에 없어 **체험판 한도로 묶인** 회만 채워진다(아니면 `None`).
    #: `message` 에도 같은 글자가 들어 있지만, 「완료」 줄과 **따로** 띄우려는
    #: 호출부(가계부봇·어드민)가 조건 없이 읽을 수 있도록 칸을 둔다.
    ungraded_note: Optional[str] = None


@router.post("/register", response_model=PaymentRegisterResponse, summary="결제 등록 + 라이센스 연장 (자동)")
def register_payment(
    req: PaymentRegisterRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """가계부봇 + 어드민 공통 사용 — 이름으로 회원 검색/생성 후 라이센스 N개월 연장.

    동작:
    1. User 테이블에서 full_name 또는 username == name 검색 (후보 둘 이상이면 409)
    2. 후보가 0명이면 신규 User 생성 (username 자동, password 랜덤)
    3. License 테이블에서 user_id 의 활성 라이센스 검색
    4. 활성 있으면 end_date += months
    5. 없으면 신규 License 생성 (start=오늘, end=오늘+months)
    6. CustomerLifecycle 갱신 (paid 단계로 이동)
    7. CustomerTouchpoint 기록 (channel=payment_bot, content=금액/개월)
    """
    # 1) 회원 검색
    name = (req.name or "").strip()
    if not name:
        raise HTTPException(400, "name 필수")

    user, candidates = _resolve_user(db, name)
    new_user_created = False

    if user is None and candidates:
        # ★여러 명이면 고르지 않는다 — 종전에 여기서 돈이 남에게 갔다★
        #   `.first()` 는 ORDER BY 가 없어 **순서 없이 아무 한 명**을 집었다. 그래서
        #   동명이인이 있는 회에는 돈을 낸 고객이 아닌 사람의 라이선스가 연장됐다 ::
        #   낸 사람은 만료된 채로 남고(그 사람 화면에는 아무 변화가 없다), 안 낸
        #   사람이 공짜로 열렸다. 어느 쪽도 되돌릴 방법이 0개였다.
        #   운영자가 빠져나올 길은 위 `_resolve_user` 가 아이디도 보는 것이다 —
        #   텔레그램 입금 경로와 **같은 말**로 청한다(가계부봇은 이 `name` 칸을
        #   그대로 넘기므로 **봇 쪽 변경 0줄**로 아이디를 적을 수 있다).
        shown = candidates[:_CANDIDATE_SHOW_MAX]
        how_many = (
            f"{len(candidates)}명"
            if len(candidates) <= _CANDIDATE_SHOW_MAX
            else f"{_CANDIDATE_SHOW_MAX}명 이상"
        )
        listed = "\n".join(
            f"· {u.full_name or u.username} (아이디 {u.username})" for u in shown
        )
        raise HTTPException(
            409,
            f"'{name}' 후보가 {how_many}입니다. 라이선스를 아무에게나 붙이지 않습니다 — "
            f"정확한 아이디로 다시 보내주세요:\n{listed}",
        )

    if not user:
        # 2) 신규 생성 (User 모델에 phone 컬럼 없음 — touchpoint 에 기록)
        username = _gen_username(name, db)
        random_pw = secrets.token_urlsafe(12)
        user = User(
            username=username,
            email=f"{username}@payment.alpha.local",
            full_name=name,
            hashed_password=get_password_hash(random_pw),
            is_active=True,
            is_admin=False,
        )
        db.add(user)
        db.flush()
        new_user_created = True

    # 3) 라이센스 연장
    license_obj = (
        db.query(License)
        .filter(License.user_id == user.id, License.status == "active")
        .order_by(License.end_date.desc())
        .first()
    )

    now = datetime.now(timezone.utc)
    prev_end = None
    grade = _resolve_grade(req)

    if license_obj:
        prev_end = license_obj.end_date
        end = license_obj.end_date
        if end and end.tzinfo is None:
            end = end.replace(tzinfo=timezone.utc)
        # 만료 지났으면 오늘부터, 안 지났으면 만료일에 +
        base = now if (not end or end < now) else end
        license_obj.end_date = base + timedelta(days=30 * req.months)
        # ★있는 등급을 끌어내리지 않는다★ 이미 한도표에 있는 등급이면 그대로 둔다.
        #   `paid`(등급 미상)·모르는 값일 때만 올린다 — 그 값이 체험판 한도로
        #   떨어지던 자리다. 다만 운영자가 등급을 **명시**했으면 그건 지시라 그대로 따른다.
        if grade and (req.grade or license_obj.type not in DEFAULT_LIMITS):
            license_obj.type = grade
    else:
        license_obj = License(
            user_id=user.id,
            license_key=_gen_license_key(),
            type=grade or UNGRADED_LICENSE_TYPE,
            start_date=now,
            end_date=now + timedelta(days=30 * req.months),
            status="active",
        )
        db.add(license_obj)
        db.flush()

    # 4) lifecycle 갱신
    lc = db.query(CustomerLifecycle).filter(CustomerLifecycle.user_id == user.id).first()
    if not lc:
        lc = CustomerLifecycle(user_id=user.id, current_stage="paid")
        db.add(lc)
        db.flush()
    lc.current_stage = "paid"
    lc.stage_started_at = now
    lc.total_paid = (lc.total_paid or 0) + int(req.amount or 0)

    # 5) touchpoint 기록
    tp = CustomerTouchpoint(
        user_id=user.id,
        channel=req.source,
        direction="in",
        content=f"입금 {req.amount}만원 / {req.months}개월 / {req.memo or ''}",
        created_by=f"admin:{admin.username}",
    )
    db.add(tp)

    db.commit()

    return PaymentRegisterResponse(
        ok=True,
        user_id=user.id,
        username=user.username,
        new_user_created=new_user_created,
        license_id=license_obj.id,
        license_key=license_obj.license_key,
        prev_end_date=prev_end.isoformat() if prev_end else None,
        new_end_date=license_obj.end_date.isoformat(),
        months=req.months,
        amount=req.amount,
        license_type=license_obj.type,
        message=(
            f"{name} 회원 {req.months}개월 연장됨 ({req.amount:,.0f}만원)"
            # ★등급을 아는 회는 종전 그대로 「· 등급 gold」★ (0줄 변경)
            + (
                f" · 등급 {license_obj.type}"
                if license_obj.type in DEFAULT_LIMITS
                # ★모르는 회는 종전에 **한 글자도** 말하지 않았다 (조각 ᵈʳᵛ-ᵘⁿᵍʳᵈᵒᵖⁿᵒᵗᵉ¹)★
                #   그래서 운영자는 초록 「완료」만 보고, 돈을 낸 고객이 체험판 한도
                #   (종목당 50만원)에 묶인 것을 아무도 모른 채 지나갔다. 문장은
                #   `order_validator` 한 곳에서 짓는다 — 고객이 읽는 넷과 같은 파일이다.
                else unknown_grade_admin_note(license_obj.type)
            )
        ),
        ungraded_note=unknown_grade_admin_note(
            None if license_obj.type in DEFAULT_LIMITS else license_obj.type
        ).strip(" ·")
        or None,
    )
