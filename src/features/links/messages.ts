import { ApiError } from '@/lib/api';

/** Platforms cache cards; say so plainly whenever a cover changes. */
export const CACHE_NOTE =
  'New shares show the new cover. Cards already posted in X, Slack or iMessage may keep the old image until the platform refreshes its cache.';

/** Slug errors belong under the link name field, not under the button. */
export function isSlugError(error: unknown): boolean {
  return error instanceof ApiError && /^slug_|^invalid_slug$/.test(error.code);
}

/** Messages for creating and saving a link. */
export function saveErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'network':
        return "You're offline or Linqlet is unreachable. Nothing is lost, so try again.";
      case 'slug_taken':
        return 'That link name is taken. Pick another one.';
      case 'slug_reserved':
        return 'That link name is reserved. Pick another one.';
      case 'invalid_slug':
        return 'Link names can use letters, numbers, - and _ only.';
      case 'destination_not_allowed':
        return "Linqlet can't wrap that site yet.";
      case 'destination_unsafe':
        return "Google flags that page as unsafe, so Linqlet won't wrap it.";
      case 'rate_limited':
        return error.serverMessage ?? "You're going a bit fast. Try again in a few minutes.";
      case 'payload_too_large':
        return 'The cover is over 5 MB. Try a smaller image.';
      case 'unsupported_media_type':
        return "The cover couldn't be saved as an image. Try again.";
      case 'unauthorized':
        return 'You were signed out. Sign in again; your changes will be lost on reload.';
      case 'not_found':
        return 'This link no longer exists.';
    }
    return `Couldn't save the link (${error.code}). Try again.`;
  }
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}

/** Messages for the quick actions on a link: turn off/on, duplicate. */
export function actionErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'network':
        return "You're offline or Linqlet is unreachable. Try again.";
      case 'disabled_by_linqlet':
        return 'Linqlet turned this link off for safety, so it can’t be turned back on here.';
      case 'destination_not_allowed':
        return "Linqlet can't wrap that site any more.";
      case 'destination_unsafe':
        return 'Google now flags that page as unsafe, so the link stays off.';
      case 'rate_limited':
        return error.serverMessage ?? "You're going a bit fast. Try again in a few minutes.";
    }
  }
  return fallback;
}
