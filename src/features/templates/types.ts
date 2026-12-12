export type Theme = 'light' | 'dark';

/**
 * The trust-rule badge (CLAUDE.md §3): every template shows where the link
 * goes. On by default; the user can hide or restyle it per cover.
 */
export interface DestinationBadge {
  label: string;
  visible: boolean;
}

/** The brand kit logo (LNK-8), shown in the cover's corner. Hideable per cover. */
export interface CoverLogo {
  url: string;
  visible: boolean;
}

export interface BaseFields {
  accentColor: string;
  theme: Theme;
  destination: DestinationBadge;
  /** Only set when the brand kit has a logo. */
  logo?: CoverLogo | null;
}

export interface IntroFields extends BaseFields {
  avatarUrl: string | null;
  name: string;
  offer: string;
}

export interface BookACallFields extends BaseFields {
  avatarUrl: string | null;
  name: string;
  duration: string;
  context: string;
}

export interface ProposalFields extends BaseFields {
  avatarUrl: string | null;
  title: string;
  subtitle: string;
  name: string;
}

export interface ProductFields extends BaseFields {
  screenshotUrl: string | null;
  productName: string;
  tagline: string;
}

export interface PlainUploadFields extends BaseFields {
  imageUrl: string | null;
}

export interface TemplateFieldsMap {
  intro: IntroFields;
  'book-a-call': BookACallFields;
  proposal: ProposalFields;
  product: ProductFields;
  'plain-upload': PlainUploadFields;
}

export type TemplateId = keyof TemplateFieldsMap;
