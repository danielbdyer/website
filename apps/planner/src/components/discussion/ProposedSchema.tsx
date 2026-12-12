import { proposedSchema, schemaInUse, withdrawRefusal } from '../../discussion/fold';
import { describeChange } from '../../discussion/growth';
import type { DiscussionState } from '../../discussion/types';
import { AUTHOR } from '../../log/events';
import { chooseSchema, withdrawSchema } from './state';

/** The newest schema an agent defined since the one in use: what it adds and leaves out, with a
 *  button to use it and one to set it aside. */
export function ProposedSchema({ state }: { state: DiscussionState }) {
  const schema = proposedSchema(state);
  if (schema === undefined) return null;
  const canSetAside = withdrawRefusal(state, schema.id, AUTHOR) === undefined;
  return (
    <section className="discussion-card schema-card" aria-label={`Schema ${schema.id}`}>
      <h3 className="discussion-heading">
        Schema {schema.id}
        {schema.parent === null ? '' : `, from ${schema.parent}`}
      </h3>
      <p className="discussion-text">{schema.note}</p>
      {describeChange(schemaInUse(state), schema).map((line) => (
        <p key={line} className="discussion-tags">
          {line}
        </p>
      ))}
      <div className="schema-actions">
        <button
          type="button"
          className="primary-btn small"
          onClick={() => void chooseSchema(schema.id)}
        >
          Use this schema
        </button>
        {canSetAside && (
          <button
            type="button"
            className="ghost-btn subtle"
            onClick={() => void withdrawSchema(schema.id)}
          >
            Set aside
          </button>
        )}
      </div>
    </section>
  );
}
