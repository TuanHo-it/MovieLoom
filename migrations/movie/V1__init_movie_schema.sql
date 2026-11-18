-- ==============================================================================
-- Movie Service (movie-service) — V1 Schema
-- Target database: movieloom_movie_db / movieloom_movie_test_db
-- ==============================================================================

CREATE TABLE IF NOT EXISTS `movies` (
  `id` bigint NOT NULL,
  `backdrop_path` varchar(255) DEFAULT NULL,
  `created_at` datetime(6) DEFAULT NULL,
  `director` varchar(255) DEFAULT NULL,
  `genres_text` text,
  `original_title` varchar(255) DEFAULT NULL,
  `overview` text,
  `popularity` double DEFAULT NULL,
  `poster_path` varchar(255) DEFAULT NULL,
  `release_date` date DEFAULT NULL,
  `runtime` int DEFAULT NULL,
  `status` varchar(255) DEFAULT NULL,
  `title` varchar(255) NOT NULL,
  `top_cast` text,
  `trailer_youtube_key` varchar(255) DEFAULT NULL,
  `vote_average` double DEFAULT NULL,
  `vote_count` int DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
