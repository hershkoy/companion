import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/config';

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

  return {
    isLoading: configLoading || messagesLoading,
    error: configError || messagesError,
    config,
    messages,
  };
} 