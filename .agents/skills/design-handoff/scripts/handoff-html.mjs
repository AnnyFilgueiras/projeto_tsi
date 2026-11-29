#!/usr/bin/env node
// Converts prototype HTML between the published page form and the form kept in the repo.
//
//   pull  <downloaded.html> <repo.html>   strip the viewer shell and tool-only meta tags, write repo copy
//   check <downloaded.html> <repo.html>   same transform, compare only (exit 0 equal, 1 different, no write)
//   push  <repo.html> <publish.html>      re-add the tool-only meta tags so the page renders as before
//   sha   <repo.html>                     print the hash recorded at pull time (detects local edits since then)
//
// The publishing tool wraps every page in its own document skeleton on line 1 and a closing
// `</body></html>`; the repo keeps only the authored source, so diffs show real design changes.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SHELL_HEAD = /^<!doctype html><html><head><meta charset=utf8><meta name=viewport[^\n]*?<\/style><\/head><body>\r?\n/i;
const SHELL_TAIL = /\r?\n?<\/body><\/html>\s*$/i;
// Viewer-only hints: harmless for browsers, but they name the tool, which the repo policy keeps out of versioned files.
const TOOL_META = /^[ \t]*<meta name="claude:[^"]*" content="[^"]*">\r?\n/gim;
const VIEWPORT_HINT = '<meta name="claude:viewport-fit-sides" content="cover">';

function toRepoForm(html) {
  return html.replace(SHELL_HEAD, '').replace(SHELL_TAIL, '').replace(TOOL_META, '').replace(/\s*$/, '\n');
}

function toPublishForm(html) {
  if (html.includes(VIEWPORT_HINT)) return html;
  return html.replace(/(<\/title>\r?\n)/i, `$1${VIEWPORT_HINT}\n`);
}

const sha = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);
const normalize = (text) => text.replace(/[ \t]+$/gm, '').replace(/\r\n/g, '\n');

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

const [mode, from, to] = process.argv.slice(2);
if (!['pull', 'check', 'push', 'sha'].includes(mode) || !from || (mode !== 'sha' && !to)) {
  console.error('usage: handoff-html.mjs pull|check|push <from> <to> | sha <file>');
  process.exit(2);
}

const source = readFileSync(from, 'utf8');

if (mode === 'sha') {
  console.log(sha(source));
  process.exit(0);
}

if (mode === 'push') {
  write(to, toPublishForm(source));
  console.log(`push ${to} sha=${sha(source)}`);
  process.exit(0);
}

const repoForm = toRepoForm(source);

if (mode === 'pull') {
  write(to, repoForm);
  console.log(`pull ${to} sha=${sha(repoForm)} lines=${repoForm.split('\n').length - 1}`);
  process.exit(0);
}

let current = '';
try {
  current = readFileSync(to, 'utf8');
} catch {
  console.log(`check ${to} missing`);
  process.exit(1);
}
const equal = normalize(current) === normalize(repoForm);
console.log(`check ${to} ${equal ? 'equal' : 'different'} remote=${sha(repoForm)} local=${sha(current)}`);
process.exit(equal ? 0 : 1);
