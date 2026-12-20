const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const PILL =
    "inline-flex items-center justify-center whitespace-nowrap rounded-full font-label text-label-md px-gutter-md " +
    `transition-colors duration-state-change active:scale-[0.98] motion-reduce:active:scale-100 md:px-3 md:text-xs md:font-medium ${FOCUS}`;
const FILLED = "bg-primary text-on-primary hover:opacity-95";
const OUTLINED = "border border-outline-variant text-on-surface hover:bg-surface-container";

export const BLOCK =
    "flex flex-col gap-gutter-md rounded-lg border border-outline-variant bg-surface p-gutter-md md:gap-4 md:p-6";
export const BLOCK_TITLE =
    "m-0 font-headline text-headline-md text-on-surface text-balance md:text-xl md:font-medium md:tracking-normal";
export const TEXT_LINK = `inline-flex min-h-11 items-center rounded font-label text-label-md text-primary underline md:min-h-0 md:text-xs md:font-semibold ${FOCUS}`;
export const TEXT_LINK_LARGE = `inline-flex min-h-11 items-center rounded font-label text-label-lg text-primary underline md:min-h-0 md:text-xs md:font-semibold ${FOCUS}`;
export const PILL_ROW_FILLED = `${PILL} min-h-11 md:min-h-9 ${FILLED}`;
export const PILL_ROW_OUTLINED = `${PILL} min-h-11 bg-surface md:min-h-9 ${OUTLINED}`;
export const PILL_CARD_FILLED = `${PILL} min-h-11 md:min-h-8 ${FILLED}`;
export const PILL_CARD_OUTLINED = `${PILL} min-h-11 bg-surface md:min-h-8 ${OUTLINED}`;
export const DIVIDED_LIST = "m-0 flex list-none flex-col divide-y divide-outline-variant p-0";
export const NOTICE_BADGE =
    "inline-flex w-fit items-center rounded-full bg-secondary-container px-gutter-sm py-gutter-xs font-label text-label-md text-on-secondary-container md:bg-warning-container md:px-2.5 md:py-0.5 md:text-xs md:font-semibold md:text-warning";
const STATE_PILL = `inline-flex min-h-11 items-center justify-center gap-gutter-xs whitespace-nowrap rounded-full font-label text-label-lg transition-colors duration-state-change active:scale-[0.98] motion-reduce:active:scale-100 ${FOCUS}`;
export const PILL_STATE_FILLED = `${STATE_PILL} px-gutter-lg ${FILLED}`;
export const PILL_STATE_OUTLINED = `${STATE_PILL} px-gutter-md bg-surface ${OUTLINED}`;
