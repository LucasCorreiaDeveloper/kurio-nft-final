import react from '@vitejs/plugin-react'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@', replacement: path.resolve(__dirname, 'src') },
      // O engine.io-client usa o pacote `ws` em Node. Os testes simulam um navegador (jsdom + WebSocket interceptado
      // pelo MSW), então reproduzimos aqui o mapeamento do campo "browser" do pacote.
      { find: /^(\.\/.*)\.node\.js$/, replacement: '$1.js' },
    ],
  },
  test: {
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost/' } },
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    testTimeout: 15000,
    css: false,
    server: { deps: { inline: [/engine\.io-client/, /socket\.io-client/] } },
  },
})
