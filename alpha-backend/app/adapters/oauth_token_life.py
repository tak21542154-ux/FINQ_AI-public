"""증권사 OAuth2 토큰의 ⟪수명⟫ 을 ★증권사가 말해 준 때만★ 읽는 한 벌 (순수).

Why 한 벌인가 :: 이 규칙을 어댑터마다 베껴 쓰면 ⟪두 자리가 서로 어긋나게
바뀐다⟫ — `_match_holding`(`a5fecfe0b`) 을 한 벌로 묶은 것과 같은 까닭이다.
지금 이 한 벌을 쓰는 곳은 `db_broker`·`ebest_broker` 둘이다.
"""
from __future__ import annotations


def token_expiry_from(body, now: float) -> float:
    """토큰 발급 응답에서 만료 시각(epoch 초)을 읽는다. ★모르면 0.0★.

    ★만료를 지어내지 않는다(§178)★ 응답이 `expires_in`(초)을 말해 준 회에만
    그 초를 쓴다. 안 말해 주면 `0.0` = ⟪모른다⟫ 이고, 부르는 쪽
    (`is_connected`)은 그 회를 ★종전처럼 「연결 아님」★ 으로 읽어 토큰을 다시
    발급한다. 24시간 같은 기본값을 꽂으면 수명이 1시간인 증권사에서
    ★죽은 토큰을 23시간 들고 있는다★ — 그쪽이 더 나쁘다.

    꼴이 틀린 값(문자·음수·0·`True`)도 ⟪모른다⟫ 다 — 0 초를 「이미 만료」로
    읽어도 결과는 같지만, 「증권사가 수명을 말했다」고 세지 않는다.
    """
    if not isinstance(body, dict):
        return 0.0
    raw = body.get("expires_in")
    # bool 은 int 의 서브클래스다 — `True` 를 1초로 읽지 않는다.
    if raw is None or isinstance(raw, bool):
        return 0.0
    try:
        secs = int(float(str(raw).strip()))
    except (TypeError, ValueError):
        return 0.0
    if secs <= 0:
        return 0.0
    return now + secs
