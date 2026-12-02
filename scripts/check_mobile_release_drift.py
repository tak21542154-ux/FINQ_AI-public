#!/usr/bin/env python3
"""폰에서 «고친 것이 고객에게 닿았는가» 를 잰다 (2026-09-17).

★왜 필요한가 — 실측★
  2026-09-17 13:4x 에 세어 보니, 마지막으로 만들어진 APK(`finqai-v1.0.6.apk`,
  2026-09-16 16:37)보다 **뒤에 들어온 폰 소스 커밋이 40건**이었다. 로그인 화면의
  빈 버튼, 「계좌를 연결하면」 오안내, 며칠 묵은 호가에 붙은 초록 「실시세」 배지 —
  전부 고쳐 놓고 **한 건도 고객에게 안 갔다.**

  그런데 아무 경보도 없었다. 전수 시험은 초록이고 `check_all` 도 통과한다 —
  둘 다 「소스가 맞는가」만 보기 때문이다. **「그 소스가 고객 손에 있는가」는
  아무도 안 봤다.** 백엔드에는 그 감시가 있다(`.ai-team/deploy-drift.ps1`).
  그 파일은 폰을 **일부러 뺐다** — 「폰은 배포 경로가 달라 매일 밀렸다고 울린다.
  울리는 감시는 곧 무시당한다」. 맞는 판단이다. 그래서 여기서는 **커밋 수를 안 센다.**

★무엇을 재나 — 세 숫자가 맞는지만 본다★
    ① 저장소가 말하는 버전   `alpha-mobile/app.config.ts` 의 `version`
    ② 실제로 만들어진 APK    `alpha-mobile/assets/onestore/finqai-vX.Y.Z.apk` 중 최신
    ③ 운영이 고객에게 알리는 버전  `GET {API}/download/version` 의 `latest_version`

  ①>② 면 **빌드가 밀렸다** — 버전만 올리고 APK 를 안 만들었다.
  ②>③ 면 **고지가 밀렸다** — APK 는 만들었는데 서버 `.env` 의 `APK_LATEST_VERSION`
        를 안 올려서, 고객은 새 버전이 나온 줄 **영영 모른다**(직배포는 스토어
        자동업데이트가 없고 OTA 도 `updates.enabled: false` 라 안 온다).

  ★이 신호는 시끄럽지 않다★ 누가 «버전을 올렸을 때만» 울린다. 평소 개발 중에는
  세 숫자가 같아 조용하다.

★모르면 막지 않는다(§178)★ ③ 은 네트워크가 필요하다. 못 받으면 「검사 못 함」이라
말하고 통과시킨다 — 판정할 근거가 없는데 막으면 그건 추측이다.

★종료코드는 «지금 고칠 수 있는가» 로 가른다★
  · **고지 밀림**(②>③) → `1`. 서버 `.env` 한 줄이라 **지금 고칠 수 있다.**
    그대로 두면 고객이 새 버전을 영영 모른다.
  · **빌드 밀림**(①>②) → `0` + ★경고★. EAS 계정(EXPO_TOKEN)이 없으면 아무도 못 고친다.
    이걸 `1` 로 두면 **모든 커밋에서 게이트가 빨개지고**, 곧 아무도 안 읽는다 —
    `deploy-drift.ps1` 이 폰을 뺀 이유가 바로 그것이다. 막지 않되 «크게» 적는다.

실행: python scripts/check_mobile_release_drift.py
종료코드 0 = 막을 일 없음(빌드 밀림은 경고) / 1 = 지금 고칠 수 있는 것이 밀렸다
"""
from __future__ import annotations

import json
import pathlib
import re
import sys
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parent.parent
APK_DIR = ROOT / "alpha-mobile" / "assets" / "onestore"
CONFIG = ROOT / "alpha-mobile" / "app.config.ts"
VERSION_URL = "https://api.krai.co.kr/download/version"
TIMEOUT = 8


def _parse(v: str | None) -> tuple[int, ...] | None:
    """'1.0.7' → (1, 0, 7). 모양이 다르면 None — 억지로 읽지 않는다."""
    if not v:
        return None
    m = re.fullmatch(r"v?(\d+)\.(\d+)\.(\d+)", v.strip())
    return tuple(int(g) for g in m.groups()) if m else None


def repo_version() -> str | None:
    """`app.config.ts` 의 `version: '1.0.7'`."""
    if not CONFIG.exists():
        return None
    m = re.search(r"""\bversion:\s*['"]([\d.]+)['"]""", CONFIG.read_text(encoding="utf-8"))
    return m.group(1) if m else None


def built_version() -> str | None:
    """만들어진 APK 중 가장 높은 버전. 파일이 없으면 None."""
    best: tuple[int, ...] | None = None
    best_name: str | None = None
    for p in APK_DIR.glob("finqai-v*.apk"):
        v = _parse(p.stem.replace("finqai-", ""))
        if v and (best is None or v > best):
            best, best_name = v, ".".join(str(x) for x in v)
    return best_name


def served_version() -> tuple[str | None, str | None]:
    """(운영이 알리는 버전, 못 받았으면 사유)."""
    try:
        with urllib.request.urlopen(VERSION_URL, timeout=TIMEOUT) as r:
            return (json.loads(r.read().decode("utf-8")).get("latest_version"), None)
    except Exception as e:  # noqa: BLE001 — 네트워크 실패는 판정 불가지 실패가 아니다
        return (None, f"{type(e).__name__}")


def main() -> int:
    repo, built = repo_version(), built_version()
    served, net_err = served_version()

    print(f"  저장소 {repo or '?'} · 빌드된 APK {built or '없음'} · 운영 고지 "
          f"{served or ('못 받음(' + (net_err or '?') + ')')}")

    if repo is None:
        print("  ★app.config.ts 에서 version 을 못 읽었다★ 경로가 바뀌었나?")
        return 1

    rv, bv, sv = _parse(repo), _parse(built), _parse(served)
    if rv is None:
        print(f"  ★저장소 버전 모양이 낯설다: {repo}★ 판정하지 않는다")
        return 1

    problems: list[str] = []   # 지금 고칠 수 있는 것 → 종료코드 1
    warnings: list[str] = []   # 자격증명이 있어야 고치는 것 → 크게 적되 막지 않는다

    if bv is None:
        print("  APK 가 하나도 없다 — 판정할 근거가 없어 건너뛴다")
    elif rv > bv:
        warnings.append(
            f"★빌드가 밀렸다★ 저장소는 {repo} 인데 만들어진 APK 는 {built} 다.\n"
            f"    버전만 올리고 APK 를 안 만들면 그 사이 고친 것이 **한 건도** 고객에게 안 간다.\n"
            f"    빌드: `.ai-team/build-apk.ps1` (EAS 계정 필요 — EXPO_TOKEN)"
        )

    if sv is None:
        print(f"  운영 고지는 못 받았다({net_err}) — 그 갈래는 판정하지 않는다")
    elif bv is not None and bv > sv:
        problems.append(
            f"★고지가 밀렸다★ APK 는 {built} 까지 있는데 운영은 {served} 를 알린다.\n"
            f"    서버 `.env` 의 `APK_LATEST_VERSION`·`APK_DOWNLOAD_URL` 을 같이 올려야 한다.\n"
            f"    안 올리면 고객은 새 버전이 나온 줄 **영영 모른다** — 직배포는 스토어\n"
            f"    자동업데이트가 없고 OTA 도 `updates.enabled: false` 라 안 온다."
        )

    for w in warnings:
        print()
        print(f"  {w}")

    if problems:
        print()
        for p in problems:
            print(f"  {p}")
        return 1

    if warnings:
        # ★막지 않는다★ 자격증명이 없으면 아무도 못 고치는 일이라, 여기서 게이트를
        #   빨갛게 만들면 «읽히지 않는 경보» 만 하나 늘어난다.
        print()
        print("  (이 갈래는 게이트를 막지 않는다 — 고칠 수 있는 사람이 따로 있다)")
        return 0

    print("  세 버전이 맞는다 — 고친 것이 고객에게 닿는 길이 끊기지 않았다")
    return 0


if __name__ == "__main__":
    sys.exit(main())
