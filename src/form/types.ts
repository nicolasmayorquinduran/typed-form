import type { ElementKind, ItemKind } from "../element/types.js";
import type { AnyComponentAdapter } from "../component/ComponentAdapter.js";
import type { FieldShape, ShapeOf } from "../component/shape.js";
import type { FormArrayControl } from "../control/FormArrayControl.js";
import type { FormControl } from "../control/FormControl.js";
import type { ArrayControlData, ArrayCustomRule, ArrayItem, ArrayRules, CustomRule } from "../control/types.js";
import type { ItemKey } from "../validation/types.js";
import type { ControlData, ControlValueFor, RulesFor } from "../kind/types.js";

export type FieldShapes<Payload> = { readonly [K in keyof Payload]-?: FieldShape };

/** The adapter of every field. */
export type FieldAdapters<Payload> = { readonly [K in keyof Payload]-?: AnyComponentAdapter };

/** The shapes of a config, inferred from the adapters. */
export type ShapesOf<Payload, Adapters extends FieldAdapters<Payload>> = {
  readonly [K in keyof Payload]-?: ShapeOf<Adapters[K]>;
};

export interface FieldConfig<Payload, K extends keyof Payload, Kind extends ElementKind> {
  /** Renders the field and reads its element. The field's kind is inferred from it. */
  readonly Adapter: AnyComponentAdapter;
  /** Only array fields have rules about the list. */
  readonly arrayRules?: never;
  /**
   * Turns the control's data (typed by its kind) into the type the payload declares for this field. Not
   * called for an invalid field. Throw a `ToPayloadError` when the value cannot be converted.
   */
  toPayload(data: ControlData<Kind>): Payload[K];
  /** Only the rules of this kind's validation set. */
  readonly rules?: RulesFor<Kind>;
  readonly customRules?: readonly CustomRule<Kind>[];
}

/** A field with a fieldset, which repeats one kind: several emails, a list of checkboxes… */
export interface ArrayFieldConfig<Payload, K extends keyof Payload, Kind extends ItemKind> {
  /** Renders the list and reads the element of each item. */
  readonly Adapter: AnyComponentAdapter;
  toPayload(data: ArrayControlData<Kind>): Payload[K];
  /** The rules of each item. */
  readonly rules?: RulesFor<Kind>;
  /** The rules of the list: how many items must have a value. */
  readonly arrayRules?: ArrayRules;
  readonly customRules?: readonly ArrayCustomRule<Kind>[];
}

/** The config of one field whose shape is already known. */
export type FieldConfigOf<Payload, K extends keyof Payload, Shape extends FieldShape> = Shape["array"] extends true
  ? ArrayFieldConfig<Payload, K, Extract<Shape["kind"], ItemKind>>
  : FieldConfig<Payload, K, Shape["kind"]>;

/**
 * The fields of a form. The adapters are inferred one by one, before TypeScript looks at the functions. That is
 * how `toPayload` and `subscriptions` know the type of every field.
 */
export type FieldsConfig<Payload, Adapters extends FieldAdapters<Payload>> = {
  readonly [K in keyof Adapters]: { readonly Adapter: Adapters[K] };
} & {
  readonly [K in keyof Payload]-?: FieldConfigOf<Payload, K, ShapeOf<Adapters[K]>> & OneKind<ShapeOf<Adapters[K]>["kind"]>;
} & {
  // A field that the payload doesn't have.
  readonly [K in Exclude<keyof Adapters, keyof Payload>]: never;
};

/** Rejects an adapter whose `type` could be one of several: its field would accept the rules of all of them. */
type OneKind<Kind extends ElementKind> = IsUnion<Kind> extends true ? { readonly Adapter: never } : unknown;

type IsUnion<T, Whole = T> = [T] extends [never] ? false : T extends unknown ? ([Whole] extends [T] ? false : true) : never;

export type KindOf<Field> = Field extends { readonly kind: infer Kind extends ElementKind } ? Kind : never;

/** `Kind` when the field is an array of it; otherwise `never`. */
export type ItemKindOf<Field> = Field extends { readonly array: true; readonly kind: infer Kind extends ItemKind } ? Kind : never;

type IsArrayField<Field> = [ItemKindOf<Field>] extends [never] ? false : true;

/** The control of a field, decided by its config. */
export type ControlOf<Field> = IsArrayField<Field> extends true
  ? FormArrayControl<ItemKindOf<Field>>
  : FormControl<KindOf<Field>>;

/** What `setControlValue`/`patchControlValue` take for a field, decided by its config. */
export type FieldValueOf<Field> = IsArrayField<Field> extends true
  ? readonly ArrayItem<ItemKindOf<Field>>[]
  : ControlValueFor<KindOf<Field>>;

/** The extra argument that says which item an element belongs to: required for array fields, absent for the rest. */
export type ItemKeyArg<Field> = IsArrayField<Field> extends true ? [key: ItemKey] : [];

/** What `removeElement` takes besides the field: the item's key for array fields, the element for the rest. */
export type RemovedElementArg<Field, Element> = IsArrayField<Field> extends true ? [key: ItemKey] : [element?: Element];

/** The payload keys whose field is an array. */
export type ArrayFieldOf<Payload, Shapes extends FieldShapes<Payload>> = {
  [K in keyof Payload]-?: IsArrayField<Shapes[K]> extends true ? K : never;
}[keyof Payload];

/** The public properties of a control, without its methods. */
export type ControlProperties<Control> = {
  readonly [P in keyof Control as Control[P] extends (...args: never[]) => unknown ? never : P]: Control[P];
};

/** What a field uses to react to the other fields. */
export interface SubscriptionContext<Payload, Shapes extends FieldShapes<Payload>, Self extends keyof Payload> {
  /**
   * Subscribes this field to a property of another one. `react` receives the property and this field's
   * control, and returns the next control (the same one when there is nothing to change). It runs once
   * when the form is created, and then every time the property's content changes. A value set while the
   * form is created is also the field's `initialControlValue`.
   */
  on<K extends Exclude<keyof Payload, Self>, P extends keyof ControlProperties<ControlOf<Shapes[K]>>>(
    field: K,
    property: P,
    react: (selected: ControlOf<Shapes[K]>[P], own: ControlOf<Shapes[Self]>) => ControlOf<Shapes[Self]>,
  ): void;
  /** The same, for whatever `select` returns: something inside a property, or a combination of several. */
  on<K extends Exclude<keyof Payload, Self>, Selected>(
    field: K,
    select: (control: ControlProperties<ControlOf<Shapes[K]>>) => Selected,
    react: (selected: Selected, own: ControlOf<Shapes[Self]>) => ControlOf<Shapes[Self]>,
  ): void;
}

/** How each field reacts to the others. Part of the config, so every copy of the form shares it. */
export type Subscriptions<Payload, Shapes extends FieldShapes<Payload>> = {
  readonly [Self in keyof Payload]?: (context: SubscriptionContext<Payload, Shapes, Self>) => void;
};

export interface TypedFormConfig<Payload, Shapes extends FieldShapes<Payload>> {
  readonly fields: { readonly [K in keyof Payload]-?: FieldConfigOf<Payload, K, Shapes[K]> };
  readonly subscriptions?: Subscriptions<Payload, Shapes>;
}

/** One control per field, typed by its kind. Every field has one, even when it is optional in `Payload`. */
export type ControlsOf<Payload, Shapes extends FieldShapes<Payload>> = {
  readonly [K in keyof Payload]-?: ControlOf<Shapes[K]>;
};

/** Values for `setControlValue`/`patchControlValue`, typed by each field's kind. */
export type FieldValues<Payload, Shapes extends FieldShapes<Payload>> = {
  readonly [K in keyof Payload]?: FieldValueOf<Shapes[K]>;
};

/** What `focusFirstInvalid` did, so the app can handle invalid fields that are not rendered. */
export interface FocusInvalidResult<Payload> {
  /** The field that received focus. `undefined` when no invalid field has an element. */
  readonly focused: keyof Payload | undefined;
  /** Invalid fields that came before `focused` (or all of them) but have no element to focus. */
  readonly skipped: readonly (keyof Payload)[];
}

export type PartialPayload<Payload> = {
  readonly [K in keyof Payload]: Payload[K] | undefined;
};
