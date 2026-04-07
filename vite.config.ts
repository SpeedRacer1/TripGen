import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  root: '.', // Source files are in the root, not a 'src' folder
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  define: {
    'process.env': {}
  },
  server: {
    port: 3000
  }
});