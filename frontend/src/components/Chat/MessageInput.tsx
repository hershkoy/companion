import React, { useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../hooks/redux';
import { sendMessage, createSession, setCurrentSession, fetchSessions } from '../../store/slices/chatSlice';
import ThinkingModeSelector from './ThinkingModeSelector';
import { useNavigate } from 'react-router-dom';

interface MessageInputProps {
  sessionId: string;
}

const MessageInput: React.FC<MessageInputProps> = ({ sessionId }) => {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [content, setContent] = useState('');
  const { thinkingMode } = useAppSelector(state => state.config);
  const { status } = useAppSelector(state => state.chat);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!content.trim()) return;

    try {
      let sid = sessionId;
      // If no sessionId, create a new session first
      if (!sid) {
        const session = await dispatch(createSession('New Chat')).unwrap();
        sid = session.id;
        dispatch(setCurrentSession(sid));
        dispatch(fetchSessions());
        // Change the URL to the new session without reloading
        navigate(`/chat/${sid}`, { replace: true });
      }
      await dispatch(
        sendMessage({
          sessionId: sid,
          content: content.trim(),
        })
      ).unwrap();
      setContent('');
    } catch (error) {
      console.error('Failed to send message:', error);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="message-input">
      <ThinkingModeSelector />
      <div className="input-container">
        <textarea
          value={content}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setContent(e.target.value)}
          placeholder="Type your message..."
          disabled={status === 'loading'}
        />
        <button type="submit" disabled={status === 'loading' || !content.trim()}>
          Send
        </button>
      </div>
    </form>
  );
};

export default MessageInput;
