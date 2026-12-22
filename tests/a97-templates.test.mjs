import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "diary-a97-templates-"));
execFileSync(
  path.join(process.cwd(), "node_modules", ".bin", process.platform === "win32" ? "tsc.cmd" : "tsc"),
  [
    "src/lib/templates.ts",
    "--module",
    "commonjs",
    "--target",
    "es2020",
    "--outDir",
    outDir,
    "--esModuleInterop",
    "--skipLibCheck",
  ],
  { shell: process.platform === "win32" },
);

const templates = require(path.join(outDir, "templates.js"));

test("start anchor computes dates forward from anchorDate", () => {
  const result = templates.resolveTemplateTasks(
    [
      { id: "1", title: "A", offsetDays: 0 },
      { id: "2", title: "B", offsetDays: 3 },
      { id: "3", title: "C", offsetDays: 7 },
    ],
    "start",
    "2026-12-22",
  );
  assert.deepEqual(
    result.map((r) => r.date),
    ["2026-12-22", "2026-12-25", "2026-12-29"],
  );
});

test("end anchor computes dates backward from deadline", () => {
  const result = templates.resolveTemplateTasks(
    [
      { id: "1", title: "A", offsetDays: 0 },
      { id: "2", title: "B", offsetDays: 4 },
      { id: "3", title: "C", offsetDays: 7 },
    ],
    "end",
    "2026-12-30",
  );
  assert.deepEqual(
    result.map((r) => r.date),
    ["2026-12-23", "2026-12-27", "2026-12-30"],
  );
});

test("buildTemplateFromProject converts task dates to relative offsets", () => {
  const tpl = templates.buildTemplateFromProject({
    name: "테스트 프로젝트",
    category: "체험단",
    tasks: [
      { title: "발행", date: "2026-12-29", urgent: true, important: true },
      { title: "방문", date: "2026-12-22" },
      { title: "초안", due: "2026-12-25" },
    ],
  });
  assert.equal(tpl.name, "테스트 프로젝트");
  assert.equal(tpl.category, "체험단");
  assert.deepEqual(
    tpl.tasks.map((t) => ({ title: t.title, offsetDays: t.offsetDays })),
    [
      { title: "방문", offsetDays: 0 },
      { title: "초안", offsetDays: 3 },
      { title: "발행", offsetDays: 7 },
    ],
  );
});
