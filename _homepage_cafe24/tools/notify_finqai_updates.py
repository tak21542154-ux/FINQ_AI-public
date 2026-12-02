#!/usr/bin/env python3
"""notify_finqai_updates.py — 핀큐AI 홈페이지 리뉴얼 업데이트를 텔레그램으로 발송.

대상: 알파시스템(한국ai투자센터) 사이트 **안의 핀큐AI 페이지 리뉴얼**(`_homepage_cafe24/`)
      관련 커밋만. 앱·백엔드 등 다른 영역 변경은 보내지 않는다.

중복 방지: 이미 보낸 커밋 SHA 를 `.ai-team/.telegram_sent_commits` 에 기록하고,
          다음 실행 때 **새 커밋만** 보낸다.

시크릿: 토큰은 `alpha-backend/.env` 에서 읽고 절대 출력하지 않는다.

사용:
  python _homepage_cafe24/tools/notify_finqai_updates.py            # 새 업데이트 발송
  python _homepage_cafe24/tools/notify_finqai_updates.py --dry-run  # 보낼 내용만 출력
  python _homepage_cafe24/tools/notify_finqai_updates.py --limit 20 # 훑을 커밋 범위
"""
from __future__ import annotations

import argparse
import html as _html
import io
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
STATE_DIR = os.path.join(ROOT, ".ai-team")
STATE_FILE = os.path.join(STATE_DIR, ".telegram_sent_commits")

# ★범위★ 알파시스템(한국ai투자센터) 사이트 안의 **핀큐AI 페이지 리뉴얼**만 알린다.
# 사이트 전반(index.php, 어드민 adm/*, 그누보드 코어 등)은 이 알림 대상이 아니다.
SCOPE_PATHS = [
    "_homepage_cafe24/finqai.php",   # 핀큐AI 랜딩 본체
    "_homepage_cafe24/fonts/",       # 랜딩용 self-host 폰트
    "_homepage_cafe24/sitemap.xml",  # 랜딩 노출용 SEO
    "_homepage_cafe24/robots.txt",
    "_homepage_cafe24/trial.php",    # 랜딩 CTA 의 전환 대상(무료체험 신청)
    "_homepage_cafe24/js/alpha-trial.js",
    # ★전환 동선의 일부인데 알림에서 빠져 있었다★ 87·88회차에 이 두 화면을 고쳤는데
    # 알림에는 「새 업데이트 없음」 으로 나갔다 — 진행 상황을 알림으로 보시는 분에게는
    # 그 회차가 통째로 없던 일이 된다.
    "_homepage_cafe24/download.php",  # 랜딩 CTA 의 또 다른 전환 대상(프로그램 받기)
    "_homepage_cafe24/consult.php",   # 상담 신청(71·72회차 동선)
    # ★같은 누락이 다시 있었다★ 188회차: doc/experience.php 가 헤더·푸터에서
    # 전 페이지가 링크하는 실제 무료체험 신청 경로(187회차 실측)임이 드러났는데
    # 이 목록에 없어 "죽은 백엔드로 신청이 새고 있었다" 는 고침이 알림 없이
    # 지나갈 뻔했다 — 87·88회차와 같은 실수를 반복하지 않는다.
    # doc/consultant.php 는 아직 라이브 미배포(187회차 기록)라 목록에 넣지 않는다
    # — 넣으면 손님이 못 보는 레포 전용 변경까지 "업데이트"로 알리게 된다.
    "_homepage_cafe24/doc/experience.php",
    # ★같은 누락이 세 번째★ 191회차: inc/header.php는 doc/experience.php가
    # 실제로 include하는 공용 헤더라 그 페이지의 손님 경험을 직접 바꾸는데
    # 목록에 없었다 — 모바일 메뉴가 Esc·링크클릭으로 안 닫히던 고침이 또
    # "새 업데이트 없음"으로 지나갈 뻔했다.
    "_homepage_cafe24/inc/header.php",
    # ★네 번째, 이번엔 라이브 여부부터 실측했다★ 195회차: 194회차가 배포한
    # 이 그누보드5 게시판 스킨은 실제 도달 경로를 못 찾아 목록에 안 넣었다.
    # 195회차가 `bo_table=online`("체험 및 상담 신청 글쓰기")으로 실제
    # 접속해 phone-hint·CAPTCHA가 정상 동작하는 것까지 확인한 뒤에야 넣는다
    # — 확인 전에 넣었으면 손님이 못 볼 수도 있는 변경을 "업데이트"로
    # 알렸을 자리다.
    "_homepage_cafe24/skin/board/res_online/write.skin.php",
]

TELEGRAM_API = "https://api.telegram.org/bot{token}/sendMessage"
MAX_LEN = 3800  # 텔레그램 4096 제한 여유


def _load_env() -> dict:
    env = {}
    path = os.path.join(ROOT, "alpha-backend", ".env")
    if os.path.exists(path):
        for line in io.open(path, encoding="utf-8", errors="ignore"):
            line = line.strip()
            if "=" in line and not line.startswith("#"):
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def _git(*args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace"
    ).stdout.strip()


def _sent() -> set:
    if not os.path.exists(STATE_FILE):
        return set()
    return {l.strip() for l in io.open(STATE_FILE, encoding="utf-8") if l.strip()}


def _mark_sent(shas: list) -> None:
    os.makedirs(STATE_DIR, exist_ok=True)
    with io.open(STATE_FILE, "a", encoding="utf-8") as f:
        for s in shas:
            f.write(s + "\n")


def collect(limit: int) -> list:
    """핀큐AI 홈페이지 범위를 건드린 미발송 커밋 목록(오래된 순)."""
    raw = _git("log", f"-{limit}", "--pretty=format:%H\t%h\t%ad\t%s", "--date=format:%m/%d %H:%M",
               "--", *SCOPE_PATHS)
    sent = _sent()
    out = []
    for line in raw.splitlines():
        parts = line.split("\t")
        if len(parts) < 4:
            continue
        full, short, date, subject = parts[0], parts[1], parts[2], "\t".join(parts[3:])
        if full in sent:
            continue
        files = [f for f in _git("show", "--name-only", "--pretty=format:", full).splitlines()
                 if f.strip() and any(sp in f for sp in SCOPE_PATHS)]
        out.append({"full": full, "short": short, "date": date, "subject": subject, "files": files})
    return list(reversed(out))


def _pretty(name: str) -> str:
    base = name.split("/")[-1]
    return {
        "finqai.php": "핀큐AI 랜딩",
        "sitemap.xml": "사이트맵",
        "robots.txt": "robots",
        "compliance_scan.py": "컴플라이언스 검사기",
        "trial.php": "무료체험 신청",
        "alpha-trial.js": "무료체험 신청",
        "download.php": "프로그램 다운로드",
        "consult.php": "상담 신청",
    }.get(base, base)


def _clean(subject: str) -> tuple:
    """커밋 제목 → (분류, 사람이 읽는 한 줄).

    개발 용어를 걷어내고 '뭐가 좋아졌는지'만 남긴다.
    """
    kind = "feat"
    m = re.match(r"^([a-z]+)(\([^)]*\))?:\s*(.*)$", subject)
    if m:
        kind, text = m.group(1), m.group(3)
    else:
        text = subject

    # 기술 꼬리표 제거: (추가 전용) (§178) (미달분만 수정) 등
    text = re.sub(r"\s*\((?:추가 전용|§178[^)]*|[^)]*수정|[^)]*금지|[^)]*전용)\)\s*$", "", text)
    # '— 상세설명' / ' - 상세설명' 뒤는 기술 설명이라 잘라낸다
    text = re.split(r"\s+[—–]\s+| - ", text)[0]
    # 남은 괄호 주석 제거
    text = re.sub(r"\s*\([^)]*\)\s*$", "", text).strip(" .·")
    return kind, text


# 사람에게 보여줄 때 쓰는 쉬운 이름(개발 용어 → 일상어)
_FRIENDLY = [
    (r"규칙 빌더 관심도.*비콘|관심도 비콘", "방문자가 고른 규칙을 집계하도록 연결"),
    (r"FAQ 구조화 데이터.*", "자주 묻는 질문이 검색결과에 잘 뜨도록 정리"),
    (r"robots\.txt.*sitemap|sitemap.*robots", "검색엔진이 핀큐AI 페이지를 찾도록 사이트맵 정비"),
    (r"접근성 색 대비.*", "잘 안 보이던 회색 글씨를 또렷하게"),
    (r"트레이딩 용어 설명 섹션.*", "RSI·골든크로스 같은 용어를 쉬운 말로 설명"),
    (r"전략 프리셋 → 규칙 빌더 연결|프리셋.*빌더", "전략 프리셋을 누르면 내 규칙으로 바로 불러오기"),
    (r"조건 옵션 5개 확장|빌더 옵션", "규칙 만들기 조건 추가(볼린저·MACD·추적손절 등)"),
    (r"인터랙티브 '?내 규칙 만들기'?.*", "'내 규칙 만들기' 추가 — 클릭으로 매매 규칙 조립"),
    (r"푸터 사업자정보.*", "사업자 정보(대표·등록번호·연락처) 표기"),
    (r"규칙 빌더 확장.*", "규칙을 링크로 공유하고 체험신청까지 연결"),
    (r"랜딩에서 만든 규칙을 무료체험.*|무료체험 페이지에 이어서 표시",
     "만든 규칙이 무료체험 신청 화면까지 그대로 이어짐"),
    (r"폰트 preload|dns-prefetch|폰트 로딩", "글자가 더 빨리 또렷하게 뜨도록 속도 개선"),
    (r"사업자정보|푸터 사업자", "사업자 정보(대표·등록번호·연락처) 표기"),
    (r"용어 설명 섹션", "RSI·골든크로스 같은 용어를 쉬운 말로 설명"),
]


def _friendly(text: str) -> str:
    for pat, nice in _FRIENDLY:
        if re.search(pat, text):
            return nice
    return text


def build_messages(commits: list) -> list:
    """길면 여러 메시지로 나눈다 — 잘라서 조용히 빠뜨리지 않는다."""
    msgs, chunk = [], []
    for c in commits:
        chunk.append(c)
        if len(build_message(chunk)) > MAX_LEN:
            chunk.pop()
            msgs.append(build_message(chunk))
            chunk = [c]
    if chunk:
        msgs.append(build_message(chunk))
    return msgs


def build_message(commits: list) -> str:
    added, fixed = [], []
    for c in commits:
        kind, text = _clean(c["subject"])
        line = "• " + _html.escape(_friendly(text))
        (fixed if kind in ("fix", "perf", "refactor") else added).append(line)

    when = commits[-1]["date"].split()[0] if commits else ""
    lines = [f"🧩 <b>핀큐AI 홈페이지 업데이트</b>  <i>{when}</i>", ""]
    if added:
        lines += ["✨ <b>새로 생긴 것</b>"] + _dedup(added) + [""]
    if fixed:
        lines += ["🔧 <b>고친 것</b>"] + _dedup(fixed) + [""]
    lines.append("👉 https://xn--ai-ro2im86dohhp4oltbovl.com/finqai.php")
    return chr(10).join(lines)


def _dedup(items: list) -> list:
    seen, out = set(), []
    for i in items:
        if i not in seen:
            seen.add(i); out.append(i)
    return out


def send(token: str, chat_id: str, text: str) -> bool:
    data = urllib.parse.urlencode({
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": "true",
    }).encode()
    try:
        req = urllib.request.Request(TELEGRAM_API.format(token=token), data=data)
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.load(r).get("ok", False)
    except Exception as e:
        print(f"발송 실패: {type(e).__name__}: {e}")
        return False


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--limit", type=int, default=40)
    ap.add_argument("--baseline", action="store_true",
                    help="미발송분을 발송하지 않고 보낸 것으로 표시(과거분 정리용)")
    ap.add_argument("--keep", type=int, default=0,
                    help="--baseline 시 최신 N건은 남겨 둔다(다음 실행에 발송)")
    ap.add_argument("--preview", type=int, default=0,
                    help="발송기록 무시하고 최근 N건으로 메시지 미리보기(발송 안 함)")
    args = ap.parse_args()

    if args.preview:
        raw = _git("log", f"-{args.preview}", "--pretty=format:%H	%h	%ad	%s",
                   "--date=format:%m/%d %H:%M", "--", *SCOPE_PATHS)
        prev = []
        for line in reversed(raw.splitlines()):
            parts = line.split("	")
            if len(parts) >= 4:
                prev.append({"full": parts[0], "short": parts[1], "date": parts[2],
                             "subject": "	".join(parts[3:]), "files": []})
        for t in build_messages(prev):
            print(t); print("-" * 40)
        return 0

    commits = collect(args.limit)
    if not commits:
        print("새 업데이트 없음 — 발송하지 않음")
        return 0

    if args.baseline:
        old = commits[:-args.keep] if args.keep else commits
        _mark_sent([c["full"] for c in old])
        print(f"과거분 {len(old)}건을 발송 없이 정리(남긴 것 {len(commits)-len(old)}건)")
        return 0

    texts = build_messages(commits)
    if args.dry_run:
        for t in texts:
            print(t)
            print("-" * 40)
        print(f"(미발송 커밋 {len(commits)}건 · 메시지 {len(texts)}통)")
        return 0

    env = _load_env()
    token = os.getenv("TELEGRAM_BOT_TOKEN") or env.get("TELEGRAM_BOT_TOKEN", "")
    chat_id = os.getenv("TELEGRAM_ALERT_CHAT_ID") or env.get("TELEGRAM_ALERT_CHAT_ID", "")
    if not token or not chat_id:
        print("ERROR: TELEGRAM_BOT_TOKEN / TELEGRAM_ALERT_CHAT_ID 미설정")
        return 2

    for t in texts:
        if not send(token, chat_id, t):
            print("일부 발송 실패 — 성공분까지만 기록하지 않고 중단(다음 실행에 재시도)")
            return 1
    _mark_sent([c["full"] for c in commits])
    print(f"발송 완료 — 커밋 {len(commits)}건 · 메시지 {len(texts)}통")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
