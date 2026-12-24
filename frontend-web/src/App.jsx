import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import HomePage from './pages/HomePage';
import MoviesPage from './pages/MoviesPage';
import MovieDetailPage from './pages/MovieDetailPage';
import ActorPage from './pages/ActorPage';
import AuthPage from './pages/AuthPage';
import ProfilePage from './pages/ProfilePage';
import AdminPage from './pages/AdminPage';
import MyTicketsPage from './pages/MyTicketsPage';
import PaymentReturnPage from './pages/PaymentReturnPage';
import ChatBot from './components/ChatBot';

const HIDDEN_CHATBOT_PREFIXES = ['/login', '/register', '/admin'];

function GlobalChatBot() {
  const location = useLocation();
  const navigate = useNavigate();

  const shouldHide = HIDDEN_CHATBOT_PREFIXES.some(
    (prefix) => location.pathname === prefix || location.pathname.startsWith(`${prefix}/`)
  );
  if (shouldHide) {
    return null;
  }

  const handleSelectMovie = (movie) => {
    const id = movie?.id || movie?.movie_id;
    if (id) {
      navigate(`/movie/${id}`);
    }
  };

  return <ChatBot onSelectMovie={handleSelectMovie} />;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/movies" element={<MoviesPage />} />
        <Route path="/search" element={<MoviesPage />} />
        <Route path="/movie/:id" element={<MovieDetailPage />} />
        <Route path="/actor/:name" element={<ActorPage />} />
        <Route path="/login" element={<AuthPage key="login" mode="login" />} />
        <Route path="/register" element={<AuthPage key="register" mode="register" />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/my-tickets" element={<MyTicketsPage />} />
        <Route path="/payment-return" element={<PaymentReturnPage />} />
      </Routes>
      <GlobalChatBot />
    </BrowserRouter>
  );
}
export default App;