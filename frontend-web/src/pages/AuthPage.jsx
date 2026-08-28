import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Film, ArrowLeft, Mail, Lock, User, Eye, EyeOff } from 'lucide-react';
import { apiUrl } from '../config/api';

export default function AuthPage({ mode = 'login' }) {
    const isRegisterMode = mode === 'register';
    const navigate = useNavigate();

    const [showPassword, setShowPassword] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitMessage, setSubmitMessage] = useState('');
    const [formData, setFormData] = useState({
        fullName: '',
        email: '',
        password: '',
        confirmPassword: ''
    });

    const labels = useMemo(() => {
        if (isRegisterMode) {
            return {
                title: 'Tạo tài khoản MovieStream',
                subtitle: 'Tham gia cộng đồng điện ảnh, lưu watchlist và nhận gợi ý cá nhân hóa từ AI.',
                submitText: 'Đăng ký ngay',
                switchText: 'Đã có tài khoản?',
                switchLink: '/login',
                switchCta: 'Đăng nhập'
            };
        }

        return {
            title: 'Đăng nhập MovieStream',
            subtitle: 'Tiếp tục hành trình khám phá phim với đề xuất thông minh theo gu của bạn.',
            submitText: 'Đăng nhập',
            switchText: 'Chưa có tài khoản?',
            switchLink: '/register',
            switchCta: 'Đăng ký miễn phí'
        };
    }, [isRegisterMode]);

    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitMessage('');

        if (isRegisterMode && formData.password !== formData.confirmPassword) {
            setSubmitMessage('Mật khẩu xác nhận chưa khớp. Vui lòng kiểm tra lại.');
            return;
        }

        setIsSubmitting(true);
        try {
            const endpoint = isRegisterMode ? '/api/v1/auth/register' : '/api/v1/auth/login';
            const body = isRegisterMode
                ? { fullName: formData.fullName, email: formData.email, password: formData.password }
                : { email: formData.email, password: formData.password };
            const response = await fetch(apiUrl(endpoint), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            });
            const data = await response.json().catch(() => ({}));

            if (!response.ok) {
                throw new Error(data.message || 'Không thể kết nối tới máy chủ xác thực.');
            }

            if (isRegisterMode) {
                setSubmitMessage('Đăng ký thành công. Đang chuyển tới trang đăng nhập...');
                setTimeout(() => navigate('/login'), 700);
            } else {
                localStorage.setItem('authToken', data.token);
                localStorage.setItem('authUser', JSON.stringify({
                    userId: data.userId,
                    fullName: data.fullName,
                    email: data.email,
                    role: data.role
                }));
                setSubmitMessage('Đăng nhập thành công');
                setTimeout(() => navigate(data.role === 'ADMIN' ? '/admin' : '/'), 700);
            }
        } catch (error) {
            setSubmitMessage(error.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="min-h-screen bg-[#09090A] text-white relative overflow-hidden font-sans">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_20%,rgba(255,184,0,0.18),transparent_42%),radial-gradient(circle_at_85%_15%,rgba(56,189,248,0.18),transparent_34%),linear-gradient(135deg,#09090A_0%,#0f1117_45%,#09090A_100%)]" />
            <div className="pointer-events-none absolute -top-24 right-10 w-64 h-64 rounded-full bg-cyan-400/10 blur-3xl" />
            <div className="pointer-events-none absolute bottom-0 left-0 w-72 h-72 rounded-full bg-[#ffb800]/10 blur-3xl" />

            <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-10">
                <div className="flex items-center justify-between mb-8 sm:mb-12">
                    <Link
                        to="/"
                        className="inline-flex items-center gap-2 text-sm text-gray-300 hover:text-[#ffb800] transition"
                    >
                        <ArrowLeft className="w-4 h-4" /> Về trang chủ
                    </Link>

                    <Link to="/" className="flex items-center gap-2.5 group">
                        <div className="p-2 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/25 group-hover:scale-105 transition-transform">
                            <Film className="w-5 h-5" />
                        </div>
                        <span className="text-lg sm:text-xl font-black tracking-wider uppercase bg-gradient-to-r from-white via-slate-200 to-cyan-400 bg-clip-text text-transparent">
                            Cine<span className="text-cyan-400">Pulse</span>
                        </span>
                    </Link>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-stretch">
                    <section className="rounded-3xl border border-white/10 bg-[#121215]/75 backdrop-blur-xl p-6 sm:p-8 shadow-[0_22px_60px_rgba(0,0,0,0.5)] animate-[cardIn_0.55s_ease-out]">
                        <p className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.22em] font-bold text-[#ffb800] bg-[#ffb800]/10 border border-[#ffb800]/35 rounded-full px-3 py-1 mb-4">
                            MovieStream Account
                        </p>

                        <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">{labels.title}</h1>
                        <p className="text-sm text-gray-400 mt-2.5 leading-relaxed">{labels.subtitle}</p>

                        <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
                            {isRegisterMode && (
                                <div>
                                    <label htmlFor="fullName" className="text-xs text-gray-300 font-semibold">Họ và tên</label>
                                    <div className="mt-1.5 relative">
                                        <User className="absolute left-3 top-3.5 w-4 h-4 text-gray-500" />
                                        <input
                                            id="fullName"
                                            name="fullName"
                                            value={formData.fullName}
                                            onChange={handleChange}
                                            required
                                            placeholder="Nguyễn Văn A"
                                            className="w-full bg-[#1a1c23] border border-white/10 rounded-xl pl-10 pr-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-[#ffb800]/50 focus:border-[#ffb800]/60 transition"
                                        />
                                    </div>
                                </div>
                            )}

                            <div>
                                <label htmlFor="email" className="text-xs text-gray-300 font-semibold">Email</label>
                                <div className="mt-1.5 relative">
                                    <Mail className="absolute left-3 top-3.5 w-4 h-4 text-gray-500" />
                                    <input
                                        id="email"
                                        name="email"
                                        type="email"
                                        value={formData.email}
                                        onChange={handleChange}
                                        required
                                        placeholder="ban@email.com"
                                        className="w-full bg-[#1a1c23] border border-white/10 rounded-xl pl-10 pr-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-cyan-500/45 focus:border-cyan-500/60 transition"
                                    />
                                </div>
                            </div>

                            <div>
                                <label htmlFor="password" className="text-xs text-gray-300 font-semibold">Mật khẩu</label>
                                <div className="mt-1.5 relative">
                                    <Lock className="absolute left-3 top-3.5 w-4 h-4 text-gray-500" />
                                    <input
                                        id="password"
                                        name="password"
                                        type={showPassword ? 'text' : 'password'}
                                        value={formData.password}
                                        onChange={handleChange}
                                        required
                                        minLength={6}
                                        placeholder="Tối thiểu 6 ký tự"
                                        className="w-full bg-[#1a1c23] border border-white/10 rounded-xl pl-10 pr-11 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-[#ffb800]/50 focus:border-[#ffb800]/60 transition"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((prev) => !prev)}
                                        className="absolute right-3 top-3 text-gray-400 hover:text-[#ffb800] transition"
                                        aria-label="Ẩn hoặc hiện mật khẩu"
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </div>

                            {isRegisterMode && (
                                <div>
                                    <label htmlFor="confirmPassword" className="text-xs text-gray-300 font-semibold">Xác nhận mật khẩu</label>
                                    <div className="mt-1.5 relative">
                                        <Lock className="absolute left-3 top-3.5 w-4 h-4 text-gray-500" />
                                        <input
                                            id="confirmPassword"
                                            name="confirmPassword"
                                            type="password"
                                            value={formData.confirmPassword}
                                            onChange={handleChange}
                                            required
                                            minLength={6}
                                            placeholder="Nhập lại mật khẩu"
                                            className="w-full bg-[#1a1c23] border border-white/10 rounded-xl pl-10 pr-3 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-cyan-500/45 focus:border-cyan-500/60 transition"
                                        />
                                    </div>
                                </div>
                            )}

                            {!isRegisterMode && (
                                <div className="flex items-center justify-end">
                                    <a href="#" className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 transition">Quên mật khẩu?</a>
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className="w-full rounded-xl py-2.5 px-4 text-sm font-black tracking-wide bg-gradient-to-r from-[#ffb800] to-[#ffc72c] text-[#09090A] hover:brightness-105 disabled:opacity-65 disabled:cursor-not-allowed transition shadow-[0_8px_26px_rgba(255,184,0,0.35)]"
                            >
                                {isSubmitting ? 'Đang xử lý...' : labels.submitText}
                            </button>

                            {submitMessage && (
                                <p className="text-xs rounded-lg border border-[#ffb800]/30 bg-[#ffb800]/8 text-[#ffd86b] px-3 py-2">
                                    {submitMessage}
                                </p>
                            )}
                        </form>

                        <p className="text-xs text-gray-400 mt-4">
                            {labels.switchText}{' '}
                            <Link to={labels.switchLink} className="font-bold text-cyan-300 hover:text-cyan-200 transition">
                                {labels.switchCta}
                            </Link>
                        </p>
                    </section>

                    <aside className="rounded-3xl border border-white/10 bg-[#0f1118]/70 p-6 sm:p-8 backdrop-blur-xl animate-[cardIn_0.75s_ease-out]">
                        <h2 className="text-xl sm:text-2xl font-black tracking-tight">Trải nghiệm cá nhân hóa theo gu phim của bạn</h2>
                        <div className="h-1 w-24 bg-gradient-to-r from-[#ffb800] to-cyan-400 rounded-full mt-3" />

                        <div className="mt-6 space-y-3">
                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                                <p className="text-xs uppercase tracking-wider text-[#ffb800] font-bold">AI Recommendation</p>
                                <p className="text-sm text-gray-300 mt-1.5">Nhận gợi ý theo tâm trạng, thể loại yêu thích và lịch sử xem phim.</p>
                            </div>

                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                                <p className="text-xs uppercase tracking-wider text-cyan-300 font-bold">Watchlist Sync</p>
                                <p className="text-sm text-gray-300 mt-1.5">Lưu phim muốn xem, đánh dấu đã xem và đồng bộ trên mọi thiết bị.</p>
                            </div>

                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                                <p className="text-xs uppercase tracking-wider text-[#ffb800] font-bold">Top Charts Alerts</p>
                                <p className="text-sm text-gray-300 mt-1.5">Cập nhật nhanh các bảng xếp hạng phim nổi bật theo tuần.</p>
                            </div>
                        </div>
                    </aside>
                </div>
            </div>
        </div>
    );
}
