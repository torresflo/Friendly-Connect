import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import mkcert from 'vite-plugin-mkcert'
import { fileURLToPath, URL } from 'node:url'
// @ts-expect-error - untyped dev tooling, deliberately outside tsconfig's `src` include
import { companionRelay } from './server/plugin.mjs'

/**
 * `npm run dev` is unchanged: localhost, plain http, no certificate.
 *
 * `npm run dev:phones` (mode 'phones') additionally exposes the server on the
 * LAN and puts it behind a locally-trusted certificate. Both are needed for
 * team devices: phones have to reach this machine, and `navigator.wakeLock` -
 * which keeps a team's screen awake - only exists in a secure context.
 *
 * They are separate because mkcert installs a local certificate authority the
 * first time it runs, which on Windows means a UAC prompt. That is a fine
 * thing to opt into before a quiz night, and a bad thing to spring on someone
 * who just wants to edit a question.
 */
export default defineConfig(({ mode }) => {
  const forPhones = mode === 'phones'
  // Vitest loads this file too. mkcert would go hunting for a CA and the relay
  // has no server to attach to, so neither belongs in a test run.
  const underTest = process.env.VITEST === 'true'

  return {
    plugins: [
      react(),
      ...(underTest ? [] : [companionRelay()]),
      ...(forPhones && !underTest ? [mkcert()] : []),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      open: !forPhones,
      // Only reach onto the network when phones are actually expected.
      host: forPhones,
    },
    build: {
      rollupOptions: {
        input: {
          index: fileURLToPath(new URL('./index.html', import.meta.url)),
          // The team device is a separate document, so a phone never downloads
          // the editor, the schema or the game library.
          device: fileURLToPath(new URL('./device.html', import.meta.url)),
          // The player screen is its own window - the host opens it and drags
          // it onto the projector - so it is its own document too.
          player: fileURLToPath(new URL('./player.html', import.meta.url)),
        },
      },
    },
    test: {
      // Engine tests run in node. UI tests opt into jsdom with a
      // `@vitest-environment jsdom` docblock at the top of the file.
      environment: 'node',
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
      // Pins the interface language to English; see the file.
      setupFiles: ['src/test-setup.ts'],
    },
  }
})
