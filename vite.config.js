import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const fontLicense = readFileSync(new URL('./src/assets/OFL.txt', import.meta.url), 'utf8');

export default defineConfig({
  base: './',
  plugins: [
    viteSingleFile(),
    {
      name: 'bundle-font-license',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler: (html) => html.replace('</body>', '<!-- Archivo font license\n' + fontLicense + '\n-->\n</body>'),
      },
    },
  ],
});
