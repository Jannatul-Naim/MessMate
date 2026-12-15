import { useSearchParams } from 'react-router';
import { addMonths, monthLabel } from '../lib/format';
import { Icon } from './Icon';

/** The selected month lives in the URL (?m=2026-12) so it survives reloads and is shareable. */
export function useMonth(currentMonth: string): [string, (m: string) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('m');
  const month = raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : currentMonth;
  const setMonth = (m: string) =>
    setParams(
      (p) => {
        if (m === currentMonth) p.delete('m');
        else p.set('m', m);
        return p;
      },
      { replace: true },
    );
  return [month, setMonth];
}

export function MonthPicker({
  month,
  onChange,
  min,
  max,
}: {
  month: string;
  onChange: (m: string) => void;
  min?: string;
  max?: string;
}) {
  return (
    <div className="month-picker">
      <button
        type="button"
        className="icon-btn"
        aria-label="Previous month"
        disabled={!!min && month <= min}
        onClick={() => onChange(addMonths(month, -1))}
      >
        <Icon name="left" />
      </button>
      <span className="month-label">{monthLabel(month)}</span>
      <button
        type="button"
        className="icon-btn"
        aria-label="Next month"
        disabled={!!max && month >= max}
        onClick={() => onChange(addMonths(month, 1))}
      >
        <Icon name="right" />
      </button>
    </div>
  );
}
