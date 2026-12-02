"""
알파시스템 입금확인 텔레그램 봇
================================
토니 전용. 입금 기록 + 라이센스 연장 + 가계부.

명령어:
  김철수 30        → 입금 등록 + 만료일 +1개월
  김철수 30 2개월  → 입금 등록 + 만료일 +2개월
  매출             → 이번 달 매출 요약
  매출 3월         → 특정 월 매출
  통계             → 월별 추이
  취소 김철수      → 최근 입금 취소
  검색 김철수      → 결제 이력 조회
  목록             → 이번 달 전체 입금자
"""
import os
import re
import sqlite3
import logging
from pathlib import Path
from datetime import datetime, date, timedelta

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

# ─── SQLite 초기화 ───────────────────────────────────────────────────

DB_PATH = os.environ.get("DB_PATH", "payment.db")

def init_db():
    conn = sqlite3.connect(DB_PATH)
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
    # lic_id 컬럼 없으면 추가 (기존 DB 호환)
    try:
        conn.execute("ALTER TABLE payments ADD COLUMN lic_id INTEGER DEFAULT 0")
    except:
        pass
    conn.commit()
    conn.close()

# ─── 카페24 PHP API 연동 ─────────────────────────────────────────────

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
    """카페24 PHP API로 만료일 연장. (이전만료일, 새만료일) 반환."""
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

def search_cafe24_member(name: str) -> list[dict]:
    """카페24 PHP API로 이름 검색"""
    return find_cafe24_member(name)

def restore_cafe24_license(lic_id: int, prev_expire: str) -> bool:
    """취소 시 만료일 복원"""
    try:
        r = httpx.post(
            CAFE24_API_URL,
            data={"action": "restore", "lic_id": lic_id, "prev_expire": prev_expire},
            headers={"X-API-KEY": CAFE24_API_KEY},
            timeout=10,
        )
        return r.json().get("ok", False)
    except Exception as e:
        log.error(f"카페24 복원 실패: {e}")
        return False

# ─── 파싱 ────────────────────────────────────────────────────────────

MONTH_PATTERN = re.compile(r"(\d+)\s*개월")

def parse_payment(text: str) -> dict | None:
    """
    '김철수 30' → {name: 김철수, amount: 30, months: 1}
    '김철수 30 2개월' → {name: 김철수, amount: 30, months: 2}
    '3월\\n박정수 2.5' → {name: 박정수, amount: 2.5, months: 1, target_month: 3}
    """
    text = text.strip()
    if not text:
        return None

    # 날짜 지정 (첫 줄: "3월 11일", "3월11일", "3/11", "3월" 등)
    target_date = None
    lines = text.split("\n")
    if len(lines) >= 2:
        date_line = lines[0].strip()
        today = date.today()
        # "3월 11일" or "3월11일"
        dm = re.match(r"^(\d{1,2})월\s*(\d{1,2})일$", date_line)
        if dm:
            m_val, d_val = int(dm.group(1)), int(dm.group(2))
            year = today.year if m_val <= today.month else today.year - 1
            target_date = date(year, m_val, d_val)
            text = "\n".join(lines[1:]).strip()
        else:
            # "3/11"
            sm = re.match(r"^(\d{1,2})/(\d{1,2})$", date_line)
            if sm:
                m_val, d_val = int(sm.group(1)), int(sm.group(2))
                year = today.year if m_val <= today.month else today.year - 1
                target_date = date(year, m_val, d_val)
                text = "\n".join(lines[1:]).strip()
            else:
                # "3월" (월만)
                mm = re.match(r"^(\d{1,2})월$", date_line)
                if mm:
                    m_val = int(mm.group(1))
                    year = today.year if m_val <= today.month else today.year - 1
                    if m_val == 12:
                        target_date = date(year, 12, 31)
                    else:
                        target_date = date(year, m_val + 1, 1) - timedelta(days=1)
                    text = "\n".join(lines[1:]).strip()

    # 개월수 추출
    months = 1
    m = MONTH_PATTERN.search(text)
    if m:
        months = int(m.group(1))
        text = MONTH_PATTERN.sub("", text).strip()

    # 이름 + 금액 분리
    parts = text.split()
    if len(parts) < 2:
        return None

    name = parts[0]
    try:
        amount = float(parts[1])
    except ValueError:
        return None

    if amount <= 0:
        return None

    result = {"name": name, "amount": amount, "months": months}
    if target_date:
        result["target_date"] = target_date
    return result

# ─── 핸들러 ──────────────────────────────────────────────────────────

def is_tony(update: Update) -> bool:
    return update.effective_chat.id == TONY_CHAT_ID

async def start(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if not is_tony(update):
        await update.message.reply_text("⛔ 권한 없음")
        return
    await update.message.reply_text(
        "💰 알파시스템 입금확인 봇\n\n"
        "• 김철수 30 → 입금 등록\n"
        "• 매출 → 이번 달 요약\n"
        "• 통계 → 월별 추이\n"
        "• 검색 김철수 → 이력 조회\n"
        "• 취소 김철수 → 최근 입금 취소\n"
        "• 목록 → 이번 달 전체"
    )

async def handle_message(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if not is_tony(update):
        return

    text = update.message.text.strip()
    if not text:
        return

    # 매출 명령
    if text == "매출" or text.startswith("매출 "):
        await handle_revenue(update, text)
        return

    # 통계
    if text == "통계":
        await handle_stats(update)
        return

    # 목록
    if text == "목록":
        await handle_list(update)
        return

    # 취소
    if text.startswith("취소 "):
        await handle_cancel(update, text)
        return

    # 검색
    if text.startswith("검색 "):
        await handle_search(update, text)
        return

    # 입금 등록 시도
    parsed = parse_payment(text)
    if parsed:
        await handle_payment(update, parsed)
        return

    # 그 외 무시 (잡담 등)

async def handle_payment(update: Update, data: dict):
    """입금 등록 처리 — 고객명 자동 매칭 + 1개월 연장"""
    name = data["name"]
    amount = data["amount"]
    months = data["months"]
    today = date.today()
    payment_date = data.get("target_date", today)

    # 카페24 고객 자동 매칭
    members = find_cafe24_member(name)

    if len(members) == 0:
        # 못 찾음 → 로컬만 기록
        await _do_payment(update, name, amount, months, payment_date, lic_id=None)
        return

    if len(members) == 1:
        # 정확히 1명 → 바로 처리
        m = members[0]
        await _do_payment(update, m["mb_name"], amount, months, payment_date, lic_id=m["lic_id"])
        return

    # 동명이인 → 선택지 제시
    keyboard = []
    for m in members[:5]:
        label = f"{m['mb_name']} | {m['grade']} | ~{m['expires_at']} | {m['status']}"
        keyboard.append([InlineKeyboardButton(label, callback_data=f"pay_{m['lic_id']}_{amount}_{months}")])
    keyboard.append([InlineKeyboardButton("❌ 취소", callback_data="cancel")])

    await update.message.reply_text(
        f"🔍 '{name}' 검색 결과 {len(members)}명 — 선택해주세요:",
        reply_markup=InlineKeyboardMarkup(keyboard),
    )

def fmt_amount(v):
    """금액 표시: 정수면 5, 소수면 2.5"""
    return f"{v:g}"

async def _do_payment(update: Update, name: str, amount: float, months: int, today: date, lic_id: int | None):
    """실제 입금 처리 실행"""
    prev_expire = ""
    new_expire_str = ""
    cafe24_ok = False

    if lic_id:
        result = extend_cafe24_license(lic_id, months)
        if result:
            prev_expire, new_expire_str = result
            cafe24_ok = True

    if not new_expire_str:
        new_expire_str = (today + relativedelta(months=months)).isoformat()

    # SQLite 기록
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        "INSERT INTO payments (name, amount, months, payment_date, expire_date, prev_expire, lic_id) VALUES (?,?,?,?,?,?,?)",
        (name, amount, months, today.isoformat(), new_expire_str, prev_expire, lic_id or 0),
    )
    conn.commit()

    # 해당 월 누적
    month_start = today.replace(day=1).isoformat()
    if today.month == 12:
        month_end = date(today.year + 1, 1, 1).isoformat()
    else:
        month_end = date(today.year, today.month + 1, 1).isoformat()
    row = conn.execute(
        "SELECT SUM(amount) as total, COUNT(*) as cnt FROM payments WHERE payment_date >= ? AND payment_date < ? AND cancelled = 0",
        (month_start, month_end)
    ).fetchone()
    conn.close()

    month_total = row[0] or 0
    month_cnt = row[1] or 0

    expire_short = new_expire_str[5:10].replace("-", "/")
    db_status = "✅ 어드민 반영" if cafe24_ok else "⚠️ 로컬만 (DB 미연결)"

    msg = (
        f"✅ {name} | {fmt_amount(amount)}만 | ~{expire_short}\n"
        f"{db_status}\n"
        f"───\n"
        f"{today.month}월 누적: {fmt_amount(month_total)}만 ({month_cnt}건)"
    )

    keyboard = [[InlineKeyboardButton("↩️ 취소", callback_data=f"undo_{name}")]]

    if hasattr(update, "callback_query") and update.callback_query:
        await update.callback_query.edit_message_text(msg, reply_markup=InlineKeyboardMarkup(keyboard))
    else:
        await update.message.reply_text(msg, reply_markup=InlineKeyboardMarkup(keyboard))

async def handle_revenue(update: Update, text: str):
    """매출 조회"""
    today = date.today()

    # 특정 월 지정
    m = re.search(r"(\d+)월", text)
    if m:
        month = int(m.group(1))
        year = today.year
        target_start = date(year, month, 1)
        if month == 12:
            target_end = date(year + 1, 1, 1)
        else:
            target_end = date(year, month + 1, 1)
        label = f"{month}월"
    else:
        target_start = today.replace(day=1)
        if today.month == 12:
            target_end = date(today.year + 1, 1, 1)
        else:
            target_end = date(today.year, today.month + 1, 1)
        label = f"{today.month}월"

    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute(
        "SELECT name, amount, payment_date FROM payments WHERE payment_date >= ? AND payment_date < ? AND cancelled = 0 ORDER BY payment_date DESC",
        (target_start.isoformat(), target_end.isoformat()),
    ).fetchall()

    total = sum(r[1] for r in rows)
    cnt = len(rows)
    avg = total // cnt if cnt > 0 else 0
    conn.close()

    lines = [f"📊 {label} 매출현황", f"총: {total:,}만원 ({cnt}건) | 평균: {avg:,}만", "──────"]
    for r in rows[:20]:
        lines.append(f"{r[2][5:]} {r[0]} {r[1]}만")
    if cnt > 20:
        lines.append(f"... 외 {cnt - 20}건")

    await update.message.reply_text("\n".join(lines))

async def handle_stats(update: Update):
    """월별 통계"""
    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute(
        "SELECT strftime('%Y-%m', payment_date) as month, SUM(amount) as total, COUNT(*) as cnt "
        "FROM payments WHERE cancelled = 0 GROUP BY month ORDER BY month DESC LIMIT 12"
    ).fetchall()
    conn.close()

    if not rows:
        await update.message.reply_text("📊 데이터 없음")
        return

    lines = ["📊 월별 매출 통계", "──────"]
    for r in rows:
        bar = "█" * min(20, r[1] // 50)
        lines.append(f"{r[0]} | {r[1]:>6,}만 ({r[2]:>3}건) {bar}")

    grand_total = sum(r[1] for r in rows)
    grand_cnt = sum(r[2] for r in rows)
    lines.append("──────")
    lines.append(f"합계: {grand_total:,}만 ({grand_cnt}건)")

    await update.message.reply_text("\n".join(lines))

async def handle_list(update: Update):
    """이번 달 입금자 목록"""
    today = date.today()
    month_start = today.replace(day=1).isoformat()

    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute(
        "SELECT name, amount, payment_date, expire_date FROM payments WHERE payment_date >= ? AND cancelled = 0 ORDER BY payment_date DESC",
        (month_start,),
    ).fetchall()
    conn.close()

    if not rows:
        await update.message.reply_text(f"📋 {today.month}월 입금자 없음")
        return

    total = sum(r[1] for r in rows)
    lines = [f"📋 {today.month}월 입금자 ({len(rows)}건, {total:,}만)", "──────"]
    for i, r in enumerate(rows, 1):
        lines.append(f"{i}. {r[2][5:]} {r[0]} {r[1]}만 (~{r[3][5:]})")

    await update.message.reply_text("\n".join(lines))

async def handle_cancel(update: Update, text: str):
    """최근 입금 취소"""
    name = text.replace("취소", "").strip()
    if not name:
        await update.message.reply_text("사용법: 취소 김철수")
        return

    conn = sqlite3.connect(DB_PATH)
    row = conn.execute(
        "SELECT id, name, amount, prev_expire, lic_id FROM payments WHERE name = ? AND cancelled = 0 ORDER BY created_at DESC LIMIT 1",
        (name,),
    ).fetchone()

    if not row:
        conn.close()
        await update.message.reply_text(f"❌ {name} 최근 입금 기록 없음")
        return

    # 취소 처리
    conn.execute("UPDATE payments SET cancelled = 1 WHERE id = ?", (row[0],))
    conn.commit()
    conn.close()

    # 카페24 만료일 복원
    if row[3] and row[4]:
        restore_cafe24_license(row[4], row[3])

    await update.message.reply_text(f"↩️ 취소: {row[1]} {row[2]}만\n만료일 복원됨")

async def handle_search(update: Update, text: str):
    """결제 이력 조회"""
    name = text.replace("검색", "").strip()
    if not name:
        await update.message.reply_text("사용법: 검색 김철수")
        return

    # 로컬 DB
    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute(
        "SELECT amount, payment_date, expire_date, cancelled FROM payments WHERE name LIKE ? ORDER BY payment_date DESC LIMIT 10",
        (f"%{name}%",),
    ).fetchall()
    conn.close()

    # 카페24
    cafe24_rows = search_cafe24_member(name)

    lines = [f"🔍 {name} 검색 결과"]

    if cafe24_rows:
        lines.append("── 어드민 ──")
        for r in cafe24_rows:
            lines.append(f"  {r['mb_name']} | {r['grade']} | ~{r['expires_at']} | {r['status']}")

    if rows:
        lines.append("── 입금 이력 ──")
        for r in rows:
            status = "❌취소" if r[3] else "✅"
            lines.append(f"  {r[1]} {r[0]}만 ~{r[2]} {status}")
    elif not cafe24_rows:
        lines.append("데이터 없음")

    await update.message.reply_text("\n".join(lines))

async def handle_callback(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    """인라인 버튼 처리 — 동명이인 선택 / 취소"""
    query = update.callback_query
    await query.answer()

    data = query.data

    # 취소 버튼
    if data == "cancel":
        await query.edit_message_text("취소됨")
        return

    # 동명이인 선택: pay_{lic_id}_{amount}_{months}
    if data.startswith("pay_"):
        parts = data.split("_")
        lic_id = int(parts[1])
        amount = int(parts[2])
        months = int(parts[3])

        # PHP API로 이름 조회
        name = "알수없음"
        try:
            r = httpx.get(
                CAFE24_API_URL,
                params={"action": "search", "name": ""},
                headers={"X-API-KEY": CAFE24_API_KEY},
                timeout=5,
            )
            # lic_id로 직접 extend하면 이름 나옴
        except:
            pass

        await _do_payment(update, name, amount, months, date.today(), lic_id=lic_id)
        return

    # 입금 취소: undo_{name}
    if data.startswith("undo_"):
        name = data[5:]
        conn = sqlite3.connect(DB_PATH)
        row = conn.execute(
            "SELECT id, name, amount, prev_expire, lic_id FROM payments WHERE name = ? AND cancelled = 0 ORDER BY created_at DESC LIMIT 1",
            (name,),
        ).fetchone()

        if not row:
            await query.edit_message_text(f"❌ {name} 취소할 건 없음")
            conn.close()
            return

        conn.execute("UPDATE payments SET cancelled = 1 WHERE id = ?", (row[0],))
        conn.commit()
        conn.close()

        if row[3] and row[4]:
            restore_cafe24_license(row[4], row[3])

        await query.edit_message_text(f"↩️ 취소: {row[1]} {row[2]}만\n만료일 복원")

# ─── 메인 ────────────────────────────────────────────────────────────

def main():
    init_db()
    app = Application.builder().token(BOT_TOKEN).build()

    app.add_handler(CommandHandler("start", start))
    app.add_handler(CallbackQueryHandler(handle_callback))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_message))

    log.info("🤖 입금확인 봇 시작")
    app.run_polling(drop_pending_updates=True)

if __name__ == "__main__":
    main()
