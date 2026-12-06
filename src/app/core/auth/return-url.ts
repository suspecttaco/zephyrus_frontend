const MAX_LENGTH = 2048;
const SAFE_PATH = /^\/(?!\/)[^\\\s]*$/;
const ACCESS_PATH = /^\/acceso(?:[/?#]|$)/;

function hasControlCharacter(value: string): boolean {
    for (let index = 0; index < value.length; index++) {
        const code = value.charCodeAt(index);
        if (code <= 0x1f || code === 0x7f) {
            return true;
        }
    }
    return false;
}

export function safeReturnUrl(raw: string | null | undefined): string | null {
    if (
        typeof raw !== "string" ||
        raw.length === 0 ||
        raw.length > MAX_LENGTH ||
        !SAFE_PATH.test(raw) ||
        hasControlCharacter(raw)
    ) {
        return null;
    }
    const firstSlash = raw.indexOf("/");
    const colon = raw.indexOf(":");
    if (colon !== -1 && colon < firstSlash) {
        return null;
    }
    if (ACCESS_PATH.test(raw)) {
        return null;
    }
    try {
        const base = "http://zx.invalid";
        if (new URL(raw, base).origin !== base) {
            return null;
        }
    } catch {
        return null;
    }
    return raw;
}
