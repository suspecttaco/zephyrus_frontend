import type { DialogRef } from "@angular/cdk/dialog";
import { createGlobalPositionStrategy } from "@angular/cdk/overlay";
import type { Injector } from "@angular/core";
import type { ModalSize } from "./modal-session";

export const MOBILE_SHEET_QUERY = "(max-width: 639.98px)";

const MAX_WIDTH: Record<ModalSize, string> = { md: "28rem", lg: "32rem", xl: "36rem", "2xl": "42rem", "3xl": "48rem" };

export function positionModal(ref: DialogRef, injector: Injector, mobile: boolean, size: ModalSize) {
    const strategy = createGlobalPositionStrategy(injector);
    if (mobile) {
        strategy.bottom("0").left("0");
        ref.overlayRef.updateSize({ width: "100%", maxWidth: "100vw" });
    } else {
        strategy.centerHorizontally().centerVertically();
        ref.overlayRef.updateSize({ width: "calc(100vw - 2rem)", maxWidth: MAX_WIDTH[size] });
    }
    ref.overlayRef.updatePositionStrategy(strategy);
}
