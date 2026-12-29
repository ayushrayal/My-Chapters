import { Component, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeftIcon, EditIcon } from '../../../components/common/Icons.jsx';
import { IconButton } from '../../../components/common/IconButton.jsx';
import { Loader } from '../../../components/common/Loader.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { LoadError } from '../components/LoadError.jsx';
import { MediaDetailsModal } from '../components/MediaDetailsModal.jsx';
import { MediaViewer } from '../components/MediaViewer.jsx';
import { MediaWalls } from '../components/MediaWalls.jsx';
import { CorridorIcon, ListIcon } from '../components/MemoIcons.jsx';
import { useMemory, useMemoryMedia, useMemospaceActions, useTemplates } from '../hooks/useMemospace.js';
import { getRenderer } from '../templates/registry.js';
import { describeMedia, formatTravelDate } from '../utils/format.js';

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
 * Opens a memory full screen in its template. The item in the viewer is part of the address
 * (`?item=`), so the back button and the back gesture of a phone close it.
 */
export function MemoryGallery() {
  const { memoryId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const openId = searchParams.get('item');

  const memoryQuery = useMemory(memoryId);
  const { query: mediaQuery, media, total } = useMemoryMedia(memoryId);
  const limits = useTemplates().data?.maxFileSizes;
  const actions = useMemospaceActions(memoryId);
  const [view, setView] = useState('gallery');
  const [isTemplateUnavailable, setIsTemplateUnavailable] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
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

  useEffect(() => setIsEditing(false), [openId]);

  const openIndex = openId ? media.findIndex((item) => item.id === openId) : -1;
  const openMedia = media[openIndex];

  // A link to an item on a page that is not loaded yet
  useEffect(() => {
    if (openId && !openMedia && !mediaQuery.isPending) loadMore();
  }, [openId, openMedia, mediaQuery.isPending, loadMore]);

  const openItem = useCallback(
    (id) => {
      clickedId.current = id;
      navigate({ search: `?item=${id}` }, { state: { canGoBack: true } });
    },
    [navigate]
  );
  const showItem = (index) => {
    clickedId.current = null;
    if (index >= media.length - 3) loadMore();
    navigate({ search: `?item=${media[index].id}` }, { replace: true, state: location.state });
  };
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
  const isTemplateShown = Boolean(renderer) && !isTemplateUnavailable;
  const isGallery = isTemplateShown && view === 'gallery';
  const isEmpty = media.length === 0;
  const notice = isTemplateUnavailable
    ? 'The 3D gallery could not start on this device, so your memory is shown as a list.'
    : !renderer && 'The template of this memory is not available, so it is shown as a list.';

  return (
    <main className={`memory-gallery ${isGallery ? '' : 'memory-gallery--list'}`}>
      <header className="memory-gallery__bar">
        <Link to="/memospace" className="btn btn--secondary btn--md memory-gallery__back" aria-label="Back to MemoSpace">
          <ChevronLeftIcon size={18} />
          <span>MemoSpace</span>
        </Link>
        <div className="memory-gallery__heading">
          <h1>{memory.title}</h1>
          {memory.travelDate && <p>{formatTravelDate(memory.travelDate)}</p>}
        </div>
        {isTemplateShown && !isEmpty && (
          <IconButton ariaLabel={isGallery ? 'Show as list' : 'Show as gallery'} onClick={() => setView(isGallery ? 'list' : 'gallery')}>
            {isGallery ? <ListIcon /> : <CorridorIcon />}
          </IconButton>
        )}
        <Link to={`/memospace/${memoryId}/edit`} className="icon-btn" aria-label="Edit memory">
          <EditIcon size={18} />
        </Link>
      </header>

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
              onMediaError={refreshLinks}
              onUnavailable={() => setIsTemplateUnavailable(true)}
            />
          </Suspense>
        </TemplateBoundary>
      )}
      {!isEmpty && !isGallery && (
        <MediaWalls media={media} hasMore={hasNextPage} onLoadMore={loadMore} onOpen={openItem} notice={notice} />
      )}

      {openMedia && (
        <MediaViewer
          key={openMedia.id}
          media={openMedia}
          index={openIndex}
          total={total}
          autoPlay={clickedId.current === openMedia.id}
          isEditing={isEditing}
          onPrevious={openIndex > 0 ? () => showItem(openIndex - 1) : undefined}
          onNext={openIndex < media.length - 1 ? () => showItem(openIndex + 1) : undefined}
          onClose={closeItem}
          onEdit={() => setIsEditing(true)}
        />
      )}
      {openMedia && isEditing && (
        <MediaDetailsModal
          media={openMedia}
          title={describeMedia({ ...openMedia, note: '' }, openIndex)}
          limits={limits}
          actions={actions}
          onClose={() => setIsEditing(false)}
        />
      )}
    </main>
  );
}
