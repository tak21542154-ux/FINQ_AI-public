"""앱 안 오류신고·건의 게시판 — 서버 (2026-09-06, 회장님 확정 "폼이 아니라 게시판").

★왜 폼이 아니라 게시판인가★ 이미 있던 접수 경로(`POST /api/v1/consult/submit`)는
**한 방향**이다 — 고객이 보내면 그것으로 끝이고, 자기가 무엇을 보냈는지도, 답이
왔는지도 앱 안에서 다시 볼 수 없다. 그래서 고객은 같은 오류를 두 번 세 번 적어
보내거나, 답을 기다리다 그냥 떠난다. 게시판은 **왕복**이다: 내 글 목록 · 그 글에
달린 운영자 답변 · 내가 덧붙이는 추가 설명이 한 자리에 남는다.

★익명 커뮤니티(`/api/community`)와 섞지 않았다★ 그쪽은 모두가 보는 공개 글이다.
오류 제보에는 재현 절차와 화면 상황이 들어가는데, 그것이 공개 목록에 섞이면
고객이 원치 않게 남에게 보인다. 이 라우터의 조회는 **본인 글만**이고, 전체를 보는
것은 운영자뿐이다(`?scope=all`).

★§178 — 없는 상태를 지어내지 않는다★
· 새 글의 상태는 언제나 `received`(접수)다. 답글이 달렸다고 서버가 '완료' 로
  올리지 않는다 — 답이 달린 것과 해결된 것은 다르다. 상태를 움직이는 것은
  운영자의 명시적 요청(`PATCH .../status`) 하나뿐이다.
· `reply_count` 는 실제로 저장된 답글 수다(추정값 아님).
· `staff_reply_count` 는 그 중 **운영자가 쓴 것만** 실제로 센 수다. 둘을 따로 주는
  이유는 하나다 — 합계만으로는 「답이 왔는가」를 아무도 말할 수 없다. 고객이 스스로
  두 번 덧붙인 글도 `reply_count=2` 이므로, 화면이 그것을 답변으로 읽으면 열었다가
  제 글만 본다. 세는 기준은 `SupportReply.is_staff`(쓸 때의 사실)뿐이고, 추정하지
  않는다.

★개인정보 최소화★ 응답에 이메일·전화·계좌를 담지 않는다. 작성자 식별은
운영자 화면에서 필요한 `user_id` 뿐이고, 그것도 **운영자에게만** 내보낸다.
"""
import logging
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session, aliased

from app.api.deps import get_current_admin, get_current_user
from app.db.database import get_db
from app.api.routes.push import is_category_enabled
from app.models.models import DeviceToken, SupportPost, SupportReply, User
from app.services.support_push import PUSH_CATEGORY, send_staff_reply_push
from app.services.telegram_alert import send_support_post_alert

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/support", tags=["고객 게시판"])

#: 글 유형 — 값(저장) → 화면 문구. 서버가 문구의 주인이라 앱마다 달라지지 않는다.
#: complaint·refund 는 2026-10-18 추가(페퍼 포츠 요원 — "고객 불만·환불요청을
#: 체계적으로 수집·추적하는 구조가 없다"). 별도 표를 새로 만들지 않고 이미 있는
#: 왕복 구조(본인 글 목록 · 운영자 답변 · 상태 변경)에 유형만 더했다 — 불만과
#: 오류신고는 "누가 뭐라고 말했는지 남기고 처리 상태를 추적한다"는 목적이 같다.
KIND_LABELS = {
    "bug": "오류 신고",
    "suggestion": "건의",
    "complaint": "불만",
    "refund": "환불요청",
    "other": "기타",
}
#: 처리 상태. ★'답변 완료' 라는 상태는 두지 않는다★ 답글이 달린 것은 답글 수로
#: 이미 보인다. 해결됐는지는 운영자만 안다.
STATUS_LABELS = {"received": "접수", "in_progress": "처리 중", "done": "완료"}

TITLE_MIN, TITLE_MAX = 2, 200
CONTENT_MIN, CONTENT_MAX = 5, 5000
REPLY_MIN, REPLY_MAX = 1, 5000
PAGE_SIZE_MAX = 50


class PostCreate(BaseModel):
    kind: str = "bug"
    title: str = ""
    content: str = ""
    app_version: str = ""   # 클라이언트가 실어 보낸 값 그대로 — 서버가 추정하지 않는다
    platform: str = ""      # desktop|android|ios|web 등


class ReplyCreate(BaseModel):
    content: str = ""


class StatusUpdate(BaseModel):
    status: str


def _clean(v: object, limit: int) -> str:
    return str(v or "").strip()[:limit]


def _post_dto(p: SupportPost, *, include_content: bool, include_author: bool,
              staff_reply_count: int, awaiting_reply: bool,
              last_customer_reply_at=None) -> dict:
    """★`staff_reply_count`·`awaiting_reply` 를 인자로 받는 이유★ 여기서 세면 목록이
    글 수만큼 질의를 던진다(N+1). 부르는 쪽이 한 번에 세서 넘긴다 — 추정치를 만들지
    않기 위해서라도 **언제나 실제로 센 값**이어야 하므로 기본값을 두지 않는다.

    ★`last_customer_reply_at` 만 기본값이 있다★ 「고객이 덧붙인 마지막 설명의 시각」은
    **없는 것이 정상**인 값이다(글만 쓰고 아무 말도 더 안 한 글). 없으면 고객이
    마지막으로 말한 때는 글을 올린 때 그 자체다.
    """
    # 고객이 덧붙인 마지막 설명이 있으면 그때, 없으면 글을 올린 때. 둘 다 없으면
    # 모르는 것이므로 None 이다(추정하지 않는다).
    last_said = last_customer_reply_at or p.created_at
    out = {
        "id": p.id,
        "kind": p.kind,
        "kind_label": KIND_LABELS.get(p.kind or "", p.kind or ""),
        "title": p.title or "",
        "app_version": p.app_version or "",
        "platform": p.platform or "",
        "status": p.status,
        "status_label": STATUS_LABELS.get(p.status or "", p.status or ""),
        "reply_count": int(p.reply_count or 0),
        # ★「답이 왔는가」를 말할 수 있는 유일한 수★ 합계(`reply_count`)에는 고객이
        #   덧붙인 설명도 섞여 있다.
        "staff_reply_count": int(staff_reply_count or 0),
        # ★「지금 이 글이 답을 기다리는가」를 말하는 유일한 값★ `staff_reply_count>0`
        #   으로는 말할 수 없다 — 운영자가 한 번 답한 뒤 고객이 다시 물은 글은 답변
        #   수가 1 이상이면서도 **답을 기다리는 중**이다. 마지막으로 말을 건 쪽이
        #   고객이면 True 다(글만 있고 답글이 하나도 없는 글도 그렇다).
        "awaiting_reply": bool(awaiting_reply),
        # ★「이 고객이 마지막으로 말을 건 때」 — 「올린 때」와 다른 값이다★ 답을 받고
        #   다시 물은 글은 올린 때가 한 달 전이어도 **기다리기 시작한 때는 다시 물은
        #   그때**다. 대기 시간을 올린 때로 재면 이미 한 번 답을 받은 사람이 아직 한
        #   번도 답을 못 받은 사람보다 언제나 앞에 선다(`sort=waiting` 이 재는 값).
        #   ★모르면 null 이다★ 답글도 글도 시각이 없으면 지어내지 않는다.
        "last_customer_at": last_said.isoformat() if last_said else None,
        "created_at": p.created_at.isoformat() if p.created_at else None,
        "updated_at": p.updated_at.isoformat() if p.updated_at else None,
    }
    if include_content:
        out["content"] = p.content or ""
    # ★작성자 식별은 운영자에게만★ 본인은 자기 글만 보므로 필요 없다.
    if include_author:
        out["user_id"] = p.user_id
    return out


def _staff_reply_counts(db: Session, post_ids: list) -> dict:
    """글 여러 개의 **운영자 답변 수**를 한 번에 센다. 없는 글은 키가 없다(0으로 읽는다).

    ★한 번에 세는 이유★ 목록은 최대 50개다. 글마다 count 를 던지면 페이지 한 장에
    질의가 51번 간다. 그렇다고 앞에서 미리 계산해 컬럼으로 들고 있으면 답글이
    지워졌을 때 어긋난다(`add_reply` 가 `reply_count` 를 매번 다시 세는 것과 같은 이유).
    """
    if not post_ids:
        return {}
    rows = (db.query(SupportReply.post_id, func.count(SupportReply.id))
              .filter(SupportReply.post_id.in_(post_ids),
                      SupportReply.is_staff.is_(True))
              .group_by(SupportReply.post_id).all())
    return {int(pid): int(cnt) for pid, cnt in rows}


def _staff_had_last_word(db: Session):
    """SQL 조건 — 이 글의 **마지막 답글이 운영자 것인가**.

    ★`answered`(운영자 답변이 하나라도 있는가)와 다른 것을 센다★ 운영자가 한 번
    답한 뒤 고객이 다시 물은 글은 `answered=True` 라 「미답변만」에서 **빠진다**.
    답을 기다리는 사람이 목록에서 사라지는 자리였다. 여기서는 «마지막으로 말을
    건 쪽» 을 본다 — 그것이 고객이면 공은 운영자에게 있다.

    ★max(id) 를 중첩하지 않고 별칭으로 «뒤에 온 답글이 없는가» 를 본다★ 같은 표를
    두 겹으로 상관시키면 안쪽 FROM 이 자동 상관에 먹혀 조용히 다른 뜻이 된다.
    별칭이면 어느 쪽을 가리키는지가 문장에 드러난다.

    ★시각이 아니라 id 로 센다★ `created_at` 은 같은 초에 두 건이 들어오면 동점이고
    NULL 이면 정렬 자리가 DB 마다 다르다(SQLite 앞 · PostgreSQL 뒤). 답글 id 는
    자동증가라 **저장된 순서 그 자체**이고 동점도 빈 값도 없다.
    """
    later = aliased(SupportReply)
    has_later = (db.query(later.id)
                   .filter(later.post_id == SupportReply.post_id,
                           later.id > SupportReply.id)
                   .exists())
    return (db.query(SupportReply.id)
              .filter(SupportReply.post_id == SupportPost.id,
                      SupportReply.is_staff.is_(True),
                      ~has_later)
              .exists())


def _awaiting_flags(db: Session, post_ids: list) -> dict:
    """글 여러 개에 대해 **답을 기다리는 중인가**(마지막으로 말을 건 쪽이 고객인가)를
    한 번에 판정한다. 답글이 하나도 없는 글은 글 자체가 고객의 말이므로 True 다.

    ★한 번에 세는 이유★ `_staff_reply_counts` 와 같다 — 페이지 한 장이 최대 50건이라
    줄마다 질의를 던지면 51번 간다. 질의 두 번으로 끝낸다.
    """
    if not post_ids:
        return {}
    ids = [int(p) for p in post_ids]
    last_rows = (db.query(SupportReply.post_id, func.max(SupportReply.id))
                   .filter(SupportReply.post_id.in_(ids))
                   .group_by(SupportReply.post_id).all())
    # 답글이 없는 글은 여기 안 나온다 → 기본값 True 그대로(고객이 마지막으로 말했다).
    out = {pid: True for pid in ids}
    by_reply_id = {int(rid): int(pid) for pid, rid in last_rows if rid is not None}
    if by_reply_id:
        for rid, is_staff in (db.query(SupportReply.id, SupportReply.is_staff)
                                .filter(SupportReply.id.in_(list(by_reply_id))).all()):
            out[by_reply_id[int(rid)]] = not bool(is_staff)
    return out


def _last_customer_reply_times(db: Session, post_ids: list) -> dict:
    """글 여러 개에 대해 **고객이 덧붙인 마지막 설명의 시각**을 한 번에 읽는다.
    덧붙인 설명이 없는 글은 키가 없다(그 글에서 고객이 마지막으로 말한 때는 글을
    올린 때 그 자체다).

    ★운영자 답글은 세지 않는다★ 여기서 재는 것은 「고객이 언제 마지막으로 말을
    걸었는가」다. 운영자가 답한 시각을 섞으면 답을 할수록 대기 시간이 짧아 보인다.

    ★한 번에 읽는 이유★ `_staff_reply_counts` 와 같다 — 한 장이 최대 50건이라
    줄마다 던지면 질의가 51번 간다.
    """
    if not post_ids:
        return {}
    rows = (db.query(SupportReply.post_id, func.max(SupportReply.created_at))
              .filter(SupportReply.post_id.in_(post_ids),
                      SupportReply.is_staff.is_(False))
              .group_by(SupportReply.post_id).all())
    # ★시각이 없는 답글은 없는 셈 친다★ `max` 가 NULL 을 건너뛰므로 여기서 걸러도
    #   결과가 같고, None 을 키에 담아 두면 부르는 쪽이 「모름」과 「없음」을 못 가른다.
    return {int(pid): at for pid, at in rows if at is not None}


def _waiting_order():
    """`sort=waiting` 이 재는 값 — **고객이 마지막으로 말을 건 때**(SQL 식).

    ★접수 순(`id asc`)이 왜 틀렸나★ 운영자가 답한 뒤 고객이 다시 물은 글은 접수
    순으로는 **영영 맨 앞**이다. 그 글의 고객은 이미 한 번 답을 받았고 방금 다시
    물었는데도, 사흘째 첫 답을 못 받은 사람보다 앞에 선다. 「오래 기다린 순」이
    가장 오래 기다린 사람을 뒤로 미는 자리였다.

    ★NULL 이 섞이면 DB 마다 순서가 갈린다★ 빈 시각의 정렬 자리는 SQLite 는 앞,
    PostgreSQL 은 뒤다 — 운영에서만 순서가 뒤집히면 가장 오래 기다린 글이 조용히
    뒷장으로 간다. 그래서 `case` 로 자리를 **명시**한다. 모르는 시각은 **앞**에
    둔다: 뒤로 보내면 그 글은 영영 눈에 안 띄고, 앞에 두면 운영자가 한 번 볼 뿐이다.

    ★같은 시각이면 접수 순(`id asc`)으로 가른다★ 자동증가라 빈 값도 동점도 없어서
    페이지를 넘겨도 같은 글이 두 번 나오거나 빠지지 않는다.
    """
    last_reply = (select(func.max(SupportReply.created_at))
                  .where(SupportReply.post_id == SupportPost.id,
                         SupportReply.is_staff.is_(False))
                  .correlate(SupportPost)
                  .scalar_subquery())
    said = func.coalesce(last_reply, SupportPost.created_at)
    return (case((said.is_(None), 0), else_=1).asc(), said.asc(), SupportPost.id.asc())


def _reply_dto(r: SupportReply) -> dict:
    return {
        "id": r.id,
        "is_staff": bool(r.is_staff),
        # 이름을 지어내지 않는다 — 이 게시판에서 답글의 주인은 둘뿐이다.
        "author_label": "운영자" if r.is_staff else "작성자",
        "content": r.content or "",
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


def _load_post(db: Session, post_id: int, user: User) -> SupportPost:
    """글 하나를 권한과 함께 가져온다. 남의 글은 **404** 로 감춘다.

    ★왜 403 이 아니라 404 인가★ 403 은 "그 번호의 글이 있다"는 사실을 알려 준다.
    번호를 훑는 것만으로 다른 고객이 문의를 몇 개 냈는지 셀 수 있다.
    """
    p = db.query(SupportPost).filter(SupportPost.id == post_id).first()
    if not p:
        raise HTTPException(404, "글을 찾을 수 없습니다")
    if not user.is_admin and p.user_id != user.id:
        raise HTTPException(404, "글을 찾을 수 없습니다")
    return p


def _notify_staff(bg: BackgroundTasks, *, author: User, post: SupportPost,
                  content: str, is_followup: bool) -> None:
    """고객이 게시판에 말을 걸었음을 운영자에게 알린다(응답 뒤, best-effort).

    ★왜 응답을 보낸 뒤인가★ 텔레그램 호출은 최대 8초를 기다린다. 그 시간을 글을
    쓴 고객이 대신 기다릴 이유가 없다 — 저장은 이미 끝났다.

    ★알림이 실패해도 글은 접수된 것이다★ 실패는 로그에만 남기고, 고객에게
    "알렸습니다" 라고 말하지 않는다(§178 — 응답에 발송 여부를 담지 않는다).

    ★운영자 자신이 쓴 글은 알리지 않는다★ 자기가 방금 쓴 것을 자기에게 알리는
    꼴이다. 알릴 대상은 **고객이 말을 건 것** 뿐이다.
    """
    if author.is_admin:
        return

    post_id, kind_label = post.id, KIND_LABELS.get(post.kind or "", post.kind or "")
    title, app_version, platform = post.title or "", post.app_version or "", post.platform or ""
    user_id = post.user_id

    def _send() -> None:
        try:
            ok = send_support_post_alert(
                post_id=post_id, kind_label=kind_label, title=title,
                content=content, app_version=app_version, platform=platform,
                user_id=user_id, is_followup=is_followup,
            )
        except Exception as exc:  # noqa: BLE001
            logger.error("[support] #%s 알림 예외: %s", post_id, exc)
            return
        if not ok:
            logger.warning("[support] #%s 알림 미발송 — 텔레그램 미설정 또는 발송 실패", post_id)

    bg.add_task(_send)


def _notify_author_push(bg: BackgroundTasks, db: Session, *, post: SupportPost) -> None:
    """운영자 답변이 달렸음을 **글쓴이의 단말**에 알린다(응답 뒤, best-effort).

    ★왜 여기서 토큰을 미리 읽는가★ 응답을 보낸 뒤에 도는 작업에는 이 요청의 DB 세션이
    남아 있지 않다. `_notify_staff` 가 값을 미리 꺼내 두는 것과 같은 이유다.

    ★알림이 실패해도 답글은 저장된 것이다★ 결과는 로그에만 남기고 응답에 담지 않는다
    (§178 — 고객에게 "알렸습니다" 라고 말하지 않는다).
    """
    author_id = post.user_id
    if not author_id:
        return
    # 고객이 「시스템 알림」을 끈 상태면 보내지 않는다 — 끈 것은 고객의 선택이다.
    enabled = is_category_enabled(author_id, PUSH_CATEGORY, db)
    tokens = []
    if enabled:
        tokens = [t for (t,) in db.query(DeviceToken.token)
                  .filter(DeviceToken.user_id == author_id,
                          DeviceToken.is_active.is_(True)).all() if t]
    post_id, post_title = post.id, post.title or ""

    def _send_push() -> None:
        try:
            send_staff_reply_push(tokens=tokens, post_id=post_id,
                                  post_title=post_title, category_enabled=enabled)
        except Exception as exc:  # noqa: BLE001
            logger.error("[support] #%s 답변 푸시 예외: %s", post_id, exc)

    bg.add_task(_send_push)


@router.post("/posts", summary="오류신고·건의 글 작성")
def create_post(body: PostCreate, bg: BackgroundTasks, db: Session = Depends(get_db),
                user: User = Depends(get_current_user)):
    kind = (body.kind or "").strip().lower()
    if kind not in KIND_LABELS:
        raise HTTPException(400, f"알 수 없는 유형: {body.kind} (가능: {', '.join(KIND_LABELS)})")
    title = _clean(body.title, TITLE_MAX)
    content = _clean(body.content, CONTENT_MAX)
    if len(title) < TITLE_MIN:
        raise HTTPException(400, f"제목을 {TITLE_MIN}자 이상 적어 주세요")
    if len(content) < CONTENT_MIN:
        raise HTTPException(400, f"내용을 {CONTENT_MIN}자 이상 적어 주세요")

    p = SupportPost(
        user_id=user.id, kind=kind, title=title, content=content,
        app_version=_clean(body.app_version, 40),
        platform=_clean(body.platform, 20),
        status="received", reply_count=0,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    logger.info("[support] 새 글 #%s (%s) user=%s", p.id, kind, user.id)
    _notify_staff(bg, author=user, post=p, content=content, is_followup=False)
    # 방금 만든 글이다 — 답글이 있을 수 없다. 세지 않아도 0 인 것이 사실이다.
    # 그리고 방금 말을 건 쪽은 고객이다 — 이 글은 답을 기다리는 중이다.
    return _post_dto(p, include_content=True, include_author=False, staff_reply_count=0,
                     awaiting_reply=True)


@router.get("/posts", summary="내 글 목록 (운영자는 scope=all 로 전체)")
def list_posts(
    scope: str = Query("mine", pattern="^(mine|all)$"),
    status: Optional[str] = Query(None),
    answered: Optional[bool] = Query(
        None, description="운영자 답변이 하나라도 있는지로 거른다. 안 주면 거르지 않는다."),
    pending: Optional[bool] = Query(
        None, description="답을 기다리는 글(마지막으로 말을 건 쪽이 고객)로 거른다. "
                          "안 주면 거르지 않는다."),
    sort: str = Query("recent", pattern="^(recent|waiting)$",
                      description="recent=최신순(기본) · waiting=오래 기다린 순"
                                  "(고객이 마지막으로 말을 건 때가 이른 글부터 — "
                                  "글을 올린 때가 아니다)"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=PAGE_SIZE_MAX),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """★`answered`·`sort` 가 왜 서버에 있어야 하나★ 목록은 한 장(최대 50건)만 간다.
    화면에서 「미답변만」을 거르면 **그 한 장 안에서만** 걸러져, 뒷장에 남은 미답변이
    없는 것처럼 보인다 — 지금(전부 보여 주기)보다 나쁘다. 마찬가지로 최신순 고정
    에서는 **가장 오래 답을 못 받은 글**이 언제나 맨 뒷장이라 운영자 눈에 영영 안 띈다.
    거르기와 정렬이 서버에 있어야 `total` 도 **전체** 미답변 건수가 된다.

    ★`sort=waiting` 은 «접수 순» 이 아니라 «고객이 마지막으로 말을 건 순» 이다★
    접수 순으로 줄을 세우면, 운영자가 한 번 답한 뒤 고객이 다시 물은 글이 **영영
    맨 앞**에 남는다 — 그 고객은 이미 한 번 답을 받았고 방금 다시 물었는데도, 사흘째
    첫 답을 못 받은 사람보다 앞에 선다. 「오래 기다린 순」이 정작 가장 오래 기다린
    사람을 뒤로 미는 자리였다. 재는 값은 응답의 `last_customer_at` 으로도 나간다 —
    화면이 순서의 근거를 눈으로 보여 줄 수 있어야 한다.

    ★`status` 와 섞지 않는다(§178)★ 「완료」로 바꿔 두고 답은 안 단 글이 있을 수 있다.
    `answered` 는 오직 **운영자 답글이 실제로 저장돼 있는가**만 본다(`is_staff` — 쓸
    때의 사실). 고객이 덧붙인 설명은 답변이 아니므로 세지 않는다.

    ★`pending` 은 `answered=false` 가 못 잡는 글을 잡는다★ 운영자가 한 번 답한 뒤
    **고객이 다시 물은 글**은 운영자 답변이 «있으므로» `answered=false` 에서 빠진다 —
    답을 조른 사람이 목록에서 통째로 사라지는 자리였다. `pending` 은 «마지막으로 말을
    건 쪽» 만 본다: 그것이 고객이면 공은 운영자에게 있다. 둘 다 남겨 두는 이유는
    서로 다른 것을 묻기 때문이다(「답이 한 번이라도 갔는가」 ≠ 「지금 기다리는가」).
    """
    as_admin = scope == "all"
    if as_admin and not user.is_admin:
        raise HTTPException(403, "관리자 권한이 필요합니다.")
    q = db.query(SupportPost)
    if not as_admin:
        q = q.filter(SupportPost.user_id == user.id)
    if status:
        if status not in STATUS_LABELS:
            raise HTTPException(400, f"알 수 없는 상태: {status} (가능: {', '.join(STATUS_LABELS)})")
        q = q.filter(SupportPost.status == status)
    if answered is not None:
        # ★EXISTS 로 거른다★ 조인하면 답글 수만큼 글이 중복돼 `total` 이 부풀고
        #   페이지에 같은 글이 두 번 실린다.
        has_staff_reply = (db.query(SupportReply.id)
                             .filter(SupportReply.post_id == SupportPost.id,
                                     SupportReply.is_staff.is_(True))
                             .exists())
        q = q.filter(has_staff_reply if answered else ~has_staff_reply)
    if pending is not None:
        # ★`answered=false` 로는 못 거르는 글이 있다★ 운영자가 한 번 답한 뒤 고객이
        #   다시 물은 글은 운영자 답변이 «있으므로» 「미답변만」에서 빠진다 — 답을
        #   기다리는 사람이 목록에서 통째로 사라지던 자리다. 이쪽은 마지막으로 말을
        #   건 쪽만 본다.
        staff_last = _staff_had_last_word(db)
        q = q.filter(~staff_last if pending else staff_last)
    total = q.count()
    # ★'오래 기다린 순' 은 **고객이 마지막으로 말을 건 때** 순이다★ 접수 순이 아니다 —
    #   왜인지는 `_waiting_order()` 에 적어 두었다. 최신순은 그대로 `id desc` 다
    #   (접수 순서 그 자체이고 빈 값도 동점도 없다).
    order = _waiting_order() if sort == "waiting" else (SupportPost.id.desc(),)
    rows = (q.order_by(*order)
             .offset((page - 1) * size).limit(size).all())
    row_ids = [p.id for p in rows]
    staff_counts = _staff_reply_counts(db, row_ids)
    awaiting = _awaiting_flags(db, row_ids)
    last_said = _last_customer_reply_times(db, row_ids)
    return {
        "posts": [_post_dto(p, include_content=False, include_author=as_admin,
                            staff_reply_count=staff_counts.get(p.id, 0),
                            last_customer_reply_at=last_said.get(p.id),
                            # 키가 없을 수 없다(위에서 이 id 들로 셌다). 그래도 모르는
                            # 값을 「답이 갔다」로 읽지 않도록 기본은 기다리는 쪽이다.
                            awaiting_reply=awaiting.get(p.id, True)) for p in rows],
        "total": total,
        "page": page,
        "size": size,
    }


@router.get("/posts/{post_id}", summary="글 + 답글 (본인 또는 운영자)")
def get_post(post_id: int, db: Session = Depends(get_db),
             user: User = Depends(get_current_user)):
    p = _load_post(db, post_id, user)
    replies = (db.query(SupportReply)
                 .filter(SupportReply.post_id == p.id)
                 .order_by(SupportReply.id.asc()).all())
    dto = _post_dto(p, include_content=True, include_author=bool(user.is_admin),
                    # 답글을 이미 다 읽었다 — 같은 것을 서버에 두 번 묻지 않는다.
                    staff_reply_count=sum(1 for r in replies if r.is_staff),
                    # 고객이 덧붙인 설명 중 가장 나중 것. 시각이 없는 답글은 세지
                    # 않는다(`max` 에 None 을 섞으면 비교가 터진다).
                    last_customer_reply_at=max(
                        [r.created_at for r in replies
                         if not r.is_staff and r.created_at] or [None]),
                    # 답글은 id 오름차순이라 맨 뒤가 마지막으로 한 말이다.
                    awaiting_reply=not (bool(replies) and bool(replies[-1].is_staff)))
    dto["replies"] = [_reply_dto(r) for r in replies]
    return dto


@router.post("/posts/{post_id}/replies", summary="답글 (고객 추가 설명 · 운영자 답변)")
def add_reply(post_id: int, body: ReplyCreate, bg: BackgroundTasks,
              db: Session = Depends(get_db),
              user: User = Depends(get_current_user)):
    p = _load_post(db, post_id, user)
    content = _clean(body.content, REPLY_MAX)
    if len(content) < REPLY_MIN:
        raise HTTPException(400, "답글 내용을 적어 주세요")

    # ★운영자가 자기 글에 덧붙이는 것은 '운영자 답변' 이 아니다★ 그 사람도 이때는
    #   작성자다. `is_admin` 만 보면 자기 문의에 스스로 답한 것이 되어 버린다.
    is_staff = bool(user.is_admin and p.user_id != user.id)
    r = SupportReply(post_id=p.id, user_id=user.id, is_staff=is_staff, content=content)
    db.add(r)
    # 실제로 저장된 답글 수를 다시 센다 — 1 씩 올리기만 하면 삭제·실패와 어긋난다.
    db.flush()
    p.reply_count = db.query(SupportReply).filter(SupportReply.post_id == p.id).count()
    # ★상태는 건드리지 않는다(§178)★ 답이 달린 것과 해결된 것은 다르다.
    db.commit()
    db.refresh(r)
    # 고객이 덧붙인 설명도 알린다 — 새 글만 알리면, 답변을 기다리다 상황을 더
    # 적어 넣은 고객은 아무도 못 본다.
    _notify_staff(bg, author=user, post=p, content=content, is_followup=True)
    # ★운영자 답변일 때만★ 고객이 스스로 덧붙인 설명을 자기 폰에 알릴 이유는 없다.
    if is_staff:
        _notify_author_push(bg, db, post=p)
    return _reply_dto(r)


@router.patch("/posts/{post_id}/status", summary="[운영자] 처리 상태 변경")
def update_status(post_id: int, body: StatusUpdate, db: Session = Depends(get_db),
                  admin: User = Depends(get_current_admin)):
    new_status = (body.status or "").strip().lower()
    if new_status not in STATUS_LABELS:
        raise HTTPException(400, f"알 수 없는 상태: {body.status} (가능: {', '.join(STATUS_LABELS)})")
    p = db.query(SupportPost).filter(SupportPost.id == post_id).first()
    if not p:
        raise HTTPException(404, "글을 찾을 수 없습니다")
    p.status = new_status
    db.commit()
    db.refresh(p)
    logger.info("[support] #%s 상태 → %s (admin=%s)", p.id, new_status, admin.id)
    return _post_dto(p, include_content=False, include_author=True,
                     staff_reply_count=_staff_reply_counts(db, [p.id]).get(p.id, 0),
                     last_customer_reply_at=_last_customer_reply_times(db, [p.id]).get(p.id),
                     # ★상태를 바꿔도 답을 기다리는지는 안 바뀐다★ 「완료」로 바꿔 두고
                     #   답은 안 단 글이 가장 놓치기 쉽다(§178).
                     awaiting_reply=_awaiting_flags(db, [p.id]).get(p.id, True))
