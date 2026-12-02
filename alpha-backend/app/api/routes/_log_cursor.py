"""로그 조회 라우트(access_logs·trade_logs) 공용 — created_at+id 복합 커서.

`offset` 만으로 "더 보기" 를 페이징하면, 한 페이지 요청 사이에 새 행이 `limit`
개 이상 쌓이는 순간 받은 행 전부가 이미 본 행과 "겹친 행"으로 오판돼
`hasMore` 가 꺼지고 버튼이 사라진다(Q-204). `created_at` 단독 커서도 같은
타임스탬프로 여러 행이 한꺼번에 쌓이면(초단위 해상도) 경계에서 유실·중복이
생기므로, `id`(타이브레이커)를 같이 싣는다 — 정렬 기준(`created_at desc,
id desc`)과 정확히 같은 복합키라 경계가 어긋나지 않는다.
"""
from __future__ import annotations

from datetime import datetime


def encode_log_cursor(created_at: datetime, row_id: int) -> str:
    """마지막 행의 (created_at, id) → 다음 페이지 요청에 쓸 cursor 문자열."""
    return f"{created_at.isoformat()}|{row_id}"


def decode_log_cursor(cursor: str) -> tuple[datetime, int]:
    """`encode_log_cursor` 의 역. 형식이 깨졌으면 ValueError."""
    ts_part, sep, id_part = cursor.rpartition("|")
    if not sep or not ts_part or not id_part:
        raise ValueError(f"invalid log cursor: {cursor!r}")
    return datetime.fromisoformat(ts_part), int(id_part)
