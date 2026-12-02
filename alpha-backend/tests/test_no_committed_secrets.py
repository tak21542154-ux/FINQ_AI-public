"""살아 있는 크리덴셜이 다시 저장소에 커밋되지 않는지 지키는 회귀 가드.

배경(2026-11-15 보안감사): 다음 네 값이 **실제 운영 비밀**인데 소스·문서 폴백으로
저장소에 커밋돼 있었다 — 카페24 라이선스 API 키, 라이브 DB 비밀번호, 텔레그램 봇
토큰 2종. 코드에서 지운 것과 별개로, 누군가(사람·에이전트)가 다시 기본값으로
되돌리면 조용히 재유출된다. 이 테스트는 그 재발을 저장소 경계에서 막는다.

★이 값들은 아직 회전되지 않았다★(`HANDOFF/11_보안감사_45건_대조_2026-11-15.md` §4 —
토니의 회전 작업이 아직 남아 있다). 그래서 이 파일은 **평문을 절대 담지 않는다** —
SHA-256 다이제스트만 쥐고, 추적 파일에서 같은 길이대의 토큰 모양 부분 문자열을
뽑아 해시를 대조한다. 평문을 테스트에 적으면 그 자체로 git 이력에 비밀을 다시
박아 넣는 꼴이라 본말이 전도된다.

검사 대상은 **git 이 추적하는 파일**이고, 설명·이력 문서(`*.md`)는 제외한다
(감사 보고서가 "무엇이 유출됐는지"를 값 없이는 말할 수 없으므로 값이 적힐 수 있다).
테스트 픽스처는 애초에 이 값들을 쓰지 않는다.
"""
from __future__ import annotations

import hashlib
import re
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]

# 회전 전 실제 운영 비밀값(2026-11-15 감사에서 발견)의 SHA-256 — 평문은 담지 않는다.
LEAKED_SECRET_HASHES = {
    "cafe24_api_key": "9dfac83612bf0aa19c6b4cc89daa29ee0ad01fe56632227339f836b2002e889",
    "live_db_password": "a48b0e9cb8ee17c10095d145a6f780bf409d7882ed568ba0ec58eccab44ed8c",
    "telegram_bot_1": "7c8e558fda97bf109a37a0cb2f148c8d988741606fc863f443a6cc7b0c1aab7",
    "telegram_bot_2": "171564f6799fb5acd55347513f9b7ab3572d57ba70baf5e19edd7021f3cf4d6",
}

# 네 값 모두 이 문자 집합 안의 연속 토큰이다(콜론·하이픈·느낌표 포함, 공백/개행 제외).
_TOKEN_RE = re.compile(r"[A-Za-z0-9_:!-]{8,}")


def _tracked_files() -> list[str]:
    out = subprocess.run(
        ["git", "ls-files", "-z"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if out.returncode != 0:
        pytest.skip("git 저장소가 아니다")
    return [p for p in out.stdout.split("\0") if p]


@pytest.mark.parametrize("name,expected_hash", sorted(LEAKED_SECRET_HASHES.items()))
def test_leaked_secret_not_committed(name: str, expected_hash: str) -> None:
    hits = []
    for rel in _tracked_files():
        if rel.endswith(".md"):
            continue
        path = REPO_ROOT / rel
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except (OSError, ValueError):
            continue
        for token in set(_TOKEN_RE.findall(text)):
            if hashlib.sha256(token.encode()).hexdigest() == expected_hash:
                hits.append(rel)
                break

    assert not hits, (
        f"{name} 값이 다시 커밋됐다: {hits}. "
        "환경변수/서버 전용 설정(alpha_env.php)으로만 두고, 이미 노출된 값은 발급처에서 회전해야 한다."
    )
