import type { FormControl } from "../control/FormControl.js";
import { ElementAdapter } from "../element/adapter.js";
import type { ElementSnapshot } from "../element/snapshots.js";
import { ElementKind } from "../element/types.js";
import { kindRegistry } from "../kind/registry.js";
import type { ItemKey } from "../validation/types.js";

/** What the form uses of a component without a native element. A `<button>` has it, and so does an object with `focus`. */
export interface Focusable {
  focus(options?: FocusOptions): void;
  blur?(): void;
  readonly disabled?: boolean;
}

/** The value that an element has to show, with the browser's names. A file input has none: nobody can set its files. */
export interface ElementView {
  /** A list in a multiple select. In a radio, the value of its option. */
  readonly value?: string | readonly string[];
  readonly checked?: boolean;
}

/** `control` is `undefined` when its item doesn't exist yet. */
export function viewOf(kind: ElementKind, control: FormControl<ElementKind> | undefined, part: ItemKey | undefined): ElementView {
  const value: unknown = control?.controlValue;
  switch (kind) {
    case ElementKind.RadioGroup:
      return { value: String(part), checked: value === part };
    case ElementKind.Checkbox:
      return { checked: value === true };
    case ElementKind.File:
      return {};
    case ElementKind.Select:
      return { value: (value as string | undefined) ?? "" };
    case ElementKind.SelectMultiple:
      return { value: (value as readonly string[] | undefined) ?? [] };
    default:
      // The text of the element, not its value: "1.50" must not become "1.5" while the person types.
      return { value: control && "value" in control.data ? control.data.value : "" };
  }
}

/**
 * Whether the element can show the control's value. A select can't when the option isn't there yet (for example,
 * the options are still loading), and a file input never shows files that the person didn't choose.
 */
export function canShow(snapshot: ElementSnapshot, control: FormControl<ElementKind>): boolean {
  const value: unknown = control.controlValue;
  if ("options" in snapshot) {
    const options = snapshot.options.map((option) => option.value);
    return [value].flat().every((selected) => selected === "" || options.includes(selected as string));
  }
  if (control.kind === ElementKind.File && "files" in snapshot) {
    const files = value as readonly File[];
    return files.length === snapshot.files.length && files.every((file, i) => file === snapshot.files[i]);
  }
  return true;
}

/**
 * Whether the form emptied a value that the element still has, in the two cases that setting its value doesn't solve:
 * chosen files, and text that isn't a number or a date (its `value` is already "").
 */
export function hasLeftovers(snapshot: ElementSnapshot, { data }: FormControl<ElementKind>): boolean {
  if (!("files" in snapshot)) return false;
  const hasOldText = snapshot.badInput && "badInput" in data && !data.badInput && data.value === "";
  const hasOldFiles = "files" in data && data.files.length === 0 && snapshot.files.length > 0;
  return hasOldText || hasOldFiles;
}

/** What would be read from an element with the value of `control`, for a component without one. */
export function readTarget(target: Focusable, control: FormControl<ElementKind>): ElementAdapter<ElementSnapshot> {
  return new ElementAdapter<ElementSnapshot>(snapshotOf(control, target.disabled === true), {
    focus: (options) => target.focus(options),
    blur: () => target.blur?.(),
  });
}

function snapshotOf({ kind, controlValue, data }: FormControl<ElementKind>, disabled: boolean): ElementSnapshot {
  const value = "value" in data ? data.value : "";
  switch (kindRegistry[kind].tag) {
    case "textarea":
      return { disabled, value };
    case "select": {
      // Every value is an option: the component decides which ones can be chosen.
      const selected = [controlValue as string | readonly string[]].flat().filter((option) => option !== "");
      const options = selected.map((option) => ({ value: option, selected: true, disabled: false }));
      return { disabled, multiple: kind === ElementKind.SelectMultiple, options };
    }
    case "input":
      return {
        disabled,
        type: kind.slice(kind.indexOf(":") + 1),
        value,
        badInput: false,
        checked: "checked" in data && data.checked,
        files: "files" in data ? data.files : [],
      };
  }
}
