(function () {
  const CUSTOM_DECK = [
    [["R1", "R2", "R3"], ["Y1", "Y2", "Y3"], ["B1", "B2", "B3"]],
    [["R1", "Y1", "B1"], ["R2", "Y2", "B2"], ["R3", "Y3", "B3"]],
    [["B3", "R2", "R3"], ["Y1", "R1", "Y3"], ["B1", "B2", "Y2"]]
  ];

  const COLORS = ["R", "Y", "B"];
  const NUMS = ["1", "2", "3"];
  const deckHistory = [];
  const seenLayouts = new Set();
  let currentIndex = -1;

  // ==========================================
  // 1. RENDERING & SCALING
  // ==========================================
  function buildPuzzleHTML(pegs, isFlipped) {
    let html = '<div class="puzzle' + (isFlipped ? ' flipped' : '') + '">';
    for (let p = 0; p < 3; p++) {
      html += '<div class="peg">';
      const blocks = pegs[p] || [];
      for (let b = 0; b < blocks.length; b++) {
        html += '<div class="block ' + blocks[b][0] + '">' + blocks[b][1] + '</div>';
      }
      html += '</div>';
    }
    return html + '</div>';
  }

  function renderCard(card) {
    document.getElementById("card-container").innerHTML =
      buildPuzzleHTML(card.pegs, true) +
      '<div class="divider"></div>' +
      buildPuzzleHTML(card.pegs, false) +
      '<span class="card-num">' + card.number + '</span>';

    const badge = document.getElementById("move-badge");
    if (!card.moves) {
      badge.textContent = card.label || "Start";
    } else {
      badge.textContent = (card.label ? card.label + " · " : "") + card.moves + "m";
    }
  }

  function fitCardToScreen() {
    const stage = document.getElementById("stage");
    const card = document.getElementById("card-container");
    const scale = Math.min(
      (stage.clientWidth * 0.92) / card.offsetWidth,
      (stage.clientHeight * 0.94) / card.offsetHeight
    );
    card.style.transform = "scale(" + scale + ")";
  }


  // ==========================================
  // 2. HELPERS & COLOR-FIRST VISUAL SCORING
  // ==========================================
  function clonePegs(pegs) {
    return [pegs[0].slice(), pegs[1].slice(), pegs[2].slice()];
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function getPermutations(arr) {
    if (arr.length <= 1) return [arr.slice()];
    const result = [];
    for (let i = 0; i < arr.length; i++) {
      const rest = arr.slice(0, i).concat(arr.slice(i + 1));
      const subPerms = getPermutations(rest);
      for (let j = 0; j < subPerms.length; j++) {
        result.push([arr[i]].concat(subPerms[j]));
      }
    }
    return result;
  }

  // Color-dominant neatness score (numbers only score if all 3 in a row/col match)
  function colorNeatnessScore(pegs) {
    let score = 0;
    for (let p = 0; p < 3; p++) {
      const c0 = pegs[p][0][0], c1 = pegs[p][1][0], c2 = pegs[p][2][0];
      if (c0 === c1 && c1 === c2) score += 5;       // Full color column
      else if (c0 === c1 || c1 === c2) score += 2;  // Adjacent color pair on peg
    }
    for (let r = 0; r < 3; r++) {
      if (pegs[0][r][0] === pegs[1][r][0] && pegs[1][r][0] === pegs[2][r][0]) score += 4; // Full color row
    }
    return score;
  }

  function fullVisualScore(pegs) {
    let score = colorNeatnessScore(pegs);
    for (let p = 0; p < 3; p++) {
      if (pegs[p][0][1] === pegs[p][1][1] && pegs[p][1][1] === pegs[p][2][1]) score += 4; // All-same-number column
    }
    for (let r = 0; r < 3; r++) {
      if (pegs[0][r][1] === pegs[1][r][1] && pegs[1][r][1] === pegs[2][r][1]) score += 4; // All-same-number row
    }
    return score;
  }

  // ==========================================
  // 3. EXACT BIDIRECTIONAL BFS SOLVER
  // ==========================================
  function encode4Pegs(pegs3) {
    return pegs3[0].join("") + "|" + pegs3[1].join("") + "|" + pegs3[2].join("") + "|";
  }

  function exactMoves(startPegs3, targetPegs3) {
    const startKey = encode4Pegs(startPegs3), targetKey = encode4Pegs(targetPegs3);
    if (startKey === targetKey) return 0;

    let front = new Set([startKey]), back = new Set([targetKey]);
    let visitedFront = new Set([startKey]), visitedBack = new Set([targetKey]);
    let steps = 0;

    while (front.size > 0 && back.size > 0) {
      steps++;
      if (front.size > back.size) {
        let t = front; front = back; back = t;
        t = visitedFront; visitedFront = visitedBack; visitedBack = t;
      }
      const nextFront = new Set();
      for (const stateStr of front) {
        const pegs = stateStr.split("|").map(function (s) { return s.match(/.{1,2}/g) || []; });
        for (let from = 0; from < 4; from++) {
          if (pegs[from].length === 0) continue;
          const block = pegs[from][pegs[from].length - 1];
          for (let to = 0; to < 4; to++) {
            if (from === to || pegs[to].length >= 3) continue;
            pegs[from].pop(); pegs[to].push(block);
            const nextKey = pegs[0].join("") + "|" + pegs[1].join("") + "|" + pegs[2].join("") + "|" + pegs[3].join("");
            if (back.has(nextKey)) return steps;
            if (!visitedFront.has(nextKey)) { visitedFront.add(nextKey); nextFront.add(nextKey); }
            pegs[to].pop(); pegs[from].push(block);
          }
        }
      }
      front = nextFront;
    }
    return -1;
  }

  // ==========================================
  // 4. EASY TIER (Smart Tidy Top + Drills 1-3)
  // ==========================================
  function genEasy(prev) {
    const currentColorScore = colorNeatnessScore(prev);

    // Only trigger Tidy Top when colors are currently messy (score < 7), ~65% of the time
    if (currentColorScore < 7 && Math.random() < 0.65) {
      const topSix = [prev[0][1], prev[0][2], prev[1][1], prev[1][2], prev[2][1], prev[2][2]];
      const perms = shuffle(getPermutations(topSix));
      let best = null, bestScore = currentColorScore;

      for (let i = 0; i < perms.length; i++) {
        const p = perms[i];
        const cand = [
          [prev[0][0], p[0], p[1]],
          [prev[1][0], p[2], p[3]],
          [prev[2][0], p[4], p[5]]
        ];
        if (seenLayouts.has(encode4Pegs(cand))) continue;
        const neat = colorNeatnessScore(cand);
        // Must noticeably improve color order over the current messy state
        if (neat <= bestScore) continue;
        const moves = exactMoves(prev, cand);
        if (moves >= 5 && moves <= 10) {
          bestScore = neat;
          best = { pegs: cand, label: "Tidy Top" };
          if (neat >= 12) break;
        }
      }
      if (best) return best;
    }

    // Standard Drills (Patterns 1, 2, or 3)
    const choice = Math.floor(Math.random() * 3);
    const next = clonePegs(prev);

    if (choice === 0) {
      const dir = Math.random() < 0.5 ? 1 : 2;
      next[0][2] = prev[(0 + dir) % 3][2];
      next[1][2] = prev[(1 + dir) % 3][2];
      next[2][2] = prev[(2 + dir) % 3][2];
      return { pegs: next, label: "Top Walk" };
    } else if (choice === 1) {
      const col = Math.floor(Math.random() * 3);
      next[col] = Math.random() < 0.5
        ? [prev[col][2], prev[col][1], prev[col][0]]
        : [prev[col][1], prev[col][2], prev[col][0]];
      return { pegs: next, label: "Col Shift" };
    } else {
      if (Math.random() < 0.5) {
        const dir = Math.random() < 0.5 ? 1 : 2;
        next[0][1] = prev[(0 + dir) % 3][1];
        next[1][1] = prev[(1 + dir) % 3][1];
        next[2][1] = prev[(2 + dir) % 3][1];
      } else {
        const pair = shuffle([0, 1, 2]);
        next[pair[0]][1] = prev[pair[1]][1];
        next[pair[1]][1] = prev[pair[0]][1];
      }
      return { pegs: next, label: "Mid Walk" };
    }
  }

  // ==========================================
  // 5. MEDIUM TIER (Includes Uniform Number Goals)
  // ==========================================
  function genMedium(prev) {
    const mode = Math.floor(Math.random() * 6);
    const next = clonePegs(prev);

    if (mode === 0) {
      for (let p = 0; p < 3; p++) {
        next[p][1] = prev[p][2];
        next[p][2] = prev[p][1];
      }
      return { pegs: next, label: "Row Swap" };
    } else if (mode === 1) {
      const cols = shuffle([0, 1, 2]);
      next[cols[0]] = prev[cols[1]].slice();
      next[cols[1]] = prev[cols[0]].slice();
      return { pegs: next, label: "Col Swap" };
    } else if (mode === 2) {
      const topSix = shuffle([prev[0][1], prev[0][2], prev[1][1], prev[1][2], prev[2][1], prev[2][2]]);
      return {
        pegs: [[prev[0][0], topSix[0], topSix[1]], [prev[1][0], topSix[2], topSix[3]], [prev[2][0], topSix[4], topSix[5]]],
        label: "Top Mix"
      };
    } else if (mode === 3) {
      if (Math.random() < 0.5) {
        const dir = Math.random() < 0.5 ? 1 : 2;
        next[0][0] = prev[(0 + dir) % 3][0];
        next[1][0] = prev[(1 + dir) % 3][0];
        next[2][0] = prev[(2 + dir) % 3][0];
      } else {
        const cols = shuffle([0, 1, 2]);
        next[cols[0]][0] = prev[cols[1]][0];
        next[cols[1]][0] = prev[cols[0]][0];
      }
      return { pegs: next, label: "Base Walk" };
    } else if (mode === 4) {
      const cols = shuffle([0, 1, 2]);
      for (let i = 0; i < 2; i++) {
        const c = cols[i];
        next[c] = Math.random() < 0.5 ? [prev[c][2], prev[c][1], prev[c][0]] : [prev[c][1], prev[c][2], prev[c][0]];
      }
      return { pegs: next, label: "2-Col Walk" };
    } else {
      // M6: Visually satisfying goals (Color columns/rows OR All-Same-Number rows/columns)
      const c = shuffle(COLORS), n = shuffle(NUMS);
      const style = Math.floor(Math.random() * 4);
      const pegs = [[], [], []];
      for (let p = 0; p < 3; p++) {
        for (let r = 0; r < 3; r++) {
          if (style === 0) pegs[p].push(c[p] + n[r]);             // Color columns
          else if (style === 1) pegs[p].push(c[r] + n[p]);        // Color rows
          else if (style === 2) pegs[p].push(c[(p + r) % 3] + n[r]); // Uniform Number Rows (all 1s, 2s, 3s)
          else pegs[p].push(c[(p + r) % 3] + n[p]);                  // Uniform Number Columns (all 1s, 2s, 3s)
        }
      }
      const tag = style >= 2 ? "Num Pattern" : "Col Pattern";
      return { pegs: pegs, label: tag };
    }
  }

  // ==========================================
  // 6. CHAOTIC, RESET & DEAL CONTROLLER
  // ==========================================
  function genChaotic() {
    const all = [];
    for (let c = 0; c < 3; c++) {
      for (let n = 0; n < 3; n++) all.push(COLORS[c] + NUMS[n]);
    }
    const s = shuffle(all);
    return { pegs: [[s[0], s[1], s[2]], [s[3], s[4], s[5]], [s[6], s[7], s[8]]], label: "Chaotic" };
  }

  function getActiveTier(cardNum) {
    const selected = document.getElementById("tier-select").value;
    if (selected !== "progressive") return selected;
    const pos = ((cardNum - 1) % 24) + 1;
    return pos <= 8 ? "easy" : pos <= 16 ? "medium" : "chaotic";
  }

  function resetToStart() {
    deckHistory.length = 0;
    seenLayouts.clear();
    currentIndex = -1;
    const select = document.getElementById("tier-select");
    if (select.value === "reset") select.value = "easy";
    dealNextCard();
  }

  const fsBtn = document.getElementById("fs-btn");
  if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) {
    fsBtn.style.display = "none";
  } else {
    fsBtn.addEventListener("click", function () {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        const el = document.documentElement;
        if (el.requestFullscreen) el.requestFullscreen();
        else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      } else {
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      }
    });
  }

  window.addEventListener("resize", fitCardToScreen);
  window.addEventListener("fullscreenchange", fitCardToScreen);
  dealNextCard();
  fitCardToScreen();
  }


  function dealNextCard() {
    if (currentIndex < deckHistory.length - 1) {
      renderCard(deckHistory[++currentIndex]);
      return;
    }

    const nextNum = deckHistory.length + 1;
    const tier = getActiveTier(nextNum);
    const prevPegs = currentIndex >= 0 ? deckHistory[currentIndex].pegs : null;

    if (tier === "custom") {
      const idx = (nextNum - 1) % CUSTOM_DECK.length;
      const pegs = clonePegs(CUSTOM_DECK[idx]);
      const moves = prevPegs ? exactMoves(prevPegs, pegs) : 0;
      const card = { number: nextNum, pegs: pegs, moves: moves, label: "Preset" };
      deckHistory.push(card);
      currentIndex = deckHistory.length - 1;
      renderCard(card);
      return;
    }

    if (!prevPegs) {
      const startPegs = [["R1", "R2", "R3"], ["Y1", "Y2", "Y3"], ["B1", "B2", "B3"]];
      seenLayouts.add(encode4Pegs(startPegs));
      const card = { number: 1, pegs: startPegs, moves: 0, label: "Start" };
      deckHistory.push(card);
      currentIndex = 0;
      renderCard(card);
      return;
    }

    let chosen = null, chosenMoves = 0;

    for (let attempt = 0; attempt < 30; attempt++) {
      const cand = tier === "easy" ? genEasy(prevPegs) : tier === "medium" ? genMedium(prevPegs) : genChaotic();
      const key = encode4Pegs(cand.pegs);
      if (seenLayouts.has(key)) continue;

      const moves = exactMoves(prevPegs, cand.pegs);
      if (tier === "chaotic" && moves < 11) continue;
      if (moves >= 3) {
        chosen = cand;
        chosenMoves = moves;
        break;
      }
    }

    if (!chosen) {
      seenLayouts.clear();
      chosen = genChaotic();
      chosenMoves = exactMoves(prevPegs, chosen.pegs);
    }

    seenLayouts.add(encode4Pegs(chosen.pegs));
    const newCard = { number: nextNum, pegs: chosen.pegs, moves: chosenMoves, label: chosen.label };
    deckHistory.push(newCard);
    currentIndex = deckHistory.length - 1;
    renderCard(newCard);
  }

  function dealPrevCard() {
    if (currentIndex > 0) renderCard(deckHistory[--currentIndex]);
  }

  document.getElementById("next-btn").addEventListener("click", dealNextCard);
  document.getElementById("prev-btn").addEventListener("click", dealPrevCard);
  document.getElementById("card-container").addEventListener("click", dealNextCard);
  document.getElementById("tier-select").addEventListener("change", function () {
    if (this.value === "reset") {
      resetToStart();
      return;
    }
    seenLayouts.clear();
    if (currentIndex === deckHistory.length - 1) dealNextCard();
  });

  window.addEventListener("keydown", function (e) {
    if (e.code === "Space" || e.code === "ArrowRight") { e.preventDefault(); dealNextCard(); }
    else if (e.code === "ArrowLeft") { e.preventDefault(); dealPrevCard(); }
  });

  window.addEventListener("resize", fitCardToScreen);
  dealNextCard();
  fitCardToScreen();
})();
