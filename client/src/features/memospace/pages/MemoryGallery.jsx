import { Component, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Loader } from '../../../components/common/Loader.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { GalleryBar } from '../components/GalleryBar.jsx';
import { LoadError } from '../components/LoadError.jsx';
import { MediaViewer } from '../components/MediaViewer.jsx';
import { MediaWalls } from '../components/MediaWalls.jsx';
import { MusicEntrance } from '../components/MusicEntrance.jsx';
import { useMemory, useMemoryMedia } from '../hooks/useMemospace.js';
import { useMusicPlayer } from '../hooks/useMusicPlayer.js';
import { getRenderer } from '../templates/registry.js';

const REFRESH_LINKS_EVERY_MS = 15 * 1000;

/** Shows the list if a template crashes or its code cannot be loaded. */
class TemplateBoundary extends Component {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  componentDidCatch(error) {
    console.error('[MemoSpace] The gallery template failed:', error);
    this.props.onError();
  }

  render() {
    return this.state.hasFailed ? null : this.props.children;
  }
}

/**
 * Opens a memory full screen in its template, to look at and nothing else: changes are made on the
 * edit page. The item in the viewer is part of the address
 * (`?item=`), so the back button and the back gesture of a phone close it.
 *
 * The background music belongs to this page and not to a template or the viewer, so it goes on
 * through everything that happens in the memory and ends when the page is left.
 */
export function MemoryGallery() {
  const { memoryId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const openId = searchParams.get('item');

  const memoryQuery = useMemory(memoryId);
  const { query: mediaQuery, media, total } = useMemoryMedia(memoryId);
  const [wall, setWall] = useState(null); // lets the viewer open an item on the wall of the template
  const [isTemplateUnavailable, setIsTemplateUnavailable] = useState(false);
  const [isDescriptionHidden, setIsDescriptionHidden] = useState(false); // stays so for the next items
  const clickedId = useRef(null);

  const memory = memoryQuery.data;
  const { hasNextPage, isFetchingNextPage, fetchNextPage, refetch: refetchMedia } = mediaQuery;
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Links expire after a day or two, and change when a new title moves the files
  const refreshedAt = useRef(0);
  const refreshLinks = useCallback(() => {
    if (Date.now() - refreshedAt.current < REFRESH_LINKS_EVERY_MS) return;
    refreshedAt.current = Date.now();
    refetchMedia();
  }, [refetchMedia]);

  const { refetch: refetchMemory } = memoryQuery;
  const musicRefreshedAt = useRef(0);
  const refreshMusicLink = useCallback(() => {
    if (Date.now() - musicRefreshedAt.current < REFRESH_LINKS_EVERY_MS) return;
    musicRefreshedAt.current = Date.now();
    refetchMemory();
  }, [refetchMemory]);
  const music = useMusicPlayer(memory?.music, memoryId, refreshMusicLink);
  const { player } = music;
  const enter = useCallback(() => player?.start(), [player]);
  const holdMusic = useCallback((isHeld) => player?.setHeld(isHeld), [player]);

  // Nothing behind the gallery should scroll or bounce
  useEffect(() => {
    document.documentElement.classList.add('is-gallery-open');
    return () => document.documentElement.classList.remove('is-gallery-open');
  }, []);
  useEffect(() => {
    if (!memory) return undefined;
    const previous = document.title;
    document.title = `${memory.title} | My Chapters`;
    return () => {
      document.title = previous;
    };
  }, [memory]);

  const openIndex = openId ? media.findIndex((item) => item.id === openId) : -1;
  const openMedia = media[openIndex];

  // A link to an item on a page that is not loaded yet
  useEffect(() => {
    if (openId && !openMedia && !mediaQuery.isPending) loadMore();
  }, [openId, openMedia, mediaQuery.isPending, loadMore]);

  const openItem = useCallback(
    (id) => {
      enter();
      clickedId.current = id;
      navigate({ search: `?item=${id}` }, { state: { canGoBack: true } });
    },
    [navigate, enter]
  );
  const closeItem = useCallback(() => {
    if (location.state?.canGoBack) navigate(-1);
    else navigate({ search: '' }, { replace: true });
  }, [navigate, location.state]);

  const failure = memoryQuery.isError ? memoryQuery : mediaQuery.isError && media.length === 0 ? mediaQuery : null;
  if (failure) {
    return (
      <main className="memory-gallery memory-gallery--message">
        <LoadError error={failure.error} onRetry={failure.refetch} showBackLink />
      </main>
    );
  }
  if (!memory || mediaQuery.isPending) {
    return (
      <main className="memory-gallery memory-gallery--message">
        <Loader size="lg" text="Opening memory..." />
      </main>
    );
  }

  const renderer = getRenderer(memory.templateId);
  const isGallery = Boolean(renderer) && !isTemplateUnavailable;
  const isEmpty = media.length === 0;
  const needsEntrance = Boolean(player) && !music.hasStarted && !isEmpty && !openMedia && !(isGallery && renderer.hasEntrance);
  const notice = isTemplateUnavailable
    ? 'The 3D gallery could not start on this device, so your memory is shown as a list.'
    : !renderer && 'The template of this memory is not available, so it is shown as a list.';

  return (
    <main
      className={`memory-gallery ${isGallery ? '' : 'memory-gallery--list'} ${isGallery && !isEmpty ? 'memory-gallery--scene' : ''} ${isGallery && renderer.isDark && !isEmpty ? 'memory-gallery--dark' : ''}`}
    >
      <h1 className="sr-only">{memory.title}</h1>
      {!openMedia && <GalleryBar backLabel="Back to MemoSpace" backTo="/memospace" music={music.hasStarted ? music : undefined} />}

      {isEmpty && (
        <div className="memory-gallery__empty">
          <EmptyState
            title="Nothing on the walls yet"
            subtitle="Add photos or videos to walk through this memory."
            action={
              <Link to={`/memospace/${memoryId}/edit`} className="btn btn--primary btn--md">
                Add photos and videos
              </Link>
            }
          />
        </div>
      )}
      {!isEmpty && isGallery && (
        <TemplateBoundary onError={() => setIsTemplateUnavailable(true)}>
          <Suspense
            fallback={
              <div className="memory-gallery__empty">
                <Loader size="lg" text="Opening gallery..." />
              </div>
            }
          >
            <renderer.Gallery
              memory={memory}
              media={media}
              total={total}
              hasMore={hasNextPage}
              onLoadMore={loadMore}
              openId={openMedia ? openId : null}
              onOpen={openItem}
              onEnter={enter}
              onReady={setWall}
              onMediaError={refreshLinks}
              onUnavailable={() => setIsTemplateUnavailable(true)}
            />
          </Suspense>
        </TemplateBoundary>
      )}
      {!isEmpty && !isGallery && (
        <MediaWalls media={media} hasMore={hasNextPage} onLoadMore={loadMore} onOpen={openItem} notice={notice} />
      )}

      {needsEntrance && <MusicEntrance title={memory.title} onEnter={enter} />}

      {openMedia && (wall || !isGallery) && (
        <MediaViewer
          key={openMedia.id}
          wall={isGallery ? wall : null}
          media={openMedia}
          index={openIndex}
          autoPlay={clickedId.current === openMedia.id}
          isDescriptionHidden={isDescriptionHidden}
          onToggleDescription={() => setIsDescriptionHidden(!isDescriptionHidden)}
          onClose={closeItem}
          music={music}
          onSoundChange={holdMusic}
        />
      )}
    </main>
  );
}
