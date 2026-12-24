import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/database.js';

const { port, databasePath, ...settings } = loadConfig(process.env);
const db = openDatabase(databasePath);

const server = createApp(db, settings).listen(port, (error) => {
  if (error) {
    console.error('Server failed to start:', error);
    db.$client.close();
    process.exitCode = 1;
    return;
  }
  console.log(`Server listening on port ${port}`);
});

const SHUTDOWN_GRACE_MS = 10_000;

function shutdown(signal: NodeJS.Signals) {
  console.log(`${signal} received, stopping`);
  // Waits for requests in progress, then closes the database.
  server.close(() => {
    db.$client.close();
    console.log('Server stopped');
  });
  // An open client connection must not block the stop forever.
  setTimeout(() => server.closeAllConnections(), SHUTDOWN_GRACE_MS).unref();
}

// Handled once, so a second Ctrl+C ends the process immediately.
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
