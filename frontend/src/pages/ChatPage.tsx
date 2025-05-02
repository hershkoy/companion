import React, { useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import ChatWindow from '../components/Chat/ChatWindow';
import ModelSelector from '../components/Chat/ModelSelector';
import ThinkingModeSelector from '../components/Chat/ThinkingModeSelector';
import IndexingIndicator from '../components/Chat/IndexingIndicator';
import { resetInitialization } from '../store/slices/configSlice';
import { setCurrentSession } from '../store/slices/chatSlice';
import useGpuStatus from '../hooks/useGpuStatus';
import { useInitialization } from '../hooks/useInitialization';
import LoadingFallback from '../components/Common/LoadingFallback';
import './ChatPage.css';

function ChatPage(): React.ReactElement {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { isLoading, error } = useInitialization(sessionId);

  console.log('[ChatPage] sessionId:', sessionId);

  useEffect(() => {
    console.log('[ChatPage] useEffect triggered. sessionId:', sessionId);
    if (sessionId) {
      dispatch(setCurrentSession(sessionId));
    }
  }, [sessionId, dispatch]);

  // Start GPU status polling
  useGpuStatus();

  if (isLoading) {
    return <LoadingFallback />;
  }

  if (error) {
    return (
      <div className="error-container">
        <div className="error-message">
          {error}
          <button 
            type="button" 
            onClick={() => {
              dispatch(resetInitialization());
            }} 
            className="retry-button"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="chat-page">
      <div className="chat-header">
        <ModelSelector />
        <ThinkingModeSelector />
        <IndexingIndicator />
      </div>
      {sessionId ? <ChatWindow sessionId={sessionId} /> : null}
    </div>
  );
}

export default ChatPage; 