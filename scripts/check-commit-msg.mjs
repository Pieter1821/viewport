#!/usr/bin/env node
// Enforces Conventional Commits: type(scope)!: summary
// Used by .githooks/commit-msg and by CI on pull requests.
import { readFileSync } from "node:fs";

const TYPES = ["feat", "fix", "perf", "refactor", "test", "docs", "build", "ci", "chore", "style", "revert"];
const PATTERN = new RegExp(`^(${TYPES.join("|")})(\\([a-z0-9][a-z0-9-]*\\))?!?: \\S.{0,71}$`);

export function checkMessage(message) {
  const first = message.split(/\r?\n/).find((l) => l.trim() && !l.startsWith("#")) ?? "";
  if (/^(Merge|Revert) /.test(first)) return null; // git-generated merge and revert subjects
  if (!PATTERN.test(first)) {
    return `Commit subject must follow Conventional Commits, for example "feat(canvas): snap to guides".\n  Types: ${TYPES.join(", ")}. Keep it under 72 characters.\n  Got: "${first}"`;
  }
  return null;
}

if (process.argv[2]) {
  const error = checkMessage(readFileSync(process.argv[2], "utf8"));
  if (error) {
    console.error(error);
    process.exit(1);
  }
}
