import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch } from '../../hooks/redux';
import { fetchSessions } from '../../store/slices/chatSlice';
import ChatList from '../ChatList';
import './MainLayout.css';

interface MainLayoutProps {
  children: React.ReactNode;
}

const MainLayout: React.FC<MainLayoutProps> = ({ children }) => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const hasFetchedSessions = useRef(false);

  useEffect(() => {
    if (hasFetchedSessions.current) return;
    hasFetchedSessions.current = true;
    dispatch(fetchSessions());
  }, [dispatch]);

  const handleCreateSession = () => {
    const timestamp = new Date().toISOString().replace(/[-:.]/g, '');
    const random = Math.random().toString(36).substring(2, 8);
    const newSessionId = `chat-${timestamp}-${random}`;
    navigate(`/chat/${newSessionId}`);
  };

  const handleSelectSession = (sessionId: string) => {
    navigate(`/chat/${sessionId}`);
  };

  const toggleSidebar = () => {
    setIsSidebarOpen(!isSidebarOpen);
  };

  return (
    <div className="main-layout">
      <button 
        className="sidebar-toggle"
        onClick={toggleSidebar}
        aria-label={isSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
      >
        {isSidebarOpen ? '←' : '→'}
      </button>
      
      <div className={`sidebar ${isSidebarOpen ? 'open' : 'closed'}`}>
        <ChatList
          onCreateSession={handleCreateSession}
          onSelectSession={handleSelectSession}
        />
      </div>
      
      <main className="content">
        {children}
      </main>
    </div>
  );
};

export default MainLayout; 