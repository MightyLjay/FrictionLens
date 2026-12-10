// Turns the last lines of a log file into an error annotation on the GitHub Actions run, so a
// failure can be read without opening the job log: node .github/annotate-log.mjs "<title>" <file> [lines]
import { readFileSync } from 'node:fs';

const [title, file, count = '40'] = process.argv.slice(2);
let text = '';
try {
  text = readFileSync(file, 'utf8');
} catch {
  text = `(no log at ${file})`;
}
const tail = text.replace(/\r/g, '').trimEnd().split('\n').slice(-Number(count)).join('\n');
const escape = (s) => s.replace(/%/g, '%25').replace(/\n/g, '%0A');
console.log(`::error title=${escape(title).replace(/[:,]/g, ' ')}::${escape(tail)}`);
