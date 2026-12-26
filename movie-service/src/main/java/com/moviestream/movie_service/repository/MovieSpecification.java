package com.moviestream.movie_service.repository;

import com.moviestream.movie_service.service.ReleaseCalendar;
import com.moviestream.movie_service.entity.Movie;
import com.moviestream.movie_service.service.MovieSearchSupport;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

public class MovieSpecification {

    public static Specification<Movie> filterMovies(String keyword, String genre, String status) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            // Tim kiem da tu khoa tren tieu de, ten goc, dao dien, dien vien, the loai, nam phat hanh va mo ta
            if (StringUtils.hasText(keyword)) {
                List<String> tokens = MovieSearchSupport.extractTokens(keyword);
                String normPhrase = MovieSearchSupport.normalizeText(keyword);
                Set<String> mappedGenres = MovieSearchSupport.detectMappedEnglishGenres(normPhrase);

                List<Predicate> tokenPredicates = new ArrayList<>();
                for (String token : tokens) {
                    String pattern = "%" + token.toLowerCase() + "%";
                    List<Predicate> fieldMatches = new ArrayList<>();
                    fieldMatches.add(cb.like(cb.lower(root.get("title")), pattern));
                    fieldMatches.add(cb.like(cb.lower(root.get("originalTitle")), pattern));
                    fieldMatches.add(cb.like(cb.lower(root.get("director")), pattern));
                    fieldMatches.add(cb.like(cb.lower(root.get("topCast")), pattern));
                    fieldMatches.add(cb.like(cb.lower(root.get("genresText")), pattern));
                    if (token.length() >= 3) {
                        fieldMatches.add(cb.like(cb.lower(root.get("overview")), pattern));
                    }
                    if (token.matches("^(19\\d{2}|20\\d{2})$")) {
                        int year = Integer.parseInt(token);
                        fieldMatches.add(cb.and(
                                cb.greaterThan(root.get("releaseDate"), LocalDate.of(year - 1, 12, 31)),
                                cb.lessThanOrEqualTo(root.get("releaseDate"), LocalDate.of(year, 12, 31))
                        ));
                    }
                    for (String enGenre : mappedGenres) {
                        fieldMatches.add(cb.like(cb.lower(root.get("genresText")), "%" + enGenre.toLowerCase() + "%"));
                    }
                    tokenPredicates.add(cb.or(fieldMatches.toArray(new Predicate[0])));
                }

                if (!tokenPredicates.isEmpty()) {
                    predicates.add(cb.and(tokenPredicates.toArray(new Predicate[0])));
                }
            }

            // Loc theo the loai
            if (StringUtils.hasText(genre) && !"all".equalsIgnoreCase(genre.trim())) {
                String genrePattern = "%" + genre.trim().toLowerCase() + "%";
                predicates.add(cb.like(cb.lower(root.get("genresText")), genrePattern));
            }

            // Loc theo trang thai phat hanh
            if (StringUtils.hasText(status) && !"all".equalsIgnoreCase(status.trim())) {
                String normalizedStatus = status.trim().toLowerCase();
                // Support existing links to the former simulated screening list.
                if ("showing".equals(normalizedStatus)) normalizedStatus = "released";
                LocalDate today = ReleaseCalendar.today();
                if ("upcoming".equals(normalizedStatus) || "released".equals(normalizedStatus)) {
                    var stored = cb.lower(root.get("status"));
                    predicates.add(cb.or(cb.isNull(root.get("status")), cb.equal(stored, ""),
                            cb.equal(stored, "upcoming"), cb.equal(stored, "released"), cb.equal(stored, "showing")));
                }
                if ("upcoming".equals(normalizedStatus)) {
                    Predicate statusIsUpcoming = cb.equal(cb.lower(root.get("status")), "upcoming");
                    Predicate dateInFuture = cb.greaterThan(root.get("releaseDate"), today);
                    predicates.add(cb.or(cb.and(cb.isNull(root.get("releaseDate")), statusIsUpcoming), dateInFuture));
                } else if ("released".equals(normalizedStatus)) {
                    Predicate statusNull = cb.isNull(root.get("status"));
                    Predicate statusNotUpcoming = cb.notEqual(cb.lower(root.get("status")), "upcoming");
                    Predicate dateNull = cb.isNull(root.get("releaseDate"));
                    Predicate datePastOrEqual = cb.lessThanOrEqualTo(root.get("releaseDate"), today);
                    predicates.add(cb.or(datePastOrEqual, cb.and(dateNull, cb.or(statusNull, statusNotUpcoming))));
                }
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }
}
