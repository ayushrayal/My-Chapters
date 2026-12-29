import { getRenderer } from '../templates/registry.js';

/** Radio cards with a drawing of each gallery template. */
export function TemplatePicker({ templates, value, onChange }) {
  return (
    <fieldset className="template-picker">
      <legend className="form-label">Gallery template</legend>
      <div className="template-picker__options">
        {templates.map((template) => {
          const { Preview, description } = getRenderer(template.type);
          return (
            <label key={template.id} className={`template-option ${value === template.id ? 'template-option--selected' : ''}`}>
              <input type="radio" name="templateId" value={template.id} checked={value === template.id} onChange={() => onChange(template.id)} />
              <span className="template-option__preview">
                <Preview />
              </span>
              <span className="template-option__text">
                <span className="template-option__name">{template.name}</span>
                <span className="template-option__description">{description}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
