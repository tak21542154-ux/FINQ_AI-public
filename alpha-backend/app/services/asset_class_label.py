"""자산군 이름 한 벌 — 백엔드가 **고객에게 내보내는 문장**에 쓴다.

★왜 백엔드에도 필요한가★ 화면이 고쳐 쓸 수 없는 자리가 있다. 타임라인의
`subtitle` 은 서버가 `f"{asset_class} · {venue}"` 로 **합쳐서** 내보내는 한 문장이라
PC·폰이 그 안의 자산군만 골라 한국어로 바꿀 수 없었다. 그래서 「예약매매 등록」 줄의
부제가 두 기기에서 `us_stock · nasdaq` 처럼 섰다 — 바로 위 [자산군] 칩과 같은 줄의
자산군 칸은 같은 값을 「해외주식」이라 부르는데도(조각 `ᵈʳᵛ-ᵗˡᵃᶜ`).

★새 어휘를 0글자 지었다★ 일곱 이름은 PC·폰이 **이미 쓰고 있는** 그대로다 ::
`alpha-desktop/src/lib/assetClassLabel.ts` · `alpha-mobile/src/lib/assetClassLabel.ts`
(`ASSET_CLASS_NAMES`). 같은 계좌를 서버와 화면이 다르게 부르면 안 되므로 글자까지
맞춘다 — 특히 `crypto` 는 두 기기가 「코인 KR」로 통일해 둔 말이다.

★백엔드에 이미 있던 두 표는 건드리지 않았다★
  · `app/api/routes/ai_insights.py:_AC_LABEL`  (5칸 · `crypto`「코인(KR)」)
  · `app/api/routes/public_candles.py:_ASSET_LABEL` (5칸 · `spot`「글로벌 현물」)
둘 다 `kr_futures`·`kr_options` 가 없고 서로 말이 갈리지만, 각자 **다른 화면의
문구**라 이 조각의 범위 밖이다(고치면 그 화면의 고객 문구가 같이 바뀐다).
자산군 이름을 새로 쓸 자리가 생기면 **이 파일**을 부르고, 위 둘을 여기로 모으는
일은 그 화면을 실제로 재는 회차가 한다.

★모르는 값은 지어내지 않는다(§178)★ 표에 없으면 서버가 가진 값을 **그대로** 돌려준다.
'기타'·'주식' 으로 뭉개면 고객이 무엇을 보고 있는지 알 수 없게 된다.
"""

from typing import Dict, Optional

# 화면에 적을 자산군 이름 — PC/폰 `ASSET_CLASS_NAMES` 와 **같은 일곱 칸·같은 글자**.
ASSET_CLASS_NAMES: Dict[str, str] = {
    "stock": "국내주식",
    "us_stock": "해외주식",
    "crypto": "코인 KR",
    "spot": "코인 현물",
    "futures": "코인 선물",
    "kr_futures": "국내 선물",
    "kr_options": "국내 옵션",
}


def asset_class_label(ac: Optional[str]) -> str:
    """자산군 이름. 모르면 **지어내지 않고** 받은 값을 그대로 적는다.

    값이 아예 없으면 빈 문자열이다(없는 칸을 '-' 로 채우지 않는다 — 부르는 쪽이
    「줄을 안 세운다」를 고를 수 있어야 한다).
    """
    key = (ac or "").strip()
    if not key:
        return ""
    return ASSET_CLASS_NAMES.get(key.lower(), key)


# 수량 단위 — 「1주」·「1계약」·「1개」의 그 낱말. ★PC·폰이 이미 쓰는 그대로★ ::
# `alpha-desktop/src/api/backend.ts` · `alpha-mobile/src/api/backend.ts`
# (`scheduledQtyUnit`). 서버가 **고객에게 수량을 말해야 하는 자리**에 쓴다 —
# 지금은 예약 매매 등록 거절 사유 한 곳이다(`routes/scheduled_strategy`).
#
# ★왜 서버에도 두는가★ 등록을 거절하는 문장은 서버가 만든다. 화면이 없는 길
# (폰·어드민·웹훅·API 직호출)로 들어온 고객은 그 문장만 읽는다. 「수량은 1 이상」
# 이라고만 적으면 국내 선물 고객은 그 1 이 **1계약(명목 = 지수 × 승수)** 인 것을
# 모른다.
#
# ★새 어휘를 0글자 지었다★ 세 낱말·일곱 칸의 답이 PC·폰과 같다. 갈라지면 같은
# 계좌를 두고 서버는 「1주」, 화면은 「1계약」 이라고 적는다.
ASSET_CLASS_QTY_UNITS: Dict[str, str] = {
    "stock": "주",
    "us_stock": "주",
    "crypto": "개",
    "spot": "개",
    "futures": "개",
    "kr_futures": "계약",
    "kr_options": "계약",
}


def asset_class_qty_unit(ac: Optional[str]) -> str:
    """수량 단위(`주`·`계약`·`개`). 표에 없으면 `개` — PC·폰 `scheduledQtyUnit` 과 같다.

    ★모르는 값에 「주」를 붙이지 않는다★ 소수 수량이 나가는 계좌(코인)를 「주」로
    세는 것이 종전의 결함이었다. 못 읽은 회의 기본은 소수 쪽(`개`)이다.
    """
    return ASSET_CLASS_QTY_UNITS.get((ac or "").strip().lower(), "개")
