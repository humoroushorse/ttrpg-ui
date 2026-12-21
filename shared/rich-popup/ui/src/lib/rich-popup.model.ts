/** What a rich popup shows: a title, a line under it, HTML (sanitized), and the page it's from */
export interface SharedRichPopupContent {
  title: string;
  meta?: string;
  html: string;
  /** an in-app URL: Open goes there */
  link?: string;
}

/** The popup's content as it loads */
export type SharedRichPopupState =
  { status: 'loading' } | { status: 'error'; link?: string } | { status: 'ready'; content: SharedRichPopupContent };
