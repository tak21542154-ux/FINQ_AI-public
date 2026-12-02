from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.models import User, News, Disclosure
from app.schemas.schemas import NewsItem, DisclosureItem

router = APIRouter(prefix="/api/info", tags=["정보"])


@router.get("/news", response_model=List[NewsItem], summary="뉴스")
def get_news(
    q: Optional[str] = Query(None),
    stock_code: Optional[str] = Query(None),
    limit: int = Query(20, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(News)
    if q:
        query = query.filter(News.title.ilike(f"%{q}%"))
    return query.order_by(News.published_at.desc()).limit(limit).all()


@router.get("/disclosure", response_model=List[DisclosureItem], summary="공시")
def get_disclosures(
    stock_code: Optional[str] = Query(None),
    limit: int = Query(20, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Disclosure)
    if stock_code:
        query = query.filter(Disclosure.stock_code == stock_code)
    return query.order_by(Disclosure.submitted_at.desc()).limit(limit).all()
