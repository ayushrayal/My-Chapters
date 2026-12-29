import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../components/common/Button.jsx';
import { EmptyState } from '../../../components/common/EmptyState.jsx';
import { LayoutTemplateIcon, PlusIcon } from '../../../components/common/Icons.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { DeleteDialog } from '../components/DeleteDialog.jsx';
import { LoadError } from '../components/LoadError.jsx';
import { PhotosIcon } from '../components/MemoIcons.jsx';
import { MemoryCard } from '../components/MemoryCard.jsx';
import { TemplatesModal } from '../components/TemplatesModal.jsx';
import { useMemories, useMemospaceActions, useTemplates } from '../hooks/useMemospace.js';
import { getRenderer } from '../templates/registry.js';
import { countItems } from '../utils/format.js';

function MemoryListSkeleton() {
  return (
    <div className="memory-grid" role="status" aria-label="Loading memories">
      {[1, 2, 3].map((key) => (
        <div key={key} className="memory-card memory-card--loading" />
      ))}
    </div>
  );
}

export function MemoSpace() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { query, memories } = useMemories();
  const templatesQuery = useTemplates();
  const { deleteMemory } = useMemospaceActions();
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [memoryToDelete, setMemoryToDelete] = useState(null);
  const templates = (templatesQuery.data?.templates || []).filter((item) => item.isActive && getRenderer(item.type));

  const addMemory = (templateId) => navigate(templateId ? `/memospace/new?template=${templateId}` : '/memospace/new');

  return (
    <div className="memospace-page">
      <header className="memospace-header">
        <div>
          <h1 className="memospace-header__title">MemoSpace</h1>
          <p className="memospace-header__subtitle">Your travel memories, hung in galleries you can walk through.</p>
        </div>
        <div className="memospace-header__actions">
          <Button onClick={() => addMemory()}>
            <PlusIcon size={16} />
            Add New Memory
          </Button>
          <Button variant="secondary" onClick={() => setIsTemplatesOpen(true)} disabled={!templatesQuery.data}>
            <LayoutTemplateIcon size={16} />
            Templates
          </Button>
        </div>
      </header>

      {query.isError && memories.length === 0 && <LoadError error={query.error} onRetry={query.refetch} />}
      {query.isPending && <MemoryListSkeleton />}
      {query.data && memories.length === 0 && (
        <EmptyState
          icon={<PhotosIcon size={24} />}
          title="No memories yet"
          subtitle="Start with one trip. Add its photos and videos, and walk through them again whenever you like."
          action={<Button onClick={() => addMemory()}>Add your first memory</Button>}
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

      {isTemplatesOpen && <TemplatesModal templates={templates} onUse={addMemory} onClose={() => setIsTemplatesOpen(false)} />}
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
    </div>
  );
}
