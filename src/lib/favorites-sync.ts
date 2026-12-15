import { useFavoritesStore } from '@/store/favorites-store';

const without = (list: string[], excluded: string[]) =>
  list.filter((slug) => !excluded.includes(slug));

async function request(method: 'GET' | 'POST' | 'DELETE', slugs?: string[]): Promise<string[]> {
  const response = await fetch('/api/user/favorites', {
    method,
    ...(slugs && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slugs }),
    }),
  });
  if (!response.ok) throw new Error(`Favoritos: respuesta ${response.status}`);
  return (await response.json()).slugs;
}

/**
 * Mantiene los favoritos locales iguales a los de la cuenta.
 *
 * Al iniciar sesion suma los que se guardaron como invitado; despues manda cada
 * cambio al servidor. Retorna la funcion que detiene la sincronizacion.
 */
export function startFavoritesSync(userId: string) {
  let stopped = false;
  let unsubscribe = () => {};
  // En cola: agregar y quitar rapido el mismo producto tiene que llegar en orden.
  let queue: Promise<unknown> = Promise.resolve();

  const push = (from: string[], to: string[]) => {
    const added = without(to, from);
    const removed = without(from, to);
    const send = (method: 'POST' | 'DELETE', slugs: string[]) => {
      if (slugs.length === 0) return;
      queue = queue
        .then(() => request(method, slugs))
        .catch((error) => console.error('Error sincronizando favoritos:', error));
    };
    send('POST', added);
    send('DELETE', removed);
  };

  const start = async () => {
    const { favorites: initial, ownerId } = useFavoritesStore.getState();
    const guestFavorites = ownerId === null ? initial : [];
    const saved = guestFavorites.length
      ? await request('POST', guestFavorites)
      : await request('GET');
    if (stopped) return;

    // Conserva lo que se haya tocado mientras respondia el servidor.
    const current = useFavoritesStore.getState().favorites;
    const added = without(without(current, initial), saved);
    const removed = without(initial, current);
    const merged = without([...saved, ...added], removed);

    useFavoritesStore.setState({ favorites: merged, ownerId: userId });
    push(saved, merged);

    unsubscribe = useFavoritesStore.subscribe((state, previous) => {
      if (state.favorites !== previous.favorites) push(previous.favorites, state.favorites);
    });
  };

  start().catch((error) => console.error('Error cargando favoritos:', error));

  return () => {
    stopped = true;
    unsubscribe();
  };
}

/** Al cerrar sesion, los favoritos de la cuenta no quedan en el navegador. */
export function forgetAccountFavorites() {
  if (useFavoritesStore.getState().ownerId !== null) {
    useFavoritesStore.setState({ favorites: [], ownerId: null });
  }
}
