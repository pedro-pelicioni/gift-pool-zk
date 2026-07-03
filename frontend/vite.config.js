import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// snarkjs is loaded as a global (public/vendor/snarkjs.min.js) to avoid bundling
// its node-shims. @stellar/stellar-sdk needs a Buffer global (set in main.jsx).
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, host: true },
  define: { global: "globalThis" },
  resolve: { alias: { buffer: "buffer/" } },
  optimizeDeps: { include: ["buffer", "@stellar/stellar-sdk"] },
});
