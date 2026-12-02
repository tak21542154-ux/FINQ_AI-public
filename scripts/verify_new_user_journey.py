#!/usr/bin/env python3
"""신규 유저 경로 운영 실측 — 가입→체험 신청→라이선스 발급→환영 알림 (Q-134).

★왜 필요한가★ `docs/출시_체크리스트_이번주.md` #13 이 "운영 공개 구간은
2026-10-24 prod-smoke 에 영구 편입 ... 8/8 OK" 라고 적어 두었는데, 이 스크립트를
쓰며 `.ai-team/prod-smoke.ps1`·`.ai-team/prod-smoke-py.py` 를 직접 읽어 보니
**둘 다 probe 7개뿐이고 체험신청/허니팟 관련 probe 는 0개다**(grep 으로 확인 —
`trial`·`honeypot`·`website_url` 전부 무매치). 즉 그 문장은 §178 성격의 허수
기록이었다. 이 스크립트가 그 빈 자리를 실측으로 메운다(코드 변경 범위는 이
파일 + 체크리스트 문구 정정뿐 — prod-smoke 자체에 상시 probe 를 추가하는 것은
별도 결정 사항이라 손대지 않는다).

★측정 범위(공개 구간만, §178 — 추측 금지)★
  1. 백엔드 `/health`.
  2. 홈페이지 `trial.php` 가 지금도 허니팟(`website_url`)·제출시각(`_form_loaded`)
     히든 칸을 실어 보내는가(살아 있는 그 두 글자 그대로 grep).
  3. `POST /api/v1/trial/register` 의 스팸 방어 세 겹을 **실제로** 두드려 거부
     되는지 — 전부 계정 생성(`db.add(User)`) **이전**에 끝나는 분기만 고른다
     (`app/services/lead_spam_guard.py` 의 `enforce_honeypot`→`enforce_submit_timing`
     →`enforce`(IP 429)→`enforce_phone` 순서, `app/api/routes/trial.py:396-415`).
     그래서 이 세 호출은 실계정·실라이선스·실발송을 **하나도** 만들지 않는다.

★측정하지 않는 것(= "토니 대기")★ 성공 경로(계정 생성 → `create_license`
→ `send_welcome_notification`)는 운영에서 실제로 돌리면 실계정 1개 생성 +
실제 SendGrid 메일 발송 시도 + 텔레그램 운영 알림(`send_trial_alert`)이 Tony
폰으로 간다 — 이것은 "되돌릴 수 없는 대외 발송" 이라 레인이 무인으로 트리거하지
않는다(`FINQ_AI_CONDUCT.md` §4). 그 경로는 이미 **로컬 e2e**
(`alpha-backend/tests/test_new_user_path_e2e.py`, Q-004)가 mock 어댑터로 3개
층위(응답 바디 · DB 영속화 · 알림 호출 인자)까지 고정해 두었다 — 실운영에서
실제로 수신(메일함·앱 알림함 눈으로 확인)하는 마지막 한 걸음만 토니 대기로 남는다.

실행: python scripts/verify_new_user_journey.py
종료코드 0 = 방어 3겹 전부 기대대로 거부(공개 구간 정상) / 1 = 하나라도 기대와 다름
"""
from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

API_BASE = "https://api.krai.co.kr"
TRIAL_REGISTER_URL = f"{API_BASE}/api/v1/trial/register"
TRIAL_PAGE_URL = "https://alphakai.cafe24.com/trial.php"

results: list[tuple[str, bool, str]] = []


def record(step: str, ok: bool, detail: str = "") -> None:
    results.append((step, ok, detail))
    print(f"  [{'OK  ' if ok else '실패'}] {step:<28} {detail}")


def http_get(url: str, timeout: int = 30) -> tuple[int, str]:
    req = urllib.request.Request(url, headers={"Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", errors="replace")


def http_post_json(url: str, payload: dict, timeout: int = 30) -> tuple[int, dict | str]:
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url, data=body, method="POST",
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            status = resp.status
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        status = e.code
    try:
        return status, json.loads(raw)
    except Exception:  # noqa: BLE001
        return status, raw


def base_payload(**overrides) -> dict:
    payload = {
        "full_name": "실측테스트",
        "investment_amount": "비공개",
        "phone": "010-0000-0000",
        "broker": "키움증권",
    }
    payload.update(overrides)
    return payload


def check_health() -> None:
    status, body = http_get(f"{API_BASE}/health")
    try:
        d = json.loads(body)
    except Exception:  # noqa: BLE001
        d = {}
    ok = status == 200 and d.get("status") == "ok" and d.get("db") == "ok"
    record("1.백엔드 /health", ok, f"HTTP {status} · status={d.get('status')} db={d.get('db')}")


def check_trial_page_wiring() -> None:
    status, body = http_get(TRIAL_PAGE_URL)
    has_honeypot = 'name="website_url"' in body
    has_timing = 'name="_form_loaded"' in body
    ok = status == 200 and has_honeypot and has_timing
    record(
        "2.trial.php 폼 배선", ok,
        f"HTTP {status} · website_url={'있음' if has_honeypot else '없음'}"
        f" · _form_loaded={'있음' if has_timing else '없음'}",
    )


def check_honeypot_blocked() -> None:
    payload = base_payload(website_url="http://spam-bot.example/")
    status, body = http_post_json(TRIAL_REGISTER_URL, payload)
    leaked_account = isinstance(body, dict) and bool(body.get("user_id") or body.get("access_token"))
    ok = status == 400 and not leaked_account
    record(
        "3.허니팟 거부", ok,
        f"HTTP {status}(기대 400) · 응답에 계정흔적={'있음(§178 위반)' if leaked_account else '없음'}",
    )


def check_too_fast_blocked() -> None:
    payload = base_payload(form_loaded=int(time.time()))  # 방금 열었다고 주장 → 2초 미만
    status, body = http_post_json(TRIAL_REGISTER_URL, payload)
    leaked_account = isinstance(body, dict) and bool(body.get("user_id") or body.get("access_token"))
    ok = status == 400 and not leaked_account
    record(
        "4.제출시각(너무 빠름) 거부", ok,
        f"HTTP {status}(기대 400) · 응답에 계정흔적={'있음(§178 위반)' if leaked_account else '없음'}",
    )


def check_bad_phone_blocked() -> None:
    # 허니팟 비움 + form_loaded 를 충분히 과거로 둬 시각 검사를 통과시키고,
    # 전화번호 형식만 깨서 그 검사 한 겹만 짚는다. IP 요청제한(3건/5분)을
    # 이 호출 하나만 소비한다(위 두 검사는 요청제한보다 앞에서 걸려 소비하지 않는다).
    payload = base_payload(phone="02-1234-5678", form_loaded=int(time.time()) - 60)
    status, body = http_post_json(TRIAL_REGISTER_URL, payload)
    leaked_account = isinstance(body, dict) and bool(body.get("user_id") or body.get("access_token"))
    ok = status in (422, 429) and not leaked_account
    note = "기대 422" if status != 429 else "429(요청제한 — 최근에 이 IP로 이미 돌렸을 수 있음, 실패 아님)"
    record(
        "5.전화번호 형식 거부", ok,
        f"HTTP {status}({note}) · 응답에 계정흔적={'있음(§178 위반)' if leaked_account else '없음'}",
    )


def main() -> int:
    print("=== 신규 유저 경로 — 운영 공개 구간 실측 (Q-134) ===\n")
    check_health()
    check_trial_page_wiring()
    check_honeypot_blocked()
    check_too_fast_blocked()
    check_bad_phone_blocked()

    print()
    print("  ※ 측정하지 않음(토니 대기) — 성공 경로(실계정 생성→라이선스 발급→환영 알림):")
    print("     운영에서 실제로 성공시키면 실계정 1개 + 실제 메일 발송 시도 +")
    print("     텔레그램 운영 알림이 나간다(되돌릴 수 없는 대외 발송, CONDUCT §4).")
    print("     로컬 e2e 로 이미 고정됨: alpha-backend/tests/test_new_user_path_e2e.py (Q-004)")
    print("     코드 경로: app/api/routes/trial.py:378(가입+체험신청) · :514(라이선스 발급)")
    print("     · :592(환영 알림 호출) · app/services/notification_service.py:424")
    print("     (알림함 저장) · :470(SendGrid) · :478(FCM — 가입 직후엔 구조적으로 0건,")
    print("     DeviceToken 이 로그인 후 등록(app/api/routes/push.py:83)되기 때문).")
    print()
    print("  ※ 참고 발견 — docs/출시_체크리스트_이번주.md #13 의 기존 문구가 말하는")
    print("     \".ai-team/prod-smoke 에 영구 편입된 8/8 상시 감시\" 는 실측과 다르다:")
    print("     prod-smoke.ps1·prod-smoke-py.py 둘 다 probe 7개뿐이고 trial/허니팟")
    print("     probe 는 0개다(grep 'trial|honeypot|website_url' 무매치) — 상시 감시는")
    print("     아직 없고, 지금까지는 이 일회성 스크립트가 유일한 공개구간 실측이다.")

    ok = sum(1 for _, o, _ in results if o)
    print(f"\n  RESULT: {ok}/{len(results)} PASS")
    return 0 if all(o for _, o, _ in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
