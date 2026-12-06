import { writeFile } from "node:fs/promises";
import { generateToTemp, SCHEMA_FILE } from "./openapi-schema.mjs";

try {
    const { contents, cleanup } = await generateToTemp();
    await writeFile(SCHEMA_FILE, contents);
    await cleanup();
    console.log("Tipos de la API actualizados en src/app/core/api/generated/schema.d.ts");
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}
