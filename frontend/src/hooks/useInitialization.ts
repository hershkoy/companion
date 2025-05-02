import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import type { AppDispatch, RootState } from '../store/store';
import { fetchModels, fetchConfig, resetInitialization } from '../store/slices/configSlice';
import { fetchMessages } from '../store/slices/chatSlice';
import { apiClient } from '../api/config';

interface InitializationState {
  isLoading: boolean;
  error: string | null;
}

let instanceCounter = 0;

export function useInitialization(sessionId: string | undefined): InitializationState {
  const instanceId = useRef(++instanceCounter).current;
  const dispatch = useDispatch<AppDispatch>();
  const { isInitialized, status, error: configError, modelList } = useSelector((state: RootState) => state.config);
  const { messages } = useSelector((state: RootState) => state.chat);
  const [state, setState] = useState<InitializationState>({ isLoading: false, error: null });
  const isLoadingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const initTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const hasFetched = useRef<{ [sessionId: string]: boolean }>({});

  let mounted = true;
  // Define loadData before useEffect
  async function loadData() {
    if (!sessionId || !mounted) {
      console.log('[Init] Skipping loadData - invalid state:', { sessionId, mounted });
      return;
    }

    if (isLoadingRef.current) {
      console.log('[Init] Already loading, skipping');
      return;
    }

    console.log('[Init] Starting initialization for session:', sessionId);

    try {
      isLoadingRef.current = true;
      setState(prev => ({ ...prev, isLoading: true, error: null }));
      console.log('[Init] Set loading state to true');

      // Cancel any in-flight requests
      if (abortControllerRef.current) {
        console.log('[Init] Aborting previous requests');
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      // Fetch models only if needed
      if ((status === 'idle' || status === 'failed') && modelList.length === 0) {
        console.log('[Init] Fetching models...');
        const modelsResult = await dispatch(fetchModels()).unwrap();
        console.log('[Init] Models fetched:', modelsResult);
      } else {
        console.log('[Init] Skipping models fetch, already loaded.');
      }

      // Create or ensure session exists
      console.log('[Init] Ensuring session exists...');
      try {
        await apiClient.get(`/sessions/${sessionId}`);
      } catch (error: any) {
        if (error.response?.status === 404) {
          console.log('[Init] Session not found, creating new session');
          await apiClient.post('/sessions', {
            title: 'New Chat',
            model_name: modelList[0]?.id
          });
        } else {
          throw error;
        }
      }

      // Then fetch config
      console.log('[Init] Fetching config...');
      const configResult = await dispatch(fetchConfig(sessionId)).unwrap();
      console.log('[Init] Config fetched:', configResult);
      if (!mounted) {
        console.log('[Init] Component unmounted during config fetch');
        return;
      }

      // Finally fetch messages
      console.log('[Init] Fetching messages...');
      const messagesResult = await dispatch(fetchMessages(sessionId)).unwrap();
      console.log('[Init] Messages fetched:', messagesResult);
      console.log('[Init] Messages in Redux state:', messages);

      if (mounted) {
        setState(prev => ({ ...prev, isLoading: false, error: null }));
        console.log('[Init] Initialization completed successfully');
      }
      // Mark as fetched only after successful completion
      hasFetched.current[sessionId] = true;
    } catch (err: unknown) {
      if (mounted) {
        // If it's a canceled request, don't show an error
        if (err instanceof Error && err.name === 'CanceledError') {
          console.log('[Init] Request was canceled');
          setState(prev => ({ ...prev, isLoading: false, error: null }));
          return;
        }

        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred';
        console.error('[Init] Error during initialization:', {
          error: err,
          message: errorMessage,
          sessionId
        });
        setState(prev => ({ ...prev, isLoading: false, error: errorMessage }));

        // Reset initialization state to allow retrying
        dispatch(resetInitialization());
      }
    } finally {
      if (mounted) {
        isLoadingRef.current = false;
        console.log('[Init] Reset loading state');
      }
    }
  }

  useEffect(() => {
    console.log(`[useInitialization] MOUNT instance=${instanceId} sessionId=`, sessionId);
    let mounted = true;

    // Always clear any previous timeout
    if (initTimeoutRef.current) {
      clearTimeout(initTimeoutRef.current);
      initTimeoutRef.current = null;
    }

    if (!sessionId) return;
    if (hasFetched.current[sessionId]) {
      console.log('[useInitialization] Already fetched for', sessionId);
      return;
    }

    // Only set the timeout if not already loading
    if (!isLoadingRef.current) {
      initTimeoutRef.current = setTimeout(() => {
        if (!mounted) return;
        console.log('[Init] Starting initialization process');
        loadData();
      }, 100);
    }

    // Cleanup function
    return () => {
      mounted = false;
      console.log(`[useInitialization] UNMOUNT instance=${instanceId} sessionId=`, sessionId);
      if (abortControllerRef.current) {
        console.log('[Init] Cleanup: Aborting pending requests');
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      if (initTimeoutRef.current) {
        clearTimeout(initTimeoutRef.current);
        initTimeoutRef.current = null;
      }
      isLoadingRef.current = false;
    };
  }, [dispatch, sessionId, isInitialized, status, modelList, messages]);

  // Update local error state when Redux error state changes
  useEffect(() => {
    if (configError) {
      console.log('[Init] Config error state updated:', configError);
      setState(prev => ({ ...prev, error: configError }));
    }
  }, [configError]);

  return state;
} 