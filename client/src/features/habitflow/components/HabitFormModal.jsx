import { useState } from 'react';
import { DateField } from '../../../components/common/DatePicker.jsx';
import { Input } from '../../../components/common/Input.jsx';
import { Textarea } from '../../../components/common/Textarea.jsx';
import { formatDisplayDate } from '../../../utils/date-utils.js';
import { FormModal } from '../../spendwise/components/FormModal.jsx';
import { newRequestId } from '../../spendwise/utils/format.js';
import { describeWeekdays, EVERY_DAY, firstRecorded, HABIT_TYPES, WEEKDAYS, yearOf } from '../utils/habits.js';
import { TYPE_ICONS } from './TypeTag.jsx';

const isEveryDay = (weekdays) => weekdays.length === 7;

/** Two or more exclusive options as large buttons. */
function Choice({ label, value, options, onChange, error, disabled, hint }) {
  return (
    <div className="form-group" role="radiogroup" aria-label={label}>
      <span className="form-label" aria-hidden="true">
        {label}
      </span>
      <div className="goal-when">
        {options.map(({ id, title, detail, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={value === id}
            disabled={disabled}
            className={`goal-when__option habit-option ${value === id ? 'goal-when__option--active' : ''}`}
            onClick={() => onChange(id)}
          >
            <strong>
              {Icon && <Icon size={16} />}
              {title}
            </strong>
            <span>{detail}</span>
          </button>
        ))}
      </div>
      {hint && <p className="form-hint">{hint}</p>}
      {error && (
        <span className="form-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** Creates a habit, or edits `habit`. Recorded days and closed years limit what can still change. */
export function HabitFormModal({ habit = null, today, onSave, onClose }) {
  const year = yearOf(today);
  const firstCheckIn = habit && firstRecorded(habit);
  const isStartFixed = Boolean(habit) && yearOf(habit.startDate) < year;
  const isTypeFixed = isStartFixed || Boolean(firstCheckIn);

  const [requestId] = useState(newRequestId);
  const [name, setName] = useState(habit?.name || '');
  const [type, setType] = useState(habit?.type || 'BUILD');
  const [description, setDescription] = useState(habit?.description || '');
  const [startChoice, setStartChoice] = useState(!habit || habit.startDate === today ? 'today' : 'custom');
  const [customStart, setCustomStart] = useState(habit?.startDate || today);
  const [frequency, setFrequency] = useState(!habit || isEveryDay(habit.weekdays) ? 'daily' : 'custom');
  const [weekdays, setWeekdays] = useState(habit && !isEveryDay(habit.weekdays) ? habit.weekdays : []);

  const startDate = startChoice === 'today' ? today : customStart;
  const days = frequency === 'daily' ? EVERY_DAY : weekdays;
  const toggleDay = (day) =>
    setWeekdays((current) => (current.includes(day) ? current.filter((item) => item !== day) : [...current, day].sort((a, b) => a - b)));

  const validate = () => {
    const values = { name: name.trim(), description: description.trim() };
    if (!isTypeFixed) values.type = type;
    if (!isStartFixed) values.startDate = startDate;
    // Sent only when changed: saving a new name must not touch the schedule
    if (!habit || String(days) !== String(habit.weekdays)) values.weekdays = days;
    if (!habit) values.requestId = requestId;
    return {
      errors: {
        name: values.name ? undefined : 'Enter a name',
        startDate: startDate ? undefined : 'Choose a start date',
        weekdays: days.length > 0 ? undefined : 'Choose at least one day'
      },
      values
    };
  };

  return (
    <FormModal
      title={habit ? 'Edit habit' : 'New habit'}
      submitLabel={habit ? 'Save changes' : 'Create habit'}
      validate={validate}
      onSave={onSave}
      onClose={onClose}
    >
      {(errors) => (
        <>
          <Choice
            label="Habit type"
            value={type}
            disabled={isTypeFixed}
            hint={isTypeFixed ? 'The type stays the same once days are recorded.' : undefined}
            options={Object.entries(HABIT_TYPES).map(([id, { label, hint }]) => ({ id, title: label, detail: hint, icon: TYPE_ICONS[id] }))}
            onChange={setType}
            error={errors.type}
          />
          <Input
            label="Habit name"
            name="name"
            required
            maxLength={80}
            autoFocus={!habit}
            autoComplete="off"
            placeholder={HABIT_TYPES[type].namePlaceholder}
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={errors.name}
          />
          <Textarea
            label="Description (optional)"
            name="description"
            rows={2}
            maxLength={500}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            error={errors.description}
          />
          {isStartFixed ? (
            <p className="form-hint">Started on {formatDisplayDate(habit.startDate)}. Closed years stay as they are.</p>
          ) : (
            <>
              <Choice
                label="Start date"
                value={startChoice}
                options={[
                  { id: 'today', title: 'Today', detail: formatDisplayDate(today) },
                  { id: 'custom', title: 'Custom date', detail: startChoice === 'custom' && customStart ? formatDisplayDate(customStart) : 'An earlier or later day' }
                ]}
                onChange={setStartChoice}
                error={startChoice === 'today' ? errors.startDate : undefined}
              />
              {startChoice === 'custom' && (
                <DateField
                  label="Start on"
                  value={customStart}
                  min={`${year}-01-01`}
                  max={firstCheckIn || `${year + 1}-12-31`}
                  onChange={setCustomStart}
                  error={errors.startDate}
                  isClearable={false}
                  isInline
                />
              )}
            </>
          )}
          <Choice
            label="Frequency"
            value={frequency}
            options={[
              { id: 'daily', title: 'Every day', detail: 'Monday to Sunday' },
              { id: 'custom', title: 'Custom days', detail: weekdays.length > 0 && !isEveryDay(weekdays) ? describeWeekdays(weekdays) : 'Only some weekdays' }
            ]}
            onChange={setFrequency}
            error={frequency === 'daily' ? errors.weekdays : undefined}
          />
          {frequency === 'custom' && (
            <div className="habit-weekdays">
              <div className="habit-weekdays__days" role="group" aria-label="Weekdays">
                {WEEKDAYS.map((label, index) => (
                  <button
                    key={label}
                    type="button"
                    className={`habit-weekdays__day ${weekdays.includes(index + 1) ? 'habit-weekdays__day--on' : ''}`}
                    aria-pressed={weekdays.includes(index + 1)}
                    aria-label={label}
                    onClick={() => toggleDay(index + 1)}
                  >
                    {label.slice(0, 3)}
                  </button>
                ))}
              </div>
              {errors.weekdays && (
                <span className="form-error" role="alert">
                  {errors.weekdays}
                </span>
              )}
            </div>
          )}
          {isTypeFixed && <p className="form-hint">Changed days count from today on. Days already recorded keep their result.</p>}
        </>
      )}
    </FormModal>
  );
}
