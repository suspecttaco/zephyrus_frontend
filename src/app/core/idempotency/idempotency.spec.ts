import { IntentKeys } from "./idempotency";

const FORMAT = /^[A-Za-z0-9_-]{8,64}$/;

describe("IntentKeys", () => {
    it("la clave cumple el formato del servidor (UUID de 36 caracteres)", () => {
        const key = new IntentKeys().keyFor("cobro|1", { amountInCents: 100 });
        expect(key).toHaveLength(36);
        expect(key).toMatch(FORMAT);
    });

    it("tras un resultado desconocido con el mismo cuerpo repite la misma clave", () => {
        const keys = new IntentKeys();
        const body = { amountInCents: 100 };
        const first = keys.keyFor("cobro|1", body);
        keys.settle("cobro|1", body, "unknown");
        expect(keys.keyFor("cobro|1", { amountInCents: 100 })).toBe(first);
        keys.settle("cobro|1", body, "unknown");
        expect(keys.keyFor("cobro|1", body)).toBe(first);
    });

    it("tras un resultado definitivo la clave cambia", () => {
        const keys = new IntentKeys();
        const body = { amountInCents: 100 };
        const first = keys.keyFor("cobro|1", body);
        keys.settle("cobro|1", body, "definitive");
        expect(keys.keyFor("cobro|1", body)).not.toBe(first);
    });

    it("si cambia el cuerpo, aunque el resultado fuera desconocido, la clave cambia", () => {
        const keys = new IntentKeys();
        const first = keys.keyFor("cobro|1", { amountInCents: 100 });
        keys.settle("cobro|1", { amountInCents: 100 }, "unknown");
        expect(keys.keyFor("cobro|1", { amountInCents: 200 })).not.toBe(first);
    });

    it("sin resultado registrado un segundo intento ya es otra clave y los ámbitos no se mezclan", () => {
        const keys = new IntentKeys();
        const body = { amountInCents: 100 };
        const first = keys.keyFor("cobro|1", body);
        expect(keys.keyFor("cobro|1", body)).not.toBe(first);
        expect(keys.keyFor("cobro|2", body)).not.toBe(first);
    });

    it("olvidar un ámbito descarta la clave pendiente y no toca a los demás", () => {
        const keys = new IntentKeys();
        const body = { amountInCents: 100 };
        const first = keys.keyFor("cobro|1", body);
        const other = keys.keyFor("cobro|2", body);
        keys.settle("cobro|1", body, "unknown");
        keys.settle("cobro|2", body, "unknown");
        keys.forget("cobro|1");
        expect(keys.keyFor("cobro|1", body)).not.toBe(first);
        expect(keys.keyFor("cobro|2", body)).toBe(other);
    });

    it("olvidar un ámbito inexistente no falla", () => {
        const keys = new IntentKeys();
        keys.forget("nunca");
        expect(keys.keyFor("nunca", {})).toHaveLength(36);
    });
});
