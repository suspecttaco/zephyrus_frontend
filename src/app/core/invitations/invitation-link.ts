export const INVITATION_CODE_MAX = 40;

export function invitationLink(origin: string, code: string): string {
    return `${origin}/invitacion#codigo=${code}`;
}

export function codeFromFragment(fragment: string | null): string | null {
    const code = new URLSearchParams(fragment ?? "").get("codigo")?.trim() ?? "";
    return code === "" || code.length > INVITATION_CODE_MAX ? null : code;
}

// Acepta el código escrito o el enlace completo pegado.
export function codeFromInput(text: string): string {
    const value = text.trim();
    const pasted = /[#?&]codigo=([^&#\s]*)/.exec(value)?.[1];
    return pasted === undefined ? value : safeDecode(pasted).trim();
}

function safeDecode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}
