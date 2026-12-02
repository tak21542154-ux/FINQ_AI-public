"""
payment.py — 결제 및 라이센스 연장 API
- 가상계좌 발급 (세틀뱅크)
- 입금 웹훅 처리 → DB 라이센스 자동 연장
- 수기 처리 (현재 모드)
- 어드민 수동 연장
"""
import json
import logging

from fastapi import APIRouter, Body, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import Optional

from app.api.deps import get_current_admin, get_current_user
from app.db.database import get_db
from app.models.models import User
from app.services import virtual_account as _va
from app.services.virtual_account import (
    issue_virtual_account, process_webhook, manual_extend, LICENSE_PRICES,
    apply_settlebank_payment_to_db, list_unresolved_deposits, resolve_deposit,
    settlebank_webhook_enabled,
)
from app.services.telegram_alert import send_telegram_alert


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/payment", tags=["Payment"])


class IssueRequest(BaseModel):
    """가상계좌 발급 요청 — ★고객 신원·금액은 서버가 정한다★

    보안감사(2026-11-15): 종전에는 이 라우트가 **무인증**이었고 본문의
    `customer_id`·`customer_name`·`amount` 를 그대로 세틀뱅크에 넘겼다.
    그래서 네트워크에서 닿는 누구나 ⑴ 남의 ID 로 계좌를 발급하고
    ⑵ `amount` 를 1원으로 적어 **1원짜리 가상계좌**를 만들 수 있었다
    (요금표와 다른 금액은 나중에 입금돼도 자동 연장되지 않는다 — 즉 고객이
    돈을 내고 라이선스를 못 받는 경로이기도 했다).
    → 신원은 토큰에서, 금액은 서버 요금표에서 온다. 본문은 `grade` 하나다.
    """

    grade: str


class ResolveDepositRequest(BaseModel):
    memo: str = ""


class ManualExtendRequest(BaseModel):
    customer_id: str
    grade: str
    days: int = 30
    memo: str = ""


@router.post("/virtual-account/issue")
async def issue_va(req: IssueRequest, user: User = Depends(get_current_user)):
    """가상계좌 발급 — 로그인한 본인 명의로만, 금액은 서버 요금표 고정."""
    customer_id = str(user.id)
    customer_name = user.full_name or user.username
    result = await issue_virtual_account(customer_id, customer_name, req.grade)
    if result["ok"] and result.get("mode") != "manual":
        # 고객에게 계좌 정보 텔레그램 발송
        #
        # ★`send_telegram_alert` 는 **동기 함수**다(`services/telegram_alert.py:35` —
        #   `def ... -> bool`). 여기에만 `await` 가 붙어 있어서, 실모드(=`SETTLEBANK_MID`
        #   가 설정된 배포)에서 발급이 **성공한 회마다**
        #   `TypeError: object bool can't be used in 'await' expression` 이 나
        #   라우트가 **500** 을 돌려줬다. 그때 세틀뱅크 가상계좌는 **이미 진짜로 발급된
        #   뒤**라(HTTP 호출이 먼저 끝난다), 고객은 오류만 보고 계좌번호를 못 받은 채
        #   3일짜리 계좌가 남았다 — 다시 누르면 계좌가 또 발급된다.
        #   수기모드(`SETTLEBANK_MID` 미설정)에서는 이 갈래로 안 와서 안 드러났고,
        #   시험도 전부 `SETTLEBANK_MID=""` 로 막고 있어 닿지 못했다.
        #   → 같은 파일의 다른 여섯 호출부처럼 **그냥 동기로** 부른다.
        #
        # ★알림이 넘어져도 계좌번호는 가야 한다★ 이 파일의 `_alert_unclaimed_payment`
        #   가 이미 적어 둔 규율이다. 지금 구현은 안에서 예외를 삼키지만, 그것이
        #   바뀌는 날 발급된 계좌번호를 다시 잃으면 안 된다.
        try:
            send_telegram_alert(
                f"💳 가상계좌 발급\n"
                f"고객: {customer_name}\n"
                f"은행: {result.get('bank_name')} {result.get('account_no')}\n"
                f"금액: {result.get('amount'):,}원\n"
                f"기한: {result.get('expire_date')}"
            )
        except Exception:  # noqa: BLE001
            logger.exception(
                "[VA] 발급 알림 발송 실패 — 계좌는 발급됐다(order_no=%s)",
                result.get("order_no"),
            )
    return result


@router.post("/webhook/settlebank")
async def settlebank_webhook(
    payload: dict = Body(...),
    db: Session = Depends(get_db),
):
    """세틀뱅크 입금 웹훅 — DB 라이센스 자동 연장

    ★프로토콜★ 세틀뱅크는 **항상 resCd=0000** 을 기대한다. 그 외 응답(특히 5xx)은
    실패로 간주돼 재전송된다. 그런데 이 핸들러에는 예외 처리가 전혀 없어서
      · 동시 도착한 중복 웹훅(unique order_no 충돌)
      · DB 일시 장애 / 텔레그램 발송 예외 / 파싱 불가 payload
    무엇이든 예외가 나면 FastAPI 가 **500** 을 돌려주고, 세틀뱅크는 재전송을
    반복한다(재전송 폭풍). 실제 입금이 처리되지 않은 채 방치될 수도 있다.
    → 전체를 감싸 어떤 경우에도 0000 을 반환하고, 오류는 로그·텔레그램으로 올린다.
    """
    # ★WO-B4(2026-10-28)★ Hash 키가 없으면 해시 검증이 무의미하다(누구나 계산 가능) —
    #   받지 않는다. 수기 모드에서 이 주소를 두드리는 것은 세틀뱅크가 아니다.
    if not settlebank_webhook_enabled():
        logger.warning("[settlebank] 웹훅 수신 거부 — SETTLEBANK_KEY 미설정(수기 모드). order_no=%s",
                       payload.get("mercOrdNo", "N/A") if isinstance(payload, dict) else "N/A")
        raise HTTPException(
            status_code=503,
            detail="입금 웹훅이 비활성입니다(결제대행 키 미설정 — 수기 처리 모드).",
        )
    try:
        return await _handle_settlebank_webhook(payload, db)
    except Exception as exc:  # noqa: BLE001
        logger.exception("[settlebank] 웹훅 처리 중 예외: %s", exc)
        try:
            db.rollback()
        except Exception:  # noqa: BLE001
            pass
        try:
            send_telegram_alert(
                "🚨 입금 웹훅 처리 중 예외\n"
                f"주문번호: {payload.get('mercOrdNo', 'N/A')}\n"
                f"오류: {type(exc).__name__}: {exc}\n"
                "※세틀뱅크에는 규약대로 0000 을 반환했으므로 재전송되지 않습니다. "
                "수기 확인이 필요합니다."
            )
        except Exception:  # noqa: BLE001
            pass
        return {"resCd": "0000", "resMsg": "처리 완료 (오류 내부 기록)"}


def _alert_unclaimed_payment(reason: str, order_no: str, payload: dict) -> None:
    """검증에 걸려 라이센스가 나가지 못한 입금을 사람에게 알린다.

    ★알림은 «무엇을 해야 하는지»까지 말한다★ 사고를 알리기만 하고 다음 행동을
    안 적으면 받은 사람이 로그를 뒤져야 한다. 돈이 걸린 일은 그 사이가 길어진다.

    알림 자체가 실패해도 웹훅 응답은 살아야 한다(세틀뱅크에 0000 을 못 주면
    재전송 폭풍이 난다) — 그래서 여기서 예외를 전부 삼킨다.
    """
    guidance = {
        "hash_mismatch": (
            "해시 검증 실패",
            "우리 쪽 키 설정이 어긋났거나(그렇다면 **지금 들어오는 결제가 전부 막힙니다**) "
            "위조 시도입니다. 세틀뱅크 상점키 설정을 먼저 확인하세요.",
        ),
        "order_no_format": (
            "입금은 됐는데 주문번호에서 고객을 못 읽음",
            "돈은 들어왔고 라이센스는 안 나갔습니다. 입금자명으로 고객을 찾아 "
            "수기 연장(/api/payment/manual-extend)이 필요합니다.",
        ),
        "merc_id_mismatch": (
            "상점 ID 불일치",
            "우리 상점(SETTLEBANK_MID)이 아닌 결제 알림입니다 — 설정 오류이거나 위조 시도입니다. "
            "라이센스는 나가지 않았습니다.",
        ),
        "amount_mismatch": (
            "입금 금액이 요금표에 없음",
            "돈은 들어왔고 라이센스는 안 나갔습니다. 요금표를 고치고 이 표를 안 고쳤거나, "
            "수수료가 빠졌거나, 고객이 임의 금액을 보낸 것입니다. 수기 확인이 필요합니다.",
        ),
        "exception": (
            "웹훅 처리 중 오류",
            "수기 확인이 필요합니다.",
        ),
    }.get(reason, ("알 수 없는 검증 실패", "수기 확인이 필요합니다."))

    try:
        send_telegram_alert(
            f"🚨 입금이 라이센스로 이어지지 못했습니다 — {guidance[0]}\n"
            f"주문번호: {order_no or 'N/A'}\n"
            f"금액: {payload.get('amt', 'N/A')}\n"
            f"입금자: {payload.get('rcvrNm', 'N/A')}\n"
            f"\n{guidance[1]}\n"
            "※세틀뱅크에는 규약대로 0000 을 반환했으므로 재전송되지 않습니다."
        )
    except Exception:  # noqa: BLE001
        logger.exception("[settlebank] 미처리 입금 알림 발송 실패 — order_no=%s", order_no)


def _alert_unmatched_depositor(order_no: str, payload: dict, db_result: dict) -> None:
    """입금은 확정됐는데 «누구 것인지» 를 못 찾은 건을 사람에게 알린다.

    ★이 갈래가 가장 약한 알림을 받고 있었다(2026-09-16)★ 해시·금액 검증에서 걸린
    건은 `_alert_unclaimed_payment` 가 「돈은 들어왔고 라이센스는 안 나갔습니다」와
    다음 행동까지 적어 보냈는데, **검증을 다 통과해 입금이 확정된 뒤** 계정을 못
    찾은 건은 「⚠️ 입금 웹훅 처리 실패 / 상태: user_not_found」 한 줄만 나갔다 —
    금액도 입금자명도 없어서 받은 사람이 누구 돈인지 찾을 단서가 0개였다.
    돈이 실제로 들어온 쪽이 더 약한 알림을 받던, 뒤집힌 자리다.

    ★§178 — 「같은 이름이 없다」와 「찾아보지 못했다」를 다르게 적는다★
    `name_candidates` 가 `None` 이면 조회 자체가 안 된 것이다. 그것을 「같은 이름
    없음」으로 적으면 운영자는 «가입 안 한 사람이 보낸 돈» 으로 읽고 넘긴다.
    """
    candidates = db_result.get("name_candidates")
    depositor = db_result.get("depositor_name") or payload.get("rcvrNm") or "N/A"
    amount = db_result.get("amount")
    grade = db_result.get("grade") or "N/A"
    days = db_result.get("extend_days") or 30
    amount_str = f"{amount:,}원" if isinstance(amount, int) else str(payload.get("amt", "N/A"))

    if candidates is None:
        found = (
            "입금자명으로 계정을 찾아보지 못했습니다(조회 실패). "
            "어드민에서 직접 찾아야 합니다."
        )
    elif not candidates:
        found = (
            f"이름이 «{depositor}» 인 계정이 없습니다. 가입 전 입금이거나 "
            "예금주가 본인이 아닌 경우입니다 — 입금자에게 확인이 필요합니다."
        )
    else:
        lines = "\n".join(
            f" · {c.get('username', '')} ({c.get('full_name', '')})" for c in candidates
        )
        found = f"이름이 «{depositor}» 인 계정 {len(candidates)}건:\n{lines}"

    try:
        send_telegram_alert(
            "🚨 입금이 라이센스로 이어지지 못했습니다 — 입금자와 맞는 계정을 못 찾음\n"
            f"주문번호: {order_no or 'N/A'}\n"
            f"금액: {amount_str}\n"
            f"입금자: {depositor}\n"
            f"웹훅이 읽은 고객ID: {db_result.get('customer_id', 'N/A')}\n"
            "\n돈은 들어왔고 라이센스는 안 나갔습니다.\n"
            f"{found}\n"
            "맞는 계정을 고른 뒤 수기 연장하세요 — POST /api/payment/manual-extend "
            f'{{"customer_id": "<아이디>", "grade": "{grade}", "days": {days}}}\n'
            "※세틀뱅크에는 규약대로 0000 을 반환했으므로 재전송되지 않습니다."
        )
    except Exception:  # noqa: BLE001 — 알림 실패가 웹훅 응답을 막으면 재전송 폭풍이 난다
        logger.exception("[settlebank] 입금자 미매칭 알림 발송 실패 — order_no=%s", order_no)


async def _handle_settlebank_webhook(payload: dict, db: Session) -> dict:
    """실제 처리 본문 — 위 래퍼가 예외를 삼켜 0000 을 보장한다."""
    # ① 해시 검증 + 기본 파싱
    result = process_webhook(payload)

    if not result["ok"]:
        # 세틀뱅크 규약상 어떤 경우에도 0000 을 반환한다(그래야 재전송 폭풍이 없다).
        # ★그러나 «조용히» 끝내지는 않는다★ (2026-09-15)
        #   종전에는 이 갈래가 곧바로 return 이었다. 응답 문구는 "오류 내부 기록"
        #   이라고 말하는데 **여기서 기록하는 코드가 한 줄도 없었다** — §178 위반이고,
        #   무엇보다 **고객이 돈을 냈는데 라이센스를 못 받는 일이 아무도 모르게**
        #   벌어질 수 있었다. 같은 파일의 예외 갈래는 이미 사람을 부르고 있었는데
        #   (test_exception_is_reported_to_operator) 이 갈래만 빠져 있었다.
        #
        #   ★모든 실패를 부르지는 않는다★ 「결제 자체가 안 된 것」(취소·잔액부족)은
        #   평범한 트래픽이고 우리 쪽에 들어온 돈이 없다. 그것까지 알리면 알림이
        #   소음이 되어 진짜 사고가 묻힌다. 부르는 것은 **돈은 들어왔는데 누구
        #   것인지/얼마짜리인지 모르는 경우**와 해시 불일치뿐이다.
        reason = result.get("reason", "unknown")
        if reason != "payment_failed":
            _alert_unclaimed_payment(reason, order_no=payload.get("mercOrdNo", ""), payload=payload)
        return {"resCd": "0000", "resMsg": "처리 완료 (오류 내부 기록)"}

    # ② DB 트랜잭션: 중복방지 + 라이센스 연장
    order_no = payload.get("mercOrdNo", "")
    db_result = apply_settlebank_payment_to_db(
        db=db,
        order_no=order_no,
        customer_id=result["customer_id"],
        grade=result["grade"],
        amount=result["amount"],
        extend_days=result["extend_days"],
        raw_payload=json.dumps(payload, ensure_ascii=False),
        bank_code=payload.get("bankCd"),
        bank_name=payload.get("bankNm"),
        depositor_name=payload.get("rcvrNm"),
    )

    # ③ 텔레그램 알림
    if db_result["ok"]:
        send_telegram_alert(
            f"✅ 입금 완료 — 라이센스 자동 연장\n"
            f"고객: {db_result.get('username', result['customer_id'])}\n"
            f"등급: {result['grade']}\n"
            f"금액: {result['amount']:,}원\n"
            f"연장: {result['extend_days']}일\n"
            f"만료일: {db_result.get('license_end_date', 'N/A')}"
        )
    elif db_result.get("status") == "duplicate":
        # 중복 웹훅 — 정상 응답만 반환 (재처리 안 함)
        pass
    elif db_result.get("status") == "user_not_found":
        # 입금은 확정됐는데 계정을 못 찾았다 — 돈이 걸린 자리다. 단서를 실어 부른다.
        _alert_unmatched_depositor(order_no, payload, db_result)
    else:
        send_telegram_alert(
            f"⚠️ 입금 웹훅 처리 실패\n"
            f"주문번호: {order_no}\n"
            f"상태: {db_result.get('status')}\n"
            f"메시지: {db_result.get('message', '알 수 없음')}"
        )

    return {"resCd": "0000", "resMsg": "정상"}


@router.post("/manual-extend")
async def admin_manual_extend(
    req: ManualExtendRequest,
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """어드민 수기 입금 확인 후 수동 연장 — DB 라이센스를 실제로 연장한다.

    ★db 를 넘기지 않으면 아무 일도 안 일어난다★ `manual_extend` 는 세션이 없으면
    성공을 위장하지 않고 `status="no_db"` 로 실패를 돌려준다(§178).
    실패 회차도 조용히 넘기지 않고 텔레그램으로 올린다 — 연장이 안 된 줄 모르면
    돈을 낸 고객이 앱에 못 들어간 채 방치된다.
    """
    result = manual_extend(req.customer_id, req.grade, req.days, db=db)
    if result["ok"]:
        send_telegram_alert(
            f"📝 수기 연장 처리\n"
            f"고객: {result.get('username') or req.customer_id}\n"
            f"등급: {req.grade}\n"
            f"연장: {req.days}일\n"
            f"만료일: {result.get('extended_until', 'N/A')}\n"
            f"메모: {req.memo or '없음'}"
        )
    else:
        send_telegram_alert(
            f"⚠️ 수기 연장 실패 — 라이센스가 연장되지 않았습니다\n"
            f"고객: {req.customer_id}\n"
            f"등급: {req.grade}\n"
            f"사유: {result.get('message') or result.get('status') or '알 수 없음'}"
        )
    return result


@router.get("/admin/unresolved-deposits")
def admin_unresolved_deposits(
    limit: int = 100,
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """라이센스로 이어지지 못한 입금 «목록» — 놓친 건을 나중에라도 찾는다.

    ★왜 목록이 필요한가(2026-09-16)★ `user_not_found` 로 멎은 입금은 그 순간
    텔레그램 한 통이 나가고 끝이었다. 밤·휴일에 그 한 통을 놓치면 **다시 볼 곳이
    없었다** — 돈은 들어왔고 라이센스는 안 나간 건이 아무도 모르게 쌓인다.
    행은 이미 `settlebank_payments` 에 남고 있었는데 읽는 곳이 0곳이었다.

    돌려주는 건은 `user_not_found`·`pending`·`error` 다(정상 연장·중복 웹훅·
    운영자가 닫은 건은 뺀다). 입금자명으로 찾은 **계정 후보**도 함께 실어
    알림과 같은 단서를 준다.
    """
    return list_unresolved_deposits(db, limit=max(1, min(limit, 500)))


@router.post("/admin/unresolved-deposits/{order_no}/resolve")
def admin_resolve_deposit(
    order_no: str,
    req: ResolveDepositRequest = Body(default=ResolveDepositRequest()),
    _admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """이 입금은 사람이 처리했다고 닫는다 — 목록에서 사라진다.

    ★라이센스를 여기서 연장하지 «않는다»★ 연장은 `POST /api/payment/manual-extend`
    가 한다. 여기서까지 연장하면 같은 돈이 두 번 반영될 길이 생긴다.
    줄어들지 않는 목록은 곧 아무도 안 읽는 목록이 되므로, 닫는 문을 같이 낸다.
    """
    return resolve_deposit(db, order_no, memo=req.memo,
                           resolved_by=getattr(_admin, "username", "") or "")


@router.get("/prices")
def get_prices():
    """등급별 가격 조회"""
    # ★두 라우트가 **한 함수**에서 문장을 든다★ 결제 방식을 서로 다르게 말하면
    #   고객이 무엇을 믿어야 할지 알 수 없다(`test_payment_plans` 가 못 박는다).
    return {
        "prices": LICENSE_PRICES,
        "note": _payment_note(),
    }


#: 결제 방식 안내 두 벌 — 고객이 요금 화면에서 읽는 **바로 그 문장**이다
#: (PC `PaymentModal`·`MyLicenseModal` 이 `licensePriceNotice` 로 서버 문장을
#:  한 글자도 안 고치고 옮겨 그린다).
#:
#: ★수기 쪽 문장은 한 글자도 안 바뀌었다★ 지금 운영이 그 모드다.
_PAYMENT_NOTE_MANUAL = "현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장"
#: ★자동 쪽 어휘는 이 저장소가 이미 쓰던 말이다★ 「자동 발급(세틀뱅크)」 은
#:  `virtual_account.issue_virtual_account` 의 수기 갈래가 쓰는 낱말이고,
#:  「라이선스 자동 연장」 은 웹훅이 실제로 하는 일이다
#:  (`apply_settlebank_payment_to_db` → `extend_or_issue_license`).
#: ★여기서 «어디서 받나» 를 말하지 않는다(§178)★ 고객이 스스로 가상계좌를
#:  발급받는 화면은 아직 0곳이다(BACKLOG `ᵈʳᵛ-ᵛᵃᵃʷᵃⁱᵗ¹` 가 세었다) — 그 길이
#:  생기기 전에 「여기서 발급하세요」라고 적으면 없는 버튼을 약속하게 된다.
#:  상담 창구는 같은 화면의 `licensePurchaseGuide` 칸이 이미 말한다.
_PAYMENT_NOTE_AUTO = "가상계좌 자동 발급 모드 — 발급받은 계좌로 입금하면 라이선스가 자동 연장됩니다"


def _payment_note() -> str:
    """지금 이 배포가 **실제로 쓰는** 결제 방식을 적는다.

    ★고친 것 — 서버가 확인한 적 없는 사실을 단언하고 있었다(§178)★
    종전에는 이 자리가 「현재 수기 처리 모드 …」 **상수 한 줄**이었다. 즉 배포가
    어느 모드든 요금 화면은 언제나 「수기」라고 말했다. 지금 운영은 수기라서 맞는
    말이지만, ★10월 판매재개로 `SETTLEBANK_MID` 를 켜는 순간 이 문장은 거짓이
    된다★ — 가상계좌가 자동 발급되는 배포에서 고객은 여전히 「계좌이체 후 어드민에서
    수동 연장」을 읽고 **아무 계좌로나 송금한 뒤 사람을 기다린다.** 그 돈은
    주문번호가 없어 `order_no_format`·`user_not_found` 로 멎고, 이 파일이 회차마다
    보강해 온 「돈은 들어왔고 라이센스는 안 나갔습니다」 알림이 바로 그 줄이다.

    ★새 판정 0벌★ 갈림의 잣대는 `issue_virtual_account` 가 쓰는 것과 **같은 한 줄**
    (`if not SETTLEBANK_MID`)이다. 모듈 속성으로 읽어 두 자리가 같은 값을 본다.
    """
    return _PAYMENT_NOTE_AUTO if _va.SETTLEBANK_MID else _PAYMENT_NOTE_MANUAL

#: 한도 칸 이름. 이 목록에 없는 칸은 내보내지 않는다(등급 표에 내부용 칸이
#: 늘어나도 고객 화면으로 새지 않게).
_PUBLIC_LIMIT_KEYS = (
    "max_instances",
    "ai_monthly_limit",
    "backtest_monthly_limit",
    "mock_only",
    "asset_classes",
)


@router.get("/plans", summary="등급별 요금과 한도 (공개)")
def get_plans():
    """파는 등급마다 **금액과 한도를 함께** 준다 — 등급 비교표가 설 바닥이다.

    ★왜 필요했나(실측 2026-09-07)★ 지금까지 공개된 것은 `/prices` 의 **금액뿐**이라,
    앱에서 등급을 올릴지 정하려는 고객이 「500만원과 800만원이 무엇이 다른지」를
    볼 자리가 없었다. 한도는 `GET /api/account/license` 가 주지만 그것은 **내 등급
    하나**다(그것도 로그인해야 한다).

    ★한도는 «결제하면 실제로 받는 것» 기준이다(§178)★ 등급 이름(gold/platinum/
    diamond)과 라이선스 종류(starter/pro/vip)는 서로 다른 두 벌이고, 결제가 실제로
    부여하는 것은 `GRADE_TO_LICENSE_TYPE` 가 가리키는 라이선스 종류다
    (`extend_or_issue_license` 가 그 값으로 발급한다). 그래서 한도도 그 종류에서
    읽는다 — 같은 이름의 `LICENSE_TIERS['gold']` 칸을 쓰면 **고객이 받지 못할 한도**를
    광고하게 된다. 어느 어휘가 파는 상품인지는 아직 확정되지 않았으므로
    (BACKLOG P00 ③ · 회장님 확인 대기) 이 라우트는 **고르지 않고 둘 다 적어 준다**:
    `grade` 는 결제 등급, `license_type` 은 그때 발급되는 종류다.

    ★모르면 그 칸을 아예 빼 버린다★ `null` 은 서버가 「무제한」이라고 **말한** 값이고,
    칸이 없는 것은 「모른다」이다. 둘을 섞으면 화면이 없는 권리를 약속한다.
    """
    from app.services.virtual_account import (
        GRADE_TO_LICENSE_TYPE, LICENSE_PERIOD_DAYS,
    )
    from app.services.instance_manager import LICENSE_TIERS

    plans = []
    for grade, price in LICENSE_PRICES.items():
        row = {"grade": grade, "price": price}

        period = LICENSE_PERIOD_DAYS.get(grade)
        if period is not None:
            row["period_days"] = period

        license_type = GRADE_TO_LICENSE_TYPE.get(grade)
        # 매핑에 없는 등급이면 무엇을 받는지 우리도 모른다 — 지어내지 않는다.
        row["license_type"] = license_type

        tier = LICENSE_TIERS.get(license_type) if license_type else None
        if isinstance(tier, dict):
            label = tier.get("label")
            if label:
                row["license_label"] = label
            limits = {k: tier[k] for k in _PUBLIC_LIMIT_KEYS if k in tier}
            if limits:
                row["limits"] = limits

        plans.append(row)

    return {
        "plans": plans,
        "note": _payment_note(),
        "limits_note": (
            "표의 한도는 결제 후 실제로 부여되는 라이선스 종류를 기준으로 적었습니다."
        ),
    }


class BulkRemindRequest(BaseModel):
    grade: Optional[str] = None
    days_left: int = 7


@router.post("/remind/run")
def run_reminder(_admin: User = Depends(get_current_admin)):
    """수동으로 오늘 알림 실행"""
    from app.services.license_reminder import run_daily_reminders
    return run_daily_reminders()


@router.post("/remind/bulk")
def bulk_remind(
    req: BulkRemindRequest,
    _admin: User = Depends(get_current_admin),
):
    """어드민 전체 수동 발송"""
    from app.services.license_reminder import run_bulk_remind
    return run_bulk_remind(req.grade, req.days_left)
