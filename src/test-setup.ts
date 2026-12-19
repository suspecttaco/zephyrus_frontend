import { resetFormat } from "./app/shared/format/format-settings";
import { assertTimersRestored, captureRealTimers } from "./app/testing/timer-guard";

captureRealTimers();

afterEach(resetFormat);
afterEach(assertTimersRestored);
