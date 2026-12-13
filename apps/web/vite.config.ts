import { createHash } from 'node:crypto';
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Điền mã bản dựng vào `sw.js` (băm danh sách file trong /assets): mỗi bản dựng một kho vỏ ứng dụng riêng. */
function serviceWorkerBuildId(): Plugin {
  let outDir = 'dist';
  return {
    name: 'exam-sw-build-id',
    apply: 'build',
    configResolved: (config) => {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const file = join(outDir, 'sw.js');
      const assets = readdirSync(join(outDir, 'assets')).sort().join('\n');
      const id = createHash('sha256').update(assets).digest('hex').slice(0, 12);
      writeFileSync(file, readFileSync(file, 'utf8').replaceAll('__BUILD_ID__', id));
    },
  };
}

const apiTarget = process.env.API_URL ?? 'http://localhost:3000';

/**
 * Tiêu đề bảo vệ của máy chủ web thật, đọc từ chính file nginx để máy chủ xem trước (E2E) chạy dưới cùng chính sách. Biến của
 * nginx được thay bằng giá trị thử: không có đoạn mã nào được chèn nên nonce chỉ cần có mặt.
 */
function securityHeaders(): Record<string, string> {
  const file = join(import.meta.dirname, '../../infra/containers/security-headers.conf');
  const lines = readFileSync(file, 'utf8').matchAll(/^add_header (\S+) "(.*)" always;$/gm);
  return Object.fromEntries(
    [...lines].map(([, name, value]) => [
      name as string,
      (value as string)
        .replaceAll('$request_id', 'xem-truoc')
        .replaceAll('wss://$host', 'ws://localhost:4173'),
    ]),
  );
}

/** ĐO THỬ (Q599): RC=babel-annotation | babel-infer | oxc-annotation | oxc-infer; bỏ trống là không bật. */
const rc = process.env.RC ?? '';
const [rcEngine, rcMode] = rc.split('-') as [string, 'annotation' | 'infer'];
const compilerPlugins =
  rcEngine === 'babel'
    ? [
        react(),
        babel({
          presets: [
            reactCompilerPreset({
              compilationMode: rcMode,
              ...(process.env.RC_LOG && {
                logger: {
                  logEvent: (
                    file: string | null,
                    e: { kind: string; fnName?: string | null; reason?: string; detail?: unknown },
                  ) =>
                    appendFileSync(
                      process.env.RC_LOG as string,
                      `${JSON.stringify({ file, kind: e.kind, fn: e.fnName, detail: String((e as { detail?: { reason?: string } }).detail?.reason ?? e.reason ?? '') })}\n`,
                    ),
                },
              }),
            } as Parameters<typeof reactCompilerPreset>[0]),
          ],
        }),
      ]
    : rcEngine === 'oxc'
      ? [react({ compiler: { compilationMode: rcMode } })]
      : [react()];

export default defineConfig({
  plugins: [
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    ...compilerPlugins,
    tailwindcss(),
    serviceWorkerBuildId(),
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': apiTarget,
      '/ws': { target: apiTarget, ws: true },
    },
  },
  preview: {
    port: 4173,
    headers: securityHeaders(),
    proxy: { '/api': apiTarget, '/ws': { target: apiTarget, ws: true } },
  },
});
