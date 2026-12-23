const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveLinuxApp,
  parseDesktop,
  installedApps,
} = require("../app/linux-apps");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createOpen } = require("../app/headless/open");

const entries = [
  {
    id: "org.mozilla.firefox.desktop",
    name: "Firefox Web Browser",
    file: "/apps/firefox.desktop",
  },
  {
    id: "com.microsoft.VSCode.desktop",
    name: "Visual Studio Code",
    file: "/apps/code.desktop",
  },
  {
    id: "other.editor.desktop",
    name: "Code Editor",
    file: "/apps/other.desktop",
  },
];
test("resolve unique registered app names and IDs, never commands", () => {
  for (const q of ["firefox", "Firefox Web", "org.mozilla.firefox.desktop"])
    assert.equal(resolveLinuxApp(q, entries), entries[0]);
  for (const q of ["vs code", "Visual Studio", "VSCODE"])
    assert.equal(resolveLinuxApp(q, entries), entries[1]);
  for (const q of [
    "code",
    "firefox; rm -rf",
    "../firefox",
    "https://example.com",
    "unknown",
    "constructor",
  ])
    assert.equal(resolveLinuxApp(q, entries), null, q);
});
test("ambiguous name fails closed", () => {
  const duplicates = [
    ...entries,
    { id: "alt.firefox.desktop", name: "Firefox Beta" },
  ];
  assert.equal(resolveLinuxApp("firefox", duplicates), null);
});
test("parse desktop entry, not action sections", () => {
  const result = parseDesktop(
    "[Desktop Entry]\nName=Firefox\nType=Application\n[Desktop Action New]\nName=New Window\n",
  );
  assert.equal(result.Name, "Firefox");
});

test("desktop discovery respects precedence, hidden and terminal entries; headless launch receives only matching ID", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "opensky-app-test-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const user = path.join(home, "user");
  const system = path.join(home, "system");
  for (const dir of [user, system])
    fs.mkdirSync(path.join(dir, "applications"), { recursive: true });
  const entry = (name, extra = "") =>
    "[Desktop Entry]\nType=Application\nName=" +
    name +
    "\nExec=sample\n" +
    extra;
  const write = (dir, id, data) =>
    fs.writeFileSync(path.join(dir, "applications", id), data);
  write(
    system,
    "org.mozilla.firefox.desktop",
    entry("Firefox", "GenericName=Web Browser\n"),
  );
  write(system, "hidden.desktop", entry("Hidden"));
  write(user, "hidden.desktop", "[Desktop Entry]\nHidden=true\n");
  write(system, "terminal.desktop", entry("Terminal", "Terminal=true\n"));
  write(system, "nodisplay.desktop", entry("NoDisplay", "NoDisplay=true\n"));
  const env = { XDG_DATA_HOME: user, XDG_DATA_DIRS: system };
  const installed = installedApps(env, home);
  assert.deepEqual(
    installed.map((e) => e.id),
    ["org.mozilla.firefox.desktop"],
  );
  for (const query of ["Mozilla Firefox", "Firefox Web Browser"])
    assert.equal(
      resolveLinuxApp(query, installed).id,
      "org.mozilla.firefox.desktop",
    );
  const launched = [];
  const open = createOpen({
    platform: "linux",
    home,
    env,
    driver: { launch: async (id) => launched.push(id) },
  });
  await open("Firefox Web Browser");
  await assert.rejects(open("Firefox; echo hi"), /Unsupported app/);
  assert.deepEqual(launched, ["org.mozilla.firefox.desktop"]);
});
