"""데스크톱 새 버전을 카페24 자동 업데이트 채널에 «한 번에» 올린다.

    python _homepage_cafe24/publish_desktop.py --dry-run   # 계획만 보여 준다(읽기만)
    python _homepage_cafe24/publish_desktop.py             # 실제로 올린다(사람이 실행)

★왜 (2026-11-14)★ 카페24 디스크가 가득 차 1.0.44·1.0.45 설치파일이 잘린 채 올라가
고객 자동 업데이트가 sha512 불일치로 실패했다(`552 Disk quota exceeded`). 버전마다
82MB 가 쌓이므로 올릴 때마다 옛 설치파일을 정리해야 같은 일이 안 생긴다.

하는 일(순서가 곧 안전장치다):
  1. 로컬 release/latest.yml 과 설치파일의 sha512 가 맞는지 먼저 본다.
  2. 서버 downloads/ 의 옛 설치파일을 지운다 — 이번 버전과 «직전 정상본 1개»(롤백용)만 남긴다.
     정상본 = 서버 크기가 50MB 이상인 것(잘린 파일은 롤백에 못 쓴다).
  3. 설치파일 → blockmap → FINQ-AI-Setup-latest.exe 순으로 올린다(서버 크기 대조·재시도).
     하나라도 실패하면 latest.yml 을 올리지 않고 멈춘다 — 고객이 잘린 파일을 받지 않게.
  4. 마지막에 latest.yml 을 올리고, 공개 URL 로 내려받아 sha512 를 대조한다.
"""
import argparse
import base64
import hashlib
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import deploy_cafe24 as d  # noqa: E402

RELEASE = os.path.join(HERE, "..", "alpha-desktop", "release")
REMOTE = "downloads"
INTACT_MIN = 50 * 1024 * 1024
VER_RE = re.compile(r"^FINQ-AI-Setup-(\d+)\.(\d+)\.(\d+)\.exe$")


def _sha512_b64(path: str) -> str:
    h = hashlib.sha512()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return base64.b64encode(h.digest()).decode()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="서버를 바꾸지 않고 계획만 출력")
    a = ap.parse_args()

    yml_path = os.path.join(RELEASE, "latest.yml")
    yml = open(yml_path, encoding="utf-8").read()
    ver = re.search(r"^version:\s*(\S+)", yml, re.M).group(1)
    exe_name = re.search(r"^path:\s*(\S+)", yml, re.M).group(1)
    want_sha = re.search(r"^sha512:\s*(\S+)", yml, re.M).group(1)
    exe = os.path.join(RELEASE, exe_name)
    blockmap = exe + ".blockmap"
    latest_exe = os.path.join(RELEASE, "FINQ-AI-Setup-latest.exe")
    for p in (exe, blockmap):
        if not os.path.exists(p):
            sys.exit(f"ERROR: 로컬 파일 없음 {p} — npm run build:win 을 먼저.")
    if _sha512_b64(exe) != want_sha:
        sys.exit("ERROR: 로컬 설치파일 sha512 가 latest.yml 과 다르다 — 다시 빌드하세요.")
    if not os.path.exists(latest_exe) or os.path.getsize(latest_exe) != os.path.getsize(exe):
        import shutil
        shutil.copyfile(exe, latest_exe)
    print(f"로컬 확인  {ver}  {exe_name}  {os.path.getsize(exe)} bytes · sha512 일치")

    ftp = d._connect()
    names = ftp.nlst(REMOTE)
    names = [n.split("/")[-1] for n in names]
    versions = []
    for n in names:
        m = VER_RE.match(n)
        if not m:
            continue
        size = d._remote_size(ftp, f"{REMOTE}/{n}") or 0
        versions.append((tuple(int(x) for x in m.groups()), n, size))
    cur = tuple(int(x) for x in ver.split("."))
    older = sorted([v for v in versions if v[0] < cur], reverse=True)
    keep = next((v for v in older if v[2] >= INTACT_MIN), None)
    delete = [v for v in versions if v[0] != cur and v is not keep]
    print(f"롤백용 보존  {keep[1] if keep else '(정상본 없음)'}")
    for v in delete:
        tag = "잘림" if v[2] < INTACT_MIN else "옛 버전"
        print(f"삭제 예정    {v[1]} ({v[2]} bytes · {tag}) + blockmap")
    print(f"업로드 예정  {exe_name} → blockmap → FINQ-AI-Setup-latest.exe → latest.yml")
    if a.dry_run:
        print("--dry-run — 서버는 바꾸지 않았습니다.")
        return 0

    for v in delete:
        d.cmd_rm(ftp, f"{REMOTE}/{v[1]}")
        d.cmd_rm(ftp, f"{REMOTE}/{v[1]}.blockmap")
    # cmd_put 은 서버 크기가 끝내 다르면 sys.exit 한다 → latest.yml 까지 가지 않는다.
    d.cmd_put(ftp, exe, f"{REMOTE}/{exe_name}")
    ftp = d._connect()
    d.cmd_put(ftp, blockmap, f"{REMOTE}/{exe_name}.blockmap")
    d.cmd_put(ftp, latest_exe, f"{REMOTE}/FINQ-AI-Setup-latest.exe")
    d.cmd_put(ftp, yml_path, f"{REMOTE}/latest.yml")
    try:
        ftp.quit()
    except Exception:  # noqa: BLE001
        pass

    print("── 고객 자리에서 검증 ──")
    return subprocess.call([sys.executable, os.path.join(HERE, "verify_desktop_update.py")])


if __name__ == "__main__":
    sys.exit(main())
