"""저장된 거래소 API 키를 **풀지 못했을 때** 고객에게 할 말 — 한 벌.

★왜 이 파일이 있는가(2026-10-07 실측)★

같은 날 자격증명 암호화가 한 벌로 모였다(`app/core/encryption.py` · AES-256-GCM).
그 전 구현은 `BROKER_ENCRYPT_KEY`/`CRYPTO_ENCRYPT_KEY` 로 Fernet 키를 만들고,
그마저 실패하면 **base64 로 감싸 저장**했다. 이제 그 폴백이 없다 —
`ExchangeCredential.decrypt()` 는 풀리지 않으면 **예외로 끝낸다**(일부러 그렇다.
풀리지 않은 바이트를 평문처럼 거래소에 보내면 401 폭주가 되고, 암호화 사고가
조용히 묻힌다 — `tests/test_credential_encryption.py` 가 그것을 고정한다).

그래서 **그 전에 저장된 행**은 이제 풀리지 않는다. 그런데 그 예외를 받아 주는
자리가 라우트에 한 곳도 없었다 ::

    crypto.py:401   access_key_hint = ExchangeCredential.decrypt(...)[:6]  ← 목록 전체가 죽는다
    crypto.py:807   access_key = ExchangeCredential.decrypt(...)           ← 주문
    crypto.py:1188  access_key = ExchangeCredential.decrypt(...)           ← 전략 시작
    coin_portfolio.py:230                                                  ← 보유 코인

⟹ 고객이 읽던 것은 전역 핸들러의 「서버에서 오류가 발생했습니다」 한 줄이었다.
**무엇을 해야 하는지가 0글자**였고, 특히 `crypto.py:401`(거래소 연결 목록)이
죽으면 **그 키를 지우고 다시 넣을 화면 자체에 들어갈 수 없다.**

★규칙(이 저장소의 `*_error_text.py` 관례와 같다)★

- **사유를 단정하지 않는다**(§178). 못 푼 까닭은 키 교체일 수도, 서버에
  `ENCRYPTION_KEY` 가 빠진 것일 수도 있다 — 우리가 가를 근거가 없다.
  그러니 **고객이 실제로 할 수 있는 일**만 말한다(지우고 다시 등록).
- **예외 원문은 싣지 않는다.** 원문은 서버 로그의 것이다.
"""
from __future__ import annotations

from typing import Optional

__all__ = [
    "CREDENTIAL_UNREADABLE_STATUS",
    "credential_unreadable_message",
    "safe_decrypt",
]


# 키가 DB 에 **있긴 한데** 서버가 읽을 수 없는 상태다. 고객이 다시 등록하면
# 풀리므로 400(요청이 틀렸다)도 500(서버가 깨졌다)도 아니다 — 409(상태 충돌).
CREDENTIAL_UNREADABLE_STATUS = 409


def credential_unreadable_message(label: str) -> str:
    """고객 화면에 그대로 나갈 한국어 한 문장.

    :param label: 거래소 표시 이름(예: ``"업비트"``). 부르는 쪽이 정한다.
    """
    name = (label or "").strip() or "거래소"
    return (
        f"{name}에 등록된 API 키를 서버가 읽지 못했습니다. "
        "보안상 풀리지 않은 키로는 거래소를 부르지 않습니다. "
        "거래소 연결에서 기존 키를 삭제하고 다시 등록해 주세요. "
        "다시 등록한 뒤에도 같은 안내가 나오면 문의해 주세요."
    )


def safe_decrypt(model, value) -> Optional[str]:
    """저장된 암호문을 푼 평문 — **못 풀었으면 `None`** 이다.

    ★왜 라우트가 `model.decrypt()` 를 직접 부르면 안 되는가★
    이 저장소에는 «못 풀었다» 를 알리는 꼴이 **두 가지** 있고, 라우트는 그 둘을
    모두 받아야 한다 ::

      ⑴ **예외로 끝낸다** — 자격증명 암호화가 `app/core/encryption.py`
         (AES-256-GCM) 한 벌로 모인 뒤의 꼴. 풀리지 않은 바이트를 평문처럼
         거래소에 보내지 않으려고 **일부러** 그렇게 둔다.
      ⑵ **입력을 그대로 돌려준다** — 그 전부터 있는 꼴. `decrypt()` 의 마지막
         `except` 가 `return value` 다(Fernet 실패 → base64 실패 → 원본).
         ⟹ 비어 있지 않은 값에 `decrypt(v) == v` 면, 그 코드 길로는 **두 except
         를 모두 지났다는 뜻**이다. 즉 안 풀린 것이다 — 짐작이 아니라 정의다.

    ⑵ 를 못 걸러내면 고객은 **암호문을 제 API 키인 줄 알고** 거래소로 보내게 되고,
    돌아오는 것은 거래소가 내는 인증 실패뿐이다 — 무엇을 해야 하는지가 0글자다.

    :param model: `decrypt()` (있으면 `try_decrypt()`) 를 가진 자격증명 모델.
    :param value: DB 에 저장된 암호문.
    :returns: 평문 · 저장된 것이 없으면 `""` · **못 풀었으면 `None`**.
    """
    if not value:
        # 저장된 것이 없는 것은 결함이 아니다 — 부르는 쪽의 '키 없음' 분기가 받는다.
        return ""

    # ★모델에 `try_decrypt()` 가 있어도 그것을 쓰지 않는다★ 푸는 길은 **한 줄기**여야
    #   한다. 둘로 갈라 두면 ⑴ 어느 길을 탔느냐에 따라 같은 값이 다르게 읽히고,
    #   ⑵ `decrypt` 를 대역으로 바꿔 둔 기존 시험이 조용히 빗나간다(실측 — 그렇게
    #   갈라 두었을 때 코인 잔고·보유·주문 시험 4건이 대역을 지나쳐 깨졌다).
    try:
        plain = model.decrypt(value)
    except Exception:
        return None  # ⑴ — 원문은 부르는 쪽이 logger 로 서버에 남긴다.
    if plain == value:
        return None  # ⑵ — '그대로 돌아온 것' 은 푼 것이 아니다.
    return plain
