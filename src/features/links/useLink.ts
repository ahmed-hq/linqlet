import { useEffect, useState } from 'react';
import { ApiError, getLink, type Link } from '@/lib/api';

export type LinkState =
  | { status: 'loading' }
  | { status: 'error'; notFound: boolean }
  | { status: 'ready'; link: Link; setLink: (link: Link) => void };

/** Loads one of your links by id (a refresh or a shared URL lands here with only the id). */
export function useLink(id: string): LinkState {
  const [state, setState] = useState<
    { id: string; link: Link } | { id: string; error: boolean; notFound: boolean } | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    getLink(id)
      .then((link) => !cancelled && setState({ id, link }))
      .catch(
        (error: unknown) =>
          !cancelled &&
          setState({
            id,
            error: true,
            notFound: error instanceof ApiError && error.status === 404,
          }),
      );
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!state || state.id !== id) return { status: 'loading' };
  if ('error' in state) return { status: 'error', notFound: state.notFound };
  return { status: 'ready', link: state.link, setLink: (link) => setState({ id, link }) };
}
