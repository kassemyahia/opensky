// Resolve only registered, visible Linux desktop applications. Model/user
// text is never a path or an executable command.
const fs = require("node:fs");
const path = require("node:path");
const { homedir } = require("node:os");

const normalized = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const compact = (s) => normalized(s).replace(/ /g, "");
const safeId = /^[a-z0-9_+.-]+\.desktop$/i;
const safeName = /^[\p{L}\p{N}][\p{L}\p{N} ._+-]{1,99}$/u;

function parseDesktop(text) {
  const values = Object.create(null);
  let entry = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("[")) {
      entry = line === "[Desktop Entry]";
      continue;
    }
    if (!entry) continue;
    const m = /^([A-Za-z]+)=(.*)$/.exec(line);
    if (m) values[m[1]] = m[2];
  }
  return values;
}

function installedApps(env = process.env, home = homedir()) {
  const dirs = [
    env.XDG_DATA_HOME || path.join(home, ".local/share"),
    ...(env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(":"),
  ];
  const seen = new Set();
  const results = [];
  for (const base of dirs) {
    if (!path.isAbsolute(base)) continue;
    const folder = path.join(base, "applications");
    let entries;
    try {
      entries = fs.readdirSync(folder);
    } catch {
      continue;
    }
    for (const id of entries) {
      if (!safeId.test(id) || seen.has(id)) continue;
      seen.add(id);
      const file = path.join(folder, id);
      try {
        const stat = fs.statSync(file);
        if (!stat.isFile() || stat.size > 256 * 1024) continue;
        const data = parseDesktop(fs.readFileSync(file, "utf8"));
        if (
          data.Type !== "Application" ||
          !data.Name ||
          data.Hidden === "true" ||
          data.NoDisplay === "true" ||
          data.Terminal === "true" ||
          (!data.Exec && data.DBusActivatable !== "true")
        )
          continue;
        const desktops = (env.XDG_CURRENT_DESKTOP || "")
          .split(":")
          .filter(Boolean);
        if (
          data.OnlyShowIn &&
          !desktops.some((d) => data.OnlyShowIn.split(";").includes(d))
        )
          continue;
        if (
          data.NotShowIn &&
          desktops.some((d) => data.NotShowIn.split(";").includes(d))
        )
          continue;
        results.push({
          id,
          name: data.Name,
          generic: data.GenericName || "",
          file,
        });
      } catch {
        /* An unreadable entry is not launchable. */
      }
    }
  }
  return results;
}

function resolveLinuxApp(query, entries = installedApps()) {
  if (typeof query !== "string" || !safeName.test(query.trim())) return null;
  const q = query.trim();
  if (/^(?:app|up|constructor|tostring|prototype)$/i.test(q)) return null;
  const exactId = entries.filter((e) => e.id.toLowerCase() === q.toLowerCase());
  if (exactId.length === 1) return exactId[0];
  if (/\.desktop$/i.test(q)) return null;
  const value = compact(q);
  const names = (e) => [
    e.name,
    e.id.replace(/\.desktop$/i, ""),
    e.id
      .replace(/\.desktop$/i, "")
      .split(".")
      .at(-1),
  ];
  const exact = entries.filter((e) =>
    names(e).some((n) => compact(n) === value),
  );
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  if (value.length < 3) return null;
  const words = normalized(q).split(" ");
  const similar = entries.filter((e) => {
    const title = normalized(
      [e.name, e.generic || "", e.id.replace(/\.desktop$/i, "")].join(" "),
    ).split(" ");
    return words.every((w) => title.some((t) => t.startsWith(w)));
  });
  return similar.length === 1 ? similar[0] : null;
}

module.exports = { installedApps, resolveLinuxApp, parseDesktop };
