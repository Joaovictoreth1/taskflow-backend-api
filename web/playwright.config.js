import { defineConfig, devices } from '@playwright/test';
import { resolve } from 'node:path';

const port = 8317;
const URL = 'http://127.0.0.1:' + port;
const python = process.env.TASKFLOW_PYTHON
  ? JSON.stringify(resolve(process.env.TASKFLOW_PYTHON))
  : 'python';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  forbidOnly: Boolean(process.env.CI),
  workers: 1,
  use: {
    baseURL: URL,
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: python + ' web/tests/serve_api.py ' + port,
    cwd: '..',
    url: URL + '/health',
    reuseExistingServer: false,
    env: { PYTHONUNBUFFERED: '1' },
  },
});
