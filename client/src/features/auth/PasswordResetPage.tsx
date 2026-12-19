import { zodResolver } from "@hookform/resolvers/zod";
import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation } from "react-router-dom";
import { z } from "zod";
import { FormField } from "../../components/ui/FormField";
import { brandConfig } from "../../config/brand";
import { ApiClientError } from "../../lib/apiClient";
import { authApi } from "./authApi";

const requestSchema = z.object({
  email: z.string().trim().min(1, "Vui lòng nhập địa chỉ email").email("Địa chỉ email không hợp lệ"),
});

const resetSchema = z
  .object({
    code: z.string().regex(/^\d{6}$/, "Mã xác minh gồm 6 chữ số"),
    password: z
      .string()
      .min(8, "Mật khẩu phải có tối thiểu 8 ký tự")
      .max(128, "Mật khẩu không được vượt quá 128 ký tự")
      .regex(/[A-Z]/, "Mật khẩu phải chứa ít nhất 1 chữ cái viết hoa")
      .regex(/[a-z]/, "Mật khẩu phải chứa ít nhất 1 chữ cái viết thường")
      .regex(/[0-9]/, "Mật khẩu phải chứa ít nhất 1 chữ số"),
    confirmPassword: z.string().min(1, "Vui lòng nhập lại mật khẩu"),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Mật khẩu nhập lại không khớp",
  });

type RequestFormValues = z.infer<typeof requestSchema>;
type ResetFormValues = z.infer<typeof resetSchema>;

interface LocationState {
  email?: string;
}

const statusStyle: React.CSSProperties = {
  padding: "var(--space-3) var(--space-4)",
  marginBottom: "var(--space-5)",
  borderRadius: "var(--radius-md)",
  backgroundColor: "var(--color-status-success-bg)",
  color: "var(--color-status-success)",
  fontSize: "var(--text-body-sm)",
};

const errorStyle: React.CSSProperties = {
  ...statusStyle,
  backgroundColor: "var(--color-status-danger-bg)",
  color: "var(--color-status-danger)",
};

export const PasswordResetPage: React.FC = () => {
  const location = useLocation();
  const navigationState = (location.state as LocationState | null) ?? null;
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requestedEmail, setRequestedEmail] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [resetComplete, setResetComplete] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);

  const requestForm = useForm<RequestFormValues>({
    resolver: zodResolver(requestSchema),
    defaultValues: { email: navigationState?.email ?? "" },
  });
  const resetForm = useForm<ResetFormValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { code: "", password: "", confirmPassword: "" },
  });
  const emailField = requestForm.register("email");

  const requestReset = async (): Promise<void> => {
    if (!(await requestForm.trigger("email"))) return;
    setError(null);
    setNotice(null);
    setSendingCode(true);
    try {
      const email = requestForm.getValues("email").trim().toLowerCase();
      await authApi.requestPasswordReset({ email });
      setRequestedEmail(email);
      setCodeSent(true);
      setNotice("Nếu email thuộc một tài khoản, mã xác minh sẽ được gửi đến hộp thư đó. Hãy kiểm tra cả thư mục Spam.");
    } catch (requestError) {
      setError(
        requestError instanceof ApiClientError
          ? requestError.message
          : "Không thể gửi yêu cầu lúc này. Vui lòng thử lại sau."
      );
    } finally {
      setSendingCode(false);
    }
  };

  const confirmReset = async (values: ResetFormValues): Promise<void> => {
    setError(null);
    setNotice(null);
    const email = requestForm.getValues("email").trim().toLowerCase();
    if (!codeSent || email !== requestedEmail) {
      setError("Hãy gửi mã xác minh đến email này trước khi tiếp tục.");
      return;
    }

    try {
      await authApi.resetPassword({
        email,
        code: values.code,
        password: values.password,
      });
      setResetComplete(true);
      setNotice("Mật khẩu đã được cập nhật. Bạn có thể đăng nhập bằng mật khẩu mới.");
    } catch (requestError) {
      setError(
        requestError instanceof ApiClientError
          ? requestError.message
          : "Không thể đặt lại mật khẩu lúc này. Vui lòng thử lại sau."
      );
    }
  };

  return (
    <section
      className="container-editorial"
      style={{
        paddingTop: "var(--space-10)",
        paddingBottom: "var(--space-10)",
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div className="surface-card" style={{ width: "100%", maxWidth: "480px", padding: "var(--space-8)" }}>
        <span className="eyebrow-label">{brandConfig.name} — Account Recovery</span>
        <h1
          style={{
            fontSize: "var(--text-heading-lg)",
            marginTop: "var(--space-2)",
            marginBottom: "var(--space-2)",
          }}
        >
          Quên mật khẩu?
        </h1>
        <p
          style={{
            fontSize: "var(--text-body-sm)",
            color: "var(--color-text-muted)",
            marginBottom: "var(--space-6)",
          }}
        >
          Nhập email, lấy mã xác minh gửi qua email, rồi đặt mật khẩu mới ngay trên trang này. Mã hết hạn sau 10 phút.
        </p>

        {notice ? <div role="status" style={statusStyle}>{notice}</div> : null}
        {error ? <div role="alert" style={errorStyle}>{error}</div> : null}

        {resetComplete ? (
          <Link className="btn-luxury btn-luxury--primary" to="/login" style={{ display: "block", textAlign: "center" }}>
            Đến trang đăng nhập
          </Link>
        ) : (
          <form onSubmit={resetForm.handleSubmit(confirmReset)} noValidate>
            <FormField
              id="reset-request-email"
              type="email"
              label="Địa chỉ Email"
              placeholder="you@example.com"
              autoComplete="email"
              required
              errorMessage={requestForm.formState.errors.email?.message}
              {...emailField}
              onChange={(event) => {
                emailField.onChange(event);
                const nextEmail = event.target.value.trim().toLowerCase();
                if (codeSent && nextEmail !== requestedEmail) {
                  setCodeSent(false);
                  setRequestedEmail("");
                  setNotice(null);
                  resetForm.setValue("code", "");
                }
              }}
            />
            <div style={{ display: "grid", gap: "0.4rem", marginBottom: "1.15rem" }}>
              <label
                htmlFor="reset-code"
                style={{ fontSize: "var(--text-body-sm)", fontWeight: 600, color: "var(--color-text-charcoal)" }}
              >
                Mã xác minh
              </label>
              <div
                style={{
                  display: "flex",
                  overflow: "hidden",
                  border: resetForm.formState.errors.code
                    ? "1px solid var(--color-status-danger)"
                    : "1px solid var(--color-border-hairline)",
                  borderRadius: "var(--radius-md)",
                  backgroundColor: "var(--color-bg-cream)",
                }}
              >
                <input
                  id="reset-code"
                  type="text"
                  placeholder="Mã xác nhận"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  aria-invalid={Boolean(resetForm.formState.errors.code)}
                  aria-describedby={resetForm.formState.errors.code ? "reset-code-error" : undefined}
                  style={{
                    width: "100%",
                    minWidth: 0,
                    padding: "0.8rem 1rem",
                    border: 0,
                    outline: 0,
                    background: "transparent",
                    color: "var(--color-text-charcoal)",
                    fontSize: "var(--text-body-md)",
                  }}
                  {...resetForm.register("code")}
                />
                <button
                  type="button"
                  disabled={sendingCode}
                  onClick={() => void requestReset()}
                  style={{
                    padding: "0 1rem",
                    border: 0,
                    borderLeft: "1px solid var(--color-border-hairline)",
                    background: "transparent",
                    color: "var(--color-accent-rose-gold)",
                    fontSize: "var(--text-body-sm)",
                    cursor: sendingCode ? "wait" : "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {sendingCode ? "Đang gửi..." : codeSent ? "Gửi lại" : "Gửi"}
                </button>
              </div>
              {resetForm.formState.errors.code?.message ? (
                <p id="reset-code-error" role="alert" style={{ fontSize: "var(--text-caption-xs)", color: "var(--color-status-danger)" }}>
                  {resetForm.formState.errors.code.message}
                </p>
              ) : null}
            </div>
            <FormField
              id="reset-password"
              type="password"
              label="Mật khẩu mới"
              placeholder="Vui lòng nhập mật khẩu"
              autoComplete="new-password"
              required
              errorMessage={resetForm.formState.errors.password?.message}
              {...resetForm.register("password")}
            />
            <FormField
              id="reset-confirm-password"
              type="password"
              label="Nhập lại mật khẩu mới"
              placeholder="Vui lòng nhập lại mật khẩu"
              autoComplete="new-password"
              required
              errorMessage={resetForm.formState.errors.confirmPassword?.message}
              {...resetForm.register("confirmPassword")}
            />
            <button
              type="submit"
              className="btn-luxury btn-luxury--primary"
              disabled={resetForm.formState.isSubmitting}
              style={{ width: "100%", marginTop: "var(--space-2)" }}
            >
              {resetForm.formState.isSubmitting ? "Đang cập nhật..." : "Đặt lại mật khẩu"}
            </button>
          </form>
        )}

        {!resetComplete ? (
          <p style={{ textAlign: "center", marginTop: "var(--space-3)", fontSize: "var(--text-body-sm)" }}>
            <Link to="/login" style={{ color: "var(--color-accent-rose-gold)", textDecoration: "underline" }}>
              Quay lại đăng nhập
            </Link>
          </p>
        ) : null}
      </div>
    </section>
  );
};
