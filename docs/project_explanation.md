# Kokoro - Deep Memory Chat Application

## Overview

Kokoro is a sophisticated chat application that combines Chain-of-Thought (CoT) and Retrieval-Augmented Generation (RAG) capabilities. Built with Flask (backend) and React (frontend), it provides an intelligent conversational interface with dynamic model selection and advanced document processing capabilities.

## Project Structure

```
kokoro/
├── backend/                   # Flask backend
│   ├── db/                   # Database models and migrations
│   ├── models/               # Data models (Pydantic/SQLAlchemy)
│   ├── routes/               # API endpoints
│   ├── services/             # Business logic
│   ├── tasks/                # Background tasks
│   ├── tests/                # Backend tests
│   └── utils/                # Helper functions
│
├── frontend/                 # React frontend
│   ├── public/              # Static assets
│   └── src/
│       ├── api/             # API client functions
│       ├── components/      # React components
│       │   ├── Chat/       # Chat-related components
│       │   └── Config/     # Configuration components
│       ├── hooks/          # Custom React hooks
│       ├── pages/          # Page components
│       ├── store/          # Redux state management
│       ├── styles/         # CSS styles
│       ├── types/          # TypeScript types
│       └── utils/          # Frontend utilities
│
├── docs/                    # Documentation
├── tasks/                   # Project tasks/scripts
└── venv/                    # Python virtual environment
```

## Main Features

1. **Dynamic LLM Model Selection**
   - Integration with Ollama for model management
   - Runtime model switching
   - Configurable model parameters

2. **Multiple Thinking Modes**
   - Chain-of-Thought (CoT): For complex reasoning
   - Retrieval-Augmented Generation (RAG): For knowledge-based responses
   - Hybrid Mode: Combines both approaches

3. **Intelligent Document Processing**
   - Background document indexing
   - Dual embedder strategy:
     - Light embedder (e.g., all-MiniLM-L6-v2) for real-time retrieval
     - Deep embedder for background processing
   - Automatic chunk management

4. **Real-time Monitoring**
   - GPU utilization tracking
   - Indexing status updates
   - WebSocket-based real-time updates

5. **Modern UI/UX**
   - React-based responsive interface
   - Real-time status indicators
   - Configurable parameters
   - Session management

## Data Flow

### 1. Chat Flow
```
User Message → Backend
├── Session Config Retrieval
├── Thinking Mode Processing
│   ├── RAG: Document Retrieval + Context Integration
│   ├── CoT: Multi-step Reasoning
│   └── Hybrid: Combined Approach
└── Response Generation
    └── WebSocket Streaming to Frontend
```

### 2. Document Processing Flow
```
Document Upload → Background Processing
├── GPU Utilization Check
├── Idle Detection
├── Deep Embedder Loading
├── Chunk Generation
├── Vector Storage (Chroma)
└── Model Cleanup
```

### 3. Configuration Flow
```
User Settings → Redux Store
├── Model Selection
├── Thinking Mode
├── RAG Parameters
└── System Configuration
```

### 4. Speech Flow
```
User Speech → Text → Response → Speech
├── Audio Recording (Frontend)
│   ├── WebM/Opus Format
│   ├── 16kHz Sample Rate
│   └── Single Channel Audio
│
├── Speech-to-Text (Backend)
│   ├── Whisper Large-v3 Model
│   ├── GPU Acceleration
│   └── Language Detection
│
├── LLM Processing
│   ├── Context Integration
│   ├── Response Generation
│   └── Message History Update
│
└── Text-to-Speech (Kokoro TTS)
    ├── Sentence Segmentation
    ├── Parallel Processing
    ├── Audio Generation
    └── Streaming Playback
```

Key Components:
- **Audio Recording**: Browser-based recording with optimized audio settings
- **Whisper Integration**: State-of-the-art speech recognition
- **Kokoro TTS Pipeline**: Custom text-to-speech system with:
  - Voice customization ("af_heart" voice)
  - Adjustable speech speed (1.5x default)
  - GPU-accelerated processing
  - Chunked audio generation
- **Audio Playback**: Progressive playback with pause/resume capabilities

## API Endpoints

### Sessions
- `GET /api/sessions` - List all sessions
- `POST /api/sessions` - Create new session
- `GET /api/sessions/{id}` - Get session details
- `PUT /api/sessions/{id}` - Update session
- `DELETE /api/sessions/{id}` - Delete session

### Messages
- `GET /api/sessions/{id}/messages` - Get session messages
- `POST /api/sessions/{id}/messages` - Send message

### Configuration
- `GET /api/config/{session_id}` - Get session config
- `PUT /api/config/{session_id}` - Update config
- `GET /api/models` - List available models

### Embeddings
- `GET /api/embeddings/status` - Get indexing status
- `POST /api/embeddings/index` - Trigger manual indexing

### Audio Processing
- `POST /api/transcribe` - Speech-to-text conversion
- `POST /api/tts` - Text-to-speech conversion

## Technologies Used

### Backend
- Flask
- SQLite
- Chroma Vector Store
- Ollama Integration
- WebSocket Support
- Background Task Processing
- Whisper Large-v3
- Kokoro TTS Pipeline

### Frontend
- React
- Redux Toolkit
- TypeScript
- WebSocket Client
- Modern CSS
- MediaRecorder API
- Web Audio API
