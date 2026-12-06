const GROUPED = /^\d{1,3}(,\d{3})+(\.\d*)?$/;
const PLAIN = /^\d+(\.\d{1,2})?$/;

export function parseMoney(text: string): number | null {
    let value = text.trim().replace(/^\$\s*/, "");
    if (value.includes(",")) {
        if (!GROUPED.test(value)) {
            return null;
        }
        value = value.replaceAll(",", "");
    }
    if (!PLAIN.test(value)) {
        return null;
    }
    const [whole = "", fraction = ""] = value.split(".");
    const cents = Number(`${whole}${fraction.padEnd(2, "0")}`);
    return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function centsToInput(cents: number): string {
    const digits = String(Math.abs(cents)).padStart(3, "0");
    return `${cents < 0 ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}
