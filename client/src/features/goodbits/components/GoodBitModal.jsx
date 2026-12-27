import { useState, useEffect } from 'react';
import { CloseIcon } from '../../../components/common/Icons.jsx';
import { GoodBitDateField } from './GoodBitDateField.jsx';

const MAX_DESCRIPTION = 5000;

export function GoodBitModal({
  isOpen,
  entry = null,
  initialDate,
  todayStr,
  onClose,
  onSave,
  isSaving = false
}) {
  const [date, setDate] = useState(initialDate || todayStr);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      if (entry) {
        setDate(entry.date || initialDate || todayStr);
        setTitle(entry.title || '');
        setDescription(entry.description || '');
      } else {
        setDate(initialDate || todayStr);
        setTitle('');
        setDescription('');
      }
      setError('');
    }
    // todayStr is left out on purpose: midnight must not clear a half-written entry
  }, [isOpen, entry, initialDate]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!description.trim()) {
      setError('Please write about what happened. A description is required.');
      return;
    }
    if (date > todayStr) {
      setError('Future-dated entries are not allowed. Please choose today or a past date.');
      return;
    }

    setError('');
    try {
      await onSave({
        date,
        title: title.trim(),
        description: description.trim()
      });
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to save Good Bit');
    }
  };

  const isEdit = Boolean(entry);

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="goodbit-modal-title">
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal-container goodbits-modal">
        {/* Modal Header */}
        <div className="modal-header">
          <div className="modal-header__title-wrap">
            <h3 id="goodbit-modal-title" className="modal-title">
              {isEdit ? 'Edit Good Bit' : 'Record a Good Bit'}
            </h3>
            <p className="modal-subtitle">
              Capture a positive moment, achievement, or memory.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn modal-close-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="goodbits-modal__form">
          <div className="modal-body goodbits-modal__fields">
            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}

            <div className="form-group">
              <label htmlFor="goodbit-date" className="form-label">
                Date
              </label>
              <GoodBitDateField
                id="goodbit-date"
                value={date}
                todayStr={todayStr}
                onChange={setDate}
                disabled={isEdit}
              />
              {isEdit && (
                <span className="form-hint">The date of an existing Good Bit cannot be changed.</span>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="goodbit-title" className="form-label">
                Title <span className="form-label__optional">Optional</span>
              </label>
              <div className="input-wrapper">
                <input
                  id="goodbit-title"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Great moment at the office"
                  value={title}
                  maxLength={200}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="goodbit-desc" className="form-label">
                <span>
                  What happened? <span className="form-label__required">*</span>
                </span>
              </label>
              <div className="input-wrapper goodbits-modal__description">
                <textarea
                  id="goodbit-desc"
                  className="form-input form-textarea"
                  placeholder="What made this moment special? How did it make you feel?"
                  value={description}
                  maxLength={MAX_DESCRIPTION}
                  rows={6}
                  onChange={(e) => setDescription(e.target.value)}
                  aria-describedby="goodbit-desc-count"
                  required
                />
                <div
                  id="goodbit-desc-count"
                  className={`goodbits-char-counter ${description.length >= MAX_DESCRIPTION ? 'goodbits-char-counter--full' : ''}`}
                >
                  {description.length} / {MAX_DESCRIPTION}
                </div>
              </div>
            </div>
          </div>

          {/* Footer Actions: always visible below the scrolling fields */}
          <div className="modal-footer goodbits-modal__footer">
            <button
              type="button"
              className="btn btn--outline"
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn--primary"
              disabled={isSaving || !description.trim()}
            >
              {isSaving ? 'Saving...' : isEdit ? 'Update Memory' : 'Save Good Bit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
