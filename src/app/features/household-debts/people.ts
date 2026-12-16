import { type MemberDirectory } from "@app/core/groups";

export interface Person {
    id: string;
    name: string;
    isMe: boolean;
    known: boolean;
}

export const YOU = "Tú";

export function personOf(id: string, me: string | null, directory: MemberDirectory): Person {
    const isMe = me !== null && id === me;
    return {
        id,
        name: isMe ? YOU : directory.nameOf(id),
        isMe,
        known: isMe || directory.knownName(id) !== null,
    };
}
