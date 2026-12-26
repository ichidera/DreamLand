import { readFile } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { extname, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const DEFAULT_SITE_URL = 'https://ichidera.github.io/DreamLand/';
const SITE_URL_TOKEN = '__SITE_URL__';

function normalizeBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function normalizeSiteUrl(raw: string | undefined): string {
  let url: URL;
  try {
    url = new URL((raw ?? '').trim() || DEFAULT_SITE_URL);
  } catch {
    url = new URL(DEFAULT_SITE_URL);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    url = new URL(DEFAULT_SITE_URL);
  }
  url.hash = '';
  url.search = '';
  if (!url.pathname.endsWith('/')) url.pathname = `${url.pathname}/`;
  return url.href;
}

function siteMetadataPlugin(siteUrl: string) {
  return {
    name: 'dreamland-site-metadata',
    transformIndexHtml(html: string) {
      return html.split(SITE_URL_TOKEN).join(siteUrl);
    },
  };
}

function isPageRequest(request: IncomingMessage): boolean {
  if (request.method !== 'GET') return false;
  const pathname = (request.url ?? '').split('?')[0];
  return extname(pathname) === '';
}

function helpfulNotFoundPlugin(): Plugin {
  return {
    name: 'dreamland-helpful-404',
    configureServer(server) {
      return () => {
        server.middlewares.use(async (request, response, next) => {
          if (!isPageRequest(request)) return next();
          try {
            const source = await readFile(resolve(process.cwd(), '404.html'), 'utf8');
            const html = await server.transformIndexHtml('/404.html', source);
            response.statusCode = 404;
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.end(html);
          } catch {
            next();
          }
        });
      };
    },
    configurePreviewServer(server) {
      return () => {
        server.middlewares.use(async (request, response, next) => {
          if (!isPageRequest(request)) return next();
          try {
            const html = await readFile(
              resolve(server.config.root, server.config.build.outDir, '404.html'),
              'utf8',
            );
            response.statusCode = 404;
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.end(html);
          } catch {
            next();
          }
        });
      };
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const base = normalizeBasePath(process.env.VITE_BASE_PATH ?? env.VITE_BASE_PATH);
  const siteUrl = normalizeSiteUrl(process.env.VITE_SITE_URL ?? env.VITE_SITE_URL);
  return {
    // GitHub Pages serves project sites under /<repository>/, while local dev
    // and root-domain hosting use '/'. Keep public asset URLs base-relative.
    base,
    // Home, planner, legal pages and 404 are separate static pages, so missing
    // paths must return a real 404 rather than falling back to the app shell.
    appType: 'mpa',
    plugins: [react(), siteMetadataPlugin(siteUrl), helpfulNotFoundPlugin()],
    build: {
      target: 'es2022',
      rollupOptions: {
        input: {
          home: resolve(process.cwd(), 'index.html'),
          planner: resolve(process.cwd(), 'app/index.html'),
          privacy: resolve(process.cwd(), 'legal/privacy/index.html'),
          terms: resolve(process.cwd(), 'legal/terms/index.html'),
          contribution: resolve(process.cwd(), 'legal/contribution/index.html'),
          notFound: resolve(process.cwd(), '404.html'),
        },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  };
});
