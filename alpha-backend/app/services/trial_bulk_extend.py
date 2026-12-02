"""trial_bulk_extend.py — 체험 라이센스 일괄 연장의 **단일 규칙** (2026-09-07)

회장님 지시: "무료체험 신청한 사람들은 9월말까지 무료체험 기간 전부 다 설정해줘."

두 입구가 이 함수 하나를 쓴다. 같은 지시를 두 곳에서 따로 구현하면 부르는
경로에 따라 만료일이 갈린다 — 그건 고객 화면에 서로 다른 날짜로 나타난다.

  - `POST /api/admin/maintenance/extend_all_trials` — 서버토큰(자동화·CLI)
  - `POST /api/v1/trial/extend_all`                 — 관리자 JWT(어드민 화면)
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict

from sqlalchemy.orm import Session

from app.models.models import License, User
from app.services.license_service import kst_datetime_str

# license_service.py 와 같은 KST 상수 — 만료일은 고객의 달력(KST)으로 말한다.
KST = timezone(timedelta(hours=9))


class InvalidUntilDate(ValueError):
    """until_date 가 YYYY-MM-DD 가 아니다. 부르는 쪽이 422 로 옮긴다."""


def parse_until_utc(until_date: str) -> datetime:
    """`YYYY-MM-DD` → 그 날 23:59:59 KST 를 **UTC 로 정규화**한 값.

    ★저장은 UTC 다★ 이 코드베이스는 `end_date` 를 UTC 로 쓰고(`create_license`),
    읽는 쪽(`to_kst`)은 tz 가 없으면 UTC 로 간주한다. KST 벽시계를 그대로
    흘려보내면 DB 드라이버에 따라 naive 23:59:59 가 박히고, 고객에게 만료일이
    **하루 늦게** 보인다(만료 알림 D-day 에서 한 번 겪은 어긋남이다).
    """
    try:
        y, m, d = (int(x) for x in until_date.split("-"))
        until_kst = datetime(y, m, d, 23, 59, 59, tzinfo=KST)
    except Exception as exc:  # noqa: BLE001
        raise InvalidUntilDate(until_date) from exc
    return until_kst.astimezone(timezone.utc)


def bulk_extend_trials(db: Session, until_date: str, dry_run: bool) -> Dict[str, Any]:
    """모든 `License(type='trial')` 의 end_date 를 지정 날짜까지 늘린다.

    ★end_date 는 상태와 무관하게 전원 갱신한다★ 신청한 사람 전부(active·
    expired·cancelled 가리지 않음) — "전부 다"라는 지시를 그대로 따른다.

    ★status·계정 잠금은 '만료로 잠긴 것'만 되돌린다★ `lock_expired_accounts()`
    가 만료 시 `status='expired'` + `is_active=False` 로 잠근다. 그중 'expired'
    (시간이 지나 자동으로 잠긴 것)만 되돌려 로그인이 다시 되게 한다.
    'cancelled'(사람이 직접 취소한 것)는 그 결정을 존중해 end_date 만 늘린다.
    정지된 예약매매·인스턴스는 자동으로 다시 켜지 않는다 — 만료 해제가 실주문을
    되살리게 두지 않는다(매매 재개는 고객 의사가 필요한 별개의 결정).
    """
    until = parse_until_utc(until_date)

    licenses = db.query(License).filter(License.type == "trial").all()
    preview = []
    for lic in licenses:
        will_reactivate = (lic.status == "expired")
        preview.append({
            "user_id": lic.user_id,
            "license_id": lic.id,
            "prev_end_date": lic.end_date.isoformat() if lic.end_date else None,
            "prev_end_date_kst": kst_datetime_str(lic.end_date),
            "new_end_date": until.isoformat(),
            "new_end_date_kst": kst_datetime_str(until),
            "prev_status": lic.status,
            "new_status": "active" if will_reactivate else lic.status,
            "will_reactivate_account": will_reactivate,
        })

    if dry_run:
        return {
            "ok": True, "dry_run": True,
            "until_date": until_date,
            "count": len(preview),
            "would_update": preview,
        }

    reactivated_users = 0
    for lic in licenses:
        lic.end_date = until
        if lic.status == "expired":
            lic.status = "active"
            user = db.query(User).filter(User.id == lic.user_id).first()
            if user and not user.is_active:
                user.is_active = True
                reactivated_users += 1
    db.commit()

    return {
        "ok": True, "dry_run": False,
        "until_date": until_date,
        "updated_count": len(preview),
        "reactivated_accounts": reactivated_users,
        "updated": preview,
    }
