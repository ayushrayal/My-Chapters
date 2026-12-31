import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { ChevronLeftIcon } from '../../../components/common/Icons.jsx';
import { Loader } from '../../../components/common/Loader.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { parseApiError } from '../../../utils/error-handler.js';
import { LoadError } from '../components/LoadError.jsx';
import { MediaDropZone } from '../components/MediaDropZone.jsx';
import { MemoryFields } from '../components/MemoryFields.jsx';
import { MusicField } from '../components/MusicField.jsx';
import { TemplatePicker } from '../components/TemplatePicker.jsx';
import { RejectedFiles, UploadList } from '../components/UploadList.jsx';
import { useMemospaceActions, useTemplates } from '../hooks/useMemospace.js';
import { useUploadQueue } from '../hooks/useUploadQueue.js';
import { memospaceApi } from '../services/memospace.api.js';
import { getRenderer } from '../templates/registry.js';
import { toMusicBody } from '../utils/music.js';

/** Creates a memory: template, title, date, note, music and files on one page, then straight into the gallery. */
export function MemoryCreate() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const templatesQuery = useTemplates();
  const { queue, items, isBusy, isFast, setIsFast } = useUploadQueue();
  const [memoryId, setMemoryId] = useState(null); // set once the memory exists and files are sent
  const { createMemory, refreshMemory } = useMemospaceActions(memoryId);
  const [values, setValues] = useState({ title: '', travelDate: '', description: '', music: null });
  const [chosenTemplateId, setTemplateId] = useState(searchParams.get('template'));
  const [coverFileId, setCoverFileId] = useState(null);
  const [errors, setErrors] = useState({});
  const [rejected, setRejected] = useState([]);
  const [isCreating, setIsCreating] = useState(false);

  const templates = (templatesQuery.data?.templates || []).filter((item) => item.isActive && getRenderer(item.type));
  const templateId = templates.some((item) => item.id === chosenTemplateId) ? chosenTemplateId : templates[0]?.id;
  const limits = templatesQuery.data?.maxFileSizes;
  const isStorageReady = templatesQuery.data?.isStorageReady ?? true;

  const uploaded = items.filter((item) => item.status === 'done');
  const hasFinished = Boolean(memoryId) && !isBusy && items.every((item) => item.status === 'done' || item.status === 'failed');
  const isComplete = hasFinished && items.length > 0 && uploaded.length === items.length;

  const openMemory = async () => {
    const cover = uploaded.find((item) => item.id === coverFileId)?.media;
    if (cover) {
      await memospaceApi
        .updateMemory(memoryId, { coverMediaId: cover.id })
        .catch(() => toast.error('The memory is saved, but the cover could not be set. You can choose it again under Edit.'));
    }
    await refreshMemory();
    navigate(`/memospace/${memoryId}`, { replace: true });
  };

  useEffect(() => {
    if (isComplete) openMemory();
    // Opens once, when the last file has arrived
  }, [isComplete]);

  const handleFiles = (files) => {
    setRejected(queue.add(files, limits));
    setErrors((previous) => ({ ...previous, media: undefined }));
  };

  const handleChange = (change) => {
    setValues((previous) => ({ ...previous, ...change }));
    setErrors((previous) => ({ ...previous, [Object.keys(change)[0]]: undefined }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = {
      ...(!values.title.trim() && { title: 'Memory title is required' }),
      ...(items.length === 0 && { media: 'Add at least one photo or video' })
    };
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setIsCreating(true);
    try {
      const memory = await createMemory({
        title: values.title.trim(),
        travelDate: values.travelDate || null,
        description: values.description.trim(),
        templateId,
        ...(values.music && { music: toMusicBody(values.music) })
      });
      setMemoryId(memory.id);
      queue.start(memory.id, 0);
    } catch (error) {
      const { message, fieldErrors } = parseApiError(error);
      setErrors(fieldErrors);
      if (!fieldErrors.title && !fieldErrors.travelDate && !fieldErrors.description) toast.error(message);
    }
    setIsCreating(false);
  };

  if (templatesQuery.isError) return <LoadError error={templatesQuery.error} onRetry={templatesQuery.refetch} />;
  if (!templatesQuery.data) return <Loader text="Loading templates..." />;

  return (
    <div className="memospace-page memospace-page--form">
      <Link to="/memospace" className="memospace-back">
        <ChevronLeftIcon size={18} />
        MemoSpace
      </Link>
      <h1 className="memospace-header__title">New memory</h1>

      {templates.length === 0 ? (
        <EmptyState title="No templates available" subtitle="A gallery template is needed to create a memory. Please check again later." />
      ) : (
        <form className="memory-form" onSubmit={handleSubmit} noValidate>
          {!isStorageReady && (
            <div className="alert alert--error" role="alert">
              <p>Photo storage is not set up on the server yet, so memories cannot be saved.</p>
            </div>
          )}
          <TemplatePicker templates={templates} value={templateId} onChange={memoryId ? () => {} : setTemplateId} />
          <MemoryFields
            values={values}
            errors={errors}
            disabled={Boolean(memoryId)}
            onChange={handleChange}
          />
          <MusicField value={values.music} limits={limits} disabled={Boolean(memoryId)} onChange={(music) => handleChange({ music })} />

          <section className="memory-form__media" aria-label="Photos and videos">
            <p className="form-label">Photos and videos</p>
            {!memoryId && (
              <MediaDropZone
                limits={limits}
                onFiles={handleFiles}
                isFast={isFast}
                onFastChange={setIsFast}
                isCompact={items.length > 0}
                error={errors.media}
              />
            )}
            <RejectedFiles files={rejected} onDismiss={() => setRejected([])} />
            {items.length > 0 && !memoryId && (
              <p className="form-hint">The first photo is the cover unless you choose another. Notes and audio can be added afterwards.</p>
            )}
            <UploadList
              items={items}
              isStarted={Boolean(memoryId)}
              cover={{ id: coverFileId, onChange: setCoverFileId }}
              onRetry={() => queue.retryFailed()}
              onRemove={(id) => {
                queue.remove(id);
                if (id === coverFileId) setCoverFileId(null);
              }}
            />
          </section>

          <div className="memory-form__submit">
            {!memoryId && (
              <Button type="submit" size="lg" isLoading={isCreating} disabled={!isStorageReady}>
                Save memory
              </Button>
            )}
            {memoryId && !hasFinished && <p role="status">Keep this page open until everything is uploaded.</p>}
            {hasFinished && !isComplete && uploaded.length > 0 && (
              <Button variant="secondary" size="lg" onClick={openMemory}>
                Open memory without the failed files
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
