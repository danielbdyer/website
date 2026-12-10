import type { KeyboardEvent, MouseEvent } from 'react';
import { isWaiting } from '../../discussion/review';
import type { Discussion, DiscussionState } from '../../discussion/types';
import { Modal } from '../Modal';
import {
  decisionFromClick,
  decisionFromKey,
  focusNextSuggestion,
  type DecisionTarget,
} from './decisions';
import { DiscussionCard } from './DiscussionCard';
import { ProposedSchema } from './ProposedSchema';
import { decide, useDiscussions, usePanel } from './state';
import './discussion.css';

const discussionsOf = (state: DiscussionState, ids: readonly string[]): readonly Discussion[] =>
  ids.flatMap((id) => state.discussions[id] ?? []);

const makeDecision = (target: DecisionTarget | undefined): boolean => {
  if (target === undefined) return false;
  void decide(target.discussion, target.suggestion, target.kind);
  focusNextSuggestion(target.row);
  return true;
};

const handleClick = (event: MouseEvent<HTMLDivElement>) => {
  makeDecision(decisionFromClick(event.target as Element));
};

const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
  if (makeDecision(decisionFromKey(event.target as Element, event.key))) event.preventDefault();
};

/** The review panel: the discussions waiting on the person when it opened, at most three, and the
 *  newest proposed schema. It shows no count of what else is waiting. */
export function DiscussionPanel() {
  const ids = usePanel((panel) => panel.ids);
  const now = usePanel((panel) => panel.openTime);
  const close = usePanel((panel) => panel.close);
  const state = useDiscussions();
  if (ids === null) return null;
  const discussions = discussionsOf(state, ids);
  const allAnswered = discussions.every((discussion) => !isWaiting(discussion, now));
  return (
    <Modal label="Discussions" onClose={close} press="mousedown">
      {/* Clicks and keys on the suggestions are handled here, by their data attributes. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- delegation: each suggestion's own buttons are the controls */}
      <div className="modal discussion-panel" onClick={handleClick} onKeyDown={handleKey}>
        <h2>Discussions</h2>
        {discussions.map((discussion) => (
          <DiscussionCard key={discussion.id} discussion={discussion} now={now} />
        ))}
        <ProposedSchema state={state} />
        {allAnswered && <p className="discussion-done">That’s all for now.</p>}
        <div className="modal-actions">
          <button type="button" className="ghost-btn" onClick={close}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
