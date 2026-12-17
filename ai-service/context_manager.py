"""Context Manager cho Chatbot hội thoại đa lượt của MovieLoom.

Chịu trách nhiệm:
- Kiểm tra, chuẩn hóa và giới hạn lịch sử hội thoại đầu vào (chống tràn token / prompt injection).
- Duy trì cửa sổ trượt (sliding window) cho các lượt hội thoại gần nhất.
- Quản lý tóm tắt cuốn chiếu (rolling summary) cho các lượt hội thoại cũ.
- Theo dõi danh sách phim đã gợi ý (ID & tiêu đề) phục vụ truy vấn nối tiếp và loại trừ trùng lặp trên FAISS.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Iterable, List, Optional, Tuple


DEFAULT_MAX_INPUT_MESSAGES = 20
DEFAULT_RECENT_WINDOW = 6
DEFAULT_MAX_MESSAGE_CHARS = 500
DEFAULT_MAX_SUMMARY_CHARS = 1000
DEFAULT_MAX_MOVIES_PER_TURN = 10

_VALID_ROLE_MAP = {
    "user": "user",
    "human": "user",
    "assistant": "assistant",
    "ai": "assistant",
    "model": "assistant",
    "bot": "assistant",
}

_MORE_RESULTS_KEYWORDS = (
    "phim khác",
    "phim khac",
    "còn phim nào",
    "con phim nao",
    "gợi ý thêm",
    "goi y them",
    "thêm phim",
    "them phim",
    "đề xuất thêm",
    "de xuat them",
    "xem thêm",
    "nữa đi",
    "nua di",
    "còn nữa không",
    "con nua khong",
    "more movies",
    "other movies",
    "another",
    "else",
)

_ORDINAL_PATTERNS: List[Tuple[str, int]] = [
    (r"(?:phim|bộ|cái|tác phẩm)\s*(?:đầu tiên|dau tien|thứ nhất|thu nhat|thứ 1|thu 1|số 1|so 1|#1)\b", 0),
    (r"(?:phim|bộ|cái|tác phẩm)\s*(?:thứ hai|thu hai|thứ 2|thu 2|số 2|so 2|#2)\b", 1),
    (r"(?:phim|bộ|cái|tác phẩm)\s*(?:thứ ba|thu ba|thứ 3|thu 3|số 3|so 3|#3)\b", 2),
    (r"(?:phim|bộ|cái|tác phẩm)\s*(?:thứ tư|thu tu|thứ 4|thu 4|số 4|so 4|#4)\b", 3),
    (r"(?:phim|bộ|cái|tác phẩm)\s*(?:thứ năm|thu nam|thứ 5|thu 5|số 5|so 5|#5)\b", 4),
    (r"\b(?:first|1st)\s+(?:movie|one|film)\b", 0),
    (r"\b(?:second|2nd)\s+(?:movie|one|film)\b", 1),
    (r"\b(?:third|3rd)\s+(?:movie|one|film)\b", 2),
]

_TAG_STRIP_RE = re.compile(r"</?(?:conversation_context|summary|recent_turns|older_turns_to_summarize|system|instruction)[^>]*>", re.IGNORECASE)


def sanitize_text(raw: Any, max_chars: int) -> str:
    """Làm sạch chuỗi văn bản, gỡ thẻ phân tách prompt và giới hạn độ dài."""
    if raw is None:
        return ""
    text = str(raw).replace("\r\n", "\n").replace("\r", "\n")
    text = _TAG_STRIP_RE.sub("", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if len(text) > max_chars:
        return text[: max_chars - 3].rstrip() + "..."
    return text


def _read_attr(item: Any, *names: str, default: Any = None) -> Any:
    if isinstance(item, dict):
        for name in names:
            if name in item and item[name] is not None:
                return item[name]
        return default
    for name in names:
        if hasattr(item, name):
            val = getattr(item, name)
            if val is not None:
                return val
    return default


@dataclass
class NormalizedChatMessage:
    role: str
    text: str
    recommended_movie_ids: List[int] = field(default_factory=list)
    recommended_movie_titles: List[str] = field(default_factory=list)


@dataclass
class ManagedContext:
    recent_messages: List[NormalizedChatMessage] = field(default_factory=list)
    overflow_messages: List[NormalizedChatMessage] = field(default_factory=list)
    existing_summary: str = ""
    needs_summary_update: bool = False
    previously_recommended_ids: List[int] = field(default_factory=list)
    last_recommended_ids: List[int] = field(default_factory=list)
    last_recommended_titles: List[str] = field(default_factory=list)
    last_user_query: str = ""
    total_valid_messages: int = 0
    truncated_messages_count: int = 0

    @property
    def has_context(self) -> bool:
        return bool(self.existing_summary or self.recent_messages or self.overflow_messages)


class ContextManager:
    """Quản lý ngữ cảnh hội thoại bằng cửa sổ trượt kết hợp tóm tắt cuốn chiếu."""

    def __init__(
        self,
        max_input_messages: int = DEFAULT_MAX_INPUT_MESSAGES,
        recent_window: int = DEFAULT_RECENT_WINDOW,
        max_message_chars: int = DEFAULT_MAX_MESSAGE_CHARS,
        max_summary_chars: int = DEFAULT_MAX_SUMMARY_CHARS,
        max_movies_per_turn: int = DEFAULT_MAX_MOVIES_PER_TURN,
    ) -> None:
        self.max_input_messages = max(1, int(max_input_messages))
        self.recent_window = max(1, int(recent_window))
        self.max_message_chars = max(50, int(max_message_chars))
        self.max_summary_chars = max(100, int(max_summary_chars))
        self.max_movies_per_turn = max(1, int(max_movies_per_turn))

    def build_context(
        self,
        raw_history: Optional[Iterable[Any]],
        existing_summary: Optional[str] = None,
    ) -> ManagedContext:
        clean_summary = sanitize_text(existing_summary, self.max_summary_chars)
        items = list(raw_history) if raw_history else []

        truncated_count = 0
        if len(items) > self.max_input_messages:
            truncated_count = len(items) - self.max_input_messages
            items = items[-self.max_input_messages :]

        normalized: List[NormalizedChatMessage] = []
        seen_ids: set[int] = set()
        previously_recommended_ids: List[int] = []
        last_recommended_ids: List[int] = []
        last_recommended_titles: List[str] = []

        for raw in items:
            raw_role = str(_read_attr(raw, "role", "sender", default="") or "").strip().lower()
            role = _VALID_ROLE_MAP.get(raw_role)
            if not role:
                continue

            text = sanitize_text(_read_attr(raw, "text", "content", default=""), self.max_message_chars)

            raw_ids = _read_attr(raw, "recommended_movie_ids", "recommendedMovieIds", default=[]) or []
            clean_ids: List[int] = []
            for mid in raw_ids[: self.max_movies_per_turn]:
                try:
                    mid_int = int(mid)
                except (TypeError, ValueError):
                    continue
                if mid_int > 0 and mid_int not in clean_ids:
                    clean_ids.append(mid_int)
                    if mid_int not in seen_ids:
                        seen_ids.add(mid_int)
                        previously_recommended_ids.append(mid_int)

            raw_titles = _read_attr(raw, "recommended_movie_titles", "recommendedMovieTitles", default=[]) or []
            clean_titles: List[str] = []
            for title in raw_titles[: self.max_movies_per_turn]:
                t_clean = sanitize_text(title, 120)
                if t_clean and t_clean not in clean_titles:
                    clean_titles.append(t_clean)

            if not text and not clean_ids and not clean_titles:
                continue

            msg = NormalizedChatMessage(
                role=role,
                text=text,
                recommended_movie_ids=clean_ids,
                recommended_movie_titles=clean_titles,
            )
            normalized.append(msg)

            if role == "assistant" and (clean_titles or clean_ids):
                if clean_titles:
                    last_recommended_titles = clean_titles
                if clean_ids:
                    last_recommended_ids = clean_ids

        # Tim cau hoi nguoi dung gan nhat co noi dung chu de (bo qua cau hoi ngan kieu "them di")
        last_user_query = ""
        for msg in reversed(normalized):
            if msg.role == "user" and msg.text:
                if not last_user_query:
                    last_user_query = msg.text
                if not self.is_more_results_request(msg.text) and not self.is_pure_filter_followup(msg.text):
                    last_user_query = msg.text
                    break

        if len(normalized) > self.recent_window:
            overflow_messages = normalized[: -self.recent_window]
            recent_messages = normalized[-self.recent_window :]
        else:
            overflow_messages = []
            recent_messages = normalized

        return ManagedContext(
            recent_messages=recent_messages,
            overflow_messages=overflow_messages,
            existing_summary=clean_summary,
            needs_summary_update=bool(overflow_messages),
            previously_recommended_ids=previously_recommended_ids,
            last_recommended_ids=last_recommended_ids,
            last_recommended_titles=last_recommended_titles,
            last_user_query=last_user_query,
            total_valid_messages=len(normalized),
            truncated_messages_count=truncated_count,
        )

    def format_for_prompt(self, ctx: ManagedContext) -> str:
        """Biên dịch ngữ cảnh thành khối văn bản có cấu trúc để đưa vào prompt Gemini."""
        if not ctx.has_context:
            return ""

        sections: List[str] = ["<conversation_context>"]

        if ctx.existing_summary:
            sections.append(f"<summary>\n{ctx.existing_summary}\n</summary>")

        if ctx.overflow_messages:
            older_lines = self._format_turns(ctx.overflow_messages)
            sections.append(
                "<older_turns_to_summarize>\n"
                + "\n".join(older_lines)
                + "\n</older_turns_to_summarize>"
            )

        if ctx.recent_messages:
            recent_lines = self._format_turns(ctx.recent_messages)
            sections.append(
                "<recent_turns>\n"
                + "\n".join(recent_lines)
                + "\n</recent_turns>"
            )

        sections.append("</conversation_context>")
        return "\n".join(sections)

    def _format_turns(self, messages: List[NormalizedChatMessage]) -> List[str]:
        lines: List[str] = []
        for msg in messages:
            label = "User" if msg.role == "user" else "Assistant"
            line = f"- {label}: {msg.text}" if msg.text else f"- {label}:"
            if msg.role == "assistant" and msg.recommended_movie_titles:
                numbered = ", ".join(
                    f"{idx + 1}. {title}" for idx, title in enumerate(msg.recommended_movie_titles)
                )
                line = f"{line} [Phim đã gợi ý: {numbered}]"
            lines.append(line)
        return lines

    def build_local_rolling_summary(self, ctx: ManagedContext) -> str:
        """Tạo tóm tắt cuốn chiếu cục bộ (không tốn gọi LLM) khi có lượt hội thoại bị đẩy ra khỏi cửa sổ."""
        if not ctx.overflow_messages:
            return ctx.existing_summary

        user_topics: List[str] = []
        shown_titles: List[str] = []

        for msg in ctx.overflow_messages:
            if msg.role == "user" and msg.text:
                snippet = sanitize_text(msg.text, 100)
                if snippet and snippet not in user_topics:
                    user_topics.append(snippet)
            elif msg.role == "assistant" and msg.recommended_movie_titles:
                for title in msg.recommended_movie_titles:
                    if title not in shown_titles:
                        shown_titles.append(title)

        parts: List[str] = []
        if ctx.existing_summary:
            parts.append(ctx.existing_summary)
        if user_topics:
            parts.append("Người dùng từng hỏi: " + "; ".join(user_topics[-4:]))
        if shown_titles:
            parts.append("Đã gợi ý: " + ", ".join(shown_titles[-6:]))

        combined = " | ".join(parts)
        return sanitize_text(combined, self.max_summary_chars)

    def resolve_next_summary(self, ctx: ManagedContext, llm_updated_summary: Optional[str]) -> str:
        """Chọn tóm tắt cuối cùng trả về cho client sau mỗi lượt hội thoại."""
        cleaned_llm = sanitize_text(llm_updated_summary, self.max_summary_chars)
        if cleaned_llm:
            return cleaned_llm
        if ctx.needs_summary_update:
            return self.build_local_rolling_summary(ctx)
        return ctx.existing_summary

    def is_more_results_request(self, query: str) -> bool:
        q = (query or "").strip().lower()
        if not q:
            return False
        return any(k in q for k in _MORE_RESULTS_KEYWORDS)

    def extract_year_constraints(self, query: str) -> Tuple[Optional[int], Optional[int]]:
        """Trích xuất ràng buộc năm phát hành (khoảng năm, thập niên, sau/trước năm, hoặc đúng 1 năm) từ câu hỏi."""
        q = (query or "").strip().lower()
        if not q:
            return None, None

        # 1. Khoang nam: "tu 2010 den 2015", "2010 - 2015", "2010 den 2015"
        range_match = re.search(
            r"(?:(?:từ|tu|from)\s*)?(?:năm\s*|nam\s*)?(19\d{2}|20\d{2})\s*(?:đến|den|tới|toi|to|-|–)\s*(?:năm\s*|nam\s*)?(19\d{2}|20\d{2})\b",
            q,
        )
        if range_match:
            y1, y2 = int(range_match.group(1)), int(range_match.group(2))
            return min(y1, y2), max(y1, y2)

        # 2. Thap nien: "thap nien 90", "nhung nam 80", "thap nien 2000", "90s", "2000s"
        decade_4 = re.search(r"(?:thập\s+niên|thap\s+nien|những\s+năm|nhung\s+nam)?\s*\b(19\d0|20\d0)s\b|(?:thập\s+niên|thap\s+nien|những\s+năm|nhung\s+nam)\s*(19\d0|20\d0)\b", q)
        if decade_4:
            base_yr = int(decade_4.group(1) or decade_4.group(2))
            return base_yr, base_yr + 9

        decade_2 = re.search(r"(?:thập\s+niên|thap\s+nien|những\s+năm|nhung\s+nam)\s*(50|60|70|80|90)\b|\b(50|60|70|80|90)s\b", q)
        if decade_2:
            d = int(decade_2.group(1) or decade_2.group(2))
            return 1900 + d, 1900 + d + 9

        # 3. Sau / tu nam tro di: "sau nam 2014", "tu 2015 tro di", "after 2012"
        after_match = re.search(r"(?:sau|từ|tu|after|since|>=)\s*(?:năm\s*|nam\s*)?(19\d{2}|20\d{2})\b", q)
        if after_match:
            return int(after_match.group(1)), None

        # 4. Truoc nam: "truoc nam 2000", "before 1995"
        before_match = re.search(r"(?:trước|truoc|before|<=)\s*(?:năm\s*|nam\s*)?(19\d{2}|20\d{2})\b", q)
        if before_match:
            return None, int(before_match.group(1))

        # 5. Dung 1 nam cu the: "phim nam 2014", "ra mat 2010", "phim hanh dong 2015", "nhat ban 2001"
        exact_with_kw = re.search(
            r"(?:năm|nam|ra\s+mắt|ra\s+mat|phát\s+hành|phat\s+hanh|chiếu|chieu|in|year)\s*(19\d{2}|20\d{2})\b",
            q,
        )
        if exact_with_kw:
            yr = int(exact_with_kw.group(1))
            return yr, yr

        # Truong hop nhap nam 4 chu so truc tiep o cuoi hoac trong cau tim phim (vd: "phim 2014", "phim hanh dong 2015")
        bare_years = re.findall(r"(?<!\d)(19\d{2}|20\d{2})(?!\d)", q)
        if len(bare_years) == 1:
            yr = int(bare_years[0])
            return yr, yr

        return None, None

    def is_pure_filter_followup(self, query: str) -> bool:
        """Kiểm tra xem câu hỏi có phải chỉ là yêu cầu lọc tiếp (theo năm / ngắn gọn) hay không."""
        q = (query or "").strip().lower()
        if not q or len(q.split()) > 8:
            return False
        y_min, y_max = self.extract_year_constraints(q)
        if y_min is not None or y_max is not None:
            return True
        return q in {"chỉ lọc sắp chiếu", "phim sắp chiếu thôi", "chỉ phim mới thôi"}

    def resolve_ordinal_movie_reference(self, query: str, ctx: ManagedContext) -> Optional[str]:
        """Ánh xạ tham chiếu kiểu 'phim đầu tiên' / 'phim thứ 2' sang tên phim từ lượt gần nhất."""
        if not ctx.last_recommended_titles:
            return None
        indices = self.resolve_all_ordinal_indices(query)
        for index in indices:
            if 0 <= index < len(ctx.last_recommended_titles):
                return ctx.last_recommended_titles[index]
        return None

    def resolve_all_ordinal_indices(self, query: str) -> List[int]:
        """Trích xuất tất cả chỉ số thứ tự phim (0-based) xuất hiện trong câu hỏi (vd: 'so sánh phim 1 và 2' -> [0, 1])."""
        q = (query or "").strip().lower()
        if not q:
            return []

        found: List[Tuple[int, int]] = []
        for pattern, index in _ORDINAL_PATTERNS:
            for m in re.finditer(pattern, q):
                found.append((m.start(), index))

        # Bat them mau so sanh ngan gon: "phim 1 va 2", "1 & 2", "so 1 va so 2"
        pair_match = re.search(
            r"(?:phim|bộ|số|so|#)?\s*([1-5])\s*(?:và|va|với|voi|&|vs\.?|hay|hoặc|hoac)\s*(?:phim|bộ|số|so|#)?\s*([1-5])\b",
            q,
        )
        if pair_match:
            found.append((pair_match.start(1), int(pair_match.group(1)) - 1))
            found.append((pair_match.start(2), int(pair_match.group(2)) - 1))

        # Mau don gian "phim 1", "phim 2" (khong trung nam 4 chu so)
        for m in re.finditer(r"(?:phim|bộ)\s+([1-5])(?!\d)", q):
            found.append((m.start(), int(m.group(1)) - 1))

        found.sort(key=lambda x: x[0])
        ordered_unique: List[int] = []
        for _, idx in found:
            if idx not in ordered_unique:
                ordered_unique.append(idx)
        return ordered_unique
