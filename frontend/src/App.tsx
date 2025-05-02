import React, { Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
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

function App(): React.ReactElement {
  return (
    <div className="app">
      <Suspense fallback={<LoadingFallback />}>
        <Routes>
          <Route
            path="/chat/:sessionId"
            element={
              <MainLayout>
                <ChatPage />
              </MainLayout>
            }
          />
          <Route path="/config" element={<ConfigPage />} />
          <Route
            path="/"
            element={
              <MainLayout>
                <ChatPage />
              </MainLayout>
            }
          />
        </Routes>
      </Suspense>
    </div>
  );
}

export default App;
