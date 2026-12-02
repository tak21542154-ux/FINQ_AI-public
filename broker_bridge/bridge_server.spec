# -*- mode: python ; coding: utf-8 -*-
"""
Alpha System Bridge - PyInstaller Spec
32비트 Python 3.9+ / PyQt5 환경에서 빌드
"""

import sys
import os

block_cipher = None

# PyQt5 경로 자동 감지
try:
    import PyQt5
    pyqt5_dir = os.path.dirname(PyQt5.__file__)
except ImportError:
    pyqt5_dir = ''

a = Analysis(
    ['bridge_server.py'],
    pathex=[],
    binaries=[],
    datas=[
        ('README.md', '.'),
    ],
    hiddenimports=[
        'PyQt5',
        'PyQt5.QtWidgets',
        'PyQt5.QtCore',
        'PyQt5.QAxContainer',
        'PyQt5.sip',
        'win32com',
        'win32com.client',
        'pythoncom',
        'pywintypes',
        'websockets',
        'websockets.server',
        'websockets.legacy',
        'websockets.legacy.server',
        'asyncio',
        'json',
        'queue',
        'threading',
        'argparse',
        'http.server',
        'urllib.parse',
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[
        'tkinter',
        'matplotlib',
        'numpy',
        'pandas',
        'scipy',
        'PIL',
        'cv2',
        'pytest',
        'unittest',
    ],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.zipfiles,
    a.datas,
    [],
    name='AlphaSystemBridge',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=True,               # 콘솔 출력 필요 (로그)
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon='alpha_icon.ico' if os.path.exists('alpha_icon.ico') else None,
    version_info=None,
)
