"""가입한 고객에게 **계좌 행 한 개**를 보장한다 — 가입 경로마다 따로 짓지 않는다.

★지어낸 문제가 아니다 — 소스로 셌다(2026-09-24 · 조각 `ᵈʳᵛ-h⁴ᵐ³` · 추측 0건)★

`Account` 행을 만드는 자리는 둘뿐이었다 ::

    app/services/auth_service.py:61   register()      — 아이디·비밀번호 가입
    app/api/routes/trial.py:411       무료체험 신청

그런데 **소셜 로그인 가입**(`app/api/routes/social_auth.py:_get_or_create_user`)은
`User` 만 만들고 `Account` 를 **한 줄도 만들지 않았다.** 카카오·네이버·구글로
「1초 가입」한 고객에게는 계좌 행이 없다. 그 고객이 만나던 것은 이것이다 ::

    POST /api/orders          → `order.py:57` 의 `account.cash_balance` 가
                                `account is None` 이라 **AttributeError** 로 터진다.
                                백엔드의 마지막 한 벌은 `OperationalError` 만 받으므로
                                (`db_outage_text.py`) 이 갈래는 여전히
                                **500 · 평문 `Internal Server Error`** 로 나간다.
    GET  /api/account/summary → 계좌가 없으면 `account_number:"N/A"` 와
                                **전 칸 0** 을 돌려준다(`account.py:297~308`).
                                그 「N/A」를 읽는 화면은 PC·폰 통틀어 **0곳**이라
                                (`git grep`) 고객은 「총자산 0원 · 평가손익 0원(0.00%)」
                                을 **잰 값으로** 읽는다(§178 — 지어낸 값이다).

★그래서 고치는 자리는 화면이 아니라 가입이다★ 화면에서 「계좌가 없습니다」를
말하게 하는 길도 있지만, 그러면 소셜 고객은 여전히 **주문을 못 낸다**. 아이디로
가입한 고객과 같은 것을 받는 것이 맞다 — 소셜 「1초 가입」은 체험 신청 폼이 아니라
**가입 그 자체**다(`trial.py` 가 0원으로 여는 것과 갈리는 까닭이 이것이다).

★값을 새로 정하지 않는다★ 시드는 `register()` 가 쓰던 그 값 그대로다.
"""
from __future__ import annotations

import random
import string

from sqlalchemy.orm import Session

from app.models.models import Account, Holding, Order

__all__ = ["SEED_CASH", "ACCOUNT_NUMBER_DIGITS", "ensure_user_account"]

#: 가입 시 모의 계좌에 들어가는 현금. ★새로 정한 값이 아니다★ —
#: `auth_service.register()` 가 쓰는 값과 **같은 값**을 적은 것이다.
#:
#: ★한 벌로 묶지 못했다(§178 — 안 한 것을 적는다)★ `register()` 가 이 함수를
#: 쓰게 고쳐 봤더니 기존 시험 둘(`test_auth_service.py::TestRegisterUser`)이
#: `auth_service.Account` 를 patch 하고 있어 깨졌다. 그 자리는 이미 옳게 돌고
#: 있어(고객 화면에 바뀌는 것이 0픽셀) 이 회차에서는 되돌렸다 — 여기 값을
#: 고칠 일이 생기면 `auth_service.py:61` 도 같이 봐야 한다.
SEED_CASH = 10_000_000

#: 계좌번호 자릿수 — 같은 자리에서 옮겨 왔다.
ACCOUNT_NUMBER_DIGITS = 12


def ensure_user_account(db: Session, user_id: int) -> Account:
    """`user_id` 의 계좌 행을 돌려준다. 없으면 만든다.

    ★`commit` 하지 않는다★ 부르는 쪽이 이미 한 트랜잭션을 쥐고 있다(소셜 가입은
    `SocialAccount` 와 같이 커밋한다). 여기서 커밋하면 부르는 쪽의 반쯤 된 일이
    같이 나간다.

    ★이미 있으면 **한 칸도 안 건드린다**★ 로그인할 때마다 불리는 자리라(기존
    소셜 고객을 함께 메우려는 것이다) 잔고를 다시 시드로 되돌리면 고객이 굴린
    돈이 사라진다. ★단 하나의 예외는 «열릴 때부터 0원이었고 한 번도 거래된 적
    없는» 계좌다★ — 아래 `_repair_untouched_zero_account` 가 그것을 못 박는다.
    """
    account = db.query(Account).filter(Account.user_id == user_id).first()
    if account is not None:
        _repair_untouched_zero_account(db, account)
        return account

    account = Account(
        user_id=user_id,
        account_number="".join(random.choices(string.digits, k=ACCOUNT_NUMBER_DIGITS)),
        total_assets=SEED_CASH,
        cash_balance=SEED_CASH,
        invested_amount=0,
        total_profit=0,
        total_profit_rate=0,
        daily_profit=0,
        daily_profit_rate=0,
    )
    db.add(account)
    db.flush()
    return account


# ── 열릴 때부터 0원이던 계좌를 메운다 ────────────────────────────────────────
#
# ★지어낸 문제가 아니다(BACKLOG `ᵈʳᵛ-h⁴ᵐ³³¹` ⑴ · 소스로 셌다 · 추측 0건)★
#   2026-09-07 출시부터 `d5d0659f8`(2026-09-24) 전까지, **홈페이지 무료체험**
#   (`trial.php` → `POST /api/v1/trial/register`)은 계좌를 손으로 지으며 전 칸을
#   **0원**으로 열었다. 그 고객은 7일 동안 체험할 것이 하나도 없다 ::
#     · `GET /api/account/summary` 가 총자산·예수금을 **0원**으로 낸다(`account.py:312`).
#     · 모의 매수는 `order.py:60` 의 잔고 게이트에서 **「잔고가 부족합니다」** 로 막힌다.
#   `d5d0659f8` 은 «여는 자리» 만 고쳤다 — **이미 0원 계좌를 받아 둔 고객은 그대로**였고,
#   `cash_balance` 를 채우는 입금·충전 라우트가 이 제품에 **0곳**이라
#   (`git grep cash_balance`) 그 계좌는 영영 0원이다.
#
# ★「0원이면 채운다」로 하지 않는다 — 모의로 굴리다 0원이 된 고객과 갈라야 한다★
#   BACKLOG 가 「그 조합이 안전한지 안 쟀다」고 남긴 자리를 이 회차가 **쟀다**
#   (2026-09-25 · `git grep`·소스로 셌다 · 추측 0건) ::
#   ⑴ `Account.cash_balance` 를 **줄이는 자리는 `order.py` 뿐**이다 — `:80`(매수 체결
#      차감)·`:212`(정정 차액)·`:289`(취소 환불 · 되돌리는 쪽). 그 밖에 이 칸을
#      건드리는 코드는 가입 셋과 이 파일뿐이다. 실자금 주문은 broker 어댑터로
#      직행해 이 칸을 **한 번도 안 탄다**(`instances.py:1911`).
#   ⑵ 그 세 자리는 **전부 `Order` 행과 한 트랜잭션**이다 — `:64` 가 `Order` 를
#      `db.add` 한 뒤 같은 `commit` 에서 차감하고, 정정·취소는 **이미 있는** `Order`
#      를 고친다. 즉 차감이 일어났으면 그 고객에게 `Order` 행이 **반드시 남는다**.
#   ⑶ `Order` 행을 **지우는 코드가 0곳**이다(`git grep 'db.delete('` — 전략·조건식·
#      인스턴스·웹훅·라이선스뿐이고 `Order` 는 0건).
#   그래서 「`Order` 행이 0개」는 **한 번도 거래된 적이 없다**의 증거다. 굴리다 0원이
#   된 고객은 ⑵ 때문에 반드시 `Order` 행을 갖고 있어 이 문에 들어오지 못한다.
#
# ★그래도 더 좁힌다(§178 — 고객 돈이 걸린 자리는 넓게 판단하지 않는다)★
#   `total_assets` 를 쓰는 자리는 **가입 셋뿐**이라(`git grep`) 시드로 열린 계좌는
#   거래를 해도 그 칸이 **10,000,000 으로 남는다.** 즉 `total_assets == 0` 은
#   「0원으로 열렸다」를 따로 한 번 더 증언한다. `invested_amount`(`profit_aggregator:118`
#   이 보유에서 셈한다)와 `Holding` 행까지 **전부 비어 있을 때만** 메운다.
#
# ★값을 새로 정하지 않는다★ 위 `SEED_CASH` 한 벌이고, 앱 무료체험이 받는 그 값이다.
# ★몇 명인지는 못 쟀다(§178)★ 운영 DB 가 쿼터 초과로 죽어 있어 `TrialRegistration`
#   행을 셀 수 없다(BACKLOG 맨 위 항목). 해당 고객이 0명이면 이 함수는 **아무 일도
#   하지 않는다** — 조건을 만족하는 계좌가 없으면 한 칸도 안 건드린다.


def _repair_untouched_zero_account(db: Session, account: Account) -> bool:
    """«열릴 때부터 0원이었고 한 번도 거래된 적 없는» 계좌에만 시드를 넣는다.

    메웠으면 `True`. 한 칸도 안 건드렸으면 `False` — 부르는 쪽은 그때 종전과
    **한 글자도 같게** 돈다.

    ★`commit` 하지 않는다★ `ensure_user_account` 와 같은 규약이다.
    """
    if (account.cash_balance or 0) != 0:
        return False
    if (account.total_assets or 0) != 0:
        return False
    if (account.invested_amount or 0) != 0:
        return False
    # 거래된 적이 있는가 — 위 ⑴⑵⑶ 이 못 박은 증거 둘.
    if db.query(Order.id).filter(Order.user_id == account.user_id).first() is not None:
        return False
    if db.query(Holding.id).filter(Holding.account_id == account.id).first() is not None:
        return False

    account.total_assets = SEED_CASH
    account.cash_balance = SEED_CASH
    db.flush()
    return True
