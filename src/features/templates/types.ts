/**
 * The trust-rule badge (CLAUDE.md §3): every cover shows where the link goes.
 * On by default; the user can hide it per cover.
 */
export interface DestinationBadge {
  label: string;
  visible: boolean;
}

/** A cover is a photo with the destination badge on top. */
export interface PlainUploadFields {
  destination: DestinationBadge;
  /** The cropped photo as a data URL. */
  imageUrl: string;
}
