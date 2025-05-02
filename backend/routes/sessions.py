from datetime import datetime
import uuid
from flask import Blueprint, jsonify, request
from ..models.session import Session
from ..models.session_config import SessionConfig
from ..database import Database
import os

bp = Blueprint('sessions', __name__, url_prefix='/api/sessions')

@bp.route('', methods=['GET'])
def list_sessions():
    """List all chat sessions from the database."""
    db_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "database.db")
    db = Database(db_path=db_path)
    sessions = db.get_sessions()
    # Convert DB format to API format (id -> session_id, etc.)
    api_sessions = [
        {
            'session_id': s['id'],
            'title': s['title'],
            'created_at': s['created_at'],
            'updated_at': s['updated_at']
        } for s in sessions
    ]
    return jsonify(api_sessions)

@bp.route('', methods=['POST'])
def create_session():
    """Create a new chat session."""
    data = request.get_json()
    
    # Generate unique session ID
    session_id = f"chat-{datetime.now().strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:8]}"
    
    # Create session with default title if none provided
    session = Session(
        session_id=session_id,
        title=data.get('title', 'New Chat'),
        created_at=datetime.now(),
        updated_at=datetime.now()
    )
    
    # Create default config for the session
    config = SessionConfig(
        session_id=session_id,
        model_name=data.get('model_name', 'llama-2-13b')
    )
    
    # TODO: Save session and config to database
    
    return jsonify(session.model_dump()), 201

@bp.route('/<session_id>', methods=['GET'])
def get_session(session_id: str):
    """Get session details including its config."""
    # TODO: Implement database query
    # For now, return mock data if ID matches pattern
    if not session_id.startswith('chat-'):
        return jsonify({'error': 'Session not found'}), 404
        
    session = Session(
        session_id=session_id,
        title="Test Chat",
        created_at=datetime.now(),
        updated_at=datetime.now()
    )
    
    config = SessionConfig(
        session_id=session_id,
        model_name="llama-2-13b"
    )
    
    return jsonify({
        'session': session.model_dump(),
        'config': config.model_dump()
    }) 