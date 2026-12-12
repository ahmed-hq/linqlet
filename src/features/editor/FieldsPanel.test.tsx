import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FieldsPanel } from './FieldsPanel';
import { templateRegistry } from '../templates/registry';
import type { BookACallFields, IntroFields } from '../templates/types';

describe('FieldsPanel', () => {
  it('edits intro fields and reports the updated object, keeping the rest unchanged', () => {
    const fields = templateRegistry.intro.createDefaultFields();
    const onChange = vi.fn();

    render(<FieldsPanel templateId="intro" fields={fields} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ahmed Walid' } });

    expect(onChange).toHaveBeenCalledWith({ ...fields, name: 'Ahmed Walid' } satisfies IntroFields);
  });

  it('toggles the destination badge visibility without touching the label', () => {
    const fields = templateRegistry.intro.createDefaultFields();
    const onChange = vi.fn();

    render(<FieldsPanel templateId="intro" fields={fields} onChange={onChange} />);

    fireEvent.click(screen.getByLabelText('Show destination badge'));

    expect(onChange).toHaveBeenCalledWith({
      ...fields,
      destination: { ...fields.destination, visible: false },
    } satisfies IntroFields);
  });

  it('switches accent color', () => {
    const fields = templateRegistry.intro.createDefaultFields();
    const onChange = vi.fn();

    render(<FieldsPanel templateId="intro" fields={fields} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Accent color'), { target: { value: '#ff0000' } });

    expect(onChange).toHaveBeenCalledWith({
      ...fields,
      accentColor: '#ff0000',
    } satisfies IntroFields);
  });

  it('renders the book-a-call specific duration and context fields', () => {
    const fields = templateRegistry['book-a-call'].createDefaultFields();
    const onChange = vi.fn();

    render(<FieldsPanel templateId="book-a-call" fields={fields} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '45 min' } });

    expect(onChange).toHaveBeenCalledWith({
      ...fields,
      duration: '45 min',
    } satisfies BookACallFields);
  });
});
