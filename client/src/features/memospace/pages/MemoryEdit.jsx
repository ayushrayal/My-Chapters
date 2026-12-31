import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../../components/common/Button.jsx';
import { ChevronLeftIcon } from '../../../components/common/Icons.jsx';
import { Loader } from '../../../components/common/Loader.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { parseApiError } from '../../../utils/error-handler.js';
import { DeleteDialog } from '../components/DeleteDialog.jsx';
import { LoadError } from '../components/LoadError.jsx';
import { MediaDetailsModal } from '../components/MediaDetailsModal.jsx';
import { MediaDropZone } from '../components/MediaDropZone.jsx';
import { MemoryFields } from '../components/MemoryFields.jsx';
import { MusicField } from '../components/MusicField.jsx';
import { SortableMedia } from '../components/SortableMedia.jsx';
import { TemplatePicker } from '../components/TemplatePicker.jsx';
import { RejectedFiles, UploadList } from '../components/UploadList.jsx';
import { useMemory, useMemoryMedia, useMemospaceActions, useTemplates } from '../hooks/useMemospace.js';
import { useUploadQueue } from '../hooks/useUploadQueue.js';
import { getRenderer } from '../templates/registry.js';
import { countItems, describeMedia } from '../utils/format.js';
import { isSameMusic, toMusicBody } from '../utils/music.js';

function DetailsForm({ memory, templates, limits, onSave }) {
  const { toast } = useToast();
  const [values, setValues] = useState({
    title: memory.title,
    travelDate: memory.travelDate || '',
    description: memory.description || '',
    music: memory.music || null
  });
  const [templateId, setTemplateId] = useState(memory.templateId);
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const hasNewTemplate = templateId !== memory.templateId;
  const hasNewMusic = !isSameMusic(values.music, memory.music || null);
  const isChanged =
    hasNewTemplate ||
    hasNewMusic ||
    values.title.trim() !== memory.title ||
    values.travelDate !== (memory.travelDate || '') ||
    values.description.trim() !== (memory.description || '');

  const handleChange = (change) => {
    setValues((previous) => ({ ...previous, ...change }));
    setErrors({});
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!values.title.trim()) {
      setErrors({ title: 'Memory title is required' });
      return;
    }
    setIsSaving(true);
    try {
      await onSave({
        title: values.title.trim(),
        travelDate: values.travelDate || null,
        description: values.description.trim(),
        ...(hasNewTemplate && { templateId }),
        ...(hasNewMusic && { music: toMusicBody(values.music) })
      });
      toast.success('Memory saved');
    } catch (error) {
      const { message, fieldErrors } = parseApiError(error);
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) toast.error(message);
    }
    setIsSaving(false);
  };

  return (
    <form className="memory-form" onSubmit={handleSubmit} noValidate>
      <MemoryFields
        values={values}
        errors={errors}
        onChange={handleChange}
      />
      <MusicField value={values.music} limits={limits} error={errors['music.endTime']} onChange={(music) => handleChange({ music })} />
      {templates.length > 1 && <TemplatePicker templates={templates} value={templateId} onChange={setTemplateId} />}
      <div>
        <Button type="submit" isLoading={isSaving} disabled={!isChanged}>
          Save details
        </Button>
      </div>
    </form>
  );
}

/** Edits a memory. Title, date, note, music and template are saved with a button, everything about media right away. */
export function MemoryEdit() {
  const { memoryId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const memoryQuery = useMemory(memoryId);
  const { query: mediaQuery, media } = useMemoryMedia(memoryId, { loadAll: true });
  const actions = useMemospaceActions(memoryId);
  const settings = useTemplates().data;
  const limits = settings?.maxFileSizes;
  const templates = (settings?.templates || []).filter((item) => item.isActive && getRenderer(item.type));
  const { queue, items: uploads, isBusy, isFast, setIsFast } = useUploadQueue();
  const [rejected, setRejected] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [mediaToRemove, setMediaToRemove] = useState(null);
  const [isDeletingMemory, setIsDeletingMemory] = useState(false);
  const memory = memoryQuery.data;

  // New files go to the end. They join the list above once a batch has finished.
  const isStarted = useRef(false);
  const handleFiles = (files) => {
    if (!isStarted.current) queue.start(memoryId, memory.nextSortOrder);
    isStarted.current = true;
    setRejected(queue.add(files, limits));
  };
  const { refreshMemory } = actions;
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !isBusy) refreshMemory().then(() => queue.clearDone());
    wasBusy.current = isBusy;
  }, [isBusy, refreshMemory, queue]);

  const handleReorder = useCallback(
    (next) => actions.reorderMedia(next).catch((error) => toast.error(parseApiError(error).message)),
    [actions, toast]
  );

  const failure = memoryQuery.isError ? memoryQuery : mediaQuery.isError && media.length === 0 ? mediaQuery : null;
  if (failure) return <LoadError error={failure.error} onRetry={failure.refetch} showBackLink />;
  if (!memory || mediaQuery.isPending) return <Loader text="Loading memory..." />;

  const coverId = memory.cover?.mediaType === 'image' ? memory.cover.mediaId : null;
  const openIndex = media.findIndex((item) => item.id === openId);
  const openMedia = media[openIndex];
  const isAllLoaded = !mediaQuery.hasNextPage;

  return (
    <div className="memospace-page memospace-page--form">
      <Link to={`/memospace/${memoryId}`} className="memospace-back">
        <ChevronLeftIcon size={18} />
        Open gallery
      </Link>
      <h1 className="memospace-header__title">Edit memory</h1>

      <DetailsForm key={memory.id} memory={memory} templates={templates} limits={limits} onSave={actions.updateMemory} />

      <section className="memory-form__media" aria-label="Photos and videos">
        <h2 className="memospace-page__section">Photos and videos</h2>
        <p className="form-hint">
          Use the pencil to add a note or audio, make an item the cover or remove it. Drag the handle to change the order.
        </p>
        <SortableMedia
          media={media}
          coverId={coverId}
          canReorder={isAllLoaded && !isBusy && media.length > 1}
          onReorder={handleReorder}
          onOpen={setOpenId}
        />
        {!isAllLoaded &&
          (mediaQuery.isError ? (
            <Button variant="secondary" onClick={() => mediaQuery.fetchNextPage()}>
              Load the rest
            </Button>
          ) : (
            <Loader size="sm" text="Loading the rest..." />
          ))}
        <MediaDropZone limits={limits} onFiles={handleFiles} isFast={isFast} onFastChange={setIsFast} isCompact />
        <RejectedFiles files={rejected} onDismiss={() => setRejected([])} />
        <UploadList items={uploads} isStarted onRemove={(id) => queue.remove(id)} onRetry={() => queue.retryFailed()} />
      </section>

      <div className="memory-form__danger">
        <Button variant="danger" onClick={() => setIsDeletingMemory(true)}>
          Delete memory
        </Button>
      </div>

      {openMedia && !mediaToRemove && (
        <MediaDetailsModal
          key={openMedia.id}
          media={openMedia}
          title={describeMedia({ ...openMedia, note: '' }, openIndex)}
          limits={limits}
          actions={actions}
          onClose={() => setOpenId(null)}
          manage={{
            isCover: openMedia.id === coverId,
            onUseAsCover: () => actions.updateMemory({ coverMediaId: openMedia.id }),
            onRemove: () => setMediaToRemove(openMedia)
          }}
        />
      )}
      {mediaToRemove && (
        <DeleteDialog
          title="Remove from memory?"
          message="This item, its note and its audio will be deleted for good."
          onDelete={async () => {
            await actions.deleteMedia(mediaToRemove.id);
            setOpenId(null);
            toast.success('Removed from memory');
          }}
          onClose={() => setMediaToRemove(null)}
        />
      )}
      {isDeletingMemory && (
        <DeleteDialog
          title="Delete this memory?"
          message={`"${memory.title}" and its ${countItems(memory.mediaCount)}, with all notes and audio, will be deleted for good.`}
          onDelete={async () => {
            await actions.deleteMemory(memoryId);
            toast.success('Memory deleted');
            navigate('/memospace', { replace: true });
          }}
          onClose={() => setIsDeletingMemory(false)}
        />
      )}
    </div>
  );
}
