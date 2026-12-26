package com.moviestream.movie_service.service;

import java.time.LocalDate;
import java.time.ZoneId;

public final class ReleaseCalendar {

    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");

    private ReleaseCalendar() {
    }

    public static LocalDate today() {
        return LocalDate.now(VIETNAM);
    }

    public static boolean isPublic(String status) {
        return status == null || status.isBlank() || "released".equalsIgnoreCase(status)
                || "upcoming".equalsIgnoreCase(status) || "showing".equalsIgnoreCase(status);
    }

    public static String status(LocalDate releaseDate, String stored) {
        if (!isPublic(stored)) {
            return stored;
        }
        boolean upcoming = releaseDate == null
                ? "upcoming".equalsIgnoreCase(stored)
                : releaseDate.isAfter(today());
        return upcoming ? "upcoming" : "released";
    }
}
