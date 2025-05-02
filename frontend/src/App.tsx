import React, { Suspense, useEffect } from 'react';
import { Routes, Route, useLocation, Outlet } from 'react-router-dom';
import ChatPage from './pages/ChatPage';
import ConfigPage from './pages/ConfigPage';
import MainLayout from './components/Layout/MainLayout';
import LoadingFallback from './components/Common/LoadingFallback';

// Helper to generate a new session ID
const generateSessionId = (): string => {
  const timestamp = new Date().toISOString().replace(/[-:.]/g, '');
  const random = Math.random().toString(36).substring(2, 8);
  return `chat-${timestamp}-${random}`;
};

function MainLayoutWithLogs(props) {
  useEffect(() => {
    console.log('[MainLayoutWithLogs] MOUNT', props);
    return () => {
      console.log('[MainLayoutWithLogs] UNMOUNT', props);
    };
  }, []);
  return <MainLayout {...props}><Outlet /></MainLayout>;
}

function ChatPageWithLogs(props) {
  useEffect(() => {
    console.log('[ChatPageWithLogs] MOUNT', props);
    return () => {
      console.log('[ChatPageWithLogs] UNMOUNT', props);
    };
  }, []);
  return <ChatPage {...props} />;
}

function App(): React.ReactElement {
  console.log('[App] RENDER');
  const location = useLocation();
  useEffect(() => {
    console.log('[App] MOUNT');
    return () => {
      console.log('[App] UNMOUNT');
    };
  }, []);
  useEffect(() => {
    console.log('[App] Route changed:', location.pathname);
  }, [location]);
  return (
    <div className="app">
      <Suspense fallback={<LoadingFallbackWithLog />}>
        <Routes>
          <Route path="/" element={<MainLayoutWithLogs />}>
            <Route index element={<ChatPageWithLogs />} />
            <Route path="chat/:sessionId" element={<ChatPageWithLogs />} />
            <Route path="config" element={<ConfigPage />} />
          </Route>
        </Routes>
      </Suspense>
    </div>
  );
}

function LoadingFallbackWithLog() {
  useEffect(() => {
    console.log('[Suspense] LoadingFallback shown');
  }, []);
  return <LoadingFallback />;
}

export default App;
