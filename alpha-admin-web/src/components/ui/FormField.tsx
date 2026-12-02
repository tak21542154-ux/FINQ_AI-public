/**
 * FormField.tsx — Form field with label, error, and helper text
 * Usage:
 * <FormField label="이메일" name="email" error={errors.email} helper="이메일 형식으로 입력하세요">
 *   <input type="email" {...register("email")} />
 * </FormField>
 */

import React, { forwardRef } from "react";

interface FormFieldProps {
  label: string;
  name: string;
  error?: string;
  helper?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const FormField = forwardRef<HTMLInputElement, FormFieldProps>((
  { label, name, error, helper, required = false, className = "", children },
  ref
) => {
  return (
    <div className={`form-field ${className}`.trim()}>
      <label htmlFor={name} className="block text-sm font-medium mb-1.5" style={{ color: "var(--text-secondary)" }}>
        {label}
        {required && <span style={{ color: "var(--danger)", marginLeft: 4 }}>*</span>}
      </label>
      <div className="relative">
        {React.cloneElement(children as React.ReactElement, {
          ...(ref ? { ref } as any : {}),
          id: name,
          "aria-invalid": !!error,
          "aria-describedby": error ? `${name}-error` : helper ? `${name}-helper` : undefined,
          className: `${(children as React.ReactElement).props.className || ""} ${error ? "error-validate" : ""}`.trim()
        })}
      </div>
      {error && (
        <div id={`${name}-error`} className="error-message" role="alert">
          {error}
        </div>
      )}
      {!error && helper && (
        <div id={`${name}-helper`} className="helper-text">
          {helper}
        </div>
      )}
    </div>
  );
});

FormField.displayName = "FormField";
