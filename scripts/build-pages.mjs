import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = process.cwd();
const backupRoot = path.join(root, '.pages-export-backup');
const nextDir = path.join(root, '.next');
const outDir = path.join(root, 'out');

const targets = [
  { src: path.join(root, 'src', 'app', 'api'), dst: path.join(backupRoot, 'api') },
  { src: path.join(root, 'tests'), dst: path.join(backupRoot, 'tests') },
];

// Recover if a previous interrupted run left backup files behind
for (const { src, dst } of targets) {
  if (fs.existsSync(dst) && !fs.existsSync(src)) {
    fs.renameSync(dst, src);
  }
}

const moved = [];

try {
  if (fs.existsSync(nextDir)) {
    fs.rmSync(nextDir, { recursive: true, force: true });
  }
  if (fs.existsSync(outDir)) {
    fs.rmSync(outDir, { recursive: true, force: true });
  }

  fs.mkdirSync(backupRoot, { recursive: true });
  for (const entry of targets) {
    if (fs.existsSync(entry.src)) {
      fs.renameSync(entry.src, entry.dst);
      moved.push(entry);
    }
  }

  execSync('npx next build', {
    stdio: 'inherit',
    env: {
      ...process.env,
      STATIC_EXPORT: 'true',
    },
  });

  if (fs.existsSync(outDir)) {
    fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
  }
} finally {
  for (const entry of moved.reverse()) {
    if (fs.existsSync(entry.dst)) {
      fs.renameSync(entry.dst, entry.src);
    }
  }
  if (fs.existsSync(backupRoot)) {
    fs.rmSync(backupRoot, { recursive: true, force: true });
  }
}
