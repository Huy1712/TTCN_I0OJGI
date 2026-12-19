import React, { forwardRef, useState } from "react";

export interface FormFieldProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  errorMessage?: string;
  helperText?: string;
}

export const FormField = forwardRef<HTMLInputElement, FormFieldProps>(
  ({ id, label, errorMessage, helperText, required, style, type, ...rest }, ref) => {
    const [passwordVisible, setPasswordVisible] = useState(false);
    const isPassword = type === "password";
    const errorId = id ? `${id}-error` : undefined;
    const helperId = id ? `${id}-helper` : undefined;

    return (
      <div style={{ display: "grid", gap: "0.4rem", marginBottom: "1.15rem" }}>
        <label
          htmlFor={id}
          style={{
            fontSize: "var(--text-body-sm)",
            fontWeight: 600,
            color: "var(--color-text-charcoal)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
          }}
        >
          <span>
            {label}
            {required ? (
              <span
                aria-hidden="true"
                style={{ color: "var(--color-accent-rose-pink)", marginLeft: "0.25rem" }}
              >
                *
              </span>
            ) : null}
          </span>
        </label>

        <div style={{ position: "relative" }}>
          <input
            id={id}
            ref={ref}
            type={isPassword && passwordVisible ? "text" : type}
            required={required}
            aria-invalid={Boolean(errorMessage)}
            aria-describedby={
              errorMessage ? errorId : helperText ? helperId : undefined
            }
            style={{
              width: "100%",
              padding: "0.8rem 1rem",
              paddingRight: isPassword ? "2.8rem" : undefined,
              borderRadius: "var(--radius-md)",
              border: errorMessage
                ? "1px solid var(--color-status-danger)"
                : "1px solid var(--color-border-hairline)",
              backgroundColor: "var(--color-bg-cream)",
              color: "var(--color-text-charcoal)",
              fontSize: "var(--text-body-md)",
              transition: "border-color var(--duration-fast) var(--ease-editorial)",
              ...style,
            }}
            {...rest}
          />
          {isPassword ? (
            <button
              type="button"
              aria-label={passwordVisible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              aria-pressed={passwordVisible}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setPasswordVisible((visible) => !visible)}
              style={{
                position: "absolute",
                top: "50%",
                right: "0.65rem",
                display: "grid",
                placeItems: "center",
                width: "2rem",
                height: "2rem",
                padding: 0,
                border: 0,
                borderRadius: "50%",
                background: "transparent",
                color: "var(--color-text-muted)",
                cursor: "pointer",
                transform: "translateY(-50%)",
              }}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {passwordVisible ? (
                  <>
                    <path d="M3 3l18 18" />
                    <path d="M10.6 10.6a2 2 0 002.8 2.8" />
                    <path d="M9.9 5.2A10.7 10.7 0 0112 5c5.5 0 9 7 9 7a14.6 14.6 0 01-3 3.8" />
                    <path d="M6.2 6.2C3.9 7.7 2 12 2 12s3.5 7 10 7a10.5 10.5 0 004.1-.8" />
                  </>
                ) : (
                  <>
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
                    <circle cx="12" cy="12" r="3" />
                  </>
                )}
              </svg>
            </button>
          ) : null}
        </div>

        {helperText && !errorMessage ? (
          <p
            id={helperId}
            style={{
              fontSize: "var(--text-caption-xs)",
              color: "var(--color-text-subtle)",
            }}
          >
            {helperText}
          </p>
        ) : null}

        {errorMessage ? (
          <p
            id={errorId}
            role="alert"
            style={{
              fontSize: "var(--text-caption-xs)",
              fontWeight: 500,
              color: "var(--color-status-danger)",
            }}
          >
            {errorMessage}
          </p>
        ) : null}
      </div>
    );
  }
);

FormField.displayName = "FormField";
