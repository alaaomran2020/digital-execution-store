// One reader for the files the drift checks compare byte for byte.
//
// The generators build pages with "\n". On Windows a checkout can hand the same
// page back with "\r\n", and a comparison of the two calls a clean tree drift.
// Normalising on read makes the comparison about content, not about the platform
// that checked the file out. .gitattributes pins new checkouts to LF; this is the
// second line of defence for trees that predate it.
import fs from 'node:fs';

export function normalizeText(text) {
  return String(text).replace(/\r\n/g, '\n');
}

export function readText(file) {
  return normalizeText(fs.readFileSync(file, 'utf8'));
}

export function writeText(file, text) {
  fs.writeFileSync(file, normalizeText(text));
}
