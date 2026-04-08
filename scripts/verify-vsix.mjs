import { execFileSync } from 'node:child_process';
import path from 'node:path';

function fail(message) {
  console.error(message);
  process.exit(1);
}

const vsixPath = process.argv[2];

if (!vsixPath) {
  fail('Usage: node scripts/verify-vsix.mjs <path-to-vsix>');
}

const archivePath = path.resolve(vsixPath);
const archiveListing = execFileSync('unzip', ['-Z1', archivePath], {
  encoding: 'utf8',
});
const archiveEntries = archiveListing.split(/\r?\n/).filter(Boolean);

const requiredEntries = ['extension/dist/call-ui/index.html'];

for (const entry of requiredEntries) {
  if (!archiveEntries.includes(entry)) {
    fail(`Missing required VSIX entry: ${entry}`);
  }
}

if (!archiveEntries.some((entry) => entry.startsWith('extension/dist/call-ui/assets/'))) {
  fail('Missing required VSIX directory contents: extension/dist/call-ui/assets/');
}

console.log(`Verified VSIX contains call-ui artifacts: ${archivePath}`);
