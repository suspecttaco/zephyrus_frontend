# Zaldeo — frontend

![CI](https://github.com/suspecttaco/zephyrus_frontend/actions/workflows/ci.yml/badge.svg?branch=dev)

Aplicación web (Angular) de finanzas personales y del hogar. Consume la API REST de `../backend` bajo `/api/v1`.

## Requisitos

- Node `^22.22.3`, `^24.15.0` o `>=26` (los mismos que exige Angular CLI 22.3) y npm. El CI usa Node 26.
- El backend de Zaldeo (`../backend`) para las pruebas end to end y para regenerar los tipos de la API.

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
| `npm run typecheck`                       | `tsc --noEmit` de las pruebas unitarias, `e2e/` y `playwright.config.ts`    |
| `npm test`                                | Pruebas unitarias y de componentes (`ng test --no-watch`, Vitest con jsdom) |
| `npm run test:scripts`                    | Pruebas `node:test` de los scripts de CI y del propio workflow              |
| `npm run e2e`                             | Pruebas end to end con Playwright contra el backend real                    |
| `npm run api:generate`                    | Regenera los tipos de la API desde `/api/docs-json`                         |
| `npm run api:check`                       | Falla si los tipos versionados no coinciden con el OpenAPI en ejecución     |
| `npm run api:messages`                    | Falla si algún mensaje de validación del backend no tiene traducción        |

`./init.sh` encadena `typecheck`, `lint`, `format:check`, `build`, `test` y `test:scripts`. Con `RUN_E2E=1` añade `npm run e2e` y con `RUN_CONTRACT=1` añade `npm run api:check` (necesita el backend en marcha) y `npm run api:messages`:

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
inject(ApiClient).get("/cuentas/{id}", { params: { path: { id } } });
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

## Estado de la conexión

El backend gratuito en Render duerme tras unos 15 minutos sin peticiones y tarda alrededor de 1 minuto en despertar. Un aviso global (`zx-connection-banner`, montado en `AppComponent`, visible también en `/acceso`) lo explica y se quita solo.

- **Qué lo activa**: una petición a `API_BASE_URL` con `network_error` o con 502, 503 o 504 sin cuerpo de error del backend (`connectionInterceptor` entre `authInterceptor` y `errorInterceptor`). Un 503 o 504 con cuerpo del backend lanza un sondeo silencioso de `GET /api/v1/health` y solo muestra aviso si ese sondeo falla o trae `database: "down"`. 400, 401, 404, 409, 429 y 500 con cuerpo no lo activan.
- **Estados**: «Reconectando con el servidor» (advierte que puede haberse guardado lo que se estaba enviando), «Sin conexión con la base de datos» (`/health` con `services.database: "down"`), «No pudimos reconectar» y «Conexión restablecida» (6 s, con «Actualizar vista»). Los textos están en `core/connection/connection-texts.ts`.
- **Sondeo**: 2, 4, 8, 16 y luego 30 s fijos (±20 %), tiempo límite de 15 s por intento, uno a la vez, pausado con la pestaña oculta (al volver sondea de inmediato y retoma desde 2 s) y con tope de 12 intentos. Un 429 en el sondeo cuenta como servidor vivo y espera `Retry-After` (30 s por defecto, tope 60 s). Un 200 que no tiene la forma de `Health` (por ejemplo la página HTML de un balanceador) es un fallo.
- **«Reintentar»**: cancela la espera y pide `/health` con tiempo límite de 90 s («Despertando el servidor…»). Si responde bien, recarga la vista actual (`location.reload()`; la sesión sobrevive en `sessionStorage` y en la cookie de renovación). La recuperación automática no recarga sola, para no perder formularios: ofrece «Actualizar vista».
- **Ping tras inactividad**: la primera interacción (`pointerdown`, `keydown`, `focus` o `visibilitychange` a visible) tras 10 minutos sin actividad lanza un único `GET /health`, como máximo uno cada 10 minutos por navegador (`localStorage['zx.health-ping']`, con respaldo en memoria). No hay ningún temporizador periódico con el aviso oculto.
- **Posición**: franja fija arriba que empuja el contenido; publica su altura en `--zx-connection-offset`, que suman el shell, la cabecera móvil, la barra lateral y la página de acceso (clases `zx-below-banner-*` de `motion.css`).
- **Simularlo en desarrollo**: con `npm start`, apaga el backend (el proxy devuelve 502 o `network_error`) y haz cualquier petición; o en las herramientas del navegador, «Sin conexión» o bloquear `/api/v1/health`. Los e2e usan `page.route` y `page.clock` (`e2e/connection-banner.e2e.ts`, `e2e/support/connection.ts`).
- **Brecha**: el backend no distingue «dormido» de «caído»; el aviso lo infiere por la falta de respuesta. `vercel.json` y el proxy no cambian.

## Preferencias

La página `/perfil` guarda tres preferencias en la cuenta (`GET` y `PATCH /api/v1/usuarios/{id}/preferencias`): moneda, formato regional y tema. Se cargan al iniciar sesión, al registrarse y al restaurar la sesión (nunca en una renovación del token); al cerrar sesión se descartan.

- **Qué cambia**: la forma de escribir números, importes, porcentajes, horas y fechas, y la gramática del campo de monto (en `es-ES`, `1.250,50`; en `es-MX`, `1,250.50`). El prefijo del campo de monto muestra el símbolo de la moneda.
- **Qué no cambia**: los importes viajan siempre en centavos y no se convierten. Cambiar de moneda es solo presentación: no hay tipo de cambio, por eso la pantalla lo advierte. Los textos de la interfaz siguen en español y el idioma del documento no cambia; los mensajes que traduce el servidor tampoco.
- **Valores por defecto**: `es-MX` y `MXN`, tema claro. El catálogo ofrece 15 monedas y 7 formatos regionales (`/monedas` y `/locales`).
- **Tema**: el interruptor guarda al instante y, si el servidor falla, vuelve atrás y avisa. Si la cuenta nunca guardó preferencias, se conserva el tema local y no se envía nada hasta el primer guardado.
- **Claves locales**: `zx.prefs` (usuario, moneda y formato; se borra al cerrar sesión) y `zx.theme` (tema; se conserva para que el primer pintado no parpadee).
- **Pruebas**: `npm run test:scripts` revisa que no queden formateadores con configuración regional escrita a mano fuera de `shared/format`; los e2e están en `e2e/preferences.e2e.ts` y `e2e/preferences-contract.e2e.ts` (`npx playwright test e2e/preferences`).

## Estructura

```
src/app/
  core/       servicios transversales (cliente de la API, errores, luego sesión y tema)
  shared/     componentes, directivas, pipes y utilidades sin lógica de negocio
  features/   <área>/ con sus pantallas, estado y servicios, y <área>.routes.ts con carga diferida
```

Reglas: `core/` y `shared/` no importan de `features/`; una feature no importa de otra (lo exige `npm run lint`). Alias `@app/*` hacia `src/app/*`. Inyección con `inject()`. Archivos con sufijos `.component.ts`, `.service.ts`, `.routes.ts`.

## Tema, fuentes e iconos

- Tailwind 4 se compila en el build (`.postcssrc.json`). Los tokens del sistema de diseño («Pulso Editorial», `desing-system/redisenio-dic/zephyrus_design_system.md`) son variables `--zx-*` en `src/styles/theme.css`: tema claro en `:root` y oscuro en `:root[data-theme='dark']`. Las utilidades (`bg-surface`, `text-on-surface-variant`, `p-gutter-md`, `text-body-md`, `rounded`…) no llevan prefijo de tema: cambiar `data-theme` en `<html>` cambia los colores sin tocar clases.
- Fraunces (`font-display`, `font-headline`), Plus Jakarta Sans (`font-title`, `font-body`, `font-label`), JetBrains Mono (`font-mono`) y Material Symbols Outlined se sirven desde `node_modules` con `@fontsource-variable/*`; no se piden a ningún CDN. Los iconos se usan con `<span class="material-symbols-outlined">nombre</span>` (`material-symbols-outlined--filled` para el relleno).
- `prefers-reduced-motion: reduce` desactiva transiciones y animaciones.

## Pruebas unitarias

`npm test` corre Vitest (jsdom) con el builder de Angular, que deja `isolate: false`: con pocas CPU, como en el CI, un solo worker ejecuta todos los archivos en secuencia y comparten el mismo `globalThis`. Lo que una prueba deje instalado en un global lo ven todas las siguientes.

- **Orden de restauración.** En un `afterEach`, `vi.restoreAllMocks()` va antes de `vi.useRealTimers()`. Si se invierte con un espía sobre `setTimeout` o `setInterval` creado con los temporizadores falsos activos, el global queda apuntando al falso y los archivos posteriores se cuelgan.
- **Guardia.** `src/test-setup.ts` registra `assertTimersRestored` (`src/app/testing/timer-guard.ts`): al terminar cada prueba, si los temporizadores globales no son los reales y no hay temporizadores falsos activos, los restaura y hace fallar esa prueba con un mensaje que nombra la causa.
- **Reproducir con pocas CPU.** `taskset -c 0,1 npm test`. Con CPU libre hay varios workers y una fuga no se nota, así que una corrida verde sin `taskset` no la descarta. Para repetir el orden natural, borra antes `node_modules/.vite/vitest/*/results.json`: la caché de resultados de Vitest ejecuta primero los archivos que fallaron.
- **Leer un timeout.** Un `Test timed out in 5000ms` en un archivo que no usa temporizadores falsos apunta a una fuga de otro archivo, no a lentitud (la prueba más lenta dura menos de 1 s). No se sube `testTimeout` ni se reintenta.

## Pruebas end to end

`npm run e2e` usa Playwright con dos proyectos de Chromium (móvil 412×915 y escritorio 1280×800). `playwright.config.ts` arranca el backend en memoria (`../backend`, puerto 3000) y `npm start` (puerto 4200), o reutiliza los que ya estén en marcha. Las pruebas viven en `e2e/*.e2e.ts`; `e2e/tokens.ts` es la copia verificable de los tokens del sistema de diseño.

La gestión de novedades necesita un administrador del sistema real, así que va aparte: `npm run e2e:postgres` usa `playwright.postgres.config.ts` (puertos 3100 y 4300) contra una base PostgreSQL propia que debe existir (`zephyrus_e2e` en `localhost:5432`, o la de `E2E_DATABASE_URL`). La prueba publica novedades y crea cuentas: no la apuntes a la base de desarrollo.

## Integración continua

`.github/workflows/ci.yml` se ejecuta en cada `push` y en cada pull request hacia `dev` o `main`. Las ramas `feat/fe-<n>` son locales y no lo disparan. Cada ejecución nueva sobre la misma rama o pull request cancela la anterior.

| Job                             | Qué comprueba                                                                  | Equivalente local                                           |
| ------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `static`                        | Tipos (`typecheck`), lint y formato                                            | `npm run typecheck && npm run lint && npm run format:check` |
| `build`                         | Compilación de producción; falla si supera 500 kB iniciales o imprime un aviso | `npm run build`                                             |
| `unit`                          | Pruebas unitarias y pruebas de los scripts de CI                               | `npm test && npm run test:scripts`                          |
| `contract`                      | Contrato de la API y catálogo de mensajes de validación                        | `RUN_CONTRACT=1 ./init.sh`                                  |
| `e2e (mobile)`, `e2e (desktop)` | Pruebas end to end de Playwright, una por proyecto                             | `RUN_E2E=1 ./init.sh`                                       |
| `e2e (PostgreSQL)`              | Gestión de novedades contra el backend con PostgreSQL                          | `npm run e2e:postgres`                                      |

`RUN_E2E=1 RUN_CONTRACT=1 ./init.sh` reúne en local todo salvo `e2e (PostgreSQL)`, que necesita su base y se corre aparte con `npm run e2e:postgres`.

- **Backend.** `contract`, `e2e` y `e2e (PostgreSQL)` hacen un segundo `checkout` del repositorio público del backend en `backend/`, fijado al commit de `BACKEND_REF` (variable al inicio del workflow). Seguir su rama `dev` haría rojo este CI por cambios ajenos al frontend. Para subir la referencia: cambia `BACKEND_REF`, levanta el backend de ese commit, ejecuta `npm run api:generate`, luego `npm run api:check` y `npm run api:messages`, y confirma `npm run build` y `npm test`, todo en el mismo cambio.
- **Instalación.** Se usa `npm ci --ignore-scripts`: el `package-lock.json` manda, no se ejecuta `husky` y los scripts de instalación de las dependencias no se aprueban en el CI. La compilación y las pruebas no los necesitan.
- **Leer un fallo.** En la pestaña Actions abre el job en rojo y el paso que falló. Si falló `e2e` o `contract`, la ejecución trae un artefacto durante 7 días: el informe HTML de Playwright con las capturas de las pruebas fallidas, o el log del backend. No hay trazas ni vídeo: llevan cabeceras `Authorization`, cookies y contraseñas de prueba y el repositorio es público. Para una traza, reproduce el fallo en local con `npm run e2e` (guarda trazas de las pruebas fallidas).
- **Pruebas intermitentes.** En el CI Playwright reintenta una vez. Si una prueba pasa solo en el reintento, el job queda en verde pero el resumen lista la prueba y la ejecución lleva un aviso por cada una. Es un fallo por corregir, no un resultado aceptable.
- **Lo que no hace.** No publica nada, no crea releases ni tags, no despliega, no usa secretos ni escribe en el repositorio (`permissions: contents: read`). Tampoco protege ramas: exigir los jobs antes de fusionar se configura aparte en GitHub.

## Commits

Conventional Commits, en inglés (`feat(core): add api client`). Un hook de `commit-msg` los valida con `commitlint` y uno de `pre-commit` ejecuta `lint-staged` (ESLint y Prettier). Las ramas de trabajo `feat/fe-<n>` son locales; solo `dev` se publica.
