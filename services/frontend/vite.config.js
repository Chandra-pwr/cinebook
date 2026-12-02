import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // [LOCAL DEV BACKEND URL] Change this target if api-gateway runs on a different host/port
      '/api': 'http://localhost:3000',
    },
  },
});
