import type { KeyboardEvent, MouseEvent } from 'react';
import { findSchema } from '../../discussion/fold';
import { goalNames, knownNames } from '../../discussion/packet';
import { isWaiting } from '../../discussion/review';
import type { Discussion, DiscussionState } from '../../discussion/types';
import { useStore } from '../../store';
import { Modal } from '../Modal';
import {
  answerFromClick,
  answerFromKey,
  checkboxFromKey,
  focusNextPacket,
  type PacketAnswer,
} from './decisions';
import { DiscussionCard } from './DiscussionCard';
import { ProposedSchema } from './ProposedSchema';
import { decide, useDiscussions, usePanel } from './state';
import './discussion.css';

const discussionsOf = (state: DiscussionState, ids: readonly string[]): readonly Discussion[] =>
  ids.flatMap((id) => state.discussions[id] ?? []);

/** Makes each decision of an answer, then moves focus to the next packet. */
const answerPacket = ({ packet, decisions }: PacketAnswer): void => {
  decisions.forEach((one) => void decide(one.discussion, one.suggestion, one.kind));
  focusNextPacket(packet);
};

const handleClick = (event: MouseEvent<HTMLDivElement>) => {
  const answer = answerFromClick(event.target as Element);
  if (answer !== undefined) answerPacket(answer);
};

/** Shift-a takes the packet holding focus and l puts it off. A number key ticks or unticks that
 *  part, as a click on its checkbox would. */
const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
  const target = event.target as Element;
  const answer = answerFromKey(target, event.key);
  const checkbox = checkboxFromKey(target, event.key);
  if (answer === undefined && checkbox === undefined) return;
  event.preventDefault();
  if (answer !== undefined) answerPacket(answer);
  checkbox?.click();
};

/** The review panel: the discussions waiting on the person when it opened, at most three, and the
 *  newest proposed schema. It shows no count of what else is waiting. */
export function DiscussionPanel() {
  const ids = usePanel((panel) => panel.ids);
  const now = usePanel((panel) => panel.openTime);
  const close = usePanel((panel) => panel.close);
  const state = useDiscussions();
  const document = useStore((store) => store.data);
  if (ids === null) return null;
  const discussions = discussionsOf(state, ids);
  const known = knownNames(state, goalNames(document));
  const allAnswered = discussions.every((discussion) => !isWaiting(discussion, now));
  return (
    <Modal label="Discussions" onClose={close} press="mousedown">
      {/* Clicks and keys on the packets are handled here, by their data attributes. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- delegation: each packet's own buttons and checkboxes are the controls */}
      <div className="modal discussion-panel" onClick={handleClick} onKeyDown={handleKey}>
        <h2>Discussions</h2>
        {discussions.map((discussion) => (
          <DiscussionCard
            key={discussion.id}
            discussion={discussion}
            schema={findSchema(state, discussion.schema)}
            known={known}
            now={now}
          />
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
