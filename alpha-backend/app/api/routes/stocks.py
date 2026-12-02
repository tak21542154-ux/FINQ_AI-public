from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from app.db.database import get_db
from app.api.deps import get_current_user
from app.models.models import User, Stock, Watchlist
from app.schemas.schemas import StockItem

router = APIRouter(prefix="/api/stocks", tags=["종목"])


@router.get("/search", response_model=List[StockItem], summary="종목 검색")
def search_stocks(
    q: Optional[str] = Query(None, description="종목명 또는 코드"),
    market: Optional[str] = Query(None, description="KOSPI/KOSDAQ"),
    sector: Optional[str] = Query(None, description="섹터"),
    min_price: Optional[float] = Query(None),
    max_price: Optional[float] = Query(None),
    sort_by: Optional[str] = Query("name", description="name/change_rate/volume"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Stock)

    if q:
        query = query.filter(
            (Stock.name.ilike(f"%{q}%")) | (Stock.code.ilike(f"%{q}%"))
        )
    if market:
        query = query.filter(Stock.market == market.upper())
    if sector:
        query = query.filter(Stock.sector.ilike(f"%{sector}%"))
    if min_price is not None:
        query = query.filter(Stock.current_price >= min_price)
    if max_price is not None:
        query = query.filter(Stock.current_price <= max_price)

    if sort_by == "change_rate":
        query = query.order_by(Stock.change_rate.desc())
    elif sort_by == "volume":
        query = query.order_by(Stock.volume.desc())
    else:
        query = query.order_by(Stock.name)

    return query.limit(50).all()


@router.get("/watchlist", response_model=List[StockItem], summary="관심종목")
def get_watchlist(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    watchlist_items = db.query(Watchlist).filter(Watchlist.user_id == current_user.id).all()
    codes = [w.stock_code for w in watchlist_items]
    if not codes:
        return []
    stocks = db.query(Stock).filter(Stock.code.in_(codes)).all()
    return stocks


@router.post("/watchlist/{code}", summary="관심종목 추가")
def add_watchlist(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stock = db.query(Stock).filter(Stock.code == code).first()
    if not stock:
        return {"message": "종목을 찾을 수 없습니다."}

    existing = db.query(Watchlist).filter(
        Watchlist.user_id == current_user.id,
        Watchlist.stock_code == code,
    ).first()
    if existing:
        return {"message": "이미 관심종목에 추가된 종목입니다."}

    item = Watchlist(user_id=current_user.id, stock_code=code, stock_name=stock.name)
    db.add(item)
    db.commit()
    return {"message": f"{stock.name} 관심종목 추가 완료"}


@router.delete("/watchlist/{code}", summary="관심종목 제거")
def remove_watchlist(
    code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(Watchlist).filter(
        Watchlist.user_id == current_user.id,
        Watchlist.stock_code == code,
    ).delete()
    db.commit()
    return {"message": "관심종목에서 제거되었습니다."}
