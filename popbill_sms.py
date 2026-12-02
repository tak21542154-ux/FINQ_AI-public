"""팝빌 문자 발송 서비스 — 알파시스템 연동"""
from popbill import MessageService, PopbillException

# 팝빌 연동 설정
LINK_ID = "OLYMPOS"
SECRET_KEY = "ADdDrXH+mf+x4tfT8vTLYL1gIaT1hPqDJMZdJXxqS/w="
CORP_NUM = "6568702554"
USER_ID = "Olympos02554"
SENDER_NUM = "15337120"  # 발신번호 (- 제외)

# 서비스 초기화 (운영: False=테스트, True=운영)
messageService = MessageService(LINK_ID, SECRET_KEY)
messageService.IsTest = False  # 운영 모드
messageService.IPRestrictOnOff = True
messageService.UseStaticIP = False
messageService.UseLocalTimeYN = True


def send_sms(receiver: str, content: str, receiver_name: str = "", reserve_dt: str = "") -> dict:
    """SMS 단문 발송 (최대 90byte)
    
    Args:
        receiver: 수신번호 (예: "01012345678")
        content: 메시지 내용 (최대 90byte)
        receiver_name: 수신자명 (선택)
        reserve_dt: 예약발송 시각 (선택, 형식: yyyyMMddHHmmss)
    
    Returns:
        {"success": True, "receipt_num": "..."} 또는 {"success": False, "error": "..."}
    """
    try:
        receipt_num = messageService.sendSMS(
            CORP_NUM, SENDER_NUM, receiver, receiver_name, content,
            reserve_dt if reserve_dt else None,
            UserID=USER_ID
        )
        return {"success": True, "receipt_num": receipt_num}
    except PopbillException as e:
        return {"success": False, "error": f"[{e.code}] {e.message}"}


def send_lms(receiver: str, subject: str, content: str, receiver_name: str = "", reserve_dt: str = "") -> dict:
    """LMS 장문 발송 (최대 2000byte)
    
    Args:
        receiver: 수신번호
        subject: 메시지 제목
        content: 메시지 내용 (최대 2000byte)
        receiver_name: 수신자명 (선택)
        reserve_dt: 예약발송 시각 (선택)
    """
    try:
        receipt_num = messageService.sendLMS(
            CORP_NUM, SENDER_NUM, receiver, receiver_name, subject, content,
            reserve_dt if reserve_dt else None,
            UserID=USER_ID
        )
        return {"success": True, "receipt_num": receipt_num}
    except PopbillException as e:
        return {"success": False, "error": f"[{e.code}] {e.message}"}


def send_bulk_sms(messages: list, content: str = "", reserve_dt: str = "") -> dict:
    """SMS 대량 발송 (최대 1,000건)
    
    Args:
        messages: [{"receiver": "01012345678", "receiver_name": "홍길동", "content": "개별 내용"}]
                  content가 비어있으면 개별 내용 사용 (대량전송)
                  content가 있으면 동일 내용 사용 (동보전송)
        content: 동보전송 시 공통 메시지
        reserve_dt: 예약발송 시각 (선택)
    """
    try:
        msg_list = []
        for m in messages:
            msg_list.append(
                MessageService.Message(
                    Sender=SENDER_NUM,
                    Receiver=m["receiver"],
                    ReceiverName=m.get("receiver_name", ""),
                    Contents=m.get("content", content)
                )
            )
        receipt_num = messageService.sendSMS_multi(
            CORP_NUM, SENDER_NUM, content, msg_list,
            reserve_dt if reserve_dt else None,
            UserID=USER_ID
        )
        return {"success": True, "receipt_num": receipt_num, "count": len(msg_list)}
    except PopbillException as e:
        return {"success": False, "error": f"[{e.code}] {e.message}"}


def get_send_result(receipt_num: str) -> dict:
    """발송 결과 조회"""
    try:
        result = messageService.getMessages(CORP_NUM, receipt_num, UserID=USER_ID)
        return {"success": True, "result": result}
    except PopbillException as e:
        return {"success": False, "error": f"[{e.code}] {e.message}"}


def get_balance() -> dict:
    """잔여 포인트 조회"""
    try:
        balance = messageService.getBalance(CORP_NUM)
        return {"success": True, "balance": balance}
    except PopbillException as e:
        return {"success": False, "error": f"[{e.code}] {e.message}"}


def get_unit_cost(msg_type: str = "SMS") -> dict:
    """문자 단가 조회 (SMS/LMS/MMS)"""
    try:
        cost = messageService.getUnitCost(CORP_NUM, msg_type)
        return {"success": True, "unit_cost": cost, "type": msg_type}
    except PopbillException as e:
        return {"success": False, "error": f"[{e.code}] {e.message}"}


# === 구글 폼 연동용 ===

def on_google_form_submit(form_data: dict) -> dict:
    """구글 폼 제출 시 자동 문자 발송
    
    Args:
        form_data: {
            "phone": "01012345678",     # 수신 번호
            "name": "홍길동",            # 이름
            "message": "커스텀 메시지"    # (선택) 없으면 기본 메시지
        }
    """
    phone = form_data.get("phone", "").replace("-", "").replace(" ", "")
    name = form_data.get("name", "고객")
    
    if not phone:
        return {"success": False, "error": "전화번호 누락"}
    
    # 기본 메시지 (커스터마이즈 가능)
    default_msg = f"[알파시스템] {name}님, 신청이 접수되었습니다. 빠른 시일 내 연락드리겠습니다."
    content = form_data.get("message", default_msg)
    
    return send_sms(phone, content, receiver_name=name)


if __name__ == "__main__":
    # 테스트: 잔여 포인트 조회
    print("=== 팝빌 연동 테스트 ===")
    
    bal = get_balance()
    print(f"잔여 포인트: {bal}")
    
    cost = get_unit_cost("SMS")
    print(f"SMS 단가: {cost}")
    
    cost_lms = get_unit_cost("LMS")
    print(f"LMS 단가: {cost_lms}")
