# Worker de copia de seguridad

Guarda Mis logros y los ajustes bajo un código de 8 letras/números que inventa
cada tablet. Lo usa `js/respaldo.js`.

## Puesta en marcha (una sola vez)

1. En Cloudflare: *My Profile → API Tokens → Create Token → "Edit Cloudflare Workers"*.
2. En GitHub, en el repo: *Settings → Secrets and variables → Actions*, crear
   `CLOUDFLARE_API_TOKEN` (el token) y `CLOUDFLARE_ACCOUNT_ID` (está en la
   página principal de Workers & Pages de Cloudflare).
3. Correr el workflow "Worker de copia de seguridad" (o hacer push a main tocando `worker/`).
4. Poner la dirección del Worker (`https://sudoku-respaldo.<subdominio>.workers.dev`)
   en `BACKUP_URL` de `js/respaldo.js` y publicar.

## Tests

`npm test` (desde la raíz) corre también `worker/test/`.
