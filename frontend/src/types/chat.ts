export interface AudioSegment {
  audio: string;
  text: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  audioSegments?: AudioSegment[];
}

export interface Session {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  latest_message?: string;
  isActive?: boolean;
}

export interface ChatState {
  messages: Array<Message>;
  sessions: Array<Session>;
  currentSessionId: string | null;
  status: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
  currentRequest: AbortController | null;
  lastAudioMessageId: string | null;
}

export interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  latest_message?: string;
  isActive?: boolean;
  messages: Message[];
}

export interface ModelConfig {
  name: string;
  id: string;
  size?: string;
  family?: string;
  quantization?: string;
  modified?: string;
  format?: string;
  parameters?: string;
  template?: string;
  context_length?: number;
}

export interface ThinkingMode {
  id: string;
  name: string;
  description: string;
}
