import { inject } from "@angular/core";
import type { CanDeactivateFn } from "@angular/router";
import { AuthService } from "@app/core/auth";

export interface ModalLeaveHost {
    confirmLeave(): boolean | Promise<boolean>;
}

export const modalLeaveGuard: CanDeactivateFn<ModalLeaveHost> = (host) =>
    inject(AuthService).status() !== "authenticated" || host.confirmLeave();
