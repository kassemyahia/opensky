// The first run of the published app on a throwaway machine: choose the private AI, download it, use it.
const { spawn } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const exe = process.env.EXE, name = process.env.NAME || "plain"; let failed = 0;
const say = (ok, what, more = "") => { if (!ok) failed++; console.log((ok ? "PASS " : "FAIL ") + what, more); };
async function page(match, tries = 80) {
  for (let i = 0; i < tries; i++) { await wait(500);
    const p = await fetch("http://127.0.0.1:9333/json").then((r) => r.json()).then((l) => l.find((p) => p.url.includes(match))).catch(() => null);
    if (!p) continue;
    const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));
    let id = 0; return (expression) => new Promise((resolve) => { const mine = ++id; const f = (e) => { const m = JSON.parse(e.data); if (m.id !== mine) return; ws.removeEventListener("message", f); resolve(m.result?.result?.value ?? m.result?.exceptionDetails?.exception?.description); }; ws.addEventListener("message", f); ws.send(JSON.stringify({ id: mine, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } })); });
  }
  throw Error("No page " + match);
}
(async () => {
  const data = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "osky-")), name); fs.mkdirSync(data);
  let errors = ""; const app = spawn(exe, ["--user-data-dir=" + data, "--remote-debugging-port=9333"], { stdio: ["ignore", "pipe", "pipe"], cwd: path.dirname(exe), env: { ...process.env, ELECTRON_ENABLE_LOGGING: "1" } });
  for (const s of [app.stdout, app.stderr]) s.on("data", (d) => (errors += d));
  const setup = await page("setup.html"); await wait(3000);
  const text = () => setup("view.innerText.replace(/\\n+/g,' | ').slice(0,600)");
  console.log("FIRST", await text(), "| memory", Math.round(os.totalmem() / 2 ** 30));
  await setup('go("ai");1'); await wait(800); console.log("AI", await text());
  const clicked = await setup('(()=>{const b=[...view.querySelectorAll("button,[role=radio],label")].find(b=>/Private|this PC|this Mac/i.test(b.innerText));b?.click();return b?.innerText||"none"})()'); console.log("CLICKED", clicked);
  await wait(500); if ((await setup("step")) !== "local") { await setup('$("next")?.click();1'); await wait(800); } if ((await setup("step")) !== "local") { console.log("step", await setup("step")); await setup('go("local");1'); }
  await wait(2500); console.log("LOCAL", await text());
  let last = "", began = Date.now(), done = false; await setup('$("next").click();1');
  while (Date.now() - began < 9e5) { await wait(1000); const t = String(await text()); const short = t.replace(/[\d.]+ of/, "N of"); if (short !== last) console.log(Math.round((Date.now() - began) / 1000) + "s", t); last = short; if (/Ready/.test(t)) { done = true; break; } if (/stopped/.test(t)) { console.log("RETRY"); await setup('$("next").click();1'); if (Date.now() - began > 120000) break; } }
  say(done, "the private AI downloads in setup", Math.round((Date.now() - began) / 1000) + "s");
  await setup('$("next").click();1'); await wait(2500); console.log("AFTER", await setup("step"), await text());
  const steps = []; for (let i = 0; i < 8; i++) { const s = await setup("step"); steps.push(s); if (s === "ready") break; await setup('(()=>{const b=$("next");if(b&&!b.disabled)b.click();else [...view.querySelectorAll("button.link")].at(-1)?.click();return 1})()'); await wait(1500); } console.log("STEPS", steps.join(" > "), await text().catch(() => ""));
  const bar = await page("bar.html"); await wait(1500); await setup('go("ready");1').catch(() => {}); await wait(500); await setup('$("next")?.click();1').catch(() => {}); await wait(2000);
  console.log("PREFS", await bar("JSON.stringify({provider:prefs.provider,configured:prefs.configured,onboarded:prefs.onboarded,version:prefs.version})"));
  for (const words of ["What do you see on the screen?", "And what is two plus two?"]) {
    await bar("closeSheet();closeSettings?.();show('idle');1"); await bar(`input.focus();input.value=${JSON.stringify(words)};$("command").requestSubmit();1`);
    const start = Date.now(); let l = "", seen = []; while (Date.now() - start < 240000) { await wait(300); l = String(await bar('JSON.stringify([mode, said, $("sheet").hidden ? "" : $("sheet").innerText.slice(0,300)])')); if (seen.at(-1) !== l) seen.push(l); const [m] = JSON.parse(l); if (seen.length > 1 && ["idle", "done", "paused", "reply"].includes(m)) break; if (m === "waiting") break; if (JSON.parse(l)[2]) break; }
    const [m, s, sheet] = JSON.parse(l); say(!!sheet && !/didn.t work|couldn.t/i.test(sheet), "answers: " + words, Math.round((Date.now() - start) / 1000) + "s " + l);
  }
  console.log(errors.split("\n").filter((l) => /rror|warn/i.test(l)).slice(0, 12).join("\n"));
  console.log(failed ? failed + " FAILED" : "ALL PASSED"); app.kill(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL", e.stack); process.exit(1); });
