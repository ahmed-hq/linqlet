import { useId } from 'react';
import { ImageUpload } from './ImageUpload';
import { ARTBOARD_HEIGHT, ARTBOARD_WIDTH } from '../templates/constants';
import type {
  BaseFields,
  BookACallFields,
  IntroFields,
  PlainUploadFields,
  ProductFields,
  ProposalFields,
  Theme,
} from '../templates/types';

type FieldsPanelProps =
  | { templateId: 'intro'; fields: IntroFields; onChange: (fields: IntroFields) => void }
  | {
      templateId: 'book-a-call';
      fields: BookACallFields;
      onChange: (fields: BookACallFields) => void;
    }
  | { templateId: 'proposal'; fields: ProposalFields; onChange: (fields: ProposalFields) => void }
  | { templateId: 'product'; fields: ProductFields; onChange: (fields: ProductFields) => void }
  | {
      templateId: 'plain-upload';
      fields: PlainUploadFields;
      onChange: (fields: PlainUploadFields) => void;
    };

export function FieldsPanel(props: FieldsPanelProps) {
  switch (props.templateId) {
    case 'intro':
      return (
        <>
          <TextField
            label="Name"
            value={props.fields.name}
            onChange={(name) => props.onChange({ ...props.fields, name })}
          />
          <TextField
            label="Offer"
            value={props.fields.offer}
            onChange={(offer) => props.onChange({ ...props.fields, offer })}
          />
          <ImageUpload
            label="Avatar"
            value={props.fields.avatarUrl}
            aspect={1}
            outputWidth={400}
            outputHeight={400}
            onChange={(avatarUrl) => props.onChange({ ...props.fields, avatarUrl })}
          />
          <CommonFields fields={props.fields} onChange={props.onChange} />
        </>
      );
    case 'book-a-call':
      return (
        <>
          <TextField
            label="Name"
            value={props.fields.name}
            onChange={(name) => props.onChange({ ...props.fields, name })}
          />
          <TextField
            label="Duration"
            value={props.fields.duration}
            onChange={(duration) => props.onChange({ ...props.fields, duration })}
          />
          <TextField
            label="Context"
            value={props.fields.context}
            onChange={(context) => props.onChange({ ...props.fields, context })}
          />
          <ImageUpload
            label="Avatar"
            value={props.fields.avatarUrl}
            aspect={1}
            outputWidth={400}
            outputHeight={400}
            onChange={(avatarUrl) => props.onChange({ ...props.fields, avatarUrl })}
          />
          <CommonFields fields={props.fields} onChange={props.onChange} />
        </>
      );
    case 'proposal':
      return (
        <>
          <TextField
            label="Title"
            value={props.fields.title}
            onChange={(title) => props.onChange({ ...props.fields, title })}
          />
          <TextField
            label="Subtitle"
            value={props.fields.subtitle}
            onChange={(subtitle) => props.onChange({ ...props.fields, subtitle })}
          />
          <TextField
            label="Name"
            value={props.fields.name}
            onChange={(name) => props.onChange({ ...props.fields, name })}
          />
          <ImageUpload
            label="Avatar"
            value={props.fields.avatarUrl}
            aspect={1}
            outputWidth={200}
            outputHeight={200}
            onChange={(avatarUrl) => props.onChange({ ...props.fields, avatarUrl })}
          />
          <CommonFields fields={props.fields} onChange={props.onChange} />
        </>
      );
    case 'product':
      return (
        <>
          <TextField
            label="Product name"
            value={props.fields.productName}
            onChange={(productName) => props.onChange({ ...props.fields, productName })}
          />
          <TextField
            label="Tagline"
            value={props.fields.tagline}
            onChange={(tagline) => props.onChange({ ...props.fields, tagline })}
          />
          <ImageUpload
            label="Screenshot"
            value={props.fields.screenshotUrl}
            aspect={ARTBOARD_WIDTH / ARTBOARD_HEIGHT}
            outputWidth={ARTBOARD_WIDTH}
            outputHeight={ARTBOARD_HEIGHT}
            onChange={(screenshotUrl) => props.onChange({ ...props.fields, screenshotUrl })}
          />
          <CommonFields fields={props.fields} onChange={props.onChange} />
        </>
      );
    case 'plain-upload':
      return (
        <>
          <ImageUpload
            label="Image"
            value={props.fields.imageUrl}
            aspect={ARTBOARD_WIDTH / ARTBOARD_HEIGHT}
            outputWidth={ARTBOARD_WIDTH}
            outputHeight={ARTBOARD_HEIGHT}
            onChange={(imageUrl) => props.onChange({ ...props.fields, imageUrl })}
          />
          <CommonFields fields={props.fields} onChange={props.onChange} />
        </>
      );
  }
}

function TextField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function CommonFields<T extends BaseFields>({
  fields,
  onChange,
}: {
  fields: T;
  onChange: (fields: T) => void;
}) {
  const accentId = useId();
  const themeId = useId();
  const destinationId = useId();
  const visibleId = useId();
  const logoId = useId();

  return (
    <div>
      <label htmlFor={accentId}>Accent color</label>
      <input
        id={accentId}
        type="color"
        value={fields.accentColor}
        onChange={(event) => onChange({ ...fields, accentColor: event.target.value })}
      />

      <label htmlFor={themeId}>Theme</label>
      <select
        id={themeId}
        value={fields.theme}
        onChange={(event) => onChange({ ...fields, theme: event.target.value as Theme })}
      >
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>

      <label htmlFor={destinationId}>Destination</label>
      <input
        id={destinationId}
        type="text"
        value={fields.destination.label}
        onChange={(event) =>
          onChange({ ...fields, destination: { ...fields.destination, label: event.target.value } })
        }
      />

      <label htmlFor={visibleId}>Show destination badge</label>
      <input
        id={visibleId}
        type="checkbox"
        checked={fields.destination.visible}
        onChange={(event) =>
          onChange({
            ...fields,
            destination: { ...fields.destination, visible: event.target.checked },
          })
        }
      />

      {fields.logo && (
        <>
          <label htmlFor={logoId}>Show logo</label>
          <input
            id={logoId}
            type="checkbox"
            checked={fields.logo.visible}
            onChange={(event) =>
              onChange({
                ...fields,
                logo: fields.logo && { ...fields.logo, visible: event.target.checked },
              })
            }
          />
        </>
      )}
    </div>
  );
}
