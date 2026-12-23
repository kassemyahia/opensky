const fs = require("node:fs"); const p = "app/controls/guard.js"; let s = fs.readFileSync(p, "utf8");
const at = "    this.retry = (same && !anew) || unconfirmed ? this.attempt : null;\n"; if (s.split(at).length !== 2) throw Error("where?");
s = s.replace(at, () => '    if (process.env.LATE_DUMP) require("node:fs").appendFileSync(process.env.LATE_DUMP + "/../late.log", JSON.stringify({ step: step.action, field, focus: at?.field ?? null, same, unseen: this.unseen, exact: frame === earlier }) + "\\n");\n' + at);
fs.writeFileSync(p, s);
