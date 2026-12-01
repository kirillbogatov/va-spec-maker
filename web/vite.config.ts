import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

// Версия демо-проекта = хэш его исходника: правка core/src/demo.ts сама меняет версию, и сохранённое демо обновляется
const demoVersion = createHash('sha1').update(readFileSync(path.resolve(import.meta.dirname, '../core/src/demo.ts'))).digest('hex').slice(0, 12);

export default defineConfig(({ mode }) => ({
  base: process.env.BASE_PATH ?? '/',
  define: { __DEMO_VERSION__: JSON.stringify(demoVersion) },
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@va/core': path.resolve(import.meta.dirname, '../core/src/index.ts'), '@': path.resolve(import.meta.dirname, './src') } },
  // dev:server: запросы /api идут на сервер из server/ (npm run start:server, порт VA_SERVER_PORT или 8080).
  server: { port: 5173, proxy: mode === 'server' ? { '/api': `http://localhost:${process.env.VA_SERVER_PORT ?? 8080}` } : undefined },
  build: {
    // Серверная сборка лежит отдельно, чтобы её нельзя было спутать с обычной (данные в браузере).
    outDir: mode === 'server' ? 'dist-server' : 'dist',
    rolldownOptions: {
      output: {
        // Библиотеки отдельно от кода приложения: обновление приложения не сбрасывает их кэш в браузере.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/, priority: 3 },
            { name: 'ui', test: /node_modules[\\/](@base-ui|@floating-ui|sonner|lucide-react|tailwind-merge|clsx|class-variance-authority)[\\/]/, priority: 2 },
          ],
        },
      },
    },
    // ELK (раскладка схемы) — один неделимый модуль ~1,4 МБ; грузится только при открытии схемы.
    chunkSizeWarningLimit: 1500,
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
}));
