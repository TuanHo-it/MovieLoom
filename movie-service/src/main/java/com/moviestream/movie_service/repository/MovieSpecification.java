package com.moviestream.movie_service.repository;

import com.moviestream.movie_service.entity.Movie;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

public class MovieSpecification {

    public static Specification<Movie> filterMovies(String keyword, String genre, String status) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            // 1. Tim kiem theo tu khoa (Tieu de, Tieu de goc, Dao dien, Dien vien)
            if (StringUtils.hasText(keyword)) {
                String pattern = "%" + keyword.trim().toLowerCase() + "%";
                Predicate titlePred = cb.like(cb.lower(root.get("title")), pattern);
                Predicate origTitlePred = cb.like(cb.lower(root.get("originalTitle")), pattern);
                Predicate directorPred = cb.like(cb.lower(root.get("director")), pattern);
                Predicate topCastPred = cb.like(cb.lower(root.get("topCast")), pattern);
                predicates.add(cb.or(titlePred, origTitlePred, directorPred, topCastPred));
            }

            // 2. Loc theo the loai
            if (StringUtils.hasText(genre) && !"all".equalsIgnoreCase(genre.trim())) {
                String genrePattern = "%" + genre.trim().toLowerCase() + "%";
                predicates.add(cb.like(cb.lower(root.get("genresText")), genrePattern));
            }

            // 3. Loc theo trang thai phat hanh (upcoming / released)
            if (StringUtils.hasText(status) && !"all".equalsIgnoreCase(status.trim())) {
                String normalizedStatus = status.trim().toLowerCase();
                LocalDate today = LocalDate.now();
                if ("upcoming".equals(normalizedStatus)) {
                    Predicate statusIsUpcoming = cb.equal(cb.lower(root.get("status")), "upcoming");
                    Predicate dateInFuture = cb.greaterThan(root.get("releaseDate"), today);
                    predicates.add(cb.or(statusIsUpcoming, dateInFuture));
                } else if ("released".equals(normalizedStatus)) {
                    Predicate statusNull = cb.isNull(root.get("status"));
                    Predicate statusNotUpcoming = cb.notEqual(cb.lower(root.get("status")), "upcoming");
                    Predicate dateNull = cb.isNull(root.get("releaseDate"));
                    Predicate datePastOrEqual = cb.lessThanOrEqualTo(root.get("releaseDate"), today);
                    predicates.add(cb.and(
                            cb.or(statusNull, statusNotUpcoming),
                            cb.or(dateNull, datePastOrEqual)
                    ));
                }
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }
}

