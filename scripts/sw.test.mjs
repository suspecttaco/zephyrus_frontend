import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const offline = readFileSync(new URL("../public/offline.html", import.meta.url), "utf8");
const ORIGIN = "https://zaldeo.test";
// Si cambia offline.html hay que subir el número de la caché en sw.js y registrar aquí el nuevo par.
const OFFLINE_HASHES = { "zx-offline-v1": "ad56851c2dc7611dcfd7d41b297f0ce01ffd33cf94ada61c488d86f107ffd10e" };

function load({ existing = [], online = true } = {}) {
    const listeners = {};
    const stores = new Map(existing.map((name) => [name, new Map()]));
    const fetched = [];
    const state = { skipped: false, claimed: false };
    const caches = {
        open: async (name) => {
            const store = stores.get(name) ?? new Map();
            stores.set(name, store);
            return {
                add: async (request) => {
                    store.set(request.url, `copia de ${request.url}`);
                },
                put: async () => assert.fail("no debe escribir respuestas en caché"),
            };
        },
        keys: async () => [...stores.keys()],
        delete: async (name) => stores.delete(name),
        match: async (url) => [...stores.values()].map((store) => store.get(url)).find((hit) => hit !== undefined),
    };
    vm.runInNewContext(source, {
        URL,
        caches,
        Request: class {
            constructor(url, init) {
                this.url = url;
                this.cache = init?.cache;
            }
        },
        fetch: async (request) => {
            fetched.push(request.url);
            if (!online) {
                throw new TypeError("Failed to fetch");
            }
            return "respuesta de red";
        },
        self: {
            location: { origin: ORIGIN },
            addEventListener: (type, listener) => {
                listeners[type] = listener;
            },
            skipWaiting: () => {
                state.skipped = true;
            },
            clients: {
                claim: async () => {
                    state.claimed = true;
                },
            },
        },
    });
    const lifecycle = async (type) => {
        let pending;
        listeners[type]({ waitUntil: (promise) => (pending = promise) });
        await pending;
    };
    const request = (url, mode = "navigate") => {
        let response;
        listeners.fetch({ request: { url, mode }, respondWith: (value) => (response = value) });
        return response;
    };
    return { stores, fetched, state, lifecycle, request };
}

describe("public/sw.js", () => {
    test("al instalar guarda solo la página sin conexión y no espera (R9, R10)", async () => {
        const sw = load();
        await sw.lifecycle("install");
        assert.deepEqual([...sw.stores.keys()], ["zx-offline-v1"]);
        assert.deepEqual([...sw.stores.get("zx-offline-v1").keys()], ["/offline.html"]);
        assert.equal(sw.state.skipped, true);
    });

    test("al activar borra las cachés zx- anteriores, respeta las ajenas y toma el control (R10)", async () => {
        const sw = load({ existing: ["zx-offline-v0", "zx-otra", "ajena"] });
        await sw.lifecycle("install");
        await sw.lifecycle("activate");
        assert.deepEqual([...sw.stores.keys()].sort(), ["ajena", "zx-offline-v1"]);
        assert.equal(sw.state.claimed, true);
    });

    test("con red una navegación va a la red y no se guarda (R9, R12)", async () => {
        const sw = load();
        await sw.lifecycle("install");
        assert.equal(await sw.request(`${ORIGIN}/cuentas`), "respuesta de red");
        assert.deepEqual([...sw.stores.get("zx-offline-v1").keys()], ["/offline.html"]);
    });

    test("sin red una navegación recibe la página sin conexión (R8)", async () => {
        const sw = load({ online: false });
        await sw.lifecycle("install");
        assert.equal(await sw.request(`${ORIGIN}/movimientos?vista=plazos`), "copia de /offline.html");
    });

    for (const [name, url, mode] of [
        ["una petición a la API", `${ORIGIN}/api/v1/cuentas`, "cors"],
        ["el acceso con Google", `${ORIGIN}/api/v1/auth/google/start`, "navigate"],
        ["un módulo", `${ORIGIN}/chunk-A.js`, "cors"],
        ["una hoja de estilos", `${ORIGIN}/themes.css`, "no-cors"],
        ["otro origen", "https://accounts.google.com/o/oauth2", "navigate"],
    ]) {
        test(`no intercepta ${name} (R9, R12)`, () => {
            const sw = load({ online: false });
            assert.equal(sw.request(url, mode), undefined);
            assert.deepEqual(sw.fetched, []);
        });
    }
});

describe("public/offline.html", () => {
    test("su contenido va atado al número de la caché", () => {
        const cache = /const CACHE = "([^"]+)"/.exec(source)?.[1];
        assert.equal(createHash("sha256").update(offline).digest("hex"), OFFLINE_HASHES[cache]);
    });

    test("es autocontenida, sigue el tema del sistema y permite reintentar (R8)", () => {
        assert.doesNotMatch(offline, /<link|<script|src=|url\(|https?:\/\//);
        assert.match(offline, /prefers-color-scheme: dark/);
        assert.match(offline, /<h1>Sin conexión<\/h1>/);
        assert.match(
            offline,
            /Zaldeo necesita internet para mostrar tus cuentas\. Revisa tu conexión e inténtalo de nuevo\./,
        );
        assert.match(offline, /<a href="" onclick="location\.reload\(\); return false">Reintentar<\/a>/);
    });
});
