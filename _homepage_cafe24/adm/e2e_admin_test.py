#!/usr/bin/env python3
"""
E2E 어드민 전 메뉴 접근 테스트
- HTTP 상태코드 확인
- '관리자만 접근' 차단 여부 확인
- 페이지 실제 렌더링 여부 확인
2026-03-31
"""
import requests
import re
import sys
import time

BASE = "https://alphakai.cafe24.com/adm"

# admin.menu990.php 전체 메뉴
PAGES = [
    ("990100", "📊 대시보드",           "alpha_dashboard.php"),
    ("990200", "🔑 라이센스 관리",      "alpha_license.php"),
    ("990300", "🎯 체험/상담 관리",     "alpha_trial.php"),
    ("990400", "🔔 알림 발송",          "alpha_push.php"),
    ("990500", "⚙️ 시스템 현황",       "alpha_config.php"),
    ("990600", "📋 전략 관리",          "alpha_strategy.php"),
    ("990700", "📈 실시간 거래",        "alpha_trading.php"),
    ("990800", "🏦 증권사 연결",        "alpha_broker.php"),
    ("990900", "💰 수익 통계",          "alpha_profit.php"),
    ("991000", "📊 종목 관리",          "alpha_stocks.php"),
    ("991100", "🤖 AI 분석",            "alpha_ai.php"),
    ("991200", "👥 회원 관리",          "alpha_members.php"),
    ("991300", "📜 활동 로그",          "alpha_logs.php"),
    ("991400", "📋 고객 활동",          "alpha_activity.php"),
    ("991500", "📈 통계 분석",          "alpha_analytics.php"),
    ("991600", "🤝 고객 CRM",           "alpha_crm.php"),
    ("991700", "💰 매출 관리",          "alpha_revenue.php"),
    ("991800", "🪙 코인 자동매매",      "alpha_coin.php"),
    ("991900", "⚡ 코인선물 관리",      "alpha_futures.php"),
    ("992000", "📊 만료관리",           "alpha_expiry_manager.php"),
    ("992100", "📈 갱신 분석",          "alpha_renewal_analytics.php"),
]

# 차단 패턴들
BLOCK_PATTERNS = [
    r"관리자만\s*접근",
    r"alert\s*\(\s*['\"]관리자",
    r"is_admin",
    r"권한이\s*없",
    r"접근.*불가",
    r"로그인.*필요",
    r"Permission\s*denied",
    r"403\s*Forbidden",
]

def test_page(menu_id, label, filename):
    url = f"{BASE}/{filename}"
    try:
        r = requests.get(url, timeout=15, allow_redirects=True, verify=True,
                        headers={"User-Agent": "AlphaE2E/1.0"})
        status = r.status_code
        body = r.text[:5000]
        size = len(r.text)
        
        # 차단 여부 확인
        blocked = False
        block_reason = ""
        for pat in BLOCK_PATTERNS:
            m = re.search(pat, body, re.IGNORECASE)
            if m:
                blocked = True
                block_reason = m.group(0).strip()
                break
        
        # alert() 리다이렉트 감지
        alert_match = re.search(r"alert\s*\(['\"](.+?)['\"]\)", body)
        alert_msg = alert_match.group(1) if alert_match else ""
        
        # 빈 페이지 감지
        empty = size < 100
        
        # 실제 콘텐츠 유무
        has_content = bool(re.search(r"<(div|table|section|main|h[1-6])", body, re.IGNORECASE))
        
        # PHP 에러 감지
        php_error = bool(re.search(r"(Fatal error|Parse error|Warning:|Notice:|Undefined)", body, re.IGNORECASE))
        php_err_msg = ""
        if php_error:
            em = re.search(r"(Fatal error|Parse error|Warning:|Notice:).*?(?:<br|$)", body, re.IGNORECASE)
            php_err_msg = em.group(0)[:120] if em else "PHP Error"
        
        # 판정
        if status >= 500:
            verdict = "🔴 서버에러"
        elif status == 404:
            verdict = "🔴 404"
        elif status == 403:
            verdict = "🔴 403 Forbidden"
        elif blocked:
            verdict = f"🔴 차단({block_reason[:20]})"
        elif alert_msg and ("관리자" in alert_msg or "접근" in alert_msg or "권한" in alert_msg):
            verdict = f"🔴 alert차단({alert_msg[:30]})"
        elif php_error:
            verdict = f"🟡 PHP에러"
        elif empty:
            verdict = "🟡 빈페이지"
        elif not has_content and status == 200:
            verdict = "🟡 콘텐츠없음"
        elif status == 200 and has_content:
            verdict = "🟢 정상"
        else:
            verdict = f"🟡 HTTP {status}"
        
        return {
            "menu_id": menu_id,
            "label": label,
            "file": filename,
            "status": status,
            "size": size,
            "verdict": verdict,
            "blocked": blocked,
            "alert": alert_msg,
            "php_error": php_err_msg,
            "has_content": has_content,
        }
    except requests.exceptions.Timeout:
        return {"menu_id": menu_id, "label": label, "file": filename, "status": 0, "verdict": "🔴 타임아웃", "size": 0}
    except Exception as e:
        return {"menu_id": menu_id, "label": label, "file": filename, "status": 0, "verdict": f"🔴 오류({str(e)[:40]})", "size": 0}

def main():
    print("═══════════════════════════════════════════════════════════")
    print("  알파시스템 어드민 E2E 전체 메뉴 접근 테스트")
    print(f"  대상: {BASE}")
    print(f"  페이지: {len(PAGES)}개")
    print("═══════════════════════════════════════════════════════════\n")
    
    results = []
    for menu_id, label, filename in PAGES:
        r = test_page(menu_id, label, filename)
        results.append(r)
        icon = r["verdict"].split(" ")[0]
        print(f"  {icon} [{r.get('status', 0):>3}] {r.get('size', 0):>8,}B  {menu_id} {label:20s} → {filename}")
        if r.get("alert"):
            print(f"         ↳ alert: {r['alert']}")
        if r.get("php_error"):
            print(f"         ↳ PHP: {r['php_error'][:80]}")
        time.sleep(0.3)  # rate limit
    
    # 요약
    ok = sum(1 for r in results if "🟢" in r["verdict"])
    blocked = sum(1 for r in results if "🔴" in r["verdict"])
    warn = sum(1 for r in results if "🟡" in r["verdict"])
    
    print(f"\n═══════════════════════════════════════════════════════════")
    print(f"  결과: 🟢 정상 {ok} / 🟡 경고 {warn} / 🔴 차단/에러 {blocked}")
    print(f"═══════════════════════════════════════════════════════════")
    
    if blocked > 0:
        print(f"\n  🔴 차단/에러 페이지 목록:")
        for r in results:
            if "🔴" in r["verdict"]:
                print(f"    - {r['label']} ({r['file']}) → {r['verdict']}")
    
    if warn > 0:
        print(f"\n  🟡 경고 페이지 목록:")
        for r in results:
            if "🟡" in r["verdict"]:
                print(f"    - {r['label']} ({r['file']}) → {r['verdict']}")
    
    # JSON 결과 저장
    import json
    out_path = "e2e_results.json"
    with open(out_path, "w") as f:
        json.dump(results, f, ensure_ascii=False, indent=2)
    print(f"\n  📁 상세 결과 저장: {out_path}")
    
    return 0 if blocked == 0 else 1

if __name__ == "__main__":
    sys.exit(main())
