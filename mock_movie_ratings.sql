-- ==============================================================================
-- MOCK DATA BẢNG movie_ratings CHO TÍNH NĂNG ITEM-BASED COLLABORATIVE FILTERING
-- Dự án: MovieLoom
-- Bao gồm đúng 50 đánh giá trải đều trên 10 người dùng (user_id từ 1 đến 10)
-- Thiết kế với các cụm sở thích phân hóa rõ rệt và các điểm giao nhau (bridge users)
-- giúp thuật toán Adjusted Cosine Similarity tính toán độ tương đồng chính xác.
-- ==============================================================================

INSERT INTO movie_ratings (user_id, movie_id, score, created_at, updated_at) VALUES
-- User 1: abcd@gmail.com (Khoa học viễn tưởng & Siêu anh hùng DC/Marvel)
(1, 157336, 10, NOW(6), NOW(6)), -- Interstellar
(1, 27205, 10, NOW(6), NOW(6)),  -- Inception
(1, 155, 9, NOW(6), NOW(6)),     -- The Dark Knight
(1, 19995, 8, NOW(6), NOW(6)),   -- Avatar
(1, 12, 4, NOW(6), NOW(6)),      -- Finding Nemo (không thích hoạt hình thiếu nhi)

-- User 2: admin@movieloom.com (Hoạt hình & Gia đình Pixar/Disney)
(2, 12, 10, NOW(6), NOW(6)),     -- Finding Nemo
(2, 862, 9, NOW(6), NOW(6)),     -- Toy Story
(2, 14160, 10, NOW(6), NOW(6)),  -- Up
(2, 150540, 9, NOW(6), NOW(6)),  -- Inside Out
(2, 155, 3, NOW(6), NOW(6)),     -- The Dark Knight (không thích bạo lực/đen tối)

-- User 3: abc@gmail.com (Hành động, Viễn tưởng & Phiêu lưu)
(3, 27205, 9, NOW(6), NOW(6)),   -- Inception
(3, 19995, 9, NOW(6), NOW(6)),   -- Avatar
(3, 24428, 8, NOW(6), NOW(6)),   -- The Avengers
(3, 1726, 8, NOW(6), NOW(6)),    -- Iron Man
(3, 12, 4, NOW(6), NOW(6)),      -- Finding Nemo (không hứng thú hoạt hình)

-- User 4: test@moviestream.com (Phim kinh điển, Tâm lý & Kiệt tác điện ảnh)
(4, 278, 10, NOW(6), NOW(6)),    -- The Shawshank Redemption
(4, 238, 10, NOW(6), NOW(6)),    -- The Godfather
(4, 13, 9, NOW(6), NOW(6)),      -- Forrest Gump
(4, 550, 9, NOW(6), NOW(6)),     -- Fight Club
(4, 12, 4, NOW(6), NOW(6)),      -- Finding Nemo (không xem hoạt hình)

-- User 5: watchlist-test@moviestream.com (Sử thi huyền ảo & Phiêu lưu)
(5, 120, 10, NOW(6), NOW(6)),    -- The Lord of the Rings: The Fellowship of the Ring
(5, 121, 10, NOW(6), NOW(6)),    -- The Lord of the Rings: The Two Towers
(5, 122, 10, NOW(6), NOW(6)),    -- The Lord of the Rings: The Return of the King
(5, 22, 9, NOW(6), NOW(6)),      -- Pirates of the Caribbean: The Curse of the Black Pearl
(5, 155, 4, NOW(6), NOW(6)),     -- The Dark Knight (ít thích phim hiện đại/u ám)

-- User 6: abc1@gmail.com (Cầu nối Viễn tưởng & Kinh điển)
(6, 157336, 10, NOW(6), NOW(6)), -- Interstellar
(6, 278, 9, NOW(6), NOW(6)),     -- The Shawshank Redemption
(6, 238, 9, NOW(6), NOW(6)),     -- The Godfather
(6, 13, 8, NOW(6), NOW(6)),      -- Forrest Gump
(6, 862, 3, NOW(6), NOW(6)),     -- Toy Story

-- User 7: abc2@gmail.com (Cầu nối Marvel & Viễn tưởng)
(7, 19995, 9, NOW(6), NOW(6)),   -- Avatar
(7, 24428, 9, NOW(6), NOW(6)),   -- The Avengers
(7, 1726, 9, NOW(6), NOW(6)),    -- Iron Man
(7, 155, 8, NOW(6), NOW(6)),     -- The Dark Knight
(7, 13, 4, NOW(6), NOW(6)),      -- Forrest Gump

-- User 8: abc3@gmail.com (Cầu nối Hành động & Phiêu lưu Sử thi)
(8, 120, 9, NOW(6), NOW(6)),     -- The Lord of the Rings: The Fellowship of the Ring
(8, 121, 9, NOW(6), NOW(6)),     -- The Lord of the Rings: The Two Towers
(8, 1726, 9, NOW(6), NOW(6)),    -- Iron Man
(8, 118340, 8, NOW(6), NOW(6)),  -- Guardians of the Galaxy
(8, 14160, 4, NOW(6), NOW(6)),   -- Up

-- User 9: abc4@gmail.com (Cầu nối Hoạt hình Pixar & Phiêu lưu Huyền ảo)
(9, 12, 9, NOW(6), NOW(6)),      -- Finding Nemo
(9, 862, 9, NOW(6), NOW(6)),     -- Toy Story
(9, 14160, 8, NOW(6), NOW(6)),   -- Up
(9, 120, 8, NOW(6), NOW(6)),     -- The Lord of the Rings: The Fellowship of the Ring
(9, 155, 4, NOW(6), NOW(6)),     -- The Dark Knight

-- User 10: abc5@gmail.com (Cầu nối Phim kinh điển & Siêu anh hùng)
(10, 278, 9, NOW(6), NOW(6)),    -- The Shawshank Redemption
(10, 550, 9, NOW(6), NOW(6)),    -- Fight Club
(10, 271110, 8, NOW(6), NOW(6)), -- Captain America: Civil War
(10, 1726, 9, NOW(6), NOW(6)),   -- Iron Man
(10, 12, 3, NOW(6), NOW(6))      -- Finding Nemo
ON DUPLICATE KEY UPDATE
    score = VALUES(score),
    updated_at = VALUES(updated_at);
