"""
알파시스템 어드민 - 영업 Funnel KPI 대시보드
FastAPI Router
2026-05-25
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func, and_, or_
from app.db.database import get_db
from app.models.models import User, License, TrialRegistration
from app.models.crm import CustomerLifecycle, CustomerTouchpoint, LifecycleStage
from datetime import datetime, timedelta
from typing import Dict, List
import logging

router = APIRouter(prefix="/admin/dashboard", tags=["Admin Dashboard"])
logger = logging.getLogger(__name__)


@router.get("/funnel", response_model=Dict)
def get_sales_funnel(db: Session = Depends(get_db)):
    """
    영업 Funnel KPI 조회
    
    Returns:
        {
            "visitor": 1234,
            "lead": 567,
            "trial": 123,
            "paid": 45,
            "active": 38,
            "churned": 12,
            "conversion_rates": {
                "visitor_to_lead": 45.9,
                "lead_to_trial": 21.7,
                "trial_to_paid": 36.6,
                "paid_to_active": 84.4
            },
            "monthly_trend": [...]
        }
    """
    try:
        # 각 단계별 고객 수
        funnel_counts = db.query(
            CustomerLifecycle.current_stage,
            func.count(CustomerLifecycle.user_id).label("count")
        ).group_by(CustomerLifecycle.current_stage).all()
        
        stage_dict = {stage: 0 for stage in LifecycleStage}
        for stage, count in funnel_counts:
            stage_dict[stage] = count
        
        # 전환율 계산
        visitor = stage_dict.get(LifecycleStage.VISITOR, 0)
        lead = stage_dict.get(LifecycleStage.LEAD, 0)
        trial = stage_dict.get(LifecycleStage.TRIAL, 0)
        paid = stage_dict.get(LifecycleStage.PAID, 0)
        active = stage_dict.get(LifecycleStage.ACTIVE, 0)
        
        conversion_rates = {
            "visitor_to_lead": round(lead / visitor * 100, 1) if visitor > 0 else 0,
            "lead_to_trial": round(trial / lead * 100, 1) if lead > 0 else 0,
            "trial_to_paid": round(paid / trial * 100, 1) if trial > 0 else 0,
            "paid_to_active": round(active / paid * 100, 1) if paid > 0 else 0
        }
        
        # 월별 트렌드 (최근 6개월)
        monthly_trend = []
        for i in range(6):
            month_start = datetime.now() - timedelta(days=30 * (5 - i))
            month_end = month_start + timedelta(days=30)
            
            month_paid = db.query(func.count(License.id)).filter(
                and_(
                    License.created_at >= month_start,
                    License.created_at < month_end
                )
            ).scalar()
            
            monthly_trend.append({
                "month": month_start.strftime("%Y-%m"),
                "paid_count": month_paid or 0
            })
        
        return {
            "visitor": stage_dict.get(LifecycleStage.VISITOR, 0),
            "lead": stage_dict.get(LifecycleStage.LEAD, 0),
            "trial": stage_dict.get(LifecycleStage.TRIAL, 0),
            "paid": stage_dict.get(LifecycleStage.PAID, 0),
            "active": stage_dict.get(LifecycleStage.ACTIVE, 0),
            "renew": stage_dict.get(LifecycleStage.RENEW, 0),
            "loyal": stage_dict.get(LifecycleStage.LOYAL, 0),
            "churned": stage_dict.get(LifecycleStage.CHURNED, 0),
            "conversion_rates": conversion_rates,
            "monthly_trend": monthly_trend
        }
    
    except Exception as e:
        logger.error(f"Funnel query failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/kpi", response_model=Dict)
def get_key_kpis(db: Session = Depends(get_db)):
    """
    핵심 KPI 조회
    
    Returns:
        {
            "total_revenue": 12345000,
            "mrr": 3450000,
            "arr": 41400000,
            "churn_rate": 5.2,
            "ltv": 1850000,
            "cac": null,              # 마케팅 비용 미연동 → 지어내지 않고 null
            "ltv_cac_ratio": null,    # CAC 가 없으면 비율도 계산하지 않는다
            "cac_note": "마케팅 비용 데이터가 연동되지 않아 CAC/LTV·CAC 비율은 산출할 수 없습니다."
        }

    ★§178★ 매출·MRR·LTV 는 DB 실데이터로 계산한다. CAC 는 마케팅 비용 소스가 없으므로
    **추정값을 지어내지 않고 null 과 사유를 반환**한다. 종전에는 `cac = 320000` 고정값을
    쓰고 그걸로 ltv_cac_ratio 까지 계산해, 실제 수치와 지어낸 수치가 한 응답에 섞여
    구분되지 않았다(경영 판단을 오도할 수 있음).
    """
    try:
        # 총 매출 (모든 라이센스 합산)
        total_revenue = db.query(func.sum(License.price)).scalar() or 0
        
        # MRR (Monthly Recurring Revenue) - 현재 활성 라이센스의 월 평균
        active_licenses = db.query(License).filter(
            License.is_active == True
        ).all()
        
        mrr = sum(lic.price / 12 if lic.plan_months == 12 else lic.price for lic in active_licenses)
        arr = mrr * 12
        
        # Churn Rate (최근 30일 이탈 / 전체 활성 고객)
        last_month = datetime.now() - timedelta(days=30)
        churned_count = db.query(func.count(CustomerLifecycle.user_id)).filter(
            and_(
                CustomerLifecycle.current_stage == LifecycleStage.CHURNED,
                CustomerLifecycle.stage_started_at >= last_month
            )
        ).scalar() or 0
        
        active_count = db.query(func.count(CustomerLifecycle.user_id)).filter(
            CustomerLifecycle.current_stage.in_([
                LifecycleStage.ACTIVE,
                LifecycleStage.RENEW,
                LifecycleStage.LOYAL
            ])
        ).scalar() or 1
        
        churn_rate = round(churned_count / active_count * 100, 2)
        
        # LTV (Lifetime Value) - 평균 고객 생애 가치
        avg_order_value = db.query(func.avg(License.price)).scalar() or 0
        avg_orders_per_user = db.query(
            func.count(License.id) / func.count(func.distinct(License.user_id))
        ).scalar() or 1
        
        ltv = int(avg_order_value * avg_orders_per_user)
        
        # CAC (Customer Acquisition Cost) = 마케팅 비용 / 신규 고객.
        # ★마케팅 비용을 담는 테이블·연동이 아직 없다 → 지어내지 않고 None 을 준다(§178).
        #   종전 고정값(320,000)은 실데이터처럼 보이지만 근거가 없었고, 그 값으로 계산한
        #   ltv_cac_ratio 도 함께 허구가 됐다. 없으면 없다고 말한다.
        cac = None
        cac_note = "마케팅 비용 데이터가 연동되지 않아 CAC 및 LTV·CAC 비율은 산출할 수 없습니다."

        ltv_cac_ratio = None
        
        return {
            "total_revenue": int(total_revenue),
            "mrr": int(mrr),
            "arr": int(arr),
            "churn_rate": churn_rate,
            "ltv": ltv,
            "cac": cac,
            "ltv_cac_ratio": ltv_cac_ratio,
            "cac_note": cac_note
        }
    
    except Exception as e:
        logger.error(f"KPI query failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/churn-risk", response_model=List[Dict])
def get_churn_risk_customers(limit: int = 20, db: Session = Depends(get_db)):
    """
    이탈 위험 고객 목록 (churn_risk_score 높은 순)
    
    Returns:
        [
            {
                "user_id": 123,
                "username": "김철수",
                "email": "kim@example.com",
                "churn_risk_score": 85,
                "current_stage": "renew",
                "last_login": "2026-05-20",
                "days_until_expire": 3
            },
            ...
        ]
    """
    try:
        high_risk = db.query(CustomerLifecycle, User, License).join(
            User, CustomerLifecycle.user_id == User.id
        ).outerjoin(
            License, and_(
                License.user_id == User.id,
                License.is_active == True
            )
        ).filter(
            CustomerLifecycle.churn_risk_score >= 50
        ).order_by(
            CustomerLifecycle.churn_risk_score.desc()
        ).limit(limit).all()
        
        result = []
        for lifecycle, user, license in high_risk:
            days_until_expire = None
            if license:
                days_until_expire = (license.end_date - datetime.now()).days
            
            result.append({
                "user_id": user.id,
                "username": user.username,
                "email": user.email,
                "full_name": user.full_name,
                "churn_risk_score": lifecycle.churn_risk_score,
                "current_stage": lifecycle.current_stage.value,
                "last_login": lifecycle.last_login_at.isoformat() if lifecycle.last_login_at else None,
                "last_trade": lifecycle.last_trade_at.isoformat() if lifecycle.last_trade_at else None,
                "days_until_expire": days_until_expire,
                "next_action": lifecycle.next_action
            })
        
        return result
    
    except Exception as e:
        logger.error(f"Churn risk query failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/customer/{user_id}", response_model=Dict)
def get_customer_detail(user_id: int, db: Session = Depends(get_db)):
    """
    고객 상세 정보 + 터치포인트 타임라인
    
    Returns:
        {
            "user": {...},
            "lifecycle": {...},
            "licenses": [...],
            "touchpoints": [
                {"date": "2026-05-25 10:30", "channel": "telegram", "content": "..."},
                ...
            ]
        }
    """
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        lifecycle = db.query(CustomerLifecycle).filter(
            CustomerLifecycle.user_id == user_id
        ).first()
        
        licenses = db.query(License).filter(
            License.user_id == user_id
        ).order_by(License.created_at.desc()).all()
        
        touchpoints = db.query(CustomerTouchpoint).filter(
            CustomerTouchpoint.user_id == user_id
        ).order_by(CustomerTouchpoint.occurred_at.desc()).limit(50).all()
        
        return {
            "user": {
                "id": user.id,
                "username": user.username,
                "email": user.email,
                "full_name": user.full_name,
                "created_at": user.created_at.isoformat()
            },
            "lifecycle": {
                "current_stage": lifecycle.current_stage.value if lifecycle else "unknown",
                "churn_risk_score": lifecycle.churn_risk_score if lifecycle else 0,
                "total_paid": lifecycle.total_paid if lifecycle else 0,
                "total_orders": lifecycle.total_orders if lifecycle else 0,
                "last_login": lifecycle.last_login_at.isoformat() if lifecycle and lifecycle.last_login_at else None,
                "last_trade": lifecycle.last_trade_at.isoformat() if lifecycle and lifecycle.last_trade_at else None
            },
            "licenses": [
                {
                    "id": lic.id,
                    "plan_months": lic.plan_months,
                    "price": lic.price,
                    "start_date": lic.start_date.isoformat(),
                    "end_date": lic.end_date.isoformat(),
                    "is_active": lic.is_active
                }
                for lic in licenses
            ],
            "touchpoints": [
                {
                    "occurred_at": tp.occurred_at.isoformat(),
                    "channel": tp.channel.value,
                    "direction": tp.direction.value,
                    "content": tp.content[:100],  # 앞 100자만
                    "created_by": tp.created_by
                }
                for tp in touchpoints
            ]
        }
    
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Customer detail query failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))
