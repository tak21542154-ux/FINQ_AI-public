"""
알파시스템 개인 재무관리 시스템
=============================
토니 전용. 입금/지출/자산 완전 관리.

📊 매출 관리:
  서원석 3        → 알파시스템 매출 300만원 등록 + 라이센스 연장
  김철수 30 2개월  → 매출 3000만원 + 2개월 연장
  매출             → 이번 달 매출 요약
  
💰 지출 관리:
  지출 5만 점심     → 개인 지출 기록
  지출 30만 서버비  → 사업 비용 기록
  지출 목록         → 지출 내역 조회
  
🏦 자산 관리:
  잔고 1000만 국민은행  → 계좌 잔고 기록
  자산                → 전체 자산 현황
  
📈 분석:
  손익         → 이번달 매출-지출
  연간 2025    → 연도별 손익계산서
  통계         → 월별 추이
"""
import os
import re
import sqlite3
import logging
from pathlib import Path
from datetime import datetime, date, timedelta
from decimal import Decimal

# .env 로드
env_path = Path(__file__).parent / ".env"
if env_path.exists():
    for line in env_path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())

from dateutil.relativedelta import relativedelta
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import (
    Application, CommandHandler, MessageHandler, CallbackQueryHandler,
    ContextTypes, filters,
)

# 환경변수
BOT_TOKEN = os.environ["PAYMENT_BOT_TOKEN"]
TONY_CHAT_ID = int(os.environ.get("TONY_CHAT_ID", "545308521"))

# 카페24 PHP API
CAFE24_API_URL = os.environ.get("CAFE24_API_URL", "https://xn--ai-ro2im86dohhp4oltbovl.com/adm/alpha_license_api.php")
# ★보안감사(2026-11-15)★ 종전 기본값은 **소스에 박힌 실제 키**였다.
# 이제 환경변수 필수 — 없으면 아래에서 즉시 실패한다.
CAFE24_API_KEY = os.environ.get("CAFE24_API_KEY", "").strip()
if not CAFE24_API_KEY:
    raise SystemExit("CAFE24_API_KEY 환경변수가 필요합니다 - 저장소에 키를 커밋하지 않습니다.")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger(__name__)

# ─── SQLite 확장 DB 초기화 ───────────────────────────────────────────────────

DB_PATH = os.environ.get("DB_PATH", "payment.db")

def init_db():
    """확장된 재무관리 DB 스키마"""
    conn = sqlite3.connect(DB_PATH)
    
    # 기존 payments 테이블 (알파시스템 매출)
    conn.execute("""CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        amount REAL NOT NULL,
        months INTEGER NOT NULL DEFAULT 1,
        payment_date DATE NOT NULL,
        expire_date DATE,
        prev_expire DATE,
        lic_id INTEGER DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        cancelled INTEGER DEFAULT 0,
        memo TEXT
    )""")
    
    # 지출 관리 테이블
    conn.execute("""CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        expense_date DATE NOT NULL,
        type TEXT DEFAULT 'personal',  -- personal/business
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        cancelled INTEGER DEFAULT 0,
        memo TEXT
    )""")
    
    # 자산 관리 테이블
    conn.execute("""CREATE TABLE IF NOT EXISTS assets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_name TEXT NOT NULL,
        bank TEXT NOT NULL,
        balance REAL NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        asset_type TEXT DEFAULT 'cash'  -- cash/stock/crypto/real_estate
    )""")
    
    # 예산 관리 테이블
    conn.execute("""CREATE TABLE IF NOT EXISTS budgets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category TEXT NOT NULL,
        monthly_limit REAL NOT NULL,
        year INTEGER NOT NULL,
        month INTEGER NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )""")
    
    # 기존 DB 호환성 (lic_id 컬럼 추가)
    try:
        conn.execute("ALTER TABLE payments ADD COLUMN lic_id INTEGER DEFAULT 0")
    except:
        pass
        
    conn.commit()
    conn.close()

# ─── 카페24 API 연동 (기존 유지) ─────────────────────────────────────────

import httpx

def find_cafe24_member(name: str) -> list[dict]:
    """카페24 PHP API로 회원 검색"""
    try:
        r = httpx.get(
            CAFE24_API_URL,
            params={"action": "search", "name": name},
            headers={"X-API-KEY": CAFE24_API_KEY},
            timeout=10,
        )
        data = r.json()
        return data.get("results", [])
    except Exception as e:
        log.error(f"카페24 검색 실패: {e}")
        return []

def extend_cafe24_license(lic_id: int, months: int = 1) -> tuple[str, str] | None:
    """카페24 PHP API로 만료일 연장"""
    try:
        r = httpx.post(
            CAFE24_API_URL,
            data={"action": "extend", "lic_id": lic_id, "months": months},
            headers={"X-API-KEY": CAFE24_API_KEY},
            timeout=10,
        )
        data = r.json()
        if data.get("ok"):
            return (data["prev_expire"], data["new_expire"])
        log.error(f"카페24 연장 실패: {data}")
        return None
    except Exception as e:
        log.error(f"카페24 연장 실패: {e}")
        return None

# ─── 새로운 재무관리 함수들 ──────────────────────────────────────────────

def add_expense(category: str, description: str, amount: float, expense_date: date = None, expense_type: str = "personal") -> int:
    """지출 추가"""
    if not expense_date:
        expense_date = date.today()
    
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.execute("""
        INSERT INTO expenses (category, description, amount, expense_date, type)
        VALUES (?, ?, ?, ?, ?)
    """, (category, description, amount, expense_date, expense_type))
    expense_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return expense_id

def get_monthly_expenses(year: int, month: int) -> list[dict]:
    """월별 지출 조회"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.execute("""
        SELECT category, description, amount, expense_date, type
        FROM expenses 
        WHERE cancelled = 0 
        AND strftime('%Y', expense_date) = ? 
        AND strftime('%m', expense_date) = ?
        ORDER BY expense_date DESC
    """, (str(year), f"{month:02d}"))
    
    rows = cursor.fetchall()
    conn.close()
    
    return [
        {
            "category": row[0],
            "description": row[1],
            "amount": row[2],
            "date": row[3],
            "type": row[4]
        }
        for row in rows
    ]

def update_asset_balance(account_name: str, bank: str, balance: float) -> None:
    """계좌 잔고 업데이트 (upsert)"""
    conn = sqlite3.connect(DB_PATH)
    
    # 기존 계좌 확인
    cursor = conn.execute("""
        SELECT id FROM assets WHERE account_name = ? AND bank = ?
    """, (account_name, bank))
    
    existing = cursor.fetchone()
    
    if existing:
        # 업데이트
        conn.execute("""
            UPDATE assets SET balance = ?, updated_at = CURRENT_TIMESTAMP 
            WHERE id = ?
        """, (balance, existing[0]))
    else:
        # 신규 추가
        conn.execute("""
            INSERT INTO assets (account_name, bank, balance) 
            VALUES (?, ?, ?)
        """, (account_name, bank, balance))
    
    conn.commit()
    conn.close()

def get_total_assets() -> dict:
    """전체 자산 현황"""
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.execute("""
        SELECT bank, account_name, balance, updated_at
        FROM assets
        ORDER BY bank, account_name
    """)
    
    assets = cursor.fetchall()
    conn.close()
    
    total = sum(asset[2] for asset in assets)
    
    return {
        "assets": [
            {
                "bank": asset[0],
                "account": asset[1], 
                "balance": asset[2],
                "updated": asset[3]
            }
            for asset in assets
        ],
        "total": total
    }

def get_monthly_profit_loss(year: int, month: int) -> dict:
    """월별 손익 계산"""
    conn = sqlite3.connect(DB_PATH)
    
    # 매출 (payments 테이블)
    cursor = conn.execute("""
        SELECT COALESCE(SUM(amount * 10), 0) as revenue
        FROM payments 
        WHERE cancelled = 0 
        AND strftime('%Y', payment_date) = ? 
        AND strftime('%m', payment_date) = ?
    """, (str(year), f"{month:02d}"))
    revenue = cursor.fetchone()[0]
    
    # 지출 (expenses 테이블)
    cursor = conn.execute("""
        SELECT COALESCE(SUM(amount), 0) as expense
        FROM expenses 
        WHERE cancelled = 0 
        AND strftime('%Y', expense_date) = ? 
        AND strftime('%m', expense_date) = ?
    """, (str(year), f"{month:02d}"))
    expense = cursor.fetchone()[0]
    
    conn.close()
    
    return {
        "revenue": revenue,
        "expense": expense,
        "profit": revenue - expense,
        "margin": (revenue - expense) / revenue * 100 if revenue > 0 else 0
    }

# ─── 파싱 확장 ──────────────────────────────────────────────────────────

def parse_expense(text: str) -> dict | None:
    """
    '지출 5만 점심' → {amount: 5, description: 점심, category: 식비}
    '지출 30만 서버비' → {amount: 30, description: 서버비, category: 사업비}
    """
    if not text.startswith("지출"):
        return None
    
    # "지출 5만 점심" 형태 파싱
    match = re.match(r"지출\s+(\d+(?:\.\d+)?)\s*만?\s*(.+)", text.strip())
    if not match:
        return None
    
    amount = float(match.group(1))
    description = match.group(2).strip()
    
    # 카테고리 자동 분류
    category = "기타"
    if any(word in description for word in ["점심", "저녁", "식사", "커피", "음료"]):
        category = "식비"
    elif any(word in description for word in ["서버", "AWS", "호스팅", "도메인"]):
        category = "사업비"
    elif any(word in description for word in ["택시", "지하철", "버스", "기름"]):
        category = "교통비"
    elif any(word in description for word in ["병원", "약국", "의료"]):
        category = "의료비"
    
    return {
        "amount": amount * 10000,  # 만원 단위를 원 단위로
        "description": description,
        "category": category
    }

def parse_asset_update(text: str) -> dict | None:
    """
    '잔고 1000만 국민은행' → {balance: 10000000, bank: 국민은행, account: 주계좌}
    """
    if not text.startswith("잔고"):
        return None
    
    match = re.match(r"잔고\s+(\d+(?:\.\d+)?)\s*만?\s*(.+)", text.strip())
    if not match:
        return None
    
    balance = float(match.group(1)) * 10000  # 만원 → 원
    bank_info = match.group(2).strip()
    
    return {
        "balance": balance,
        "bank": bank_info,
        "account": "주계좌"  # 기본값, 추후 확장 가능
    }

# ─── 기존 결제 파싱 (유지) ──────────────────────────────────────────────

MONTH_PATTERN = re.compile(r"(\d+)\s*개월")

def parse_payment(text: str) -> dict | None:
    """기존 결제 파싱 로직 유지"""
    text = text.strip()
    if not text:
        return None

    # 날짜 지정 처리 생략... (기존 로직 유지)
    
    # 간단한 "이름 금액" 파싱
    parts = text.split()
    if len(parts) < 2:
        return None
    
    name = parts[0]
    try:
        amount = float(parts[1])
    except ValueError:
        return None
    
    months = 1
    if len(parts) > 2:
        month_match = MONTH_PATTERN.search(" ".join(parts[2:]))
        if month_match:
            months = int(month_match.group(1))
    
    return {
        "name": name,
        "amount": amount,
        "months": months
    }

# ─── 메시지 핸들러 확장 ──────────────────────────────────────────────────

async def handle_message(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """확장된 메시지 핸들러"""
    incoming_chat_id = update.effective_chat.id
    incoming_user = update.effective_user.username or update.effective_user.first_name or "unknown"

    # 모든 수신 chat_id 로그 (디버그)
    log.info(f"[message] from chat_id={incoming_chat_id} user=@{incoming_user} text={update.message.text[:80]!r}")

    if incoming_chat_id != TONY_CHAT_ID:
        # 미등록 사용자 — 본인 chat_id 알려주고 등록 안내
        await update.message.reply_text(
            f"🔒 미등록 사용자입니다.\n\n"
            f"본인 Chat ID: <code>{incoming_chat_id}</code>\n"
            f"username: @{incoming_user}\n\n"
            f"등록하려면 알파시스템 관리자에게 위 Chat ID 를 알려주거나,\n"
            f"<code>.env</code> 의 <code>TONY_CHAT_ID</code> 를 이 값으로 교체해주세요.",
            parse_mode="HTML",
        )
        return

    text = update.message.text.strip()
    
    # 매출 조회 (우선순위 높임)
    if text in ["매출", "수입", "revenue"]:
        today = date.today()
        conn = sqlite3.connect(DB_PATH)
        
        # 이번달 매출
        cursor = conn.execute("""
            SELECT COUNT(*) as count, COALESCE(SUM(amount), 0) as total
            FROM payments 
            WHERE cancelled = 0 
            AND strftime('%Y', payment_date) = ? 
            AND strftime('%m', payment_date) = ?
        """, (str(today.year), f"{today.month:02d}"))
        
        current_month = cursor.fetchone()
        
        # 최근 5건
        cursor = conn.execute("""
            SELECT name, amount, payment_date
            FROM payments 
            WHERE cancelled = 0 
            AND strftime('%Y', payment_date) = ? 
            AND strftime('%m', payment_date) = ?
            ORDER BY payment_date DESC, created_at DESC
            LIMIT 5
        """, (str(today.year), f"{today.month:02d}"))
        
        recent_payments = cursor.fetchall()
        conn.close()
        
        msg = f"📊 {today.month}월 매출 현황\n\n"
        msg += f"💰 총 매출: {current_month[1]:,.0f}만원\n"
        msg += f"📈 건수: {current_month[0]}건\n\n"
        
        if recent_payments:
            msg += "📋 최근 입금 내역:\n"
            for name, amount, pay_date in recent_payments:
                msg += f"• {name}: {amount:,.1f}만원 ({pay_date})\n"
        
        await update.message.reply_text(msg)
        return
    
    # 통계 조회
    elif text in ["통계", "stats"]:
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.execute("""
            SELECT strftime('%Y-%m', payment_date) as month,
                   COUNT(*) as count,
                   SUM(amount) as total
            FROM payments
            WHERE cancelled = 0
            GROUP BY month
            ORDER BY month DESC
            LIMIT 6
        """)

        monthly_stats = cursor.fetchall()
        # 누적 + 평균
        cur2 = conn.execute("SELECT COUNT(*), SUM(amount), AVG(amount) FROM payments WHERE cancelled=0")
        cnt_all, total_all, avg_all = cur2.fetchone()
        conn.close()

        msg = "📈 <b>월별 매출 통계</b>\n━━━━━━━━━━━━━━━━━━━━\n"
        for month, count, total in monthly_stats:
            bar = "▓" * min(int((total or 0) / 50), 20)
            msg += f"📅 <b>{month}</b>: {count}건, {total:,.1f}만원\n   <code>{bar}</code>\n"
        msg += f"\n━━━━━━━━━━━━━━━━━━━━\n"
        msg += f"💎 누적: <b>{cnt_all}</b>건 / <b>{total_all:,.1f}</b>만원\n"
        msg += f"📊 건당 평균: <b>{avg_all:,.1f}</b>만원"

        await update.message.reply_text(msg, parse_mode="HTML")
        return

    # 백업
    elif text in ["백업", "backup"]:
        import shutil
        from datetime import datetime as _dt
        ts = _dt.now().strftime("%Y%m%d_%H%M%S")
        backup_path = f"{DB_PATH}.bak.{ts}"
        try:
            shutil.copy2(DB_PATH, backup_path)
            await update.message.reply_text(
                f"💾 DB 백업 완료\n파일: <code>{backup_path}</code>",
                parse_mode="HTML",
            )
        except Exception as e:
            await update.message.reply_text(f"❌ 백업 실패: {e}")
        return

    # 도움말
    elif text in ["도움말", "help", "/help", "?"]:
        await update.message.reply_text(
            "📚 <b>가계부봇 명령어</b>\n"
            "━━━━━━━━━━━━━━━━━━━━\n"
            "<b>매출 등록</b>\n"
            "• <code>이름 금액</code> 예: <code>서원석 3</code> = 300만원/1개월\n"
            "• <code>이름 금액 N개월</code> 예: <code>서원석 6 2개월</code>\n\n"
            "<b>지출 등록</b>\n"
            "• <code>지출 5만 점심</code>\n\n"
            "<b>자산 등록</b>\n"
            "• <code>잔고 1000만 국민은행</code>\n\n"
            "<b>조회</b>\n"
            "• <code>매출</code> — 이번 달 매출 요약\n"
            "• <code>통계</code> — 월별 추이 + 누적\n"
            "• <code>목록</code> — 이번 달 등록 목록\n"
            "• <code>손익</code> — 수입-지출\n"
            "• <code>자산</code> — 자산 현황\n\n"
            "<b>관리</b>\n"
            "• <code>백업</code> — DB 백업\n"
            "• <code>취소 이름</code> — 최근 등록 취소\n"
            "• <code>검색 이름</code> — 결제 이력",
            parse_mode="HTML",
        )
        return
    
    # 목록 조회
    elif text in ["목록", "list"]:
        today = date.today()
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.execute("""
            SELECT name, amount, payment_date
            FROM payments 
            WHERE cancelled = 0 
            AND strftime('%Y', payment_date) = ? 
            AND strftime('%m', payment_date) = ?
            ORDER BY payment_date DESC, created_at DESC
        """, (str(today.year), f"{today.month:02d}"))
        
        all_payments = cursor.fetchall()
        conn.close()
        
        if not all_payments:
            await update.message.reply_text("이번 달 입금 내역이 없습니다.")
            return
            
        msg = f"📋 {today.month}월 전체 입금 내역\n\n"
        total = 0
        
        for name, amount, pay_date in all_payments:
            msg += f"• {name}: {amount:,.1f}만원 ({pay_date})\n"
            total += amount
        
        msg += f"\n💰 총합: {total:,.1f}만원 ({len(all_payments)}건)"
        
        if len(msg) > 4000:  # 텔레그램 메시지 길이 제한
            msg = msg[:4000] + "\n..." 
        
        await update.message.reply_text(msg)
        return

    # 지출 처리
    if text.startswith("지출"):
        expense_data = parse_expense(text)
        if expense_data:
            expense_id = add_expense(
                category=expense_data["category"],
                description=expense_data["description"],
                amount=expense_data["amount"]
            )
            await update.message.reply_text(
                f"✅ 지출 등록완료\n"
                f"💰 {expense_data['amount']:,}원\n"
                f"📝 {expense_data['description']}\n"
                f"🏷️ {expense_data['category']}"
            )
            return
    
    # 잔고 업데이트
    elif text.startswith("잔고"):
        asset_data = parse_asset_update(text)
        if asset_data:
            update_asset_balance(
                account_name=asset_data["account"],
                bank=asset_data["bank"],
                balance=asset_data["balance"]
            )
            await update.message.reply_text(
                f"🏦 계좌 잔고 업데이트\n"
                f"💰 {asset_data['balance']:,}원\n"
                f"🏛️ {asset_data['bank']}"
            )
            return
    
    # 손익 조회
    elif text in ["손익"]:
        today = date.today()
        pnl = get_monthly_profit_loss(today.year, today.month)
        await update.message.reply_text(
            f"📊 {today.month}월 손익현황\n\n"
            f"💰 매출: {pnl['revenue']:,.0f}원\n"
            f"💸 지출: {pnl['expense']:,.0f}원\n"
            f"📈 순이익: {pnl['profit']:,.0f}원\n"
            f"📊 이익률: {pnl['margin']:.1f}%"
        )
        return
    
    # 자산 현황
    elif text in ["자산"]:
        assets = get_total_assets()
        msg = "🏦 자산 현황\n\n"
        
        for asset in assets["assets"]:
            msg += f"🏛️ {asset['bank']}: {asset['balance']:,.0f}원\n"
        
        msg += f"\n💰 총 자산: {assets['total']:,.0f}원"
        await update.message.reply_text(msg)
        return
    
    # 지출 목록
    elif text.startswith("지출"):
        if "목록" in text:
            today = date.today()
            expenses = get_monthly_expenses(today.year, today.month)
            
            if not expenses:
                await update.message.reply_text("이번 달 지출 내역이 없습니다.")
                return
            
            msg = f"💸 {today.month}월 지출 내역\n\n"
            total = 0
            
            for exp in expenses[:10]:  # 최근 10개만
                msg += f"• {exp['description']}: {exp['amount']:,.0f}원 ({exp['category']})\n"
                total += exp['amount']
            
            if len(expenses) > 10:
                msg += f"... 외 {len(expenses)-10}건\n"
            
            msg += f"\n💰 총 지출: {total:,.0f}원"
            await update.message.reply_text(msg)
            return
    
    # 기존 결제 처리 (알파시스템 매출)
    else:
        payment_data = parse_payment(text)
        if payment_data:
            # 기존 입금확인 로직 실행
            await process_payment(update, payment_data)
            return
    
    # 인식되지 않은 명령
    await update.message.reply_text(
        "❓ 명령을 인식할 수 없습니다.\n\n"
        "📊 매출: '서원석 3', '김철수 30 2개월'\n"
        "💰 지출: '지출 5만 점심', '지출 30만 서버비'\n"
        "🏦 자산: '잔고 1000만 국민은행', '자산'\n"
        "📈 분석: '손익', '지출 목록'"
    )

async def process_payment(update: Update, payment_data: dict):
    """결제 처리 — alpha-backend 자동 연동 (회원 자동 생성 + 라이센스 N개월 연장).

    2026-05-10: cafe24 회원 검색 우선 → 미등록이면 alpha-backend 에 자동 등록.
    """
    name = payment_data["name"]
    amount = payment_data["amount"]
    months = payment_data["months"]

    # 카페24 회원 검색 (있으면 라이센스 연장 + payment.db 기록)
    members = find_cafe24_member(name)
    if members:
        if len(members) > 1:
            keyboard = []
            for member in members[:5]:
                keyboard.append([
                    InlineKeyboardButton(
                        f"{member['name']} (ID:{member['id']})",
                        callback_data=f"select_member:{member['id']}:{amount}:{months}"
                    )
                ])
            await update.message.reply_text(
                f"👥 '{name}' 검색결과 ({len(members)}명) — 선택:",
                reply_markup=InlineKeyboardMarkup(keyboard)
            )
            return
        await finalize_payment(update, members[0], amount, months)
        return

    # cafe24 미등록 → alpha-backend 에 자동 등록 + 라이센스 연장
    backend_ok = await register_to_alpha_backend(update, name, amount, months)
    if backend_ok:
        return  # 백엔드에서 처리됨

    # 백엔드도 실패 → 로컬 payment.db 만 기록 (fallback)
    keyboard = [[
        InlineKeyboardButton("✅ 입금만 기록", callback_data=f"local_payment:{name}:{amount}:{months}"),
        InlineKeyboardButton("❌ 취소", callback_data="cancel"),
    ]]
    await update.message.reply_text(
        f"⚠️ '{name}' Cafe24 미등록 + 백엔드 미연결\n\n"
        f"입금만 기록할까요?\n"
        f"• 금액: {amount}만원 / {months}개월\n",
        reply_markup=InlineKeyboardMarkup(keyboard),
    )
    return


# ─── alpha-backend 자동 연동 ────────────────────────────────────────────────

async def register_to_alpha_backend(update: Update, name: str, amount: float, months: int) -> bool:
    """alpha-backend /api/admin/payment/register 호출 — 회원 자동 생성 + 라이센스 연장.

    실패 시 False 반환 (호출부에서 fallback).
    """
    BACKEND = os.environ.get("ALPHA_BACKEND_URL", "http://127.0.0.1:8000")
    ADMIN_ID = os.environ.get("ALPHA_ADMIN_ID", "admin")
    ADMIN_PW = os.environ.get("ALPHA_ADMIN_PW", "admin1234!")

    try:
        # 1) admin 토큰 발급
        login_r = httpx.post(
            f"{BACKEND}/api/auth/login",
            json={"username": ADMIN_ID, "password": ADMIN_PW},
            timeout=8,
        )
        if login_r.status_code != 200:
            log.warning(f"[backend] login fail {login_r.status_code}")
            return False
        token = login_r.json().get("access_token")
        if not token:
            return False

        # 2) 결제 등록
        r = httpx.post(
            f"{BACKEND}/api/admin/payment/register",
            headers={"Authorization": f"Bearer {token}"},
            json={"name": name, "amount": amount, "months": months, "source": "payment_bot"},
            timeout=10,
        )
        if r.status_code != 200:
            log.warning(f"[backend] register fail {r.status_code}: {r.text[:200]}")
            return False
        data = r.json()

        # 3) 로컬 payment.db 에도 기록 (이중 기록)
        try:
            conn = sqlite3.connect(DB_PATH)
            conn.execute(
                "INSERT INTO payments (name, amount, months, payment_date, lic_id) VALUES (?, ?, ?, ?, ?)",
                (name, amount, months, date.today(), data.get("license_id", 0)),
            )
            conn.commit()
            cur = conn.execute("SELECT COUNT(*), SUM(amount) FROM payments WHERE cancelled=0")
            cnt, total = cur.fetchone()
            conn.close()
        except Exception as e:
            log.warning(f"[local-db] {e}")
            cnt, total = 0, 0

        # 4) 사용자에게 결과 알림
        new_user = "🆕 신규 회원" if data.get("new_user_created") else "🔄 기존 회원"
        new_end = data.get("new_end_date", "")[:10]
        # ★등급을 모르는 결제는 그 사실을 여기서 말한다 (조각 drv-ungrdopnote1)★
        #   이 봇은 `grade` 를 안 보낸다 — 월요금(5만원)은 금액으로 등급을 짚을 수 없어
        #   백엔드가 `type="paid"` 로 적고, 그 회원은 체험판 한도(종목당 50만원)로
        #   주문이 막힌다. 종전에는 이 답장이 초록 「완료」만 말해서 ★운영자도 고객도
        #   모른 채★ 지나갔고, 고객이 주문을 내 막힌 뒤 전화해야 드러났다.
        #   문장은 백엔드가 짓는다(`order_validator.unknown_grade_admin_note`) —
        #   여기서 새로 짓지 않는다. 안 주면(낡은 백엔드) 종전 답장 그대로다.
        warn = (data.get("ungraded_note") or "").strip()
        await update.message.reply_text(
            f"✅ <b>{name}</b> 결제 등록 완료\n"
            f"━━━━━━━━━━━━━━━━━━━━\n"
            f"{new_user}: {data.get('username', '')}\n"
            f"📅 <b>{months}개월 연장</b> → {new_end}\n"
            f"💰 {amount}만원\n"
            f"🔑 라이센스: <code>{data.get('license_key', '')}</code>\n"
            f"━━━━━━━━━━━━━━━━━━━━\n"
            + (f"{warn}\n" + "━━━━━━━━━━━━━━━━━━━━\n" if warn else "") +
            f"📊 누적: {cnt}건 / {total or 0:,.1f}만원\n"
            f"💡 회원관리 어드민에서 확인 가능",
            parse_mode="HTML",
        )
        return True
    except Exception as e:
        log.error(f"[backend] register error: {e}")
        return False
    
    if len(members) > 1:
        # 여러 회원 선택 UI (기존 로직)
        keyboard = []
        for member in members[:5]:
            keyboard.append([
                InlineKeyboardButton(
                    f"{member['name']} (ID:{member['id']})",
                    callback_data=f"select_member:{member['id']}:{amount}:{months}"
                )
            ])
        
        reply_markup = InlineKeyboardMarkup(keyboard)
        await update.message.reply_text(
            f"👥 '{name}' 검색결과 ({len(members)}명):\n"
            "아래에서 선택하세요:",
            reply_markup=reply_markup
        )
        return
    
    # 단일 회원 바로 처리
    member = members[0]
    await finalize_payment(update, member, amount, months)

async def finalize_payment(update: Update, member: dict, amount: float, months: int):
    """결제 최종 처리"""
    # 카페24 라이센스 연장
    result = extend_cafe24_license(member["id"], months)
    if not result:
        await update.message.reply_text("❌ 라이센스 연장 실패")
        return
    
    prev_expire, new_expire = result
    
    # 로컬 DB에 기록
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""
        INSERT INTO payments (name, amount, months, payment_date, expire_date, prev_expire, lic_id)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (member["name"], amount, months, date.today(), new_expire, prev_expire, member["id"]))
    conn.commit()
    conn.close()
    
    await update.message.reply_text(
        f"✅ 입금 처리 완료\n\n"
        f"👤 {member['name']}\n"
        f"💰 {amount * 10}만원 ({months}개월)\n"
        f"📅 만료일: {prev_expire} → {new_expire}"
    )

# ─── 앱 실행 ───────────────────────────────────────────────────────────

async def start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    incoming_chat_id = update.effective_chat.id
    incoming_user = update.effective_user.username or update.effective_user.first_name or "unknown"
    log.info(f"[/start] chat_id={incoming_chat_id} user=@{incoming_user}")

    if incoming_chat_id != TONY_CHAT_ID:
        await update.message.reply_text(
            f"👋 가계부봇 / 알파시스템 입금확인봇\n\n"
            f"본인 Chat ID: <code>{incoming_chat_id}</code>\n"
            f"username: @{incoming_user}\n\n"
            f"이 봇은 등록된 사용자만 사용 가능합니다.\n"
            f"위 Chat ID 를 관리자에게 전달해 등록 후 이용해주세요.",
            parse_mode="HTML",
        )
        return

    await update.message.reply_text(
        "🤖 알파시스템 재무관리 봇 시작!\n\n"
        "📊 매출: '서원석 3' (300만원)\n"
        "💰 지출: '지출 5만 점심'\n"
        "🏦 자산: '잔고 1000만 국민은행'\n"
        "📈 분석: '손익', '자산', '지출 목록'"
    )

async def callback_handler(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """콜백 쿼리 처리 (기존 로직)"""
    query = update.callback_query
    await query.answer()
    
    if query.data.startswith("select_member:"):
        parts = query.data.split(":")
        member_id = int(parts[1])
        amount = float(parts[2])
        months = int(parts[3])
        
        # 카페24에서 멤버 정보 재조회
        members = find_cafe24_member("")  # 전체 검색 후 ID 매칭
        member = next((m for m in members if m["id"] == member_id), None)
        
        if member:
            await finalize_payment(update, member, amount, months)
        else:
            await query.edit_message_text("❌ 회원 정보를 찾을 수 없습니다.")

    elif query.data.startswith("local_payment:"):
        # Cafe24 미등록 → 로컬 DB 에만 입금 기록
        parts = query.data.split(":")
        name = parts[1]
        amount = float(parts[2])
        months = int(parts[3])
        try:
            conn = sqlite3.connect(DB_PATH)
            conn.execute(
                "INSERT INTO payments (name, amount, months, payment_date, lic_id) VALUES (?, ?, ?, ?, 0)",
                (name, amount, months, date.today()),
            )
            conn.commit()
            # 매출 합계
            cur = conn.execute("SELECT COUNT(*), SUM(amount) FROM payments WHERE cancelled=0")
            cnt, total = cur.fetchone()
            conn.close()
            await query.edit_message_text(
                f"✅ <b>{name}</b> {amount}만원 / {months}개월 기록\n"
                f"━━━━━━━━━━━━━━━━━━━━\n"
                f"누적: {cnt}건 / {total:,.1f}만원\n"
                f"※ Cafe24 미등록자 — 라이센스 연장 안 됨",
                parse_mode="HTML",
            )
        except Exception as e:
            await query.edit_message_text(f"❌ 기록 실패: {e}")

    elif query.data == "cancel":
        await query.edit_message_text("취소됨")

def main():
    init_db()
    log.info("🤖 개인 재무관리 봇 시작")
    
    app = Application.builder().token(BOT_TOKEN).build()
    
    app.add_handler(CommandHandler("start", start))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_message))
    app.add_handler(CallbackQueryHandler(callback_handler))
    
    app.run_polling()

if __name__ == "__main__":
    main()