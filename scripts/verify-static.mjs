import { existsSync } from 'node:fs';
const req = ['public/index.html','public/css/styles.css','public/css/admin.css','public/js/config.js','public/js/storefront.js','public/js/timezones.js','public/js/admin-common.js','public/js/chef.js','public/js/med-link.js','public/887chef999/index.html','public/887med-link999/index.html','public/manifest.webmanifest','public/sw.js','public/pwa-192x192.png','public/pwa-512x512.png','public/pwa-maskable-512x512.png','public/apple-touch-icon.png'];
const miss = req.filter((f) => !existsSync(f));
if (miss.length) { console.error('Missing:', miss.join(', ')); process.exit(1); }
console.log('static assets OK');
