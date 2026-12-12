import { useRef, useState, type ReactNode } from 'react';
import { Artboard } from './Artboard';
import { downloadBlob } from './download';
import { exportCover } from './exportCover';
import { FieldsPanel } from './FieldsPanel';
import { PreviewFrames } from './PreviewFrames';
import { renderArtboardToBlob } from './renderArtboardToBlob';
import { BookACall } from '../templates/BookACall';
import { Intro } from '../templates/Intro';
import { PlainUpload } from '../templates/PlainUpload';
import { Product } from '../templates/Product';
import { Proposal } from '../templates/Proposal';
import { TEMPLATE_IDS, templateRegistry } from '../templates/registry';
import type { TemplateFieldsMap, TemplateId, Theme } from '../templates/types';

type FieldsState = { [Id in TemplateId]: TemplateFieldsMap[Id] };

/**
 * The parts of the brand kit (LNK-8) a cover starts from. Every template
 * picks up what it has a slot for; edits in the editor never write back.
 */
export interface BrandDefaults {
  name: string;
  headline: string | null;
  avatarUrl: string | null;
  logoUrl: string | null;
  accentColor: string;
  theme: Theme;
}

function applyBrand<T extends TemplateFieldsMap[TemplateId]>(fields: T, brand: BrandDefaults): T {
  const next: T = {
    ...fields,
    accentColor: brand.accentColor,
    theme: brand.theme,
    logo: brand.logoUrl ? { url: brand.logoUrl, visible: true } : null,
  };
  if ('name' in next && brand.name) next.name = brand.name;
  if ('avatarUrl' in next) next.avatarUrl = brand.avatarUrl;
  if ('offer' in next && brand.headline) next.offer = brand.headline;
  return next;
}

function createInitialFields(destinationLabel?: string, brand?: BrandDefaults): FieldsState {
  return Object.fromEntries(
    TEMPLATE_IDS.map((id) => {
      let fields = templateRegistry[id].createDefaultFields();
      if (destinationLabel) fields.destination = { ...fields.destination, label: destinationLabel };
      if (brand) fields = applyBrand(fields, brand);
      return [id, fields];
    }),
  ) as FieldsState;
}

function renderArtboardContent(templateId: TemplateId, fields: FieldsState): ReactNode {
  switch (templateId) {
    case 'intro':
      return <Intro fields={fields.intro} />;
    case 'book-a-call':
      return <BookACall fields={fields['book-a-call']} />;
    case 'proposal':
      return <Proposal fields={fields.proposal} />;
    case 'product':
      return <Product fields={fields.product} />;
    case 'plain-upload':
      return <PlainUpload fields={fields['plain-upload']} />;
  }
}

function renderFieldsPanel(
  templateId: TemplateId,
  fields: FieldsState,
  setFields: (next: FieldsState) => void,
): ReactNode {
  switch (templateId) {
    case 'intro':
      return (
        <FieldsPanel
          templateId="intro"
          fields={fields.intro}
          onChange={(next) => setFields({ ...fields, intro: next })}
        />
      );
    case 'book-a-call':
      return (
        <FieldsPanel
          templateId="book-a-call"
          fields={fields['book-a-call']}
          onChange={(next) => setFields({ ...fields, 'book-a-call': next })}
        />
      );
    case 'proposal':
      return (
        <FieldsPanel
          templateId="proposal"
          fields={fields.proposal}
          onChange={(next) => setFields({ ...fields, proposal: next })}
        />
      );
    case 'product':
      return (
        <FieldsPanel
          templateId="product"
          fields={fields.product}
          onChange={(next) => setFields({ ...fields, product: next })}
        />
      );
    case 'plain-upload':
      return (
        <FieldsPanel
          templateId="plain-upload"
          fields={fields['plain-upload']}
          onChange={(next) => setFields({ ...fields, 'plain-upload': next })}
        />
      );
  }
}

const ARTBOARD_DISPLAY_WIDTH = 480;
const DEFAULT_DOMAIN = 'linqlet.com';

export interface EditorProps {
  /** Prefills every template's destination badge (CLAUDE.md §3), e.g. `cal.com/ahmed`. */
  destinationLabel?: string;
  /** The domain shown under the platform previews. */
  domain?: string;
  /**
   * Receives the exported cover instead of downloading it — the create flow
   * uploads it. Throwing shows the message under the button.
   */
  onSubmit?: (cover: Blob) => Promise<void>;
  submitLabel?: string;
  /** Brand kit defaults for every template (LNK-8). */
  brand?: BrandDefaults;
}

export function Editor({
  destinationLabel,
  domain = DEFAULT_DOMAIN,
  onSubmit,
  submitLabel = 'Export PNG',
  brand,
}: EditorProps = {}) {
  const [templateId, setTemplateId] = useState<TemplateId>('intro');
  const [fields, setFields] = useState<FieldsState>(() =>
    createInitialFields(destinationLabel, brand),
  );
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const artboardRef = useRef<HTMLDivElement>(null);

  async function handleExport() {
    if (!artboardRef.current) return;
    setIsExporting(true);
    setExportError(null);
    try {
      const blob = await exportCover({ render: renderArtboardToBlob(artboardRef.current) });
      if (onSubmit) await onSubmit(blob);
      else downloadBlob(blob, `${templateId}-cover.png`);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="editor">
      <fieldset className="template-picker">
        <legend>Template</legend>
        {TEMPLATE_IDS.map((id) => (
          <label key={id}>
            <input
              type="radio"
              name="template"
              value={id}
              checked={templateId === id}
              onChange={() => setTemplateId(id)}
            />
            {templateRegistry[id].label}
          </label>
        ))}
      </fieldset>

      <div className="editor-body">
        <div className="editor-fields">{renderFieldsPanel(templateId, fields, setFields)}</div>
        <div className="editor-canvas">
          <Artboard displayWidth={ARTBOARD_DISPLAY_WIDTH} ref={artboardRef}>
            {renderArtboardContent(templateId, fields)}
          </Artboard>
          <button type="button" className="primary" onClick={handleExport} disabled={isExporting}>
            {isExporting && onSubmit ? 'Creating…' : submitLabel}
          </button>
          {exportError && (
            <p role="alert" className="error">
              {exportError}
            </p>
          )}
        </div>
      </div>

      <PreviewFrames
        domain={domain}
        renderCover={() => renderArtboardContent(templateId, fields)}
      />
    </div>
  );
}
