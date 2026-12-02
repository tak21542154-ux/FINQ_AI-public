"""시세·호가 캐시의 「마지막으로 값이 들어온 시각」 관리 — 순수 모듈.

★왜 따로 뺐나★ `bridge_server.py` 는 PyQt5 + 키움 OCX 가 있어야 import 조차 되지
않아(32비트 파이썬·`khopenapi.ocx` 필요) 개발 PC 에서 돌려볼 수 없다. 그래서 판정만
표준 라이브러리로 떼어 내 pytest 로 못박는다 — `cors_policy.py`·`balance_cache.py` 와
같은 관례다.

★고치는 결함(실제로 센 것)★ `bridge_server.py` 의 5분 주기 정리는 「1시간 이상
미사용 종목」만 지우려고 `now - v.get("_ts", 0) > 3600` 을 썼는데, `quotes`·
`orderbooks` 엔트리에 `_ts` 를 넣는 자리가 **한 곳도 없었다**(`_ts` 를 쓰는 것은
차트 캐시뿐). `v.get("_ts", 0)` 은 언제나 `0`, `now` 는 에포크 초라 늘 3600 보다
크므로 조건이 **항상 참** — 5분마다 두 캐시가 통째로 비었다.

그 결과 고객 쪽에서 벌어지던 일:
  · 실시간 체결 반영이 `if code in _cache["quotes"]` 안에서만 일어나므로, 청소 뒤
    그 종목의 실시간 시세 push 가 조용히 멈춘다.
  · `_tr_request` 는 3초 timeout 이면 그냥 돌아오고 `get_quote`/`get_orderbook` 은
    캐시를 내므로, 청소 직후에는 「직전 값」 대신 `no data` 가 나간다.

★시각을 엔트리 안에 넣지 않는다★ `quotes`·`orderbooks` 엔트리는 그대로 REST 응답과
WebSocket push 의 payload 가 된다(차트는 내보내기 전에 `_ts` 를 떼는 자리가 있지만
이 둘에는 없다). 캐시 관리용 값이 고객 쪽 payload 에 새 필드로 실려 나가면 안 되므로
**옆 표**(code → 마지막 기록 시각)에 둔다.
"""

# 기본 보존 시간 — 이 시간 동안 한 번도 값이 안 들어온 종목만 정리한다.
DEFAULT_TTL_SEC = 3600.0


def touch(seen, key, now):
    """`key` 에 방금 값이 들어왔다고 기록한다.

    `seen` 은 code → 에포크 초 의 평범한 dict 다(캐시 이름마다 하나씩 둔다).
    """
    seen[key] = now


def prune(cache, seen, now, ttl=DEFAULT_TTL_SEC):
    """`ttl` 초 동안 값이 안 들어온 종목을 `cache` 에서 지우고, 지운 key 목록을 낸다.

    ★시각을 모르는 엔트리는 지우지 않는다★ `seen` 에 없는 key 는 「나이 무한」이
    아니라 **지금 처음 본 것**으로 잡고 `now` 를 찍어 둔다. 이 캐시에 쓰는 자리는
    여럿이고(TR 응답·실시간 콜백·합성 호가·모의 피드) 그중 하나라도 `touch` 배선이
    빠지면, 「모르면 지운다」로 두는 순간 그 자리만 **고치기 전과 똑같이** 5분마다
    통째로 비워진다. 원래 결함이 정확히 그 모양이었다 — 되살리지 않는다.

    ★`seen` 이 무한정 자라지 않게 한다★ 캐시에서 사라진 key 의 기록은 함께 지운다.
    """
    removed = []
    for key in list(cache.keys()):
        last = seen.get(key)
        if last is None:
            # 처음 보는 엔트리 — 지금부터 나이를 센다(이번 회에는 지우지 않는다).
            seen[key] = now
            continue
        if now - last > ttl:
            cache.pop(key, None)
            removed.append(key)

    for key in list(seen.keys()):
        if key not in cache:
            seen.pop(key, None)

    return removed
