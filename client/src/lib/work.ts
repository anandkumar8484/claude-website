import type { Gender, Job } from './types';

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** "Serve food and water, refill the buffet, clear plates" */
export const taskLine = (tasks: string[]) => tasks.map((t, i) => (i ? lowerFirst(t) : t)).join(', ');

/** What the work is, in one line: the business's own list, or else its description */
export const workLine = (job: Pick<Job, 'tasks' | 'description'>) => (job.tasks?.length ? taskLine(job.tasks) : job.description);

export const GENDERS: [Gender, string][] = [
  ['male', 'Man'],
  ['female', 'Woman'],
  ['other', 'Other'],
];

/** "Women only", or "3 men and 2 women". Null when anyone can come. */
export function crewText(split: Job['split']) {
  if (!split) return null;
  if (!split.female) return 'Men only';
  if (!split.male) return 'Women only';
  return `${split.male} ${split.male > 1 ? 'men' : 'man'} and ${split.female} ${split.female > 1 ? 'women' : 'woman'}`;
}

/** Who the shift is for, said every time: "Men or women", "Women only", "3 men and 2 women" */
export const whoText = (split: Job['split']) => crewText(split) ?? 'Men or women';

/** "Rahul", "Rahul and Sunita", "Rahul, Sunita and Aman" */
export const listNames = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');
