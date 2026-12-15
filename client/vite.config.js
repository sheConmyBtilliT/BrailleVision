import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* The API runs on 4000, the dev server on 5173. Proxying /api keeps the
   client's fetch calls same-origin, so there is no CORS to configure and the
   same relative URLs work in development and in a production build. */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:4000', changeOrigin: true } },

    /* Vite refuses requests whose Host header it does not recognise, which
       is right, but it means a tunnel's hostname is rejected with "Blocked
       request" rather than loading. These are the three services most likely
       to be used here. A tunnel is better pointed at the built app on the
       API port anyway — see README — but this makes tunnelling the dev
       server work too, rather than failing in a way that looks like the
       tunnel's fault. */
    allowedHosts: ['.trycloudflare.com', '.ngrok-free.app', '.ngrok.io', '.loca.lt'],
  },
});
