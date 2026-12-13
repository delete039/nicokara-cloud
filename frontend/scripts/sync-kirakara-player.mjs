import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REPOSITORY = "https://github.com/FMPeach/Kirakara-Player";
const vendorRoot = path.resolve(import.meta.dirname, "../vendor/kirakara-player");

function parseArgs(argv) {
  const options = { source: null, ref: "main" };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--source") options.source = argv[index + 1];
    else if (value === "--ref") options.ref = argv[index + 1];
  }
  return options;
}

function git(cwd, args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

function sha256(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(absolute) : [absolute];
  });
}

function writeManifest() {
  const entries = walk(vendorRoot)
    .map((file) => ({
      relative: path.relative(vendorRoot, file).split(path.sep).join("/"),
      hash: sha256(file),
    }))
    .filter(({ relative }) =>
      relative === "LICENSE"
      || relative === "README.upstream.md"
      || relative.startsWith("js/"),
    )
    .sort((left, right) => left.relative.localeCompare(right.relative));
  fs.writeFileSync(
    path.join(vendorRoot, "MANIFEST.sha256"),
    `${entries.map(({ hash, relative }) => `${hash}  ${relative}`).join("\n")}\n`,
  );
}

const { source, ref } = parseArgs(process.argv.slice(2));
let checkout = source ? path.resolve(source) : null;
let temporaryRoot = null;

if (checkout) {
  git(checkout, ["rev-parse", "--verify", "HEAD"]);
} else {
  temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "kirakara-player-"));
  checkout = path.join(temporaryRoot, "checkout");
  execFileSync("git", ["clone", "--depth", "1", "--branch", ref, REPOSITORY, checkout], {
    stdio: "inherit",
  });
}

const commit = git(checkout, ["rev-parse", "HEAD"]);
const commitDate = git(checkout, ["show", "-s", "--format=%cI", "HEAD"]);

function writeBlob(relativeSource, relativeDestination) {
  const content = execFileSync(
    "git",
    ["show", `HEAD:${relativeSource}`],
    { cwd: checkout, encoding: "buffer", maxBuffer: 32 * 1024 * 1024 },
  );
  const destination = path.join(vendorRoot, relativeDestination);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, content);
}

fs.rmSync(path.join(vendorRoot, "js"), { recursive: true, force: true });
const engineFiles = git(checkout, ["ls-tree", "-r", "--name-only", "HEAD", "js"])
  .split("\n")
  .filter(Boolean);
for (const relative of engineFiles) writeBlob(relative, relative);
writeBlob("LICENSE", "LICENSE");
writeBlob("README.md", "README.upstream.md");

fs.writeFileSync(
  path.join(vendorRoot, "UPSTREAM.json"),
  `${JSON.stringify(
    {
      repository: REPOSITORY,
      commit,
      commitDate,
      syncedAt: new Date().toISOString().slice(0, 10),
      paths: ["js", "LICENSE", "README.upstream.md"],
    },
    null,
    2,
  )}\n`,
);
writeManifest();

if (temporaryRoot) fs.rmSync(temporaryRoot, { recursive: true, force: true });
console.log(`Synced Kirakara Player ${commit.slice(0, 7)} into ${vendorRoot}`);
