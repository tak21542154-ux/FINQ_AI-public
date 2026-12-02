"""
실시간 커뮤니티 채팅방 (WebSocket)
2026-05-25

기능:
1. 종목별 채팅방
2. 실시간 메시지 송수신
3. 온라인 사용자 수
4. 메시지 검색 & 히스토리

★ main.py 미등록 상태를 유지한다 — 의도된 결정 (2026-08-19 검토) ★
  자동 점검 레인이 "main.py 에 등록 안 됨"을 반복해서 올려서, 사람이 검토하고 결론을 남긴다.

  등록하지 않는 이유:
  1) **소비자가 0** — 모바일·데스크톱·어드민웹·웹트레이딩·홈페이지 전체를 검색해도
     `/chat/rooms`, `/chat/history`, `/chat/report`, `/ws/chat` 를 호출하는 코드가 없다.
  2) **인증이 없다** — REST 엔드포인트들이 `get_current_user` 없이 열려 있다.
     지금 등록하면 프로덕션에 **비인증 공개 쓰기 경로**(`POST /chat/report`)와
     WebSocket 이 열린다. 쓰는 곳도 없는데 공격 표면만 늘어난다.
  3) 경로 규약도 다르다 — 나머지 API 는 `/api/...` 프리픽스를 쓰는데 여기는 `/chat/...` 이다.

  ★등록하려면 먼저★ ① 실제로 이 API 를 쓸 클라이언트 화면을 만들고
  ② 인증(get_current_user)·레이트리밋·신고 남용 방지를 붙이고 ③ 경로를 `/api/` 규약에 맞춘 뒤
  ④ 사람이 승인한다. 그 전에는 등록하지 않는다.
  (영속화 로직 자체는 2026-08 에 구현·테스트 완료 — `tests/test_websocket_chat_persistence.py`.
   등록만 안 했을 뿐 코드는 살아 있으므로 위 조건이 갖춰지면 바로 붙일 수 있다.)
"""
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends
from sqlalchemy.orm import Session
from sqlalchemy import desc
from app.db.database import get_db
from app.models.models import User
from typing import Dict, List, Set, Optional
import json
from datetime import datetime
import logging
import asyncio

router = APIRouter()
logger = logging.getLogger(__name__)


class ConnectionManager:
    """WebSocket 연결 관리자"""
    
    def __init__(self):
        # room_id -> Set[WebSocket]
        self.active_connections: Dict[str, Set[WebSocket]] = {}
        # websocket -> user_info
        self.user_info: Dict[WebSocket, Dict] = {}
    
    async def connect(self, websocket: WebSocket, room_id: str, user_id: int, username: str):
        """클라이언트 연결"""
        await websocket.accept()
        
        if room_id not in self.active_connections:
            self.active_connections[room_id] = set()
        
        self.active_connections[room_id].add(websocket)
        self.user_info[websocket] = {
            "user_id": user_id,
            "username": username,
            "room_id": room_id,
            "connected_at": datetime.now().isoformat()
        }
        
        # 입장 알림
        await self.broadcast(room_id, {
            "type": "user_joined",
            "username": username,
            "online_count": len(self.active_connections[room_id]),
            "timestamp": datetime.now().isoformat()
        }, exclude=websocket)
        
        logger.info(f"사용자 입장: {username} → {room_id} (총 {len(self.active_connections[room_id])}명)")
    
    def disconnect(self, websocket: WebSocket):
        """클라이언트 연결 해제"""
        if websocket not in self.user_info:
            return
        
        user_info = self.user_info[websocket]
        room_id = user_info["room_id"]
        username = user_info["username"]
        
        if room_id in self.active_connections:
            self.active_connections[room_id].discard(websocket)
            
            # 퇴장 알림
            asyncio.create_task(self.broadcast(room_id, {
                "type": "user_left",
                "username": username,
                "online_count": len(self.active_connections[room_id]),
                "timestamp": datetime.now().isoformat()
            }))
        
        del self.user_info[websocket]
        logger.info(f"사용자 퇴장: {username} ← {room_id}")
    
    async def broadcast(self, room_id: str, message: dict, exclude: WebSocket = None):
        """방 전체에 메시지 브로드캐스트"""
        if room_id not in self.active_connections:
            return
        
        message_json = json.dumps(message, ensure_ascii=False)
        
        disconnected = []
        for connection in self.active_connections[room_id]:
            if connection == exclude:
                continue
            
            try:
                await connection.send_text(message_json)
            except Exception as e:
                logger.error(f"메시지 전송 실패: {e}")
                disconnected.append(connection)
        
        # 연결 끊긴 클라이언트 정리
        for conn in disconnected:
            self.disconnect(conn)
    
    async def send_personal(self, websocket: WebSocket, message: dict):
        """개인에게 메시지 전송"""
        try:
            await websocket.send_text(json.dumps(message, ensure_ascii=False))
        except Exception as e:
            logger.error(f"개인 메시지 전송 실패: {e}")
            self.disconnect(websocket)
    
    def get_online_users(self, room_id: str) -> List[Dict]:
        """방의 온라인 사용자 목록"""
        if room_id not in self.active_connections:
            return []
        
        users = []
        for ws in self.active_connections[room_id]:
            if ws in self.user_info:
                info = self.user_info[ws]
                users.append({
                    "user_id": info["user_id"],
                    "username": info["username"],
                    "connected_at": info["connected_at"]
                })
        
        return users


manager = ConnectionManager()

# 종목 코드 → 종목명 (채팅방 자동 생성용)
_POPULAR_STOCKS = [
    {"code": "005930", "name": "삼성전자"},
    {"code": "000660", "name": "SK하이닉스"},
    {"code": "035420", "name": "NAVER"},
    {"code": "035720", "name": "카카오"},
    {"code": "373220", "name": "LG에너지솔루션"},
]


def _get_or_create_room(db: Session, room_id: str, room_name: Optional[str] = None) -> "ChatRoom":
    """room_id 로 채팅방을 조회하고, 없으면 생성한다."""
    room = db.query(ChatRoom).filter(ChatRoom.room_id == room_id).first()
    if room is not None:
        return room

    if room_name is None:
        matched = next((s["name"] for s in _POPULAR_STOCKS if s["code"] == room_id), None)
        room_name = matched or room_id

    room = ChatRoom(room_id=room_id, room_name=room_name)
    db.add(room)
    db.commit()
    db.refresh(room)
    return room


def save_chat_message(db: Session, room_id: str, user_id: int, content: str) -> "ChatMessage":
    """메시지를 DB에 저장하고 채팅방 메시지 수를 갱신한다."""
    room = _get_or_create_room(db, room_id)

    message = ChatMessage(room_id=room_id, user_id=user_id, content=content)
    db.add(message)

    room.total_messages = (room.total_messages or 0) + 1
    room.updated_at = datetime.now()

    db.commit()
    db.refresh(message)
    return message


@router.websocket("/ws/chat/{room_id}")
async def websocket_chat_endpoint(
    websocket: WebSocket, 
    room_id: str,
    user_id: int,
    username: str,
    db: Session = Depends(get_db)
):
    """
    WebSocket 채팅 엔드포인트
    
    연결 URL: ws://localhost:8000/ws/chat/005930?user_id=123&username=김철수
    
    메시지 형식:
    [클라이언트 → 서버]
    {
        "type": "message",
        "content": "삼성전자 오늘 반등할까요?"
    }
    
    [서버 → 클라이언트]
    {
        "type": "message",
        "username": "김철수",
        "user_id": 123,
        "content": "...",
        "timestamp": "2026-05-25T15:30:00"
    }
    """
    await manager.connect(websocket, room_id, user_id, username)
    
    try:
        # 입장 환영 메시지
        await manager.send_personal(websocket, {
            "type": "system",
            "content": f"{room_id} 채팅방에 입장했습니다.",
            "online_users": manager.get_online_users(room_id),
            "timestamp": datetime.now().isoformat()
        })
        
        while True:
            # 클라이언트 메시지 수신
            data = await websocket.receive_text()
            message = json.loads(data)
            
            msg_type = message.get("type", "message")
            
            if msg_type == "message":
                # 일반 채팅 메시지
                content = message.get("content", "")

                try:
                    saved = save_chat_message(db, room_id, user_id, content)
                    msg_id = saved.id
                    timestamp = saved.created_at.isoformat()
                except Exception as e:
                    # 저장 실패해도 실시간 브로드캐스트 자체는 끊지 않음(연결 유지 우선)
                    logger.error(f"채팅 메시지 저장 실패: {e}")
                    db.rollback()
                    msg_id = None
                    timestamp = datetime.now().isoformat()

                broadcast_msg = {
                    "type": "message",
                    "id": msg_id,
                    "user_id": user_id,
                    "username": username,
                    "content": content,
                    "timestamp": timestamp
                }

                await manager.broadcast(room_id, broadcast_msg)
                logger.info(f"채팅: [{room_id}] {username}: {content[:50]}")
            
            elif msg_type == "ping":
                # 핑퐁 (연결 유지)
                await manager.send_personal(websocket, {
                    "type": "pong",
                    "timestamp": datetime.now().isoformat()
                })
            
            elif msg_type == "typing":
                # 타이핑 중 알림
                await manager.broadcast(room_id, {
                    "type": "typing",
                    "username": username,
                    "timestamp": datetime.now().isoformat()
                }, exclude=websocket)
    
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"WebSocket 오류: {e}")
        manager.disconnect(websocket)


@router.get("/chat/rooms")
async def get_chat_rooms(db: Session = Depends(get_db)):
    """
    채팅방 목록 조회
    
    Returns:
        [
            {
                "room_id": "005930",
                "room_name": "삼성전자",
                "online_count": 45,
                "total_messages": 1523,
                "last_message": {...}
            },
            ...
        ]
    """
    rooms = []
    for stock in _POPULAR_STOCKS:
        room_id = stock["code"]
        room = db.query(ChatRoom).filter(ChatRoom.room_id == room_id).first()
        online_count = len(manager.active_connections.get(room_id, []))

        last_message = None
        total_messages = 0
        if room is not None:
            total_messages = room.total_messages or 0
            # ★★같은 순간에 저장된 메시지는 created_at 만으로 순서가 안 정해진다★★
            #   (2026-10-17) `created_at` 기본값이 파이썬 `datetime.now()` 라, 빠르게
            #   연달아 온 메시지 둘이 같은 값을 받을 수 있다 — 그러면 정렬 결과가
            #   «DB 가 그날 기분 내키는 대로» 가 된다(실측: 전수 시험에서 간헐적으로
            #   뒤집혔다). `id` 는 삽입 순서 그대로 늘어나므로 동점을 깨는 둘째 기준
            #   으로 쓴다 — 저장 순서가 항상 표시 순서와 같아진다.
            last_msg = (
                db.query(ChatMessage)
                .filter(ChatMessage.room_id == room_id, ChatMessage.is_deleted == False)  # noqa: E712
                .order_by(desc(ChatMessage.created_at), desc(ChatMessage.id))
                .first()
            )
            if last_msg is not None:
                last_message = {
                    "id": last_msg.id,
                    "user_id": last_msg.user_id,
                    "content": last_msg.content,
                    "timestamp": last_msg.created_at.isoformat()
                }

        rooms.append({
            "room_id": room_id,
            "room_name": stock["name"],
            "online_count": online_count,
            "total_messages": total_messages,
            "last_message": last_message
        })
    
    return rooms


@router.get("/chat/history/{room_id}")
async def get_chat_history(
    room_id: str, 
    limit: int = 50,
    before: str = None,  # ISO timestamp
    db: Session = Depends(get_db)
):
    """
    채팅 히스토리 조회
    
    Returns:
        {
            "room_id": "005930",
            "messages": [
                {
                    "id": 12345,
                    "user_id": 123,
                    "username": "김철수",
                    "content": "...",
                    "timestamp": "2026-05-25T15:30:00"
                },
                ...
            ],
            "has_more": true
        }
    """
    # ISO timestamp 커서 기반 페이지네이션(과거 방향)
    query = (
        db.query(ChatMessage)
        .filter(ChatMessage.room_id == room_id, ChatMessage.is_deleted == False)  # noqa: E712
    )
    if before:
        try:
            before_dt = datetime.fromisoformat(before)
            query = query.filter(ChatMessage.created_at < before_dt)
        except ValueError:
            pass

    fetch_limit = max(1, min(limit, 200)) + 1
    # ★created_at 동점이면 id(삽입 순서)로 깬다★ — 위 last_msg 조회와 같은 사유.
    rows = query.order_by(desc(ChatMessage.created_at), desc(ChatMessage.id)).limit(fetch_limit).all()

    has_more = len(rows) > limit
    rows = rows[:limit]

    user_ids = {row.user_id for row in rows}
    usernames: Dict[int, str] = {}
    if user_ids:
        for user in db.query(User).filter(User.id.in_(user_ids)).all():
            usernames[user.id] = user.username

    messages = [
        {
            "id": row.id,
            "user_id": row.user_id,
            "username": usernames.get(row.user_id, "알수없음"),
            "content": row.content,
            "timestamp": row.created_at.isoformat()
        }
        for row in reversed(rows)  # 오래된 순으로 반환
    ]

    return {
        "room_id": room_id,
        "messages": messages,
        "has_more": has_more
    }


@router.post("/chat/report")
async def report_message(
    message_id: int,
    reason: str,
    reporter_id: int,
    details: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """메시지 신고"""
    message = db.query(ChatMessage).filter(ChatMessage.id == message_id).first()
    if message is None:
        return {"status": "not_found"}

    report = ChatReport(
        message_id=message_id,
        reporter_id=reporter_id,
        reason=reason,
        details=details,
    )
    db.add(report)

    message.is_reported = True
    message.report_count = (message.report_count or 0) + 1

    db.commit()

    logger.warning(f"메시지 신고: message_id={message_id}, reason={reason}, reporter={reporter_id}")

    return {"status": "reported", "report_count": message.report_count}


# ==================== DB 모델 ====================

from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, Boolean
from app.db.database import Base


class ChatRoom(Base):
    """채팅방"""
    __tablename__ = "chat_rooms"
    
    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(String(50), unique=True, nullable=False, index=True)  # 종목코드
    room_name = Column(String(100), nullable=False)  # 종목명
    
    is_active = Column(Boolean, default=True)
    total_messages = Column(Integer, default=0)
    
    created_at = Column(DateTime, default=datetime.now)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now)


class ChatMessage(Base):
    """채팅 메시지"""
    __tablename__ = "chat_messages"
    
    id = Column(Integer, primary_key=True, index=True)
    room_id = Column(String(50), ForeignKey("chat_rooms.room_id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    
    content = Column(Text, nullable=False)
    
    # 검색용
    is_deleted = Column(Boolean, default=False)
    is_reported = Column(Boolean, default=False)
    report_count = Column(Integer, default=0)
    
    created_at = Column(DateTime, default=datetime.now, index=True)


class ChatReport(Base):
    """메시지 신고"""
    __tablename__ = "chat_reports"
    
    id = Column(Integer, primary_key=True, index=True)
    message_id = Column(Integer, ForeignKey("chat_messages.id"), nullable=False)
    reporter_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    
    reason = Column(String(50), nullable=False)  # spam, abuse, inappropriate
    details = Column(Text, nullable=True)
    
    status = Column(String(20), default="pending")  # pending, reviewed, resolved
    
    created_at = Column(DateTime, default=datetime.now)
