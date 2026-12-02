#!/usr/bin/env python3
"""핀큐AI 개발 업데이트 텔레그램 알림 — 새로 디벨롭된 것만 짧게 @alphasystem_page_bot 으로.

24시간 루프에서 주기적으로 호출한다.

중복 차단은 **시각 기준(watermark)** 이다. 마지막으로 처리한 커밋 시각을 적어 두고, 그보다
새 커밋만 본다. 예전엔 '보낸 SHA 목록'으로 걸렀는데, 목록 길이와 스캔 깊이가 어긋나면
과거 커밋이 "새 것"으로 되살아나 통째로 재발송됐다(2026-08-23 194건·103건 오발송).
watermark 는 그런 어긋남이 구조적으로 생기지 않는다.

상태 파일이 없으면 **아무것도 보내지 않고** 현재 시각만 찍는다. 처음 돌릴 때 과거 이력이
쏟아지는 사고를 원천 차단하기 위해서다.

메시지는 짧게 — 회장님이 한눈에 "아 이게 새로 됐구나" 알 수 있으면 된다.
커밋 타입/스코프/조문번호 같은 개발자 표기는 지우고 사람 말로만 남긴다.

사용법:
    python scripts/notify_dev_updates.py --dry-run   # 보낼 내용만 출력
    python scripts/notify_dev_updates.py             # 실제 발송

환경변수 (없으면 alpha-backend/.env 자동 로드):
    TELEGRAM_BOT_TOKEN      — @alphasystem_page_bot 토큰
    TELEGRAM_ALERT_CHAT_ID  — 수신 chat_id
"""
from __future__ import annotations

# ★윈도우 콘솔은 기본이 cp949★ 메시지에 '—' 같은 문자가 하나만 있어도
# 마지막 print 에서 UnicodeEncodeError 로 죽는다. 그때는 이미 발송·상태저장이
# 끝난 뒤라, 보내놓고 실패한 것처럼 보인다(2026-08-25 실제로 겪음).

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent          # E:\FINQ_AI (코드 루트 = git 루트, 2026-10-23 평탄화)
REPO = ROOT                                            # 단독 저장소라 둘이 같다 (옛 모노레포에선 ROOT.parent 였다)
ENV_FILE = ROOT / "alpha-backend" / ".env"
STATE_FILE = ROOT / ".dev_notify_state.json"

KST = timezone(timedelta(hours=9))

# 고객이 쓰는 제품 코드만 — 여기 안 건드린 커밋은 보고 대상이 아니다.
#
# ★_homepage_cafe24/ 는 일부러 뺐다★ 홈페이지는 별도 알림기
# `_homepage_cafe24/tools/notify_finqai_updates.py` 가 담당한다. 둘 다 같은 봇
# (TELEGRAM_BOT_TOKEN)·같은 채팅(TELEGRAM_ALERT_CHAT_ID)으로 보내므로, 여기에
# 홈페이지를 넣으면 같은 커밋이 두 번 간다. 담당 경계: 이쪽은 프로그램(앱·백엔드),
# 저쪽은 홈페이지.
PRODUCT_PATHS = (
    "alpha-backend/",
    "alpha-desktop/",
    "alpha-mobile/",
    "alpha-admin-web/",
    "alpha-web-trading/",
    "electron/",
)

# 보고 대상 타입만. docs/chore/ci/test 는 회장님께 보고할 "디벨롭"이 아니다.
# release 는 새 버전이 실제로 고객에게 나갔다는 뜻이라 가장 중요한 소식에 속한다.
REPORT_TYPES = {"feat", "fix", "perf", "refactor", "style", "release"}

# ★한글 접두어도 받는다★ 디벨롭 레인이 커밋 제목을 우리말로 쓰기 시작하면서
# **보고가 통째로 멈췄다.** 최근 200커밋을 세어 보니 `고침` 67 · `붙임` 35 인데
# 알림기가 인식한 것은 `fix` 4건뿐이었다(2026-09-06 회장님 지적: "왜 텔레그램으로
# 안 오지"). 정규식이 `^(\w+)` 라 한글 접두어를 아예 못 잡았다.
#
# 여기 더할 때는 **고객에게 알릴 변화인지**로 가른다. 작업 선언(`claim`)과
# 게시판 기록(`장부`)은 디벨롭이 아니라 진행 표시다 — 보내면 소음이 된다.
KO_REPORT = {
    "고침": "fix",      # 결함 수정
    "붙임": "feat",     # 없던 것을 붙임
    "개선": "perf",
    "정정": "fix",
}
KO_SKIP = {"장부", "claim", "claim 닫음", "게시판", "메모"}

#: ★보고에서 뺄 접두어를 «적어 둔다»★ 고객에게 알릴 변화가 아닌 것들만.
#: 여기 없는 접두어는 전부 제품 변경으로 본다 — 기본값이 「보고한다」이기 때문이다.
#: 새 관습이 생겨 보고가 멎는 일을 막으려면, 늘리는 쪽이 아니라 **이 목록**을 고쳐라.
SKIP_TYPES = {
    "docs", "chore", "ci", "test", "build", "wip", "revert", "merge",
    "backlog",          # `BACKLOG: 위 항목의 커밋 해시를 적는다` — 진행 장부
}

#: 제목에서 ⟪접두어⟫ 를 떼는 한 벌. `fix: …` `fix(web): …` `고침(핀큐AI)!: …`
#: 세 꼴을 같이 받는다 — group(1)이 접두어, group(3)이 본문이다.
#: ★한 벌로 두는 까닭★ 범위 괄호(`docs(backlog):`)를 떼는 자리가 두 곳으로
#: 갈라져 있었다 — 이 파일은 떼는데 시험(`test_notify_dev_updates_coverage`)은
#: `split(":")` 로 떼서 `docs(backlog)` 를 ⟪장부가 아니다⟫ 로 셌고, 레인이
#: 범위를 붙여 쓰기 시작한 뒤 ⟪보고율 51%⟫ 라는 ★없는 침묵⟫ 으로 전수를
#: 빨갛게 만들었다(2026-10-17). 두 쪽이 같은 상수를 쓰면 다시 갈라지지 않는다.
SUBJECT_RE = r"^([^:(!]+?)(?:\(([^)]*)\))?!?:\s*(.+)$"

MAX_LINES = 12          # 한 번에 이 이상은 안 보낸다 — 길면 안 읽힌다
TELEGRAM_LIMIT = 4096


def load_env() -> None:
    """alpha-backend/.env 를 환경변수에 머지 (기존 값 우선)."""
    if not ENV_FILE.exists():
        return
    for line in ENV_FILE.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, _, v = line.partition("=")
        k, v = k.strip(), v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def git(*args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=REPO, capture_output=True, text=True,
        encoding="utf-8", errors="replace",
    ).stdout.strip()


def load_state() -> dict | None:
    if not STATE_FILE.exists():
        return None
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None


def save_state(watermark: str, boundary: list[str] | None = None) -> None:
    """watermark + 경계 SHA 목록 저장.

    ★경계 SHA 가 왜 필요한가★ `git log --since=<t>` 는 **t 를 포함**한다. watermark 를
    최신 커밋 시각으로 찍으면 다음 회차에 그 커밋이 다시 잡혀 재발송된다(실제로 발생).
    그래서 이번에 훑은 SHA 를 함께 적어 두고 다음 회차에 걸러낸다. watermark 가 범위를
    좁히므로 이 목록은 항상 짧다 — 예전처럼 목록 길이에 의존하는 구조가 아니다.
    """
    STATE_FILE.write_text(
        json.dumps({"watermark": watermark,
                    "boundary": (boundary or [])[:200],
                    "updated": datetime.now(KST).isoformat()},
                   ensure_ascii=False, indent=1),
        encoding="utf-8",
    )


def _quotes_balanced(text: str) -> bool:
    """따옴표가 짝이 맞는가 — 자르고 나서 문장이 열린 채 끝나지 않는지 본다."""
    for a, b in (("‘", "’"), ("“", "”"), ("「", "」"), ("『", "』")):
        if text.count(a) != text.count(b):
            return False
    return text.count("'") % 2 == 0 and text.count('"') % 2 == 0


def humanize(subject: str) -> str | None:
    """커밋 제목 → 사람이 읽는 한 줄. 보고 대상이 아니면 None.

    ★기본값은 「보고한다」다★ (2026-09-17 뒤집음)
    여태는 «알아본 모양만» 보고하는 허용목록이었다. 그래서 커밋 제목 관습이 바뀔
    때마다 보고가 통째로 멎었고, 멎은 줄도 몰랐다 — 같은 병이 두 번 났다.
      · 2026-09-06 — 레인이 한글 접두어(`고침:`)를 쓰기 시작 → `fix` 4건만 인식.
        회장님이 「왜 텔레그램으로 안 오지」 하고 물어서야 알았다.
      · 2026-09-17 — 레인이 **접두어를 아예 안 쓰는** 평문 제목으로 옮겨감
        (`폰 로그인 화면의 「Google 로그인」이 …`). 다시 통째로 멎었다.
        실측: 09-16 이후 커밋 191건 중 **121건이 한 번도 안 갔다.**
    접두어 규칙을 또 하나 더하는 것은 세 번째 침묵을 예약하는 일이다. 그래서
    **커밋은 기본이 제품 변경**이고, 장부·진행표시만 «명시적으로» 뺀다.
    (경로 범위는 여기서 안 건드린다 — `collect` 의 `PRODUCT_PATHS` 가 그대로 가른다.)
    """
    # 접두어에 한글·공백이 들어갈 수 있다(`고침(핀큐AI):`, `PC 주문:`).
    m = re.match(SUBJECT_RE, subject)
    if not m:
        # ★접두어가 없다 = 평문 제목★ 이 저장소가 지금 쓰는 모양이다. 제품 변경으로 본다.
        return _finish("feat", subject.strip())
    head, desc = m.group(1).strip(), m.group(3).strip()
    ctype = head.lower()

    if head in KO_SKIP or ctype in KO_SKIP:
        return None
    if head in KO_REPORT:
        ctype = KO_REPORT[head]
    elif ctype not in REPORT_TYPES:
        # `PC 주문:` `폰 매수:` 처럼 화면 이름으로 시작하는 것도 제품 변경이다.
        #
        # ★「소문자 영단어면 개발용」이라는 눈치 규칙을 버렸다(2026-09-17)★
        #   그 규칙은 `PC:` 를 `.lower()` 한 `pc` 가 소문자 영단어라는 이유로
        #   **데스크톱 제품 변경 4건을 조용히 버렸다**(실측 — 09-16 이후).
        #   「PC: 코인 주문이 걸려 있는지를 볼 수 있게 한다」 같은 것들이다.
        #   무엇을 뺄지는 눈치가 아니라 **적어 둔 목록**으로 가른다.
        if ctype in SKIP_TYPES:
            return None
        ctype = "feat"
    return _finish(ctype, desc)


def _finish(ctype: str, desc: str) -> str | None:
    """타입이 정해진 뒤의 «문구 다듬기». 접두어가 있든 없든 여기를 똑같이 지난다."""
    # 개발자 표기 제거 — 조문번호(§178), 이슈번호(#40), 괄호 주석 꼬리
    desc = re.sub(r"\s*\(?§\d+\)?", "", desc)
    desc = re.sub(r"\s*\(#\d+\)", "", desc)
    # ' — 부연설명' 은 잘라 짧게. 단 **따옴표 안은 자르지 않는다** —
    # 제목이 화면에 뜨는 대시 문자 자체를 가리킬 때가 있다(실제 사례:
    # "주식 계좌의 '평가금액' — 가 왜 비었는지 말한다"). 그냥 자르면
    # "주식 계좌의 '평가금액'" 처럼 뜻이 잘린 채 나간다(2026-09-06 실측).
    #
    # ★앞부분이 문장으로 끝날 때만 자른다★ 따옴표 짝만 봐서는 부족했다 —
    #   "'평가금액' — 가 왜 비었는지" 는 따옴표가 맞는데도 잘려 나갔다.
    #   대시 뒤가 조사(가/를/은…)면 그건 부연이 아니라 문장의 일부다.
    m2 = re.match(r"^(.*?)\s*—\s*(.+)$", desc)
    if m2:
        head, tail = m2.group(1).rstrip(), m2.group(2).lstrip()
        aside = tail.startswith(("조각", "§")) or bool(re.match(r"^[a-zA-Z(]", tail))
        sentence_end = head.endswith(("다", "음", "함", "기", ".", "다.", "됨"))
        if (aside or sentence_end) and _quotes_balanced(head):
            desc = head
    desc = desc.strip(" .")

    if ctype == "release":
        # release 제목은 보통 "1.0.31 — 무엇무엇" 이라 위에서 꼬리를 자르면 버전만
        # 남아 "· 1.0.31" 이 된다. 그것만 보면 무슨 일인지 알 수 없으니 문장으로 만든다.
        ver = re.match(r"v?(\d+\.\d+\.\d+)", desc)
        return f"새 버전 {ver.group(1)} 배포 — 앱이 자동으로 업데이트됩니다" if ver else desc

    # '~던 문제' 는 그대로 두면 자연스럽다. 수정/개선 어미만 정리.
    if ctype == "fix" and not desc.endswith(("수정", "문제", "해결")):
        desc += " 수정"
    elif ctype == "perf" and not desc.endswith(("개선", "문제")):
        desc += " 개선"
    return desc or None


def collect(since_iso: str, boundary: list[str]) -> tuple[list[str], str | None, list[str]]:
    """(보고 줄 목록, 새 watermark, 이번에 훑은 SHA). 새 커밋이 없으면 watermark 는 None."""
    seen = set(boundary)
    all_shas = [s for s in git("log", "--format=%H", f"--since={since_iso}").splitlines() if s]
    shas = [s for s in all_shas if s not in seen]   # 경계에서 겹치는 것 제거
    if not shas:
        return [], None, all_shas

    lines: list[str] = []
    for sha in shas:
        subject = git("log", "-1", "--format=%s", sha)
        if not subject or subject.startswith("Merge "):
            continue
        text = humanize(subject)
        if not text:
            continue
        files = git("show", "--name-only", "--format=", sha).splitlines()
        if not any(f.startswith(PRODUCT_PATHS) for f in files if f):
            continue
        lines.append(text)

    lines.reverse()                     # 오래된 것부터
    newest = git("log", "-1", "--format=%cI", all_shas[0])
    return lines, (newest or None), all_shas


def build_message(lines: list[str]) -> str:
    now = datetime.now(KST).strftime("%-m/%-d %H:%M" if os.name != "nt" else "%m/%d %H:%M")
    shown, extra = lines[:MAX_LINES], len(lines) - MAX_LINES
    body = "\n".join(f"· {t}" for t in shown)
    if extra > 0:
        body += f"\n· 외 {extra}건"
    msg = f"핀큐AI 업데이트 · {now}\n\n{body}"
    return msg[:TELEGRAM_LIMIT]


def send(msg: str) -> tuple[bool, str]:
    token = os.getenv("TELEGRAM_BOT_TOKEN", "")
    chat_id = os.getenv("TELEGRAM_ALERT_CHAT_ID", "")
    if not token or not chat_id:
        return False, "TELEGRAM_BOT_TOKEN / TELEGRAM_ALERT_CHAT_ID 미설정"

    data = urllib.parse.urlencode({
        "chat_id": chat_id, "text": msg, "disable_web_page_preview": "true",
    }).encode()
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendMessage", data=data)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            body = json.load(r)
        return bool(body.get("ok")), str(body.get("description") or "ok")
    except Exception as e:  # noqa: BLE001 — 알림 실패가 루프를 죽이면 안 된다
        return False, f"{type(e).__name__}: {e}"


def main() -> int:
    for _stream in (sys.stdout, sys.stderr):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="발송 없이 내용만 출력")
    ap.add_argument("--simulate", action="store_true",
                    help="텔레그램 호출만 건너뛰고 상태 전이는 실제와 동일 "
                         "(중복 검증용 — ★대기 중인 업데이트를 먹는다★)")
    args = ap.parse_args()

    load_env()
    state = load_state()

    if state is None or not state.get("watermark"):
        # 첫 실행 — 과거를 쏟아내지 않는다. 기준선만 긋고 끝.
        now = datetime.now(timezone.utc).isoformat()
        if not args.dry_run:
            save_state(now, git("log", "--format=%H", "-n", "50").splitlines())
        print("초기화 완료 — 기준선만 설정. 다음 회차부터 새 커밋만 발송한다.")
        return 0

    lines, newest, scanned = collect(state["watermark"], state.get("boundary", []))
    if not lines:
        if newest and not args.dry_run:
            save_state(newest, scanned)   # 보고 대상은 없어도 기준선은 전진시킨다
        print("새 업데이트 없음 — 발송 생략")
        return 0

    msg = build_message(lines)

    if args.dry_run:
        print("--- 발송 예정 (dry-run) ---")
        print(msg)
        print(f"--- {len(lines)}건, {len(msg)}자 ---")
        return 0

    ok, detail = (True, "simulate") if args.simulate else send(msg)
    if ok:
        save_state(newest or datetime.now(timezone.utc).isoformat(), scanned)
        if args.simulate:
            # ★먹은 것을 밝힌다★ simulate 는 보내지 않고 기준선만 전진시킨다.
            # 즉 여기 나온 항목들은 **영영 발송되지 않는다.** 발송 직전 점검용으로
            # 쓰다가 진짜 보고를 삼킨 적이 있어(2026-08-25), 되살리는 법까지 적는다.
            print(f"모의 발송 완료 — {len(lines)}건")
            print("  ※ 이 항목들은 실제로 발송되지 않았고 기준선만 전진했다.")
            print(f"  ※ 되살리려면 {STATE_FILE.name} 의 watermark 를 직전 커밋 시각으로")
            print("     되돌리고 boundary 에서 해당 SHA 를 뺀 뒤 다시 실행할 것.")
        else:
            print(f"발송 완료 — {len(lines)}건")
        return 0

    # 실패 시 watermark 를 전진시키지 않는다 — 다음 회차에 다시 시도해야 누락이 없다.
    print(f"발송 실패 — {detail}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
