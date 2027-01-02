import type { components } from "@app/core/api/generated/schema";

export type ReleaseNote = components["schemas"]["ReleaseNote"];
export type ReleaseNotePage = components["schemas"]["ReleaseNotePage"];
export type ManagedReleaseNote = components["schemas"]["ManagedReleaseNote"];
export type ManagedReleaseNotePage = components["schemas"]["ManagedReleaseNotePage"];
export type ReleaseNoteStatus = ManagedReleaseNote["status"];
export type CreateReleaseNoteBody = components["schemas"]["CreateReleaseNoteRequest"];
export type UpdateReleaseNoteBody = components["schemas"]["UpdateReleaseNoteRequest"];

export type NoteBlock = { kind: "paragraph"; text: string } | { kind: "list"; items: readonly string[] };

const BULLET = "- ";

// El texto es plano: solo se reconocen las viñetas; no hay Markdown ni enlaces.
export function parseBlocks(text: string): NoteBlock[] {
    const blocks: NoteBlock[] = [];
    let lines: string[] = [];
    let items: string[] = [];
    const endParagraph = () => {
        const paragraph = lines.join("\n").replace(/^\n+|\s+$/g, "");
        if (paragraph !== "") {
            blocks.push({ kind: "paragraph", text: paragraph });
        }
        lines = [];
    };
    const endList = () => {
        if (items.length > 0) {
            blocks.push({ kind: "list", items });
        }
        items = [];
    };
    for (const line of text.split(/\r\n?|\n/)) {
        if (line.startsWith(BULLET)) {
            endParagraph();
            items.push(line.slice(BULLET.length));
        } else {
            endList();
            lines.push(line);
        }
    }
    endParagraph();
    endList();
    return blocks;
}
