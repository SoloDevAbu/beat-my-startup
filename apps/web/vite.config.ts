import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // The API must see the address in the browser, because login checks and links use it.
    proxy: {
      '/api': { target: 'http://localhost:8787', changeOrigin: false },
      '/my-data': { target: 'http://localhost:8787', changeOrigin: false },
    },
  },
});
