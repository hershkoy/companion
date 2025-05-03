import React, { useState, useEffect, useRef } from 'react';
import { useAppSelector, useAppDispatch } from '../../hooks/redux';
import { AudioRecorder } from './AudioRecorder';
import { AudioPlayer } from './AudioPlayer';
import { fetchMessages } from '../../store/slices/chatSlice';
import './ChatWindow.css';

interface ChatWindowProps {
  sessionId?: string;
}

const ChatWindow: React.FC<ChatWindowProps> = ({ sessionId }) => {
  console.log('[ChatWindow] RENDER', { sessionId });
  const dispatch = useAppDispatch();
  const { messages, status, lastAudioMessageId } = useAppSelector(state => state.chat);
  console.log('[ChatWindow] Rendering messages:', messages);
  const [currentPlayingIndex, setCurrentPlayingIndex] = useState<{ messageId: string; segmentIndex: number } | null>(null);
  const playedMessagesRef = useRef<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Start playback when a new audio message arrives
  useEffect(() => {
    if (lastAudioMessageId && !playedMessagesRef.current.has(lastAudioMessageId)) {
      playedMessagesRef.current.add(lastAudioMessageId);
      setCurrentPlayingIndex({ messageId: lastAudioMessageId, segmentIndex: 0 });
      console.log('[ChatWindow] Set currentPlayingIndex to', { messageId: lastAudioMessageId, segmentIndex: 0 });
    }
  }, [lastAudioMessageId]);

  // Handle audio segment completion
  const handleAudioComplete = (messageId: string, segmentIndex: number, totalSegments: number) => {
    console.log('[ChatWindow] Audio segment ended', { messageId, segmentIndex, totalSegments });
    if (segmentIndex < totalSegments - 1) {
      // Play next segment in the same message
      setCurrentPlayingIndex({ messageId, segmentIndex: segmentIndex + 1 });
      console.log('[ChatWindow] Advancing to next segment', { messageId, segmentIndex: segmentIndex + 1 });
    } else {
      // End of segments for this message
      setCurrentPlayingIndex(null);
      console.log('[ChatWindow] Finished all segments for message', messageId);
    }
  };

  useEffect(() => {
    console.log('[ChatWindow] MOUNT', sessionId);
    return () => {
      console.log('[ChatWindow] UNMOUNT', sessionId);
    };
  }, [sessionId]);

  return (
    <div className="chat-window">
      <div className="messages">
        {(messages || []).map(message => (
          <div 
            key={message.id} 
            className={`message ${message.role} ${message.role === 'assistant' ? 'with-avatar' : ''}`}
          >
            {message.role === 'assistant' && (
              <div className="avatar">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 16v-4" />
                  <path d="M12 8h.01" />
                </svg>
              </div>
            )}
            <div className="message-content">
              <div className="message-text">{message.content}</div>
              {message.role === 'assistant' && message.audioSegments && (
                <div className="audio-segments">
                  <div className="assistant-full-message">{message.content}</div>
                  {message.audioSegments.map((segment, index) => {
                    const shouldPlay =
                      currentPlayingIndex?.messageId === message.id &&
                      currentPlayingIndex?.segmentIndex === index;
                    console.log('[ChatWindow] Rendering <audio>', {
                      messageId: message.id,
                      segmentIndex: index,
                      shouldPlay,
                      src: segment.audio.slice(0, 32) + '...'
                    });
                    return (
                      <audio
                        key={index}
                        src={`data:audio/wav;base64,${segment.audio}`}
                        autoPlay={shouldPlay}
                        onEnded={() => handleAudioComplete(
                          message.id,
                          index,
                          message.audioSegments?.length || 0
                        )}
                        style={{ display: 'none' }}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ))}
        {status === 'loading' && (
          <div className="message system">
            <div className="typing-indicator">
              <span></span>
              <span></span>
              <span></span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>
      <div className="input-area">
        <AudioRecorder sessionId={sessionId} />
      </div>
    </div>
  );
};

export default ChatWindow;
