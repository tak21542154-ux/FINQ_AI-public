@echo off
chcp 65001 >nul
echo.
echo  ╔══════════════════════════════════════════════════╗
echo  ║   AlphaSystemBridge.exe 빌드                     ║
echo  ╚══════════════════════════════════════════════════╝
echo.
echo  Python + PyInstaller로 exe를 생성합니다.
echo  (1회만 실행하면 됩니다)
echo.

pip install pyinstaller pywin32 httpx --quiet
pyinstaller --onefile --name AlphaSystemBridge --console --hidden-import win32com --hidden-import win32com.client --hidden-import pythoncom bridge_server.py

echo.
echo  ✅ 빌드 완료!
echo  dist\AlphaSystemBridge.exe 파일이 생성되었습니다.
echo  이 파일을 알파시스템_설치.bat과 같은 폴더에 두세요.
echo.
pause
