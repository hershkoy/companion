import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit';
import { ChatState, Message, Session } from '../../types/chat';
import { apiClient } from '../../api/config';
import { AudioResponse } from '../../types/api';

const initialState: ChatState = {
  messages: [],
  sessions: [],
  currentSessionId: null,
  status: 'idle',
  error: null,
  currentRequest: null,
  lastAudioMessageId: null
};

// Deduplication map for in-flight messages requests
const inflightMessagesRequests: Record<string, Promise<any>> = {};

// Fetch all sessions
export const fetchSessions = createAsyncThunk(
  'chat/fetchSessions',
  async () => {
    const response = await apiClient.get('/sessions');
    // Map session_id to id for each session
    return (Array.isArray(response.data) ? response.data : response.data.sessions).map((s: any) => ({
      ...s,
      id: s.session_id || s.id,
    }));
  }
);

// Fetch messages for a session
export const fetchMessages = createAsyncThunk(
  'chat/fetchMessages',
  async (sessionId: string) => {
    if (Object.prototype.hasOwnProperty.call(inflightMessagesRequests, sessionId)) {
      console.log('[Chat] Deduplicated fetchMessages for session:', sessionId);
      return inflightMessagesRequests[sessionId];
    }
    // Set the promise in the map immediately
    inflightMessagesRequests[sessionId] = (async () => {
      const response = await apiClient.get(`/sessions/${sessionId}/messages`);
      console.log('[fetchMessages] API response:', response.data);
      // Support both array and object response formats
      if (Array.isArray(response.data)) {
        return response.data;
      } else if (response.data && Array.isArray(response.data.messages)) {
        return response.data.messages;
      } else {
        return [];
      }
    })();
    return inflightMessagesRequests[sessionId];
  }
);

// Create a new session
export const createSession = createAsyncThunk(
  'chat/createSession',
  async (title: string) => {
    const response = await apiClient.post('/sessions', { title });
    return response.data.session;
  }
);

// Delete a session
export const deleteSession = createAsyncThunk(
  'chat/deleteSession',
  async (sessionId: string) => {
    await apiClient.delete(`/sessions/${sessionId}`);
    return sessionId;
  }
);

// Update session title
export const updateSessionTitle = createAsyncThunk(
  'chat/updateSessionTitle',
  async ({ sessionId, title }: { sessionId: string; title: string }) => {
    const response = await apiClient.put(`/sessions/${sessionId}`, { title });
    return response.data.session;
  }
);

// Send a text message
export const sendMessage = createAsyncThunk(
  'chat/sendMessage',
  async ({ sessionId, content }: { sessionId: string; content: string }) => {
    const response = await apiClient.post(`/sessions/${sessionId}/messages`, {
      content,
      role: 'user'
    });
    return response.data.message;
  }
);

// Send an audio message
export const sendAudioMessage = createAsyncThunk(
  'chat/sendAudioMessage',
  async ({ sessionId, audioBlob }: { sessionId: string; audioBlob: Blob }, { dispatch }) => {
    const formData = new FormData();
    formData.append('audio', audioBlob);
    formData.append('sessionId', sessionId);

    // Always use /api/transcribe for both new and existing sessions
    const response = await apiClient.post('/transcribe', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const { session_id, response: aiResponse, transcription } = response.data;
    const now = new Date().toISOString();
    const message = {
      id: `${session_id}-user-1-${Date.now()}`,
      content: transcription,
      role: 'user' as 'user',
      created_at: now,
      updated_at: now,
      timestamp: now,
    };
    dispatch(setCurrentSession(session_id));
    const segments = aiResponse?.segments || undefined;
    const agentMessage = aiResponse?.agentMessage || undefined;
    return { message, session_id, segments, agentMessage };
  }
);

const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    setCurrentSession: (state, action: PayloadAction<string | null>) => {
      state.currentSessionId = action.payload;
    },
    clearMessages: (state) => {
      state.messages = [];
      state.status = 'idle';
      state.error = null;
    },
    abortCurrentRequest: (state) => {
      if (state.currentRequest) {
        state.currentRequest.abort();
        state.currentRequest = null;
      }
    },
    setMessages: (state, action: PayloadAction<Array<Message>>) => {
      state.messages = action.payload;
    }
  },
  extraReducers: (builder) => {
    // Fetch sessions
    builder
      .addCase(fetchSessions.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(fetchSessions.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.sessions = action.payload;
      })
      .addCase(fetchSessions.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message || 'Failed to fetch sessions';
      })

    // Fetch messages
      .addCase(fetchMessages.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(fetchMessages.fulfilled, (state, action) => {
        console.log('[fetchMessages.fulfilled] payload:', action.payload);
        state.status = 'succeeded';
        state.messages = action.payload;
        console.log('[fetchMessages.fulfilled] state.messages:', state.messages);
      })
      .addCase(fetchMessages.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message || 'Failed to fetch messages';
      })

    // Create session
      .addCase(createSession.fulfilled, (state, action) => {
        state.sessions.unshift(action.payload);
        state.currentSessionId = action.payload.id;
      })

    // Delete session
      .addCase(deleteSession.fulfilled, (state, action) => {
        state.sessions = state.sessions.filter(session => session.id !== action.payload);
        if (state.currentSessionId === action.payload) {
          state.currentSessionId = null;
          state.messages = [];
        }
      })

    // Update session title
      .addCase(updateSessionTitle.fulfilled, (state, action) => {
        const index = state.sessions.findIndex(session => session.id === action.payload.id);
        if (index !== -1) {
          state.sessions[index] = action.payload;
        }
      })

    // Send message cases
    builder
      .addCase(sendMessage.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(sendMessage.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.messages.push(action.payload);
      })
      .addCase(sendMessage.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message || 'Failed to send message';
      })

    // Send audio message cases
      .addCase(sendAudioMessage.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(sendAudioMessage.fulfilled, (state, action) => {
        state.status = 'succeeded';
        console.debug('[sendAudioMessage.fulfilled] payload:', action.payload);
        // Always push the user message first
        const userMsg = action.payload.message;
        state.messages.push(userMsg);
        state.lastAudioMessageId = userMsg.id;
        console.debug('[sendAudioMessage.fulfilled] user message pushed:', userMsg);
        // If there is an assistant message (agentMessage), push it too
        if (action.payload.agentMessage) {
          let assistantMsg: any = {
            id: `${action.payload.session_id}-assistant-1-${Date.now()}`,
            content: action.payload.agentMessage,
            role: 'assistant',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            timestamp: new Date().toISOString(),
          };
          // Attach audioSegments if present
          if (action.payload.segments) {
            assistantMsg.audioSegments = action.payload.segments;
            console.debug('[sendAudioMessage.fulfilled] assistant message with audioSegments:', assistantMsg);
          } else {
            console.debug('[sendAudioMessage.fulfilled] assistant message (no audioSegments):', assistantMsg);
          }
          state.messages.push(assistantMsg);
          state.lastAudioMessageId = assistantMsg.id;
        }
        if (action.payload.session_id && state.currentSessionId !== action.payload.session_id) {
          state.currentSessionId = action.payload.session_id;
        }
        console.debug('[sendAudioMessage.fulfilled] Redux state updated:', state);
      })
      .addCase(sendAudioMessage.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message || 'Failed to send audio message';
      });
  }
});

export const { setCurrentSession, clearMessages, abortCurrentRequest, setMessages } = chatSlice.actions;
export default chatSlice.reducer;
