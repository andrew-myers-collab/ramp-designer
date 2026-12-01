// CLI demo. Exit 0 when no rule fails, 1 when a rule fails, 2 on bad input.
// Usage: node demo.js [--rise IN] [--shape straight|switchback] [--file sample/x.json]
"use strict";
const fs = require("fs");
const Ramp = require("./src/ramp");

function parseArgs(argv) {
  const opt = {};
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    const v = argv[i + 1];
    if (!["--rise", "--shape", "--file"].includes(k) || v === undefined) {
      throw new Ramp.RampError("INPUT", "usage: node demo.js [--rise IN] [--shape straight|switchback] [--file PATH]");
    }
    opt[k.slice(2)] = v;
  }
  return opt;
}

function num(x) {
  return Number.isInteger(x) ? x.toFixed(1) : String(x);
}

function main(argv) {
  let input = { riseIn: 30, widthIn: 36, slopeRun: 12, shape: "straight", profile: "ADA2010" };
  let assumptions = {};
  const opt = parseArgs(argv);
  if (opt.file) {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(opt.file, "utf8"));
    } catch (e) {
      throw new Ramp.RampError("INPUT", "cannot read " + opt.file);
    }
    assumptions = data.assumptions || {};
    delete data.assumptions;
    input = Object.assign(input, data);
  }
  if (opt.rise !== undefined) input.riseIn = opt.rise.trim() === "" ? NaN : Number(opt.rise);
  if (opt.shape !== undefined) input.shape = opt.shape;

  const lr = Ramp.layout(input);
  const rules = Ramp.checkRules(lr, lr.profile, assumptions);
  const cl = Ramp.cutList(lr, assumptions);

  const out = [];
  out.push("Ramp for " + lr.riseIn + " in rise, " + lr.widthIn + " in clear width, " + lr.shape + ", profile " + lr.profile);
  for (const r of lr.runs) {
    out.push("Run " + r.index + ": rise " + num(r.riseIn) + " in, length " + r.lengthIn + " in (" + Ramp.ftIn(r.lengthIn) + "), slope 1:" + lr.slopeRun);
  }
  const lands = lr.landings.map((l) => l.kind + " " + l.lengthIn + "x" + l.widthIn + " in");
  const bottomTop = lands.filter((s) => s.startsWith("bottom") || s.startsWith("top"));
  const between = lands.filter((s) => !s.startsWith("bottom") && !s.startsWith("top"));
  out.push("Landings: " + [bottomTop[0]].concat(between, bottomTop[1]).join(", ") + "      Footprint: " + lr.footprint.lengthIn + " x " + lr.footprint.widthIn + " in");
  for (const r of rules.rules) {
    out.push(r.id + " " + r.status.padEnd(4) + "  " + r.title + " (" + r.source + " " + r.section + "). " + r.detail);
  }
  out.push("Note: " + lr.notes[0]);
  out.push("Cut list: " + cl.totalPieces + " pieces   Stock: " + cl.totalStock + " boards");
  out.push(Ramp.disclaimer());
  console.log(out.join("\n"));
  return rules.allPass ? 0 : 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  console.error("Error: " + e.message);
  console.error(Ramp.disclaimer());
  process.exitCode = 2;
}
