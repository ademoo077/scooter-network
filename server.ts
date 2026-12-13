import cluster from 'node:cluster';
import os from 'node:os';
import { register } from 'tsx/esm/api';

register();

// Default 1: TelemetryHub uses in-process WebSocket/maps state.
const desiredWorkers = Number(process.env.WEB_CONCURRENCY || 1);
const cpuCount = Math.max(1, os.availableParallelism?.() ?? os.cpus().length);
const workers = Math.min(4, Math.max(1, desiredWorkers || 1));

if (cluster.isPrimary && workers > 1) {
  console.log(`[cluster] primary ${process.pid} starting ${workers} workers (cpus=${cpuCount})`);
  for (let i = 0; i < workers; i++) cluster.fork();
  cluster.on('exit', (worker, code, signal) => {
    console.error(`[cluster] worker ${worker.process.pid} exited (${signal || code}), restarting`);
    cluster.fork();
  });
} else {
  const { startServer } = await import('./server/app');
  startServer().catch((err) => {
    console.error('Server startup failed:', err);
    process.exit(1);
  });
}
