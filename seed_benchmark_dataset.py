import os
import sys
import io
import random
from datetime import datetime, timedelta
import pymysql

# Setup utf-8 encoding
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Database configuration
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_USER = os.getenv("DB_USER", "root")
DB_PASS = os.getenv("DB_PASS", "01238780545")
DB_NAME = os.getenv("DB_NAME", "movieloom_db")

# Movie pools categorized by genre
GENRE_POOLS = {
    "scifi_action": [
        299534, # Avengers: Endgame
        27205,  # Inception
        155,    # The Dark Knight
        19995,  # Avatar
        24428,  # The Avengers
        293660, # Deadpool
        157336, # Interstellar
        118340, # Guardians of the Galaxy
        76341,  # Mad Max: Fury Road
        49026,  # The Dark Knight Rises
        603,    # The Matrix
        68721,  # Iron Man 3
        1726,   # Iron Man
        271110, # Captain America: Civil War
        135397  # Jurassic World
    ],
    "animation_family": [
        12,     # Finding Nemo
        862,    # Toy Story
        14160,  # Up
        150540, # Inside Out
        20352,  # Despicable Me
        10681,  # WALL-E
        177572, # Big Hero 6
        109445, # Frozen
        2062,   # Ratatouille
        585     # Monsters, Inc.
    ],
    "drama_classics": [
        278,    # The Shawshank Redemption
        238,    # The Godfather
        13,     # Forrest Gump
        550,    # Fight Club
        680,    # Pulp Fiction
        68718,  # Django Unchained
        597,    # Titanic
        152601, # Her
        82693   # Silver Linings Playbook
    ],
    "fantasy_adventure": [
        120,    # The Lord of the Rings: The Fellowship of the Ring
        121,    # The Lord of the Rings: The Two Towers
        122,    # The Lord of the Rings: The Return of the King
        22,     # Pirates of the Caribbean: The Curse of the Black Pearl
        70160,  # The Hunger Games
        49051,  # The Hobbit: An Unexpected Journey
        11,     # Star Wars
        102651  # Maleficent
    ]
}

def generate_benchmark_data(num_users=55, seed=42):
    random.seed(seed)
    users_data = []
    ratings_data = []

    # Start date for timeline
    base_start_date = datetime(2026, 1, 10, 8, 0, 0)

    # Define user profiles
    for uid in range(1, num_users + 1):
        email = f"user_{uid}@movieloom.vn" if uid > 10 else None # Keep first 10 user emails
        full_name = f"MovieLoom Tester {uid}"
        users_data.append((uid, email, full_name))

        # Assign user persona
        if uid <= 12:
            primary = "scifi_action"
            secondary = "fantasy_adventure"
            dislike = "animation_family"
        elif uid <= 23:
            primary = "animation_family"
            secondary = "fantasy_adventure"
            dislike = "scifi_action"
        elif uid <= 34:
            primary = "drama_classics"
            secondary = "scifi_action"
            dislike = "animation_family"
        elif uid <= 45:
            primary = "fantasy_adventure"
            secondary = "animation_family"
            dislike = "drama_classics"
        else: # Omnivore / Bridge users
            primary = "scifi_action"
            secondary = "drama_classics"
            dislike = None

        # Choose 12 to 16 movies for this user
        num_ratings = random.randint(13, 17)
        chosen_movies = []

        # 60% from primary pool (ratings 8 to 10)
        p_count = int(num_ratings * 0.55)
        for m in random.sample(GENRE_POOLS[primary], min(p_count, len(GENRE_POOLS[primary]))):
            score = random.choices([8, 9, 10], weights=[0.25, 0.40, 0.35])[0]
            chosen_movies.append((m, score))

        # 25% from secondary pool (ratings 7 to 9)
        s_count = int(num_ratings * 0.25)
        available_sec = [m for m in GENRE_POOLS[secondary] if m not in [x[0] for x in chosen_movies]]
        for m in random.sample(available_sec, min(s_count, len(available_sec))):
            score = random.choices([7, 8, 9], weights=[0.40, 0.40, 0.20])[0]
            chosen_movies.append((m, score))

        # 15% from dislike pool (ratings 2 to 5)
        if dislike:
            d_count = num_ratings - len(chosen_movies)
            available_dis = [m for m in GENRE_POOLS[dislike] if m not in [x[0] for x in chosen_movies]]
            for m in random.sample(available_dis, min(d_count, len(available_dis))):
                score = random.choices([2, 3, 4, 5], weights=[0.2, 0.3, 0.3, 0.2])[0]
                chosen_movies.append((m, score))

        # Generate progressive chronological timestamps for each user
        user_start_day = random.randint(0, 30)
        curr_time = base_start_date + timedelta(days=user_start_day)

        for mid, score in chosen_movies:
            curr_time += timedelta(days=random.randint(5, 14), hours=random.randint(1, 12))
            created_at = curr_time.strftime("%Y-%m-%d %H:%M:%S")
            ratings_data.append((uid, mid, score, created_at, created_at))

    return users_data, ratings_data

def seed_database():
    users_data, ratings_data = generate_benchmark_data(num_users=55)
    print(f"Generated {len(users_data)} users and {len(ratings_data)} ratings.")

    conn = pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASS,
        database=DB_NAME,
        charset="utf8mb4"
    )

    try:
        with conn.cursor() as cur:
            # 1. Insert users (id 11 to 55)
            user_insert = """
                INSERT INTO users (id, email, full_name, password, role, created_at)
                VALUES (%s, %s, %s, 'benchmark_dummy_pass', 'USER', NOW(6))
                ON DUPLICATE KEY UPDATE full_name = VALUES(full_name);
            """
            for uid, email, full_name in users_data:
                if email: # Only insert if new email
                    cur.execute(user_insert, (uid, email, full_name))

            # 2. Insert ratings into movie_ratings
            rating_insert = """
                INSERT INTO movie_ratings (user_id, movie_id, score, created_at, updated_at)
                VALUES (%s, %s, %s, %s, %s)
                ON DUPLICATE KEY UPDATE
                    score = VALUES(score),
                    created_at = VALUES(created_at),
                    updated_at = VALUES(updated_at);
            """
            cur.executemany(rating_insert, ratings_data)
            conn.commit()
            print(f"-> Successfully populated {len(ratings_data)} ratings into 'movie_ratings'!")

            # 3. Save to benchmark_movie_ratings.sql
            sql_file_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "benchmark_movie_ratings.sql")
            with open(sql_file_path, "w", encoding="utf-8") as f:
                f.write("-- ==============================================================================\n")
                f.write(f"-- BENCHMARK DATASET FOR MOVIELOOM COLLABORATIVE FILTERING ({len(ratings_data)} RATINGS)\n")
                f.write(f"-- Generated across {len(users_data)} distinct users with chronological created_at\n")
                f.write("-- ==============================================================================\n\n")
                f.write("INSERT INTO movie_ratings (user_id, movie_id, score, created_at, updated_at) VALUES\n")
                values_lines = [
                    f"({u}, {m}, {s}, '{c}', '{u_time}')"
                    for u, m, s, c, u_time in ratings_data
                ]
                f.write(",\n".join(values_lines))
                f.write("\nON DUPLICATE KEY UPDATE score = VALUES(score), created_at = VALUES(created_at), updated_at = VALUES(updated_at);\n")
            print(f"-> Exported SQL backup to: {sql_file_path}")

    finally:
        conn.close()

if __name__ == "__main__":
    seed_database()
