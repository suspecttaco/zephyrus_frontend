import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";

const OUTBOX = fileURLToPath(new URL("../../tmp/mail-outbox", import.meta.url));

export const VERIFY_SUBJECT = "Confirma tu correo en Zaldeo";
export const RESET_SUBJECT = "Restablece tu contraseña de Zaldeo";
export const PASSWORD_CODE_SUBJECT = "Tu código para cambiar la contraseña de Zaldeo";
export const EMAIL_CODE_SUBJECT = "Tu código para cambiar el correo de Zaldeo";
export const DELETE_CODE_SUBJECT = "Tu código para eliminar tu cuenta de Zaldeo";

interface Mail {
    to: string;
    subject: string;
    text: string;
}

async function matches(to: string, subject: string, pattern: RegExp): Promise<string[]> {
    const names = await readdir(OUTBOX).catch(() => []);
    const found: string[] = [];
    // El nombre empieza por el instante de envío: el orden alfabético es el de llegada.
    for (const name of names.filter((candidate) => candidate.endsWith(".json")).sort()) {
        const mail = JSON.parse(await readFile(`${OUTBOX}/${name}`, "utf8")) as Mail;
        const match = pattern.exec(mail.text);
        if (mail.to === to && mail.subject === subject && match) {
            // El último grupo es lo que se busca; sin grupos, la coincidencia entera.
            found.push(match.at(-1) ?? "");
        }
    }
    return found;
}

async function latest(to: string, subject: string, pattern: RegExp): Promise<string> {
    await expect.poll(async () => (await matches(to, subject, pattern)).length).toBeGreaterThan(0);
    return (await matches(to, subject, pattern)).at(-1) ?? "";
}

export function mailedLink(to: string, subject: string): Promise<string> {
    return latest(to, subject, /https?:\/\/\S+#token=[\w-]+/);
}

export function mailedCode(to: string, subject: string): Promise<string> {
    return latest(to, subject, /Código: (\d{6})/);
}
