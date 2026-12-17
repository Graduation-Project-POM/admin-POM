import React from 'react';
import { Box, MenuItem } from '@mui/material';
import { Label } from '../label/Label';
import { Input } from '../input/Input';

interface FormFieldOption {
  label: string;
  value: string;
}

interface FormFieldProps {
  label: string;
  name: string;
  value: string | number | boolean;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  /** Called when the field loses focus (used for real-time validation). */
  onBlur?: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  multiline?: boolean;
  rows?: number;
  select?: boolean;
  options?: FormFieldOption[];
  error?: boolean;
  helperText?: string;
  autoComplete?: string;
  /**
   * When false, the field is still marked required (asterisk, aria-required)
   * but the browser's native `required` check is skipped, so the form's own
   * submit handler validates it and shows a visible message. Needed for MUI
   * selects: their native input is hidden, so a native validation failure
   * blocks the submit with no visible feedback.
   */
  nativeRequired?: boolean;
  /** Selects only: render the label of the option whose value is '' (a placeholder). */
  displayEmpty?: boolean;
  /** Read-only field (shown greyed out, not submitted by the browser's own checks). */
  disabled?: boolean;
  /** Text direction of the input itself, e.g. 'ltr' for e-mail addresses in RTL pages. */
  inputDir?: 'ltr' | 'rtl';
  children?: React.ReactNode;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  name,
  value,
  onChange,
  onBlur,
  type = 'text',
  placeholder,
  required = false,
  multiline = false,
  rows = 1,
  select = false,
  options,
  error = false,
  helperText,
  autoComplete,
  nativeRequired = true,
  displayEmpty = false,
  disabled,
  inputDir,
  children,
}) => {
  const isSelect = select || type === 'select' || Boolean(options);
  const inputType = type === 'select' || type === 'switch' ? 'text' : type;

  // Ties the visible label to the control and points the field's error text at
  // it, so assistive tech announces "<label>, <error>" instead of a bare box.
  const fieldId = `field-${name}`;
  const helperId = helperText ? `${fieldId}-helper` : undefined;

  return (
    <Box sx={{ width: '100%' }}>
      <Label required={required} htmlFor={fieldId}>
        {label}
      </Label>
      <Input
        id={fieldId}
        name={name}
        type={inputType}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        placeholder={placeholder}
        required={required && nativeRequired}
        error={error}
        helperText={helperText}
        multiline={multiline}
        rows={rows}
        select={isSelect}
        disabled={disabled}
        slotProps={{
          ...(isSelect
            ? {
                select: {
                  ...(displayEmpty ? { displayEmpty: true } : {}),
                  ...(required && !nativeRequired
                    ? { SelectDisplayProps: { 'aria-required': true } as React.HTMLAttributes<HTMLDivElement> }
                    : {}),
                },
              }
            : {}),
          formHelperText: helperId ? { id: helperId } : undefined,
          htmlInput: {
            'aria-describedby': helperId,
            'aria-invalid': error || undefined,
            ...(required && !nativeRequired ? { 'aria-required': true } : {}),
            autoComplete,
            ...(inputDir ? { dir: inputDir } : {}),
          },
        }}
      >
        {options
          ? options.map((opt) => (
              <MenuItem key={opt.value} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))
          : children}
      </Input>
    </Box>
  );
};
