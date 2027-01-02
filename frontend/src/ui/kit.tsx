import { useEffect, useId, useRef, useState } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useApp } from "../state";
import { plain, toShown, toSI, unitOf, type Quantity } from "../units";

type Tone = "good" | "warn" | "bad" | "plain";

export function Button({
  kind = "plain",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "plain" | "link" }) {
  return <button type="button" {...rest} className={`btn ${kind} ${rest.className ?? ""}`} />;
}

const SIGNS: Record<Tone, string> = { good: "M3 8.5l3.2 3.2L13 4.8", warn: "M8 3.5v5.5M8 12v.6", bad: "M4 4l8 8M12 4l-8 8", plain: "M4 8h8" };
/* State is never shown by color alone: each one has a sign and a word. */
export function Status({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`status ${tone}`}>
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
        <path d={SIGNS[tone]} />
      </svg>
      <span>{children}</span>
    </span>
  );
}

export function Notice({
  tone = "plain",
  title,
  children,
  actions,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={`notice ${tone}`} role={tone === "bad" ? "alert" : "status"}>
      <div>
        {title && <strong>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function Tabs<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, ReactNode])[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: (ids: { id: string; describedBy: string | undefined }) => ReactNode;
}) {
  const id = useId(),
    note = `${id}-note`,
    has = Boolean(hint || error);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, describedBy: has ? note : undefined })}
      {has && (
        <p id={note} className={error ? "hint wrong" : "hint"}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function TextField(props: {
  label: ReactNode;
  value: string;
  hint?: ReactNode;
  error?: ReactNode;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={props.label} hint={props.hint} error={props.error}>
      {({ id, describedBy }) => (
        <input
          id={id}
          type="text"
          value={props.value}
          aria-describedby={describedBy}
          aria-invalid={props.error ? true : undefined}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

/* Shows the chosen unit and reports SI. While the text is not a number, the last value stays in the
 * project and the engine commands are switched off. */
export function NumberField(props: {
  label: ReactNode;
  value: number;
  onChange: (value: number) => void;
  quantity?: Quantity;
  unit?: string;
  factor?: number;
  digits?: number;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  const { units, markInvalid } = useApp(),
    key = useId(),
    unit = props.quantity && unitOf(props.quantity, units),
    digits = props.digits ?? (unit ? unit.digits + 2 : 6),
    show = (v: number) =>
      plain(props.quantity ? toShown(v, props.quantity, units) : v * (props.factor ?? 1), digits),
    read = (text: string) => {
      const v = Number(text.trim().replace("−", "-"));
      if (!text.trim() || !Number.isFinite(v)) return null;
      return props.quantity ? toSI(v, props.quantity, units) : v / (props.factor ?? 1);
    };
  const [text, setText] = useState(() => show(props.value)),
    wrong = !props.disabled && read(text) === null,
    shownValue = show(props.value);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setText(shownValue);
  }, [shownValue]);
  useEffect(() => {
    markInvalid(key, wrong);
    return () => markInvalid(key, false);
  }, [key, wrong, markInvalid]);
  const suffix = props.unit ?? unit?.label;
  return (
    <Field label={props.label} hint={props.hint} error={wrong ? "Enter a number" : undefined}>
      {({ id, describedBy }) => (
        <div className="number">
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            disabled={props.disabled}
            aria-describedby={describedBy}
            aria-invalid={wrong || undefined}
            onFocus={() => (editing.current = true)}
            onBlur={() => {
              editing.current = false;
              if (!wrong) setText(shownValue);
            }}
            onChange={(e) => {
              setText(e.target.value);
              const v = read(e.target.value);
              if (v !== null) props.onChange(v);
            }}
          />
          {suffix && <span aria-hidden="true">{suffix}</span>}
          {suffix && <span className="sr">{suffix}</span>}
        </div>
      )}
    </Field>
  );
}

export function SelectField<T extends string>(props: {
  label: ReactNode;
  value: T;
  options: readonly (readonly [T, string, boolean?])[];
  hint?: ReactNode;
  onChange: (value: T) => void;
}) {
  return (
    <Field label={props.label} hint={props.hint}>
      {({ id, describedBy }) => (
        <select
          id={id}
          value={props.value}
          aria-describedby={describedBy}
          onChange={(e) => props.onChange(e.target.value as T)}
        >
          {props.options.map(([value, text, off]) => (
            <option key={value} value={value} disabled={off}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export function Check(props: {
  label: ReactNode;
  checked: boolean;
  disabled?: boolean;
  hideLabel?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span className={props.hideLabel ? "sr" : undefined}>{props.label}</span>
    </label>
  );
}

export function Facts({ items, wide }: { items: [ReactNode, ReactNode][]; wide?: boolean }) {
  return (
    <dl className={wide ? "facts wide" : "facts"}>
      {items.map(([name, value], i) => (
        <div key={i}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
    >
      <div className="dialog">
        <header>
          <h2 id={id}>{title}</h2>
          <Button kind="link" onClick={() => ref.current?.close()}>
            Close
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function PageHead({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </header>
  );
}

export function Hash({ value }: { value: string | null | undefined }) {
  if (!value) return <>Not recorded</>;
  return (
    <code title={value}>
      {value.slice(0, 12)}…<span className="sr">{value}</span>
    </code>
  );
}

/* Saves a file through the browser. The desktop shell will use a native dialog instead. */
export function download(name: string, value: unknown) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + "\n"], { type: "application/json" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* What the engine refused, or what the prototype cannot answer. */
export function EngineNotice() {
  const { error, clearError, restoreSample, project, route, go } = useApp();
  if (!error) return null;
  const recorded = error.code === "NOT_RECORDED";
  return (
    <Notice
      tone={recorded ? "warn" : "bad"}
      title={recorded ? "This prototype has no answer for these inputs" : "The engine could not finish"}
      actions={
        <>
          {recorded && project.sample && (route === "mission" || route === "ranking") && (
            <Button onClick={restoreSample}>Restore recorded inputs</Button>
          )}
          {recorded && !project.sample && <Button onClick={() => go("projects")}>Open a sample project</Button>}
          <Button kind="link" onClick={clearError}>
            Dismiss
          </Button>
        </>
      }
    >
      {error.message}
      {recorded && " It replays saved results and does not calculate. The connected app would run the engine here."}
    </Notice>
  );
}
