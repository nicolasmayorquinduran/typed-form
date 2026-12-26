import {
  FieldsetComponentAdapter,
  InputComponentAdapter,
  SelectComponentAdapter,
  TextareaComponentAdapter,
} from "../component/ComponentAdapter.js";
import type { FieldsetType, InputType, KindForType, SelectType, SnapshotForType } from "../component/types.js";
import type { ElementSnapshot, InputSnapshot, SelectSnapshot, TextareaSnapshot } from "../element/snapshots.js";
import type { TagFor } from "../kind/types.js";

// How the elements of a page are read, for the frameworks that use the DOM. The rest of the library doesn't need it.

export interface DomElements {
  readonly input: HTMLInputElement;
  readonly textarea: HTMLTextAreaElement;
  readonly select: HTMLSelectElement;
}

export type DomElement = DomElements[keyof DomElements];

export type DomElementFor<Type extends FieldsetType> = DomElements[TagFor<KindForType<Type>>];

const readInput = (element: HTMLInputElement): InputSnapshot => ({
  disabled: element.disabled,
  type: element.type,
  value: element.value,
  badInput: element.validity.badInput,
  checked: element.checked,
  files: Array.from(element.files ?? []),
});

const readTextarea = ({ disabled, value }: HTMLTextAreaElement): TextareaSnapshot => ({ disabled, value });

const readSelect = (element: HTMLSelectElement): SelectSnapshot => ({
  disabled: element.disabled,
  multiple: element.multiple,
  options: Array.from(element.options, ({ value, selected, disabled }) => ({ value, selected, disabled })),
});

/** `element.type` says which element it is, also when it comes from another window. */
function readAny(element: DomElement): ElementSnapshot {
  if (element.type === "textarea") return readTextarea(element as HTMLTextAreaElement);
  return element.type.startsWith("select-") ? readSelect(element as HTMLSelectElement) : readInput(element as HTMLInputElement);
}

export class DomInputAdapter<Type extends InputType> extends InputComponentAdapter<Type, HTMLInputElement> {
  read(element: HTMLInputElement): InputSnapshot {
    return readInput(element);
  }
  focus(element: HTMLInputElement, options?: FocusOptions): void {
    element.focus(options);
  }
  blur(element: HTMLInputElement): void {
    element.blur();
  }
  override clear(element: HTMLInputElement): void {
    element.value = "";
  }
}

export class DomTextareaAdapter extends TextareaComponentAdapter<HTMLTextAreaElement> {
  read(element: HTMLTextAreaElement): TextareaSnapshot {
    return readTextarea(element);
  }
  focus(element: HTMLTextAreaElement, options?: FocusOptions): void {
    element.focus(options);
  }
  blur(element: HTMLTextAreaElement): void {
    element.blur();
  }
}

export class DomSelectAdapter<Type extends SelectType> extends SelectComponentAdapter<Type, HTMLSelectElement> {
  read(element: HTMLSelectElement): SelectSnapshot {
    return readSelect(element);
  }
  focus(element: HTMLSelectElement, options?: FocusOptions): void {
    element.focus(options);
  }
  blur(element: HTMLSelectElement): void {
    element.blur();
  }
}

export class DomFieldsetAdapter<Type extends FieldsetType> extends FieldsetComponentAdapter<Type, DomElementFor<Type>> {
  read(element: DomElementFor<Type>): SnapshotForType<Type> {
    // `DomElementFor` already says which element each type has.
    return readAny(element) as SnapshotForType<Type>;
  }
  focus(element: DomElementFor<Type>, options?: FocusOptions): void {
    element.focus(options);
  }
  blur(element: DomElementFor<Type>): void {
    element.blur();
  }
  override clear(element: DomElementFor<Type>): void {
    element.value = "";
  }
}
