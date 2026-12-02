"""
알파시스템 CRM 자동화 API
- Lead Score 자동 계산 (행동 기반 점수)
- 24시간 미응대 자동 알림 (텔레그램)
- 7단계 세일즈 파이프라인 트래킹
"""
import os
import sqlite3
import requests
import json
from datetime import datetime, timedelta
from typing import Dict, List, Optional

# 텔레그램 봇 설정
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = "545308521"  # Tony 개인 챗

# Lead Score 가중치
LEAD_SCORE_WEIGHTS = {
    "trial_requested": 50,      # 체험 신청
    "demo_attended": 30,        # 데모 참여
    "pricing_viewed": 20,       # 가격 페이지 방문
    "referral": 40,             # 지인 추천
    "repeat_inquiry": 25,       # 재문의
    "high_grade": 60,           # 골드/플래티넘 등급
    "quick_response": 15,       # 빠른 응답 (<2시간)
}

# 세일즈 파이프라인 7단계
PIPELINE_STAGES = [
    "1_lead",               # 리드 유입
    "2_contacted",          # 첫 컨택
    "3_qualified",          # 자격 검증 (예산/권한/필요성)
    "4_demo",               # 데모/체험
    "5_proposal",           # 제안서 발송
    "6_negotiation",        # 협상
    "7_closed_won",         # 계약 성사
]


class AlphaCRM:
    def __init__(self, db_path: str = "alpha_crm.db"):
        self.db_path = db_path
        self._init_db()
    
    def _init_db(self):
        """SQLite DB 초기화 (MySQL 대신 로컬 캐시)"""
        conn = sqlite3.connect(self.db_path)
        c = conn.cursor()
        c.execute("""
            CREATE TABLE IF NOT EXISTS crm_leads (
                lead_id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT,
                email TEXT,
                channel TEXT DEFAULT 'web',
                stage TEXT DEFAULT '1_lead',
                score INTEGER DEFAULT 0,
                grade TEXT DEFAULT 'none',
                last_contact TIMESTAMP,
                next_followup TIMESTAMP,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        c.execute("""
            CREATE TABLE IF NOT EXISTS crm_activities (
                activity_id INTEGER PRIMARY KEY AUTOINCREMENT,
                lead_id INTEGER NOT NULL,
                activity_type TEXT NOT NULL,
                activity_detail TEXT,
                score_impact INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (lead_id) REFERENCES crm_leads(lead_id)
            )
        """)
        conn.commit()
        conn.close()
    
    def calculate_lead_score(self, lead_id: int) -> int:
        """리드 점수 자동 계산"""
        conn = sqlite3.connect(self.db_path)
        c = conn.cursor()
        
        # 활동 기반 점수 합산
        c.execute("""
            SELECT SUM(score_impact) FROM crm_activities 
            WHERE lead_id = ?
        """, (lead_id,))
        activity_score = c.fetchone()[0] or 0
        
        # 등급 보너스
        c.execute("SELECT grade FROM crm_leads WHERE lead_id = ?", (lead_id,))
        grade = c.fetchone()[0]
        grade_bonus = LEAD_SCORE_WEIGHTS.get("high_grade", 0) if grade in ["gold", "platinum", "diamond"] else 0
        
        total_score = activity_score + grade_bonus
        
        # 점수 업데이트
        c.execute("UPDATE crm_leads SET score = ?, updated_at = ? WHERE lead_id = ?",
                  (total_score, datetime.now(), lead_id))
        conn.commit()
        conn.close()
        
        return total_score
    
    def add_lead(self, name: str, phone: str, email: str, 
                 channel: str = "web", grade: str = "none") -> int:
        """신규 리드 등록"""
        conn = sqlite3.connect(self.db_path)
        c = conn.cursor()
        c.execute("""
            INSERT INTO crm_leads (name, phone, email, channel, grade)
            VALUES (?, ?, ?, ?, ?)
        """, (name, phone, email, channel, grade))
        lead_id = c.lastrowid
        conn.commit()
        conn.close()
        
        # 텔레그램 알림
        self.send_telegram_alert(
            f"🆕 **신규 리드 등록**\n\n"
            f"**이름**: {name}\n"
            f"**연락처**: {phone}\n"
            f"**경로**: {channel}\n"
            f"**등급**: {grade}\n\n"
            f"24시간 내 첫 컨택 필수!"
        )
        
        return lead_id
    
    def log_activity(self, lead_id: int, activity_type: str, 
                     detail: str = "", score_impact: int = 0):
        """활동 로그 기록 + 점수 반영"""
        conn = sqlite3.connect(self.db_path)
        c = conn.cursor()
        c.execute("""
            INSERT INTO crm_activities (lead_id, activity_type, activity_detail, score_impact)
            VALUES (?, ?, ?, ?)
        """, (lead_id, activity_type, detail, score_impact))
        conn.commit()
        conn.close()
        
        # 점수 재계산
        new_score = self.calculate_lead_score(lead_id)
        
        # 고득점 리드 알림 (80점 이상 → 즉시 대응 필요)
        if new_score >= 80:
            lead = self.get_lead(lead_id)
            self.send_telegram_alert(
                f"🔥 **고득점 리드 발생** (점수: {new_score})\n\n"
                f"**이름**: {lead['name']}\n"
                f"**활동**: {activity_type}\n"
                f"**상세**: {detail}\n\n"
                f"즉시 컨택 권장!"
            )
    
    def get_lead(self, lead_id: int) -> Optional[Dict]:
        """리드 정보 조회"""
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        c = conn.cursor()
        c.execute("SELECT * FROM crm_leads WHERE lead_id = ?", (lead_id,))
        row = c.fetchone()
        conn.close()
        return dict(row) if row else None
    
    def check_overdue_leads(self):
        """24시간 미응대 리드 체크 → 텔레그램 알림"""
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        c = conn.cursor()
        
        # 24시간 이상 컨택 없는 리드 조회
        cutoff = datetime.now() - timedelta(hours=24)
        c.execute("""
            SELECT * FROM crm_leads 
            WHERE stage IN ('1_lead', '2_contacted')
            AND (last_contact IS NULL OR last_contact < ?)
            AND created_at < ?
        """, (cutoff, cutoff))
        
        overdue_leads = c.fetchall()
        conn.close()
        
        if overdue_leads:
            message = f"⚠️ **24시간 미응대 리드 {len(overdue_leads)}건**\n\n"
            for lead in overdue_leads[:5]:  # 최대 5건만 표시
                message += f"• {lead['name']} ({lead['phone']}) - {lead['channel']}\n"
            
            if len(overdue_leads) > 5:
                message += f"\n...외 {len(overdue_leads) - 5}건"
            
            self.send_telegram_alert(message)
        
        return overdue_leads
    
    def send_telegram_alert(self, message: str):
        """텔레그램 알림 전송"""
        try:
            url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
            payload = {
                "chat_id": TELEGRAM_CHAT_ID,
                "text": message,
                "parse_mode": "Markdown"
            }
            response = requests.post(url, json=payload, timeout=5)
            return response.status_code == 200
        except Exception as e:
            print(f"[CRM] 텔레그램 전송 실패: {e}")
            return False
    
    def update_stage(self, lead_id: int, new_stage: str):
        """세일즈 파이프라인 단계 업데이트"""
        if new_stage not in PIPELINE_STAGES:
            raise ValueError(f"Invalid stage: {new_stage}")
        
        conn = sqlite3.connect(self.db_path)
        c = conn.cursor()
        c.execute("""
            UPDATE crm_leads SET stage = ?, updated_at = ?
            WHERE lead_id = ?
        """, (new_stage, datetime.now(), lead_id))
        conn.commit()
        conn.close()
        
        # 단계 변경 알림
        lead = self.get_lead(lead_id)
        stage_name = {
            "1_lead": "리드 유입",
            "2_contacted": "첫 컨택",
            "3_qualified": "자격 검증",
            "4_demo": "데모/체험",
            "5_proposal": "제안서 발송",
            "6_negotiation": "협상",
            "7_closed_won": "✅ 계약 성사",
        }[new_stage]
        
        self.send_telegram_alert(
            f"📊 **파이프라인 업데이트**\n\n"
            f"**고객**: {lead['name']}\n"
            f"**단계**: {stage_name}\n"
            f"**점수**: {lead['score']}"
        )


# ─────────────────────────────────────────────
# REST API 엔드포인트 (Flask 예시)
# ─────────────────────────────────────────────

if __name__ == "__main__":
    from flask import Flask, request, jsonify
    
    app = Flask(__name__)
    crm = AlphaCRM()
    
    @app.route("/api/crm/lead", methods=["POST"])
    def create_lead():
        """신규 리드 등록 API"""
        data = request.json
        lead_id = crm.add_lead(
            name=data["name"],
            phone=data.get("phone", ""),
            email=data.get("email", ""),
            channel=data.get("channel", "web"),
            grade=data.get("grade", "none")
        )
        return jsonify({"ok": True, "lead_id": lead_id})
    
    @app.route("/api/crm/activity", methods=["POST"])
    def log_activity():
        """활동 로그 API"""
        data = request.json
        crm.log_activity(
            lead_id=data["lead_id"],
            activity_type=data["activity_type"],
            detail=data.get("detail", ""),
            score_impact=data.get("score_impact", 0)
        )
        return jsonify({"ok": True})
    
    @app.route("/api/crm/check-overdue", methods=["GET"])
    def check_overdue():
        """미응대 리드 체크 (Cron 호출용)"""
        overdue = crm.check_overdue_leads()
        return jsonify({"ok": True, "count": len(overdue)})
    
    @app.route("/api/crm/stage", methods=["PUT"])
    def update_stage():
        """파이프라인 단계 업데이트"""
        data = request.json
        crm.update_stage(
            lead_id=data["lead_id"],
            new_stage=data["stage"]
        )
        return jsonify({"ok": True})
    
    print("🚀 CRM API 서버 시작: http://localhost:5555")
    app.run(host="0.0.0.0", port=5555)
