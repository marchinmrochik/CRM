import type { NextConfig } from 'next';

const contentPolicy = (scripts: string) =>
  `default-src 'self'; script-src ${scripts}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`;
// Speech recognition runs WebAssembly in several threads, which these headers allow.
const speechHeaders = [
  {
    key: 'Content-Security-Policy',
    value: contentPolicy("'self' 'unsafe-inline' 'wasm-unsafe-eval'"),
  },
  { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
];
const config: NextConfig = {
  poweredByHeader: false,
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
          },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          {
            key: 'Content-Security-Policy',
            value: contentPolicy("'self' 'unsafe-inline'"),
          },
        ],
      },
      // The later rule wins. Only these screens may use the microphone.
      ...['/preparation/interview/:id/voice', '/preparation/english/practice/voice'].map(
        (source) => ({
          source,
          headers: [
            ...speechHeaders,
            {
              key: 'Permissions-Policy',
              value: 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()',
            },
          ],
        }),
      ),
      { source: '/build/speech/:path*', headers: speechHeaders },
    ];
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:43171'}/api/:path*`,
      },
    ];
  },
};
export default config;
