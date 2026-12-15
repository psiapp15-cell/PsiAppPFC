import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Cabeçalhos de segurança do front (etapa 5). Valem no `vite preview` (build de
 * produção servido localmente) e servem de modelo para a hospedagem: copie para
 * o `_headers`/`vercel.json`/Nginx do provedor (docs/seguranca.md).
 *
 * - style-src 'unsafe-inline': o Mantine injeta <style> com as variáveis do tema.
 * - script-src 'self': nenhum script inline (o tema usa public/theme-init.js).
 * - connect-src: só a própria origem e a API (VITE_API_URL).
 */
export function securityHeaders(apiUrl: string): Record<string, string> {
  // VITE_API_URL relativa (proxy no mesmo domínio): 'self' basta.
  const apiOrigin = /^https?:\/\/[^/]+/i.exec(apiUrl)?.[0] ?? '';
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: https://images.unsplash.com",
    `connect-src 'self'${apiOrigin ? ` ${apiOrigin}` : ''}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
  return {
    'Content-Security-Policy': csp,
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  return {
    plugins: [react()],
    server: {
      port: 5173,
      open: true,
    },
    preview: {
      headers: securityHeaders(env.VITE_API_URL ?? 'http://localhost:3333/api'),
    },
    build: {
      // Sem source maps públicos em produção (não expõe o código-fonte original).
      sourcemap: false,
    },
  };
});
