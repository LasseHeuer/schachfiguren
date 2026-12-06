(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.LfsMaiaRating = api;
})(typeof globalThis === "object" ? globalThis : this, function () {
  "use strict";

  const MIN_RATING = 600;
  const MAX_RATING = 2600;
  const BOT_OFFSET = 80;
  const HISTORY_LIMIT = 150;

  function clampRating(value) {
    const rating = Number(value);
    if (!Number.isFinite(rating)) return 1500;
    return Math.round(Math.min(MAX_RATING, Math.max(MIN_RATING, rating)));
  }

  function botRatingFor(playerRating) {
    return clampRating(clampRating(playerRating) - BOT_OFFSET);
  }

  function createProfile(playerRating) {
    const rating = clampRating(playerRating ?? 1500);
    return {
      playerRating: rating,
      botRating: botRatingFor(rating),
      games: 0,
      history: [{ game: 0, playerRating: rating, botRating: botRatingFor(rating), event: "start" }],
      results: [],
    };
  }

  function normalizeProfile(value, fallbackRating = 1500) {
    if (!value || typeof value !== "object") return createProfile(fallbackRating);
    const playerRating = clampRating(value.playerRating ?? fallbackRating);
    const history = Array.isArray(value.history)
      ? value.history
          .filter((point) => point && Number.isFinite(Number(point.playerRating)))
          .slice(-HISTORY_LIMIT)
          .map((point) => ({
            game: Math.max(0, Math.trunc(Number(point.game) || 0)),
            playerRating: clampRating(point.playerRating),
            botRating: clampRating(point.botRating ?? botRatingFor(point.playerRating)),
            event: typeof point.event === "string" ? point.event : "game",
          }))
      : [];
    if (!history.length) {
      history.push({ game: 0, playerRating, botRating: botRatingFor(playerRating), event: "start" });
    }

    return {
      playerRating,
      botRating: botRatingFor(playerRating),
      games: Math.max(0, Math.trunc(Number(value.games) || 0)),
      history,
      results: Array.isArray(value.results) ? value.results.slice(-HISTORY_LIMIT) : [],
    };
  }

  function createState(playerRating) {
    const rating = clampRating(playerRating ?? 1500);
    return {
      version: 2,
      profiles: {
        standard: createProfile(rating),
        chess960: createProfile(rating),
      },
    };
  }

  function normalizeState(value) {
    if (!value || typeof value !== "object") return createState();
    if (value.version === 2 && value.profiles) {
      const standard = normalizeProfile(value.profiles.standard);
      return {
        version: 2,
        profiles: {
          standard,
          chess960: normalizeProfile(value.profiles.chess960, standard.playerRating),
        },
      };
    }
    const standard = normalizeProfile(value);
    return {
      version: 2,
      profiles: {
        standard,
        chess960: normalizeProfile(value.chess960, standard.playerRating),
      },
    };
  }

  function profileForVariant(value, variant = "standard") {
    const state = normalizeState(value);
    return state.profiles[variant === "chess960" ? "chess960" : "standard"];
  }

  function setPlayerRating(value, nextRating, variant = "standard") {
    const state = normalizeState(value);
    const profile = state.profiles[variant === "chess960" ? "chess960" : "standard"];
    profile.playerRating = clampRating(nextRating);
    profile.botRating = botRatingFor(profile.playerRating);
    profile.history.push({
      game: profile.games,
      playerRating: profile.playerRating,
      botRating: profile.botRating,
      event: "adjusted",
    });
    profile.history = profile.history.slice(-HISTORY_LIMIT);
    return state;
  }

  function recordResult(value, result, variant = "standard", botEstimate) {
    const state = normalizeState(value);
    const profile = state.profiles[variant === "chess960" ? "chess960" : "standard"];
    const score = result === "win" ? 1 : result === "loss" ? 0 : result === "draw" ? 0.5 : null;
    if (score === null) throw new TypeError("Result must be win, draw, or loss");

    const botRating = clampRating(botEstimate ?? profile.botRating);
    const expected = 1 / (1 + 10 ** ((botRating - profile.playerRating) / 400));
    const kFactor = profile.games < 10 ? 40 : profile.games < 30 ? 28 : 20;
    profile.playerRating = clampRating(profile.playerRating + kFactor * (score - expected));
    profile.botRating = botRatingFor(profile.playerRating);
    profile.games += 1;
    profile.results.push({ game: profile.games, result, variant });
    profile.history.push({
      game: profile.games,
      playerRating: profile.playerRating,
      botRating: botEstimate == null ? profile.botRating : botRating,
      event: result,
    });
    profile.results = profile.results.slice(-HISTORY_LIMIT);
    profile.history = profile.history.slice(-HISTORY_LIMIT);
    return state;
  }

  return { MIN_RATING, MAX_RATING, BOT_OFFSET, clampRating, botRatingFor, createState, normalizeState, profileForVariant, setPlayerRating, recordResult };
});
