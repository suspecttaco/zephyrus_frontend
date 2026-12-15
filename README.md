# Zephyrus — frontend

Aplicación web (Angular) de finanzas personales y del hogar. Consume la API REST de `../backend` bajo `/api/v1`.

## Requisitos

- Node `^22.22.3`, `^24.15.0` o `>=26` (los mismos que exige Angular CLI 22.3) y npm.
- El backend de Zephyrus (`../backend`) para las pruebas end to end y para regenerar los tipos de la API.

## Instalación

```bash
npm install
```

`npm install` ejecuta `prepare` (`husky`) y deja instalados los hooks de git. Para las pruebas end to end hace falta además el navegador de Playwright:

```bash
npx playwright install chromium
```

## Comandos

Se ejecutan desde `frontend/`.

| Comando                                   | Qué hace                                                                    |
| ----------------------------------------- | --------------------------------------------------------------------------- |
| `npm start`                               | `ng serve` en `http://localhost:4200` con proxy a la API                    |
| `npm run build`                           | Compilación de producción (`ng build`)                                      |
| `npm run lint`                            | ESLint (`ng lint`), incluye los límites de capas                            |
| `npm run format` / `npm run format:check` | Prettier `--write` / `--check`                                              |
| `npm test`                                | Pruebas unitarias y de componentes (`ng test --no-watch`, Vitest con jsdom) |
| `npm run e2e`                             | Pruebas end to end con Playwright contra el backend real                    |
| `npm run api:generate`                    | Regenera los tipos de la API desde `/api/docs-json`                         |
| `npm run api:check`                       | Falla si los tipos versionados no coinciden con el OpenAPI en ejecución     |
| `npm run api:messages`                    | Falla si algún mensaje de validación del backend no tiene traducción        |

`./init.sh` encadena `lint`, `format:check`, `build` y `test`. Con `RUN_E2E=1` añade `npm run e2e` y con `RUN_CONTRACT=1` añade `npm run api:check` (necesita el backend en marcha) y `npm run api:messages`:

```bash
./init.sh
RUN_E2E=1 RUN_CONTRACT=1 ./init.sh
```

## Arrancar con el backend

En una terminal:

```bash
cd ../backend && npm run dev
```

En otra:

```bash
npm start
```

Abre `http://localhost:4200`. El navegador solo habla con su propio origen: `npm start` reenvía `/api` (incluido el WebSocket) a `http://localhost:3000` según `proxy.conf.json`, y el cliente usa `API_BASE_URL = /api/v1`. Comprobación:

```bash
curl -s http://localhost:4200/api/v1/health
```

### Proxy y CORS

El proxy evita tocar el backend. El backend admite un único origen de CORS (`CORS_ORIGIN`, por defecto `http://localhost:3000`) y solo expone la cabecera `X-Request-Id`, de modo que `http://localhost:4200` no está permitido por defecto y `Retry-After` no sería legible entre orígenes.

Alternativa (no usada): llamar a la API en otro origen exige poner `CORS_ORIGIN=http://localhost:4200` en el `.env` del backend, definir `API_BASE_URL` con la URL absoluta (`{ provide: API_BASE_URL, useValue: 'http://localhost:3000/api/v1' }`) y que el backend exponga `Retry-After` en `Access-Control-Expose-Headers`, lo que hoy no hace. Los orígenes del WebSocket solo se validan si el backend define `WS_ALLOWED_ORIGINS`.

## Tipos y cliente de la API

`src/app/core/api/generated/schema.d.ts` se genera con `openapi-typescript`, se versiona y no se edita a mano. Con el backend en marcha:

```bash
npm run api:generate
```

`API_SCHEMA_URL` cambia el origen del esquema (por defecto `http://localhost:3000/api/docs-json`). Si el backend no responde, el comando falla y no toca el archivo. Cuando `npm run api:check` falla, el contrato cambió: regenera los tipos y revisa `npm run build` y `npm test`.

`ApiClient` (`core/api/api-client.ts`) envuelve `HttpClient` y se tipa con las rutas del OpenAPI:

```ts
inject(ApiClient).post("/auth/login", { body: { email, password } });
inject(ApiClient).get("/accounts/{id}", { params: { path: { id } } });
```

Los montos viajan en centavos enteros (`...InCents`). Los errores llegan como `ApiError`; `describeApiError(error)` da el texto en español y `fieldErrors(error)` los mensajes por campo.

El orden de los interceptores importa: `errorInterceptor` va al final de `withInterceptors([...])` para que los anteriores (por ejemplo el de sesión) reciban un `ApiError`.

## Sesión renovable

El token de acceso dura una hora. Al expirar, la aplicación lo canjea por uno nuevo con `POST /api/v1/auth/refresh-token`, sin pedir la contraseña. El refresh token vive solo en la cookie `zx_refresh` (`HttpOnly`, `SameSite=Strict`, `Path=/api/v1/auth`) que el backend emite cuando el login o el registro piden `refreshTransport: "cookie"`; el código del navegador nunca lo lee ni lo guarda. El token de acceso sigue en `sessionStorage` (`zx.session`).

- **Rutas con cookie**: `POST /auth/login`, `/auth/register`, `/auth/refresh-token`, `/auth/refresh-token/revoke` y `/auth/logout`. Solo en ellas `authInterceptor` marca `withCredentials`, y solo hacia `API_BASE_URL`. La renovación y la revocación envían cuerpo JSON `{}`: con la cookie, el backend responde 415 si falta `Content-Type: application/json`.
- **Cuándo renueva**: 60 s antes de expirar (`min(60 s, 20 %)` del `expiresIn`) y solo con la pestaña visible; ante un 401 renueva y repite la petición una vez. Una sola renovación en vuelo por pestaña y, con Web Locks (`zx-auth-refresh`), entre pestañas. Un 409 (gracia del backend) se reintenta a 500 ms y 1 s. Un 401 de la renovación lleva a `/acceso?motivo=terminada`; 400 o 415, a `motivo=expirada`; 429 y fallos de red conservan la sesión.
- **Marcadores**: `localStorage['zx.refresh-hint']` (`remember` o `browser`, sin datos personales) y, en modo `browser`, la cookie de sesión `zx_live`. Con la casilla «Mantener sesión iniciada en este equipo» sin marcar, al arrancar sin `zx_live` (navegador reiniciado) la aplicación revoca la cookie sobrante y no renueva. Es una garantía de la aplicación, no del servidor: el backend siempre emite una cookie persistente.
- **Cierre**: limpia lo local, avisa a las demás pestañas por `BroadcastChannel('zx-auth')` y llama a `/auth/logout` (si hay token) y a `/auth/refresh-token/revoke`, ignorando sus errores.
- **Desarrollo**: el proxy de `ng serve` (`proxy.conf.json`) y el de e2e (`e2e/support/proxy.conf.cjs`) reenvían `Set-Cookie` y `Cookie` tal cual, de modo que no cambian.
- **Mismo sitio**: `SameSite=Strict` compara sitio (dominio registrable, sin puerto). En producción el frontend y la API deben compartir sitio y servirse por `https` con `REFRESH_COOKIE_SECURE=true`; con otro sitio la cookie no se envía y la renovación degrada a «sesión expirada». Para llamar a la API en otro origen del mismo sitio hace falta `CORS_ORIGIN=<origen del frontend>` y `CORS_ALLOW_CREDENTIALS=true` en el backend, además de definir `API_BASE_URL` con la URL absoluta (`withCredentials` ya se aplica).
- **E2E**: `playwright.config.ts` arranca el backend con `REFRESH_REUSE_GRACE_SECONDS=3` y `REFRESH_RATE_LIMIT_MAX=1000` para probar el reuso sin esperar 10 s y sin agotar el contador por IP. Un backend ya en marcha ignora ese `env`: reinícialo antes de `npm run e2e`.

## Estructura

```
src/app/
  core/       servicios transversales (cliente de la API, errores, luego sesión y tema)
  shared/     componentes, directivas, pipes y utilidades sin lógica de negocio
  features/   <área>/ con sus pantallas, estado y servicios, y <área>.routes.ts con carga diferida
```

Reglas: `core/` y `shared/` no importan de `features/`; una feature no importa de otra (lo exige `npm run lint`). Alias `@app/*` hacia `src/app/*`. Inyección con `inject()`. Archivos con sufijos `.component.ts`, `.service.ts`, `.routes.ts`.

## Tema, fuentes e iconos

- Tailwind 4 se compila en el build (`.postcssrc.json`). Los tokens del sistema de diseño son variables `--zx-*` en `src/styles/theme.css`: tema claro en `:root` y oscuro en `:root[data-theme='dark']`. Las utilidades (`bg-surface`, `text-on-surface-variant`, `p-gutter-md`, `text-body-md`, `rounded`…) no llevan prefijo de tema: cambiar `data-theme` en `<html>` cambia los colores sin tocar clases.
- Plus Jakarta Sans, Instrument Sans y Source Code Pro (`font-display`, `font-headline`, `font-title`, `font-body`, `font-label`, `font-mono`) y Material Symbols Outlined se sirven desde `node_modules` con `@fontsource-variable/*`; no se piden a ningún CDN. Los iconos se usan con `<span class="material-symbols-outlined">nombre</span>` (`material-symbols-outlined--filled` para el relleno).
- `prefers-reduced-motion: reduce` desactiva transiciones y animaciones.

## Pruebas end to end

`npm run e2e` usa Playwright con dos proyectos de Chromium (móvil 412×915 y escritorio 1280×800). `playwright.config.ts` arranca el backend en memoria (`../backend`, puerto 3000) y `npm start` (puerto 4200), o reutiliza los que ya estén en marcha. Las pruebas viven en `e2e/*.e2e.ts`; `e2e/tokens.ts` es la copia verificable de los tokens del sistema de diseño.

## Commits

Conventional Commits, en inglés (`feat(core): add api client`). Un hook de `commit-msg` los valida con `commitlint` y uno de `pre-commit` ejecuta `lint-staged` (ESLint y Prettier). Las ramas de trabajo `feat/fe-<n>` son locales; solo `dev` se publica.
