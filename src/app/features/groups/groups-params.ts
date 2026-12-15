export interface GroupsParams {
    page: number;
}

export interface ParamSource {
    get(name: string): string | null;
}

const PAGE = /^[1-9]\d{0,3}$/;

export function parseGroupsParams(params: ParamSource): GroupsParams {
    const page = params.get("pagina");
    return { page: page !== null && PAGE.test(page) ? Number(page) : 1 };
}

export function serializeGroupsParams(params: GroupsParams): Record<string, string | null> {
    return { pagina: params.page > 1 ? String(params.page) : null };
}

export function clampPage(page: number, totalPages: number): number {
    return Math.min(page, Math.max(totalPages, 1));
}
