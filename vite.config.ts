import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // dist 정리는 npm prebuild(scripts/clean-dist.mjs)가 맡는다 — Windows 한글 경로 rmSync 문제 회피
  build: { emptyOutDir: false },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
