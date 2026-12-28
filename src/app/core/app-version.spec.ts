import { readFileSync } from "node:fs";
import { APP_VERSION } from "./app-version";

describe("APP_VERSION", () => {
    it("es la versión de package.json y cumple el formato que admite el backend", () => {
        const manifest = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
        expect(APP_VERSION).toBe(manifest.version);
        expect(APP_VERSION).toMatch(/^[A-Za-z0-9.+-]{1,20}$/);
    });
});
