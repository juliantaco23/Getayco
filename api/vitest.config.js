import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_PATH: path.join(os.tmpdir(), `getayco-storage-test-${process.pid}`),
    },
    fileParallelism: false,
    testTimeout: 20000,
    restoreMocks: true,
  },
});
