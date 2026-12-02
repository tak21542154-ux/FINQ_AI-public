"""
소셜 트레이딩 - 고수 따라하기 + 리더보드
2026-05-25

기능:
1. 트레이더 공개 프로필 (수익률, 승률, 전략)
2. 팔로우 시스템 (고수 실시간 따라하기)
3. 리더보드 (주간/월간/연간)
4. 포트폴리오 공개 & 복사 매매
"""
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text, JSON
from sqlalchemy.orm import relationship
from app.db.database import Base
from datetime import datetime
from typing import List, Dict, Optional
from enum import Enum


class TraderTier(str, Enum):
    """트레이더 등급"""
    BRONZE = "bronze"
    SILVER = "silver"
    GOLD = "gold"
    PLATINUM = "platinum"
    DIAMOND = "diamond"


class TraderProfile(Base):
    """트레이더 공개 프로필"""
    __tablename__ = "trader_profiles"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    
    # 공개 설정
    is_public = Column(Boolean, default=False)
    display_name = Column(String(50), nullable=False)  # 닉네임
    bio = Column(Text, nullable=True)  # 자기소개
    avatar_url = Column(String(500), nullable=True)
    
    # 통계 (자동 계산)
    total_return = Column(Float, default=0.0)  # 누적 수익률 (%)
    monthly_return = Column(Float, default=0.0)  # 월간 수익률
    win_rate = Column(Float, default=0.0)  # 승률 (%)
    total_trades = Column(Integer, default=0)
    avg_holding_days = Column(Float, default=0.0)  # 평균 보유 기간
    
    # 평가
    tier = Column(String(20), default=TraderTier.BRONZE.value)  # 등급
    rating_score = Column(Float, default=0.0)  # 평가 점수 (0-100)
    follower_count = Column(Integer, default=0)
    copier_count = Column(Integer, default=0)  # 복사 매매 구독자
    
    # 전략 설명
    strategy_description = Column(Text, nullable=True)
    risk_level = Column(String(20), default="MEDIUM")  # LOW, MEDIUM, HIGH
    preferred_sectors = Column(JSON, nullable=True)  # ["반도체", "바이오", ...]
    
    # 검증
    is_verified = Column(Boolean, default=False)  # 신원 인증
    certification_date = Column(DateTime, nullable=True)
    
    created_at = Column(DateTime, default=datetime.now)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now)
    
    # 관계
    user = relationship("User", back_populates="trader_profile")
    followers = relationship("TraderFollow", foreign_keys="TraderFollow.trader_id", back_populates="trader")
    public_trades = relationship("PublicTrade", back_populates="trader")


class TraderFollow(Base):
    """팔로우 관계"""
    __tablename__ = "trader_follows"
    
    id = Column(Integer, primary_key=True, index=True)
    follower_id = Column(Integer, ForeignKey("users.id"), nullable=False)  # 팔로워
    trader_id = Column(Integer, ForeignKey("trader_profiles.id"), nullable=False)  # 트레이더
    
    # 복사 매매 설정
    is_copy_trading = Column(Boolean, default=False)  # 자동 복사 ON/OFF
    copy_ratio = Column(Float, default=1.0)  # 복사 비율 (0.1 ~ 2.0)
    max_copy_amount = Column(Integer, default=5_000_000)  # 복사 최대 금액
    
    # 알림 설정
    notify_on_trade = Column(Boolean, default=True)  # 거래 시 알림
    notify_on_milestone = Column(Boolean, default=True)  # 수익률 달성 알림
    
    created_at = Column(DateTime, default=datetime.now)
    
    # 관계
    follower = relationship("User", foreign_keys=[follower_id])
    trader = relationship("TraderProfile", foreign_keys=[trader_id], back_populates="followers")


class PublicTrade(Base):
    """공개 거래 내역"""
    __tablename__ = "public_trades"
    
    id = Column(Integer, primary_key=True, index=True)
    trader_id = Column(Integer, ForeignKey("trader_profiles.id"), nullable=False)
    
    stock_code = Column(String(20), nullable=False)
    stock_name = Column(String(100), nullable=False)
    action = Column(String(10), nullable=False)  # BUY, SELL
    price = Column(Float, nullable=False)
    quantity = Column(Integer, nullable=False)
    
    # 공개 정보
    reason = Column(Text, nullable=True)  # 매매 이유
    tags = Column(JSON, nullable=True)  # ["단기매매", "기술적반등", ...]
    
    # 결과 (매도 시)
    profit_amount = Column(Float, nullable=True)
    profit_rate = Column(Float, nullable=True)
    holding_days = Column(Integer, nullable=True)
    
    executed_at = Column(DateTime, default=datetime.now)
    created_at = Column(DateTime, default=datetime.now)
    
    # 관계
    trader = relationship("TraderProfile", back_populates="public_trades")
    copy_executions = relationship("CopyTradeExecution", back_populates="original_trade")


class CopyTradeExecution(Base):
    """복사 매매 실행 기록"""
    __tablename__ = "copy_trade_executions"
    
    id = Column(Integer, primary_key=True, index=True)
    follower_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    original_trade_id = Column(Integer, ForeignKey("public_trades.id"), nullable=False)
    
    # 실행 정보
    stock_code = Column(String(20), nullable=False)
    action = Column(String(10), nullable=False)
    original_price = Column(Float, nullable=False)  # 원본 거래가
    executed_price = Column(Float, nullable=False)  # 실제 체결가
    quantity = Column(Integer, nullable=False)
    slippage = Column(Float, default=0.0)  # 슬리피지 (%)
    
    status = Column(String(20), default="SUCCESS")  # SUCCESS, FAILED, PARTIAL
    error_message = Column(Text, nullable=True)
    
    executed_at = Column(DateTime, default=datetime.now)
    
    # 관계
    follower = relationship("User", foreign_keys=[follower_id])
    original_trade = relationship("PublicTrade", back_populates="copy_executions")


class LeaderboardEntry(Base):
    """리더보드 엔트리"""
    __tablename__ = "leaderboard_entries"
    
    id = Column(Integer, primary_key=True, index=True)
    trader_id = Column(Integer, ForeignKey("trader_profiles.id"), nullable=False)
    
    period = Column(String(20), nullable=False)  # "weekly", "monthly", "yearly"
    period_start = Column(DateTime, nullable=False)
    period_end = Column(DateTime, nullable=False)
    
    rank = Column(Integer, nullable=False)
    total_return = Column(Float, default=0.0)
    win_rate = Column(Float, default=0.0)
    total_trades = Column(Integer, default=0)
    sharpe_ratio = Column(Float, default=0.0)
    
    created_at = Column(DateTime, default=datetime.now)
    
    # 관계
    trader = relationship("TraderProfile")


# ==================== 서비스 레이어 ====================

from sqlalchemy.orm import Session
from sqlalchemy import func, and_, desc
import logging

logger = logging.getLogger(__name__)


class SocialTradingService:
    """소셜 트레이딩 서비스"""
    
    def __init__(self, db: Session):
        self.db = db
    
    def create_trader_profile(self, user_id: int, display_name: str, bio: str = None) -> TraderProfile:
        """트레이더 프로필 생성"""
        profile = TraderProfile(
            user_id=user_id,
            display_name=display_name,
            bio=bio,
            is_public=False  # 기본 비공개
        )
        self.db.add(profile)
        self.db.commit()
        self.db.refresh(profile)
        
        logger.info(f"트레이더 프로필 생성: {display_name} (user_id={user_id})")
        return profile
    
    def follow_trader(self, follower_id: int, trader_id: int, enable_copy: bool = False) -> TraderFollow:
        """트레이더 팔로우"""
        # 중복 체크
        existing = self.db.query(TraderFollow).filter(
            and_(
                TraderFollow.follower_id == follower_id,
                TraderFollow.trader_id == trader_id
            )
        ).first()
        
        if existing:
            logger.warning(f"이미 팔로우 중: follower={follower_id}, trader={trader_id}")
            return existing
        
        follow = TraderFollow(
            follower_id=follower_id,
            trader_id=trader_id,
            is_copy_trading=enable_copy
        )
        self.db.add(follow)
        
        # 팔로워 수 증가
        trader = self.db.query(TraderProfile).filter(TraderProfile.id == trader_id).first()
        if trader:
            trader.follower_count += 1
            if enable_copy:
                trader.copier_count += 1
        
        self.db.commit()
        logger.info(f"팔로우 완료: follower={follower_id} → trader={trader_id} (copy={enable_copy})")
        
        return follow
    
    def publish_trade(
        self, 
        trader_id: int, 
        stock_code: str, 
        stock_name: str,
        action: str, 
        price: float, 
        quantity: int,
        reason: str = None,
        tags: List[str] = None
    ) -> PublicTrade:
        """거래 공개"""
        trade = PublicTrade(
            trader_id=trader_id,
            stock_code=stock_code,
            stock_name=stock_name,
            action=action,
            price=price,
            quantity=quantity,
            reason=reason,
            tags=tags
        )
        self.db.add(trade)
        self.db.commit()
        self.db.refresh(trade)
        
        # 복사 매매 실행
        self._execute_copy_trades(trade)
        
        logger.info(f"거래 공개: {stock_name} {action} {quantity}주 @ {price:,}원")
        return trade
    
    def _execute_copy_trades(self, original_trade: PublicTrade):
        """복사 매매 자동 실행"""
        # 복사 매매 활성화된 팔로워 조회
        copiers = self.db.query(TraderFollow).filter(
            and_(
                TraderFollow.trader_id == original_trade.trader_id,
                TraderFollow.is_copy_trading == True
            )
        ).all()
        
        for copier in copiers:
            try:
                # 복사 비율 적용
                copy_quantity = int(original_trade.quantity * copier.copy_ratio)
                copy_amount = original_trade.price * copy_quantity
                
                # 최대 금액 체크
                if copy_amount > copier.max_copy_amount:
                    copy_quantity = int(copier.max_copy_amount / original_trade.price)
                
                # TODO: 실제 증권사 API 호출하여 주문 실행
                # executed_price, status = execute_order(...)
                
                # 실행 기록
                execution = CopyTradeExecution(
                    follower_id=copier.follower_id,
                    original_trade_id=original_trade.id,
                    stock_code=original_trade.stock_code,
                    action=original_trade.action,
                    original_price=original_trade.price,
                    executed_price=original_trade.price,  # TODO: 실제 체결가
                    quantity=copy_quantity,
                    status="SUCCESS"
                )
                self.db.add(execution)
                
                logger.info(f"복사 매매 실행: follower={copier.follower_id}, {original_trade.stock_name} {copy_quantity}주")
            
            except Exception as e:
                logger.error(f"복사 매매 실패: follower={copier.follower_id}, error={e}")
        
        self.db.commit()
    
    def get_leaderboard(self, period: str = "monthly", top_n: int = 50) -> List[Dict]:
        """
        리더보드 조회
        
        Args:
            period: "weekly" | "monthly" | "yearly"
            top_n: 상위 N명
        
        Returns:
            [
                {
                    "rank": 1,
                    "display_name": "투자왕",
                    "avatar_url": "...",
                    "total_return": 45.3,
                    "win_rate": 72.5,
                    "total_trades": 125,
                    "follower_count": 1523
                },
                ...
            ]
        """
        # 공개 프로필만
        traders = self.db.query(TraderProfile).filter(
            TraderProfile.is_public == True
        ).order_by(
            desc(TraderProfile.monthly_return if period == "monthly" else TraderProfile.total_return)
        ).limit(top_n).all()
        
        leaderboard = []
        for rank, trader in enumerate(traders, start=1):
            leaderboard.append({
                "rank": rank,
                "trader_id": trader.id,
                "display_name": trader.display_name,
                "avatar_url": trader.avatar_url,
                "bio": trader.bio,
                "tier": trader.tier,
                "total_return": trader.total_return,
                "monthly_return": trader.monthly_return,
                "win_rate": trader.win_rate,
                "total_trades": trader.total_trades,
                "follower_count": trader.follower_count,
                "copier_count": trader.copier_count,
                "is_verified": trader.is_verified
            })
        
        return leaderboard
    
    def get_trader_public_trades(self, trader_id: int, limit: int = 20) -> List[Dict]:
        """트레이더의 최근 공개 거래"""
        trades = self.db.query(PublicTrade).filter(
            PublicTrade.trader_id == trader_id
        ).order_by(
            desc(PublicTrade.executed_at)
        ).limit(limit).all()
        
        return [
            {
                "stock_name": t.stock_name,
                "action": t.action,
                "price": t.price,
                "quantity": t.quantity,
                "reason": t.reason,
                "tags": t.tags,
                "profit_rate": t.profit_rate,
                "executed_at": t.executed_at.isoformat()
            }
            for t in trades
        ]
