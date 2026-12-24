import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";

const OUTBOX = fileURLToPath(new URL("../../tmp/mail-outbox", import.meta.url));

export const VERIFY_SUBJECT = "Confirma tu correo en Zephyrus";
export const RESET_SUBJECT = "Restablece tu contraseña de Zephyrus";

interface Mail {
    to: string;
    subject: string;
    text: string;
}

async function links(to: string, subject: string): Promise<string[]> {
    const names = await readdir(OUTBOX).catch(() => []);
    const found: string[] = [];
    // El nombre empieza por el instante de envío: el orden alfabético es el de llegada.
    for (const name of names.filter((candidate) => candidate.endsWith(".json")).sort()) {
        const mail = JSON.parse(await readFile(`${OUTBOX}/${name}`, "utf8")) as Mail;
        const link = /https?:\/\/\S+#token=[\w-]+/.exec(mail.text)?.[0];
        if (mail.to === to && mail.subject === subject && link) {
            found.push(link);
        }
    }
    return found;
}

export async function mailedLink(to: string, subject: string): Promise<string> {
    await expect.poll(async () => (await links(to, subject)).length).toBeGreaterThan(0);
    return (await links(to, subject)).at(-1) ?? "";
}
