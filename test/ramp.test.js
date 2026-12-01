"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");
const R = require("../src/ramp");

const ROOT = path.join(__dirname, "..");
const L = (o) => R.layout(Object.assign({ riseIn: 30 }, o));
const rule = (lr, id, profile, a) => R.checkRules(lr, profile, a).rules.find((r) => r.id === id);
const throwsCode = (fn, code) => assert.throws(fn, (e) => e instanceof R.RampError && e.code === code);

// ---- Slope (5)
test("slope: 1:12 on 30 in gives 360 in", () => {
  assert.equal(L({ slopeRun: 12 }).runs[0].lengthIn, 360);
});
test("slope: 1:16 on 30 in gives 480 in", () => {
  assert.equal(L({ slopeRun: 16 }).runs[0].lengthIn, 480);
});
test("slope: slopeRun 11 throws RAMP001", () => {
  throwsCode(() => L({ slopeRun: 11 }), "RAMP001");
  throwsCode(() => L({ slopeRun: 1 }), "RAMP001");
});
test("slope: fractional rise rounds half up to 0.125 in", () => {
  assert.equal(L({ riseIn: 29.9375 }).riseIn, 30); // 239.5 eighths -> 240
  assert.equal(L({ riseIn: 30.0625 }).riseIn, 30.125); // 240.5 eighths -> 241
  assert.equal(L({ riseIn: 12.06 }).riseIn, 12.0);
  assert.equal(L({ riseIn: 12.3 }).runs[0].lengthIn, 147.0); // 12.25 * 12
});
test("slope: rise 0, negative, or above 120 throws", () => {
  throwsCode(() => L({ riseIn: 0 }), "INPUT");
  throwsCode(() => L({ riseIn: -5 }), "INPUT");
  throwsCode(() => L({ riseIn: 120.5 }), "INPUT");
  throwsCode(() => L({ riseIn: "abc" }), "INPUT");
  assert.equal(L({ riseIn: 120 }).runs.length, 4);
});
test("slope: no input gives a run steeper than 1:12 (slopeRun 12 to 20)", () => {
  for (let s = 12; s <= 20; s += 0.5) {
    for (let rise = 0.125; rise <= 120; rise += 0.875) {
      const lr = L({ riseIn: rise, slopeRun: s });
      for (const r of lr.runs) {
        assert.ok(r.lengthIn >= r.riseIn * 12, `rise ${rise} slope ${s}`);
        assert.ok(r.lengthIn >= r.riseIn * s - 1e-9, `rise ${rise} slope ${s} vs chosen`);
        assert.equal(r.lengthIn * 8, Math.round(r.lengthIn * 8), "whole eighths");
      }
      assert.equal(rule(lr, "RAMP001").status, "PASS");
    }
  }
  throwsCode(() => L({ slopeRun: 21 }), "INPUT");
});

// ---- Runs (5)
test("runs: 30 in is one run", () => {
  assert.equal(L({ riseIn: 30 }).runs.length, 1);
});
test("runs: 30.5 in is two runs", () => {
  const lr = L({ riseIn: 30.5 });
  assert.equal(lr.runs.length, 2);
  assert.deepEqual(lr.runs.map((r) => r.riseIn), [15.25, 15.25]);
});
test("runs: 44 in gives two runs of 22 in, 264 in long", () => {
  const lr = L({ riseIn: 44 });
  assert.deepEqual(lr.runs.map((r) => [r.riseIn, r.lengthIn]), [[22, 264], [22, 264]]);
  assert.equal(lr.landings.filter((l) => l.kind === "intermediate").length, 1);
});
test("runs: 100 in gives 4 runs of 25 in", () => {
  const lr = L({ riseIn: 100, shape: "switchback" });
  assert.deepEqual(lr.runs.map((r) => r.riseIn), [25, 25, 25, 25]);
  assert.ok(lr.runs.every((r) => r.lengthIn === 300));
});
test("runs: run rises sum to the input and stay at 30 in or less", () => {
  for (const rise of [30.125, 61, 77.375, 89.875, 119.625]) {
    const lr = L({ riseIn: rise });
    const sum8 = lr.runs.reduce((t, r) => t + r.riseIn * 8, 0);
    assert.equal(sum8, rise * 8);
    assert.ok(lr.runs.every((r) => r.riseIn <= 30));
  }
});

// ---- Landings (5)
test("landings: ADA profile uses 60 in", () => {
  assert.ok(L({ profile: "ADA2010" }).landings.every((l) => l.lengthIn === 60));
});
test("landings: IRC profile uses 36 in", () => {
  assert.ok(L({ profile: "IRC" }).landings.every((l) => l.lengthIn === 36));
});
test("landings: count equals runs + 1", () => {
  for (const [rise, shape] of [[6, "straight"], [44, "straight"], [75, "switchback"], [100, "switchback"]]) {
    const lr = L({ riseIn: rise, shape });
    assert.equal(lr.landings.length, lr.runs.length + 1);
    assert.equal(lr.landings[0].kind, "bottom");
    assert.equal(lr.landings.at(-1).kind, "top");
  }
});
test("landings: switchback turn landing is landingLen x (2 * width + 4)", () => {
  const lr = L({ riseIn: 100, shape: "switchback", widthIn: 40 });
  const turns = lr.landings.filter((l) => l.kind === "turn");
  assert.equal(turns.length, 2);
  assert.ok(turns.every((t) => t.lengthIn === 60 && t.widthIn === 84));
  assert.deepEqual(lr.landings.map((l) => l.kind), ["bottom", "turn", "intermediate", "turn", "top"]);
  const odd = L({ riseIn: 75, shape: "switchback" });
  assert.deepEqual(odd.landings.map((l) => l.kind), ["bottom", "turn", "intermediate", "top"]);
});
test("landings: footprint sums", () => {
  assert.deepEqual(L({ riseIn: 30 }).footprint, { lengthIn: 480, widthIn: 43 });
  assert.deepEqual(L({ riseIn: 44 }).footprint, { lengthIn: 264 * 2 + 3 * 60, widthIn: 43 });
  assert.deepEqual(L({ riseIn: 44, profile: "IRC" }).footprint, { lengthIn: 264 * 2 + 3 * 36, widthIn: 43 });
  assert.deepEqual(L({ riseIn: 100, shape: "switchback" }).footprint, { lengthIn: 2 * 300 + 4 * 60, widthIn: 2 * 36 + 4 + 7 });
  assert.deepEqual(L({ riseIn: 44, shape: "switchback" }).footprint, { lengthIn: 264 + 2 * 60, widthIn: 83 });
});

// ---- Rules (7+)
test("rules: RAMP003 passes, and fails with short landings", () => {
  assert.equal(rule(L({}), "RAMP003").status, "PASS");
  assert.equal(rule(L({ landingLenIn: 48 }), "RAMP003").status, "FAIL");
  assert.equal(rule(L({ profile: "IRC" }), "RAMP003", "ADA2010").status, "FAIL"); // 36 in landings under ADA
});
test("rules: RAMP004 passes at 36 in and fails at 32 in (ADA)", () => {
  assert.equal(rule(L({ widthIn: 36 }), "RAMP004").status, "PASS");
  const s = JSON.parse(fs.readFileSync(path.join(ROOT, "sample/fail-width-32.json"), "utf8"));
  assert.equal(rule(R.layout(s), "RAMP004").status, "FAIL");
});
test("rules: RAMP005 passes at 36 in and fails at 40 in", () => {
  assert.equal(rule(L({}), "RAMP005", "ADA2010", { railHeightIn: 36 }).status, "PASS");
  const s = JSON.parse(fs.readFileSync(path.join(ROOT, "sample/fail-rail-40.json"), "utf8"));
  assert.equal(rule(R.layout(s), "RAMP005", "ADA2010", s.assumptions).status, "FAIL");
  assert.equal(rule(L({}), "RAMP005", "ADA2010", { railHeightIn: 33.5 }).status, "FAIL");
});
test("rules: RAMP006 passes with a 3.5 in curb and fails below 2 in", () => {
  assert.equal(rule(L({}), "RAMP006").status, "PASS");
  assert.equal(rule(L({}), "RAMP006", "ADA2010", { edgeCurbHeightIn: 1.5 }).status, "FAIL");
});
test("rules: RAMP007 is always a NOTE (cannot be checked)", () => {
  for (const p of ["ADA2010", "IRC"]) assert.equal(rule(L({}), "RAMP007", p).status, "NOTE");
});
test("rules: profile name shown, and each rule has a source and section", () => {
  for (const p of ["ADA2010", "IRC"]) {
    const res = R.checkRules(L({ profile: p }));
    assert.equal(res.profile, p);
    assert.match(res.profileName, p === "IRC" ? /International Residential Code/ : /2010 ADA Standards/);
    for (const r of res.rules) {
      assert.ok(r.source.length > 0 && r.section.length > 0, r.id);
      assert.match(r.status, /^(PASS|FAIL|NOTE)$/);
    }
  }
  assert.ok(R.checkRules(L({ profile: "IRC" })).rules.some((r) => r.section === "confirm with the code office"));
});
test("rules: handrail rule absent at rise 6 in, present above 6 in", () => {
  const ids6 = R.checkRules(L({ riseIn: 6 })).rules.map((r) => r.id);
  assert.ok(!ids6.includes("RAMP005"));
  assert.deepEqual(ids6, ["RAMP001", "RAMP002", "RAMP003", "RAMP004", "RAMP006", "RAMP007"]);
  assert.ok(R.checkRules(L({ riseIn: 6.125 })).rules.some((r) => r.id === "RAMP005"));
});
test("rules: no rule text says the ramp meets code or is safe", () => {
  const all = JSON.stringify(R.checkRules(L({}))) + JSON.stringify(R.checkRules(L({ profile: "IRC" })));
  assert.doesNotMatch(all, /meets code|is safe|compliant/i);
});

// ---- Takeoff (6)
const t30 = () => R.takeoff(L({ riseIn: 30 }), {});
test("takeoff: joist count is floor(width / spacing) + 1", () => {
  assert.ok(t30().segments.every((s) => s.joists === 3)); // floor(36 / 16) + 1
  const sw = R.takeoff(L({ riseIn: 44, shape: "switchback" }), {});
  assert.equal(sw.segments.find((s) => s.kind === "turn").joists, 5); // floor(76 / 16) + 1
  assert.equal(t30().totals.joists, 9);
});
test("takeoff: posts per side is floor(length / spacing) + 1", () => {
  const s = t30().segments;
  assert.equal(s.find((x) => x.kind === "run").postsPerSide, 8); // floor(360 / 48) + 1
  assert.equal(s.find((x) => x.kind === "bottom").postsPerSide, 2); // floor(60 / 48) + 1
  assert.equal(t30().totals.posts, 2 * (8 + 2 + 2));
  const run = s.find((x) => x.kind === "run");
  assert.equal(run.postLengthsIn[0], 36); // deck height 0 + rail 36
  assert.equal(run.postLengthsIn[7], 36 + 28); // 336 in along: 28 in high
});
test("takeoff: deck board count is ceil(length / (width + gap))", () => {
  const s = t30().segments;
  assert.equal(s.find((x) => x.kind === "run").deckBoards, 63); // ceil(360 / 5.75)
  assert.equal(s.find((x) => x.kind === "top").deckBoards, 11); // ceil(60 / 5.75)
  assert.equal(s.find((x) => x.kind === "run").deckBoardLengthIn, 36);
});
test("takeoff: waste applied to deck board and rail footage", () => {
  const t = t30();
  assert.equal(t.totals.deckBoardIn, (63 + 11 + 11) * 36);
  assert.equal(t.totals.deckBoardInWithWaste, 3366); // 3060 * 1.10
  assert.equal(t.totals.railIn, 720);
  assert.equal(t.totals.railInWithWaste, 792);
  const t0 = R.takeoff(L({}), { waste: 0 });
  assert.equal(t0.totals.railInWithWaste, 720);
});
test("takeoff: edge curb length matches each run and landing, both sides", () => {
  const t = t30();
  assert.ok(t.segments.every((s) => s.curbLengthIn === s.lengthIn && s.curbsPerSide === 1));
  assert.equal(t.totals.curbIn, 2 * (360 + 60 + 60));
});
test("takeoff: zero rise and bad assumptions rejected", () => {
  const lr = L({});
  throwsCode(() => R.takeoff(Object.assign({}, lr, { riseIn: 0 }), {}), "INPUT");
  throwsCode(() => R.takeoff(Object.assign({}, lr, { runs: [] }), {}), "INPUT");
  throwsCode(() => R.takeoff(lr, { joistSpacingIn: 0 }), "INPUT");
  throwsCode(() => R.takeoff(lr, { waste: -0.1 }), "INPUT");
});

// ---- Cut list (4)
test("cut list: stock by first-fit-decreasing", () => {
  const cl = R.cutList(L({ riseIn: 6 }), { stockLengthsIn: [96, 120, 144, 192] });
  // Curbs: 2 x 72 (run) + 4 x 60 (landings) -> FFD gives 72+72 (144), 60+60+60 (192 bar holds 180), 60 (96).
  const curbs = cl.stock.filter((s) => s.member === "edge curb");
  assert.deepEqual(curbs.map((s) => [s.stockLengthIn, s.cutsIn]), [[144, [72, 72]], [192, [60, 60, 60]], [96, [60]]]);
  for (const s of cl.stock) {
    assert.ok(s.usedIn <= s.stockLengthIn);
    assert.equal(s.offcutIn, s.stockLengthIn - s.usedIn);
  }
});
test("cut list: piece longer than longest stock is split and marked SPLICE", () => {
  const cl = R.cutList(L({ riseIn: 30 }), {});
  const j = cl.pieces.find((p) => p.member === "joist" && p.lengthIn === 360);
  assert.deepEqual(j.cutsIn, [180, 180]);
  assert.equal(j.splice, true);
  assert.equal(j.note, "SPLICE: joint design by builder");
  const short = cl.pieces.find((p) => p.lengthIn === 60);
  assert.equal(short.splice, false);
  const odd = R.cutList(L({ riseIn: 30 }), { stockLengthsIn: [96] }).pieces.find((p) => p.member === "handrail");
  assert.deepEqual(odd.cutsIn, [90, 90, 90, 90]);
});
test("cut list: piece count equals takeoff counts", () => {
  for (const [rise, shape] of [[6, "straight"], [30, "straight"], [44, "straight"], [100, "switchback"]]) {
    const lr = L({ riseIn: rise, shape });
    const t = R.takeoff(lr, {}).totals;
    const cl = R.cutList(lr, {});
    const by = (m) => cl.pieces.filter((p) => p.member === m).length;
    assert.equal(by("joist"), t.joists);
    assert.equal(by("post"), t.posts);
    assert.equal(by("deck board"), t.deckBoards);
    assert.equal(by("handrail"), t.rails);
    assert.equal(by("edge curb"), t.curbs);
    assert.equal(cl.totalPieces, t.joists + t.posts + t.deckBoards + t.rails + t.curbs);
    const placed = cl.stock.reduce((n, s) => n + s.cutsIn.length, 0);
    assert.equal(placed, cl.totalCuts);
  }
});
test("cut list: deterministic order", () => {
  const a = R.cutList(L({ riseIn: 100, shape: "switchback" }), {});
  const b = R.cutList(L({ riseIn: 100, shape: "switchback" }), {});
  assert.deepEqual(a, b);
  assert.deepEqual(a.pieces.slice(0, 3).map((p) => p.id), ["J1", "J2", "J3"]);
  assert.equal(a.pieces[0].from, "Bottom landing");
});

// ---- SVG and page (2)
test("svg: one element per run and a valid viewBox", () => {
  for (const rise of [6, 44, 100]) {
    const lr = L({ riseIn: rise, shape: "switchback" });
    const svg = R.sideViewSvg(lr);
    assert.equal((svg.match(/class="run"/g) || []).length, lr.runs.length);
    assert.equal((svg.match(/class="landing"/g) || []).length, lr.landings.length);
    const m = svg.match(/viewBox="([^"]+)"/);
    const v = m[1].split(" ").map(Number);
    assert.equal(v.length, 4);
    assert.ok(v.every(Number.isFinite) && v[2] > 0 && v[3] > 0);
  }
});
test("page: has id disclaimer with the module text, loads src/ramp.js, no external URLs", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.match(html, /id="disclaimer"/);
  assert.ok(html.includes(R.disclaimer()));
  assert.match(html, /<script src="src\/ramp\.js"><\/script>/);
  assert.doesNotMatch(html, /https?:\/\/|\/\/[a-z0-9-]+\.[a-z]/i);
  assert.match(html, /@media print[\s\S]*#disclaimer[^}]*display:block/);
  assert.match(html, /<option value="12">1:12<\/option><option value="16">1:16<\/option><option value="20">1:20<\/option><\/select>/);
  assert.match(html, /sizes are placeholders, not a design/i);
  assert.match(html, /esc\(r\.source\), esc\(r\.section\)/);
});

// ---- Disclaimer, samples, demo
test("disclaimer: covers planning aid, structure, builder, code office, permits, change", () => {
  const d = R.disclaimer();
  for (const w of ["planning aid", "not a structural design", "qualified builder", "code office", "footings", "permits", "change over time"]) {
    assert.ok(d.includes(w), w);
  }
});
test("samples: four inputs give the stated layouts, and the ramp-30 output file is current", () => {
  const s = (f) => R.layout(JSON.parse(fs.readFileSync(path.join(ROOT, "sample", f), "utf8")));
  assert.equal(s("ramp-6.json").runs.length, 1);
  assert.deepEqual(s("ramp-30.json").runs.map((r) => r.lengthIn), [360]);
  assert.deepEqual(s("ramp-44.json").runs.map((r) => r.lengthIn), [264, 264]);
  assert.deepEqual(s("ramp-100-switchback.json").runs.map((r) => r.riseIn), [25, 25, 25, 25]);
  const out = JSON.parse(fs.readFileSync(path.join(ROOT, "sample/ramp-30.output.json"), "utf8"));
  const lr = s("ramp-30.json");
  assert.deepEqual(out, JSON.parse(JSON.stringify({ layout: lr, rules: R.checkRules(lr) })));
});
test("demo: rise 30 prints real values and exits 0", () => {
  const out = execFileSync(process.execPath, ["demo.js", "--rise", "30"], { cwd: ROOT, encoding: "utf8" });
  assert.match(out, /^Ramp for 30 in rise, 36 in clear width, straight, profile ADA2010$/m);
  assert.match(out, /^Run 1: rise 30\.0 in, length 360 in \(30 ft 0 in\), slope 1:12$/m);
  assert.match(out, /Landings: bottom 60x36 in, top 60x36 in\s+Footprint: 480 x 43 in/);
  assert.match(out, /RAMP001 PASS/);
  assert.match(out, /RAMP007 NOTE/);
  assert.match(out, /Cut list: \d+ pieces {3}Stock: \d+ boards/);
  assert.ok(out.includes("This is a planning aid. A qualified builder and the local code office decide the design."));
  assert.doesNotMatch(out, /\d\.\d{4,}/); // no float noise like 359.99999
});
test("demo: exit 1 on a failed rule, exit 2 on bad input", () => {
  const run = (args) => spawnSync(process.execPath, ["demo.js", ...args], { cwd: ROOT, encoding: "utf8" });
  assert.equal(run(["--file", "sample/fail-width-32.json"]).status, 1);
  assert.equal(run(["--file", "sample/fail-rail-40.json"]).status, 1);
  assert.equal(run(["--rise", "130"]).status, 2);
  assert.equal(run(["--rise", "abc"]).status, 2);
  assert.equal(run(["--shape", "spiral"]).status, 2);
  assert.equal(run(["--bogus", "1"]).status, 2);
  assert.equal(run([]).status, 0);
});
test("ftIn: formats feet, inches, and eighths", () => {
  assert.equal(R.ftIn(360), "30 ft 0 in");
  assert.equal(R.ftIn(15.25), "1 ft 3 1/4 in");
  assert.equal(R.ftIn(183.125), "15 ft 3 1/8 in");
});
