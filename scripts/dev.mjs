import { spawn } from 'node:child_process';

const processes = [
  {
    name: 'api',
    command: 'npm',
    args: ['run', 'dev', '--workspace=apps/api'],
  },
  {
    name: 'web',
    command: 'npm',
    args: ['run', 'dev', '--workspace=apps/web'],
  },
];

const children = [];
let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) {
      child.kill(signal);
    }
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

for (const proc of processes) {
  const child = spawn(proc.command, proc.args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });

  child.stdout.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (const line of lines) {
      if (line.length > 0) {
        process.stdout.write(`[${proc.name}] ${line}\n`);
      }
    }
  });

  child.stderr.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (const line of lines) {
      if (line.length > 0) {
        process.stderr.write(`[${proc.name}] ${line}\n`);
      }
    }
  });

  child.on('exit', (code) => {
    if (!shuttingDown && code !== 0 && code !== null) {
      console.error(`[${proc.name}] berhenti dengan kode ${code}`);
      shutdown('SIGTERM');
      process.exitCode = code;
    }
  });

  children.push(child);
}
