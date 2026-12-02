"""가입 때 받은 적 없는 **자리채움 메일 주소**를 가리는 한 벌 (2026-10-03).

── 왜 생겼나 ───────────────────────────────────────────────────────────────
만료 안내를 보내는 세 갈래(`trial_expiry_scheduler` D-3 · D-1 · 만료 당일)는
모두 `if not already_sent and email:` 로 시작한다. 그 `email` 은 **언제나 참**이다 —
가입 경로가 비어 있는 칸을 **자동으로 채우기** 때문이다(소스로 셌다 · 추측 0건) ::

  · `auth.py:163`          `(data.email or "").strip() or f"{_local}@trial.alpha-system.local"`
  · `trial.py:440`·`:474`  `req.email or f"{phone}@trial.alpha.local"`
  · `admin_payment.py:192` `email=f"{username}@payment.alpha.local"`  ★돈을 낸 회원이다★

★`.local` 은 보낼 수 없는 주소다★ RFC 6762 가 예약한 TLD 라 SendGrid 가 바깥으로
내보낼 데가 없다 — 즉 저 셋에 걸린 고객의 만료 안내 **메일은 0통 도착한다.**
알림함·푸시는 온다(`notification_service.send_expiry_warning` 이 메일보다 **먼저**
`_save_expiry_inbox` 를 적고, `_fcm_push` 는 메일 결과를 안 본다).

★그런데 고객 화면은 그 반대로 말했다★ 폰 「내 라이선스」 맨 아래 한 줄
(`lib/licenseExpiryNotice.expiryNoticeText`)이 「메일 주소가 **등록되어 있어야**
받으실 수 있고」 라고 적었다. 저 셋에 걸린 고객은 주소가 **등록되어 있다** — 그래서
「나는 받는다」 로 읽고 메일함을 기다렸다. ★영영 오지 않는 메일이다.★

★`@payment.alpha.local` 이 가장 아프다★ 어드민이 만든 **유료** 회원이라, 갱신
안내 메일을 한 통도 못 받고 만료된다 — 10월 판매재개를 막는 자리다.

── 이 한 벌이 하는 일 ──────────────────────────────────────────────────────
주소가 저 자리채움 꼴인지만 가린다. ★주소 자체는 아무 데도 싣지 않는다★ — 읽는
쪽에 주는 것은 불리언 하나다(PII 를 화면·응답에 늘리지 않는다).

★모르면 침묵한다(§178)★ 빈 값·`None`·문자열이 아닌 값은 `False` 다 — 「보낼 수 없다」
고 단정하지 않는다. 그 회의 화면 글자는 종전과 한 글자도 다르지 않다.
"""

from __future__ import annotations

#: 가입 경로가 **자동으로 채워 넣는** 도메인. 전부 `.local`(RFC 6762 예약)이라
#: 바깥으로 나갈 수 없다. ★새 가입 경로가 생기면 여기에 더한다★ —
#: `tests/test_placeholder_email.py` 가 저장소를 훑어 빠진 도메인을 잡는다.
PLACEHOLDER_EMAIL_DOMAINS: tuple[str, ...] = (
    "trial.alpha-system.local",   # auth.py:163  — /api/auth/trial-signup
    "trial.alpha.local",          # trial.py:440·:474
    "payment.alpha.local",        # admin_payment.py:192 — ★유료 회원★
    "deleted.alpha-system.local",  # auth.py:332 — 탈퇴 마스킹(보낼 데가 없다)
    # ★아래 둘은 이 시험의 저장소 훑기가 찾아냈다 — 손으로 셀 때 빠뜨린 칸이다★
    "homepage.local",             # gnuboard_sso.py:111 — 카페24 홈페이지로 들어온 회원
    "migrated.finq.local",        # admin_members.py:333 — 이관 회원
)


def is_placeholder_email(email: object) -> bool:
    """그 주소가 **가입 경로가 지어 넣은 자리채움**인가.

    ★참이면 「메일은 0통 도착한다」 가 사실이다★ — 알림함·푸시는 그대로 온다.
    ★거짓은 「도착한다」 는 뜻이 아니다★ 오타·수신거부·스팸함은 여기서 알 수 없다.
      그래서 읽는 쪽은 이 값이 `False` 인 회에 **종전 글자를 그대로** 둔다(§178).
    """
    if not isinstance(email, str):
        return False
    local, sep, domain = email.strip().rpartition("@")
    if not sep or not local:
        return False
    return domain.lower() in PLACEHOLDER_EMAIL_DOMAINS
