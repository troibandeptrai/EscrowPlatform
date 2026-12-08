#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = path.join(projectRoot, 'apps', 'web', 'src');
const requiredRoutes = [
  'app/page.tsx',
  'app/create/page.tsx',
  'app/join/page.tsx',
  'app/room/[roomId]/page.tsx',
  'app/observer/disputes/[roomId]/page.tsx',
  'app/recovery/page.tsx',
  'app/settings/notifications/page.tsx',
];

function walk(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(fullPath));
    else files.push(fullPath);
  }
  return files;
}

function resolveLocalImport(importer, specifier) {
  const base = specifier.startsWith('@/')
    ? path.join(sourceRoot, specifier.slice(2))
    : path.resolve(path.dirname(importer), specifier);
  const candidates = [
    base,
    `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.jsx`, `${base}.mjs`, `${base}.json`,
    path.join(base, 'index.ts'), path.join(base, 'index.tsx'),
  ];
  return candidates.some((candidate) => fs.existsSync(candidate));
}

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exitCode = 1;
}

if (!fs.existsSync(sourceRoot)) {
  fail(`Source directory not found: ${sourceRoot}`);
  process.exit(1);
}

for (const route of requiredRoutes) {
  if (!fs.existsSync(path.join(sourceRoot, route))) fail(`Missing required route: ${route}`);
}

const sourceFiles = walk(sourceRoot).filter((file) => /\.(ts|tsx)$/.test(file));
const iconSourcePath = path.join(sourceRoot, 'components', 'ui', 'Icon.tsx');
const iconSource = fs.readFileSync(iconSourcePath, 'utf8');
const iconUnion = iconSource.match(/export type IconName\s*=([\s\S]*?);/);
const knownIcons = new Set(iconUnion ? [...iconUnion[1].matchAll(/"([a-z0-9-]+)"/g)].map((match) => match[1]) : []);
const missingImports = [];
const unknownIcons = new Set();

for (const file of sourceFiles) {
  const text = fs.readFileSync(file, 'utf8');
  for (const match of text.matchAll(/(?:from\s+|import\()\s*["']([^"']+)["']/g)) {
    const specifier = match[1];
    if ((specifier.startsWith('@/') || specifier.startsWith('.')) && !resolveLocalImport(file, specifier)) {
      missingImports.push(`${path.relative(sourceRoot, file)} -> ${specifier}`);
    }
  }
  for (const match of text.matchAll(/<Icon\s+name="([a-z0-9-]+)"/g)) {
    if (!knownIcons.has(match[1])) unknownIcons.add(match[1]);
  }
}

if (missingImports.length) fail(`Unresolved local imports:\n  ${missingImports.join('\n  ')}`);
if (unknownIcons.size) fail(`Unknown icon names: ${[...unknownIcons].join(', ')}`);

const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'apps', 'web', 'package.json'), 'utf8'));
for (const dependency of ['next', 'react', 'react-dom']) {
  if (!packageJson.dependencies?.[dependency]) fail(`Missing runtime dependency: ${dependency}`);
}

if (process.exitCode) process.exit(process.exitCode);
console.log(`Frontend structure verification passed.`);
console.log(`- ${sourceFiles.length} TypeScript/TSX source files checked`);
console.log(`- ${requiredRoutes.length} required routes present`);
console.log(`- ${knownIcons.size} icon definitions checked`);
console.log(`- local imports resolved`);
