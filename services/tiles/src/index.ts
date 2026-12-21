import { serve } from '@hono/node-server';
import { createTilesApp, loadTilesConfig } from './app.js';

const config = loadTilesConfig(process.env);
const app = createTilesApp(config);
const port = Number(process.env.TILES_PORT || 8787);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `[bordo-tiles] ouvindo em http://0.0.0.0:${info.port} (source=${config.pmtilesSource || 'não configurado'})`,
  );
});
