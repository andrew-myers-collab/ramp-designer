// Ramp layout planner. Planning aid only, not a structural design.
// UMD: works with require() in Node and as window.Ramp in a browser.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Ramp = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // All lengths are kept as whole eighths of an inch (integers) to avoid float noise.
  const E = 8;
  const MAX_RISE_IN = 120;
  const MAX_RUN_RISE_IN = 30;

  class RampError extends Error {
    constructor(code, message) {
      super(code + ": " + message);
      this.name = "RampError";
      this.code = code;
    }
  }

  // Round half up to 0.125 in, returned in eighths.
  function toE(x) {
    return Math.floor(x * E + 0.5);
  }
  function inch(e) {
    return e / E;
  }
  function num(v, name, code) {
    const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
    if (typeof n !== "number" || !Number.isFinite(n)) {
      throw new RampError(code || "INPUT", name + " must be a number");
    }
    return n;
  }

  // Format inches as "30 ft 0 in" or "1 ft 3 1/4 in".
  function ftIn(inches) {
    const e = toE(inches);
    const ft = Math.floor(e / (12 * E));
    const rest = e - ft * 12 * E;
    const whole = Math.floor(rest / E);
    let frac = rest % E;
    let den = E;
    while (frac && frac % 2 === 0) {
      frac /= 2;
      den /= 2;
    }
    return ft + " ft " + whole + (frac ? " " + frac + "/" + den : "") + " in";
  }

  const SRC_ADA = "2010 ADA Standards";
  const SRC_IRC = "IRC 2024";
  const CONFIRM = "confirm with the code office";

  const PROFILES = {
    ADA2010: {
      id: "ADA2010",
      name: "2010 ADA Standards for Accessible Design (DOJ, effective March 15, 2012), section 405",
      source: SRC_ADA,
      landingLenIn: 60,
      landingMinWidthIn: null, // as wide as the widest run (405.7.2)
      turnMinIn: 60,
      note: "ADA does not cover a private home. The ADA values are used here as a common reference.",
    },
    IRC: {
      id: "IRC",
      name: "International Residential Code, 2024 edition, R311.8 Ramps (confirm the edition your town uses)",
      source: SRC_IRC,
      landingLenIn: 36,
      landingMinWidthIn: 36,
      turnMinIn: 36,
      note: "The IRC edition in force differs by town. Confirm the edition and values with the code office.",
    },
  };

  function profiles() {
    return JSON.parse(JSON.stringify(PROFILES));
  }

  function disclaimer() {
    return (
      "This is a planning aid. A qualified builder and the local code office decide the design. " +
      "It is not a structural design. A qualified builder or designer and the local building code office " +
      "decide dimensions, materials, footings, and permits. Codes differ by place and change over time."
    );
  }

  const DEFAULT_ASSUMPTIONS = {
    joistSpacingIn: 16,
    postSpacingIn: 48,
    joistNominal: "2x8",
    postNominal: "4x4",
    deckBoard: "5/4x6",
    deckBoardActualWidthIn: 5.5,
    deckGapIn: 0.25,
    railHeightIn: 36,
    railNominal: "2x4",
    curbNominal: "2x4",
    edgeCurbHeightIn: 3.5,
    stockLengthsIn: [96, 120, 144, 192],
    waste: 0.1,
  };

  function defaultAssumptions() {
    return JSON.parse(JSON.stringify(DEFAULT_ASSUMPTIONS));
  }

  function normAssumptions(a) {
    const m = Object.assign(defaultAssumptions(), a || {});
    for (const k of ["joistSpacingIn", "postSpacingIn", "deckBoardActualWidthIn", "railHeightIn", "edgeCurbHeightIn"]) {
      m[k] = num(m[k], k);
      if (m[k] <= 0) throw new RampError("INPUT", k + " must be above 0");
    }
    m.deckGapIn = num(m.deckGapIn, "deckGapIn");
    if (m.deckGapIn < 0) throw new RampError("INPUT", "deckGapIn must be 0 or more");
    m.waste = num(m.waste, "waste");
    if (m.waste < 0 || m.waste > 1) throw new RampError("INPUT", "waste must be 0 to 1");
    let s = m.stockLengthsIn;
    if (typeof s === "string") s = s.split(/[ ,;]+/).filter(Boolean);
    if (!Array.isArray(s) || s.length === 0) throw new RampError("INPUT", "stockLengthsIn must be a list");
    s = s.map((v) => num(v, "stockLengthsIn"));
    if (s.some((v) => v <= 0)) throw new RampError("INPUT", "stock lengths must be above 0");
    m.stockLengthsIn = Array.from(new Set(s.map((v) => inch(toE(v))))).sort((x, y) => x - y);
    return m;
  }

  // ---- layout ---------------------------------------------------------------

  function layout(input) {
    if (!input || typeof input !== "object") throw new RampError("INPUT", "input must be an object");
    const riseRaw = num(input.riseIn, "riseIn");
    if (riseRaw <= 0) throw new RampError("INPUT", "riseIn must be above 0");
    if (riseRaw > MAX_RISE_IN) throw new RampError("INPUT", "riseIn above 120 in is out of scope");
    const slopeRun = input.slopeRun === undefined ? 12 : num(input.slopeRun, "slopeRun", "RAMP001");
    if (slopeRun < 12) throw new RampError("RAMP001", "slope steeper than 1:12 is not offered");
    if (slopeRun > 20) throw new RampError("INPUT", "slopeRun above 20 is not offered");
    const widthRaw = input.widthIn === undefined ? 36 : num(input.widthIn, "widthIn");
    if (widthRaw < 12 || widthRaw > 120) throw new RampError("INPUT", "widthIn must be 12 to 120");
    const shape = input.shape === undefined ? "straight" : input.shape;
    if (shape !== "straight" && shape !== "switchback") throw new RampError("INPUT", "shape must be straight or switchback");
    const profileId = input.profile === undefined ? "ADA2010" : input.profile;
    const prof = PROFILES[profileId];
    if (!prof) throw new RampError("INPUT", "profile must be ADA2010 or IRC");
    const railOffsetRaw = input.railOffsetIn === undefined ? 3.5 : num(input.railOffsetIn, "railOffsetIn");
    if (railOffsetRaw < 0) throw new RampError("INPUT", "railOffsetIn must be 0 or more");
    const landRaw = input.landingLenIn === undefined ? prof.landingLenIn : num(input.landingLenIn, "landingLenIn");
    if (landRaw <= 0) throw new RampError("INPUT", "landingLenIn must be above 0");

    const riseE = toE(riseRaw);
    const widthE = toE(widthRaw);
    const landE = toE(landRaw);
    const railOffE = toE(railOffsetRaw);
    const n = Math.ceil(riseE / (MAX_RUN_RISE_IN * E));

    // Split the rise into n parts in whole eighths; the parts sum to the rise exactly.
    const base = Math.floor(riseE / n);
    const extra = riseE - base * n;
    const runs = [];
    for (let i = 0; i < n; i++) {
      const rE = base + (i < extra ? 1 : 0);
      // Round the length up so the slope is never steeper than 1:slopeRun.
      const lE = Math.ceil(rE * slopeRun - 1e-9);
      runs.push({ index: i + 1, riseIn: inch(rE), lengthIn: inch(lE), widthIn: inch(widthE) });
    }

    const sw = shape === "switchback" && n > 1;
    const turnWidthE = 2 * widthE + 4 * E;
    const landings = [{ kind: "bottom", lengthIn: inch(landE), widthIn: inch(widthE) }];
    const path = [{ type: "landing", ref: 0, startHeightIn: 0, endHeightIn: 0, lengthIn: inch(landE) }];
    let h = 0;
    runs.forEach((r, i) => {
      const rE = toE(r.riseIn);
      path.push({ type: "run", ref: i, startHeightIn: inch(h), endHeightIn: inch(h + rE), lengthIn: r.lengthIn });
      h += rE;
      let kind = "intermediate";
      let w = widthE;
      if (i === n - 1) kind = "top";
      else if (sw && i % 2 === 0) {
        kind = "turn";
        w = turnWidthE;
      }
      landings.push({ kind, lengthIn: inch(landE), widthIn: inch(w) });
      path.push({ type: "landing", ref: landings.length - 1, startHeightIn: inch(h), endHeightIn: inch(h), lengthIn: inch(landE) });
    });

    const R = toE(runs[0].lengthIn); // first run is the longest (it takes any extra eighth)
    const outsideE = widthE + 2 * railOffE;
    let fpLenE;
    let fpWidE;
    if (!sw) {
      fpLenE = runs.reduce((s, r) => s + toE(r.lengthIn), 0) + (n + 1) * landE;
      fpWidE = outsideE;
    } else {
      // Two rows side by side. See README "Switchback layout" for the row plan.
      fpLenE = n === 2 ? R + 2 * landE : n === 3 ? 2 * R + 3 * landE : 2 * R + 4 * landE;
      fpWidE = turnWidthE + 2 * railOffE;
    }

    const notes = [
      "Check door landing and threshold with the builder (ADA 404 is not coded here).",
      "Keep the deck level across the ramp: cross slope not steeper than 1:48 (ADA 405.3). The tool cannot check it.",
      prof.note,
    ];
    if (shape === "switchback" && n === 1) notes.push("One run only: the switchback layout is the same as straight.");

    return {
      input: {
        riseIn: riseRaw,
        widthIn: widthRaw,
        slopeRun,
        shape,
        profile: profileId,
        railOffsetIn: railOffsetRaw,
        landingLenIn: landRaw,
      },
      profile: profileId,
      profileName: prof.name,
      shape,
      slopeRun,
      riseIn: inch(riseE),
      widthIn: inch(widthE),
      outsideWidthIn: inch(outsideE),
      railOffsetIn: inch(railOffE),
      runs,
      landings,
      footprint: { lengthIn: inch(fpLenE), widthIn: inch(fpWidE) },
      path,
      notes,
    };
  }

  // ---- rules ----------------------------------------------------------------

  function rule(id, title, source, section, status, detail) {
    return { id, title, source, section, status, detail };
  }

  function checkRules(lr, profile, assumptions) {
    const pid = profile || lr.profile || "ADA2010";
    const prof = PROFILES[pid];
    if (!prof) throw new RampError("INPUT", "profile must be ADA2010 or IRC");
    const a = normAssumptions(assumptions);
    const ada = pid === "ADA2010";
    const out = [];

    // RAMP001 slope: run length >= rise * 12 for every run.
    const steep = lr.runs.filter((r) => toE(r.lengthIn) < toE(r.riseIn) * 12);
    out.push(
      rule("RAMP001", "Slope not steeper than 1:12", prof.source, ada ? "405.2" : "R311.8.1",
        steep.length ? "FAIL" : "PASS",
        steep.length ? "Run " + steep.map((r) => r.index).join(", ") + " is steeper than 1:12" : "All runs 1:" + lr.slopeRun)
    );

    // RAMP002 rise per run (ADA value also used under IRC as a planning limit).
    const high = lr.runs.filter((r) => toE(r.riseIn) > MAX_RUN_RISE_IN * E);
    out.push(
      rule("RAMP002", "Rise per run 30 in max", SRC_ADA, "405.6", high.length ? "FAIL" : "PASS",
        "Rise split into " + lr.runs.length + " run(s) of " + lr.runs.map((r) => r.riseIn).join(", ") + " in" +
          (ada ? "" : "; ADA value used as a planning limit, " + CONFIRM))
    );

    // RAMP003 landings.
    const widest = Math.max(...lr.runs.map((r) => toE(r.widthIn)));
    const bad = [];
    for (const l of lr.landings) {
      const len = toE(l.lengthIn);
      const wid = toE(l.widthIn);
      if (ada) {
        const minLen = (l.kind === "turn" ? prof.turnMinIn : prof.landingLenIn) * E;
        const minWid = l.kind === "turn" ? prof.turnMinIn * E : widest;
        if (len < minLen || wid < minWid) bad.push(l.kind + " " + l.lengthIn + "x" + l.widthIn);
      } else if (len < prof.landingLenIn * E || wid < prof.landingMinWidthIn * E) {
        bad.push(l.kind + " " + l.lengthIn + "x" + l.widthIn);
      }
    }
    const landNeed = ada
      ? "60 in long, as wide as the widest run; 60x60 in at a turn"
      : "36x36 in minimum";
    out.push(
      rule("RAMP003", "Landings top, bottom, and between runs", prof.source, ada ? "405.7" : "R311.8.2",
        bad.length ? "FAIL" : "PASS",
        (bad.length ? "Too small: " + bad.join("; ") + ". " : "") + "Needs " + landNeed)
    );

    // RAMP004 clear width.
    if (ada) {
      out.push(
        rule("RAMP004", "Clear width 36 in min between handrails", SRC_ADA, "405.5",
          toE(lr.widthIn) < 36 * E ? "FAIL" : "PASS", "Clear width " + lr.widthIn + " in")
      );
    } else {
      out.push(
        rule("RAMP004", "Clear width", SRC_IRC, CONFIRM, "NOTE",
          "No IRC ramp width value is coded here; " + CONFIRM + ". ADA 405.5 reference is 36 in; entered " + lr.widthIn + " in")
      );
    }

    // RAMP005 handrails: only when a run rises more than 6 in.
    if (lr.runs.some((r) => toE(r.riseIn) > 6 * E)) {
      const okH = a.railHeightIn >= 34 && a.railHeightIn <= 38;
      if (ada) {
        out.push(
          rule("RAMP005", "Handrails both sides, top 34 to 38 in", SRC_ADA, "405.8, 505.4", okH ? "PASS" : "FAIL",
            "Rail height " + a.railHeightIn + " in")
        );
      } else {
        out.push(
          rule("RAMP005", "Handrails", SRC_IRC, "R311.8.3", "NOTE",
            "Ask the code office. Rail height " + a.railHeightIn + " in" + (okH ? "" : " is outside the ADA 34 to 38 in reference"))
        );
      }
    }

    // RAMP006 edge protection.
    if (ada) {
      out.push(
        rule("RAMP006", "Edge protection 2 in curb min at open edges", SRC_ADA, "405.9",
          a.edgeCurbHeightIn >= 2 ? "PASS" : "FAIL", "Edge curb " + a.edgeCurbHeightIn + " in high on both sides")
      );
    } else {
      out.push(
        rule("RAMP006", "Edge protection", SRC_IRC, CONFIRM, "NOTE",
          "No IRC value is coded here; " + CONFIRM + ". Takeoff adds a " + a.edgeCurbHeightIn + " in edge curb")
      );
    }

    // RAMP007 cross slope: cannot check.
    out.push(
      rule("RAMP007", "Cross slope 1:48 max", SRC_ADA, "405.3", "NOTE",
        "Builder keeps the deck level across. The tool cannot check it.")
    );

    return { profile: pid, profileName: prof.name, rules: out, allPass: out.every((r) => r.status !== "FAIL") };
  }

  // ---- takeoff --------------------------------------------------------------

  function segments(lr) {
    if (!lr || !Array.isArray(lr.runs) || lr.runs.length === 0 || !(lr.riseIn > 0)) {
      throw new RampError("INPUT", "layout has no rise; make a layout first");
    }
    const segs = [];
    for (const p of lr.path) {
      if (p.type === "run") {
        const r = lr.runs[p.ref];
        segs.push({ name: "Run " + r.index, kind: "run", lengthIn: r.lengthIn, widthIn: r.widthIn, startHeightIn: p.startHeightIn, endHeightIn: p.endHeightIn });
      } else {
        const l = lr.landings[p.ref];
        segs.push({ name: l.kind[0].toUpperCase() + l.kind.slice(1) + " landing", kind: l.kind, lengthIn: l.lengthIn, widthIn: l.widthIn, startHeightIn: p.startHeightIn, endHeightIn: p.endHeightIn });
      }
    }
    // Number repeated landing names.
    const seen = {};
    for (const s of segs) {
      if (s.kind === "intermediate" || s.kind === "turn") {
        seen[s.kind] = (seen[s.kind] || 0) + 1;
        s.name += " " + seen[s.kind];
      }
    }
    return segs;
  }

  function withWaste(e, waste) {
    const permil = Math.round(waste * 1000);
    return Math.ceil((e * (1000 + permil)) / 1000);
  }

  function takeoff(lr, assumptions) {
    const a = normAssumptions(assumptions);
    const segs = segments(lr);
    const pitchE = toE(a.deckBoardActualWidthIn) + toE(a.deckGapIn);
    const joistSpE = toE(a.joistSpacingIn);
    const postSpE = toE(a.postSpacingIn);
    const railE = toE(a.railHeightIn);
    const rows = segs.map((s) => {
      const lenE = toE(s.lengthIn);
      const widE = toE(s.widthIn);
      const postsPerSide = Math.floor(lenE / postSpE) + 1;
      const h0 = toE(s.startHeightIn);
      const dh = toE(s.endHeightIn) - h0;
      const postLengthsIn = [];
      for (let k = 0; k < postsPerSide; k++) {
        const hE = h0 + Math.ceil((dh * k * postSpE) / lenE);
        postLengthsIn.push(inch(hE + railE));
      }
      return {
        name: s.name,
        kind: s.kind,
        lengthIn: s.lengthIn,
        widthIn: s.widthIn,
        joists: Math.floor(widE / joistSpE) + 1,
        joistLengthIn: s.lengthIn,
        postsPerSide,
        postLengthsIn, // deck height at the post plus rail height; footing depth is extra
        deckBoards: Math.ceil(lenE / pitchE),
        deckBoardLengthIn: s.widthIn,
        railsPerSide: s.kind === "run" ? 1 : 0,
        railLengthIn: s.kind === "run" ? s.lengthIn : 0,
        curbsPerSide: 1,
        curbLengthIn: s.lengthIn,
      };
    });
    const sumE = (f) => rows.reduce((t, r) => t + f(r), 0);
    const deckE = sumE((r) => r.deckBoards * toE(r.deckBoardLengthIn));
    const railLinE = sumE((r) => 2 * r.railsPerSide * toE(r.railLengthIn));
    const curbE = sumE((r) => 2 * toE(r.curbLengthIn));
    const joistE = sumE((r) => r.joists * toE(r.joistLengthIn));
    const postE = sumE((r) => 2 * r.postLengthsIn.reduce((t, v) => t + toE(v), 0));
    const totals = {
      joists: sumE((r) => r.joists),
      posts: sumE((r) => 2 * r.postsPerSide),
      deckBoards: sumE((r) => r.deckBoards),
      rails: sumE((r) => 2 * r.railsPerSide),
      curbs: sumE((r) => 2 * r.curbsPerSide),
      deckBoardIn: inch(deckE),
      deckBoardInWithWaste: inch(withWaste(deckE, a.waste)),
      railIn: inch(railLinE),
      railInWithWaste: inch(withWaste(railLinE, a.waste)),
      curbIn: inch(curbE),
    };
    const materials = [
      { member: "joist", nominal: a.joistNominal, count: totals.joists, linearIn: inch(joistE), linearInWithWaste: inch(joistE) },
      { member: "post", nominal: a.postNominal, count: totals.posts, linearIn: inch(postE), linearInWithWaste: inch(postE) },
      { member: "deck board", nominal: a.deckBoard, count: totals.deckBoards, linearIn: totals.deckBoardIn, linearInWithWaste: totals.deckBoardInWithWaste },
      { member: "handrail", nominal: a.railNominal, count: totals.rails, linearIn: totals.railIn, linearInWithWaste: totals.railInWithWaste },
      { member: "edge curb", nominal: a.curbNominal, count: totals.curbs, linearIn: totals.curbIn, linearInWithWaste: totals.curbIn },
    ];
    return { segments: rows, totals, materials, assumptions: a, note: "Sizes are placeholders, not a design." };
  }

  // ---- cut list -------------------------------------------------------------

  function cutList(lr, assumptions) {
    const t = takeoff(lr, assumptions);
    const a = t.assumptions;
    const stockE = a.stockLengthsIn.map(toE);
    const maxE = stockE[stockE.length - 1];
    const pieces = [];
    const prefix = { joist: "J", post: "P", "deck board": "D", handrail: "H", "edge curb": "C" };
    const counter = {};
    function add(member, nominal, from, lenIn) {
      counter[member] = (counter[member] || 0) + 1;
      const lenE = toE(lenIn);
      let cuts = [lenE];
      let splice = false;
      if (lenE > maxE) {
        const k = Math.ceil(lenE / maxE);
        const part = Math.ceil(lenE / k);
        cuts = new Array(k).fill(part);
        splice = true;
      }
      pieces.push({
        id: prefix[member] + counter[member],
        member,
        nominal,
        from,
        lengthIn: inch(lenE),
        cutsIn: cuts.map(inch),
        splice,
        note: splice ? "SPLICE: joint design by builder" : "",
      });
    }
    for (const s of t.segments) {
      for (let i = 0; i < s.joists; i++) add("joist", a.joistNominal, s.name, s.joistLengthIn);
      for (const side of [0, 1]) for (const p of s.postLengthsIn) add("post", a.postNominal, s.name + (side ? " R" : " L"), p);
      for (let i = 0; i < s.deckBoards; i++) add("deck board", a.deckBoard, s.name, s.deckBoardLengthIn);
      for (let i = 0; i < 2 * s.railsPerSide; i++) add("handrail", a.railNominal, s.name, s.railLengthIn);
      for (let i = 0; i < 2 * s.curbsPerSide; i++) add("edge curb", a.curbNominal, s.name, s.curbLengthIn);
    }

    // First-fit-decreasing per member and nominal size. Saw kerf is not counted.
    const groups = {};
    pieces.forEach((p, order) => {
      const key = p.member + "|" + p.nominal;
      (groups[key] = groups[key] || []).push(...p.cutsIn.map((c) => ({ e: toE(c), id: p.id, order })));
    });
    const stock = [];
    for (const key of Object.keys(groups)) {
      const [member, nominal] = key.split("|");
      const cuts = groups[key].sort((x, y) => y.e - x.e || x.order - y.order);
      const bars = [];
      for (const c of cuts) {
        let bar = bars.find((b) => maxE - b.used >= c.e);
        if (!bar) {
          bar = { used: 0, cuts: [] };
          bars.push(bar);
        }
        bar.used += c.e;
        bar.cuts.push(c);
      }
      for (const b of bars) {
        const len = stockE.find((s) => s >= b.used);
        stock.push({
          member,
          nominal,
          stockLengthIn: inch(len),
          cutsIn: b.cuts.map((c) => inch(c.e)),
          pieceIds: b.cuts.map((c) => c.id),
          usedIn: inch(b.used),
          offcutIn: inch(len - b.used),
        });
      }
    }
    const summary = {};
    for (const s of stock) {
      const k = s.member + "|" + s.nominal + "|" + s.stockLengthIn;
      summary[k] = summary[k] || { member: s.member, nominal: s.nominal, stockLengthIn: s.stockLengthIn, count: 0 };
      summary[k].count++;
    }
    return {
      pieces,
      stock,
      stockSummary: Object.values(summary),
      totalPieces: pieces.length,
      totalCuts: pieces.reduce((t2, p) => t2 + p.cutsIn.length, 0),
      totalStock: stock.length,
      note: "Sizes are placeholders, not a design. Saw kerf is not counted.",
    };
  }

  // ---- side view SVG --------------------------------------------------------

  function sideViewSvg(lr) {
    const VX = 4; // vertical exaggeration so the slope is easy to see
    const pad = 20;
    const totalLen = lr.path.reduce((t, p) => t + p.lengthIn, 0);
    const maxH = lr.riseIn * VX;
    const w = Math.ceil(totalLen + 2 * pad);
    const h = Math.ceil(maxH + 2 * pad + 20);
    const y = (hIn) => +(h - pad - hIn * VX).toFixed(3);
    let x = pad;
    const parts = [];
    for (const p of lr.path) {
      const x2 = x + p.lengthIn;
      const cls = p.type === "run" ? "run" : "landing";
      const label = p.type === "run" ? "Run " + lr.runs[p.ref].index + ": " + lr.runs[p.ref].lengthIn + " in" : lr.landings[p.ref].kind + " landing " + p.lengthIn + " in";
      parts.push(
        '<line class="' + cls + '" x1="' + x + '" y1="' + y(p.startHeightIn) + '" x2="' + x2 + '" y2="' + y(p.endHeightIn) +
          '" stroke="currentColor" stroke-width="' + (p.type === "run" ? 3 : 5) + '"><title>' + label + "</title></line>"
      );
      x = x2;
    }
    const ground = '<line class="ground" x1="0" y1="' + y(0) + '" x2="' + w + '" y2="' + y(0) + '" stroke="currentColor" stroke-dasharray="4 4" stroke-width="1"/>';
    const note = '<text x="' + pad + '" y="' + (pad - 4) + '" font-size="12" fill="currentColor">Side view, path unfolded. Vertical scale x' + VX + ".</text>";
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Ramp side view">' +
      note + ground + parts.join("") + "</svg>"
    );
  }

  return {
    RampError,
    layout,
    checkRules,
    takeoff,
    cutList,
    sideViewSvg,
    profiles,
    disclaimer,
    defaultAssumptions,
    ftIn,
  };
});
