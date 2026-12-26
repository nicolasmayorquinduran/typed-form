import { PayloadError } from "../errors.js";
import type { FieldShapes, FocusInvalidResult } from "../form/types.js";
import type { TypedForm } from "../form/TypedForm.js";
import type { FormStore } from "./FormStore.js";

/**
 * Gives the payload to `onValid`. When it can't be created, it touches every field, focuses the first invalid one and
 * calls `onInvalid`.
 */
export function submitForm<Payload, Shapes extends FieldShapes<Payload>>(
  store: FormStore<TypedForm<Payload, Shapes>>,
  onValid: (payload: Payload) => void,
  onInvalid?: (error: PayloadError, focus: FocusInvalidResult<Payload>) => void,
): void {
  const payload = store.getForm().getPayload();
  if (!(payload instanceof PayloadError)) return onValid(payload);
  store.update((form) => form.markAllTouched());
  const focus = store.getForm().focusFirstInvalid();
  onInvalid?.(payload, focus);
}
