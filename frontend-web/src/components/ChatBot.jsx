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
      text: 'Chào bạn! Mình là AI Assistant. Bạn muốn tìm phim gì hôm nay?',
      movies: []
    }
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [selectedMood, setSelectedMood] = useState('Bình thường');
  const [loading, setLoading] = useState(false);

  const chatEndRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, isOpen]);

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
          text: 'Có lỗi kết nối tới Server AI. Vui lòng thử lại sau!',
          movies: []
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-40 flex flex-col items-end font-sans">

      {/* 1. Cua so Chatbot khi mo */}
      {isOpen && (
        <div className="w-[360px] sm:w-[400px] h-[520px] bg-[#121215] border border-white/10 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.8)] overflow-hidden flex flex-col mb-4 animate-in fade-in slide-in-from-bottom-5 duration-200">

          {/* Header Widget */}
          <div className="bg-gradient-to-r from-[#17171c] via-[#121215] to-[#0a0a0d] p-3.5 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 bg-[#ffb800]/15 border border-[#ffb800]/30 rounded-lg text-[#ffd34d]">
                <Film className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
                  MovieStream AI <Sparkles className="w-3.5 h-3.5 text-[#ffb800]" />
                </h3>
                <p className="text-[10px] text-gray-400">Trợ lý tư vấn phim</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedMood}
                onChange={(e) => setSelectedMood(e.target.value)}
                className="bg-[#1c1c22] text-[11px] text-[#ffd34d] font-medium focus:outline-none cursor-pointer rounded-md px-2 py-1 border border-white/10"
              >
                <option value="Bình thường">😐 Thường</option>
                <option value="Hào hứng">🔥 Hào hứng</option>
                <option value="Thư giãn">☕ Thư giãn</option>
                <option value="Buồn">🌧️ Buồn</option>
                <option value="Tò mò">🧐 Tò mò</option>
              </select>

              <button
                onClick={() => setIsOpen(false)}
                className="text-gray-400 hover:text-white p-1 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Danh sach tin nhan */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-[#0a0a0d]/80 text-xs">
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
                        // Tuy chinh the in dam (strong)
                        strong: ({ node, ...props }) => <strong className="font-bold text-[#ffb800]" {...props} />,
                        // Tuy chinh doan van (p)
                        p: ({ node, ...props }) => <p className="mb-2 last:mb-0" {...props} />,
                        // Tuy chinh danh sach (ul/li)
                        ul: ({ node, ...props }) => <ul className="list-disc pl-4 mb-2" {...props} />,
                        li: ({ node, ...props }) => <li className="mb-1" {...props} />
                      }}
                    >
                      {msg.text}
                    </ReactMarkdown>
                  </div>

                  {/* Truyen callback onSelectMovie xuong tung MovieCard */}
                  {msg.movies && msg.movies.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-white/10 space-y-1.5">
                      <p className="text-[10px] font-bold text-[#ffb800] uppercase tracking-wider">
                        🍿 Đề xuất cho bạn:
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
                <span className="bg-[#18181c] px-3 py-1.5 rounded-xl text-[11px] border border-white/5">
                  AI đang tìm phim phù hợp...
                </span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Form nhap lieu */}
          <form onSubmit={handleSendMessage} className="p-2.5 bg-[#121215] border-t border-white/10 flex gap-2">
            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Hỏi AI (vd: Phim học đường Mỹ)..."
              className="flex-1 bg-[#1c1c22] text-white placeholder-gray-500 text-xs rounded-lg px-3 py-2 border border-white/10 focus:outline-none focus:border-[#ffb800]/60"
            />
            <button
              type="submit"
              disabled={loading || !inputQuery.trim()}
              className="bg-[#ffb800] hover:bg-[#ffc72c] disabled:opacity-50 text-[#09090a] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* 2. Nut Bat/Tat Chatbot Tron Floating */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="bg-[#ffb800] hover:bg-[#ffc72c] text-[#09090a] p-3.5 rounded-full shadow-[0_8px_25px_rgba(255,184,0,0.4)] flex items-center justify-center transition-all duration-300 hover:scale-110 active:scale-95 cursor-pointer group relative"
      >
        {isOpen ? <X className="w-6 h-6" /> : <MessageCircle className="w-6 h-6 fill-current" />}

        {!isOpen && (
          <span className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-[#ff4d57] border-2 border-[#09090a] rounded-full animate-ping"></span>
        )}
      </button>
    </div>
  );
}