import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';

export default function AdminPage() {
    const navigate = useNavigate();
    const authUser = JSON.parse(localStorage.getItem('authUser') || '{}');

    useEffect(() => {
        if (!localStorage.getItem('authToken')) {
            navigate('/login', { replace: true });
            return;
        }

        if (authUser.role !== 'ADMIN') {
            navigate('/profile', { replace: true });
        }
    }, [authUser.role, navigate]);

    if (authUser.role !== 'ADMIN') {
        return null;
    }

    return (
        <div className="min-h-screen bg-[#09090A] text-white font-sans">
            <Navbar />
            <main className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 py-12">
                <section className="min-h-80 rounded-3xl border border-white/10 bg-[#121215] flex items-center justify-center">
                    <h1 className="text-2xl font-black text-white">Trang quản trị</h1>
                </section>
            </main>
        </div>
    );
}
