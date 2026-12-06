import { readFile } from "node:fs/promises";
import { generateToTemp, SCHEMA_FILE } from "./openapi-schema.mjs";

try {
    const { contents, cleanup } = await generateToTemp();
    await cleanup();
    const current = await readFile(SCHEMA_FILE, "utf8").catch(() => "");
    if (current !== contents) {
        console.error("El contrato cambió: ejecuta npm run api:generate y revisa el build.");
        process.exit(1);
    }
    console.log("El contrato de la API coincide con los tipos versionados.");
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}
