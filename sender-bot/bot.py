"""
알파발송봇 — 발신 전용 텔레그램 봇
===================================
3채널 통합 발송: SMS(Tasker/MacroDroid) + 톡톡 + 텔레그램

명령어:
  문자 전체 "내용"        → SMS 전체 발송 (300건/일)
  문자 홍길동 "내용"      → SMS 개별 발송
  톡톡 전체 "내용"        → 네이버 톡톡 전체 발송
  텔레그램 전체 "내용"    → 텔레그램 전체 발송 (TODO)
  발송현황               → 오늘 발송 현황
  중지                   → 진행 중인 발송 중지
"""
import os
import re
import json
import sqlite3
import logging
import asyncio
import httpx
from datetime import datetime, date
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import (
    Application, CommandHandler, MessageHandler, CallbackQueryHandler,
    ContextTypes, filters,
)

# 환경변수
BOT_TOKEN = os.environ["SENDER_BOT_TOKEN"]  # 값은 환경/시크릿에서만 — 저장소에 실토큰 금지
TONY_CHAT_ID = int(os.environ.get("TONY_CHAT_ID", "545308521"))

# 네이버 톡톡 API
NAVER_TALK_AUTH = os.environ.get("NAVER_TALK_AUTH", "I9KFQlihTrCPtUVwRqTG")
NAVER_TALK_PROFILE = os.environ.get("NAVER_TALK_PROFILE", "w4p219")

# 카페24 API
CAFE24_API_URL = os.environ.get("CAFE24_API_URL", "https://xn--ai-ro2im86dohhp4oltbovl.com/adm/alpha_license_api.php")
# ★보안감사(2026-11-15)★ 종전 기본값은 **소스에 박힌 실제 키**였다.
# 이제 환경변수 필수 — 없으면 아래에서 즉시 실패한다.
CAFE24_API_KEY = os.environ.get("CAFE24_API_KEY", "").strip()
if not CAFE24_API_KEY:
    raise SystemExit("CAFE24_API_KEY 환경변수가 필요합니다 - 저장소에 키를 커밋하지 않습니다.")

# 백엔드 (Render). 기준값: INTEGRATION_CONFIG.md
RAILWAY_API = os.environ.get("RAILWAY_API", "https://alpha-system-backend.onrender.com")

# SMS 하루 제한
DAILY_SMS_LIMIT = 300
SMS_DELAY_SECONDS = 10  # 메시지 간 딜레이 (스팸 방지)

# MacroDroid용 발송봇 자체 채팅 ID (MacroDroid가 이 봇의 알림을 감지)
# 발송봇이 자기 자신에게 "SMS:번호:내용" 형태로 메시지를 보냄
# → MacroDroid가 알림 감지 → SMS 발송

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger(__name__)

DB_PATH = os.environ.get("SENDER_DB_PATH", "sender.db")

# 발송 중지 플래그
stop_flag = False

# ─── DB ──────────────────────────────────────────────────────────────

def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""CREATE TABLE IF NOT EXISTS sms_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        phone TEXT,
        message TEXT,
        channel TEXT DEFAULT 'sms',
        status TEXT DEFAULT 'sent',
        sent_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        sent_date DATE
    )""")
    conn.execute("""CREATE TABLE IF NOT EXISTS daily_count (
        date DATE PRIMARY KEY,
        sms_count INTEGER DEFAULT 0,
        talk_count INTEGER DEFAULT 0,
        telegram_count INTEGER DEFAULT 0
    )""")
    conn.commit()
    conn.close()

def get_today_sms_count() -> int:
    conn = sqlite3.connect(DB_PATH)
    row = conn.execute("SELECT sms_count FROM daily_count WHERE date = ?", (date.today().isoformat(),)).fetchone()
    conn.close()
    return row[0] if row else 0

def increment_sms_count(n: int = 1):
    conn = sqlite3.connect(DB_PATH)
    today = date.today().isoformat()
    conn.execute(
        "INSERT INTO daily_count (date, sms_count) VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET sms_count = sms_count + ?",
        (today, n, n)
    )
    conn.commit()
    conn.close()

def log_send(name, phone, message, channel, status="sent"):
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        "INSERT INTO sms_log (name, phone, message, channel, status, sent_date) VALUES (?,?,?,?,?,?)",
        (name, phone, message, channel, status, date.today().isoformat())
    )
    conn.commit()
    conn.close()

# ─── 고객 데이터 ────────────────────────────────────────────────────

def load_customers() -> list[dict]:
    path = os.environ.get("CUSTOMERS_PATH", 
        "/home/kai4989/.openclaw/workspace/alpha_system/data/alpha_customers_from_google.json")
    try:
        with open(path) as f:
            return json.load(f)
    except:
        return []

def normalize_phone(phone: str) -> str:
    digits = re.sub(r'[^0-9]', '', phone)
    if digits.startswith('82'):
        digits = '0' + digits[2:]
    return digits

def find_customer(name: str, customers: list) -> list[dict]:
    exact = [c for c in customers if c.get('name') == name]
    if exact: return exact
    return [c for c in customers if name in c.get('name', '')][:5]

# ─── SMS 발송 (MacroDroid 트리거) ────────────────────────────────────

async def send_sms_via_macrodroid(bot, phone: str, name: str, message: str):
    """
    MacroDroid 트리거용 메시지 발송.
    봇이 토니에게 특수 형식 메시지를 보냄 → MacroDroid가 감지 → SMS 발송
    
    형식: SMS:010xxxxxxxx:메시지내용
    """
    # 이름 치환
    personalized = message.replace("{이름}", name) if name else message
    
    trigger_msg = f"SMS|{phone}|{personalized}"
    await bot.send_message(chat_id=TONY_CHAT_ID, text=trigger_msg)
    log_send(name, phone, personalized, "sms")
    increment_sms_count()

# ─── 네이버 톡톡 발송 ───────────────────────────────────────────────

async def send_navertalk(user_id: str, text: str) -> bool:
    """네이버 톡톡 메시지 발송"""
    try:
        async with httpx.AsyncClient() as client:
            r = await client.post(
                "https://gw.talk.naver.com/chatbot/v1/event",
                headers={
                    "Content-Type": "application/json;charset=UTF-8",
                    "Authorization": NAVER_TALK_AUTH,
                },
                json={
                    "event": "send",
                    "user": user_id,
                    "textContent": {"text": text},
                },
                timeout=10,
            )
            return r.status_code == 200
    except Exception as e:
        log.error(f"톡톡 발송 실패: {e}")
        return False

async def send_navertalk_broadcast(text: str) -> dict:
    """Railway 백엔드를 통한 톡톡 전체 발송"""
    try:
        async with httpx.AsyncClient() as client:
            r = await client.post(
                f"{RAILWAY_API}/api/cs/broadcast",
                json={"message": text, "channel": "navertalk"},
                timeout=30,
            )
            return r.json()
    except Exception as e:
        log.error(f"톡톡 브로드캐스트 실패: {e}")
        return {"error": str(e)}

# ─── 핸들러 ──────────────────────────────────────────────────────────

def is_tony(update: Update) -> bool:
    return update.effective_chat.id == TONY_CHAT_ID

async def start(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if not is_tony(update): return
    await update.message.reply_text(
        "📨 알파발송봇\n\n"
        "• 문자 전체 \"내용\" → SMS 전체 발송\n"
        "• 문자 홍길동 \"내용\" → SMS 개별\n"
        "• 톡톡 전체 \"내용\" → 톡톡 전체\n"
        "• 발송현황 → 오늘 현황\n"
        "• 중지 → 발송 중지\n\n"
        "💡 {이름}을 넣으면 고객별 이름 자동 치환"
    )

async def handle_message(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if not is_tony(update): return
    global stop_flag
    
    text = update.message.text.strip()
    if not text: return
    
    # 중지
    if text == "중지":
        stop_flag = True
        await update.message.reply_text("⏹ 발송 중지 요청됨")
        return
    
    # 발송현황
    if text == "발송현황":
        await handle_status(update)
        return
    
    # 문자 전체 "내용"
    m = re.match(r'문자\s+전체\s+["\"](.+)["\"]', text)
    if m:
        await handle_sms_broadcast(update, ctx, m.group(1))
        return
    
    # 문자 이름 "내용"
    m = re.match(r'문자\s+(\S+)\s+["\"](.+)["\"]', text)
    if m:
        await handle_sms_individual(update, ctx, m.group(1), m.group(2))
        return
    
    # 톡톡 전체 "내용"
    m = re.match(r'톡톡\s+전체\s+["\"](.+)["\"]', text)
    if m:
        await handle_talk_broadcast(update, m.group(1))
        return

async def handle_sms_broadcast(update: Update, ctx: ContextTypes.DEFAULT_TYPE, message: str):
    """SMS 전체 발송 — 하루 300건 제한"""
    global stop_flag
    stop_flag = False
    
    customers = load_customers()
    phone_customers = [c for c in customers if c.get('phones')]
    
    today_count = get_today_sms_count()
    remaining = DAILY_SMS_LIMIT - today_count
    
    if remaining <= 0:
        await update.message.reply_text(f"⚠️ 오늘 발송 한도 초과 ({DAILY_SMS_LIMIT}건)\n내일 다시 시도하세요")
        return
    
    to_send = min(remaining, len(phone_customers))
    
    # 이미 오늘 보낸 사람 제외
    conn = sqlite3.connect(DB_PATH)
    sent_today = set()
    rows = conn.execute(
        "SELECT phone FROM sms_log WHERE sent_date = ? AND channel = 'sms' AND status = 'sent'",
        (date.today().isoformat(),)
    ).fetchall()
    for r in rows:
        sent_today.add(r[0])
    conn.close()
    
    unsent = [c for c in phone_customers if normalize_phone(c['phones'][0]) not in sent_today]
    to_send = min(remaining, len(unsent))
    
    keyboard = [[InlineKeyboardButton(f"✅ {to_send}건 발송 시작", callback_data=f"sms_go_{to_send}")],
                [InlineKeyboardButton("❌ 취소", callback_data="cancel")]]
    
    await update.message.reply_text(
        f"📨 SMS 전체 발송 준비\n\n"
        f"메시지: {message}\n"
        f"대상: {len(unsent)}명 (미발송)\n"
        f"오늘 한도: {remaining}건 남음\n"
        f"발송 예정: {to_send}건\n"
        f"예상 시간: {to_send * SMS_DELAY_SECONDS // 60}분",
        reply_markup=InlineKeyboardMarkup(keyboard),
    )
    
    # 메시지 저장 (콜백에서 사용)
    ctx.user_data['broadcast_msg'] = message
    ctx.user_data['broadcast_unsent'] = unsent

async def handle_sms_individual(update: Update, ctx: ContextTypes.DEFAULT_TYPE, name: str, message: str):
    """SMS 개별 발송"""
    customers = load_customers()
    matches = find_customer(name, customers)
    
    if not matches:
        await update.message.reply_text(f"❌ '{name}' 고객을 찾을 수 없습니다")
        return
    
    if len(matches) == 1:
        c = matches[0]
        phone = normalize_phone(c['phones'][0])
        await send_sms_via_macrodroid(ctx.bot, phone, c['name'], message)
        await update.message.reply_text(f"✅ {c['name']}({phone}) 발송 완료")
        return
    
    # 동명이인
    keyboard = []
    for c in matches:
        phone = normalize_phone(c['phones'][0]) if c.get('phones') else '번호없음'
        keyboard.append([InlineKeyboardButton(
            f"{c['name']} ({phone})",
            callback_data=f"sms_one_{phone}"
        )])
    ctx.user_data['individual_msg'] = message
    await update.message.reply_text(f"🔍 '{name}' {len(matches)}명 — 선택:", reply_markup=InlineKeyboardMarkup(keyboard))

async def handle_talk_broadcast(update: Update, message: str):
    """네이버 톡톡 전체 발송"""
    result = await send_navertalk_broadcast(message)
    
    if result.get('error'):
        await update.message.reply_text(f"❌ 톡톡 발송 실패: {result['error']}")
    else:
        sent = result.get('sent', 0)
        failed = result.get('failed', 0)
        await update.message.reply_text(f"💬 톡톡 전체 발송 완료\n성공: {sent}건 | 실패: {failed}건")

async def handle_status(update: Update):
    """발송 현황"""
    conn = sqlite3.connect(DB_PATH)
    today = date.today().isoformat()
    
    sms_count = conn.execute("SELECT COUNT(*) FROM sms_log WHERE sent_date = ? AND channel = 'sms'", (today,)).fetchone()[0]
    talk_count = conn.execute("SELECT COUNT(*) FROM sms_log WHERE sent_date = ? AND channel = 'talk'", (today,)).fetchone()[0]
    
    recent = conn.execute(
        "SELECT name, phone, channel, sent_at FROM sms_log WHERE sent_date = ? ORDER BY id DESC LIMIT 5", (today,)
    ).fetchall()
    conn.close()
    
    lines = [
        f"📊 오늘 발송 현황 ({today})",
        f"───",
        f"📨 SMS: {sms_count}/{DAILY_SMS_LIMIT}건",
        f"💬 톡톡: {talk_count}건",
        f"───",
        f"최근 발송:"
    ]
    for r in recent:
        lines.append(f"  {r[0]} ({r[2]}) {r[3][11:16]}")
    if not recent:
        lines.append("  없음")
    
    await update.message.reply_text("\n".join(lines))

async def handle_callback(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    global stop_flag
    
    data = query.data
    
    if data == "cancel":
        await query.edit_message_text("취소됨")
        return
    
    # SMS 전체 발송 시작
    if data.startswith("sms_go_"):
        count = int(data.split("_")[2])
        message = ctx.user_data.get('broadcast_msg', '')
        unsent = ctx.user_data.get('broadcast_unsent', [])
        
        await query.edit_message_text(f"📨 발송 시작... (0/{count})")
        
        sent = 0
        for c in unsent[:count]:
            if stop_flag:
                await ctx.bot.send_message(TONY_CHAT_ID, f"⏹ 중지됨 ({sent}/{count}건 발송)")
                stop_flag = False
                return
            
            phone = normalize_phone(c['phones'][0])
            name = c.get('name', '')
            await send_sms_via_macrodroid(ctx.bot, phone, name, message)
            sent += 1
            
            if sent % 50 == 0:
                await ctx.bot.send_message(TONY_CHAT_ID, f"📨 진행: {sent}/{count}건...")
            
            await asyncio.sleep(SMS_DELAY_SECONDS)
        
        await ctx.bot.send_message(TONY_CHAT_ID, f"✅ 발송 완료: {sent}건")
        return
    
    # SMS 개별 발송
    if data.startswith("sms_one_"):
        phone = data[8:]
        message = ctx.user_data.get('individual_msg', '')
        customers = load_customers()
        name = next((c['name'] for c in customers if c.get('phones') and normalize_phone(c['phones'][0]) == phone), '')
        
        await send_sms_via_macrodroid(ctx.bot, phone, name, message)
        await query.edit_message_text(f"✅ {name}({phone}) 발송 완료")

# ─── 메인 ────────────────────────────────────────────────────────────

def main():
    init_db()
    app = Application.builder().token(BOT_TOKEN).build()
    
    app.add_handler(CommandHandler("start", start))
    app.add_handler(CallbackQueryHandler(handle_callback))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_message))
    
    log.info("📨 알파발송봇 시작")
    app.run_polling(drop_pending_updates=True)

if __name__ == "__main__":
    main()
