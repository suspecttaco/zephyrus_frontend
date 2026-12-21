export type PagerItem = number | "gap-start" | "gap-end";

const FULL_LIMIT = 7;

export function pagerItems(current: number, total: number): readonly PagerItem[] {
    if (total <= FULL_LIMIT) {
        return Array.from({ length: Math.max(total, 0) }, (_, index) => index + 1);
    }
    const page = Math.min(Math.max(current, 1), total);
    if (page <= 4) {
        return [1, 2, 3, 4, 5, "gap-end", total];
    }
    if (page >= total - 3) {
        return [1, "gap-start", total - 4, total - 3, total - 2, total - 1, total];
    }
    return [1, "gap-start", page - 1, page, page + 1, "gap-end", total];
}
