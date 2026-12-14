#!/usr/bin/env node
/**
 * Cross-platform installer for the `emotion` Agent Skill.
 *
 * Default installs `skills/emotion/` to:
 * - Codex:               ${CODEX_HOME:-$HOME/.codex}/skills/emotion
 * - Muse AI / Muse Code: ${MUSE_HOME:-$HOME/.config/muse}/skills/emotion
 *                        and ${AGENTS_HOME:-$HOME/.agents}/skills/emotion
 * - Gemini / Antigravity:${GEMINI_HOME:-$HOME/.gemini}/skills/emotion
 *                        and ${GEMINI_HOME:-$HOME/.gemini}/config/skills/emotion
 * - Claude Code:         ${CLAUDE_HOME:-$HOME/.claude}/skills/emotion
 * - DeepSeek:            ${DEEPSEEK_HOME:-$HOME/.deepseek}/skills/emotion
 *
 * Optional targets:
 * - OpenCode (--opencode / --all): ${OPENCODE_HOME:-$HOME/.config/opencode}/skills/emotion
 * - Project-local (--project [dir]): <dir>/.agents/skills/emotion
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const SKILL_SOURCE_DIR = path.resolve(__dirname, "..");

const EXPECTED_REFERENCES = [
  "01-remotion-agent-skills.md",
  "02-motion-and-easing.md",
  "03-character-rigging.md",
  "04-svg-lottie-animation.md",
  "05-camera-and-composition.md",
  "06-sound-design.md",
  "07-offline-lip-sync.md",
  "08-drawn-animation-workflow.md",
  "09-visual-qa.md",
  "10-motion-canvas.md",
  "11-manim.md",
  "12-rive.md",
  "13-swarm-workflow.md",
  "14-youtube-series-automation.md",
];

const IGNORE_NAMES = new Set([".DS_Store", "node_modules", "__pycache__", ".git", ".venv"]);

function expandHome(value) {
  if (!value) return value;
  if (value === "~") return os.homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return path.join(os.homedir(), value.slice(2));
  }
  return value;
}

function getEnvDir(name, fallbackSegments) {
  const raw = process.env[name];
  if (raw && raw.trim()) {
    return path.resolve(expandHome(raw.trim()));
  }
  return path.join(os.homedir(), ...fallbackSegments);
}

/**
 * Parse CLI arguments into normalized installer options.
 */
export function parseArgs(argv) {
  const opts = {
    codex: false,
    muse: false,
    gemini: false,
    claude: false,
    deepseek: false,
    opencode: false,
    all: false,
    project: null,
    dryRun: false,
    verify: false,
    uninstall: false,
    symlink: false,
    help: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case "--codex":
        opts.codex = true;
        break;
      case "--muse":
        opts.muse = true;
        break;
      case "--gemini":
      case "--agy":
      case "--antigravity":
        opts.gemini = true;
        break;
      case "--claude":
        opts.claude = true;
        break;
      case "--deepseek":
        opts.deepseek = true;
        break;
      case "--opencode":
        opts.opencode = true;
        break;
      case "--all":
        opts.all = true;
        break;
      case "--project": {
        const next = argv[i + 1];
        if (next && !next.startsWith("-")) {
          opts.project = path.resolve(expandHome(next));
          i += 1;
        } else {
          opts.project = process.cwd();
        }
        break;
      }
      case "--dry-run":
        opts.dryRun = true;
        break;
      case "--verify":
        opts.verify = true;
        break;
      case "--uninstall":
      case "--remove":
        opts.uninstall = true;
        break;
      case "--symlink":
        opts.symlink = true;
        break;
      case "--json":
        opts.json = true;
        break;
      case "--help":
      case "-h":
        opts.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}

/**
 * Resolve installation targets from CLI flags & environment variables.
 */
export function resolveTargets(opts = {}) {
  const explicitGroupSelected = Boolean(
    opts.codex ||
      opts.muse ||
      opts.gemini ||
      opts.claude ||
      opts.deepseek ||
      opts.opencode ||
      opts.project ||
      opts.all
  );

  // Default installs to Codex, Muse AI/Code (+ ~/.agents), Gemini/Antigravity, Claude Code, and DeepSeek.
  const includeCodex = opts.all || opts.codex || !explicitGroupSelected;
  const includeMuse = opts.all || opts.muse || !explicitGroupSelected;
  const includeGemini = opts.all || opts.gemini || !explicitGroupSelected;
  const includeClaude = opts.all || opts.claude || !explicitGroupSelected;
  const includeDeepseek = opts.all || opts.deepseek || !explicitGroupSelected;
  const includeOpenCode = opts.all || opts.opencode;

  const codexHome = getEnvDir("CODEX_HOME", [".codex"]);
  const museHome = getEnvDir("MUSE_HOME", [".config", "muse"]);
  const agentsHome = getEnvDir("AGENTS_HOME", [".agents"]);
  const geminiHome = getEnvDir("GEMINI_HOME", [".gemini"]);
  const claudeHome = getEnvDir("CLAUDE_HOME", [".claude"]);
  const deepseekHome = getEnvDir("DEEPSEEK_HOME", [".deepseek"]);
  const opencodeHome = getEnvDir("OPENCODE_HOME", [".config", "opencode"]);

  const targets = [];
  const seen = new Set();

  const add = (platform, label, dest) => {
    const resolved = path.resolve(dest);
    if (seen.has(resolved)) return;
    seen.add(resolved);
    targets.push({ platform, label, path: resolved });
  };

  if (includeCodex) {
    add("codex", "Codex CLI / Desktop", path.join(codexHome, "skills", "emotion"));
  }
  if (includeMuse) {
    add("muse", "Muse AI / Muse Code", path.join(museHome, "skills", "emotion"));
    add("agents", "Shared Agents (~/.agents)", path.join(agentsHome, "skills", "emotion"));
  }
  if (includeGemini) {
    add("gemini", "Gemini CLI", path.join(geminiHome, "skills", "emotion"));
    add(
      "antigravity",
      "Antigravity Global (~/.gemini/config)",
      path.join(geminiHome, "config", "skills", "emotion")
    );
  }
  if (includeClaude) {
    add("claude", "Claude Code", path.join(claudeHome, "skills", "emotion"));
  }
  if (includeDeepseek) {
    add("deepseek", "DeepSeek", path.join(deepseekHome, "skills", "emotion"));
  }
  if (includeOpenCode) {
    add("opencode", "OpenCode", path.join(opencodeHome, "skills", "emotion"));
  }
  if (opts.project) {
    add(
      "project",
      `Project Workspace (${opts.project})`,
      path.join(opts.project, ".agents", "skills", "emotion")
    );
  }

  return targets;
}

/**
 * List relative file paths inside the skill source directory.
 */
export function listSkillFiles(rootDir = SKILL_SOURCE_DIR) {
  const files = [];
  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (IGNORE_NAMES.has(entry.name)) continue;
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        files.push(path.relative(rootDir, fullPath));
      }
    }
  }
  walk(rootDir);
  return files.sort();
}

function assertSafeTarget(targetPath) {
  const normalized = path.resolve(targetPath);
  const parts = normalized.split(path.sep);
  if (parts.length < 3 || parts[parts.length - 1] !== "emotion" || parts[parts.length - 2] !== "skills") {
    throw new Error(`Refusing unsafe target path outside */skills/emotion: ${normalized}`);
  }
}

function removeExisting(targetPath) {
  assertSafeTarget(targetPath);
  const stat = fs.lstatSync(targetPath, { throwIfNoEntry: false });
  if (!stat) return false;
  if (stat.isSymbolicLink() || stat.isFile()) {
    fs.unlinkSync(targetPath);
  } else {
    fs.rmSync(targetPath, { recursive: true, force: true });
  }
  return true;
}

function copyDirectoryFiltered(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  let count = 0;

  for (const entry of entries) {
    if (IGNORE_NAMES.has(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      count += copyDirectoryFiltered(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
      const mode = fs.statSync(srcPath).mode;
      fs.chmodSync(destPath, mode);
      count += 1;
    }
  }

  return count;
}

/**
 * Validate a single installed (or source) skill directory.
 */
export function validateSkillDir(skillDir) {
  const issues = [];
  if (!fs.existsSync(skillDir)) {
    return { valid: false, issues: ["Directory does not exist"] };
  }

  const skillMdPath = path.join(skillDir, "SKILL.md");
  if (!fs.existsSync(skillMdPath)) {
    issues.push("Missing SKILL.md");
  } else {
    const content = fs.readFileSync(skillMdPath, "utf8");
    const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!match) {
      issues.push("SKILL.md missing YAML frontmatter");
    } else {
      const fm = match[1];
      if (!/^name:\s*emotion\s*$/m.test(fm)) {
        issues.push("SKILL.md frontmatter missing 'name: emotion'");
      }
      if (!/^description:\s*\S+/m.test(fm)) {
        issues.push("SKILL.md frontmatter missing 'description'");
      }
    }
  }

  if (!fs.existsSync(path.join(skillDir, "agents", "openai.yaml"))) {
    issues.push("Missing agents/openai.yaml");
  }
  if (!fs.existsSync(path.join(skillDir, "muse", "muse.json"))) {
    issues.push("Missing muse/muse.json");
  }
  if (!fs.existsSync(path.join(skillDir, "deepseek", "deepseek.json"))) {
    issues.push("Missing deepseek/deepseek.json");
  }
  if (!fs.existsSync(path.join(skillDir, "deepseek", "DEEPSEEK_SKILL_PROMPT.md"))) {
    issues.push("Missing deepseek/DEEPSEEK_SKILL_PROMPT.md");
  }
  if (!fs.existsSync(path.join(skillDir, "deepseek", "manifest_from_deepseek.py"))) {
    issues.push("Missing deepseek/manifest_from_deepseek.py");
  }
  if (!fs.existsSync(path.join(skillDir, "scripts", "install.mjs"))) {
    issues.push("Missing scripts/install.mjs");
  }

  for (const refFile of EXPECTED_REFERENCES) {
    if (!fs.existsSync(path.join(skillDir, "references", refFile))) {
      issues.push(`Missing references/${refFile}`);
    }
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Install the `emotion` skill into all resolved targets.
 */
export function installSkill(opts = {}) {
  const targets = resolveTargets(opts);
  const files = listSkillFiles(SKILL_SOURCE_DIR);
  const sourceCheck = validateSkillDir(SKILL_SOURCE_DIR);
  if (!sourceCheck.valid) {
    throw new Error(`Source skill invalid (${SKILL_SOURCE_DIR}): ${sourceCheck.issues.join("; ")}`);
  }

  const results = [];
  for (const target of targets) {
    assertSafeTarget(target.path);
    const exists = Boolean(fs.lstatSync(target.path, { throwIfNoEntry: false }));
    if (opts.dryRun) {
      results.push({
        ...target,
        action: opts.symlink ? "would-symlink" : "would-copy",
        existed: exists,
        filesCount: files.length,
      });
      continue;
    }

    fs.mkdirSync(path.dirname(target.path), { recursive: true });
    if (exists) {
      removeExisting(target.path);
    }

    if (opts.symlink) {
      fs.symlinkSync(SKILL_SOURCE_DIR, target.path, "dir");
      results.push({
        ...target,
        action: "symlinked",
        existed: exists,
        filesCount: files.length,
      });
    } else {
      const copied = copyDirectoryFiltered(SKILL_SOURCE_DIR, target.path);
      results.push({
        ...target,
        action: "copied",
        existed: exists,
        filesCount: copied,
      });
    }
  }

  return { source: SKILL_SOURCE_DIR, files, results };
}

/**
 * Uninstall the `emotion` skill from all resolved targets.
 */
export function uninstallSkill(opts = {}) {
  const targets = resolveTargets(opts);
  const results = [];

  for (const target of targets) {
    assertSafeTarget(target.path);
    const exists = Boolean(fs.lstatSync(target.path, { throwIfNoEntry: false }));
    if (opts.dryRun) {
      results.push({
        ...target,
        action: exists ? "would-remove" : "not-installed",
        existed: exists,
      });
      continue;
    }

    if (exists) {
      removeExisting(target.path);
      results.push({ ...target, action: "removed", existed: true });
    } else {
      results.push({ ...target, action: "not-installed", existed: false });
    }
  }

  return { results };
}

/**
 * Verify all resolved targets exist and contain valid skill files.
 */
export function verifyTargets(opts = {}) {
  const targets = resolveTargets(opts);
  const source = validateSkillDir(SKILL_SOURCE_DIR);
  const results = targets.map((target) => {
    const check = validateSkillDir(target.path);
    return { ...target, ...check };
  });

  const allValid = source.valid && results.every((r) => r.valid);
  return { source, results, valid: allValid };
}

function printHelp() {
  console.log(`eMotion Skill Installer (Codex, Muse AI/Code, Gemini/Antigravity, Claude, DeepSeek, OpenCode)

Usage:
  node skills/emotion/scripts/install.mjs [targets] [options]

Default Targets (when no platform flag is set):
  Codex, Muse AI/Code (+ ~/.agents), Gemini/Antigravity, Claude Code, and DeepSeek

Target Flags:
  --codex           Install to \${CODEX_HOME:-~/.codex}/skills/emotion
  --muse            Install to \${MUSE_HOME:-~/.config/muse}/skills/emotion & ~/.agents/skills/emotion
  --gemini, --agy   Install to \${GEMINI_HOME:-~/.gemini}/skills/emotion & .../config/skills/emotion
  --claude          Install to \${CLAUDE_HOME:-~/.claude}/skills/emotion
  --deepseek        Install to \${DEEPSEEK_HOME:-~/.deepseek}/skills/emotion
  --opencode        Install to \${OPENCODE_HOME:-~/.config/opencode}/skills/emotion
  --project [dir]   Install to <dir>/.agents/skills/emotion (default: cwd)
  --all             Install to all global targets (Codex, Muse, ~/.agents, Gemini, Antigravity, Claude, DeepSeek, OpenCode)

Options:
  --dry-run         Preview planned installs/removals without modifying disk
  --verify          Check source & installed targets for completeness
  --uninstall       Remove installed skill from selected targets
  --symlink         Create directory symlinks instead of copying files
  --json            Emit machine-readable JSON output
  -h, --help        Show this help message`);
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    printHelp();
    process.exit(2);
  }

  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.verify) {
    const report = verifyTargets(opts);
    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`Source skill (${SKILL_SOURCE_DIR}): ${report.source.valid ? "OK" : "INVALID"}`);
      if (!report.source.valid) {
        console.log(`  Issues: ${report.source.issues.join(", ")}`);
      }
      for (const r of report.results) {
        console.log(`[${r.valid ? "OK" : "FAIL"}] ${r.label} -> ${r.path}`);
        if (!r.valid) {
          console.log(`       Issues: ${r.issues.join(", ")}`);
        }
      }
    }
    process.exit(report.valid ? 0 : 1);
  }

  if (opts.uninstall) {
    const outcome = uninstallSkill(opts);
    if (opts.json) {
      console.log(JSON.stringify(outcome, null, 2));
    } else {
      console.log(opts.dryRun ? "Dry-run uninstall plan:" : "Uninstall complete:");
      for (const r of outcome.results) {
        console.log(`- [${r.action}] ${r.label} -> ${r.path}`);
      }
    }
    return;
  }

  const outcome = installSkill(opts);
  if (opts.json) {
    console.log(JSON.stringify(outcome, null, 2));
  } else {
    console.log(
      `${opts.dryRun ? "[dry-run] " : ""}eMotion skill source: ${outcome.source} (${outcome.files.length} files)`
    );
    for (const r of outcome.results) {
      console.log(`- [${r.action}] ${r.label} -> ${r.path} (${r.filesCount} files)`);
    }
    if (!opts.dryRun) {
      console.log("\nVerify anytime with: node skills/emotion/scripts/install.mjs --verify");
    }
  }
}

const isEntrypoint =
  process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);

if (isEntrypoint) {
  main();
}
