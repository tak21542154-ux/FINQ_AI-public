"""
virtual_account.py — 가상계좌 결제 서비스
세틀뱅크 가상계좌 API 연동 (추후 API 키 발급 시 활성화)

지금은 수기 처리 모드 — 어드민에서 수동으로 입금 확인 후 라이센스 연장
"""
import os
import hashlib
import hmac
import logging
import re

import httpx
from datetime import datetime, timedelta, timezone
from typing import Optional

from app.services.grade_names import license_order_name

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

# 세틀뱅크 설정 (API 키 발급 후 .env에 설정)
SETTLEBANK_MID = os.getenv("SETTLEBANK_MID", "")       # 상점 아이디
SETTLEBANK_KEY = os.getenv("SETTLEBANK_KEY", "")       # Hash 키
SETTLEBANK_URL = "https://tbnpay.settlebank.co.kr"     # 테스트 URL
# 운영: "https://npay.settlebank.co.kr"

# 등급별 금액(원)
# ★자릿수 표기 주의★ 예전에는 `500_0000` 처럼 4자리씩 끊어 적었다. 값은 맞지만
#   (500_0000 == 5_000_000) **읽는 사람이 50만원으로 오독하기 쉽다.**
#   실제로 이 숫자를 '고쳐야 할 오타' 로 착각하면 요금이 10배 어긋나는 과금 사고가 난다.
#   값은 그대로 두고 3자리 표기로만 통일한다.
LICENSE_PRICES = {
    "gold":     5_000_000,    # 500만원
    "platinum": 8_000_000,    # 800만원
    "diamond":  11_000_000,   # 1,100만원
}

LICENSE_PERIOD_DAYS = {
    "gold":     30,
    "platinum": 30,
    "diamond":  30,
}


def generate_hash(data: str) -> str:
    """세틀뱅크 SHA256 해시 생성"""
    return hashlib.sha256((data + SETTLEBANK_KEY).encode()).hexdigest()


def settlebank_webhook_enabled() -> bool:
    """입금 웹훅을 받을 준비가 됐는가 — Hash 키가 있어야 한다(WO-B4, 2026-10-28).

    ★왜★ `generate_hash` 는 `sha256(data + KEY)` 라 KEY 가 비어 있으면 **누구나**
    정상 해시를 계산할 수 있다. 운영은 아직 수기 모드(`SETTLEBANK_MID` 미설정)인데
    공개 웹훅은 열려 있어서, 주문번호 형식(`ALPHA{고객ID}{시각}`)과 요금표 금액만
    맞추면 가짜 입금으로 라이선스가 연장될 수 있었다. 키가 없으면 라우트가 503 으로
    거절한다 — 세틀뱅크 재전송 폭풍 걱정은 없다(진짜 세틀뱅크는 키 없이 계약되지 않는다).
    """
    return bool(SETTLEBANK_KEY)


#: 주문번호 형식 — ``ALPHA{고객ID}{YYYYMMDDHHMMSS}`` (issue_virtual_account 참조)
_ORDER_NO_RE = re.compile(r"^ALPHA(?P<customer_id>.+?)(?P<stamp>\d{14})$")


def parse_customer_id(order_no: str) -> str:
    """주문번호에서 고객 식별자를 뽑는다. 못 뽑으면 빈 문자열(지어내지 않는다).

    ★고친 문제 (2026-08-18)★ 예전 구현은 이랬다::

        customer_id = order_no.replace("ALPHA", "").split("2026")[0]

    세 가지가 잘못됐다:
      1) **연도가 하드코딩** — 2027-01-01 부터 `split("2026")` 이 아무것도 못 잘라
         고객ID 에 타임스탬프가 통째로 붙는다. 사용자 조회가 전부 실패하고
         **입금이 들어와도 라이센스가 연장되지 않는다.**
      2) 고객ID 에 "2026" 이 들어가면(예: `user2026`) 거기서 잘려 엉뚱한 ID 가 된다.
      3) `.replace` 는 **모든** "ALPHA" 를 지운다 — 접두사만 떼야 하는데
         고객ID 안의 "ALPHA" 까지 사라진다.

    끝의 14자리 타임스탬프를 기준으로 자르므로 연도와 무관하게 동작한다.
    """
    m = _ORDER_NO_RE.match(order_no or "")
    if not m:
        logger.warning("[VA] 주문번호 형식 불일치 — 고객ID 추출 불가: %r", order_no)
        return ""
    return m.group("customer_id")


async def issue_virtual_account(
    customer_id: str,
    customer_name: str,
    grade: str,
    amount: Optional[int] = None,
) -> dict:
    """
    가상계좌 발급
    Returns: {ok, account_no, bank_code, bank_name, expire_date, amount}
    """
    # ── 등급·금액 검증 ─────────────────────────────────────────────────────
    # ★모르는 등급에 «성공» 을 돌려주지 않는다★ (2026-09-15)
    #   종전에는 `LICENSE_PRICES.get(grade, 0)` 이라 모르는 등급이 들어오면
    #   **ok=True 에 amount=0** 이 나갔다. 고객에게는 「0원을 입금하세요」가 가고,
    #   실모드에서는 세틀뱅크에 amt="0" 으로 **진짜 0원짜리 가상계좌**가 발급된다.
    #   §178 — 안 된 것을 됐다고 말하지 않는다.
    #
    #   ★특히 위험했던 것★ 이 함수는 결제 등급(gold/platinum/diamond)을 받는데,
    #   라이선스 쪽 어휘는 starter/pro/vip 다(아래 GRADE_TO_LICENSE_TYPE 이 잇는다).
    #   라이선스 어휘를 그대로 넣는 것은 **누구나 할 법한 실수**인데, 그 셋이 전부
    #   조용히 0원으로 떨어졌다.
    #
    #   같은 모듈의 `manual_extend` 는 이미 모르는 등급을 실패로 돌려준다
    #   (`status="unknown_grade"`). 발급 쪽만 그 규율에서 빠져 있었다.
    if grade not in LICENSE_PRICES:
        logger.error("[VA] 알 수 없는 등급으로 발급 시도 — grade=%r", grade)
        return {
            "ok": False,
            "status": "unknown_grade",
            "error": (
                f"알 수 없는 등급입니다: {grade} "
                f"(가능한 등급: {', '.join(sorted(LICENSE_PRICES))})"
            ),
        }

    amt_resolved = amount if amount is not None else LICENSE_PRICES[grade]
    if not isinstance(amt_resolved, int) or amt_resolved <= 0:
        logger.error("[VA] 0 이하 금액으로 발급 시도 — grade=%s amount=%r", grade, amount)
        return {
            "ok": False,
            "status": "invalid_amount",
            "error": f"발급 금액이 올바르지 않습니다: {amount!r}",
        }

    # ★요금표에 없는 금액은 나중에 «입금돼도 라이센스가 안 나간다»★
    #   `process_webhook` 은 요금표와 정확히 일치하는 금액만 등급으로 인정한다.
    #   막지는 않는다(판촉가·분할입금 같은 의도적 쓰임이 있을 수 있다) — 다만
    #   그대로 두면 고객이 돈을 내고 못 받으므로, 낼 때 기록은 남긴다.
    if amt_resolved not in LICENSE_PRICES.values():
        logger.warning(
            "[VA] 요금표에 없는 금액으로 발급 — 입금돼도 자동 연장되지 않는다 "
            "(수기 처리 필요) grade=%s amount=%s 요금표=%s",
            grade, amt_resolved, sorted(LICENSE_PRICES.values()),
        )

    if not SETTLEBANK_MID:
        # 수기 처리 모드
        logger.info(f"[VA] 수기 처리 모드 — 고객: {customer_name}, 등급: {grade}")
        return {
            "ok": True,
            "mode": "manual",
            "message": "수기 처리 모드 — 어드민에서 입금 확인 후 수동 연장",
            # ★지어낸 계좌번호를 고객에게 건네지 않는다(§178)★ 여기 있던
            #   「국민은행 123-456-789012」 은 실제 계좌가 아니라 자리표시자였고,
            #   상호도 「(주)레벨인베스트먼트」 라는 오타였다(정본은 ㈜라벨인베스트먼트,
            #   사업자등록번호 222-87-00902 — 홈페이지 사업자정보).
            #   ★지금 이 값을 읽는 화면은 없다★ 그래서 「고객이 가짜 계좌를 보고
            #   있었다」 는 아니다. 다만 이 경로가 화면에 붙는 순간 그렇게 된다.
            #   모르는 것은 지어내지 않고, 모른다고 적는다.
            "bank_info": "자동 발급(세틀뱅크)이 설정되지 않았습니다 — 입금 계좌는 어드민에서 안내합니다",
            # 위에서 검증한 값을 그대로 쓴다 — 여기서 다시 셈하면 두 자리가 어긋난다.
            "amount": amt_resolved,
        }

    try:
        order_no = f"ALPHA{customer_id}{datetime.now().strftime('%Y%m%d%H%M%S')}"
        amt = amt_resolved   # 위에서 검증·확정한 금액(0 이하·모르는 등급은 이미 걸러졌다)
        expire = (datetime.now() + timedelta(days=3)).strftime("%Y%m%d")

        payload = {
            "hdInfo": "IA_VPAY1.0",
            "mercId": SETTLEBANK_MID,
            "mercOrdNo": order_no,
            "rcvrNm": customer_name,
            "bankCd": "004",  # 국민은행
            "amt": str(amt),
            "expDt": expire,
            "expTm": "235959",
            # ★등급을 영문 키로 내보내지 않는다★ 이 글자는 고객 입금 통장·결제
            #   기록에 그대로 남는다. 앞 회차가 상호를 고치면서도 「gold」 는 그대로
            #   둬서 「핀큐AI gold 라이센스」 가 찍히고 있었다.
            "ordNm": license_order_name(grade),
            "vbankReqIp": "127.0.0.1",
        }
        hash_data = SETTLEBANK_MID + order_no + str(amt)
        payload["hashCd"] = generate_hash(hash_data)

        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.post(f"{SETTLEBANK_URL}/v1/vbank/issue", json=payload)
            data = res.json()

        if data.get("resCd") == "0000":
            return {
                "ok": True,
                "order_no": order_no,
                "account_no": data["vbankNo"],
                "bank_code": data["bankCd"],
                "bank_name": data["bankNm"],
                "expire_date": expire,
                "amount": amt,
                "customer_id": customer_id,
            }
        return {"ok": False, "error": data.get("resMsg", "가상계좌 발급 실패")}

    except Exception as e:
        logger.error(f"[VA] 발급 오류: {e}")
        return {"ok": False, "error": str(e)}


def process_webhook(payload: dict) -> dict:
    """
    세틀뱅크 입금 웹훅 처리
    입금 확인 → 라이센스 자동 연장
    """
    try:
        # 해시 검증
        merc_id = payload.get("mercId", "")
        order_no = payload.get("mercOrdNo", "")
        amt = payload.get("amt", "")
        res_cd = payload.get("resCd", "")

        expected_hash = generate_hash(merc_id + order_no + amt + res_cd)
        # ★상수시간 비교★ 일반 `!=` 는 앞자리부터 다른 지점에서 즉시 끝나 응답
        #   시간에 정보가 샌다. 금액을 확정하는 결제 웹훅이므로 표준대로 맞춘다.
        # ★비교 자체가 터지지 않게 한다★ `hmac.compare_digest` 는 비ASCII 문자열에
        #   TypeError 를 던진다. 종전에는 그게 아래 `except Exception` 으로 떨어져
        #   **평범한 해시 불일치가 「처리 오류」로 둔갑**했고, 2026-09-15 에 미처리
        #   입금 알림을 붙이자 **누구든 한글 hashCd 를 반복 전송해 텔레그램을 도배할
        #   수 있는 통로**가 됐다(그 알림을 붙이며 이 테스트가 잡아냈다).
        #   해시가 될 수 없는 값은 예외가 아니라 **불일치**다 — 그렇게 판정한다.
        given = str(payload.get("hashCd") or "")
        if not given.isascii():
            logger.warning("[VA] 해시 형식이 아님(비ASCII) — order_no=%s", order_no)
            return {"ok": False, "error": "hash mismatch", "reason": "hash_mismatch"}
        if not hmac.compare_digest(given, expected_hash):
            logger.warning("[VA] 해시 검증 실패 — order_no=%s", order_no)
            return {"ok": False, "error": "hash mismatch", "reason": "hash_mismatch"}
        # ★상점 ID 대조(WO-B4)★ 설정된 MID 와 다르면 우리 상점의 입금이 아니다.
        #   MID 미설정(수기 모드)이면 대조할 값이 없어 건너뛴다 — 그 경우 라우트가 이미
        #   키 부재로 막는다.
        if SETTLEBANK_MID and merc_id != SETTLEBANK_MID:
            logger.warning("[VA] 상점 ID 불일치 — mercId=%s order_no=%s", merc_id, order_no)
            return {"ok": False, "error": "mercId mismatch", "reason": "merc_id_mismatch"}

        if res_cd != "0000":
            # ★이것은 «정상 트래픽»이다★ 고객이 취소했거나 잔액이 모자랐다는 뜻이고,
            #   우리 쪽에 들어온 돈은 없다. 그래서 사람을 부르지 않고 로그만 남긴다
            #   (여기에 알림을 걸면 평범한 결제 취소마다 알림이 울려 진짜 사고가 묻힌다).
            #   종전에는 로그조차 없어 «결제 실패가 몇 건인지»를 셀 수조차 없었다.
            logger.info(
                "[VA] 결제 미완료 — order_no=%s resCd=%s resMsg=%s",
                order_no, res_cd, payload.get("resMsg"),
            )
            return {
                "ok": False,
                "error": f"결제 실패: {payload.get('resMsg')}",
                "reason": "payment_failed",
            }

        # 입금 완료 처리
        customer_id = parse_customer_id(order_no)
        if not customer_id:
            # 형식이 어긋나면 **추측하지 않는다** — 엉뚱한 사용자에게 라이센스를
            # 붙이는 것이 처리 실패보다 훨씬 나쁘다(§178).
            # ★그러나 돈은 이미 들어왔다★ resCd 가 0000 이므로 입금은 성사됐는데
            #   누구 것인지 모르는 상태다. 조용히 버리면 «고객은 냈는데 못 받는»
            #   일이 아무도 모르게 벌어진다 — 반드시 사람을 불러야 한다.
            logger.error("[VA] 입금됐으나 주문번호에서 고객을 못 읽음 — order_no=%s", order_no)
            return {"ok": False, "error": "order_no format mismatch", "reason": "order_no_format"}
        amount = int(amt)

        # 등급 확인
        grade = None
        for g, price in LICENSE_PRICES.items():
            if amount == price:
                grade = g
                break

        if not grade:
            # ★돈은 들어왔는데 어느 등급인지 모른다★ 요금표를 고치고 이 표를 안
            #   고쳤거나, 고객이 임의 금액을 보냈거나, 은행 수수료가 빠진 경우다.
            #   어느 쪽이든 고객은 돈을 냈고 라이센스는 안 나간다.
            logger.error(
                "[VA] 입금 금액이 요금표에 없음 — order_no=%s amount=%s 요금표=%s",
                order_no, amount, sorted(LICENSE_PRICES.values()),
            )
            return {"ok": False, "error": "amount mismatch", "reason": "amount_mismatch"}

        logger.info(f"[VA] 입금 완료 — 고객: {customer_id}, 등급: {grade}, 금액: {amount:,}원")

        return {
            "ok": True,
            "customer_id": customer_id,
            "grade": grade,
            "amount": amount,
            "extend_days": LICENSE_PERIOD_DAYS[grade],
        }

    except Exception as e:
        logger.exception("[VA] 웹훅 처리 오류: %s", e)
        return {"ok": False, "error": str(e), "reason": "exception"}


def manual_extend(
    customer_id: str,
    grade: str,
    days: int = 30,
    db: Optional[Session] = None,
) -> dict:
    """수기 입금 확인 후 어드민에서 수동 연장 — **실제로 DB 라이센스를 연장한다.**

    ★고친 문제 (2026-09-06)★ 예전 구현은 이랬다::

        return {"ok": True, "extended_until": (datetime.now() + ...).strftime(...)}

    **DB 를 한 줄도 건드리지 않고** 계산한 날짜만 돌려주었다. 그래서 입금을 확인한
    어드민이 이 버튼을 눌러도 어드민 화면과 텔레그램에는 「📝 수기 연장 처리」가
    뜨는데 **고객의 라이센스는 그대로**였다. 고객은 돈을 냈는데 앱에 못 들어가고,
    어드민은 처리했다고 믿으니 아무도 원인을 못 찾는다 — 전형적인 가짜 성공(§178).
    지금 운영이 광고하는 결제 방식이 바로 이 「수기 처리 모드」다
    (`GET /api/payment/prices` 의 note).

    연장 규칙은 세틀뱅크 자동 처리와 **같은 함수**(`extend_or_issue_license`)를 쓴다.
    같은 금액을 낸 고객이 입금 방식에 따라 다른 만료일을 받으면 안 된다.

    Args:
        customer_id: username 우선, 없으면 email 로 조회한다 — 이메일은 **대소문자를
            무시한다**(세틀뱅크 웹훅·로그인과 **같은 함수**: `_resolve_paying_user`).
        grade: gold / platinum / diamond
        days: 연장 일수
        db: DB 세션. **없으면 아무것도 하지 않고 실패를 돌려준다**(성공 위장 금지).
    """
    from app.models.models import User

    base = {"ok": False, "customer_id": customer_id, "grade": grade, "extend_days": days}

    if db is None:
        logger.error("[VA] 수기 연장 호출에 DB 세션이 없다 — 연장하지 않았다: %s", customer_id)
        return {
            **base,
            "status": "no_db",
            "message": "DB 세션 없이 호출돼 라이센스를 연장하지 못했습니다.",
        }

    if grade not in GRADE_TO_LICENSE_TYPE:
        return {
            **base,
            "status": "unknown_grade",
            "message": (
                f"알 수 없는 등급입니다: {grade} "
                f"(가능: {', '.join(GRADE_TO_LICENSE_TYPE)})"
            ),
        }

    try:
        days = int(days)
    except (TypeError, ValueError):
        days = 0
    if days <= 0:
        return {
            **base,
            "status": "invalid_days",
            "message": "연장 일수는 1 이상이어야 합니다.",
        }

    user = _resolve_paying_user(db, customer_id)
    if not user:
        logger.warning("[VA] 수기 연장 — 사용자 미발견: %s", customer_id)
        return {
            **base,
            "status": "user_not_found",
            "message": f"사용자를 찾을 수 없습니다: {customer_id}",
        }

    now = datetime.now(timezone.utc)
    license_type = GRADE_TO_LICENSE_TYPE[grade]
    new_license, prev_end = extend_or_issue_license(db, user, license_type, days, now)
    user.is_active = True
    db.commit()

    _notify_payment_confirmed(db, user, new_license, prev_end)

    from app.services.license_service import kst_date_str

    end_str = kst_date_str(new_license.end_date, fallback="N/A")
    logger.info(
        "[VA] 수기 연장 완료: user=%s, grade=%s, days=%s, 만료일=%s",
        user.username, grade, days, end_str,
    )
    return {
        "ok": True,
        "status": "license_extended",
        "customer_id": customer_id,
        "user_id": user.id,
        "username": user.username,
        "grade": grade,
        "license_type": license_type,
        "license_key": new_license.license_key,
        "extend_days": days,
        "prev_end_date": kst_date_str(prev_end, fallback=None) if prev_end else None,
        "extended_until": end_str,
    }


# ──────────────────────────────────────────────────────────
# DB 연동 라이센스 자동 연장 (세틀뱅크 웹훅 처리)
# ──────────────────────────────────────────────────────────

# 등급 → license.type 매핑
GRADE_TO_LICENSE_TYPE = {
    "gold": "starter",       # 골드 → starter 플랜 30일
    "platinum": "pro",       # 플래티넘 → pro 플랜 30일
    "diamond": "vip",        # 다이아 → vip 플랜 30일
}


def _resolve_paying_user(db, customer_id: str):
    """돈을 낸 사람을 찾는다 — ★아이디 먼저, 없으면 이메일(대소문자 무시)★.

    ★고친 문제(2026-10-01 · 조각 ᵈʳᵛ-ᵛᵃᵉᵐᶜᵃˢᵉ)★ 이 두 자리(수기 연장 · 세틀뱅크
    웹훅)만 `User.email == customer_id` 로 **글자까지** 대조했다. 이메일로 사람을
    찾는 다른 여덟 자리는 이미 대소문자를 무시한다 — 로그인
    (`auth_service.resolve_login_user`) · 비밀번호 재설정(`resolve_user_by_email`) ·
    소셜 통합 · 홈페이지 SSO · 그누보드 ingest·SSO · 무료체험 중복거절.

    ★그래서 무엇이 벌어졌나★ 홈페이지로 무료체험을 신청한 고객은 **아이디를 고른
    적이 없다**(`trial.py:_generate_username` 이 서버에서 짓는다). 입금을 확인한
    운영자에게 고객이 적어 주는 유일한 식별자는 **제 이메일**인데, `Hong@Gmail.com`
    으로 가입한 고객이 `hong@gmail.com` 이라고 적으면 이 문은 `user_not_found` 를
    돌려줬다 — ★돈은 들어왔고 라이선스는 안 나간★ 채 멎는다. 지금 운영이 광고하는
    결제 방식이 바로 이 수기 연장이다(`GET /api/payment/prices` 의 note).

    ★종전 조회는 한 줄도 안 바뀐다★ 로그인이 쓰는 함수를 **그대로** 부른다 —
    아이디 조회가 **먼저**이고(그래서 아이디와 남의 이메일이 겹쳐도 아이디가 이긴다),
    이메일 갈래는 `@` 가 있을 때만 돈다. **부분일치는 없다** — `hong@gmail.com` 이
    `hong@gmail.com.kr` 을 열지 않는다(앞 조각 `40bfe4009` 와 같은 규율: 돈이 붙는
    경로에서 부분일치로 사람을 고르지 않는다).
    """
    from app.services.auth_service import resolve_login_user

    return resolve_login_user(db, customer_id or "")


def find_depositor_candidates(db, depositor_name: Optional[str], limit: int = 5):
    """입금자명과 «이름이 같은 계정» 을 찾아 준다.

    ★왜 필요한가★ 입금은 확인됐는데 `customer_id` 로 계정을 못 찾으면, 돈은 들어왔고
    라이센스는 안 나간 상태로 멎는다. 그때 운영자에게 「사용자 미발견」이라고만
    알리면 **누구 돈인지 찾는 일이 통째로 사람 몫**이 된다. 은행이 알려 주는 것은
    입금자명(예금주)뿐이니, 그 이름으로 계정을 미리 찾아 알림에 같이 실어 준다.

    ★«못 찾았다» 와 «못 찾아봤다» 를 가른다(§178)★
        - `[]`   : 실제로 조회했고 같은 이름이 없다.
        - `None` : 조회 자체를 못 했다(이름이 비었거나 DB 조회 실패).
      둘을 뭉쳐 「후보 없음」이라고 적으면, 조회가 깨진 날에도 운영자는
      「가입 안 한 사람이 보낸 돈」으로 읽고 넘긴다.

    돈이 걸린 경로에서 부르므로 **여기서 터져도 결제 처리를 막지 않는다.**
    """
    from app.models.models import User

    name = (depositor_name or "").strip()
    if not name:
        return None
    try:
        rows = (
            db.query(User)
            .filter(User.full_name == name)
            .limit(limit)
            .all()
        )
        return [
            {
                "username": getattr(u, "username", "") or "",
                "full_name": getattr(u, "full_name", "") or "",
            }
            for u in rows
        ]
    except Exception as e:  # noqa: BLE001 — 조회 실패가 입금 처리를 막으면 안 된다
        logger.warning("[VA] 입금자명 후보 조회 실패: name=%s, %s", name, e)
        return None


def _notify_payment_confirmed(db, user, new_license, prev_end) -> None:
    """결제 확인 안내(메일+푸시) — **best-effort**.

    ★고객이 겪던 일★ 입금이 확인돼 라이센스가 늘어나도 고객에게는 한 통도 안 갔다.
    자동(세틀뱅크 웹훅)·수기(어드민) 두 길 모두 여기로 모은다 — 같은 돈을 낸
    고객이 입금 처리 방식에 따라 다른 안내를 받으면 안 된다.

    ★여기서 터져도 결제는 이미 끝나 있다★ 호출부는 db.commit() 뒤에 부른다.
    알림 실패가 라이센스 연장을 되돌리지 않는다.
    """
    try:
        from app.services.license_service import kst_date_str
        from app.services.notification_service import (
            send_payment_confirmed_notification,
        )

        send_payment_confirmed_notification(
            db=db,
            user_id=user.id,
            full_name=getattr(user, "full_name", None) or user.username,
            email=getattr(user, "email", None) or "",
            license_key=new_license.license_key,
            license_type=new_license.type,
            end_date=kst_date_str(new_license.end_date, fallback="N/A"),
            is_new=prev_end is None,
            prev_end_date=kst_date_str(prev_end, fallback="") if prev_end else "",
        )
    except Exception as e:  # noqa: BLE001 — 알림 실패가 결제를 막으면 안 된다
        logger.error("[VA] 결제 확인 알림 실패: user_id=%s, %s", getattr(user, "id", None), e)


def extend_or_issue_license(
    db: Session,
    user,
    license_type: str,
    extend_days: int,
    now: datetime,
):
    """활성 라이센스가 있으면 연장, 없으면 신규 발급한다. **commit 은 호출자가 한다.**

    세틀뱅크 웹훅(자동)과 어드민 수기 연장(manual_extend)이 **같은 규칙**을 쓰도록
    한 자리에 모은 것이다. 두 경로가 서로 다르게 연장하면 같은 금액을 낸 고객이
    입금 방식에 따라 다른 만료일을 받는다.

    Returns:
        (라이센스 객체, 연장 전 만료일 or None)
    """
    from app.models.models import License

    active_lic = (
        db.query(License)
        .filter(License.user_id == user.id, License.status == "active")
        .order_by(License.end_date.desc())
        .first()
    )

    if active_lic:
        # 기존 활성 라이센스 연장
        end_base = active_lic.end_date
        if end_base is None:
            end_base = now
        elif end_base.tzinfo is None:
            end_base = end_base.replace(tzinfo=timezone.utc)
        prev_end = end_base
        # 현재보다 미래면 거기서 연장, 이미 만료됐으면 오늘부터
        base = max(end_base, now)
        active_lic.end_date = base + timedelta(days=extend_days)
        active_lic.type = license_type
        active_lic.updated_at = now
        logger.info(
            f"[VA] 라이센스 연장: user={user.username}, "
            f"기존={end_base.date()} → 신규={active_lic.end_date.date()}"
        )
        return active_lic, prev_end

    # 신규 라이센스 발급
    #   ★정합성★ `create_license()` 는 내부에서 db.commit() 한다. 그대로 쓰면
    #   ①라이센스가 먼저 커밋되고 ②payment_record 는 아직 status='pending'
    #   인 상태로 함께 커밋된 뒤 ③아래에서 다시 커밋하는 2단 구조가 된다.
    #   두 커밋 사이에 프로세스가 죽으면 **라이센스는 발급됐는데 결제 이력은
    #   pending** 으로 남고, 재전송은 unique(order_no)에 걸려 duplicate 로
    #   무시되므로 불일치가 영구화된다. 여기서는 add 만 하고 호출자가 한 번에
    #   커밋한다(create_license 는 다른 호출부가 있어 시그니처를 바꾸지 않음).
    from app.services.license_service import generate_license_key

    for _ in range(10):
        key = generate_license_key()
        if not db.query(License).filter(License.license_key == key).first():
            break
    else:
        raise RuntimeError("라이센스 키 생성 실패 (10회 충돌)")

    new_license = License(
        user_id=user.id,
        license_key=key,
        type=license_type,
        start_date=now,
        end_date=now + timedelta(days=extend_days),
        status="active",
    )
    db.add(new_license)
    logger.info(
        f"[VA] 신규 라이센스 발급: user={user.username}, "
        f"type={license_type}, days={extend_days}"
    )
    return new_license, None


def apply_settlebank_payment_to_db(
    db: Session,
    order_no: str,
    customer_id: str,
    grade: str,
    amount: int,
    extend_days: int,
    raw_payload: Optional[str] = None,
    bank_code: Optional[str] = None,
    bank_name: Optional[str] = None,
    depositor_name: Optional[str] = None,
) -> dict:
    """
    세틀뱅크 웹훅 수신 후 DB 트랜잭션 처리:
    1. 중복 처리 방지 (order_no unique check)
    2. SettlebankPayment 이력 저장
    3. User 조회 (username 또는 email)
    4. 기존 활성 라이센스 연장 또는 신규 발급
    5. 처리 결과 반환

    Returns:
        {"ok": bool, "status": str, "license_end_date": str, ...}
    """
    from app.models.payment import SettlebankPayment
    from app.models.models import User, License

    now = datetime.now(timezone.utc)

    # ① 중복 처리 방지
    existing = db.query(SettlebankPayment).filter(
        SettlebankPayment.order_no == order_no
    ).first()
    if existing:
        logger.warning(f"[VA] 중복 웹훅 무시: order_no={order_no}, 기존 상태={existing.status}")
        return {
            "ok": False,
            "status": "duplicate",
            "message": f"이미 처리된 주문번호입니다 (status={existing.status})",
            "order_no": order_no,
        }

    # ② 결제 이력 레코드 초기화 (pending으로 우선 insert)
    payment_record = SettlebankPayment(
        order_no=order_no,
        amount=amount,
        grade=grade,
        extend_days=extend_days,
        bank_code=bank_code,
        bank_name=bank_name,
        depositor_name=depositor_name,
        status="pending",
        raw_payload=raw_payload,
    )
    db.add(payment_record)
    try:
        db.flush()  # ID 확보 (commit 전)
    except IntegrityError:
        # ★경합★ 위 SELECT 통과 후 다른 워커가 먼저 INSERT 한 경우.
        #   세틀뱅크는 웹훅을 재전송하므로 동시 도착이 실제로 일어난다.
        #   order_no 는 unique 라 여기서 걸린다 — 라이센스 연장(아래 ④)보다
        #   **앞서** 터지므로 이중 연장은 발생하지 않는다. 조용히 중복 처리한다.
        db.rollback()
        logger.warning("[VA] 중복 웹훅(경합) 무시: order_no=%s", order_no)
        return {
            "ok": False,
            "status": "duplicate",
            "message": "이미 처리 중인 주문번호입니다(동시 수신).",
            "order_no": order_no,
        }

    # ③ User 조회 — customer_id를 username으로 우선 조회, 없으면 email(대소문자 무시)
    user = _resolve_paying_user(db, customer_id)

    if not user:
        payment_record.status = "user_not_found"
        payment_record.error_message = f"customer_id={customer_id} 에 해당하는 사용자 없음"
        payment_record.processed_at = now
        db.commit()
        logger.warning(f"[VA] 사용자 미발견: customer_id={customer_id}")
        # ★돈은 들어왔고 라이센스는 안 나갔다★ 이 갈래를 「처리 실패」로만 돌려주면
        #   운영자는 주문번호 하나만 받는다. 은행이 알려 주는 입금자명으로 계정을
        #   여기서 찾아 같이 돌려준다 — 알림이 «다음에 할 일» 까지 말할 수 있게.
        return {
            "ok": False,
            "status": "user_not_found",
            "message": f"사용자를 찾을 수 없습니다: {customer_id}",
            "order_no": order_no,
            "customer_id": customer_id,
            "depositor_name": depositor_name or "",
            "amount": amount,
            "grade": grade,
            "extend_days": extend_days,
            "name_candidates": find_depositor_candidates(db, depositor_name),
        }

    payment_record.user_id = user.id

    # ④ 라이센스 처리
    license_type = GRADE_TO_LICENSE_TYPE.get(grade, "starter")
    new_license, prev_end = extend_or_issue_license(
        db, user, license_type, extend_days, now
    )

    # 사용자 활성화 보장
    user.is_active = True

    # ⑤ 처리 완료
    payment_record.status = "license_extended"
    payment_record.processed_at = now
    db.commit()

    _notify_payment_confirmed(db, user, new_license, prev_end)

    # 운영 로그도 KST — 고객에게 나간 만료일과 다른 날짜가 찍히면 대조가 안 된다.
    from app.services.license_service import kst_date_str

    end_date_str = kst_date_str(new_license.end_date, fallback="N/A")
    logger.info(
        f"[VA] 처리 완료: order_no={order_no}, user={user.username}, "
        f"grade={grade}, 만료일={end_date_str}"
    )

    return {
        "ok": True,
        "status": "license_extended",
        "user_id": user.id,
        "username": user.username,
        "grade": grade,
        "license_type": license_type,
        "extend_days": extend_days,
        "license_end_date": end_date_str,
        "order_no": order_no,
    }


# ──────────────────────────────────────────────────────────────────────────
# 라이센스로 이어지지 못한 입금 — «목록» 으로 남긴다
# ──────────────────────────────────────────────────────────────────────────
# ★왜 필요한가(2026-09-16)★ `user_not_found` 로 멎은 입금은 그 순간 텔레그램
#   한 통이 나가고 끝이었다. 밤·휴일에 놓치면 **다시 볼 곳이 없다** — 돈은
#   들어왔고 라이센스는 안 나간 건이 아무도 모르게 쌓인다. 행은 이미
#   `settlebank_payments` 에 남고 있었는데(`models/payment.py`) 그 행을 읽는
#   화면·API 가 0곳이었다.
#
# ★「처리했다」를 사람이 적을 수 있어야 한다★ 줄어들지 않는 목록은 곧 안 읽는
#   목록이 된다. 수기 연장을 마친 건은 운영자가 여기서 닫는다(RESOLVED_STATUS).

# 이 상태의 행은 «끝난 것» 이다 — 목록에서 뺀다.
SETTLED_DEPOSIT_STATUSES = ("license_extended", "duplicate", "resolved_manually")
RESOLVED_DEPOSIT_STATUS = "resolved_manually"


def _deposit_row_to_dict(db, row) -> dict:
    from app.services.license_service import kst_datetime_str

    return {
        "order_no": row.order_no,
        "status": row.status,
        "amount": row.amount,
        "grade": row.grade,
        "extend_days": row.extend_days,
        "bank_name": row.bank_name,
        "depositor_name": row.depositor_name or "",
        "error_message": row.error_message,
        "created_at": kst_datetime_str(row.created_at),
        "processed_at": kst_datetime_str(row.processed_at),
        # ★§178★ `None` = 찾아보지 못했다 / `[]` = 찾았는데 같은 이름이 없다.
        #   뭉치면 조회가 깨진 날에도 「가입 안 한 사람이 보낸 돈」으로 읽힌다.
        "name_candidates": find_depositor_candidates(db, row.depositor_name),
    }


def list_unresolved_deposits(db, limit: int = 100) -> dict:
    """라이센스로 이어지지 못한 입금 목록 — 최근 것부터.

    `license_extended`(정상 연장)·`duplicate`(중복 웹훅)·`resolved_manually`
    (운영자가 닫음) 를 뺀 나머지 — 즉 `user_not_found`·`pending`·`error` 다.
    """
    from app.models.payment import SettlebankPayment

    rows = (
        db.query(SettlebankPayment)
        .filter(~SettlebankPayment.status.in_(SETTLED_DEPOSIT_STATUSES))
        .order_by(SettlebankPayment.created_at.desc())
        .limit(limit)
        .all()
    )
    return {
        "ok": True,
        "count": len(rows),
        "limit": limit,
        "items": [_deposit_row_to_dict(db, r) for r in rows],
    }


def resolve_deposit(db, order_no: str, memo: str = "", resolved_by: str = "") -> dict:
    """이 입금은 사람이 처리했다고 닫는다 — 목록에서 사라진다.

    ★라이센스를 여기서 연장하지 «않는다»★ 연장은 `manual_extend` 가 한다.
    이 함수가 연장까지 하면 같은 돈이 두 번 반영될 길이 생긴다. 여기는
    「이미 처리한 건을 목록에서 지운다」만 한다 — 그래서 돌려주는 말도
    「연장했습니다」가 아니라 「처리 완료로 표시했습니다」다(§178).
    """
    from app.models.payment import SettlebankPayment

    row = db.query(SettlebankPayment).filter(
        SettlebankPayment.order_no == order_no
    ).first()
    if not row:
        return {"ok": False, "status": "not_found",
                "message": f"그런 주문번호가 없습니다: {order_no}"}
    if row.status in SETTLED_DEPOSIT_STATUSES:
        return {"ok": False, "status": row.status,
                "message": f"이미 끝난 건입니다 (status={row.status})",
                "order_no": order_no}

    prev_status = row.status
    note = f"[처리완료 표시] {resolved_by or '알 수 없음'}"
    if memo:
        note += f" — {memo}"
    row.error_message = f"{row.error_message}\n{note}" if row.error_message else note
    row.status = RESOLVED_DEPOSIT_STATUS
    row.processed_at = datetime.now(timezone.utc)
    db.commit()
    logger.info("[VA] 입금 처리완료 표시: order_no=%s (이전=%s, by=%s)",
                order_no, prev_status, resolved_by or "?")
    return {"ok": True, "status": RESOLVED_DEPOSIT_STATUS,
            "order_no": order_no, "previous_status": prev_status,
            "message": "처리 완료로 표시했습니다(라이센스 연장은 별도입니다)."}
