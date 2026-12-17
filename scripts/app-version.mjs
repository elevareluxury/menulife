#!/usr/bin/env node
// Sube la versión de la app en Android e iPhone a la vez (las tiendas piden un número de
// compilación siempre mayor). Uso:
//   npm run app:version            → muestra la versión actual
//   npm run app:version -- patch   → 1.0.0 → 1.0.1 y compilación +1 (también minor / major)
//   npm run app:version -- 1.2.0   → esa versión y compilación +1
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const GRADLE = 'android/app/build.gradle';
export const PBXPROJ = 'ios/App/App.xcodeproj/project.pbxproj';

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/** Lee versión y compilación de los dos proyectos; falla si no coinciden. */
export function readVersions(gradle, pbx) {
  const name = gradle.match(/versionName "([^"]+)"/)?.[1];
  const code = Number(gradle.match(/versionCode (\d+)/)?.[1]);
  const marketing = [...pbx.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1].trim());
  const builds = [...pbx.matchAll(/CURRENT_PROJECT_VERSION = (\d+);/g)].map((m) => Number(m[1]));
  if (!name || !code || !marketing.length || !builds.length) throw new Error('No encontré la versión en los proyectos.');
  if (new Set(marketing).size > 1 || marketing[0] !== name) {
    throw new Error(`Las versiones no coinciden: Android ${name}, iPhone ${marketing.join(', ')}.`);
  }
  return { version: name, build: Math.max(code, ...builds) };
}

/** Calcula la versión nueva: patch | minor | major | x.y.z (nunca menor que la actual). */
export function nextVersion(current, arg) {
  const m = current.match(SEMVER);
  if (!m) throw new Error(`Versión actual inválida: ${current}`);
  const [maj, min, pat] = m.slice(1).map(Number);
  if (arg === 'patch') return `${maj}.${min}.${pat + 1}`;
  if (arg === 'minor') return `${maj}.${min + 1}.0`;
  if (arg === 'major') return `${maj + 1}.0.0`;
  const n = String(arg ?? '').match(SEMVER);
  if (!n) throw new Error('Usá patch, minor, major o una versión como 1.2.0.');
  const cmp = n.slice(1).map(Number);
  const older = cmp[0] < maj || (cmp[0] === maj && (cmp[1] < min || (cmp[1] === min && cmp[2] < pat)));
  if (older) throw new Error(`La versión ${arg} es menor que la actual (${current}).`);
  return arg;
}

/** Escribe versión y compilación en los textos de los dos proyectos. */
export function applyVersions(gradle, pbx, version, build) {
  return {
    gradle: gradle
      .replace(/versionName "[^"]+"/, `versionName "${version}"`)
      .replace(/versionCode \d+/, `versionCode ${build}`),
    pbx: pbx
      .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`)
      .replace(/CURRENT_PROJECT_VERSION = \d+;/g, `CURRENT_PROJECT_VERSION = ${build};`),
  };
}

function main() {
  const gPath = path.join(ROOT, GRADLE);
  const pPath = path.join(ROOT, PBXPROJ);
  const gradle = readFileSync(gPath, 'utf8');
  const pbx = readFileSync(pPath, 'utf8');
  const cur = readVersions(gradle, pbx);
  const arg = process.argv[2];
  if (!arg) {
    console.log(`Versión ${cur.version} (compilación ${cur.build})`);
    return;
  }
  const version = nextVersion(cur.version, arg);
  const build = cur.build + 1;
  const out = applyVersions(gradle, pbx, version, build);
  writeFileSync(gPath, out.gradle);
  writeFileSync(pPath, out.pbx);
  console.log(`Versión ${version} (compilación ${build}) en Android e iPhone.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(e.message); process.exit(1); }
}
