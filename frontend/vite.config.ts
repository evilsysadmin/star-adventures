import { defineConfig, searchForWorkspaceRoot } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash } from 'node:crypto';
import { makeNotes } from './src/playerReleaseNotes.mjs';

const requestedBuildId = String(process.env.VITE_BUILD_SHA ?? '').trim().toLowerCase();
if (requestedBuildId && !/^[a-f0-9]{40}$/.test(requestedBuildId)) {
  throw new Error('VITE_BUILD_SHA must be the exact 40-character source commit SHA');
}
const buildId = requestedBuildId || randomBytes(20).toString('hex');
const notes = makeNotes(buildId);
const release = { build: buildId, player_notes: { sha256: createHash('sha256').update(notes).digest('hex'), bytes: Buffer.byteLength(notes) } };
const repoRoot = fileURLToPath(new URL('../', import.meta.url));

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(buildId) },
  plugins: [react(), {
    name: 'build-version',
    configureServer(server) {
      server.middlewares.use('/release.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify(release));
      });
      server.middlewares.use('/release-notes.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(notes);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'release.json', source: JSON.stringify(release) });
      this.emitFile({ type: 'asset', fileName: 'release-notes.json', source: notes });
    },
  }],
  server: {
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), repoRoot] },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
