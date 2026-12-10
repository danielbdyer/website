import { drawPacket, type KnownName } from '../../discussion/packet';
import type { Comment, Discussion, Schema } from '../../discussion/types';
import { PacketView } from './PacketView';
import { speakerName } from './state';

/** One comment in a discussion. A comment that carries suggestions is a packet, drawn as a card. */
export function CommentItem({
  discussion,
  comment,
  schema,
  known,
  now,
}: {
  discussion: Discussion;
  comment: Comment;
  schema: Schema | undefined;
  known: readonly KnownName[];
  now: string;
}) {
  return (
    <li className="discussion-comment">
      <span className="discussion-speaker">{speakerName(comment.by)}</span>
      {comment.suggestions.length === 0 ? (
        <p className="discussion-text">{comment.text}</p>
      ) : (
        <PacketView
          discussion={discussion}
          drawing={drawPacket(discussion.anchors, schema, comment, known)}
          now={now}
        />
      )}
    </li>
  );
}
