"""키움 브리지 push 의 **주인 찾기** 한 벌 (2026-09-30).

★무엇이 남아 있었나★ 바로 앞 조각(`ws/bridge_push_scope.py`)이 `chejan`·`balance` 를
전체 방송에서 떼어 「그 주인의 인증 연결로만」 보내게 했다. 그런데 **그 주인을 아는
자리가 0곳**이었다 — 릴레이 `register` 가 주는 것은 `bridge_id`·`account_no`·
`accounts` 뿐이고 `bridge_id ↔ user` 매핑이 없었다. 그래서 그 둘은 «아무에게도»
가지 않았고(§178 — 모르면 안 보낸다), 고객은 **제 PC 브리지에 직접 붙어야만**
(localhost:5001) 제 체결을 볼 수 있었다.

★이 파일이 그 매핑을 «계좌번호»로 잇는다★ 브리지가 register 때 주는 계좌번호를
그 고객의 것으로 이미 적어 둔 두 표와 맞춘다 ::

  · `models.TradingInstance` — `user_id` + `account_no`(NOT NULL) · 사용자 PC 브리지
    경로는 `connection_type == "ocx"` 다.
  · `models.broker_credential.BrokerCredential` — `user_id` + `account_no`
    (`broker_code == "kiwoom"` 포함).

★남의 것을 남에게 보내지 않는 것이 이 파일의 유일한 임무다★ 그래서 판정은
**«확실히 한 사람»일 때만 주인을 돌려준다** ::

  · 계좌번호를 못 얻었다        → `no_account`  (아무에게도 안 보낸다)
  · 맞는 행이 0건               → `not_found`   (아무에게도 안 보낸다)
  · 서로 **다른 user_id** 2명 이상 → `ambiguous`   (아무에게도 안 보낸다)
  · 정확히 한 사람              → `ok`

★«다수결»도 «첫 행»도 쓰지 않는다★ 애매할 때 하나를 고르면 그것이 바로 이 연작이
없애려는 그 결함(남의 주문이 남에게 감)이 모양만 바꿔 되살아나는 길이다.

★아는 한계를 적어 둔다(§178 — 잰 것만 적는다)★ 맞춤은 **숫자만 남긴 꼴**로 한다
(`1234-5678` → `12345678`). DB 조회의 `IN` 목록에는 «브리지가 준 원문»과 «숫자만
남긴 꼴» 둘을 넣는다 — 그래서 **DB 쪽에 제3의 표기(예: 공백 끼움)로 적혀 있으면
못 찾는다**. 그 회는 `not_found` 로 떨어져 «아무에게도 안 보낸다» 이므로 새는 쪽이
아니라 **못 받는 쪽**으로 틀린다. 운영에서 그 수(`dropped_no_owner`)가 내려가지
않으면 그때 표기를 **세어서** 넓혀라(미리 단정하지 않는다).
"""
from __future__ import annotations

import logging
import re
from typing import Any, Iterable, List, Optional, Sequence, Set, Tuple

logger = logging.getLogger(__name__)

#: 계좌번호로 인정할 최소 자릿수 — 키움 10자리 · 한투 8+2자리.
#: 이보다 짧은 값(`"0"` · `"bridge-default"` 등)은 계좌번호가 아니라고 본다.
MIN_ACCOUNT_DIGITS = 8

RESOLVE_OK = "ok"
RESOLVE_NO_ACCOUNT = "no_account"
RESOLVE_NOT_FOUND = "not_found"
RESOLVE_AMBIGUOUS = "ambiguous"
RESOLVE_LOOKUP_FAILED = "lookup_failed"

_NON_DIGIT = re.compile(r"\D")


def normalize_account_no(raw: Any) -> str:
    """계좌번호를 «숫자만 남긴 꼴»로 돌려준다. 계좌번호가 아니면 `""`.

    ★순수 함수다★ — DB·소켓을 모른다.
    """
    if raw is None:
        return ""
    digits = _NON_DIGIT.sub("", str(raw))
    if len(digits) < MIN_ACCOUNT_DIGITS:
        return ""
    return digits


def account_keys(account_no: Any = None,
                 accounts: Optional[Iterable[Any]] = None) -> Set[str]:
    """브리지가 준 계좌번호들을 «숫자만 남긴 꼴» 집합으로 돌려준다.

    브리지는 `account_no`(대표 계좌 하나)와 `accounts`(OCX 계좌 목록 · 문자열 리스트)를
    둘 다 준다(`broker_bridge/bridge_server.py:332·1636`). 둘 다 쓴다.
    """
    keys: Set[str] = set()
    for raw in [account_no, *(list(accounts) if accounts else [])]:
        key = normalize_account_no(raw)
        if key:
            keys.add(key)
    return keys


def owner_candidates(rows: Iterable[Sequence[Any]], keys: Set[str]) -> Set[int]:
    """`(user_id, account_no)` 행들 중 `keys` 에 맞는 **user_id 집합**.

    ★순수 함수다★ 맞춤을 DB(SQL)가 아니라 여기서 하는 까닭 — `IN` 목록은 표기가
    어긋나면 헛돌지만, 여기서 다시 «숫자만 남긴 꼴»로 재보면 과하게 가져온 행이
    섞여 있어도 판정이 틀리지 않는다.
    """
    found: Set[int] = set()
    if not keys:
        return found
    for row in rows:
        if row is None or len(row) < 2:
            continue
        user_id, acct = row[0], row[1]
        if user_id is None:
            continue
        if normalize_account_no(acct) in keys:
            try:
                found.add(int(user_id))
            except (TypeError, ValueError):
                continue
    return found


def pick_owner(candidates: Set[int],
               had_keys: bool = True) -> Tuple[str, Optional[int]]:
    """주인 후보 집합에서 **확실히 한 사람일 때만** 주인을 돌려준다.

    돌려주는 값 :: `(사유, user_id | None)`.
    ★순수 함수다★ — 이 파일에서 시험이 가장 많이 못 박는 자리다.
    """
    if not had_keys:
        return RESOLVE_NO_ACCOUNT, None
    if not candidates:
        return RESOLVE_NOT_FOUND, None
    if len(candidates) > 1:
        # ★고르면 안 된다★ 하나를 고르는 순간 남의 주문이 남에게 갈 수 있다.
        return RESOLVE_AMBIGUOUS, None
    return RESOLVE_OK, next(iter(candidates))


def _query_rows(db: Any, in_list: Sequence[str]) -> List[Sequence[Any]]:
    """두 표에서 `(user_id, account_no)` 후보 행을 가져온다.

    `in_list` 에는 «브리지가 준 원문»과 «숫자만 남긴 꼴» 둘을 넣는다 — 표기를 지어내
    넓히지는 않는다(파일 머리의 「아는 한계」). 과하게 가져와도 판정은
    `owner_candidates` 가 다시 정규화해서 하므로 틀리지 않는다.
    """
    from app.models.broker_credential import BrokerCredential
    from app.models.models import TradingInstance

    rows: List[Sequence[Any]] = []
    rows.extend(
        db.query(TradingInstance.user_id, TradingInstance.account_no)
        .filter(TradingInstance.account_no.in_(in_list))
        .all()
    )
    rows.extend(
        db.query(BrokerCredential.user_id, BrokerCredential.account_no)
        .filter(BrokerCredential.account_no.in_(in_list))
        .all()
    )
    return rows


def query_in_list(account_no: Any = None,
                  accounts: Optional[Iterable[Any]] = None) -> List[str]:
    """DB `IN` 에 넣을 계좌번호 목록 — «원문»과 «숫자만 남긴 꼴» 둘 다.

    ★순수 함수다★ 브리지는 하이픈 없는 10자리를 주지만(`bridge_server.py:332`),
    DB 에는 사람이 손으로 넣은 하이픈 표기가 섞여 있을 수 있다 — 그래서 원문도 넣는다.
    """
    out: List[str] = []
    for raw in [account_no, *(list(accounts) if accounts else [])]:
        if raw is None:
            continue
        text = str(raw).strip()
        key = normalize_account_no(text)
        if not key:
            continue          # 계좌번호가 아닌 값(`bridge-default` 등)은 묻지 않는다
        for candidate in (text, key):
            if candidate and candidate not in out:
                out.append(candidate)
    return out


def resolve_bridge_owner(account_no: Any = None,
                         accounts: Optional[Iterable[Any]] = None,
                         db: Any = None,
                         ) -> Tuple[str, Optional[int]]:
    """브리지 register/status 가 준 계좌번호로 **그 브리지의 주인**을 찾는다.

    돌려주는 값 :: `(사유, user_id | None)` — 사유는 이 모듈의 `RESOLVE_*`.

    ★언제 부르는가★ **세션마다 한 번**(register · `status` 로 계좌가 바뀔 때)이다.
    체결은 초당 여러 건이라 메시지마다 DB 를 두드리면 안 된다 —
    `instance_sync_engine` 이 같은 까닭으로 주인을 루프 밖에서 집어 둔 선례가 있다.

    ★DB 가 죽어 있어도 릴레이는 살아 있어야 한다★ 조회가 터지면 `lookup_failed` 로
    돌려주고 주인은 `None` 이다 — 그 회는 사유(私有) push 가 «아무에게도» 안 가고
    시세는 종전대로 흐른다. 접속을 끊지 않는다(운영 DB 쿼터 초과가 실제로 있었다).
    """
    keys = account_keys(account_no, accounts)
    if not keys:
        return pick_owner(set(), had_keys=False)
    in_list = query_in_list(account_no, accounts)

    own_db = db is None
    if own_db:
        from app.db.database import SessionLocal
        db = SessionLocal()
    try:
        rows = _query_rows(db, in_list)
    except Exception as exc:  # noqa: BLE001 — DB 장애로 릴레이를 끊지 않는다
        logger.warning("[bridge] 주인 조회 실패 — 사유(私有) push 를 보내지 않는다: %s", exc)
        return RESOLVE_LOOKUP_FAILED, None
    finally:
        if own_db:
            try:
                db.close()
            except Exception:  # noqa: BLE001
                pass

    reason, user_id = pick_owner(owner_candidates(rows, keys), had_keys=True)
    if reason == RESOLVE_AMBIGUOUS:
        logger.warning(
            "[bridge] 계좌번호 %s 가 서로 다른 user 여러 명에 걸려 있다 — "
            "주인을 단정하지 않는다(사유 push 미발송)", in_mask(keys),
        )
    elif reason == RESOLVE_NOT_FOUND:
        logger.info(
            "[bridge] 계좌번호 %s 의 주인을 못 찾았다 — 사유 push 미발송", in_mask(keys),
        )
    return reason, user_id


def in_mask(keys: Set[str]) -> str:
    """로그용 — 계좌번호 원문을 남기지 않는다(앞4·뒤2만)."""
    return ",".join(
        f"{k[:4]}****{k[-2:]}" if len(k) >= 6 else "****" for k in sorted(keys)
    ) or "(없음)"
