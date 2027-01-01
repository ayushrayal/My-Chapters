import { DateField } from '../../../components/common/DatePicker.jsx';
import { Input } from '../../../components/common/Input.jsx';
import { Textarea } from '../../../components/common/Textarea.jsx';

export const MAX_TITLE_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 500;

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
      <DateField
        label="Travel date (optional)"
        value={values.travelDate}
        error={errors.travelDate}
        onChange={(travelDate) => onChange({ travelDate })}
        disabled={disabled}
      />
      <Textarea
        label="Memory note (optional)"
        name="description"
        rows={5}
        placeholder="What made this trip special?"
        value={values.description}
        maxLength={MAX_DESCRIPTION_LENGTH}
        error={errors.description}
        onChange={handleChange}
        disabled={disabled}
      />
    </div>
  );
}
