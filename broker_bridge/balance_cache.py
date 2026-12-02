"""잔고 캐시(`_cache["balance"]`)를 얹는 순수 모듈.

★왜 있는가 — 실측(2026-09-05, BACKLOG 조각 ㋿¹⁹⁵ᶠ′³ᶜ)★

브리지는 예수금을 **두 갈래**로 캐시에 쓰고 있었고, 둘이 같은 `deposit` 키를 다퉜다.

  ① `opw00001`(예수금)  → 키움 「주문가능금액」 — 실제로 주문에 쓸 수 있는 현금.
     `_cache["balance"]["deposit"] = …` 로 **그 키 하나만** 고친다.
  ② `opw00018`(계좌평가잔고내역) → 키움 「추정예탁자산」 — 현금 + 보유주식 평가금액,
     즉 **계좌 총액**이다. 그런데 이쪽은 `_cache["balance"] = {…}` 로 **딕셔너리를
     통째로 갈아치웠다.**

즉 ②가 항상 마지막에 이긴다. 데스크톱이 두드리는 `/balance` 는 ②가 채운 캐시를 그대로
내보내고(`bridge_server.py` 의 `/balance` 핸들러·`get_full_balance`), 30초마다 도는
`?refresh=1` 도 ②만 부른다 — ①은 아무도 부르지 않는 `/deposit?refresh=1` 에만 걸려 있었다.

그래서 PC 주문패널의 「매수가능 (예수금)」 줄과 [10/25/50/100%] 버튼이 채우는 주수,
그리고 백엔드 `kiwoom_bridge_broker.get_balance()` 의 `available_cash` 가 **전부 계좌
총액을 현금으로 읽고 있었다.** 현금이 0원이고 주식만 1,000만원 들고 있는 고객에게
「매수가능 10,000,000원」이 찍히고, [100%] 는 살 수 없는 주수를 채운다.

이 모듈이 하는 일은 둘뿐이다 — ★없는 값을 지어내지 않고(§178), 읽은 값의 이름을
바꾸지 않는다.★
"""

#: `deposit` 이 어느 칸에서 온 값인지 — 받는 쪽이 이름을 확인할 수 있게 함께 싣는다.
DEPOSIT_FIELD_ORDERABLE = "주문가능금액"


def orderable_deposit(raw):
    """`opw00001` 의 「주문가능금액」 칸을 정수로 옮긴다. 못 읽으면 **None**.

    ★0 으로 채우지 않는다(§178)★ 종전 코드는 `int(deposit) if deposit else 0` 이었다.
    칸이 비어 온 것(아직 안 왔다)과 정말 0원이 **같은 숫자**가 되면, 화면은 「매수가능
    0원」을 사실처럼 그린다. 못 읽었으면 키를 아예 두지 않아 받는 쪽이 `— 원` 으로
    갈 수 있게 한다(데스크톱 `depositLoaded`).
    """
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    try:
        value = int(s)
    except ValueError:
        return None
    # 주문가능금액은 음수일 수 없다. 음수가 왔다면 우리가 읽은 칸이 그 칸이 아니다 —
    # 부호만 떼어 그럴듯한 숫자로 만들지 않는다.
    return value if value >= 0 else None


def merge_balance_snapshot(prev, snapshot):
    """`opw00018` 스냅샷을 캐시에 얹는다 — **`deposit` 을 덮지 않는다.**

    :param prev: 종전 `_cache["balance"]` (없으면 None/`{}`)
    :param snapshot: `opw00018` 이 이번에 읽은 값들(합계·보유목록·추정예탁자산).
                     ★`deposit` 을 담아 보내지 마라★ 담겨 와도 여기서 버린다 —
                     이 TR 은 「주문가능금액」을 읽지 않는다.
    :return: 새 `_cache["balance"]`

    `deposit` 은 `opw00001` 이 실제로 읽었을 때만 살아남는다. 한 번도 못 읽었으면
    키 자체가 없다 — 「모른다」를 숫자로 바꾸지 않는다.
    """
    merged = dict(snapshot or {})
    merged.pop("deposit", None)
    merged.pop("deposit_field", None)

    prev = prev or {}
    if "deposit" in prev and prev["deposit"] is not None:
        merged["deposit"] = prev["deposit"]
        merged["deposit_field"] = prev.get("deposit_field", DEPOSIT_FIELD_ORDERABLE)
    return merged
