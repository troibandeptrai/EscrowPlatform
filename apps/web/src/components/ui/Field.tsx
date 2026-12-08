import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  leading?: ReactNode;
}

export function Field({ label, hint, error, leading, id, className = "", ...props }: FieldProps) {
  const inputId = id ?? props.name;
  return (
    <div className="field">
      <label className="field__label" htmlFor={inputId}>{label}{props.required && <span className="required-mark"> *</span>}</label>
      <div className={`field__control${leading ? " field__control--leading" : ""}${error ? " field__control--error" : ""}`}>
        {leading && <span className="field__leading">{leading}</span>}
        <input id={inputId} className={`input ${className}`} aria-invalid={Boolean(error)} aria-describedby={hint || error ? `${inputId}-hint` : undefined} {...props} />
      </div>
      {(hint || error) && <p className={`field__hint${error ? " field__hint--error" : ""}`} id={`${inputId}-hint`}>{error ?? hint}</p>}
    </div>
  );
}

interface TextareaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function TextareaField({ label, hint, error, id, className = "", ...props }: TextareaFieldProps) {
  const inputId = id ?? props.name;
  return (
    <div className="field">
      <label className="field__label" htmlFor={inputId}>{label}{props.required && <span className="required-mark"> *</span>}</label>
      <textarea id={inputId} className={`textarea ${className}`} aria-invalid={Boolean(error)} aria-describedby={hint || error ? `${inputId}-hint` : undefined} {...props} />
      {(hint || error) && <p className={`field__hint${error ? " field__hint--error" : ""}`} id={`${inputId}-hint`}>{error ?? hint}</p>}
    </div>
  );
}
