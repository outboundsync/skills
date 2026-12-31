import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { hasKey, keyPieces } from "../scripts/check-agent-output.mjs";

// The propose job holds the Cursor key, and the Cursor CLI can leave it on that
// machine. So nothing the agent writes may run there, only in the check job, and
// the key must not leave in the patch (OS-2550).
//   clean: what the propose job installs, so must delete before the agent runs
//   runs:  something the check job must run on the agent's files
const WORKFLOWS = [
  { file: "api-sync.yml", clean: `node_modules`, runs: /check test npm test/ },
];
const CHECKER = fileURLToPath(new URL("../scripts/check-agent-output.mjs", import.meta.url));

for (const { file, clean, runs } of WORKFLOWS) {
  const workflow = readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), "utf8");

  /** The text of one job, without comments. */
  const job = (name) => {
    const text = new RegExp(`\\n {2}${name}:\\n([\\s\\S]+?)(?=\\n {2}[a-z-]+:\\n|$)`).exec(workflow.slice(workflow.indexOf("\njobs:")))?.[1];
    assert.ok(text, `${file} has no ${name} job; update this test`);
    return text.replace(/^\s*#.*$/gm, "");
  };
  const steps = job("propose")
    .split(/\n(?= {6}- (?:name|uses|run):)/)
    .slice(1)
    .map((code) => ({ name: /name: (.+)/.exec(code)?.[1] ?? "", code }));
  const indexOf = (name) => {
    const i = steps.findIndex((step) => step.name.startsWith(name));
    assert.ok(i >= 0, `${file} has no "${name}" step; update this test`);
    return i;
  };
  const agent = steps.findIndex((step) => /\n {8}id: agent\n/.test(step.code));
  const withKey = steps.filter((step) => /secrets\.CURSOR_API_KEY \}\}/.test(step.code));
  const REPO_CODE = /\b(?:npm|npx|tsx|tsc|biome)\b|node (?!"\$RUNNER_TEMP\/check-agent-output\.mjs")/;

  describe(`${file}`, () => {
    it("gives the key to the agent and the leak check only", () => {
      assert.equal(withKey.length, 2);
      assert.equal(steps.indexOf(withKey[0]), agent);
      assert.equal(steps.indexOf(withKey[1]), indexOf("Stop if the Cursor key leaked"));
      assert.equal(workflow.match(/secrets\.CURSOR_API_KEY \}\}/g).length, 2);
    });

    it("runs no repo code in the propose job once the agent has started", () => {
      const guard = indexOf("Stop if the Cursor key leaked");
      for (const { name, code } of steps.slice(agent)) assert.doesNotMatch(code, REPO_CODE, name);
      assert.ok(indexOf("Keep only the agent's") < guard);
      assert.equal(indexOf("Hand over the agent's edits"), guard + 1);
      assert.doesNotMatch(steps[guard].code, /continue-on-error/);
      assert.doesNotMatch(steps[guard + 1].code, /always\(\)|continue-on-error/);
      // Every ignored file left for the leak check is the agent's.
      if (clean) assert.ok(steps[agent - 1].code.includes(`rm -rf ${clean}\n`));
      else assert.doesNotMatch(job("propose"), /npm (?:ci|install)/);
      for (const { name, code } of steps.slice(agent, guard + 1)) assert.doesNotMatch(code, /git clean/, name);
    });

    it("runs the agent's code in a job with no secrets, no write access and no npm cache", () => {
      const check = job("check");
      assert.match(check, /needs: propose\n/);
      assert.match(check, /\n {4}permissions:\n {6}contents: read\n {4}\w/);
      assert.match(check, runs);
      assert.doesNotMatch(check, /secrets\.|github\.token|\n\s+cache:/);
      for (const name of ["propose", "check"]) {
        const text = job(name);
        assert.equal(text.match(/persist-credentials: false/g).length, text.match(/uses: actions\/checkout@/g).length, name);
      }
    });

    it("gives write access to the open-pr job only, which runs no repo code", () => {
      assert.match(workflow, /\npermissions:\n {2}contents: read\n\n/);
      for (const name of ["propose", "check"]) assert.doesNotMatch(job(name), /: write\b/, name);
      assert.match(job("open-pr"), /contents: write/);
      assert.doesNotMatch(job("open-pr"), /\b(?:npm ci|npm run|npx|node) /);
    });

    it("keeps the Cursor CLI from saving the key to disk", () => {
      assert.match(steps[agent].code, /\n {10}AGENT_CLI_CREDENTIAL_STORE: memory\n/);
    });

    it("checks every path the patch touches, also one a rename deletes", () => {
      assert.match(job("open-pr"), /git diff --cached --name-only --no-renames/);
      assert.doesNotMatch(workflow, /git diff --cached --binary(?! --no-renames)/);
    });

    it("keeps the agent from changing git config that later runs with the key", () => {
      assert.match(steps[agent - 1].code, /chmod -R a-w \.git \.cursor\n/);
      for (const name of ["Keep only the agent's", "Stop if the Cursor key leaked"]) {
        assert.match(steps[indexOf(name)].code, /GIT_CONFIG_GLOBAL: \/dev\/null/, name);
      }
    });

    it("puts prepared and stray files back whenever a patch is handed over, also without a Cursor key", () => {
      const condition = (name) => /\n {8}if: (.+)\n/.exec(steps[indexOf(name)].code)?.[1];
      assert.equal(condition("Keep only the agent's"), condition("Hand over the agent's edits"));
      // Without --no-renames, a rename is one entry with two paths, and the second is missed.
      assert.match(steps[indexOf("Keep only the agent's")].code, /git status --porcelain -z --no-renames --untracked-files=all/);
    });

    it("refuses to commit a symlink, also one that replaces a file", () => {
      const pattern = /git diff --cached --raw --no-renames \| grep -E '([^']+)'/.exec(job("open-pr"))?.[1];
      assert.ok(pattern, "the open-pr job no longer checks the patch for symlinks");
      for (const line of [":000000 120000 0000000 1234567 A\tnew.ts", ":100644 120000 1234567 1234567 T\ta.ts", ":000000 160000 0000000 1234567 A\tsub"]) {
        assert.match(line, new RegExp(pattern));
      }
      assert.doesNotMatch(":100644 100755 1234567 1234567 M\ta.ts", new RegExp(pattern));
    });

    it("gives the agent no shell, web or MCP access", () => {
      const json = /<<'JSON'\n([\s\S]+?)\n\s+JSON\n/.exec(workflow)?.[1];
      const { allow, deny } = JSON.parse(json).permissions;
      assert.deepEqual(
        allow.filter((rule) => !/^(?:Read|Write)\(/.test(rule)),
        [],
      );
      for (const rule of ["Shell(*)", "WebFetch(*)", "Mcp(*:*)", "Read(/proc/**)"]) assert.ok(deny.includes(rule), rule);
      // The CLI ignores relative deny rules, so the step makes ./ rules absolute.
      for (const rule of deny.filter((rule) => /^(?:Read|Write)\(/.test(rule))) assert.match(rule, /\((?:\.\/|\/|\*\*\/)/);
      assert.ok(steps[agent - 1].code.includes('sed -i "s#(\\./#($GITHUB_WORKSPACE/#" .cursor/cli.json'));
    });

    it("installs a fixed Cursor CLI version and checks its hash", () => {
      assert.doesNotMatch(workflow.replace(/^\s*#.*$/gm, ""), /cursor\.com\/install|\|\s*(?:ba)?sh\b/);
      assert.match(workflow, /^ {2}CURSOR_CLI_SHA256: [0-9a-f]{64}$/m);
      assert.match(steps[indexOf("Install Cursor CLI")].code, /CURSOR_CLI_SHA256 .*\| sha256sum -c -/);
      assert.match(steps[agent].code, /agent --disable-auto-update -p/);
    });

    it("pins every action to a commit", () => {
      for (const [, ref] of workflow.matchAll(/uses: \S+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/);
    });
  });
}

describe("check-agent-output", () => {
  const KEY = "crsr_0123456789abcdefFEDCBA9876543210zyxwvutsrqponmlk";
  const pieces = keyPieces(KEY);
  const dirs = [];
  after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  function run(change, notes = "Summary: nothing.") {
    const dir = mkdtempSync(join(tmpdir(), "agent-output-"));
    dirs.push(dir);
    const repo = join(dir, "repo");
    mkdirSync(repo);
    const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo });
    git("init", "-q");
    writeFileSync(join(repo, "a.ts"), "export {};\n");
    git("add", ".");
    git("commit", "-qm", "x");
    change(repo);
    writeFileSync(join(dir, "notes.md"), notes);
    const result = spawnSync(process.execPath, [CHECKER, join(dir, "notes.md")], {
      cwd: repo,
      env: { ...process.env, CURSOR_API_KEY: KEY },
      encoding: "utf8",
    });
    assert.ok(!(result.stdout + result.stderr).includes(KEY), "the checker printed the key");
    return result;
  }

  it("finds the key plain, reversed, hex or base64, at any offset, whole or in part", () => {
    const reversed = [...KEY].reverse().join("");
    for (const text of [KEY, KEY.slice(8, 30), reversed, Buffer.from(KEY).toString("hex").toUpperCase(), `"${KEY.slice(0, 9)}" +\n  "${KEY.slice(9)}"`]) {
      assert.ok(hasKey(`x ${text} y`, pieces), text);
    }
    for (const prefix of ["", "a", "ab", "abc"]) {
      for (const encoding of ["base64", "base64url"]) assert.ok(hasKey(Buffer.from(`${prefix}${KEY}zz`).toString(encoding), pieces), prefix);
    }
  });

  it("finds the key split over lines in JSON or source code, where a line break is a letter", () => {
    const lines = KEY.match(/.{1,8}/g).join("\n");
    const json = JSON.stringify({ result: lines });
    const codes = [...KEY].map((c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`).join("");
    for (const text of [json, JSON.stringify({ result: json }), `"${codes}"`]) assert.ok(hasKey(text, pieces), text);
    assert.equal(run(() => {}, json).status, 1);
  });

  it("passes ordinary edits", () => {
    const result = run((repo) => writeFileSync(join(repo, "a.ts"), readFileSync(CHECKER)));
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });

  it("fails on the key in a changed file, a new file with a space in its name, a file name or the message", () => {
    for (const result of [
      run((repo) => writeFileSync(join(repo, "a.ts"), `// ${KEY}\n`)),
      run((repo) => writeFileSync(join(repo, "b c.ts"), Buffer.from(KEY).toString("base64"))),
      run((repo) => writeFileSync(join(repo, `${KEY}.ts`), "")),
      run(() => {}, `Summary: ${KEY}`),
    ]) {
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stdout, /contains the key/);
    }
  });

  it("fails on the key in a file that .gitignore hides", () => {
    const result = run((repo) => {
      writeFileSync(join(repo, ".gitignore"), "*.log\n");
      writeFileSync(join(repo, "hidden.log"), KEY);
    });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /hidden\.log/);
  });

  it("fails on a symlink", () => {
    assert.equal(run((repo) => symlinkSync("/etc/hosts", join(repo, "link.ts"))).status, 1);
  });

  it("refuses to run without a key", () => {
    assert.throws(() => keyPieces(""), /missing or too short/);
  });
});
