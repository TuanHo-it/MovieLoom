import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import MovieCard from './MovieCard';
import { Send, Bot, User, Sparkles, Film, MessageCircle, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { apiUrl } from '../config/api';

export default function ChatBot({ onSelectMovie }) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      sender: 'ai',
      text: 'Chào bạn! Mình là trợ lý MovieLoom. Bạn đang muốn tìm phim gì hôm nay?',
      movies: []
    }
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [selectedMood, setSelectedMood] = useState('Bình thường');
  const [loading, setLoading] = useState(false);

  const chatEndRef = useRef(null);
  const inputRef = useRef(null);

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

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!inputQuery.trim() || loading) return;

    const userText = inputQuery;
    setInputQuery('');
    setMessages((prev) => [...prev, { sender: 'user', text: userText }]);
    setLoading(true);

    try {
      const response = await axios.post(apiUrl('/api/v1/recommendation/chat'), {
        userQuery: userText,
        userMood: selectedMood,
        topK: 3
      });

      const data = response.data;
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: data.ai_explanation,
          movies: data.recommended_movies || []
        }
      ]);
    } catch (error) {
      console.error('Lỗi API:', error);
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: 'Hiện chưa kết nối được với trợ lý gợi ý. Bạn vui lòng thử lại sau ít phút nhé!',
          movies: []
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end font-sans">

      {/* Cua so chatbot */}
      {isOpen && (
        <div
          id="movieloom-chatbot-panel"
          role="dialog"
          aria-label="Trợ lý MovieLoom"
          className="fixed inset-x-3 bottom-20 top-20 sm:static sm:w-[400px] sm:h-[520px] max-h-[calc(100dvh-6rem)] bg-[#121215] border border-white/10 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col sm:mb-4"
        >

          {/* Tieu de widget */}
          <div className="bg-gradient-to-r from-[#17171c] via-[#121215] to-[#0a0a0d] p-3.5 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 bg-[#ffb800]/15 border border-[#ffb800]/30 rounded-lg text-[#ffd34d]">
                <Film className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-display font-bold text-sm text-white flex items-center gap-1.5">
                  Trợ lý MovieLoom <Sparkles className="w-3.5 h-3.5 text-[#ffb800]" />
                </h3>
                <p className="text-xs text-[#9a9aa6]">Gợi ý phim theo gu &amp; tâm trạng</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Chọn tâm trạng xem phim"
                value={selectedMood}
                onChange={(e) => setSelectedMood(e.target.value)}
                className="bg-[#18181c] text-xs text-[#ffd34d] font-medium focus:outline-none cursor-pointer rounded-md px-2 py-1 border border-white/10"
              >
                <option value="Bình thường">😐 Thường</option>
                <option value="Hào hứng">🔥 Hào hứng</option>
                <option value="Thư giãn">☕ Thư giãn</option>
                <option value="Buồn">🌧️ Buồn</option>
                <option value="Tò mò">🧐 Tò mò</option>
              </select>

              <button
                type="button"
                aria-label="Đóng cửa sổ trợ lý"
                onClick={() => setIsOpen(false)}
                className="text-gray-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Danh sach tin nhan */}
          <div
            aria-live="polite"
            className="flex-1 overflow-y-auto p-3 space-y-3 bg-[#0a0a0d]/80 text-xs"
          >
            {messages.map((msg, index) => (
              <div
                key={index}
                className={`flex gap-2 ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.sender === 'ai' && (
                  <div className="w-6 h-6 rounded-full bg-[#ffb800]/10 border border-[#ffb800]/30 flex items-center justify-center shrink-0">
                    <Bot className="w-3.5 h-3.5 text-[#ffb800]" />
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-xl p-3 leading-relaxed ${msg.sender === 'user'
                    ? 'bg-[#ffb800] text-[#09090a] font-semibold rounded-br-none'
                    : 'bg-[#18181c] text-gray-200 border border-white/10 rounded-bl-none'
                    }`}
                >
                  <div className="text-xs sm:text-sm leading-relaxed">
                    <ReactMarkdown
                      components={{
                        strong: ({ node, ...props }) => <strong className="font-bold text-[#ffb800]" {...props} />,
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
                    <div className="mt-2 pt-2 border-t border-white/10 space-y-1.5">
                      <p className="text-xs font-bold text-[#ffb800] tracking-wide">
                        Đề xuất cho bạn:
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
                  <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                    <User className="w-3.5 h-3.5 text-gray-300" />
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex gap-2 items-center text-gray-400 text-xs">
                <Bot className="w-4 h-4 text-[#ffb800] animate-pulse" />
                <span className="bg-[#18181c] px-3 py-1.5 rounded-xl text-xs border border-white/5">
                  Đang tìm phim phù hợp cho bạn...
                </span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Form nhap tin nhan */}
          <form onSubmit={handleSendMessage} className="p-2.5 bg-[#121215] border-t border-white/10 flex gap-2">
            <input
              ref={inputRef}
              type="text"
              aria-label="Nhập yêu cầu tư vấn phim"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Nhập phim bạn muốn tìm (vd: phim học đường Mỹ)..."
              className="flex-1 bg-[#18181c] text-white placeholder-[#9a9aa6] text-base sm:text-xs rounded-lg px-3 py-2 border border-white/10 focus:outline-none focus:border-[#ffb800]/60"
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