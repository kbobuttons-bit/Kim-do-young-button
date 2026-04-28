(function () {
  const config = window.HITTER_CONFIG;

  if (!config || config.mode !== "hitter") {
    throw new Error("HITTER_CONFIG is missing or mode is not 'hitter'.");
  }

  const stats = normalizeStats(config.battingStats);
  const palette = config.teamColors || {};
  const visual = config.playerVisual || {};
  const sounds = createSoundPlayers(config.sounds || {});
  const results = buildWeightedResults(stats);
  const clickStoreKey = `hitter-clicks:${config.teamName}:${config.playerName}`;

  const elements = {
    gameCard: document.getElementById("gameCard"),
    fxLayer: document.getElementById("fxLayer"),
    frameRunner: document.getElementById("frameRunner"),
    scoreboardBrand: document.querySelector(".scoreboard__brand"),
    playerName: document.getElementById("playerName"),
    teamName: document.getElementById("teamName"),
    jerseyNumber: document.getElementById("jerseyNumber"),
    heroNumber: document.getElementById("heroNumber"),
    heroPhoto: document.getElementById("heroPhoto"),
    heroPanel: document.querySelector(".hero-panel"),
    heroEyebrow: document.getElementById("heroEyebrow"),
    statusLine: document.getElementById("statusLine"),
    resultDisplay: document.getElementById("resultDisplay"),
    resultTag: document.getElementById("resultTag"),
    resultTitle: document.getElementById("resultTitle"),
    resultText: document.getElementById("resultText"),
    swingButton: document.getElementById("swingButton"),
    swingButtonLabel: document.getElementById("swingButtonLabel"),
    swingButtonSub: document.getElementById("swingButtonSub"),
    statAvg: document.getElementById("statAvg"),
    statHr: document.getElementById("statHr"),
    statOps: document.getElementById("statOps"),
    statSteal: document.getElementById("statSteal"),
    totalClicks: document.getElementById("totalClicks"),
    todayClicks: document.getElementById("todayClicks"),
    ballLights: document.getElementById("ballLights"),
    strikeLights: document.getElementById("strikeLights"),
    outLights: document.getElementById("outLights")
  };

  applyTheme(palette);
  populatePlayerInfo();
  renderClickCounts(readClickCounts());
  createCountLights();

  elements.swingButton.addEventListener("click", handleSwing);

  function handleSwing() {
    const result = rollResult(results);
    const counts = registerClick();

    elements.swingButton.classList.add("is-pressed");
    window.setTimeout(() => {
      elements.swingButton.classList.remove("is-pressed");
    }, 120);

    updateCountboard(result.key);
    renderClickCounts(counts);
    playSwingSounds(result);
    renderResult(result);
  }

  function populatePlayerInfo() {
    elements.playerName.textContent = config.playerName;
    elements.teamName.textContent = config.teamName;
    elements.jerseyNumber.textContent = formatJerseyNumber(config.jerseyNumber);
    elements.heroNumber.textContent = formatJerseyNumber(config.jerseyNumber);
    elements.heroEyebrow.textContent = config.heroText?.eyebrow || "BOTTOM 9TH";
    elements.swingButtonLabel.textContent = config.buttonText?.main || "SWING";
    elements.swingButtonSub.textContent = config.buttonText?.sub || "TAP TO HIT";
    elements.statAvg.textContent = formatAverage(stats.avg);
    elements.statHr.textContent = String(Math.round(stats.homerun));
    elements.statOps.textContent = stats.ops.toFixed(3);
    elements.statSteal.textContent = String(Math.round(stats.steal));

    elements.statusLine.textContent = config.heroText?.prompt || "한 방으로 승부를 뒤집어보세요.";

    if (visual.image) {
      elements.heroPhoto.classList.add("has-image");
      elements.heroPhoto.style.backgroundImage = `url("${visual.image}")`;
    } else {
      elements.heroPhoto.classList.remove("has-image");
      elements.heroPhoto.style.backgroundImage = "none";
    }
  }

  function createCountLights() {
    renderLights(elements.ballLights, 4, "#34c759");
    renderLights(elements.strikeLights, 3, "#ffd60a");
    renderLights(elements.outLights, 3, "#ff4f5e");
  }

  function updateCountboard(resultKey) {
    const states = {
      miss: { balls: 0, strikes: 2, outs: 1 },
      foul: { balls: 1, strikes: 2, outs: 0 },
      single: { balls: 0, strikes: 0, outs: 0 },
      double: { balls: 0, strikes: 0, outs: 0 },
      homerun: { balls: 0, strikes: 0, outs: 0 },
      walkoff: { balls: 4, strikes: 0, outs: 0 }
    };

    const selected = states[resultKey] || states.single;
    toggleLights(elements.ballLights, selected.balls);
    toggleLights(elements.strikeLights, selected.strikes);
    toggleLights(elements.outLights, selected.outs);
  }

  function renderResult(result) {
    elements.resultDisplay.classList.remove("is-flash");
    elements.resultDisplay.classList.toggle("is-big-play", result.key === "homerun" || result.key === "walkoff");
    elements.heroPanel.classList.toggle("is-celebrating", result.key === "homerun" || result.key === "walkoff");
    void elements.resultDisplay.offsetWidth;
    elements.resultDisplay.classList.add("is-flash");

    elements.resultTag.textContent = result.tag;
    elements.resultTag.style.background = result.color;
    elements.resultTitle.textContent = result.title;
    elements.resultText.textContent = pickResultText(result.key);

    triggerEffect(result);
    triggerFrameRunner(result);
    triggerStadiumLights(result);
  }

  function normalizeStats(rawStats = {}) {
    return {
      avg: clamp(rawStats.avg ?? 0.27, 0.18, 0.38),
      homerun: clamp(rawStats.homerun ?? 15, 0, 60),
      ops: clamp(rawStats.ops ?? 0.75, 0.55, 1.2),
      steal: clamp(rawStats.steal ?? 5, 0, 50),
      strikeoutRate: clamp(rawStats.strikeoutRate ?? 0.2, 0.08, 0.38),
      walkRate: clamp(rawStats.walkRate ?? 0.08, 0, 0.22)
    };
  }

  function buildWeightedResults(playerStats) {
    const avgNorm = scale(playerStats.avg, 0.18, 0.38);
    const hrNorm = scale(playerStats.homerun, 0, 60);
    const opsNorm = scale(playerStats.ops, 0.55, 1.2);
    const stealNorm = scale(playerStats.steal, 0, 50);
    const strikeoutNorm = scale(playerStats.strikeoutRate, 0.08, 0.38);
    const walkNorm = scale(playerStats.walkRate, 0, 0.22);

    let missWeight = 26 + strikeoutNorm * 26 - avgNorm * 10 - opsNorm * 6;
    let foulWeight = 16 + strikeoutNorm * 8 + (1 - avgNorm) * 6;
    let singleWeight = 24 + avgNorm * 18 + opsNorm * 4 - hrNorm * 4;
    let doubleWeight = 10 + opsNorm * 10 + stealNorm * 4 + avgNorm * 5;
    let homerunWeight = 6 + hrNorm * 17 + opsNorm * 8;
    let walkoffWeight = 2 + hrNorm * 4 + walkNorm * 8 + opsNorm * 4;

    if (walkNorm > 0.55) {
      missWeight -= 1.5;
      walkoffWeight += 1.5;
      foulWeight += 1;
    }

    const rawWeights = [
      {
        key: "miss",
        title: "SWING MISS",
        tag: "OUT",
        color: "#ff4f5e",
        weight: missWeight
      },
      {
        key: "foul",
        title: "FOUL BALL",
        tag: "STAY ALIVE",
        color: "#f8c537",
        weight: foulWeight
      },
      {
        key: "single",
        title: "SINGLE HIT",
        tag: "ON BASE",
        color: "#67e08a",
        weight: singleWeight
      },
      {
        key: "double",
        title: "DOUBLE",
        tag: "EXTRA BASE",
        color: "#55c8ff",
        weight: doubleWeight
      },
      {
        key: "homerun",
        title: "HOME RUN",
        tag: "BOOM",
        color: "#ff9f1c",
        weight: homerunWeight
      },
      {
        key: "walkoff",
        title: "WALK-OFF",
        tag: "CLUTCH",
        color: "#ff5fd2",
        weight: walkoffWeight
      }
    ];

    return rawWeights.map((item) => ({
      ...item,
      weight: Math.max(1, Number(item.weight.toFixed(2)))
    }));
  }

  function rollResult(weightedResults) {
    const total = weightedResults.reduce((sum, item) => sum + item.weight, 0);
    let point = Math.random() * total;

    for (const item of weightedResults) {
      point -= item.weight;

      if (point <= 0) {
        return item;
      }
    }

    return weightedResults[weightedResults.length - 1];
  }

  function renderLights(container, count, color) {
    for (let index = 0; index < count; index += 1) {
      const light = document.createElement("span");
      light.className = "countboard__light";
      light.dataset.color = color;
      light.style.color = color;
      container.appendChild(light);
    }
  }

  function toggleLights(container, activeCount) {
    [...container.children].forEach((light, index) => {
      light.classList.toggle("is-on", index < activeCount);
      light.style.background = index < activeCount ? light.dataset.color : "rgba(255, 255, 255, 0.14)";
    });
  }

  function applyTheme(teamColors) {
    const root = document.documentElement;

    if (teamColors.primary) {
      root.style.setProperty("--bg-top", teamColors.primary);
      root.style.setProperty("--panel-strong", mixWithBlack(teamColors.primary, 0.3));
      root.style.setProperty("--bg-top-soft", mixWithWhite(teamColors.primary, 0.22));
    }

    if (teamColors.secondary) {
      root.style.setProperty("--accent", teamColors.secondary);
      root.style.setProperty("--accent-soft", mixWithWhite(teamColors.secondary, 0.32));
    }

    if (teamColors.accent) {
      root.style.setProperty("--accent-strong", teamColors.accent);
    }

    elements.gameCard?.style.setProperty(
      "background",
      "linear-gradient(180deg, rgba(255, 255, 255, 0.05), transparent 24%), var(--panel)"
    );
  }

  function mixWithBlack(hex, ratio) {
    const sanitized = hex.replace("#", "");
    const size = sanitized.length === 3 ? 1 : 2;
    const values = sanitized.length === 3
      ? sanitized.split("").map((value) => parseInt(value + value, 16))
      : [0, 1, 2].map((index) => parseInt(sanitized.slice(index * size, index * size + size), 16));

    const mixed = values.map((value) => Math.round(value * (1 - ratio)));
    return `rgb(${mixed.join(", ")})`;
  }

  function mixWithWhite(hex, ratio) {
    const sanitized = hex.replace("#", "");
    const size = sanitized.length === 3 ? 1 : 2;
    const values = sanitized.length === 3
      ? sanitized.split("").map((value) => parseInt(value + value, 16))
      : [0, 1, 2].map((index) => parseInt(sanitized.slice(index * size, index * size + size), 16));

    const mixed = values.map((value) => Math.round(value + (255 - value) * ratio));
    return `rgb(${mixed.join(", ")})`;
  }

  function formatAverage(value) {
    return value.toFixed(3).replace(/^0/, "");
  }

  function formatJerseyNumber(value) {
    return String(value ?? "00").padStart(2, "0");
  }

  function getTodayStamp() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const date = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${date}`;
  }

  function readClickCounts() {
    const today = getTodayStamp();

    try {
      const saved = JSON.parse(window.localStorage.getItem(clickStoreKey) || "{}");
      return {
        total: Number(saved.total) || 0,
        today: saved.date === today ? Number(saved.today) || 0 : 0,
        date: today
      };
    } catch {
      return {
        total: 0,
        today: 0,
        date: today
      };
    }
  }

  function registerClick() {
    const counts = readClickCounts();
    const next = {
      total: counts.total + 1,
      today: counts.today + 1,
      date: counts.date
    };

    window.localStorage.setItem(clickStoreKey, JSON.stringify(next));
    return next;
  }

  function renderClickCounts(counts) {
    elements.totalClicks.textContent = formatCount(counts.total);
    elements.todayClicks.textContent = formatCount(counts.today);
  }

  function formatCount(value) {
    return new Intl.NumberFormat("ko-KR").format(value);
  }

  function pickResultText(resultKey) {
    const configured = config.resultTexts?.[resultKey];

    if (Array.isArray(configured) && configured.length > 0) {
      return interpolateResultText(configured[Math.floor(Math.random() * configured.length)]);
    }

    if (typeof configured === "string") {
      return interpolateResultText(configured);
    }

    return "";
  }

  function interpolateResultText(text) {
    return text
      .replaceAll("{playerName}", config.playerName || "")
      .replaceAll("{teamName}", config.teamName || "");
  }

  function createSoundPlayers(soundConfig) {
    const batHit = soundConfig.batHit ? new Audio(soundConfig.batHit) : null;
    const cheering = soundConfig.cheering ? new Audio(soundConfig.cheering) : null;
    const cheeringStartTime = Number(soundConfig.cheeringStartTime) || 0;

    if (batHit) {
      batHit.preload = "auto";
    }

    if (cheering) {
      cheering.preload = "auto";
    }

    return { batHit, cheering, cheeringStartTime };
  }

  function playSwingSounds(result) {
    const positiveResults = new Set(["single", "double", "homerun", "walkoff"]);
    const shouldCheer = positiveResults.has(result.key);
    const batHit = sounds.batHit;
    const cheering = sounds.cheering;
    const cheeringStartTime = sounds.cheeringStartTime;
    const batHitVolumes = {
      miss: 0.68,
      foul: 0.72,
      single: 0.78,
      double: 0.84,
      homerun: 1,
      walkoff: 0.92
    };
    const cheeringVolumes = {
      single: 0.52,
      double: 0.64,
      homerun: 0.8,
      walkoff: 1
    };
    const batHitVolume = batHitVolumes[result.key] ?? 0.8;
    const cheeringVolume = cheeringVolumes[result.key] ?? 0.72;

    if (cheering) {
      cheering.pause();
      cheering.currentTime = 0;
      cheering.volume = cheeringVolume;
    }

    if (!batHit) {
      if (shouldCheer && cheering) {
        cheering.currentTime = cheeringStartTime;
        void cheering.play().catch(() => {});
      }
      return;
    }

    batHit.pause();
    batHit.currentTime = 0;
    batHit.onended = null;
    batHit.volume = batHitVolume;

    if (shouldCheer && cheering) {
      batHit.onended = () => {
        cheering.currentTime = cheeringStartTime;
        cheering.volume = cheeringVolume;
        void cheering.play().catch(() => {});
      };
    }

    void batHit.play().catch(() => {
      if (shouldCheer && cheering) {
        cheering.currentTime = cheeringStartTime;
        cheering.volume = cheeringVolume;
        void cheering.play().catch(() => {});
      }
    });
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function scale(value, min, max) {
    return (clamp(value, min, max) - min) / (max - min);
  }

  function triggerEffect(result) {
    const presets = {
      miss: null,
      foul: { rings: 0, bursts: 0, confetti: 0, colors: ["#f8c537"] },
      single: { rings: 1, bursts: 12, confetti: 6, colors: ["#67e08a", "#8cf0a8", "#d7ffe4"] },
      double: { rings: 1, bursts: 18, confetti: 12, colors: ["#55c8ff", "#8eddff", "#f8c537"] },
      homerun: { rings: 2, bursts: 34, confetti: 22, colors: ["#ff9f1c", "#ffd60a", "#fff4b8", "#ff5b2e"] },
      walkoff: { rings: 3, bursts: 54, confetti: 40, colors: ["#ff5fd2", "#ffd60a", "#55c8ff", "#ffffff", "#ff9f1c"] }
    };

    const preset = presets[result.key];
    if (!preset) {
      return;
    }

    clearEffects();

    for (let index = 0; index < preset.rings; index += 1) {
      const ring = document.createElement("span");
      ring.className = "fx-ring";
      ring.style.setProperty("--fx-color", pick(preset.colors, index));
      ring.style.setProperty("--start-x", `${50 + (index - (preset.rings - 1) / 2) * 6}%`);
      ring.style.setProperty("--start-y", `${56 - index * 4}%`);
      ring.style.setProperty("--dur", `${760 + index * 120}ms`);
      mountFx(ring, 900 + index * 120);
    }

    for (let index = 0; index < preset.bursts; index += 1) {
      const particle = document.createElement("span");
      particle.className = "fx-burst";
      particle.style.setProperty("--fx-color", randomFrom(preset.colors));
      particle.style.setProperty("--start-x", `${randomBetween(20, 80)}%`);
      particle.style.setProperty("--start-y", `${randomBetween(36, 68)}%`);
      particle.style.setProperty("--move-x", `${randomBetween(-170, 170)}px`);
      particle.style.setProperty("--move-y", `${randomBetween(-220, 70)}px`);
      particle.style.setProperty("--scale", `${randomBetween(0.8, 2.6)}`);
      particle.style.setProperty("--dur", `${randomBetween(650, 1200)}ms`);
      mountFx(particle, 1250);
    }

    for (let index = 0; index < preset.confetti; index += 1) {
      const confetti = document.createElement("span");
      confetti.className = "fx-confetti";
      confetti.style.setProperty("--fx-color", randomFrom(preset.colors));
      confetti.style.setProperty("--start-x", `${randomBetween(2, 96)}%`);
      confetti.style.setProperty("--start-y", `${randomBetween(-8, 20)}%`);
      confetti.style.setProperty("--move-x", `${randomBetween(-70, 70)}px`);
      confetti.style.setProperty("--move-y", `${randomBetween(260, 420)}px`);
      confetti.style.setProperty("--rot", `${randomBetween(-120, 120)}deg`);
      confetti.style.setProperty("--dur", `${randomBetween(1200, 1900)}ms`);
      mountFx(confetti, 2000);
    }
  }

  function mountFx(node, ttl) {
    elements.fxLayer.appendChild(node);
    window.setTimeout(() => {
      node.remove();
    }, ttl);
  }

  function clearEffects() {
    elements.fxLayer.replaceChildren();
  }

  function triggerFrameRunner(result) {
    const runnerMap = {
      homerun: { color: "#ff9f1c", duration: 900 },
      walkoff: { color: "#ff5fd2", duration: 1200 }
    };

    const runner = runnerMap[result.key];
    elements.frameRunner.classList.remove("is-running");

    if (!runner) {
      return;
    }

    elements.frameRunner.style.setProperty("--runner-color", runner.color);
    elements.frameRunner.style.setProperty("--runner-duration", `${runner.duration}ms`);
    void elements.frameRunner.offsetWidth;
    elements.frameRunner.classList.add("is-running");

    window.setTimeout(() => {
      elements.frameRunner.classList.remove("is-running");
    }, runner.duration + 120);
  }

  function triggerStadiumLights(result) {
    const lightingMap = {
      homerun: {
        flashes: 2,
        duration: 320,
        opacity: 0.34,
        brightness: 1.06,
        glow: "rgba(255, 176, 58, 0.26)",
        glowSoft: "rgba(255, 176, 58, 0.16)"
      },
      walkoff: {
        flashes: 3,
        duration: 360,
        opacity: 0.5,
        brightness: 1.11,
        glow: "rgba(255, 96, 210, 0.34)",
        glowSoft: "rgba(255, 214, 10, 0.2)"
      }
    };

    const lighting = lightingMap[result.key];
    elements.gameCard.classList.remove("is-stadium-light");
    elements.heroPanel.classList.remove("is-stadium-light");
    elements.scoreboardBrand.classList.remove("is-stadium-light");

    if (!lighting) {
      return;
    }

    elements.gameCard.style.setProperty("--stadium-duration", `${lighting.duration}ms`);
    elements.gameCard.style.setProperty("--stadium-flashes", String(lighting.flashes));
    elements.gameCard.style.setProperty("--stadium-opacity", String(lighting.opacity));
    elements.gameCard.style.setProperty("--stadium-brightness", String(lighting.brightness));
    elements.gameCard.style.setProperty("--stadium-glow", lighting.glow);
    elements.gameCard.style.setProperty("--stadium-glow-soft", lighting.glowSoft);

    void elements.gameCard.offsetWidth;
    elements.gameCard.classList.add("is-stadium-light");
    elements.heroPanel.classList.add("is-stadium-light");
    elements.scoreboardBrand.classList.add("is-stadium-light");

    const totalDuration = lighting.duration * lighting.flashes + 120;
    window.setTimeout(() => {
      elements.gameCard.classList.remove("is-stadium-light");
      elements.heroPanel.classList.remove("is-stadium-light");
      elements.scoreboardBrand.classList.remove("is-stadium-light");
    }, totalDuration);
  }

  function randomBetween(min, max) {
    return Math.random() * (max - min) + min;
  }

  function randomFrom(values) {
    return values[Math.floor(Math.random() * values.length)];
  }

  function pick(values, index) {
    return values[index % values.length];
  }
})();
