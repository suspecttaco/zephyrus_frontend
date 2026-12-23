const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const PILL = `inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition duration-state-change ${FOCUS}`;

export const OUTLINE_PILL = `${PILL} border border-outline-variant bg-surface px-gutter-md text-on-surface hover:bg-surface-container`;
export const PRIMARY_PILL = `${PILL} bg-primary px-gutter-lg text-on-primary hover:opacity-95`;
export const LINK_ACTION = `inline-flex min-h-11 items-center font-label text-label-lg text-primary underline ${FOCUS}`;

// El shell reserva 16/32 px a cada lado; los mockups, 24: el margen lo iguala.
export const PAGE_HOST = "block md:mx-2 lg:-mx-2 md:pt-gutter-md lg:pt-0";
