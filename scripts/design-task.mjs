import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDesignTaskStore } from './design-task-store.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.join(repo, 'examples/arcloom-customer');
const directory = path.join(root, '.dev-inspector/tasks');
const [command = 'list', id, resultFile] = process.argv.slice(2);
try {
  const guidance = JSON.parse(fs.readFileSync(path.join(directory, 'guidance.json'), 'utf8'));
  const store = createDesignTaskStore({ directory, sourceFile: path.join(root, 'src/pages/customer-list.tsx'), guidance });
  let result;
  if (command === 'list') result = store.list().map(({ id, status, createdAt, targets }) => ({ id, status, createdAt, targets }));
  else if (command === 'read') result = store.read(id);
  else if (command === 'start') result = store.start(id);
  else if (command === 'report') result = store.report(id, JSON.parse(fs.readFileSync(path.resolve(resultFile), 'utf8')));
  else if (command === 'attach') result = store.attach(id, resultFile, path.resolve(process.argv[5]));
  else throw new Error('用法：node scripts/design-task.mjs list | read <id> | start <id> | report <id> <结果.json> | attach <id> before|after <原生截图>');
  console.log(JSON.stringify(result, null, 2));
} catch (error) { console.error(error.message); process.exitCode = 1; }
