import { proposedSchema } from '../../discussion/fold';
import type { DiscussionState } from '../../discussion/types';
import { chooseSchema } from './state';

/** The newest schema an agent defined since the one in use, with a button to use it. */
export function ProposedSchema({ state }: { state: DiscussionState }) {
  const schema = proposedSchema(state);
  if (schema === undefined) return null;
  return (
    <section className="discussion-card schema-card" aria-label={`Schema ${schema.id}`}>
      <h3 className="discussion-heading">
        Schema {schema.id}
        {schema.parent === null ? '' : `, from ${schema.parent}`}
      </h3>
      <p className="discussion-text">{schema.note}</p>
      <p className="discussion-tags">Tags: {schema.tags.map(({ name }) => name).join(', ')}</p>
      <button
        type="button"
        className="primary-btn small"
        onClick={() => void chooseSchema(schema.id)}
      >
        Use this schema
      </button>
    </section>
  );
}
