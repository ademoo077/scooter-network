import { register } from 'tsx/esm/api';

register();

const { startServer } = await import('./server/app');

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
