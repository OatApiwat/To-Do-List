// PM2 process file: run deploy.bat (or `pm2 startOrReload ecosystem.config.cjs` after `npm run build`).
// The server also serves the built client, so the whole app runs on one port (PORT in server/.env).
const path = require('node:path');

module.exports = {
  apps: [
    {
      name: 'todolist',
      cwd: path.join(__dirname, 'server'),
      script: 'dist/index.js',
      env: { NODE_ENV: 'production' },
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      max_memory_restart: '500M',
      // Windows has no SIGINT for child processes; PM2 sends a 'shutdown' message instead.
      shutdown_with_message: process.platform === 'win32',
      kill_timeout: 10000,
      time: true,
    },
  ],
};
