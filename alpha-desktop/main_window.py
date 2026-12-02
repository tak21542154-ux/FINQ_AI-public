"""
알파시스템 데스크톱 클라이언트 - 메인 윈도우
PyQt6 기반

2026-05-25 개선:
- 라이센스 만료 카운트다운 헤더
- 실시간 매매 성과 위젯
- 페이퍼 트레이딩 모드
"""
from PyQt6.QtWidgets import (
    QMainWindow, QWidget, QVBoxLayout, QHBoxLayout, 
    QLabel, QPushButton, QFrame, QStackedWidget
)
from PyQt6.QtCore import Qt, QTimer, pyqtSignal
from PyQt6.QtGui import QFont, QColor, QPalette
from datetime import datetime, timedelta
import requests


class LicenseHeaderWidget(QFrame):
    """
    라이센스 만료 카운트다운 헤더
    - D-7 이내: 노란색 경고
    - D-3 이내: 주황색 주의
    - D-1 이내: 빨간색 긴급
    - 만료됨: 회색 비활성화
    """
    
    def __init__(self, parent=None):
        super().__init__(parent)
        self.license_end_date = None
        self.setup_ui()
        
        # 1시간마다 갱신
        self.timer = QTimer()
        self.timer.timeout.connect(self.update_license_status)
        self.timer.start(3600000)  # 1시간
    
    def setup_ui(self):
        layout = QHBoxLayout()
        layout.setContentsMargins(20, 10, 20, 10)
        
        # 좌측: 라이센스 정보
        self.label_status = QLabel("라이센스 확인 중...")
        self.label_status.setFont(QFont("나눔고딕", 11, QFont.Weight.Bold))
        
        self.label_countdown = QLabel("")
        self.label_countdown.setFont(QFont("나눔고딕", 14, QFont.Weight.Bold))
        
        layout.addWidget(self.label_status)
        layout.addWidget(self.label_countdown)
        layout.addStretch()
        
        # 우측: 갱신 버튼
        self.btn_renew = QPushButton("🔄 갱신하기")
        self.btn_renew.setStyleSheet("""
            QPushButton {
                background-color: #4CAF50;
                color: white;
                border: none;
                border-radius: 8px;
                padding: 8px 20px;
                font-size: 12px;
                font-weight: bold;
            }
            QPushButton:hover {
                background-color: #45a049;
            }
        """)
        self.btn_renew.clicked.connect(self.open_renew_page)
        layout.addWidget(self.btn_renew)
        
        self.setLayout(layout)
        self.setFrameShape(QFrame.Shape.StyledPanel)
    
    def set_license_end_date(self, end_date_str: str):
        """
        API로부터 받은 만료일 설정
        end_date_str: "2026-06-15T23:59:59"
        """
        try:
            self.license_end_date = datetime.fromisoformat(end_date_str.replace('Z', '+00:00'))
            self.update_license_status()
        except Exception as e:
            self.label_status.setText("⚠️ 라이센스 정보 오류")
    
    def update_license_status(self):
        """카운트다운 갱신 + 색상 변경"""
        if not self.license_end_date:
            return
        
        now = datetime.now()
        delta = self.license_end_date - now
        days_left = delta.days
        hours_left = delta.seconds // 3600
        
        # 텍스트 생성
        if days_left < 0:
            # 만료됨
            self.label_status.setText("❌ 라이센스 만료됨")
            self.label_countdown.setText("")
            self.setStyleSheet("background-color: #E0E0E0; border-left: 5px solid #9E9E9E;")
            self.btn_renew.setText("🔄 재구매하기")
        
        elif days_left == 0:
            # 오늘 만료
            self.label_status.setText("🚨 오늘 만료!")
            self.label_countdown.setText(f"{hours_left}시간 남음")
            self.setStyleSheet("background-color: #FFEBEE; border-left: 5px solid #F44336;")
        
        elif days_left <= 3:
            # 3일 이내
            self.label_status.setText("⚠️ 만료 임박")
            self.label_countdown.setText(f"D-{days_left}")
            self.setStyleSheet("background-color: #FFF3E0; border-left: 5px solid #FF9800;")
        
        elif days_left <= 7:
            # 7일 이내
            self.label_status.setText("📌 갱신 기간")
            self.label_countdown.setText(f"D-{days_left}")
            self.setStyleSheet("background-color: #FFFDE7; border-left: 5px solid #FFC107;")
        
        else:
            # 정상
            self.label_status.setText("✅ 정상 이용 중")
            self.label_countdown.setText(f"{days_left}일 남음")
            self.setStyleSheet("background-color: #E8F5E9; border-left: 5px solid #4CAF50;")
    
    def open_renew_page(self):
        """갱신 페이지 열기"""
        import webbrowser
        webbrowser.open("https://alphasystem.co.kr/renew")


class PerformanceWidget(QFrame):
    """
    실시간 매매 성과 위젯
    - 당일 손익
    - 누적 손익
    - 승률
    - 실현/미실현 구분
    """
    
    def __init__(self, parent=None):
        super().__init__(parent)
        self.setup_ui()
        
        # 10초마다 갱신
        self.timer = QTimer()
        self.timer.timeout.connect(self.fetch_performance)
        self.timer.start(10000)
    
    def setup_ui(self):
        layout = QVBoxLayout()
        layout.setContentsMargins(15, 15, 15, 15)
        
        # 제목
        title = QLabel("📊 오늘의 매매 성과")
        title.setFont(QFont("나눔고딕", 13, QFont.Weight.Bold))
        layout.addWidget(title)
        
        # 통계 그리드
        stats_layout = QHBoxLayout()
        
        # 당일 손익
        self.label_daily = self._create_stat_box("당일 손익", "+0원", "#4CAF50")
        stats_layout.addWidget(self.label_daily)
        
        # 누적 손익
        self.label_total = self._create_stat_box("누적 손익", "+0원", "#2196F3")
        stats_layout.addWidget(self.label_total)
        
        # 승률
        self.label_winrate = self._create_stat_box("승률", "0%", "#FF9800")
        stats_layout.addWidget(self.label_winrate)
        
        layout.addLayout(stats_layout)
        
        # 최근 체결 (간단히)
        self.label_recent = QLabel("최근 체결 없음")
        self.label_recent.setStyleSheet("color: #757575; font-size: 11px;")
        layout.addWidget(self.label_recent)
        
        self.setLayout(layout)
        self.setFrameShape(QFrame.Shape.StyledPanel)
        self.setStyleSheet("background-color: white; border-radius: 8px;")
    
    def _create_stat_box(self, title: str, value: str, color: str) -> QFrame:
        """통계 박스 생성"""
        box = QFrame()
        box_layout = QVBoxLayout()
        box_layout.setContentsMargins(10, 10, 10, 10)
        
        lbl_title = QLabel(title)
        lbl_title.setStyleSheet("color: #757575; font-size: 11px;")
        
        lbl_value = QLabel(value)
        lbl_value.setFont(QFont("나눔고딕", 16, QFont.Weight.Bold))
        lbl_value.setStyleSheet(f"color: {color};")
        lbl_value.setObjectName("value_label")
        
        box_layout.addWidget(lbl_title)
        box_layout.addWidget(lbl_value)
        box.setLayout(box_layout)
        box.setFrameShape(QFrame.Shape.Box)
        
        return box
    
    def fetch_performance(self):
        """API로부터 실시간 성과 조회"""
        try:
            # TODO: 실제 API 엔드포인트 연결
            # resp = requests.get("https://api.alphasystem.co.kr/v1/performance")
            # data = resp.json()
            
            # Mock 데이터
            data = {
                "daily_profit": 125000,
                "total_profit": 3450000,
                "win_rate": 68.5,
                "recent_trade": "삼성전자 (+2.1%) 매도"
            }
            
            self.update_stats(data)
        
        except Exception as e:
            print(f"Performance fetch failed: {e}")
    
    def update_stats(self, data: dict):
        """통계 업데이트"""
        # 당일 손익
        daily = data.get("daily_profit", 0)
        daily_str = f"+{daily:,}원" if daily >= 0 else f"{daily:,}원"
        daily_color = "#4CAF50" if daily >= 0 else "#F44336"
        
        daily_box = self.label_daily.findChild(QLabel, "value_label")
        if daily_box:
            daily_box.setText(daily_str)
            daily_box.setStyleSheet(f"color: {daily_color};")
        
        # 누적 손익
        total = data.get("total_profit", 0)
        total_str = f"+{total:,}원" if total >= 0 else f"{total:,}원"
        total_color = "#2196F3" if total >= 0 else "#F44336"
        
        total_box = self.label_total.findChild(QLabel, "value_label")
        if total_box:
            total_box.setText(total_str)
            total_box.setStyleSheet(f"color: {total_color};")
        
        # 승률
        winrate = data.get("win_rate", 0)
        winrate_box = self.label_winrate.findChild(QLabel, "value_label")
        if winrate_box:
            winrate_box.setText(f"{winrate:.1f}%")
        
        # 최근 체결
        recent = data.get("recent_trade", "")
        if recent:
            self.label_recent.setText(f"최근: {recent}")


class PaperTradingSwitch(QFrame):
    """
    페이퍼 트레이딩 모드 토글
    - 실전 ↔ 모의 전환
    - 큰 경고 배너
    """
    
    mode_changed = pyqtSignal(bool)  # True = Paper, False = Real
    
    def __init__(self, parent=None):
        super().__init__(parent)
        self.is_paper_mode = False
        self.setup_ui()
    
    def setup_ui(self):
        layout = QHBoxLayout()
        layout.setContentsMargins(15, 10, 15, 10)
        
        self.label_mode = QLabel("💰 실전 모드")
        self.label_mode.setFont(QFont("나눔고딕", 12, QFont.Weight.Bold))
        
        self.btn_toggle = QPushButton("🧪 모의투자 전환")
        self.btn_toggle.setStyleSheet("""
            QPushButton {
                background-color: #2196F3;
                color: white;
                border: none;
                border-radius: 6px;
                padding: 6px 15px;
                font-size: 11px;
            }
            QPushButton:hover {
                background-color: #1976D2;
            }
        """)
        self.btn_toggle.clicked.connect(self.toggle_mode)
        
        layout.addWidget(self.label_mode)
        layout.addStretch()
        layout.addWidget(self.btn_toggle)
        
        self.setLayout(layout)
        self.update_style()
    
    def toggle_mode(self):
        """모드 전환"""
        self.is_paper_mode = not self.is_paper_mode
        self.update_style()
        self.mode_changed.emit(self.is_paper_mode)
    
    def update_style(self):
        """모드에 따라 스타일 변경"""
        if self.is_paper_mode:
            # 모의투자 모드
            self.label_mode.setText("🧪 모의투자 모드")
            self.btn_toggle.setText("💰 실전 전환")
            self.setStyleSheet("background-color: #E3F2FD; border: 2px dashed #2196F3;")
        else:
            # 실전 모드
            self.label_mode.setText("💰 실전 모드")
            self.btn_toggle.setText("🧪 모의투자 전환")
            self.setStyleSheet("background-color: #E8F5E9; border: 2px solid #4CAF50;")


class AlphaMainWindow(QMainWindow):
    """
    알파시스템 메인 윈도우
    """
    
    def __init__(self):
        super().__init__()
        self.setWindowTitle("알파시스템 v11.0 - AI 시스템 트레이딩")
        self.setGeometry(100, 100, 1200, 800)
        
        self.setup_ui()
        self.load_user_license()
    
    def setup_ui(self):
        """UI 구성"""
        central = QWidget()
        self.setCentralWidget(central)
        
        main_layout = QVBoxLayout()
        main_layout.setContentsMargins(0, 0, 0, 0)
        main_layout.setSpacing(0)
        
        # 1. 라이센스 헤더
        self.license_header = LicenseHeaderWidget()
        main_layout.addWidget(self.license_header)
        
        # 2. 페이퍼 트레이딩 스위치
        self.paper_switch = PaperTradingSwitch()
        self.paper_switch.mode_changed.connect(self.on_mode_changed)
        main_layout.addWidget(self.paper_switch)
        
        # 3. 매매 성과 위젯
        self.performance_widget = PerformanceWidget()
        main_layout.addWidget(self.performance_widget)
        
        # 4. 메인 컨텐츠 영역 (기존 기능들)
        content = QLabel("여기에 기존 차트, 매매 버튼 등 배치")
        content.setAlignment(Qt.AlignmentFlag.AlignCenter)
        content.setStyleSheet("background-color: #F5F5F5; font-size: 16px;")
        main_layout.addWidget(content, stretch=1)
        
        central.setLayout(main_layout)
    
    def load_user_license(self):
        """사용자 라이센스 정보 로드"""
        try:
            # TODO: API 연결
            # resp = requests.get("https://api.alphasystem.co.kr/v1/license")
            # data = resp.json()
            
            # Mock
            mock_end_date = (datetime.now() + timedelta(days=5)).isoformat()
            self.license_header.set_license_end_date(mock_end_date)
        
        except Exception as e:
            print(f"License load failed: {e}")
    
    def on_mode_changed(self, is_paper: bool):
        """모드 전환 이벤트"""
        mode_str = "모의투자" if is_paper else "실전"
        print(f"Mode changed: {mode_str}")
        
        # TODO: 매매 API 호출 시 paper=True/False 파라미터 전달


if __name__ == "__main__":
    from PyQt6.QtWidgets import QApplication
    import sys
    
    app = QApplication(sys.argv)
    window = AlphaMainWindow()
    window.show()
    sys.exit(app.exec())
