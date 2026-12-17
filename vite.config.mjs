import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Keep the REACT_APP_ names from the Create React App setup, so existing
  // .env files and the Azure deployment work unchanged.
  envPrefix: ['VITE_', 'REACT_APP_'],
  // The backend's CORS policy allows http://localhost:3000 for development,
  // so the dev server and `npm run preview` both use that port.
  server: { port: 3000, strictPort: true },
  preview: { port: 3000, strictPort: true },
  // The Azure deployment serves the static build from build/.
  build: { outDir: 'build' },
  // jsdom matches the test environment react-scripts used.
  test: { globals: true, environment: 'jsdom' },
});
