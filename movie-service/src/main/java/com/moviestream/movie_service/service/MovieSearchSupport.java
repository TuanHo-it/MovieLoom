package com.moviestream.movie_service.service;

import com.moviestream.movie_service.dto.MovieDTO;
import com.moviestream.movie_service.entity.Movie;
import org.springframework.util.StringUtils;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Bo xu ly tim kiem thong minh va xep hang do phu hop cho danh muc phim:
 * - Chuan hoa tieng Viet khong dau va ky tu dac biet (vd: "spiderman" / "spider man" khop "Spider-Man")
 * - Anh xa the loai song ngu Viet - Anh (vd: "hanh dong" -> "Action", "kinh di" -> "Horror")
 * - Tach tu khoa da tu, tim tren ten phim, ten goc, dao dien, dien vien, the loai, nam phat hanh, mo ta
 * - Ho tro sai chinh ta nhe (fuzzy Levenshtein distance) va trich xuat goi y truc tiep (Phim, Nghe si, The loai)
 */
public final class MovieSearchSupport {

    private static final Pattern DIACRITICS_PATTERN = Pattern.compile("\\p{M}+");
    private static final Pattern NON_ALNUM_PATTERN = Pattern.compile("[^a-z0-9\\s]+");
    private static final Pattern WHITESPACE_PATTERN = Pattern.compile("\\s+");
    private static final Pattern YEAR_PATTERN = Pattern.compile("^(19\\d{2}|20\\d{2})$");

    private static final Set<String> PREFIX_FILLER_WORDS = Set.of("phim", "xem", "bo");

    public static final Map<String, String> GENRE_EN_TO_VI;
    private static final Map<String, String> GENRE_ALIAS_TO_EN;

    static {
        Map<String, String> enToVi = new LinkedHashMap<>();
        enToVi.put("Action", "Hành Động");
        enToVi.put("Adventure", "Phiêu Lưu");
        enToVi.put("Animation", "Hoạt Hình");
        enToVi.put("Comedy", "Hài Hước");
        enToVi.put("Crime", "Tội Phạm");
        enToVi.put("Documentary", "Tài Liệu");
        enToVi.put("Drama", "Tâm Lý");
        enToVi.put("Family", "Gia Đình");
        enToVi.put("Fantasy", "Giả Tưởng");
        enToVi.put("History", "Lịch Sử");
        enToVi.put("Horror", "Kinh Dị");
        enToVi.put("Music", "Âm Nhạc");
        enToVi.put("Mystery", "Bí Ẩn");
        enToVi.put("Romance", "Lãng Mạn");
        enToVi.put("Science Fiction", "Khoa Học Viễn Tưởng");
        enToVi.put("Thriller", "Giật Gân");
        enToVi.put("War", "Chiến Tranh");
        enToVi.put("Western", "Miền Tây");
        GENRE_EN_TO_VI = Collections.unmodifiableMap(enToVi);

        Map<String, String> alias = new LinkedHashMap<>();
        alias.put("hanh dong", "Action");
        alias.put("action", "Action");
        alias.put("phieu luu", "Adventure");
        alias.put("adventure", "Adventure");
        alias.put("hoat hinh", "Animation");
        alias.put("anime", "Animation");
        alias.put("animation", "Animation");
        alias.put("hai huoc", "Comedy");
        alias.put("hai", "Comedy");
        alias.put("comedy", "Comedy");
        alias.put("toi pham", "Crime");
        alias.put("hinh su", "Crime");
        alias.put("crime", "Crime");
        alias.put("tai lieu", "Documentary");
        alias.put("documentary", "Documentary");
        alias.put("tam ly", "Drama");
        alias.put("chinh kich", "Drama");
        alias.put("drama", "Drama");
        alias.put("gia dinh", "Family");
        alias.put("family", "Family");
        alias.put("gia tuong", "Fantasy");
        alias.put("phep thuat", "Fantasy");
        alias.put("fantasy", "Fantasy");
        alias.put("lich su", "History");
        alias.put("history", "History");
        alias.put("kinh di", "Horror");
        alias.put("ma", "Horror");
        alias.put("horror", "Horror");
        alias.put("am nhac", "Music");
        alias.put("nhac", "Music");
        alias.put("music", "Music");
        alias.put("bi an", "Mystery");
        alias.put("trinh tham", "Mystery");
        alias.put("mystery", "Mystery");
        alias.put("lang man", "Romance");
        alias.put("tinh cam", "Romance");
        alias.put("romance", "Romance");
        alias.put("khoa hoc vien tuong", "Science Fiction");
        alias.put("vien tuong", "Science Fiction");
        alias.put("sci fi", "Science Fiction");
        alias.put("scifi", "Science Fiction");
        alias.put("science fiction", "Science Fiction");
        alias.put("giat gan", "Thriller");
        alias.put("gay can", "Thriller");
        alias.put("thriller", "Thriller");
        alias.put("chien tranh", "War");
        alias.put("war", "War");
        alias.put("mien tay", "Western");
        alias.put("western", "Western");
        GENRE_ALIAS_TO_EN = Collections.unmodifiableMap(alias);
    }

    private MovieSearchSupport() {
    }

    public static String normalizeText(String raw) {
        if (!StringUtils.hasText(raw)) {
            return "";
        }
        String replaced = raw.trim()
                .replace('đ', 'd')
                .replace('Đ', 'd')
                .toLowerCase(Locale.ROOT);
        String nfd = Normalizer.normalize(replaced, Normalizer.Form.NFD);
        String noAccents = DIACRITICS_PATTERN.matcher(nfd).replaceAll("");
        String alnumSpace = NON_ALNUM_PATTERN.matcher(noAccents).replaceAll(" ");
        return WHITESPACE_PATTERN.matcher(alnumSpace).replaceAll(" ").trim();
    }

    public static String compactText(String normalized) {
        if (!StringUtils.hasText(normalized)) {
            return "";
        }
        return normalized.replace(" ", "");
    }

    public static List<String> extractTokens(String rawQuery) {
        String norm = normalizeText(rawQuery);
        if (norm.isEmpty()) {
            return List.of();
        }
        String[] parts = norm.split(" ");
        List<String> tokens = new ArrayList<>(parts.length);
        int startIdx = 0;
        while (startIdx < parts.length - 1 && PREFIX_FILLER_WORDS.contains(parts[startIdx])) {
            startIdx++;
        }
        for (int i = startIdx; i < parts.length; i++) {
            if (!parts[i].isEmpty()) {
                tokens.add(parts[i]);
            }
        }
        return tokens;
    }

    public static Set<String> detectMappedEnglishGenres(String normalizedQuery) {
        if (!StringUtils.hasText(normalizedQuery)) {
            return Set.of();
        }
        Set<String> matched = new LinkedHashSet<>();
        for (Map.Entry<String, String> entry : GENRE_ALIAS_TO_EN.entrySet()) {
            String alias = entry.getKey();
            if (containsWholePhrase(normalizedQuery, alias)) {
                matched.add(entry.getValue());
            }
        }
        return matched;
    }

    public static OptionalInt extractYearToken(List<String> tokens) {
        for (String t : tokens) {
            if (YEAR_PATTERN.matcher(t).matches()) {
                return OptionalInt.of(Integer.parseInt(t));
            }
        }
        return OptionalInt.empty();
    }

    /**
     * Tinh diem phu hop cua mot bo phim voi cau truy van. Tra ve <= 0 neu khong khop.
     */
    public static double scoreMovie(Movie movie, String rawQuery) {
        if (movie == null || !StringUtils.hasText(rawQuery)) {
            return 0.0;
        }
        List<String> tokens = extractTokens(rawQuery);
        if (tokens.isEmpty()) {
            return 0.0;
        }
        String queryPhrase = String.join(" ", tokens);
        String queryCompact = compactText(queryPhrase);

        String titleNorm = normalizeText(movie.getTitle());
        String origNorm = normalizeText(movie.getOriginalTitle());
        String titleCompact = compactText(titleNorm);
        String origCompact = compactText(origNorm);
        String directorNorm = normalizeText(movie.getDirector());
        String castNorm = normalizeText(movie.getTopCast());
        String genresNorm = normalizeText(movie.getGenresText());
        String overviewNorm = normalizeText(movie.getOverview());
        String yearStr = movie.getReleaseDate() != null ? String.valueOf(movie.getReleaseDate().getYear()) : "";

        Set<String> mappedGenres = detectMappedEnglishGenres(queryPhrase);

        double score = 0.0;

        // 1. Khop tieu de chinh / tieu de goc
        if (!titleNorm.isEmpty() && (titleNorm.equals(queryPhrase) || titleCompact.equals(queryCompact))) {
            score += 1200.0;
        } else if (!origNorm.isEmpty() && (origNorm.equals(queryPhrase) || origCompact.equals(queryCompact))) {
            score += 1150.0;
        } else if ((!titleNorm.isEmpty() && (titleNorm.startsWith(queryPhrase) || (!queryCompact.isEmpty() && titleCompact.startsWith(queryCompact))))
                || (!origNorm.isEmpty() && (origNorm.startsWith(queryPhrase) || (!queryCompact.isEmpty() && origCompact.startsWith(queryCompact))))) {
            score += 850.0;
        } else if (anyWordStartsWith(titleNorm, queryPhrase) || anyWordStartsWith(origNorm, queryPhrase)) {
            score += 650.0;
        } else if ((!titleNorm.isEmpty() && (titleNorm.contains(queryPhrase) || (queryCompact.length() >= 3 && titleCompact.contains(queryCompact))))
                || (!origNorm.isEmpty() && (origNorm.contains(queryPhrase) || (queryCompact.length() >= 3 && origCompact.contains(queryCompact))))) {
            score += 520.0;
        } else if (tokens.size() > 1 && (allTokensIn(tokens, titleNorm) || allTokensIn(tokens, origNorm))) {
            score += 390.0;
        }

        // 2. Khop dao dien va dien vien
        if (!directorNorm.isEmpty()) {
            if (directorNorm.equals(queryPhrase)) {
                score += 420.0;
            } else if (directorNorm.contains(queryPhrase) || anyWordStartsWith(directorNorm, queryPhrase)) {
                score += 340.0;
            }
        }

        if (!castNorm.isEmpty()) {
            if (castNorm.contains(queryPhrase)) {
                score += 320.0;
            } else if (tokens.size() > 1 && allTokensIn(tokens, castNorm)) {
                score += 260.0;
            }
        }

        // 3. Khop the loai (ca tieng Viet lan tieng Anh) va nam phat hanh
        for (String enGenre : mappedGenres) {
            if (genresNorm.contains(normalizeText(enGenre))) {
                score += 230.0;
            }
        }
        if (mappedGenres.isEmpty() && !genresNorm.isEmpty() && genresNorm.contains(queryPhrase)) {
            score += 200.0;
        }

        if (!yearStr.isEmpty() && tokens.contains(yearStr)) {
            score += 210.0;
        }

        // 4. Khop mo ta cot truyen
        if (!overviewNorm.isEmpty() && queryPhrase.length() >= 3 && overviewNorm.contains(queryPhrase)) {
            score += 130.0;
        }

        // 5. Kiem tra rang buoc da tu khoa (ho tro khop chinh xac va fuzzy / prefix-fuzzy tren tung tu khoa)
        List<String> titleWords = extractWords(titleNorm, origNorm);
        double fuzzyBonus = verifyAndScoreTokens(
                tokens, mappedGenres, titleNorm, titleCompact, origNorm, origCompact,
                titleWords, directorNorm, castNorm, genresNorm, overviewNorm, yearStr
        );

        if (fuzzyBonus < 0.0) {
            // 6. Thu fuzzy tren toan chuoi ghep (vd: go dinh chu va sai 1-2 ky tu "spidermn", "interstelar")
            if (queryCompact.length() >= 4 && isWholeTitleFuzzyMatch(queryCompact, titleCompact, origCompact)) {
                score = Math.max(score, 195.0);
            } else {
                return 0.0;
            }
        } else {
            score += fuzzyBonus;
            if (score == 0.0) {
                score = 150.0;
            }
        }

        // Cong diem chat luong va do pho bien lam tie-breaker
        double pop = movie.getPopularity() != null ? Math.max(0.0, movie.getPopularity()) : 0.0;
        double vote = movie.getVoteAverage() != null ? Math.max(0.0, movie.getVoteAverage()) : 0.0;
        score += Math.min(45.0, Math.log1p(pop) * 6.0) + Math.min(20.0, vote * 2.0);
        return score;
    }

    public static Map<String, Object> buildSuggestions(Collection<Movie> catalog, String rawQuery, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 15));
        if (!StringUtils.hasText(rawQuery)) {
            return Map.of(
                    "query", "",
                    "movies", List.of(),
                    "people", List.of(),
                    "genres", List.of(),
                    "totalMatches", 0
            );
        }

        String normQuery = normalizeText(rawQuery);
        List<ScoredMovie> scored = new ArrayList<>();
        for (Movie movie : catalog) {
            double s = scoreMovie(movie, rawQuery);
            if (s > 0.0) {
                scored.add(new ScoredMovie(movie, s));
            }
        }

        scored.sort((a, b) -> {
            int cmp = Double.compare(b.score(), a.score());
            if (cmp != 0) return cmp;
            double popA = a.movie().getPopularity() != null ? a.movie().getPopularity() : 0.0;
            double popB = b.movie().getPopularity() != null ? b.movie().getPopularity() : 0.0;
            return Double.compare(popB, popA);
        });

        List<MovieDTO> topMovies = scored.stream()
                .limit(safeLimit)
                .map(sm -> MovieDTO.fromEntity(sm.movie()))
                .toList();

        List<Map<String, Object>> people = extractMatchingPeople(catalog, normQuery, 4);
        List<Map<String, String>> genres = extractMatchingGenres(normQuery, 3);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("query", rawQuery.trim());
        result.put("movies", topMovies);
        result.put("people", people);
        result.put("genres", genres);
        result.put("totalMatches", scored.size());
        return result;
    }

    private static List<Map<String, Object>> extractMatchingPeople(Collection<Movie> catalog, String normQuery, int maxPeople) {
        if (normQuery.length() < 2) {
            return List.of();
        }
        Map<String, PersonCounter> personMap = new LinkedHashMap<>();
        for (Movie m : catalog) {
            double pop = m.getPopularity() != null ? m.getPopularity() : 0.0;
            if (StringUtils.hasText(m.getDirector())) {
                String dir = m.getDirector().trim();
                String dirNorm = normalizeText(dir);
                if (dirNorm.contains(normQuery)) {
                    String key = "DIRECTOR:" + dirNorm;
                    personMap.computeIfAbsent(key, k -> new PersonCounter(dir, "DIRECTOR")).record(pop, dirNorm.startsWith(normQuery));
                }
            }
            if (StringUtils.hasText(m.getTopCast())) {
                String[] actors = m.getTopCast().split(",");
                for (String rawActor : actors) {
                    String actor = rawActor.trim();
                    if (actor.isEmpty()) continue;
                    String actorNorm = normalizeText(actor);
                    if (actorNorm.contains(normQuery)) {
                        String key = "ACTOR:" + actorNorm;
                        personMap.computeIfAbsent(key, k -> new PersonCounter(actor, "ACTOR")).record(pop, actorNorm.startsWith(normQuery));
                    }
                }
            }
        }

        return personMap.values().stream()
                .sorted((a, b) -> {
                    if (a.prefixMatch != b.prefixMatch) return a.prefixMatch ? -1 : 1;
                    int cntCmp = Integer.compare(b.count, a.count);
                    if (cntCmp != 0) return cntCmp;
                    return Double.compare(b.totalPopularity, a.totalPopularity);
                })
                .limit(maxPeople)
                .map(p -> {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("name", p.displayName);
                    item.put("role", p.role);
                    item.put("movieCount", p.count);
                    return item;
                })
                .toList();
    }

    private static List<Map<String, String>> extractMatchingGenres(String normQuery, int maxGenres) {
        if (normQuery.length() < 2) {
            return List.of();
        }
        List<Map<String, String>> matched = new ArrayList<>();
        Set<String> seen = new HashSet<>();

        for (String enGenre : detectMappedEnglishGenres(normQuery)) {
            if (seen.add(enGenre)) {
                matched.add(Map.of("key", enGenre, "label", GENRE_EN_TO_VI.getOrDefault(enGenre, enGenre)));
            }
        }

        for (Map.Entry<String, String> entry : GENRE_EN_TO_VI.entrySet()) {
            if (matched.size() >= maxGenres) break;
            String en = entry.getKey();
            String vi = entry.getValue();
            if (seen.contains(en)) continue;
            if (normalizeText(en).contains(normQuery) || normalizeText(vi).contains(normQuery)) {
                seen.add(en);
                matched.add(Map.of("key", en, "label", vi));
            }
        }

        return matched.size() > maxGenres ? matched.subList(0, maxGenres) : matched;
    }

    private static List<String> extractWords(String titleNorm, String origNorm) {
        List<String> words = new ArrayList<>();
        if (!titleNorm.isEmpty()) {
            for (String w : titleNorm.split(" ")) {
                if (!w.isEmpty()) words.add(w);
            }
        }
        if (!origNorm.isEmpty()) {
            for (String w : origNorm.split(" ")) {
                if (!w.isEmpty()) words.add(w);
            }
        }
        return words;
    }

    /**
     * Kiem tra tat ca token trong cau truy van. Tra ve >= 0 (diem cong fuzzy neu co) khi thoa man,
     * hoac -1.0 neu co bat ky token nao khong khop ca chinh xac lan fuzzy.
     */
    private static double verifyAndScoreTokens(
            List<String> tokens,
            Set<String> mappedGenres,
            String titleNorm,
            String titleCompact,
            String origNorm,
            String origCompact,
            List<String> titleWords,
            String directorNorm,
            String castNorm,
            String genresNorm,
            String overviewNorm,
            String yearStr) {

        String queryCompact = compactText(String.join(" ", tokens));
        if (!queryCompact.isEmpty() && (titleCompact.contains(queryCompact) || origCompact.contains(queryCompact))) {
            return 0.0;
        }

        // Cac tu nam trong cum the loai tieng Viet da anh xa thanh cong duoc xem la thoa man neu phim thuoc the loai do
        Set<String> genreSatisfiedTokens = new HashSet<>();
        for (Map.Entry<String, String> entry : GENRE_ALIAS_TO_EN.entrySet()) {
            String alias = entry.getKey();
            String en = entry.getValue();
            if (mappedGenres.contains(en) && genresNorm.contains(normalizeText(en))) {
                Collections.addAll(genreSatisfiedTokens, alias.split(" "));
            }
        }

        double fuzzyBonus = 0.0;
        for (String token : tokens) {
            if (genreSatisfiedTokens.contains(token)) {
                continue;
            }
            boolean exactHit = titleNorm.contains(token)
                    || origNorm.contains(token)
                    || directorNorm.contains(token)
                    || castNorm.contains(token)
                    || genresNorm.contains(token)
                    || (token.length() >= 3 && overviewNorm.contains(token))
                    || (!yearStr.isEmpty() && yearStr.equals(token));
            if (exactHit) {
                continue;
            }

            // Neu khong khop chinh xac, thu so khop sai chinh ta (fuzzy word & prefix-fuzzy khi dang go do, vd: "momono", "momonoke")
            double tokenFuzzy = scoreFuzzyTokenOnTitleWords(token, titleWords);
            if (tokenFuzzy > 0.0) {
                fuzzyBonus += tokenFuzzy;
            } else {
                return -1.0;
            }
        }
        return fuzzyBonus;
    }

    private static double scoreFuzzyTokenOnTitleWords(String token, List<String> titleWords) {
        int len = token.length();
        if (len < 4 || titleWords.isEmpty()) {
            return 0.0;
        }
        int maxDist = len >= 7 ? 2 : 1;
        double best = 0.0;

        for (String word : titleWords) {
            if (word.length() < 4) {
                continue;
            }
            // 1. Khop fuzzy tren toan bo tu trong tieu de (vd: "momonoke" -> "mononoke", "interstelar" -> "interstellar")
            if (Math.abs(word.length() - len) <= maxDist && !(len >= 5 && word.length() < 5)) {
                int dist = boundedLevenshtein(token, word, maxDist);
                if (dist <= maxDist) {
                    best = Math.max(best, dist == 1 ? 260.0 : 195.0);
                }
            }
            // 2. Khop prefix-fuzzy khi nguoi dung dang go dang do tu dai (vd: "momono" -> tien to "monono" cua "mononoke")
            if (len >= 5 && word.length() > len) {
                String prefix = word.substring(0, len);
                int prefDist = boundedLevenshtein(token, prefix, 1);
                if (prefDist <= 1) {
                    best = Math.max(best, 220.0);
                }
            }
        }
        return best;
    }

    private static boolean isWholeTitleFuzzyMatch(
            String queryCompact,
            String titleCompact,
            String origCompact) {
        int maxDist = queryCompact.length() >= 7 ? 2 : 1;

        if (!titleCompact.isEmpty() && Math.abs(titleCompact.length() - queryCompact.length()) <= maxDist) {
            if (boundedLevenshtein(queryCompact, titleCompact, maxDist) <= maxDist) {
                return true;
            }
        }
        if (!origCompact.isEmpty() && Math.abs(origCompact.length() - queryCompact.length()) <= maxDist) {
            if (boundedLevenshtein(queryCompact, origCompact, maxDist) <= maxDist) {
                return true;
            }
        }
        return false;
    }

    private static int boundedLevenshtein(String a, String b, int maxDist) {
        int lenA = a.length();
        int lenB = b.length();
        if (Math.abs(lenA - lenB) > maxDist) {
            return maxDist + 1;
        }
        int[] prev = new int[lenB + 1];
        int[] curr = new int[lenB + 1];
        for (int j = 0; j <= lenB; j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= lenA; i++) {
            curr[0] = i;
            int rowMin = curr[0];
            char ca = a.charAt(i - 1);
            for (int j = 1; j <= lenB; j++) {
                int cost = (ca == b.charAt(j - 1)) ? 0 : 1;
                curr[j] = Math.min(
                        Math.min(curr[j - 1] + 1, prev[j] + 1),
                        prev[j - 1] + cost
                );
                if (curr[j] < rowMin) {
                    rowMin = curr[j];
                }
            }
            if (rowMin > maxDist) {
                return maxDist + 1;
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return prev[lenB];
    }

    private static boolean anyWordStartsWith(String text, String prefix) {
        if (text.isEmpty() || prefix.isEmpty()) return false;
        for (String w : text.split(" ")) {
            if (w.startsWith(prefix)) return true;
        }
        return false;
    }

    private static boolean allTokensIn(List<String> tokens, String target) {
        if (target.isEmpty()) return false;
        for (String t : tokens) {
            if (!target.contains(t)) return false;
        }
        return true;
    }

    private static boolean containsWholePhrase(String text, String phrase) {
        int idx = text.indexOf(phrase);
        while (idx >= 0) {
            boolean leftOk = (idx == 0) || text.charAt(idx - 1) == ' ';
            int end = idx + phrase.length();
            boolean rightOk = (end == text.length()) || text.charAt(end) == ' ';
            if (leftOk && rightOk) return true;
            idx = text.indexOf(phrase, idx + 1);
        }
        return false;
    }

    public record ScoredMovie(Movie movie, double score) {
    }

    private static final class PersonCounter {
        final String displayName;
        final String role;
        int count = 0;
        double totalPopularity = 0.0;
        boolean prefixMatch = false;

        PersonCounter(String displayName, String role) {
            this.displayName = displayName;
            this.role = role;
        }

        void record(double popularity, boolean isPrefix) {
            this.count++;
            this.totalPopularity += popularity;
            if (isPrefix) {
                this.prefixMatch = true;
            }
        }
    }
}
