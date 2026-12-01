import { startServer } from './server/app';

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
