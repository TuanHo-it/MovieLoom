import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import MovieCard from './MovieCard';
import { Send, Bot, User, Sparkles, Film, MessageCircle, X, RotateCcw } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { apiUrl } from '../config/api';
import { getValidToken, handleAuthError } from '../utils/authHelper';

const CHAT_STORAGE_KEY = 'movieloom_chatbot_session_v1';
const RECENT_WINDOW_MESSAGES = 6;
const MAX_SENT_HISTORY_MESSAGES = 20;
const MAX_STORED_UI_MESSAGES = 40;

const INITIAL_GREETING_MESSAGE = {
  sender: 'ai',
  text: 'Chào bạn! Mình là trợ lý MovieLoom. Bạn đang muốn tìm phim gì hôm nay?',
  movies: [],
  isGreeting: true
};

const QUICK_PROMPT_CHIPS = [
  'Phim hành động gay cấn',
  'Phim sắp ra rạp',
  'Phim chữa lành nhẹ nhàng',
  'Phim khoa học viễn tưởng hay'
];

function getFollowUpChips(movies, ragMode) {
  const hasMultiple = Array.isArray(movies) && movies.length >= 2;
  const chips = [
    'Còn phim nào khác không?',
    'Lọc sau năm 2020'
  ];
  if (ragMode !== 'movie_qa') {
    chips.push('Phim đầu tiên nói về gì?');
  }
  if (hasMultiple && ragMode !== 'compare') {
    chips.push('So sánh phim 1 & 2');
  }
  chips.push('Giống phim đầu tiên');
  return chips;
}

function loadInitialSession() {
  try {
    const raw = sessionStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) {
      return { messages: [INITIAL_GREETING_MESSAGE], conversationSummary: '', summarizedCount: 0 };
    }
    const parsed = JSON.parse(raw);
    const messages = Array.isArray(parsed?.messages) && parsed.messages.length > 0
      ? parsed.messages
      : [INITIAL_GREETING_MESSAGE];
    return {
      messages,
      conversationSummary: typeof parsed?.conversationSummary === 'string' ? parsed.conversationSummary : '',
      summarizedCount: Number.isInteger(parsed?.summarizedCount) && parsed.summarizedCount >= 0 ? parsed.summarizedCount : 0
    };
  } catch {
    return { messages: [INITIAL_GREETING_MESSAGE], conversationSummary: '', summarizedCount: 0 };
  }
}

export default function ChatBot({ onSelectMovie }) {
  const initialSession = useRef(loadInitialSession()).current;
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState(initialSession.messages);
  const [conversationSummary, setConversationSummary] = useState(initialSession.conversationSummary);
  const [summarizedCount, setSummarizedCount] = useState(initialSession.summarizedCount);
  const [inputQuery, setInputQuery] = useState('');
  const [selectedMood, setSelectedMood] = useState('Bình thường');
  const [loading, setLoading] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(getValidToken()));
  const [isPersonalized, setIsPersonalized] = useState(false);

  const chatEndRef = useRef(null);
  const inputRef = useRef(null);
  const silentAuthRetryRef = useRef(false);

  useEffect(() => {
    const handleAuthChange = () => {
      setIsAuthenticated(Boolean(getValidToken()));
      setIsPersonalized(false);
      if (silentAuthRetryRef.current) {
        return;
      }
      setMessages([INITIAL_GREETING_MESSAGE]);
      setConversationSummary('');
      setSummarizedCount(0);
      try {
        sessionStorage.removeItem(CHAT_STORAGE_KEY);
      } catch {
        // ignore
      }
    };
    window.addEventListener('auth-change', handleAuthChange);
    return () => window.removeEventListener('auth-change', handleAuthChange);
  }, []);

  useEffect(() => {
    try {
      let cappedMessages = messages;
      let storedSummarizedCount = summarizedCount;
      if (messages.length > MAX_STORED_UI_MESSAGES) {
        const dropCount = messages.length - MAX_STORED_UI_MESSAGES;
        const droppedRealCount = messages
          .slice(0, dropCount + 1)
          .filter((m) => !m.isGreeting && !m.isError).length;
        cappedMessages = [INITIAL_GREETING_MESSAGE, ...messages.slice(-(MAX_STORED_UI_MESSAGES - 1))];
        storedSummarizedCount = Math.max(0, summarizedCount - droppedRealCount);
      }
      sessionStorage.setItem(
        CHAT_STORAGE_KEY,
        JSON.stringify({
          messages: cappedMessages,
          conversationSummary,
          summarizedCount: storedSummarizedCount
        })
      );
    } catch {
      // Bo qua neu trinh duyet chan sessionStorage
    }
  }, [messages, conversationSummary, summarizedCount]);

  useEffect(() => {
    if (isOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    inputRef.current?.focus();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleResetChat = () => {
    if (loading) return;
    setMessages([INITIAL_GREETING_MESSAGE]);
    setConversationSummary('');
    setSummarizedCount(0);
    try {
      sessionStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // ignore
    }
    inputRef.current?.focus();
  };

  const sendQuery = async (rawText) => {
    const userText = (rawText || '').trim();
    if (!userText || loading) return;

    const realHistory = messages.filter((m) => !m.isGreeting && !m.isError);
    const effectiveSummarizedCount = Math.min(summarizedCount, realHistory.length);
    const unsummarizedTurns = realHistory.slice(effectiveSummarizedCount);
    const historyToSend = unsummarizedTurns
      .slice(-MAX_SENT_HISTORY_MESSAGES)
      .map((m) => ({
        role: m.sender === 'user' ? 'user' : 'assistant',
        text: m.text || '',
        recommendedMovieIds: (m.movies || [])
          .map((mv) => Number(mv?.id))
          .filter((id) => Number.isFinite(id) && id > 0),
        recommendedMovieTitles: (m.movies || [])
          .map((mv) => mv?.title)
          .filter(Boolean)
      }));

    setInputQuery('');
    setMessages((prev) => [...prev, { sender: 'user', text: userText }]);
    setLoading(true);

    try {
      const requestPayload = {
        userQuery: userText,
        userMood: selectedMood,
        topK: 3,
        chatHistory: historyToSend,
        conversationSummary: conversationSummary || undefined
      };

      const token = getValidToken();
      let response;
      try {
        response = await axios.post(
          apiUrl('/api/v1/recommendation/chat'),
          requestPayload,
          token ? { headers: { Authorization: `Bearer ${token}` } } : undefined
        );
      } catch (authErr) {
        // Neu token het han (401), xoa token cu va thu lai o che do khach de khong gian doan chat
        if (token && authErr?.response?.status === 401) {
          silentAuthRetryRef.current = true;
          try {
            handleAuthError(authErr.response);
          } finally {
            silentAuthRetryRef.current = false;
          }
          response = await axios.post(apiUrl('/api/v1/recommendation/chat'), requestPayload);
        } else {
          throw authErr;
        }
      }

      const data = response.data || {};
      if (typeof data.personalized === 'boolean') {
        setIsPersonalized(data.personalized);
      }
      if (typeof data.conversation_summary === 'string' && data.conversation_summary.trim()) {
        setConversationSummary(data.conversation_summary.trim());
        if (unsummarizedTurns.length > RECENT_WINDOW_MESSAGES) {
          const newlySummarized = unsummarizedTurns.length - RECENT_WINDOW_MESSAGES;
          setSummarizedCount(effectiveSummarizedCount + newlySummarized);
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: data.ai_explanation || 'Mình đã tìm các bộ phim phù hợp cho bạn:',
          movies: data.recommended_movies || [],
          personalized: Boolean(data.personalized),
          grounded: Boolean(data.grounded),
          ragMode: data.rag_mode || 'recommend'
        }
      ]);
    } catch (error) {
      console.error('Lỗi API:', error);
      const isRateLimited = error?.response?.status === 429;
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: isRateLimited
            ? 'Bạn đang gửi tin nhắn quá nhanh. Vui lòng đợi vài giây rồi thử lại nhé!'
            : 'Hiện chưa kết nối được với trợ lý gợi ý. Bạn vui lòng thử lại sau ít phút nhé!',
          movies: [],
          isError: true
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    await sendQuery(inputQuery);
  };

  const latestMessage = messages[messages.length - 1];
  const showQuickPrompts = !loading && messages.length === 1;
  const showFollowUpChips =
    !loading &&
    messages.length > 1 &&
    latestMessage?.sender === 'ai' &&
    Array.isArray(latestMessage?.movies) &&
    latestMessage.movies.length > 0;

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end font-sans">

      {/* Cua so chatbot */}
      {isOpen && (
        <div
          id="movieloom-chatbot-panel"
          role="dialog"
          aria-label="Trợ lý MovieLoom"
          className="fixed inset-x-3 bottom-20 top-20 sm:static sm:w-[400px] sm:h-[520px] max-h-[calc(100dvh-6rem)] bg-surface-elevated border border-line-strong rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.22)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col sm:mb-4"
        >

          {/* Tieu de widget */}
          <div className="bg-surface-elevated dark:bg-gradient-to-r dark:from-[#17171c] dark:via-[#121215] dark:to-[#0a0a0d] p-3.5 border-b border-line-subtle flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 bg-brand-soft border border-brand-border rounded-lg text-brand-text">
                <Film className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-sm text-ink-primary flex items-center gap-1.5">
                  Trợ lý MovieLoom <Sparkles className="w-3.5 h-3.5 text-brand-text" />
                </h3>
                <p className="text-xs text-ink-muted">
                  {isPersonalized || isAuthenticated
                    ? 'Cá nhân hóa theo gu & tâm trạng của bạn'
                    : 'Gợi ý phim theo gu & tâm trạng'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Chọn tâm trạng xem phim"
                value={selectedMood}
                onChange={(e) => setSelectedMood(e.target.value)}
                className="bg-surface-overlay text-xs text-brand-text font-medium focus:outline-none cursor-pointer rounded-md px-2 py-1 border border-line-subtle"
              >
                <option value="Bình thường">😐 Thường</option>
                <option value="Hào hứng">🔥 Hào hứng</option>
                <option value="Thư giãn">☕ Thư giãn</option>
                <option value="Buồn">🌧️ Buồn</option>
                <option value="Tò mò">🧐 Tò mò</option>
              </select>

              {messages.length > 1 && (
                <button
                  type="button"
                  title="Cuộc trò chuyện mới"
                  aria-label="Bắt đầu cuộc trò chuyện mới"
                  onClick={handleResetChat}
                  disabled={loading}
                  className="text-ink-muted hover:text-brand-text disabled:opacity-40 p-1 rounded-lg transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                aria-label="Đóng cửa sổ trợ lý"
                onClick={() => setIsOpen(false)}
                className="text-ink-muted hover:text-ink-primary p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Danh sach tin nhan */}
          <div
            aria-live="polite"
            className="flex-1 overflow-y-auto p-3 space-y-3 bg-surface-base/90 text-xs"
          >
            {messages.map((msg, index) => (
              <div
                key={index}
                className={`flex gap-2 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.sender === 'ai' && (
                  <div className="w-6 h-6 rounded-full bg-brand-soft border border-brand-border flex items-center justify-center shrink-0">
                    <Bot className="w-3.5 h-3.5 text-brand-text" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-xl p-3 leading-relaxed ${msg.sender === 'user'
                    ? 'bg-[#ffb800] text-[#09090a] font-semibold rounded-br-none'
                    : 'bg-surface-elevated text-ink-primary border border-line-subtle rounded-bl-none shadow-sm dark:shadow-none'
                    }`}
                >
                  <div className="text-xs sm:text-sm leading-relaxed">
                    <ReactMarkdown
                      components={{
                        strong: ({ node, ...props }) => (
                          <strong
                            className={`font-bold ${msg.sender === 'user' ? 'text-[#09090a] underline' : 'text-brand-text'}`}
                            {...props}
                          />
                        ),
                        p: ({ node, ...props }) => <p className="mb-2 last:mb-0" {...props} />,
                        ul: ({ node, ...props }) => <ul className="list-disc pl-4 mb-2" {...props} />,
                        li: ({ node, ...props }) => <li className="mb-1" {...props} />
                      }}
                    >
                      {msg.text}
                    </ReactMarkdown>
                  </div>

                  {/* Danh sach phim de xuat */}
                  {msg.movies && msg.movies.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-line-subtle space-y-1.5">
                      <p className="text-xs font-bold text-brand-text tracking-wide">
                        {msg.ragMode === 'compare'
                          ? 'Phim đang so sánh:'
                          : msg.ragMode === 'movie_qa'
                            ? 'Thông tin phim:'
                            : msg.personalized
                              ? 'Đề xuất cá nhân hóa cho bạn:'
                              : 'Đề xuất cho bạn:'}
                      </p>
                      {msg.movies.map((movie) => (
                        <MovieCard
                          key={movie.id || movie.title}
                          movie={movie}
                          onSelectMovie={onSelectMovie}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {msg.sender === 'user' && (
                  <div className="w-6 h-6 rounded-full bg-surface-subtle border border-line-subtle flex items-center justify-center shrink-0">
                    <User className="w-3.5 h-3.5 text-ink-secondary" />
                  </div>
                )}
              </div>
            ))}

            {showQuickPrompts && (
              <div className="pl-8 pt-1">
                <p className="text-[11px] text-ink-muted mb-1.5">Gợi ý nhanh:</p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PROMPT_CHIPS.map((promptText) => (
                    <button
                      key={promptText}
                      type="button"
                      onClick={() => sendQuery(promptText)}
                      className="text-[11px] text-brand-text bg-brand-soft hover:bg-[#ffb800]/20 border border-brand-border rounded-full px-2.5 py-1 transition cursor-pointer"
                    >
                      {promptText}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {showFollowUpChips && (
              <div className="pl-8 pt-1">
                <p className="text-[11px] text-ink-muted mb-1.5">Hỏi tiếp:</p>
                <div className="flex flex-wrap gap-1.5">
                  {getFollowUpChips(latestMessage.movies, latestMessage.ragMode).map((followUpText) => (
                    <button
                      key={followUpText}
                      type="button"
                      onClick={() => sendQuery(followUpText)}
                      className="text-[11px] text-ink-secondary hover:text-brand-text bg-surface-elevated hover:bg-brand-soft border border-line-subtle hover:border-brand-border rounded-full px-2.5 py-1 transition cursor-pointer"
                    >
                      {followUpText}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loading && (
              <div className="flex gap-2 items-center text-ink-muted text-xs">
                <Bot className="w-4 h-4 text-brand-text animate-pulse" />
                <span className="bg-surface-elevated px-3 py-1.5 rounded-xl text-xs border border-line-subtle">
                  Đang tìm phim phù hợp cho bạn...
                </span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Form nhap tin nhan */}
          <form onSubmit={handleSendMessage} className="p-2.5 bg-surface-elevated border-t border-line-subtle flex gap-2">
            <input
              ref={inputRef}
              type="text"
              aria-label="Nhập yêu cầu tư vấn phim"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Nhập phim bạn muốn tìm (vd: phim học đường Mỹ)..."
              className="flex-1 bg-surface-overlay text-ink-primary placeholder-ink-muted text-base sm:text-xs rounded-lg px-3 py-2 border border-line-subtle focus:outline-none focus:border-brand-border"
            />
            <button
              type="submit"
              aria-label="Gửi tin nhắn"
              disabled={loading || !inputQuery.trim()}
              className="bg-[#ffb800] hover:bg-[#ffc72c] disabled:opacity-50 text-[#09090a] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Nut mo va dong chatbot */}
      <button
        type="button"
        aria-label={isOpen ? 'Đóng trợ lý tư vấn phim' : 'Mở trợ lý tư vấn phim'}
        aria-expanded={isOpen}
        aria-controls="movieloom-chatbot-panel"
        onClick={() => setIsOpen(!isOpen)}
        className="bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090a] p-3.5 rounded-full shadow-[0_8px_25px_rgba(255,184,0,0.35)] flex items-center justify-center transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer group relative"
      >
        {isOpen ? <X className="w-6 h-6" /> : <MessageCircle className="w-6 h-6 fill-current" />}
      </button>
    </div>
  );
}