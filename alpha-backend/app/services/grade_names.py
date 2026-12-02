"""등급 이름 한 벌 — 고객에게 보이는 등급 표기는 여기서만 만든다 (2026-09-17).

── 어쩌다 모았나 ───────────────────────────────────────────────────────────
가상계좌 주문명이 이랬다.

    "ordNm": f"핀큐AI {grade} 라이센스"

`grade` 는 ``gold`` 같은 **영문 키**다. 그래서 고객 입금 통장·결제 기록에는
**「핀큐AI gold 라이센스」** 로 찍힌다. 바로 앞 회차(`9557f8579`)가 상호를
「알파시스템」→「핀큐AI」로 고쳤는데, 고친 그 줄에 **영문 키가 그대로 남아 있었다** —
상호는 맞고 등급은 여전히 고객이 모르는 말이다.

한글 이름표는 **이미 두 벌** 있었다(`deposit_telegram_bot` · `weekly_report`).
세 번째가 필요해진 자리에서 또 베끼면 세 벌이 된다. 그래서 여기로 모았다.

★영문 키를 «지어내서» 덮지 않는다★ `of()` 는 모르는 값을 받으면 받은 것을 그대로
돌려준다. 없는 등급을 「골드」로 위장하면 고객이 낸 돈과 받은 것이 어긋난다(§178).
"""
from __future__ import annotations

#: 제품 이름. 고객에게 나가는 글은 이 이름을 쓴다(`app.config.ts` 의 `name`).
PRODUCT_NAME = "핀큐AI"

#: 등급 영문 키 → 고객에게 보이는 한글 이름.
#: ★칸을 줄이지 않았다★ 두 곳에 있던 표를 **그대로** 옮겼다. 결제 등급
#: (gold·platinum·diamond) 말고 체험·스타터·프로·VIP 도 화면에 쓰이고 있어서,
#: 세 칸으로 줄이면 그 자리들이 영문 키를 그대로 내보낸다.
GRADE_NAMES: dict[str, str] = {
    "trial": "체험",
    "starter": "스타터",
    "pro": "프로",
    "vip": "VIP",
    "gold": "골드",
    "platinum": "플래티넘",
    "diamond": "다이아",
    # ★「등급 미상이지만 돈은 냈다」 — 지어낸 등급이 아니다 (2026-09-30)★
    #   `admin_payment.UNGRADED_LICENSE_TYPE` 와 `admin_members.MIGRATED_LICENSE_TYPE`
    #   이 `License.type` 에 그대로 적는 값이다(월요금 결제 · 이관 유료회원).
    #   어느 등급인지는 **여전히 사람이 정할 몫**이라 골드·플래티넘·다이아 중
    #   하나로 위장하지 않는다 — 이 파일 머리주석이 금한 일이다. 대신 이 저장소가
    #   그 회원을 부를 때 이미 쓰는 말(「이관(유료) 회원」·「유료 갱신」)을 그대로 쓴다.
    "paid": "유료",
}


def of(grade: str | None) -> str:
    """등급 키를 고객이 읽는 이름으로. 모르면 **받은 것을 그대로** 돌려준다."""
    if not grade:
        return ""
    return GRADE_NAMES.get(str(grade).strip().lower(), str(grade).strip())


def license_order_name(grade: str | None) -> str:
    """결제·입금 기록에 찍히는 주문명. 은행 명세에 이 글자가 그대로 남는다.

    ★「라이센스」가 아니라 「라이선스」★ 고객이 읽는 화면(폰·PC)은 이미
    「라이선스」를 쓰고(129곳 대 28곳), 홈페이지 대외 문구도 그렇다.
    """
    name = of(grade)
    return f"{PRODUCT_NAME} {name} 라이선스" if name else f"{PRODUCT_NAME} 라이선스"
