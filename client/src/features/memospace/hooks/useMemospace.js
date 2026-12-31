import { useEffect, useMemo } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { queryClient } from '../../../lib/queryClient.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { memospaceApi } from '../services/memospace.api.js';

const nextPage = (last) => (last.page < last.totalPages ? last.page + 1 : undefined);

function useSpaceId() {
  const { space } = useAuth();
  return space?.id || space?._id;
}

/** Joins the loaded pages. An item that moved between two page loads is kept once. */
function useItems(data) {
  return useMemo(() => {
    const items = data?.pages.flatMap((page) => page.items) || [];
    return [...new Map(items.map((item) => [item.id, item])).values()];
  }, [data]);
}

export function useTemplates() {
  const spaceId = useSpaceId();
  return useQuery(
    { queryKey: queryKeys.memospace.templates(spaceId), queryFn: memospaceApi.getTemplates, enabled: Boolean(spaceId) },
    queryClient
  );
}

/** The songs the user has uploaded, newest first, and a way to add one. */
export function useSongs() {
  const spaceId = useSpaceId();
  const queryKey = queryKeys.memospace.songs(spaceId);
  const query = useQuery({ queryKey, queryFn: memospaceApi.getSongs, enabled: Boolean(spaceId) }, queryClient);
  const uploadSong = async (file, details, options) => {
    const song = await memospaceApi.uploadSong(file, details, options);
    queryClient.setQueryData(queryKey, (songs) => [song, ...(songs || [])]);
    return song;
  };
  return { query, songs: query.data || [], uploadSong };
}

export function useMemories() {
  const spaceId = useSpaceId();
  const query = useInfiniteQuery(
    {
      queryKey: queryKeys.memospace.memories(spaceId),
      queryFn: ({ pageParam }) => memospaceApi.getMemories(pageParam),
      initialPageParam: 1,
      getNextPageParam: nextPage,
      enabled: Boolean(spaceId)
    },
    queryClient
  );
  return { query, memories: useItems(query.data) };
}

export function useMemory(memoryId) {
  const spaceId = useSpaceId();
  return useQuery(
    {
      queryKey: queryKeys.memospace.memory(spaceId, memoryId),
      queryFn: () => memospaceApi.getMemory(memoryId),
      enabled: Boolean(spaceId && memoryId)
    },
    queryClient
  );
}

/** The photos and videos of a memory in order, page by page. `loadAll` keeps loading to the end. */
export function useMemoryMedia(memoryId, { loadAll = false } = {}) {
  const spaceId = useSpaceId();
  const query = useInfiniteQuery(
    {
      queryKey: queryKeys.memospace.media(spaceId, memoryId),
      queryFn: ({ pageParam }) => memospaceApi.getMedia(memoryId, pageParam),
      initialPageParam: 1,
      getNextPageParam: nextPage,
      enabled: Boolean(spaceId && memoryId)
    },
    queryClient
  );
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query;
  useEffect(() => {
    if (loadAll && hasNextPage && !isFetchingNextPage && !isError) fetchNextPage();
  }, [loadAll, hasNextPage, isFetchingNextPage, isError, fetchNextPage]);

  return { query, media: useItems(query.data), total: query.data?.pages.at(-1).totalItems ?? 0 };
}

/** Every change to MemoSpace. Each one refreshes what it affects; errors are left to the caller. */
export function useMemospaceActions(memoryId) {
  const spaceId = useSpaceId();
  return useMemo(() => {
    const keys = queryKeys.memospace;
    const refresh = (...queryKeysToRefresh) =>
      Promise.all(queryKeysToRefresh.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
    const refreshList = () => refresh(keys.memories(spaceId));
    const refreshMemory = () => refresh(keys.memory(spaceId, memoryId), keys.media(spaceId, memoryId), keys.memories(spaceId));

    const mapMedia = (change) =>
      queryClient.setQueryData(keys.media(spaceId, memoryId), (data) => data && { ...data, pages: change(data.pages) });
    const replaceMedia = (updated) => {
      mapMedia((pages) =>
        pages.map((page) => ({ ...page, items: page.items.map((item) => (item.id === updated.id ? updated : item)) }))
      );
      return updated;
    };

    return {
      refreshMemory,
      async renameTemplate(id, name) {
        const template = await memospaceApi.renameTemplate(id, name);
        await refresh(keys.all(spaceId));
        return template;
      },
      createMemory: (body) => memospaceApi.createMemory(body),
      async updateMemory(body) {
        const memory = await memospaceApi.updateMemory(memoryId, body);
        queryClient.setQueryData(keys.memory(spaceId, memoryId), memory);
        await refreshList();
        return memory;
      },
      async deleteMemory(id) {
        await memospaceApi.deleteMemory(id);
        queryClient.removeQueries({ queryKey: keys.memory(spaceId, id) });
        queryClient.removeQueries({ queryKey: keys.media(spaceId, id) });
        await refreshList();
      },
      /** Shows the new order at once and puts the old one back if it could not be saved. */
      async reorderMedia(orderedMedia) {
        const previous = queryClient.getQueryData(keys.media(spaceId, memoryId));
        const items = [...orderedMedia];
        mapMedia((pages) => pages.map((page) => ({ ...page, items: items.splice(0, page.items.length) })));
        try {
          await memospaceApi.reorderMedia(memoryId, orderedMedia.map((item) => item.id));
          await refresh(keys.memory(spaceId, memoryId), keys.memories(spaceId));
        } catch (error) {
          queryClient.setQueryData(keys.media(spaceId, memoryId), previous);
          await refreshMemory();
          throw error;
        }
      },
      async deleteMedia(mediaId) {
        await memospaceApi.deleteMedia(memoryId, mediaId);
        await refreshMemory();
      },
      saveNote: (mediaId, note) => memospaceApi.updateNote(memoryId, mediaId, note).then(replaceMedia),
      saveAudio: (mediaId, file, options) => memospaceApi.setAudio(memoryId, mediaId, file, options).then(replaceMedia),
      removeAudio: (mediaId) => memospaceApi.removeAudio(memoryId, mediaId).then(replaceMedia)
    };
  }, [spaceId, memoryId]);
}
