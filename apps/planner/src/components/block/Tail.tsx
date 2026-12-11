// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import { carryCount, repeatLabel } from '../../week';
import { PointTag } from '../outline/PointFields';
import type { Item } from './item';
import { useRoutine } from './page';

/** Renders what comes after a block's text: carried and repeat markers, and the × delete button. */
export function Tail({ item }: { item: Item }) {
  const { block, loc, parentId, readOnly } = item;
  const routine = useRoutine(block);
  const repeats = routine ? `Repeats ${repeatLabel(routine)}` : 'Repeats every weekday';
  const weeks = carryCount(block);
  const carriedTitle =
    weeks > 1 ? `Carried over ${weeks} weeks running` : 'Carried over from last week';
  return (
    <>
      {block.tag !== undefined && <PointTag tag={block.tag} />}
      {block.carried && (
        <span className="carried" title={carriedTitle} aria-label={carriedTitle}>
          <span aria-hidden="true">↺</span>
          {weeks > 1 && <span className="carried-n">{weeks}</span>}
        </span>
      )}
      {block.routineId && (
        <span className="repeat" title={repeats} aria-label={repeats}>
          <svg
            width="12"
            height="12"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M13 8a5 5 0 0 1-8.6 3.5M3 8a5 5 0 0 1 8.6-3.5" />
            <path d="M11.5 1.8v2.9h-2.9M4.5 14.2v-2.9h2.9" />
          </svg>
        </span>
      )}
      {!readOnly && (
        <button
          className="remove"
          aria-label="Delete"
          onClick={() => loc && useStore.getState().deleteBlock(loc, block.id, parentId)}
        >
          ×
        </button>
      )}
    </>
  );
}
