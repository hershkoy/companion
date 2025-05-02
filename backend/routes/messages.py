from datetime import datetime
from flask import Blueprint, jsonify, request
from backend.models.message import Message
from backend.models.session_config import SessionConfig
from backend.database import Database
import os

# Add url_prefix to match other routes
bp = Blueprint('messages', __name__, url_prefix='/api')

@bp.route('/sessions/<session_id>/messages', methods=['GET'])
def get_messages(session_id: str):
    """Fetch messages for a session from the database."""
    db_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "database.db")
    db = Database(db_path=db_path)
    messages = db.get_messages(session_id)
    # Map DB fields to API fields
    api_messages = [
        {
            'id': f"msg-{i}",  # Generate a unique id if not present
            'role': m['type'],
            'content': m['text'],
            'timestamp': m.get('created_at', ''),
        } for i, m in enumerate(messages)
    ]
    return jsonify(api_messages)

@bp.route('/sessions/<session_id>/messages', methods=['POST'])
def send_message(session_id: str):
    """Send a new message and get AI response. Save both user and assistant messages to the database."""
    data = request.get_json()
    
    if not data or 'content' not in data:
        return jsonify({'error': 'Message content is required'}), 400
        
    # Get session config for thinking mode
    # TODO: Get from database
    config = SessionConfig(
        session_id=session_id,
        model_name="llama-2-13b",
        thinking_mode=data.get('thinking_mode', 'hybrid')
    )
    
    db_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "database.db")
    db = Database(db_path=db_path)
    
    # Save user message to database
    db.add_message(session_id, 'user', data['content'])
    
    # TODO: Call RAG/LLM service to generate response
    # For now, return mock response
    assistant_response = f"This is a mock response using {config.thinking_mode} mode."
    
    # Save assistant message to database
    db.add_message(session_id, 'assistant', assistant_response)
    
    # Return the assistant message
    return jsonify({
        'role': 'assistant',
        'content': assistant_response,
        'timestamp': datetime.now().isoformat()
    }) 