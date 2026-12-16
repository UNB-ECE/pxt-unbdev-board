#!/usr/bin/env node
// Regression guard for Bug #874: a lone `%` in a PXT block annotation is parsed
// as a parameter token with an empty name. Literal percent signs must be
// escaped as `\\%`, matching the motor block annotations.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

function sourceFiles(dir) {
    const files = [];
    for (const entry of readdirSync(dir)) {
        if (entry === "node_modules" || entry === "built" || entry === ".git") continue;
        const full = join(dir, entry);
        const info = statSync(full);
        if (info.isDirectory()) files.push(...sourceFiles(full));
        else if (entry.endsWith(".ts")) files.push(full);
    }
    return files;
}

const problems = [];
const blockLine = /\/\/%[^\n]*\bblock\s*=\s*"/;
for (const file of sourceFiles(ROOT)) {
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
        if (!blockLine.test(line)) return;
        const value = line.slice(line.indexOf("block"));
        // A percent sign is escaped only when preceded by an odd number of
        // backslashes; source annotations use the `\\%` form.
        for (let i = 0; i < value.length; i += 1) {
            if (value[i] !== "%") continue;
            let slashes = 0;
            for (let j = i - 1; j >= 0 && value[j] === "\\"; j -= 1) slashes += 1;
            if (slashes === 0) {
                problems.push(`${relative(ROOT, file)}:${index + 1}: unescaped % in block annotation`);
            }
        }
    });
}

if (problems.length) {
    console.error("Block annotation check failed:");
    problems.forEach(problem => console.error(`  - ${problem}`));
    process.exit(1);
}
console.log("block annotation check passed: no unescaped % tokens");
