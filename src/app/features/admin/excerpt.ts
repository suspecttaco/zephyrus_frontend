const EXCERPT_CHARS = 280;
const EXCERPT_LINES = 4;

export function excerpt(message: string): string {
    const lines = message.split("\n");
    const head = lines.slice(0, EXCERPT_LINES).join("\n");
    const characters = Array.from(head);
    if (lines.length <= EXCERPT_LINES && characters.length <= EXCERPT_CHARS) {
        return message;
    }
    return `${characters.slice(0, EXCERPT_CHARS).join("").trimEnd()}…`;
}
