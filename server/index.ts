import { makeServer } from './app.js';

// Firebase App Hosting sets PORT. Run from the repository root, where dist/ is.
const server = makeServer('dist').listen(Number(process.env.PORT) || 8080);
process.on('SIGTERM', () => server.close(() => process.exit(0)));
