import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import {build as viteBuild, defineConfig} from 'vite';

function packDistToItchZips(rootDir: string): void {
  const distDir = path.resolve(rootDir, 'dist');
  if (!fs.existsSync(distDir)) return;
  const zip = new AdmZip();
  zip.addLocalFolder(distDir);
  const buf = zip.toBuffer();
  for (const name of ['itch-build.zip', 'realm-of-pixelmancers-itch.zip']) {
    const target = path.resolve(rootDir, name);
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, target);
  }
}

function getLatestSourceMtimeMs(rootDir: string): number {
  let latest = 0;
  const checkFile = (p: string) => {
    try {
      const st = fs.statSync(p);
      if (st.mtimeMs > latest) latest = st.mtimeMs;
    } catch {
      // ignore missing optional files
    }
  };
  const walkDir = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkDir(full);
      } else if (entry.isFile()) {
        checkFile(full);
      }
    }
  };
  walkDir(path.resolve(rootDir, 'src'));
  walkDir(path.resolve(rootDir, 'public'));
  checkFile(path.resolve(rootDir, 'index.html'));
  checkFile(path.resolve(rootDir, 'package.json'));
  checkFile(path.resolve(rootDir, 'vite.config.ts'));
  checkFile(path.resolve(rootDir, 'metadata.json'));
  return latest;
}

let activeItchRebuild: Promise<void> | null = null;

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Automatically regenerate itch-build.zip after every production build.
      {
        name: 'build-itch-zip',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          packDistToItchZips(__dirname);
        },
      },
      {
        name: 'serve-itch-zip',
        apply: 'serve',
        configureServer(server) {
          const ensureFreshItchZip = async () => {
            const zipPath = path.resolve(__dirname, 'itch-build.zip');
            const zipMtime = fs.existsSync(zipPath) ? fs.statSync(zipPath).mtimeMs : 0;
            const latestSrcMtime = getLatestSourceMtimeMs(__dirname);
            if (zipMtime === 0 || latestSrcMtime > zipMtime) {
              if (!activeItchRebuild) {
                activeItchRebuild = viteBuild({
                  configFile: path.resolve(__dirname, 'vite.config.ts'),
                  logLevel: 'silent',
                })
                  .then(() => {
                    packDistToItchZips(__dirname);
                  })
                  .finally(() => {
                    activeItchRebuild = null;
                  });
              }
              await activeItchRebuild;
            }
          };

          const serveZip = (filename: string) => async (_req: unknown, res: any, next: () => void) => {
            try {
              await ensureFreshItchZip();
              const zipPath = path.resolve(__dirname, 'itch-build.zip');
              if (!fs.existsSync(zipPath)) {
                next();
                return;
              }
              const stat = fs.statSync(zipPath);
              res.setHeader('Content-Type', 'application/zip');
              res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
              res.setHeader('Content-Length', String(stat.size));
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
              res.setHeader('Pragma', 'no-cache');
              fs.createReadStream(zipPath).pipe(res);
            } catch (err) {
              console.error('Failed to prepare fresh itch-build.zip:', err);
              res.statusCode = 500;
              res.end('Failed to build itch-build.zip');
            }
          };
          server.middlewares.use('/itch-build.zip', serveZip('itch-build.zip'));
          server.middlewares.use('/realm-of-pixelmancers-itch.zip', serveZip('realm-of-pixelmancers-itch.zip'));

          const serveMedia = (filename: string, contentType: string) => (req: any, res: any, next: () => void) => {
            const filePath = path.resolve(__dirname, filename);
            if (!fs.existsSync(filePath)) {
              next();
              return;
            }
            const stat = fs.statSync(filePath);
            res.setHeader('Content-Type', contentType);
            res.setHeader('X-Content-Type-Options', 'nosniff');
            res.setHeader('Accept-Ranges', 'bytes');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            res.setHeader('Pragma', 'no-cache');

            const range = req?.headers?.range;
            if (typeof range === 'string' && range.startsWith('bytes=')) {
              const parts = range.replace(/bytes=/, '').split('-');
              const start = Number(parts[0]) || 0;
              const end = parts[1] ? Math.min(stat.size - 1, Number(parts[1])) : stat.size - 1;
              if (start >= 0 && start <= end && end < stat.size) {
                res.statusCode = 206;
                res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
                res.setHeader('Content-Length', String(end - start + 1));
                fs.createReadStream(filePath, { start, end }).pipe(res);
                return;
              }
            }
            res.setHeader('Content-Length', String(stat.size));
            fs.createReadStream(filePath).pipe(res);
          };
          server.middlewares.use('/itch-cover.gif', serveMedia('itch-cover.gif', 'image/gif'));
          server.middlewares.use('/realm-of-the-abyss-trailer.mp4', serveMedia('realm-of-the-abyss-trailer.mp4', 'video/mp4'));
        },
        transformIndexHtml() {
          return [
            {
              tag: 'div',
              attrs: {
                id: 'ais-itch-dl-bar',
                style:
                  'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:6px;white-space:nowrap;background:rgba(15,23,42,0.95);border:1px solid #f59e0b;padding:5px 10px;font-family:system-ui,sans-serif;font-size:12px;color:#fef3c7;box-shadow:0 8px 24px rgba(0,0,0,0.6);',
              },
              children: [
                {
                  tag: 'button',
                  attrs: {
                    id: 'ais-itch-dl-btn',
                    type: 'button',
                    style:
                      'background:#f59e0b;color:#090b10;border:none;padding:4px 10px;font-weight:700;cursor:pointer;font-size:12px;',
                  },
                  children: 'Download itch-build.zip',
                },
                {
                  tag: 'button',
                  attrs: {
                    id: 'ais-itch-gif-btn',
                    type: 'button',
                    style:
                      'background:#7e22ce;color:#f3e8ff;border:none;padding:4px 9px;font-weight:700;cursor:pointer;font-size:12px;',
                  },
                  children: 'Cover GIF',
                },
                {
                  tag: 'button',
                  attrs: {
                    id: 'ais-itch-mp4-btn',
                    type: 'button',
                    style:
                      'background:#0284c7;color:#e0f2fe;border:none;padding:4px 9px;font-weight:700;cursor:pointer;font-size:12px;',
                  },
                  children: 'Trailer MP4',
                },
                {
                  tag: 'button',
                  attrs: {
                    id: 'ais-itch-dl-close',
                    type: 'button',
                    title: 'Hide',
                    style:
                      'background:transparent;color:#94a3b8;border:none;cursor:pointer;font-size:13px;padding:2px 4px;',
                  },
                  children: '✕',
                },
              ],
              injectTo: 'body',
            },
            {
              tag: 'script',
              children: `
                (function () {
                  var bar = document.getElementById('ais-itch-dl-bar');
                  var closeBtn = document.getElementById('ais-itch-dl-close');
                  if (closeBtn && bar) {
                    closeBtn.addEventListener('click', function () { bar.style.display = 'none'; });
                  }

                  function wireBlobDownload(btnId, urlPath, fileName, mimeType, idleLabel, busyLabel, checkHeader) {
                    var btn = document.getElementById(btnId);
                    if (!btn) return;
                    btn.addEventListener('click', function (ev) {
                      if (ev && ev.preventDefault) ev.preventDefault();
                      btn.disabled = true;
                      btn.textContent = busyLabel;
                      fetch(urlPath + '?t=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
                        .then(function (r) {
                          if (!r.ok) throw new Error('HTTP ' + r.status);
                          return r.arrayBuffer();
                        })
                        .then(function (buf) {
                          var bytes = new Uint8Array(buf);
                          if (!checkHeader(bytes)) {
                            throw new Error('Unexpected response format instead of ' + fileName);
                          }
                          var blob = new Blob([buf], { type: mimeType });
                          var url = URL.createObjectURL(blob);
                          var a = document.createElement('a');
                          a.style.display = 'none';
                          a.href = url;
                          a.download = fileName;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          setTimeout(function () { URL.revokeObjectURL(url); }, 15000);
                          btn.textContent = 'Saved!';
                          setTimeout(function () { btn.disabled = false; btn.textContent = idleLabel; }, 2200);
                        })
                        .catch(function (err) {
                          btn.disabled = false;
                          btn.textContent = 'Retry ' + idleLabel;
                          console.error(fileName + ' download failed:', err);
                        });
                    });
                  }

                  wireBlobDownload(
                    'ais-itch-dl-btn',
                    './itch-build.zip',
                    'itch-build.zip',
                    'application/zip',
                    'Download itch-build.zip',
                    'Building zip...',
                    function (b) { return b.length > 4 && b[0] === 0x50 && b[1] === 0x4b; }
                  );
                  wireBlobDownload(
                    'ais-itch-gif-btn',
                    './itch-cover.gif',
                    'itch-cover.gif',
                    'image/gif',
                    'Cover GIF',
                    'Downloading GIF...',
                    function (b) { return b.length > 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38; }
                  );
                  wireBlobDownload(
                    'ais-itch-mp4-btn',
                    './realm-of-the-abyss-trailer.mp4',
                    'realm-of-the-abyss-trailer.mp4',
                    'video/mp4',
                    'Trailer MP4',
                    'Downloading MP4...',
                    function (b) { return b.length > 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70; }
                  );
                })();
              `,
              injectTo: 'body',
            },
          ];
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'peerjs',
      ],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
