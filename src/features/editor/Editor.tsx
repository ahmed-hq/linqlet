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
import type { TemplateFieldsMap, TemplateId } from '../templates/types';

type FieldsState = { [Id in TemplateId]: TemplateFieldsMap[Id] };

function createInitialFields(): FieldsState {
  return Object.fromEntries(
    TEMPLATE_IDS.map((id) => [id, templateRegistry[id].createDefaultFields()]),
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
/** Stands in for the user's slug/custom domain until LNK-4 lands. */
const MOCK_DOMAIN = 'linqlet.com';

export function Editor() {
  const [templateId, setTemplateId] = useState<TemplateId>('intro');
  const [fields, setFields] = useState<FieldsState>(createInitialFields);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const artboardRef = useRef<HTMLDivElement>(null);

  async function handleExport() {
    if (!artboardRef.current) return;
    setIsExporting(true);
    setExportError(null);
    try {
      const blob = await exportCover({ render: renderArtboardToBlob(artboardRef.current) });
      downloadBlob(blob, `${templateId}-cover.png`);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div>
      <fieldset>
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

      {renderFieldsPanel(templateId, fields, setFields)}

      <Artboard displayWidth={ARTBOARD_DISPLAY_WIDTH} ref={artboardRef}>
        {renderArtboardContent(templateId, fields)}
      </Artboard>

      <button type="button" onClick={handleExport} disabled={isExporting}>
        Export PNG
      </button>
      {exportError && <p role="alert">{exportError}</p>}

      <PreviewFrames
        domain={MOCK_DOMAIN}
        renderCover={() => renderArtboardContent(templateId, fields)}
      />
    </div>
  );
}
