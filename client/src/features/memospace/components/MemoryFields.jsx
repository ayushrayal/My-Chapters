import { Input } from '../../../components/common/Input.jsx';

export const MAX_TITLE_LENGTH = 120;

export function MemoryFields({ values, errors, onChange, disabled }) {
  const handleChange = (event) => onChange({ [event.target.name]: event.target.value });
  return (
    <div className="memory-fields">
      <Input
        label="Memory title"
        name="title"
        required
        placeholder="Mussoorie Trip"
        value={values.title}
        maxLength={MAX_TITLE_LENGTH}
        error={errors.title}
        onChange={handleChange}
        disabled={disabled}
      />
      <Input
        label="Travel date (optional)"
        name="travelDate"
        type="date"
        min="1900-01-01"
        value={values.travelDate}
        error={errors.travelDate}
        onChange={handleChange}
        disabled={disabled}
      />
    </div>
  );
}
