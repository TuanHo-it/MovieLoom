"""RAG Engine cho Chatbot MovieLoom.

Cung cap:
1. LexicalBM25Index: Chi muc tu khoa BM25 co trong so truong (title/director/cast/genres/overview) khong phu thuoc goi ngoai.
2. reciprocal_rank_fusion (RRF): Hop nhat xep hang Dense FAISS va Lexical BM25.
3. Exact Metadata Retrieval cho che do movie_qa va compare (truy xuat dung phim tu lich su / ten phim).
4. Grounded Context Builder (<retrieved_movies>) va Grounded Generation (Gemini + Deterministic Fallback chong ao giac).
"""

from __future__ import annotations

import math
import re
import unicodedata
from collections import defaultdict
from enum import Enum
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

from google.genai import types
from rapidfuzz import fuzz, process

try:
    from .context_manager import ContextManager, ManagedContext, sanitize_text
except (ImportError, ValueError):
    from context_manager import ContextManager, ManagedContext, sanitize_text  # type: ignore


class QueryMode(str, Enum):
    CHAT = "chat"
    RECOMMEND = "recommend"
    MOVIE_QA = "movie_qa"
    COMPARE = "compare"


_TOKEN_RE = re.compile(r"[0-9a-zA-Z\u00C0-\u1EF9]+")

_STOPWORDS = {
    # English function & generic movie-query filler words (prevent BM25 title false positives like "The Watch")
    "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "is", "are", "was", "were",
    "be", "this", "that", "it", "me", "my", "you", "your", "any", "some", "all", "very", "really",
    "movie", "movies", "film", "films", "cinema", "watch", "watching", "see", "view",
    "good", "best", "great", "nice", "awesome", "amazing", "excellent", "wonderful", "perfect",
    "top", "one", "only", "single", "just", "must", "highly", "high", "rated", "rating", "score",
    "recommend", "recommended", "recommendation", "recommendations", "suggest", "suggestion",
    "find", "search", "show", "give", "pick", "choose", "please", "popular", "famous", "acclaimed",
    "masterpiece", "classic", "weekend", "tonight", "today", "now",
    # Vietnamese function & generic query filler words
    "phim", "bộ", "bo", "của", "cua", "và", "va", "hay", "cho", "mình", "minh", "tôi", "toi",
    "bạn", "ban", "gợi", "goi", "ý", "y", "tìm", "tim", "xem", "có", "co", "không", "khong",
    "nào", "nao", "những", "nhung", "các", "cac", "về", "ve", "một", "mot", "được", "duoc",
    "rất", "rat", "muốn", "muon", "thích", "thich", "hãy", "giúp", "giup", "này", "nay",
    "đó", "do", "thì", "thi", "là", "la", "ở", "o", "từ", "tu", "đến", "den", "sau", "trước", "truoc",
    "duy", "nhất", "nhat", "chỉ", "chi", "đáng", "dang", "xuất", "xuat", "sắc", "sac",
    "tuyệt", "tuyet", "vời", "voi", "siêu", "sieu", "đỉnh", "dinh", "cuối", "cuoi", "tuần", "tuan",
    "tối", "toi", "thú", "thu", "vị", "vi", "để", "de", "nhé", "nhe", "nha", "đi", "di", "với", "voi",
}

_STRONG_QUALITY_PHRASES = (
    "hay nhất", "hay nhat", "xuất sắc", "xuat sac", "kiệt tác", "kiet tac",
    "đỉnh cao", "dinh cao", "siêu phẩm", "sieu pham", "đánh giá cao", "danh gia cao",
    "điểm cao", "diem cao", "đáng xem", "dang xem", "duy nhất", "duy nhat",
    "must watch", "must-watch", "masterpiece", "top rated", "top-rated",
    "highest rated", "high rated", "best movie", "best film", "acclaimed",
)

_SOFT_QUALITY_PHRASES = (
    "phim hay", "bộ phim hay", "bo phim hay", "good movie", "great movie", "good film", "great film",
)

_COUNT_WORD_MAP = {
    "một": 1, "mot": 1, "one": 1, "a": 1, "single": 1,
    "hai": 2, "two": 2,
    "ba": 3, "three": 3,
    "bốn": 4, "bon": 4, "four": 4,
    "năm": 5, "nam": 5, "five": 5,
    "sáu": 6, "sau": 6, "six": 6,
    "bảy": 7, "bay": 7, "seven": 7,
    "tám": 8, "tam": 8, "eight": 8,
    "chín": 9, "chin": 9, "nine": 9,
    "mười": 10, "muoi": 10, "ten": 10,
}

_COUNT_PATTERN = re.compile(
    r"(?<!thứ\s)(?<!thu\s)(?<!số\s)(?<!so\s)(?<!năm\s)(?<!nam\s)"
    r"\b(?:top\s+)?(\d{1,2}|một|mot|hai|ba|bốn|bon|năm|nam|sáu|sau|bảy|bay|tám|tam|chín|chin|mười|muoi|one|two|three|four|five|six|seven|eight|nine|ten)\s+"
    r"(?:bộ\s+|bo\s+|tác\s+phẩm\s+|tac\s+pham\s+)?(?:phim|movies?|films?)\b",
    flags=re.IGNORECASE,
)

_SINGLE_ONLY_PATTERN = re.compile(
    r"\b(?:duy\s+nhất|duy\s+nhat|chỉ\s+(?:1|một|mot)\s+(?:bộ\s+|bo\s+)?phim|chi\s+(?:1|mot)\s+(?:bo\s+)?phim|only\s+(?:1|one)\s+(?:movie|film)|single\s+(?:best\s+|good\s+|great\s+)?(?:movie|film))\b",
    flags=re.IGNORECASE,
)

_COMPARE_KEYWORDS = (
    "so sánh", "so sanh", "compare", "khác nhau", "khac nhau", "khác gì", "khac gi",
    "phim nào hay hơn", "phim nao hay hon", "nên xem phim nào", "nen xem phim nao",
    "phim nào điểm cao hơn", "phim nao diem cao hon", "phim nào ngắn hơn", "phim nao ngan hon",
    "phim nào dài hơn", "phim nao dai hon", "chọn phim nào", "chon phim nao",
)

_QA_KEYWORDS = (
    "nói về gì", "noi ve gi", "nội dung", "noi dung", "tóm tắt", "tom tat", "cốt truyện", "cot truyen",
    "ai đóng", "ai dong", "diễn viên", "dien vien", "đạo diễn", "dao dien", "ai đạo diễn",
    "thời lượng", "thoi luong", "dài bao nhiêu", "dai bao nhieu", "bao nhiêu phút", "bao nhieu phut",
    "mấy điểm", "may diem", "điểm bao nhiêu", "diem bao nhieu", "chiếu năm nào", "chieu nam nao",
    "ra mắt năm nào", "ra mat nam nao", "thông tin về", "thong tin ve", "chi tiết phim", "chi tiet phim",
    "review phim", "có hay không", "co hay khong", "about", "summary", "plot", "cast", "director", "runtime",
)

_LANGUAGE_HINTS: Dict[str, str] = {
    "hàn quốc": "ko",
    "han quoc": "ko",
    "phim hàn": "ko",
    "phim han": "ko",
    "korean": "ko",
    "korea": "ko",
    "nhật bản": "ja",
    "nhat ban": "ja",
    "phim nhật": "ja",
    "phim nhat": "ja",
    "japanese": "ja",
    "japan": "ja",
    "trung quốc": "zh",
    "trung quoc": "zh",
    "phim trung": "zh",
    "hoa ngữ": "zh",
    "chinese": "zh",
    "china": "zh",
    "việt nam": "vi",
    "viet nam": "vi",
    "phim việt": "vi",
    "phim viet": "vi",
    "vietnamese": "vi",
    "pháp": "fr",
    "phap": "fr",
    "french": "fr",
    "france": "fr",
    "thái lan": "th",
    "thai lan": "th",
    "phim thái": "th",
    "ấn độ": "hi",
    "an do": "hi",
    "bollywood": "hi",
    "tây ban nha": "es",
    "tay ban nha": "es",
    "spanish": "es",
    "đức": "de",
    "german": "de",
    "nga": "ru",
    "russian": "ru",
}


def _strip_accents(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch)).replace("đ", "d").replace("Đ", "D")


def tokenize(text: str, include_ascii_fold: bool = True) -> List[str]:
    if not text:
        return []
    lowered = str(text).lower()
    raw_tokens = _TOKEN_RE.findall(lowered)
    tokens: List[str] = []
    for tok in raw_tokens:
        if len(tok) < 2 or tok in _STOPWORDS:
            continue
        tokens.append(tok)
        if include_ascii_fold:
            folded = _strip_accents(tok)
            if folded and folded != tok and len(folded) >= 2 and folded not in _STOPWORDS:
                tokens.append(folded)
    return tokens


def detect_language_filter(query: str) -> Optional[str]:
    q = (query or "").strip().lower()
    if not q:
        return None
    for phrase, lang_code in _LANGUAGE_HINTS.items():
        if re.search(rf"(?<!\w){re.escape(phrase)}(?!\w)", q):
            return lang_code
    return None


def extract_requested_count(query: str, max_k: int = 10) -> Optional[int]:
    """Trich xuat so luong phim nguoi dung yeu cau ro rang (vd: '1 phim duy nhat', 'top 5 phim')."""
    q = (query or "").strip()
    if not q:
        return None
    q_low = q.lower()
    # Khong trich xuat neu la cau so sanh / hoi dap tham chieu thu tu ("so sanh phim 1 va 2", "phim thu 2")
    if any(k in q_low for k in _COMPARE_KEYWORDS):
        return None

    match = _COUNT_PATTERN.search(q)
    if match:
        raw_num = match.group(1).strip().lower()
        val: Optional[int] = int(raw_num) if raw_num.isdigit() else _COUNT_WORD_MAP.get(raw_num)
        if val is not None and 1 <= val <= max_k:
            # Tranh bat nham "một bộ phim thú vị" (tu "một" binh thuong) khi khong mang y so luong cu the
            is_casual_indefinite = raw_num in ("một", "mot", "a") and not _SINGLE_ONLY_PATTERN.search(q)
            if not is_casual_indefinite:
                return val

    if _SINGLE_ONLY_PATTERN.search(q):
        return 1
    return None


def detect_quality_intent(query: str) -> Tuple[bool, Optional[float]]:
    """Phat hien yeu cau phim chat luong cao -> tra ve (is_strong_quality, min_vote_average)."""
    q_low = (query or "").strip().lower()
    if not q_low:
        return False, None
    if any(p in q_low for p in _STRONG_QUALITY_PHRASES):
        return True, 7.5
    if any(p in q_low for p in _SOFT_QUALITY_PHRASES):
        return False, 6.8
    return False, None


def is_generic_quality_query(
    query: str,
    search_keywords: str,
    raw_genres: Sequence[str],
    extracted_title: Optional[str],
    person_matched: bool,
    effective_lang: Optional[str],
    target_status: str,
) -> bool:
    """Tra ve True neu cau hoi chi xin 'phim hay' / loc quoc gia / loc nam thuan tuy (khong co chu de/the loai/nguoi/ten phim cu the)."""
    if target_status == "upcoming" or raw_genres or extracted_title or person_matched:
        return False

    cleaned_q = (query or "").lower()
    cleaned_kw = (search_keywords or "").lower()
    # Loai bo cac cum chi quoc gia va tu khoa nam truoc khi kiem tra xem con chu de cu the nao khong
    for phrase in _LANGUAGE_HINTS:
        cleaned_q = re.sub(rf"(?<!\w){re.escape(phrase)}(?!\w)", " ", cleaned_q)
        cleaned_kw = re.sub(rf"(?<!\w){re.escape(phrase)}(?!\w)", " ", cleaned_kw)
    for year_word in ("năm", "nam", "ra mắt", "ra mat", "phát hành", "phat hanh", "thập niên", "thap nien", "những năm", "nhung nam", "after", "before", "since", "from", "year"):
        cleaned_q = re.sub(rf"(?<!\w){re.escape(year_word)}(?!\w)", " ", cleaned_q)
        cleaned_kw = re.sub(rf"(?<!\w){re.escape(year_word)}(?!\w)", " ", cleaned_kw)

    q_tokens = tokenize(cleaned_q, include_ascii_fold=False)
    kw_tokens = tokenize(cleaned_kw, include_ascii_fold=False)
    # Loai bo cac chu so (nam, so luong) va token thap nien kieu "90s", "2000s"
    meaningful = [
        t for t in (q_tokens + kw_tokens)
        if not t.isdigit() and not re.fullmatch(r"\d{2,4}s", t)
    ]
    return len(meaningful) == 0


class LexicalBM25Index:
    """Chi muc BM25 nhe trong RAM co trong so theo truong cho truy xuat lai (Hybrid Retrieval)."""

    def __init__(self, movies: Sequence[Dict[str, Any]], k1: float = 1.5, b: float = 0.75) -> None:
        self.k1 = float(k1)
        self.b = float(b)
        self.num_docs: int = 0
        self.avgdl: float = 1.0
        self.doc_lengths: List[float] = []
        self.postings: Dict[str, List[Tuple[int, float]]] = defaultdict(list)
        self.idf: Dict[str, float] = {}
        self.rebuild(movies)

    def rebuild(self, movies: Sequence[Dict[str, Any]]) -> None:
        self.postings = defaultdict(list)
        self.doc_lengths = []
        self.num_docs = len(movies)
        if self.num_docs == 0:
            self.avgdl = 1.0
            self.idf = {}
            return

        total_len = 0.0
        field_weights = (
            ("title", 3.0),
            ("original_title", 2.8),
            ("director", 2.5),
            ("top_cast", 2.2),
            ("genres_text", 2.0),
            ("keywords_text", 1.8),
            ("countries_text", 1.5),
            ("overview", 1.0),
        )

        for doc_idx, m in enumerate(movies):
            term_weights: Dict[str, float] = defaultdict(float)
            doc_len = 0.0
            for field_name, weight in field_weights:
                val = m.get(field_name)
                if not val:
                    continue
                toks = tokenize(str(val), include_ascii_fold=True)
                doc_len += len(toks) * weight
                for tok in toks:
                    term_weights[tok] += weight

            self.doc_lengths.append(doc_len)
            total_len += doc_len
            for term, tf in term_weights.items():
                self.postings[term].append((doc_idx, tf))

        self.avgdl = max(1.0, total_len / self.num_docs)
        self.idf = {
            term: math.log(1.0 + (self.num_docs - len(plist) + 0.5) / (len(plist) + 0.5))
            for term, plist in self.postings.items()
        }

    def search(self, query: str, top_k: int = 250) -> List[Tuple[int, float]]:
        if self.num_docs == 0 or not query:
            return []
        q_tokens = tokenize(query, include_ascii_fold=True)
        if not q_tokens:
            return []

        scores: Dict[int, float] = defaultdict(float)
        unique_q_tokens = list(dict.fromkeys(q_tokens))
        for term in unique_q_tokens:
            plist = self.postings.get(term)
            if not plist:
                continue
            idf = self.idf[term]
            for doc_idx, tf in plist:
                dl = self.doc_lengths[doc_idx]
                denom = tf + self.k1 * (1.0 - self.b + self.b * (dl / self.avgdl))
                scores[doc_idx] += idf * ((tf * (self.k1 + 1.0)) / max(denom, 1e-6))

        if not scores:
            return []

        ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)
        return ranked[:top_k]


def reciprocal_rank_fusion(
    dense_indices: Sequence[int],
    lexical_ranked: Sequence[Tuple[int, float]],
    rrf_k: int = 60,
    dense_weight: float = 0.72,
    lexical_weight: float = 0.28,
) -> Tuple[List[int], Dict[int, float]]:
    """Hop nhat thu hang Dense FAISS va Lexical BM25 bang Weighted Reciprocal Rank Fusion (RRF)."""
    rrf_raw: Dict[int, float] = defaultdict(float)

    for rank, idx in enumerate(dense_indices, start=1):
        if idx is None or idx < 0:
            continue
        rrf_raw[int(idx)] += dense_weight / (rrf_k + rank)

    for rank, (idx, score) in enumerate(lexical_ranked, start=1):
        if idx is None or idx < 0 or score <= 0:
            continue
        rrf_raw[int(idx)] += lexical_weight / (rrf_k + rank)

    if not rrf_raw:
        return [], {}

    max_possible = (dense_weight + lexical_weight) / (rrf_k + 1)
    normalized = {
        idx: min(1.0, raw_score / max_possible)
        for idx, raw_score in rrf_raw.items()
    }
    ordered_indices = sorted(normalized.keys(), key=lambda idx: normalized[idx], reverse=True)
    return ordered_indices, normalized


def detect_fallback_query_mode(
    query: str,
    managed_ctx: Optional[ManagedContext],
    context_manager: ContextManager,
) -> QueryMode:
    q = (query or "").strip().lower()
    if not q:
        return QueryMode.CHAT

    if any(k in q for k in _COMPARE_KEYWORDS):
        return QueryMode.COMPARE

    ordinals = context_manager.resolve_all_ordinal_indices(q)
    if len(ordinals) >= 2 and ("giống" not in q and "giong" not in q):
        return QueryMode.COMPARE

    is_sim = any(k in q for k in ("giống", "giong", "tương tự", "tuong tu", "similar", "like"))
    if not is_sim and any(k in q for k in _QA_KEYWORDS):
        return QueryMode.MOVIE_QA

    if not is_sim and ordinals and managed_ctx and (managed_ctx.last_recommended_ids or managed_ctx.last_recommended_titles):
        if len(q.split()) <= 10:
            return QueryMode.MOVIE_QA

    return QueryMode.RECOMMEND


def _match_title_to_idx(
    title: str,
    title_to_idx: Dict[str, int],
    movie_title_list: Sequence[str],
    threshold: int = 80,
) -> Optional[int]:
    if not title:
        return None
    cleaned = title.strip().lower()
    if cleaned in title_to_idx:
        return title_to_idx[cleaned]
    if movie_title_list:
        fuzzy = process.extractOne(title, movie_title_list, scorer=fuzz.token_sort_ratio)
        if fuzzy and fuzzy[1] >= threshold:
            return title_to_idx.get(fuzzy[0].lower())
    return None


def resolve_target_movie_indices(
    query: str,
    mode: QueryMode,
    managed_ctx: Optional[ManagedContext],
    context_manager: ContextManager,
    extracted_movie_title: Optional[str],
    target_movie_titles: Optional[Sequence[str]],
    movies_metadata: Sequence[Dict[str, Any]],
    id_to_idx: Dict[int, int],
    title_to_idx: Dict[str, int],
    movie_title_list: Sequence[str],
    max_targets: int = 3,
) -> List[int]:
    """Xac dinh chinh xac chi so phim trong kho du lieu cho che do movie_qa / compare."""
    resolved: List[int] = []

    def add_idx(idx: Optional[int]) -> None:
        if idx is not None and 0 <= idx < len(movies_metadata) and idx not in resolved:
            resolved.append(idx)

    # 1. Tham chieu thu tu tu luot goi y gan nhat (vd: "phim dau tien", "phim 1 va 2")
    ordinals = context_manager.resolve_all_ordinal_indices(query)
    if ordinals and managed_ctx:
        for pos in ordinals:
            idx = None
            if 0 <= pos < len(managed_ctx.last_recommended_ids):
                idx = id_to_idx.get(managed_ctx.last_recommended_ids[pos])
            if idx is None and 0 <= pos < len(managed_ctx.last_recommended_titles):
                idx = _match_title_to_idx(managed_ctx.last_recommended_titles[pos], title_to_idx, movie_title_list)
            add_idx(idx)

    # 2. Ten phim duoc Gemini hoac he thong trich xuat
    for title in list(target_movie_titles or []) + ([extracted_movie_title] if extracted_movie_title else []):
        if title:
            add_idx(_match_title_to_idx(title, title_to_idx, movie_title_list))

    # 3. Quet truc tiep ten phim xuat hien trong cau hoi (huu ich khi fallback khong co Gemini)
    if not resolved or (mode == QueryMode.COMPARE and len(resolved) < 2):
        q_low = (query or "").lower()
        for t_low, idx in title_to_idx.items():
            if len(t_low) >= 4 and re.search(rf"(?<!\w){re.escape(t_low)}(?!\w)", q_low):
                add_idx(idx)
                if len(resolved) >= max_targets:
                    break

    # 4. Neu van chua du muc tieu, dung danh sach phim vua goi y o luot gan nhat
    if managed_ctx and (managed_ctx.last_recommended_ids or managed_ctx.last_recommended_titles):
        if mode == QueryMode.COMPARE and len(resolved) < 2:
            for mid in managed_ctx.last_recommended_ids:
                add_idx(id_to_idx.get(mid))
                if len(resolved) >= max_targets:
                    break
            if len(resolved) < 2:
                for title in managed_ctx.last_recommended_titles:
                    add_idx(_match_title_to_idx(title, title_to_idx, movie_title_list))
                    if len(resolved) >= max_targets:
                        break
        elif mode == QueryMode.MOVIE_QA and not resolved:
            if managed_ctx.last_recommended_ids:
                add_idx(id_to_idx.get(managed_ctx.last_recommended_ids[0]))
            if not resolved and managed_ctx.last_recommended_titles:
                add_idx(_match_title_to_idx(managed_ctx.last_recommended_titles[0], title_to_idx, movie_title_list))

    return resolved[:max_targets]


def build_grounded_context(movies: Sequence[Dict[str, Any]]) -> str:
    """Dong goi du lieu phim thuc te thanh khoi <retrieved_movies> de rang buoc LLM."""
    if not movies:
        return ""

    lines: List[str] = ["<retrieved_movies>"]
    for pos, m in enumerate(movies, start=1):
        title = sanitize_text(m.get("title", ""), 140)
        release_date = sanitize_text(m.get("release_date", ""), 20) or "Chưa rõ"
        runtime = int(m.get("runtime") or 0)
        runtime_str = f"{runtime} phút" if runtime > 0 else "Chưa rõ"
        vote_avg = float(m.get("vote_average") or 0.0)
        genres = sanitize_text(m.get("genres") or m.get("genres_text") or "", 140) or "Chưa rõ"
        director = sanitize_text(m.get("director", ""), 120) or "Chưa rõ"
        top_cast = sanitize_text(m.get("top_cast", ""), 200) or "Chưa rõ"
        status = sanitize_text(m.get("status", "released"), 30)
        lang = sanitize_text(m.get("original_language", ""), 16) or "Chưa rõ"
        overview = sanitize_text(m.get("overview", ""), 320) or "Chưa có mô tả chi tiết."

        lines.append(
            f"[{pos}] {title} (ID: {m.get('id')})\n"
            f"  - Ngày phát hành: {release_date} | Trạng thái: {status} | Ngôn ngữ gốc: {lang}\n"
            f"  - Đánh giá TMDB: {vote_avg:.1f}/10 | Thời lượng: {runtime_str}\n"
            f"  - Thể loại: {genres}\n"
            f"  - Đạo diễn: {director}\n"
            f"  - Diễn viên chính: {top_cast}\n"
            f"  - Tóm tắt: {overview}"
        )
    lines.append("</retrieved_movies>")
    return "\n".join(lines)


def synthesize_local_grounded_reply(
    query: str,
    mode: QueryMode,
    movies: Sequence[Dict[str, Any]],
) -> str:
    """Tong hop cau tra loi tieng Viet 100% bam sat metadata thuc te (khong phu thuoc LLM)."""
    if not movies:
        return (
            "Mình chưa tìm thấy bộ phim nào trong kho dữ liệu khớp với yêu cầu này. "
            "Bạn thử nêu rõ tên phim hoặc hỏi gợi ý theo thể loại nhé!"
        )

    if mode == QueryMode.COMPARE and len(movies) >= 2:
        parts: List[str] = ["So sánh nhanh dựa trên dữ liệu phim thực tế trên MovieLoom:"]
        for m in movies:
            year = (str(m.get("release_date") or "")[:4]) or "N/A"
            score = float(m.get("vote_average") or 0.0)
            rt = int(m.get("runtime") or 0)
            rt_txt = f"{rt} phút" if rt > 0 else "chưa rõ thời lượng"
            genres = m.get("genres") or m.get("genres_text") or "Chưa rõ thể loại"
            director = m.get("director") or "Chưa rõ"
            parts.append(
                f"- **{m.get('title')} ({year})**: Điểm **{score:.1f}/10**, {rt_txt}, "
                f"thể loại *{genres}*, đạo diễn {director}."
            )

        best_rated = max(movies, key=lambda x: float(x.get("vote_average") or 0.0))
        with_runtime = [m for m in movies if int(m.get("runtime") or 0) > 0]
        summary_notes = [f"**{best_rated.get('title')}** có điểm đánh giá cao nhất ({float(best_rated.get('vote_average') or 0.0):.1f}/10)"]
        if len(with_runtime) >= 2:
            shortest = min(with_runtime, key=lambda x: int(x.get("runtime") or 0))
            summary_notes.append(f"**{shortest.get('title')}** gọn nhất ({int(shortest.get('runtime'))} phút)")
        parts.append("Kết luận: " + "; ".join(summary_notes) + ".")
        return "\n".join(parts)

    if mode == QueryMode.MOVIE_QA:
        m = movies[0]
        q_low = (query or "").lower()
        year = (str(m.get("release_date") or "")[:4]) or "Chưa rõ"
        score = float(m.get("vote_average") or 0.0)
        rt = int(m.get("runtime") or 0)
        rt_txt = f"{rt} phút" if rt > 0 else "chưa có dữ liệu thời lượng"
        genres = m.get("genres") or m.get("genres_text") or "Chưa rõ"
        director = m.get("director") or "Chưa có thông tin đạo diễn"
        cast = m.get("top_cast") or "Chưa có thông tin diễn viên"
        overview = sanitize_text(m.get("overview", ""), 320) or "Chưa có mô tả nội dung."

        lines = [f"Thông tin chi tiết về **{m.get('title')}** ({year}):"]
        if any(k in q_low for k in ("diễn viên", "dien vien", "ai đóng", "ai dong", "cast")):
            lines.append(f"- **Diễn viên chính:** {cast}")
            lines.append(f"- **Đạo diễn:** {director}")
        elif any(k in q_low for k in ("đạo diễn", "dao dien", "director")):
            lines.append(f"- **Đạo diễn:** {director}")
            lines.append(f"- **Thể loại:** {genres}")
        elif any(k in q_low for k in ("thời lượng", "thoi luong", "dài", "dai", "phút", "phut", "runtime")):
            lines.append(f"- **Thời lượng:** {rt_txt} • **Đánh giá:** {score:.1f}/10")
        else:
            lines.append(f"- **Thể loại:** {genres} | **Điểm:** {score:.1f}/10 | **Thời lượng:** {rt_txt}")
            lines.append(f"- **Đạo diễn:** {director} | **Diễn viên:** {cast}")
            lines.append(f"- **Nội dung:** {overview}")
        return "\n".join(lines)

    # Che do RECOMMEND: tom tat ngan gon dua tren phim that
    intro = ["Dựa trên kho phim MovieLoom, mình chọn các tác phẩm phù hợp nhất cho bạn:"]
    for m in movies:
        year = (str(m.get("release_date") or "")[:4]) or ""
        year_part = f" ({year})" if year else ""
        score = float(m.get("vote_average") or 0.0)
        genres = m.get("genres") or m.get("genres_text") or ""
        director = m.get("director") or ""
        meta_bits = [f"{score:.1f}/10"]
        if genres:
            meta_bits.append(genres)
        if director:
            meta_bits.append(f"Đạo diễn {director}")
        intro.append(f"- **{m.get('title')}{year_part}**: " + " • ".join(meta_bits))
    return "\n".join(intro)


def generate_grounded_reply(
    ai_client: Any,
    query: str,
    mood: str,
    mode: QueryMode,
    movies: Sequence[Dict[str, Any]],
    prompt_context: str = "",
    timeout_ms: int = 12000,
    personalized: bool = False,
) -> Tuple[str, bool]:
    """Sinh cau tra loi bam sat du lieu phim thuc te (<retrieved_movies>).

    Tra ve (reply_text, used_llm_grounding). Luon dam bao grounded=True nho deterministic fallback.
    """
    if not movies:
        return synthesize_local_grounded_reply(query, mode, movies), False

    if ai_client is None:
        return synthesize_local_grounded_reply(query, mode, movies), False

    retrieved_block = build_grounded_context(movies)
    context_section = f"\n{prompt_context}\n" if prompt_context else ""

    if mode == QueryMode.COMPARE:
        task_instruction = (
            "Hãy so sánh ngắn gọn, rõ ràng các bộ phim trong <retrieved_movies> (về điểm đánh giá, thời lượng, "
            "thể loại, phong cách/nội dung) và đưa ra gợi ý chọn phim phù hợp nhất cho người dùng."
        )
    elif mode == QueryMode.MOVIE_QA:
        task_instruction = (
            "Hãy trả lời trực tiếp và chính xác câu hỏi của người dùng dựa trên dữ liệu phim trong <retrieved_movies> "
            "(tóm tắt tiếng Việt tự nhiên nếu overview đang là tiếng Anh)."
        )
    else:
        pers_note = " (có kết hợp sở thích cá nhân của người dùng)" if personalized else ""
        task_instruction = (
            f"Hãy giới thiệu ngắn gọn vì sao các phim trong <retrieved_movies> phù hợp với yêu cầu và tâm trạng '{mood}'{pers_note}. "
            "Chỉ nhắc đúng các phim có trong <retrieved_movies>, mỗi phim 1 gạch đầu dòng ngắn gọn."
        )

    rag_prompt = f"""Bạn là Trợ lý AI của MovieLoom.
{context_section}
{retrieved_block}

Câu hỏi của người dùng: "{query}"
Tâm trạng: "{mood}"

QUY TẮC BẮT BUỘC (STRICT GROUNDING):
1. CHỈ sử dụng các thông tin thực tế có trong <retrieved_movies>. Tuyệt đối KHÔNG tự bịa diễn viên, đạo diễn, điểm số, thời lượng hoặc chi tiết cốt truyện không có trong dữ liệu.
2. Nếu một thông tin chưa có trong <retrieved_movies> (ví dụ thời lượng "Chưa rõ"), hãy nói rõ hệ thống chưa có dữ liệu này.
3. Trả lời bằng tiếng Việt tự nhiên, ngắn gọn (tối đa 4-6 dòng), dùng Markdown **in đậm** cho tên phim.

Nhiệm vụ: {task_instruction}
"""
    try:
        res = ai_client.models.generate_content(
            model="gemini-2.5-flash",
            contents=rag_prompt,
            config=types.GenerateContentConfig(
                temperature=0.2,
                http_options=types.HttpOptions(api_version="v1beta", timeout=max(10000, int(timeout_ms))),
            ),
        )
        text = (res.text or "").strip() if res else ""
        if text:
            return text, True
    except Exception as exc:
        print(f"[AI-SERVICE][RAG] Grounded generation gặp lỗi/timeout, chuyển sang tổng hợp cục bộ: {exc}")

    return synthesize_local_grounded_reply(query, mode, movies), False
