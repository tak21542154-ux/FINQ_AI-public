"""
알파시스템 브릿지 EXE 빌드 스크립트
- PyInstaller로 단일 exe 생성
- Python 없이 실행 가능
- Windows에서 실행: python build_exe.py
"""
import subprocess
import sys

def build():
    cmd = [
        sys.executable, "-m", "PyInstaller",
        "--onefile",
        "--name", "AlphaSystemBridge",
        "--icon", "alpha_icon.ico",
        "--add-data", "README.md;.",
        "--hidden-import", "win32com",
        "--hidden-import", "win32com.client",
        "--hidden-import", "pythoncom",
        "--console",
        "bridge_server.py"
    ]
    subprocess.run(cmd, check=True)
    print("\n✅ 빌드 완료: dist/AlphaSystemBridge.exe")

if __name__ == "__main__":
    build()
