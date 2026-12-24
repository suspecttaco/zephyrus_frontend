import type { AccountRejectionReason, ApiError } from "@app/core/api";
import { isAccountRejectionReason } from "@app/core/api/account-rejection";

export function accountRejectionOf(error: ApiError): AccountRejectionReason | null {
    const reason = error.status === 422 ? error.details.find((item) => item.reason)?.reason : undefined;
    return isAccountRejectionReason(reason) ? reason : null;
}
