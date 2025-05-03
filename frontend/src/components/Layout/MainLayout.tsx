import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useOutlet } from 'react-router-dom';
import { useAppDispatch } from '../../hooks/redux';
import { fetchSessions, clearMessages, setCurrentSession } from '../../store/slices/chatSlice';
import ChatList from '../ChatList';
import './MainLayout.css';

const MainLayout: React.FC = () => {
  const outlet = useOutlet();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const hasFetchedSessions = useRef(false);

  console.log('[MainLayout] RENDER');
  useEffect(() => {
    console.log('[MainLayout] MOUNT');
    if (hasFetchedSessions.current) return;
    hasFetchedSessions.current = true;
    dispatch(fetchSessions());
    return () => {
      console.log('[MainLayout] UNMOUNT');
    };
  }, [dispatch]);

  useEffect(() => {
    console.log('[MainLayout] isSidebarOpen changed:', isSidebarOpen);
  }, [isSidebarOpen]);

  const handleCreateSession = () => {
    // Clear messages and reset current session
    dispatch(clearMessages());
    dispatch(setCurrentSession(null));
    // Navigate to root
    navigate('/');
  };

  const handleSelectSession = (sessionId: string) => {
    console.log('[MainLayout] handleSelectSession called, sessionId:', sessionId);
    navigate(`/chat/${sessionId}`);
  };

  const toggleSidebar = () => {
    setIsSidebarOpen(prev => {
      const next = !prev;
      console.log('[MainLayout] toggleSidebar, next:', next);
      return next;
    });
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
        {outlet}
      </main>
    </div>
  );
};

export default MainLayout; 