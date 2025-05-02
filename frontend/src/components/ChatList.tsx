import React, { useState, useEffect, useMemo } from 'react';
import { useAppSelector, useAppDispatch } from '../hooks/redux';
import {
  fetchSessions,
  createSession,
  deleteSession,
  updateSessionTitle,
  setCurrentSession
} from '../store/slices/chatSlice';
import './ChatList.css';

interface ChatListProps {
  onCreateSession?: () => void;
  onSelectSession?: (sessionId: string) => void;
}

const ChatList: React.FC<ChatListProps> = ({ onCreateSession, onSelectSession }) => {
  const dispatch = useAppDispatch();
  const { sessions, currentSessionId, status } = useAppSelector(state => state.chat);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');

  // Group sessions by date
  const groupedSessions = useMemo(() => {
    const groups: Record<string, typeof sessions> = {
      Today: [],
      Yesterday: [],
      'Previous 7 Days': [],
      Older: [],
    };

    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 7);

    (sessions || []).forEach(session => {
      const sessionDate = new Date(session.created_at);

      if (sessionDate.toDateString() === now.toDateString()) {
        groups['Today'].push(session);
      } else if (sessionDate.toDateString() === yesterday.toDateString()) {
        groups['Yesterday'].push(session);
      } else if (sessionDate > weekAgo) {
        groups['Previous 7 Days'].push(session);
      } else {
        groups['Older'].push(session);
      }
    });

    return groups;
  }, [sessions]);

  const handleCreateSession = () => {
    if (onCreateSession) {
      onCreateSession();
    } else {
      dispatch(createSession('New Chat'));
    }
  };

  const handleSelectSession = (sessionId: string) => {
    console.log('[ChatList] handleSelectSession called with', sessionId);
    if (onSelectSession) {
      onSelectSession(sessionId);
    } else {
      dispatch(setCurrentSession(sessionId));
    }
  };

  const handleDeleteSession = (sessionId: string) => {
    dispatch(deleteSession(sessionId));
  };

  const startEditing = (session: typeof sessions[0]) => {
    setEditingId(session.id);
    setEditTitle(session.title);
  };

  const handleUpdateTitle = async (sessionId: string) => {
    if (editTitle.trim()) {
      await dispatch(updateSessionTitle({ sessionId, title: editTitle.trim() }));
    }
    setEditingId(null);
    setEditTitle('');
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>, sessionId: string) => {
    if (e.key === 'Enter') {
      handleUpdateTitle(sessionId);
    } else if (e.key === 'Escape') {
      setEditingId(null);
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
  };

  if (status === 'loading' && !(sessions && sessions.length)) {
    return (
      <div className="chat-list">
        <div className="chat-list-header">
          <button className="new-chat-button" onClick={handleCreateSession} disabled>
            <svg
              stroke="currentColor"
              fill="none"
              strokeWidth="2"
              viewBox="0 0 24 24"
              strokeLinecap="round"
              strokeLinejoin="round"
              height="1em"
              width="1em"
            >
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
            New chat
          </button>
        </div>
        <div className="sessions-list loading">
          <div className="loading-placeholder" />
          <div className="loading-placeholder" />
          <div className="loading-placeholder" />
        </div>
      </div>
    );
  }

  return (
    <div className="chat-list">
      <div className="chat-list-header">
        <button className="new-chat-button" onClick={handleCreateSession}>
          <svg
            stroke="currentColor"
            fill="none"
            strokeWidth="2"
            viewBox="0 0 24 24"
            strokeLinecap="round"
            strokeLinejoin="round"
            height="1em"
            width="1em"
          >
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          New chat
        </button>
      </div>
      <div className="sessions-list">
        {Object.entries(groupedSessions).map(
          ([dateGroup, groupSessions]) =>
            groupSessions.length > 0 && (
              <div key={dateGroup}>
                <div className="date-separator">{dateGroup}</div>
                {groupSessions.map(session => (
                  <div
                    key={session.id}
                    className={`session-item ${session.id === currentSessionId ? 'active' : ''}`}
                    onClick={() => handleSelectSession(session.id)}
                  >
                    <div className="session-content">
                      {editingId === session.id ? (
                        <input
                          type="text"
                          value={editTitle}
                          onChange={e => setEditTitle(e.target.value)}
                          onBlur={() => handleUpdateTitle(session.id)}
                          onKeyDown={e => handleKeyPress(e, session.id)}
                          autoFocus
                          onClick={e => e.stopPropagation()}
                        />
                      ) : (
                        <div className="session-info">
                          <span className="session-title">
                            <svg
                              stroke="currentColor"
                              fill="none"
                              strokeWidth="2"
                              viewBox="0 0 24 24"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              height="1em"
                              width="1em"
                              style={{ marginRight: '0.5rem' }}
                            >
                              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                            </svg>
                            {session.title || 'Untitled Chat'}
                          </span>
                          {session.latest_message && (
                            <div className="session-preview">{session.latest_message}</div>
                          )}
                        </div>
                      )}
                      <div className="session-actions">
                        <button
                          className="edit-button"
                          onClick={e => {
                            e.stopPropagation();
                            startEditing(session);
                          }}
                        >
                          <svg
                            stroke="currentColor"
                            fill="none"
                            strokeWidth="2"
                            viewBox="0 0 24 24"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            height="1em"
                            width="1em"
                          >
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                          </svg>
                        </button>
                        <button
                          className="delete-button"
                          onClick={e => {
                            e.stopPropagation();
                            handleDeleteSession(session.id);
                          }}
                        >
                          <svg
                            stroke="currentColor"
                            fill="none"
                            strokeWidth="2"
                            viewBox="0 0 24 24"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            height="1em"
                            width="1em"
                          >
                            <polyline points="3 6 5 6 21 6"></polyline>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
        )}
      </div>
    </div>
  );
};

export default ChatList;
