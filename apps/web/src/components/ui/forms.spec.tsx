import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '../../lib/i18n/i18n';
import {
  CheckboxField,
  Dialog,
  Form,
  FormGrid,
  FormSection,
  SelectField,
  TextAreaField,
  TextField,
} from './index';

function renderWithI18n(ui: React.ReactElement) {
  return render(<I18nProvider>{ui}</I18nProvider>);
}

describe('Dialog focus preservation', () => {
  it('keeps focus inside an input when typing causes parent re-renders with an inline onClose', () => {
    function Harness() {
      const [name, setName] = useState('');
      const [open, setOpen] = useState(true);
      return (
        <Dialog open={open} onClose={() => setOpen(false)} title="Add Employee">
          <Form>
            <TextField
              label="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </Form>
        </Dialog>
      );
    }

    renderWithI18n(<Harness />);
    const input = screen.getByLabelText(/Full name/i);
    // Initial focus should land inside the form body, not on the close button.
    expect(document.activeElement).toBe(input);

    // Simulate typing multiple characters one by one.
    const text = 'Abebe Bikila';
    for (let i = 1; i <= text.length; i += 1) {
      fireEvent.change(input, { target: { value: text.slice(0, i) } });
      expect(document.activeElement).toBe(input);
    }
    expect(input).toHaveValue(text);
  });

  it('calls the latest onClose handler on Escape without re-running focus', () => {
    const onClose1 = vi.fn();
    const onClose2 = vi.fn();
    const { rerender } = renderWithI18n(
      <Dialog open onClose={onClose1} title="Record Delivery">
        <TextField label="Reference" defaultValue="" />
      </Dialog>,
    );

    const input = screen.getByLabelText(/Reference/i);
    input.focus();
    expect(document.activeElement).toBe(input);

    rerender(
      <I18nProvider>
        <Dialog open onClose={onClose2} title="Record Delivery">
          <TextField label="Reference" defaultValue="" />
        </Dialog>
      </I18nProvider>,
    );
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose1).not.toHaveBeenCalled();
    expect(onClose2).toHaveBeenCalledTimes(1);
  });
});

describe('Shared form primitives', () => {
  it('assigns unique ids even when two TextFields share the same label', () => {
    renderWithI18n(
      <Form>
        <TextField label="Notes" />
        <TextField label="Notes" />
      </Form>,
    );
    const inputs = screen.getAllByLabelText('Notes');
    expect(inputs).toHaveLength(2);
    expect(inputs[0]!.id).not.toBe(inputs[1]!.id);
  });

  it('wires hint and error accessibility attributes correctly', () => {
    renderWithI18n(
      <FormSection title="Details">
        <FormGrid columns={2}>
          <TextField label="Email" hint="Used for sign-in" required />
          <SelectField
            label="Role"
            error="Please select a role"
            options={[{ value: 'cashier', label: 'Cashier' }]}
          />
          <TextAreaField label="Bio" optionalLabel="Optional" />
          <CheckboxField label="Active" description="User can sign in" />
        </FormGrid>
      </FormSection>,
    );

    const email = screen.getByLabelText(/Email/i);
    expect(email).toHaveAttribute('aria-describedby');
    expect(screen.getByText('Used for sign-in')).toBeInTheDocument();

    const role = screen.getByLabelText(/Role/i);
    expect(role).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Please select a role');

    expect(screen.getByLabelText(/Bio/i)).toBeInTheDocument();
    expect(screen.getByText('Optional')).toBeInTheDocument();
    expect(screen.getByLabelText(/Active/i)).toBeInTheDocument();
  });
});
