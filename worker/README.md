# Worker de copia de seguridad

Guarda Mis logros y los ajustes bajo un código de 12 letras/números. Lo usa
`js/respaldo.js`, sin nada visible en la app: se activa abriendo una vez en la
tablet el link de rescate `https://pasqualino.github.io/sudoku/#r=CODIGO`, y si
se borran los datos se abre el mismo link.

Para armar un código nuevo: `node -e "import('./js/respaldo.js').then(m=>console.log(m.newCode()))"`.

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
