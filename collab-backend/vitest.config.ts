import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
  test: {
    pool: '@cloudflare/vitest-pool-workers',
    poolOptions: {
      workers: {
        main: './src/index.ts',
        isolatedStorage: false,
        wrangler: {
          configPath: './wrangler.toml',
        },
        miniflare: {
          bindings: {
            ADMIN_SECRET: 'admin-secret',
            ENVIRONMENT: 'test',
            JWT_SECRET: 'test-jwt-secret',
            LIVEKIT_API_KEY: 'lk-key',
            LIVEKIT_API_SECRET: 'lk-secret',
            LIVEKIT_SERVER_URL: 'wss://lk.example.com',
          },
        },
      },
    },
    include: ['src/**/*.test.ts', 'test/runtime/**/*.test.ts'],
  },
});
