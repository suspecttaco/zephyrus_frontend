import { DOCUMENT } from "@angular/common";
import { InjectionToken, inject } from "@angular/core";

export const EXTERNAL_NAVIGATION = new InjectionToken<(url: string) => void>("EXTERNAL_NAVIGATION", {
    factory: () => {
        const document = inject(DOCUMENT);
        return (url) => {
            document.location.assign(url);
        };
    },
});
