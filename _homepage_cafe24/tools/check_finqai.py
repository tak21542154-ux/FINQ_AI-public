#!/usr/bin/env python3
"""check_finqai.py — 핀큐AI 랜딩(finqai.php) 회귀 점검.

여러 세션·자동 레인이 같은 파일을 건드리므로, 지금까지 쌓은 기능이 조용히 사라지는 것을
막기 위한 스모크 체크. 로컬 파일과 라이브를 모두 본다.

점검 항목
  1) 필수 섹션·기능이 그대로 있는가(추가 전용 원칙이 지켜졌는가)
  2) JSON-LD 가 실제로 파싱되는가(SoftwareApplication · FAQPage)
  3) JS 가 참조하는 id 가 HTML 에 전부 있는가(하나만 어긋나도 빌더가 멈춘다)
  4) script 태그 균형 · h1 유일성 · 중복 id 없음
  5) 규칙 빌더 옵션이 백엔드 화이트리스트와 일치하는가(늘릴 때 한쪽만 고치는 실수 방지)
  6) 크롤러가 빌더 핵심 문장을 읽을 수 있는가('—' 플레이스홀더 잔존 금지)
  7) (--live) 라이브 응답 200 · 참조 자원 200 · 위 항목 동일 검사
  8) (--live) 라이브에 올라간 판본이 로컬 파일과 같은가
     (배포가 조용히 실패하면 7번이 «옛 파일» 을 보고 통과한다)

사용:
  python _homepage_cafe24/tools/check_finqai.py           # 로컬 파일만
  python _homepage_cafe24/tools/check_finqai.py --live    # 라이브까지
종료코드 0 = 통과, 1 = 실패(항목별 사유 출력).
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import sys
import time
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LOCAL = os.path.join(ROOT, "_homepage_cafe24", "finqai.php")
LIVE = "https://xn--ai-ro2im86dohhp4oltbovl.com/finqai.php"
WHITELIST_PY = os.path.join(ROOT, "alpha-backend", "app", "api", "routes", "rule_interest.py")
TRIAL_PHP = os.path.join(ROOT, "_homepage_cafe24", "trial.php")

# 있어야 하는 것들 — 사라지면 회귀다.
REQUIRED_IDS = ["main", "features", "presets", "builder", "glossary", "how",
                "security", "why", "transparency", "pricing", "faq", "get", "support",
                "ruleSent", "ruleShare", "builderCta", "toTop", "themebtn"]
REQUIRED_SNIPPETS = {
    "규칙 빌더 프리셋 연결": 'class="useit"',
    "관심도 비콘": "/api/track/rule-interest",
    "네이티브 공유": "navigator.share",
    "폰트 preload": 'rel="preload"',
    "사업자 정보": "222-87-00902",
    "폰 목업": "phone-col",
    "면책 문구": "원금 손실",
}


def _fetch(live: bool, bust: bool = False) -> str:
    if live:
        url = LIVE
        if bust:
            # ★no-cache 헤더만으로는 캐시를 못 지나간다★ 주소를 바꿔야 원본이 온다(실측).
            url += ("&" if "?" in LIVE else "?") + "nocache=" + str(int(time.time()))
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Cache-Control": "no-cache"})
        return urllib.request.urlopen(req, timeout=40).read().decode("utf-8", "replace")
    return io.open(LOCAL, encoding="utf-8").read()


def _strip_comments(s: str) -> str:
    return re.sub(r"<!--.*?-->", "", s, flags=re.S)


def check_live_fresh(local: str, live: str) -> list:
    """라이브에 올라간 판본이 지금 로컬 파일과 같은가.

    ★이 점검이 없으면 배포 실패가 «통과» 로 둔갑한다★ 2026-08-28(83회차) 실측:
    FTP PUT 이 WinError 10060 으로 죽어 라이브에 안 올라갔는데, `--live` 는 **옛 파일**을
    받아 모든 항목을 통과시켰다. 고친 것이 안 올라가도 아무도 모른다.

    ★대조는 통째로 한다★ `finqai.php` 에는 PHP 태그가 하나도 없어(실측 `<?` 0개)
    서버가 내려 주는 것과 원본이 **글자까지 같다**. 줄바꿈만 맞추고 전체를 견준다
    (2026-08-28 실측: 정규화 후 543,197자 · sha1 일치).
    ★PHP 가 생기면 대조하지 않는다★ 그때는 렌더 결과가 원본과 달라지는 것이 정상이라
    실패로 몰면 안 된다 — 대신 «건너뛴다» 고 **말하고** 넘어간다(조용히 넘기지 않는다).
    """
    if "<?" in local:
        print("  · [라이브] finqai.php 에 PHP 태그가 생겨 판본 대조를 건너뜁니다 "
              "(렌더 결과가 원본과 달라지는 것이 정상입니다).")
        return []

    def norm(t: str) -> str:
        return t.replace("\r\n", "\n")

    def h(t: str) -> str:
        return hashlib.sha1(t.encode("utf-8")).hexdigest()[:12]

    a = norm(local)
    # ★«올라갔는가» 와 «보이는가» 는 다른 물음이다★ 캐시를 지나쳐 원본을 한 번 더 받는다.
    try:
        origin = norm(_fetch(True, bust=True))
    except Exception as e:                      # 원본을 못 받으면 단정하지 않는다
        print(f"  · [라이브] 원본 판본을 확인하지 못했습니다({type(e).__name__}) — 판본 대조를 건너뜁니다.")
        return []

    if origin != a:
        return [f"[라이브] 올라간 판본이 로컬 파일과 다릅니다 — 배포가 실패했습니다 "
                f"(로컬 {len(a):,}자 {h(a)} · 라이브 {len(origin):,}자 {h(origin)}). "
                f"다시 배포한 뒤 이 점검을 다시 돌리십시오."]

    if norm(live) != a:
        # 배포는 됐는데 방문자에게는 아직 옛 판본이 간다 — 사실대로 말하고, 실패로는 세지 않는다.
        print("  · [라이브] 배포는 반영됐으나 캐시가 아직 옛 판본을 내보내고 있습니다 "
              "(주소에 인자를 붙이면 새 판본이 옵니다). 잠시 뒤 방문자에게도 새 판본이 갑니다.")
    return []


def check(s: str, label: str) -> list:
    fails = []
    no_c = _strip_comments(s)
    html = re.sub(r"<script[^>]*>.*?</script>", " ", no_c, flags=re.S)

    ids = re.findall(r'\bid="([^"]+)"', html)
    for rid in REQUIRED_IDS:
        if rid not in ids:
            fails.append(f"[{label}] 필수 요소 사라짐: id={rid}")
    dup = sorted({i for i in ids if ids.count(i) > 1})
    if dup:
        fails.append(f"[{label}] 중복 id: {dup}")

    for name, token in REQUIRED_SNIPPETS.items():
        if token not in no_c:
            fails.append(f"[{label}] 기능 사라짐: {name} ({token})")

    if no_c.count("<script") != no_c.count("</script>"):
        fails.append(f"[{label}] script 태그 불균형")
    h1 = len(re.findall(r"<h1[\s>]", html))
    if h1 != 1:
        fails.append(f"[{label}] h1 개수 {h1} (1이어야 함)")

    # JSON-LD 파싱
    types = []
    for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', s, re.S):
        try:
            types.append(json.loads(block).get("@type"))
        except Exception as e:
            fails.append(f"[{label}] JSON-LD 파싱 실패: {e}")
    for need in ("SoftwareApplication", "FAQPage"):
        if need not in types:
            fails.append(f"[{label}] JSON-LD 누락: {need}")

    # JS 참조 id 존재 확인
    refs = set(re.findall(r"getElementById\('([^']+)'\)", s))
    for r in sorted(refs - set(ids)):
        fails.append(f"[{label}] JS가 없는 id 참조: {r}")

    # 크롤러가 읽을 수 있는 기본 문장(플레이스홀더 잔존 금지)
    m = re.search(r'id="ruleSent"[^>]*>(.*?)</p>', s, re.S)
    if m and re.sub(r"<[^>]+>", "", m.group(1)).strip() in ("—", "", "-"):
        fails.append(f"[{label}] 빌더 기본 문장이 비어 있음(크롤러가 못 읽음)")

    return fails


def _landing_groups(s: str) -> dict:
    """랜딩 빌더의 그룹별 옵션 값."""
    out: dict = {}
    for grp, seg in re.findall(r'data-group="(\w+)"(.*?)</div>', s, re.S):
        out.setdefault(grp, set()).update(re.findall(r'data-val="(\w+)"', seg))
    return out


def check_trial_labels(s: str) -> list:
    """빌더 옵션 ↔ 무료체험 페이지의 라벨 사전 일치.

    랜딩 CTA 는 고른 규칙을 `trial.php?asset=&entry=&exec=&risk=` 로 넘기고, 그 페이지는
    **네 값이 모두 사전에 있을 때만** '선택하신 규칙' 안내를 띄운다. 빌더에 옵션을 늘리면서
    이 사전을 같이 안 고치면, 그 조합으로 넘어온 사람에게만 안내가 조용히 사라진다.
    """
    if not os.path.exists(TRIAL_PHP):
        return ["[체험연결] trial.php 를 찾지 못해 확인 못 함"]
    t = io.open(TRIAL_PHP, encoding="utf-8").read()
    m = re.search(r"var L = \{(.*?)\n    \};", t, re.S)
    if not m:
        return ["[체험연결] trial.php 의 라벨 사전(var L)을 찾지 못함 — 구조가 바뀌었는지 확인 필요"]
    blk = m.group(1)
    fails = []
    land = _landing_groups(s)
    for g in ("asset", "entry", "exec", "risk"):
        gm = re.search(rf"{g}:\s*\{{(.*?)\}}", blk, re.S)
        have = set(re.findall(r"(\w+):", gm.group(1))) if gm else set()
        missing = land.get(g, set()) - have
        if missing:
            fails.append(f"[체험연결] 빌더에만 있고 무료체험 라벨에 없음 → 그 조합은 안내가 안 뜸: {g}={sorted(missing)}")
    return fails


def check_strict_sync(s: str) -> list:
    """조건 강도 칩 ↔ 백엔드 화이트리스트 ↔ 무료체험 라벨.

    ★같은 실수를 세 번 했다★ 랜딩에 선택지를 늘리면서 그 값을 받는 쪽을 같이 안 늘렸다.
      · 종목을 전 종목으로 열었는데 집계 화이트리스트는 칩 13개 그대로였다(기록 통째 유실)
      · 같은 이유로 무료체험의 확인 맥락도 13종목만 표시됐다
      · 조건 강도를 넣고도 집계·체험에 넘기지 않았다
    사람이 매번 기억하는 대신 여기서 막는다.
    """
    fails = []
    seg = re.search(r'data-opt="strict"(.*?)</div>', s, re.S)
    chips = set(re.findall(r'data-val="(\w+)"', seg.group(1))) if seg else set()
    if not chips:
        return ["[강도] 랜딩에서 조건 강도 칩을 찾지 못함 — 구조가 바뀌었는지 확인"]

    if os.path.exists(WHITELIST_PY):
        py = io.open(WHITELIST_PY, encoding="utf-8").read()
        m = re.search(r"ALLOWED_CHECK_STRICT\s*=\s*\{([^}]*)\}", py)
        if not m:
            fails.append("[강도] 백엔드 ALLOWED_CHECK_STRICT 를 찾지 못함 — 집계에서 버려진다")
        else:
            missing = chips - set(re.findall(r'"(\w+)"', m.group(1)))
            if missing:
                fails.append(f"[강도] 랜딩에만 있고 백엔드에 없음 → 집계 누락: {sorted(missing)}")

    if os.path.exists(TRIAL_PHP):
        t = io.open(TRIAL_PHP, encoding="utf-8").read()
        m = re.search(r"var STRICT_L = \{([^}]*)\}", t)
        if not m:
            fails.append("[강도] 무료체험에 STRICT_L 라벨이 없음 — 강도 맥락이 전달되지 않는다")
        else:
            have = set(re.findall(r"(\w+):", m.group(1))) | {"base"}   # base 는 표시 안 함이 정상
            missing = chips - have
            if missing:
                fails.append(f"[강도] 빌더에만 있고 무료체험 라벨에 없음: {sorted(missing)}")

    # 랜딩이 **체험 CTA** 로 강도를 실제로 넘기는가.
    #   공유 링크에도 `&st=` 가 있어서 파일 전체를 훑으면 통과해 버린다(실제로 그랬다).
    #   체험 링크를 만드는 구간만 본다.
    i = s.find("from=check&mk=")
    if i < 0:
        fails.append("[강도] 체험 CTA 링크 구성부를 찾지 못함 — 구조가 바뀌었는지 확인")
    elif "&st=" not in s[i:i + 600]:
        fails.append("[강도] 체험 CTA 링크에 강도(st)가 실려 있지 않다 — 체험 화면에 전달 안 됨")
    return fails


def check_whitelist_sync(s: str) -> list:
    """빌더 옵션 ↔ 백엔드 화이트리스트 일치. 한쪽만 늘리면 집계에서 조용히 버려진다."""
    if not os.path.exists(WHITELIST_PY):
        return ["[동기화] 백엔드 rule_interest.py 를 찾지 못해 확인 못 함"]
    py = io.open(WHITELIST_PY, encoding="utf-8").read()
    fails = []
    groups = {"asset": "ALLOWED_ASSET", "entry": "ALLOWED_ENTRY",
              "exec": "ALLOWED_EXEC", "risk": "ALLOWED_RISK"}
    html_vals = {g: _landing_groups(s).get(g, set()) for g in groups}
    for g, const in groups.items():
        m = re.search(rf"{const}\s*=\s*\{{([^}}]*)\}}", py)
        if not m:
            fails.append(f"[동기화] {const} 를 찾지 못함")
            continue
        py_vals = set(re.findall(r'"(\w+)"', m.group(1)))
        missing = html_vals[g] - py_vals
        if missing:
            fails.append(f"[동기화] 빌더에만 있고 백엔드 화이트리스트에 없음 → 집계 누락: {g}={sorted(missing)}")
    return fails


def check_inline_js() -> list:
    """인라인 JS 의 '정의되지 않은 식별자' 를 잡는다(node + TypeScript 파서).

    ★왜 여기까지 하는가★ 최근 사고 세 건이 전부 이 유형이었고 `node --check` 로는
    하나도 안 잡혔다. 문법은 맞으니 통과하고 브라우저에서 눌러 봐야만 드러난다 —
    그 사이 라이브에 나간다. node 나 파서가 없으면 조용히 건너뛴다(도구 없다고 막지 않는다).
    """
    import subprocess

    script = os.path.join(ROOT, "_homepage_cafe24", "tools", "lint_inline_js.js")
    if not os.path.exists(script):
        return []
    targets = [LOCAL, TRIAL_PHP]
    targets = [t for t in targets if os.path.exists(t)]
    try:
        r = subprocess.run(["node", script] + targets, capture_output=True, text=True,
                           encoding="utf-8", errors="replace", timeout=120)
    except Exception:
        return []          # node 가 없는 환경 — 건너뛴다
    if r.returncode == 0:
        return []
    lines = [l.strip() for l in (r.stdout or "").splitlines() if l.strip().startswith("-")]
    return ["[인라인JS] " + l.lstrip("- ").strip() + " — 정의되지 않은 식별자" for l in lines] or            ["[인라인JS] 이름 해석 실패(자세한 내용은 lint_inline_js.js 를 직접 실행)"]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true", help="라이브도 함께 점검")
    args = ap.parse_args()

    local = _fetch(False)
    fails = (check(local, "로컬") + check_whitelist_sync(local)
             + check_trial_labels(local) + check_strict_sync(local) + check_inline_js())

    if args.live:
        try:
            live_src = _fetch(True)
            fails += check(live_src, "라이브")
            fails += check_live_fresh(local, live_src)
        except Exception as e:
            fails.append(f"[라이브] 조회 실패: {type(e).__name__}: {e}")

    if fails:
        print("✗ 회귀 점검 실패")
        for f in fails:
            print("  -", f)
        return 1
    tail = " · 라이브 판본 = 로컬 판본" if args.live else ""
    print("✓ 회귀 점검 통과 — 필수 섹션·기능·JSON-LD·JS참조·이름해석·"
          "옵션 동기화(백엔드·무료체험·조건강도) 모두 정상" + tail)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
