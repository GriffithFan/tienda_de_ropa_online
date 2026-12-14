import { beforeEach, describe, expect, it, vi } from 'vitest';

// El store persiste en localStorage, que no existe en Node.
vi.hoisted(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
});

import { forgetAccountFavorites, startFavoritesSync } from '@/lib/favorites-sync';
import { useFavoritesStore } from '@/store/favorites-store';

let server: string[];
const calls: string[] = [];

beforeEach(() => {
  server = [];
  calls.length = 0;
  useFavoritesStore.setState({ favorites: [], ownerId: null });
  vi.stubGlobal('fetch', async (_url: string, init: { method: string; body?: string }) => {
    const slugs: string[] = init.body ? JSON.parse(init.body).slugs : [];
    calls.push([init.method, ...slugs].join(' '));
    if (init.method === 'POST') server = Array.from(new Set([...server, ...slugs]));
    if (init.method === 'DELETE') server = server.filter((s) => !slugs.includes(s));
    const response = [...server];
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { ok: true, json: async () => ({ slugs: response }) };
  });
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
const local = () => useFavoritesStore.getState();

describe('sincronizacion de favoritos', () => {
  it('suma los del invitado a los de la cuenta', async () => {
    server = ['a'];
    useFavoritesStore.setState({ favorites: ['b'] });
    const stop = startFavoritesSync('u1');
    await settle();
    expect(server).toEqual(['a', 'b']);
    expect(local()).toMatchObject({ favorites: ['a', 'b'], ownerId: 'u1' });
    stop();
  });

  it('con la misma cuenta manda el servidor: lo borrado en otro dispositivo no vuelve', async () => {
    server = ['a'];
    useFavoritesStore.setState({ favorites: ['a', 'b'], ownerId: 'u1' });
    const stop = startFavoritesSync('u1');
    await settle();
    expect(local().favorites).toEqual(['a']);
    expect(server).toEqual(['a']);
    stop();
  });

  it('manda los cambios en orden y deja de hacerlo al detenerse', async () => {
    const stop = startFavoritesSync('u1');
    await settle();
    local().toggleFavorite('a');
    local().toggleFavorite('a');
    local().toggleFavorite('b');
    await settle();
    expect(calls).toEqual(['GET', 'POST a', 'DELETE a', 'POST b']);
    stop();
    local().toggleFavorite('c');
    await settle();
    expect(server).toEqual(['b']);
  });

  it('conserva lo que se toca mientras responde el servidor', async () => {
    server = ['a', 'b'];
    useFavoritesStore.setState({ favorites: ['a', 'b'], ownerId: 'u1' });
    const stop = startFavoritesSync('u1');
    local().removeFavorite('a');
    local().addFavorite('c');
    await settle();
    expect(local().favorites).toEqual(['b', 'c']);
    expect(server).toEqual(['b', 'c']);
    stop();
  });

  it('al cerrar sesion borra los de la cuenta pero respeta los del invitado', () => {
    useFavoritesStore.setState({ favorites: ['a'], ownerId: 'u1' });
    forgetAccountFavorites();
    expect(local()).toMatchObject({ favorites: [], ownerId: null });
    local().addFavorite('b');
    forgetAccountFavorites();
    expect(local().favorites).toEqual(['b']);
  });
});
