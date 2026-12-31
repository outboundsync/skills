#!/usr/bin/env node
/**
 * Fails if the Cursor API key is in what the API sync agent wrote: the files it
 * changed, their names, or the text files given as arguments (OS-2550).
 *
 *   CURSOR_API_KEY=... node check-agent-output.mjs <agent text file>...
 *
 * Run from the repo root, before any step runs agent-written code. It looks for
 * any 12-character piece of the key, plain, reversed, hex or base64, ignoring
 * case and punctuation (so splitting it over lines or strings doesn't hide it).
 * It can't recognise every possible encoding: the first defence is that the
 * agent has no shell to read the key with. Never prints the key or a match.
 */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PIECE = 12;

const normalise = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Every normalised piece of the key, in each form, that must not appear. */
export function keyPieces(key) {
  const reversed = [...key].reverse().join("");
  const pieces = new Set();
  const add = (text, size) => {
    const clean = normalise(text);
    for (let i = 0; i + size <= clean.length; i++) pieces.add(clean.slice(i, i + size));
  };
  for (const form of [key, reversed]) {
    const bytes = Buffer.from(form);
    add(form, PIECE);
    add(bytes.toString("hex"), PIECE * 2);
    // Base64 depends on where the key starts within a 3-byte group. The first
    // and last groups can mix in neighbouring bytes, so leave them out.
    for (let offset = 0; offset < 3; offset++) {
      const encoded = Buffer.concat([Buffer.alloc(offset), bytes]).toString("base64").replace(/=+$/, "");
      add(encoded.slice(offset ? 4 : 0, -4), PIECE);
    }
  }
  if (pieces.size === 0) throw new Error("CURSOR_API_KEY is missing or too short to check for.");
  return [...pieces];
}

/** Text with escapes like \n and \u0041 resolved: JSON and source code spell a line break as a letter. */
const decodeEscapes = (text) =>
  text.replace(/\\+(?:u([0-9a-f]{4})|x([0-9a-f]{2})|[nrtbfv0])/gi, (_, u, x) => (u || x ? String.fromCharCode(Number.parseInt(u ?? x, 16)) : ""));

export function hasKey(text, pieces) {
  const forms = [normalise(text), normalise(decodeEscapes(text))];
  return pieces.some((piece) => forms.some((form) => form.includes(piece)));
}

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0").filter(Boolean);

/**
 * Problems found in the files changed since HEAD under `cwd` (new files that
 * .gitignore hides included) and in `textFiles`.
 */
export function checkAgentOutput({ key, cwd, textFiles = [] }) {
  const pieces = keyPieces(key);
  const problems = [];
  const changed = [...git(cwd, "diff", "--name-only", "-z", "HEAD"), ...git(cwd, "ls-files", "--others", "-z")];
  for (const name of changed) {
    if (hasKey(name, pieces)) {
      problems.push("The name of a changed file contains the key.");
      continue;
    }
    const stat = lstatSync(`${cwd}/${name}`, { throwIfNoEntry: false });
    if (!stat) continue; // deleted
    if (!stat.isFile()) problems.push(`${JSON.stringify(name)} is not a regular file.`);
    else if (hasKey(readFileSync(`${cwd}/${name}`, "latin1"), pieces)) problems.push(`${JSON.stringify(name)} contains the key.`);
  }
  for (const file of textFiles) {
    if (lstatSync(file, { throwIfNoEntry: false }) && hasKey(readFileSync(file, "latin1"), pieces)) {
      problems.push("The agent's message contains the key.");
    }
  }
  return { problems, checked: changed.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { problems, checked } = checkAgentOutput({
    key: process.env.CURSOR_API_KEY ?? "",
    cwd: process.cwd(),
    textFiles: process.argv.slice(2),
  });
  for (const problem of problems) console.log(`::error title=Cursor key check::${problem}`);
  if (problems.length > 0) {
    console.log("Nothing was uploaded. Rotate the Cursor API key, then find out how the agent read it.");
    process.exit(1);
  }
  console.log(`Cursor key check OK: ${checked} changed file(s) and the agent's message are clean.`);
}
