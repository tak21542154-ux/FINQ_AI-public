"""익명 커뮤니티 API + AI 관여 (2026-07, Fable5)

토스 커뮤니티식: 로그인 사용자가 익명(자동 닉네임)으로 글/댓글. AI 애널리스트가
새 글에 자동으로 분석/응원 댓글을 달고, @AI 또는 질문엔 답한다. 무료 AI 폴백으로
키 없어도 항상 반응.

엔드포인트:
  GET  /api/community/posts               목록(카테고리/종목 필터, 페이징)
  GET  /api/community/posts/{id}          글 + 댓글
  POST /api/community/posts               글 작성(익명) — 작성 즉시 AI 댓글 생성
  POST /api/community/posts/{id}/comments 댓글 작성(익명) — @AI 포함 시 AI 응답
  POST /api/community/posts/{id}/like     좋아요
  POST /api/community/posts/{id}/report   신고(누적 시 자동 숨김)
  DELETE /api/community/posts/{id}        본인 또는 어드민 삭제
  POST   /api/community/posts/{id}/block-author  그 글 작성자 차단 (2026-07-12, 스토어 UGC 요건)
  DELETE /api/community/posts/{id}/block-author  차단 해제
  GET    /api/community/blocks                   내 차단 개수(익명 원칙 — 상대 정보 미노출)
  DELETE /api/community/blocks                   내 차단 전부 해제(목록 없이 되돌리는 유일한 길)

차단 효과: 목록/상세(댓글 포함)에서 요청자가 차단한 작성자의 글·댓글 제외.
목록/상세는 비로그인 공개 조회를 유지하므로 인증은 선택(get_current_viewer) —
로그인 요청에만 차단 필터가 적용된다. 다만 토큰을 **실었는데 무효**인 회는
익명으로 떨어뜨리지 않고 401 을 낸다 — 그러지 않으면 세션이 만료된 고객에게
차단해 둔 작성자의 글이 오류 한 줄 없이 다시 보인다(deps.get_current_viewer).
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_current_viewer, get_current_admin
from app.db.database import get_db
from app.models.models import CommunityPost, CommunityComment, CommunityBlock, User
from app.services.community_ai import anon_nickname, ai_comment_for_post, ai_answer, AI_NICK
from app.ws.realtime import manager as ws_manager

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/community", tags=["커뮤니티"])

REPORT_HIDE_THRESHOLD = 5
_report_counts: dict[int, set] = {}  # post_id → 신고 user_id 집합(메모리)


class PostCreate(BaseModel):
    category: str = "자유"
    symbol: str = ""
    title: str
    content: str


class CommentCreate(BaseModel):
    content: str


def _post_dto(p: CommunityPost) -> dict:
    return {
        "id": p.id, "nickname": p.nickname, "category": p.category, "symbol": p.symbol,
        "title": p.title, "content": p.content, "like_count": p.like_count,
        "comment_count": p.comment_count, "is_ai": p.is_ai,
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


def _comment_dto(c: CommunityComment) -> dict:
    return {
        "id": c.id, "nickname": c.nickname, "content": c.content, "is_ai": c.is_ai,
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


# ── 작성자 차단 필터 (2026-07-12) ────────────────────────────────────────────
def _viewer_id(user: User | None) -> int | None:
    """선택 인증 결과에서 안전하게 user.id 추출.

    라우트 함수를 코드에서 직접 호출하는 경로(create_post → get_post)에서
    Depends 센티널이 그대로 넘어오는 실수를 방어하기 위해 isinstance 로 판정.
    """
    return user.id if isinstance(user, User) else None


def _blocked_ids_subq(viewer_id: int):
    """viewer 가 차단한 작성자 user_id 서브쿼리."""
    return select(CommunityBlock.blocked_user_id).where(CommunityBlock.user_id == viewer_id)


def _exclude_blocked_posts(q, viewer_id: int | None):
    """글 쿼리에서 차단 작성자의 글 제외.

    ★ user_id IS NULL(AI 글)은 NOT IN 의 NULL 3치논리로 함께 사라지므로
    반드시 OR IS NULL 로 살려야 한다.
    """
    if viewer_id is None:
        return q
    return q.filter(or_(
        CommunityPost.user_id.is_(None),
        CommunityPost.user_id.notin_(_blocked_ids_subq(viewer_id)),
    ))


def _exclude_blocked_comments(q, viewer_id: int | None):
    """댓글 쿼리에서 차단 작성자의 댓글 제외 (AI 댓글 user_id NULL 은 유지)."""
    if viewer_id is None:
        return q
    return q.filter(or_(
        CommunityComment.user_id.is_(None),
        CommunityComment.user_id.notin_(_blocked_ids_subq(viewer_id)),
    ))


# ── 실시간 WS 이벤트 발행 (Phase C3) ─────────────────────────────────────────
# §178: 반드시 DB 커밋 성공 후에만 호출. 발행 실패는 API 응답에 영향 없음(로깅만).
# author 는 익명 닉네임만 — user_id/실명/이메일 등 개인정보 절대 미포함.

async def _publish_community_event(message: dict) -> None:
    """커뮤니티 이벤트 전체 브로드캐스트 (실패해도 API 응답 유지)."""
    try:
        await ws_manager.broadcast_community(message)
    except Exception as e:  # noqa: BLE001
        logger.warning("[community-ws] 이벤트 브로드캐스트 실패: %s", e)


async def _publish_new_post(post: CommunityPost) -> None:
    await _publish_community_event({
        "type": "community_event",
        "event": "new_post",
        "post": {
            "id": post.id,
            "title": post.title,
            "author": post.nickname,
            "created_at": post.created_at.isoformat() if post.created_at else None,
        },
    })


async def _publish_new_comment(post: CommunityPost, comment: CommunityComment) -> None:
    """new_comment 브로드캐스트 + 글 작성자 개인 알림(자기 글 자기 댓글은 제외).

    AI 자동댓글(user_id=None)도 동일 경로 — 작성자 본인 댓글이 아니므로 알림 발송.
    """
    await _publish_community_event({
        "type": "community_event",
        "event": "new_comment",
        "post_id": post.id,
        "comment": {
            "id": comment.id,
            "author": comment.nickname,
            "created_at": comment.created_at.isoformat() if comment.created_at else None,
        },
    })
    if post.user_id is not None and comment.user_id != post.user_id:
        try:
            await ws_manager.send_to_user(post.user_id, {
                "type": "community_notify",
                "reason": "comment_on_my_post",
                "post_id": post.id,
                "comment_id": comment.id,
                "preview": (comment.content or "")[:50],
            })
        except Exception as e:  # noqa: BLE001
            logger.warning("[community-ws] 개인 알림 실패: %s", e)


async def _publish_like(post: CommunityPost) -> None:
    await _publish_community_event({
        "type": "community_event",
        "event": "like",
        "post_id": post.id,
        "likes": post.like_count,
    })


@router.get("/posts", summary="커뮤니티 글 목록")
def list_posts(
    db: Session = Depends(get_db),
    category: str | None = None,
    symbol: str | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=50),
    user: User | None = Depends(get_current_viewer),
):
    q = db.query(CommunityPost).filter(CommunityPost.is_hidden == False)
    q = _exclude_blocked_posts(q, _viewer_id(user))  # 차단 작성자 글 제외(로그인 시)
    if category and category != "전체":
        q = q.filter(CommunityPost.category == category)
    if symbol:
        q = q.filter(CommunityPost.symbol == symbol)
    total = q.count()
    rows = q.order_by(desc(CommunityPost.id)).offset((page - 1) * limit).limit(limit).all()
    return {"total": total, "page": page, "posts": [_post_dto(p) for p in rows]}


@router.get("/posts/{post_id}", summary="글 + 댓글")
def get_post(post_id: int, db: Session = Depends(get_db),
             user: User | None = Depends(get_current_viewer)):
    viewer_id = _viewer_id(user)
    q = db.query(CommunityPost).filter(CommunityPost.id == post_id, CommunityPost.is_hidden == False)
    p = _exclude_blocked_posts(q, viewer_id).first()  # 차단 작성자의 글은 404 로 은닉
    if not p:
        raise HTTPException(status_code=404, detail="글을 찾을 수 없습니다.")
    cq = (
        db.query(CommunityComment)
        .filter(CommunityComment.post_id == post_id, CommunityComment.is_hidden == False)
    )
    comments = _exclude_blocked_comments(cq, viewer_id).order_by(CommunityComment.id).all()
    return {**_post_dto(p), "comments": [_comment_dto(c) for c in comments]}


@router.post("/posts", summary="글 작성(익명) + AI 자동 댓글")
async def create_post(body: PostCreate, db: Session = Depends(get_db),
                      user: User = Depends(get_current_user)):
    if not body.title.strip() or not body.content.strip():
        raise HTTPException(status_code=400, detail="제목과 내용을 입력하세요.")
    nick = anon_nickname(f"{user.id}")
    post = CommunityPost(
        user_id=user.id, nickname=nick, category=body.category or "자유",
        symbol=body.symbol.strip().upper(), title=body.title.strip()[:200],
        content=body.content.strip(),
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    await _publish_new_post(post)  # 커밋 성공 직후 실시간 발행

    # AI 애널리스트 자동 댓글 (무료 우선, 실패해도 글은 유지)
    try:
        text = await ai_comment_for_post(post.title, post.content, post.symbol)
        if text:
            ai_c = CommunityComment(post_id=post.id, user_id=None, nickname=AI_NICK,
                                    content=text, is_ai=True)
            db.add(ai_c)
            post.comment_count = (post.comment_count or 0) + 1
            db.commit()
            db.refresh(ai_c)
            await _publish_new_comment(post, ai_c)  # AI 댓글도 실시간 발행
    except Exception:  # noqa: BLE001
        pass
    db.refresh(post)
    return get_post(post.id, db, user)


@router.post("/admin/seed", summary="[관리자] AI 애널리스트 seed 글 생성(커뮤니티 활성화)")
async def seed_ai_posts(count: int = Query(5, ge=1, le=10), db: Session = Depends(get_db),
                        _admin: User = Depends(get_current_admin)):
    """#31 커뮤니티 활성화 — AI 애널리스트(is_ai)가 교육/정보 톤 글을 먼저 올린다.
    특정 종목 추천·수익보장 금지(프롬프트·규칙 폴백에 못박음). 관리자만 호출."""
    from app.services.community_ai import SEED_TOPICS, ai_seed_post
    created: list[int] = []
    for cat, title, seed in SEED_TOPICS[:count]:
        try:
            data = await ai_seed_post(cat, title, seed)
            post = CommunityPost(
                user_id=None, nickname=AI_NICK, category=data["category"], symbol="",
                title=data["title"][:200], content=data["content"], is_ai=True,
            )
            db.add(post)
            db.commit()
            db.refresh(post)
            await _publish_new_post(post)
            created.append(post.id)
        except Exception:  # noqa: BLE001
            db.rollback()
    return {"created": len(created), "post_ids": created}


@router.post("/posts/{post_id}/comments", summary="댓글 작성(익명) + @AI 응답")
async def add_comment(post_id: int, body: CommentCreate, db: Session = Depends(get_db),
                      user: User = Depends(get_current_user)):
    p = db.query(CommunityPost).filter(CommunityPost.id == post_id, CommunityPost.is_hidden == False).first()
    if not p:
        raise HTTPException(status_code=404, detail="글을 찾을 수 없습니다.")
    if not body.content.strip():
        raise HTTPException(status_code=400, detail="댓글 내용을 입력하세요.")
    nick = anon_nickname(f"{user.id}")
    c = CommunityComment(post_id=post_id, user_id=user.id, nickname=nick, content=body.content.strip())
    db.add(c)
    p.comment_count = (p.comment_count or 0) + 1
    db.commit()
    db.refresh(c)
    await _publish_new_comment(p, c)  # 커밋 성공 직후 실시간 발행(+작성자 알림)

    # @AI 또는 물음표 → AI 응답
    if "@AI" in body.content or "@ai" in body.content or body.content.strip().endswith("?"):
        try:
            ans = await ai_answer(body.content)
            if ans:
                ai_c = CommunityComment(post_id=post_id, user_id=None, nickname=AI_NICK,
                                        content=ans, is_ai=True)
                db.add(ai_c)
                p.comment_count = (p.comment_count or 0) + 1
                db.commit()
                db.refresh(ai_c)
                await _publish_new_comment(p, ai_c)  # AI 응답 댓글도 실시간 발행
        except Exception:  # noqa: BLE001
            pass
    return get_post(post_id, db, user)


@router.post("/posts/{post_id}/like", summary="좋아요")
async def like_post(post_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # async 전환(2026-07 Phase C3): create_post/add_comment 와 동일하게 이벤트 루프에서
    # WS 발행을 await 하기 위함 — DB 작업은 단건 UPDATE 라 블로킹 영향 미미.
    p = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="글을 찾을 수 없습니다.")
    p.like_count = (p.like_count or 0) + 1
    db.commit()
    await _publish_like(p)  # 커밋 성공 직후 실시간 발행
    return {"ok": True, "like_count": p.like_count}


@router.post("/posts/{post_id}/report", summary="신고(누적 시 자동 숨김)")
def report_post(post_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    p = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="글을 찾을 수 없습니다.")
    s = _report_counts.setdefault(post_id, set())
    s.add(user.id)
    if len(s) >= REPORT_HIDE_THRESHOLD:
        p.is_hidden = True
        db.commit()
        return {"ok": True, "hidden": True, "reports": len(s)}
    return {"ok": True, "hidden": False, "reports": len(s)}


@router.delete("/posts/{post_id}", summary="글 삭제(본인/어드민)")
def delete_post(post_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    p = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="글을 찾을 수 없습니다.")
    if p.user_id != user.id and not user.is_admin:
        raise HTTPException(status_code=403, detail="본인 글만 삭제할 수 있습니다.")
    p.is_hidden = True  # soft delete
    db.commit()
    return {"ok": True}


# ── 작성자 차단 (2026-07-12, 모바일 스토어 UGC 요건 — Apple 1.2) ─────────────
# 익명 커뮤니티 원칙 유지: 응답에 작성자 user_id 등 상대 정보는 절대 노출하지
# 않는다. 차단은 글 단위가 아니라 '그 글의 작성자' 단위 — 그 작성자의 모든
# 글/댓글이 요청자에게 보이지 않게 된다.

@router.post("/posts/{post_id}/block-author", summary="글 작성자 차단")
def block_post_author(post_id: int, db: Session = Depends(get_db),
                      user: User = Depends(get_current_user)):
    p = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="글을 찾을 수 없습니다.")
    if p.user_id is None or p.is_ai:
        raise HTTPException(status_code=400, detail="AI 게시물은 작성자 차단 대상이 아닙니다.")
    if p.user_id == user.id:
        raise HTTPException(status_code=400, detail="자기 자신은 차단할 수 없습니다.")
    exists = (
        db.query(CommunityBlock)
        .filter(CommunityBlock.user_id == user.id, CommunityBlock.blocked_user_id == p.user_id)
        .first()
    )
    if not exists:  # 멱등 — 이미 차단돼 있으면 그대로 성공 응답
        db.add(CommunityBlock(user_id=user.id, blocked_user_id=p.user_id))
        db.commit()
    return {"blocked": True}


@router.delete("/posts/{post_id}/block-author", summary="글 작성자 차단 해제")
def unblock_post_author(post_id: int, db: Session = Depends(get_db),
                        user: User = Depends(get_current_user)):
    p = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="글을 찾을 수 없습니다.")
    if p.user_id is None or p.is_ai:
        raise HTTPException(status_code=400, detail="AI 게시물은 작성자 차단 대상이 아닙니다.")
    row = (
        db.query(CommunityBlock)
        .filter(CommunityBlock.user_id == user.id, CommunityBlock.blocked_user_id == p.user_id)
        .first()
    )
    if row:  # 멱등 — 없으면 이미 해제 상태로 간주
        db.delete(row)
        db.commit()
    return {"blocked": False}


@router.get("/blocks", summary="내 차단 개수")
def my_blocks(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """익명 커뮤니티라 차단 상대의 닉네임/정보는 노출할 것이 없다 — 개수만."""
    count = db.query(CommunityBlock).filter(CommunityBlock.user_id == user.id).count()
    return {"count": count}


@router.delete("/blocks", summary="내 차단 전부 해제")
def clear_my_blocks(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """차단한 작성자를 한 번에 전부 해제한다.

    왜 필요한가 — 해제는 지금까지 `DELETE /posts/{id}/block-author` 뿐이었고,
    차단한 작성자의 글은 상세가 404 로 은닉한다(`:200`). 즉 그 글 번호를
    잊은 고객은 되돌릴 수단이 없었다. 익명 원칙상 차단 '목록' 은 내줄 수 없으므로
    (상대 정보 미노출) 목록 없이도 되는 '전부 해제' 를 둔다.

    응답에도 상대 정보는 한 글자도 실지 않는다 — 몇 개를 풀었는지와 남은 개수만.
    멱등 — 차단한 것이 없으면 `{"removed": 0, "count": 0}`.
    """
    removed = (
        db.query(CommunityBlock)
        .filter(CommunityBlock.user_id == user.id)
        .delete(synchronize_session=False)
    )
    db.commit()
    count = db.query(CommunityBlock).filter(CommunityBlock.user_id == user.id).count()
    return {"removed": int(removed or 0), "count": count}
