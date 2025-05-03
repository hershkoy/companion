import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/config';
import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { setMessages } from '../store/slices/chatSlice';

export function useInitialization(sessionId: string | undefined) {
  // Fetch config with React Query
  const {
    data: config,
    isLoading: configLoading,
    error: configError,
  } = useQuery({
    queryKey: ['sessionConfig', sessionId],
    queryFn: () => apiClient.get(`/sessions/${sessionId}/config`).then(res => res.data),
    enabled: !!sessionId,
    staleTime: 1000 * 60, // 1 minute
  });

  // Fetch messages with React Query
  const {
    data: messages,
    isLoading: messagesLoading,
    error: messagesError,
  } = useQuery({
    queryKey: ['sessionMessages', sessionId],
    queryFn: () => apiClient.get(`/sessions/${sessionId}/messages`).then(res => res.data),
    enabled: !!sessionId,
    staleTime: 1000 * 10, // 10 seconds
  });

  const dispatch = useDispatch();
  useEffect(() => {
    if (messages && sessionId) {
      dispatch(setMessages(messages));
    }
  }, [messages, sessionId, dispatch]);

  return {
    isLoading: configLoading || messagesLoading,
    error: configError || messagesError,
    config,
    messages,
  };
} 