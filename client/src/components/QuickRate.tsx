import { useState } from 'react';
import { useAuth } from '../store/auth';
import { useNow } from '../lib/geo';
import { Button, StarInput } from './ui';

export interface Rated {
  stars: number;
  text?: string;
  at?: number;
}

/** One tap on a star saves the rating. It can be corrected, or given a few words, for a few minutes. */
export function QuickRate({ question, placeholder, rated, onRate, busy }: { question: string; placeholder: string; rated?: Rated | null; onRate: (stars: number, text: string) => void; busy?: boolean }) {
  const editMinutes = useAuth((s) => s.meta?.rules.undoMinutes ?? 10);
  const now = useNow(30000);
  const [text, setText] = useState('');

  if (rated && now - (rated.at ?? 0) > editMinutes * 60000) {
    return (
      <p className="text-sm text-slate-600">
        You gave {rated.stars}★{rated.text ? `: “${rated.text}”` : ''}
      </p>
    );
  }
  return (
    <div>
      <div className="text-sm font-semibold">{rated ? `Saved ${rated.stars}★. Tap another star to change it.` : question}</div>
      <div className="mt-1">
        <StarInput value={rated?.stars ?? 0} onChange={(stars) => !busy && onRate(stars, rated?.text || '')} />
      </div>
      {rated && !rated.text && (
        <form
          className="mt-2 flex max-w-md gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) onRate(rated.stars, text.trim());
          }}
        >
          <input className="field !py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} maxLength={300} aria-label="Add a few words (optional)" />
          <Button size="md" variant="outline" type="submit" disabled={!text.trim()} loading={busy}>
            Add
          </Button>
        </form>
      )}
    </div>
  );
}
