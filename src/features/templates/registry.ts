import { BookACall } from './BookACall';
import { Intro } from './Intro';
import { PlainUpload } from './PlainUpload';
import { Product } from './Product';
import { Proposal } from './Proposal';
import type {
  BookACallFields,
  IntroFields,
  PlainUploadFields,
  ProductFields,
  ProposalFields,
  TemplateFieldsMap,
  TemplateId,
} from './types';

export const TEMPLATE_IDS = [
  'intro',
  'book-a-call',
  'proposal',
  'product',
  'plain-upload',
] as const satisfies readonly TemplateId[];

interface TemplateDefinition<Id extends TemplateId> {
  label: string;
  Component: (props: { fields: TemplateFieldsMap[Id] }) => React.JSX.Element;
  createDefaultFields: () => TemplateFieldsMap[Id];
}

const DEFAULT_DESTINATION = { label: 'yourdomain.com/destination', visible: true };

function introDefaults(): IntroFields {
  return {
    accentColor: '#4f46e5',
    theme: 'light',
    destination: { ...DEFAULT_DESTINATION },
    avatarUrl: null,
    name: 'Your name',
    offer: 'What you help people do',
  };
}

function bookACallDefaults(): BookACallFields {
  return {
    accentColor: '#16a34a',
    theme: 'light',
    destination: { ...DEFAULT_DESTINATION },
    avatarUrl: null,
    name: 'Your name',
    duration: '30 min',
    context: 'Intro call',
  };
}

function proposalDefaults(): ProposalFields {
  return {
    accentColor: '#0ea5e9',
    theme: 'light',
    destination: { ...DEFAULT_DESTINATION },
    avatarUrl: null,
    title: 'Proposal title',
    subtitle: 'One line of context',
    name: 'Your name',
  };
}

function productDefaults(): ProductFields {
  return {
    accentColor: '#f97316',
    theme: 'light',
    destination: { ...DEFAULT_DESTINATION },
    screenshotUrl: null,
    productName: 'Product name',
    tagline: 'What it does in one line',
  };
}

function plainUploadDefaults(): PlainUploadFields {
  return {
    accentColor: '#4f46e5',
    theme: 'light',
    destination: { ...DEFAULT_DESTINATION },
    imageUrl: null,
  };
}

export const templateRegistry: { [Id in TemplateId]: TemplateDefinition<Id> } = {
  intro: { label: 'Intro', Component: Intro, createDefaultFields: introDefaults },
  'book-a-call': {
    label: 'Book a call',
    Component: BookACall,
    createDefaultFields: bookACallDefaults,
  },
  proposal: { label: 'Proposal / doc', Component: Proposal, createDefaultFields: proposalDefaults },
  product: { label: 'Product', Component: Product, createDefaultFields: productDefaults },
  'plain-upload': {
    label: 'Plain upload',
    Component: PlainUpload,
    createDefaultFields: plainUploadDefaults,
  },
};
