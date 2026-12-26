import type { InputSnapshot, SelectSnapshot, TextareaSnapshot } from "../element/snapshots.js";
import { ElementKind } from "../element/types.js";

/**
 * The kind of each element, by the `type` that the browser gives it: `element.type` is also "textarea",
 * "select-one" and "select-multiple" for the elements that are not an `<input>`.
 */
export const kindByType = {
  text: ElementKind.Text,
  search: ElementKind.Search,
  password: ElementKind.Password,
  hidden: ElementKind.Hidden,
  email: ElementKind.Email,
  url: ElementKind.Url,
  tel: ElementKind.Tel,
  number: ElementKind.Number,
  range: ElementKind.Range,
  date: ElementKind.Date,
  time: ElementKind.Time,
  "datetime-local": ElementKind.DatetimeLocal,
  month: ElementKind.Month,
  week: ElementKind.Week,
  color: ElementKind.Color,
  checkbox: ElementKind.Checkbox,
  file: ElementKind.File,
  radio: ElementKind.RadioGroup,
  textarea: ElementKind.Textarea,
  "select-one": ElementKind.Select,
  "select-multiple": ElementKind.SelectMultiple,
} as const;

/** What a fieldset can repeat: any element. */
export type FieldsetType = keyof typeof kindByType;

/** The `type` of a field with a single `<input>`. A radio is always part of a group, so it goes in a fieldset. */
export type InputType = Exclude<FieldsetType, "radio" | "textarea" | SelectType>;

/** The `type` of a `<select>`: with one option, or with several. */
export type SelectType = "select-one" | "select-multiple";

export type KindForType<Type extends FieldsetType> = (typeof kindByType)[Type];

/** What an adapter reads from an element of this `type`. */
export type SnapshotForType<Type extends FieldsetType> = Type extends SelectType
  ? SelectSnapshot
  : Type extends "textarea"
    ? TextareaSnapshot
    : InputSnapshot;
