import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { LayoutTemplateIcon, PlusIcon } from '../../../components/common/Icons.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { DeleteDialog } from '../components/DeleteDialog.jsx';
import { LoadError } from '../components/LoadError.jsx';
import { PhotosIcon } from '../components/MemoIcons.jsx';
import { MemoryCard } from '../components/MemoryCard.jsx';
import { TemplateCard } from '../components/TemplateCard.jsx';
import { useMemories, useMemospaceActions, useTemplates } from '../hooks/useMemospace.js';
import { getRenderer } from '../templates/registry.js';
import { countItems } from '../utils/format.js';

function CardsSkeleton({ label }) {
  return (
    <div className="memory-grid" role="status" aria-label={label}>
      {[1, 2, 3].map((key) => (
        <div key={key} className="memory-card memory-card--loading" />
      ))}
    </div>
  );
}

/** The saved memories. */
function Memories({ onAdd }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { query, memories } = useMemories();
  const { deleteMemory } = useMemospaceActions();
  const [memoryToDelete, setMemoryToDelete] = useState(null);

  return (
    <>
      {query.isError && memories.length === 0 && <LoadError error={query.error} onRetry={query.refetch} />}
      {query.isPending && <CardsSkeleton label="Loading memories" />}
      {query.data && memories.length === 0 && (
        <EmptyState
          icon={<PhotosIcon size={24} />}
          title="No memories yet"
          subtitle="Start with one trip. Add its photos and videos, and walk through them again whenever you like."
          action={<Button onClick={() => onAdd()}>Add your first memory</Button>}
        />
      )}
      {memories.length > 0 && (
        <div className="memory-grid">
          {memories.map((memory) => (
            <MemoryCard
              key={memory.id}
              memory={memory}
              onEdit={() => navigate(`/memospace/${memory.id}/edit`)}
              onDelete={() => setMemoryToDelete(memory)}
            />
          ))}
        </div>
      )}
      {query.hasNextPage && (
        <Button variant="secondary" className="memospace-page__more" isLoading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
          Show more memories
        </Button>
      )}

      {memoryToDelete && (
        <DeleteDialog
          title="Delete this memory?"
          message={`"${memoryToDelete.title}" and its ${countItems(memoryToDelete.mediaCount)}, with all notes and audio, will be deleted for good.`}
          onDelete={async () => {
            await deleteMemory(memoryToDelete.id);
            toast.success('Memory deleted');
          }}
          onClose={() => setMemoryToDelete(null)}
        />
      )}
    </>
  );
}

/** Every template there is, in the place of the memories. */
function Templates({ onUse }) {
  const { data, isError, error, refetch } = useTemplates();
  const templates = (data?.templates || []).filter((item) => item.isActive && getRenderer(item.type));

  if (isError) return <LoadError error={error} onRetry={refetch} />;
  if (!data) return <CardsSkeleton label="Loading templates" />;
  if (templates.length === 0) return <EmptyState title="No templates available" subtitle="Please check again later." />;
  return (
    <div className="memory-grid">
      {templates.map((template) => (
        <TemplateCard key={template.id} template={template} onUse={onUse} />
      ))}
    </div>
  );
}

/** The main screen. The templates are part of the address (`?view=templates`), so the back button leaves them. */
export function MemoSpace() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isShowingTemplates = searchParams.get('view') === 'templates';
  const addMemory = (templateId) => navigate(templateId ? `/memospace/new?template=${templateId}` : '/memospace/new');

  return (
    <div className="memospace-page">
      <header className="memospace-header">
        <div>
          <h1 className="memospace-header__title">{isShowingTemplates ? 'Gallery templates' : 'MemoSpace'}</h1>
          <p className="memospace-header__subtitle">
            {isShowingTemplates ? 'How a memory is shown when you open it.' : 'Your travel memories, hung in galleries you can walk through.'}
          </p>
        </div>
        <div className="memospace-header__actions">
          <Button onClick={() => addMemory()}>
            <PlusIcon size={16} />
            Add New Memory
          </Button>
          {isShowingTemplates ? (
            <Button variant="secondary" onClick={() => navigate('/memospace')}>
              <PhotosIcon size={16} />
              Memories
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => navigate('/memospace?view=templates')}>
              <LayoutTemplateIcon size={16} />
              Templates
            </Button>
          )}
        </div>
      </header>
      {isShowingTemplates ? <Templates onUse={addMemory} /> : <Memories onAdd={addMemory} />}
    </div>
  );
}
