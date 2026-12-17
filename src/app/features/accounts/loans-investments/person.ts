import type { MemberDirectory } from "@app/core/groups";
import { LI_TEXTS } from "./loans-investments-texts";

export interface Person {
    id: string;
    name: string;
    isMe: boolean;
    known: boolean;
}

export function personOf(id: string, me: string | null, directory: MemberDirectory): Person {
    const isMe = me !== null && id === me;
    return {
        id,
        name: isMe ? LI_TEXTS.you : directory.nameOf(id),
        isMe,
        known: isMe || directory.knownName(id) !== null,
    };
}
