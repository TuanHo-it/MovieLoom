"""Read-only smoke test of the static MovieLoom catalog through its local APIs."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
from urllib.request import urlopen


def get(url):
    with urlopen(url, timeout=30) as response:
        return json.load(response)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check(api, tickets, expected, all_schedules=False):
    calendar = datetime.now(timezone(timedelta(hours=7))).date().isoformat()
    catalog = {}
    ratings = {}
    for group in ("upcoming", "released"):
        url = f"{api}/api/v1/movies?status={group}&size=250"
        page = get(url)
        count = 0
        for number in range(page["totalPages"]):
            rows = page if number == 0 else get(f"{url}&page={number}")
            for movie in rows["content"]:
                mid = movie["id"]
                require(mid not in catalog, f"Duplicate ID {mid}")
                require(movie["status"] == group, f"Wrong filter for {mid}")
                date = movie.get("releaseDate")
                if date:
                    state = "upcoming" if date > calendar else "released"
                    require(state == group, f"Wrong status for {mid}, expected {state}")
                catalog[mid] = group
                ratings[mid] = (movie["voteAverage"], movie["voteCount"])
                count += 1
        require(count == page["totalElements"], f"Wrong count for {group}")
    require(len(catalog) == expected, f"Expected {expected} films, got {len(catalog)}")
    upcoming = get(api + "/api/v1/movies/upcoming")
    require({r["id"] for r in upcoming} == {k for k, v in catalog.items() if v == "upcoming"},
            "Upcoming cache mismatch")
    for row in upcoming:
        detail = get(f"{api}/api/v1/movies/{row['id']}")
        require(detail["status"] == "upcoming" and detail["posterPath"], f"Invalid banner film {row['id']}")
    sample = {299534, 1003596, 550, 969681} | {m["id"] for m in upcoming}
    tomorrow = (datetime.fromisoformat(calendar) + timedelta(days=1)).date().isoformat()

    def check_schedule(mid):
        url = f"{tickets}/showtimes?cinemaId=cgv-vincom-ba-trieu&movieId={mid}&date={tomorrow}"
        schedule = get(url)
        slots = schedule["showtimes"]
        require(len(slots) == schedule["total"] and bool(slots) == (catalog[mid] == "released"),
                f"Unexpected availability for {mid}")
        require(all(int(slot["movieId"]) == mid and slot["date"] == tomorrow for slot in slots),
                f"Wrong film or date in schedule for {mid}")
        if mid in sample and slots:
            seats = get(f"{tickets}/showtimes/{slots[0]['id']}/seats")
            require(seats["availableSeats"] == slots[0]["availableSeats"], f"Seat count mismatch for {mid}")
            require(seats["showtimeId"] == slots[0]["id"] and seats["seats"], f"No seats for {mid}")

    targets = catalog if all_schedules else sample
    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(check_schedule, targets))
    print(f"Schedules checked: {len(targets)} | OK", flush=True)
    for mid in sorted(sample):
        movie = get(f"{api}/api/v1/movies/{mid}")
        require(movie["status"] == catalog[mid], f"Detail mismatch for {mid}")
        require((movie["voteAverage"], movie["voteCount"]) == ratings[mid], f"Detail rating mismatch for {mid}")
        ranked = get(f"{api}/api/v1/recommendation/similar/{mid}?topK=12")
        require(len(ranked) == len({r["id"] for r in ranked}) == 12, f"Short or duplicate list for {mid}")
        for row in ranked:
            require((row["vote_average"], row["vote_count"]) == ratings[row["id"]],
                    f"Recommendation rating mismatch for {row['id']}")
            require(row["id"] != mid and row["status"] == catalog[row["id"]],
                    f"Recommendation mismatch for {mid}")
    print(f"{calendar} | {len(catalog)} movies | {dict(Counter(catalog.values()))} | OK")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--api", default="http://127.0.0.1:8082")
    parser.add_argument("--tickets", default="http://127.0.0.1:8002")
    parser.add_argument("--expected", type=int, default=4855)
    parser.add_argument("--all-schedules", action="store_true", help="Check tomorrow at one cinema for every film")
    args = parser.parse_args()
    check(args.api.rstrip("/"), args.tickets.rstrip("/"), args.expected, args.all_schedules)
