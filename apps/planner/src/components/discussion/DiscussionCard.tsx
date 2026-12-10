import type { KnownName } from '../../discussion/packet';
import { isWaiting } from '../../discussion/review';
import type { Discussion, Schema } from '../../discussion/types';
import { CommentItem } from './CommentItem';
import { ReplyField } from './ReplyField';

/** One discussion: the blocks it is about, its comments, and a reply field while it waits. A
 *  discussion opened with a packet shows its blocks in the packet, marked. */
export function DiscussionCard({
  discussion,
  schema,
  known,
  now,
}: {
  discussion: Discussion;
  schema: Schema | undefined;
  known: readonly KnownName[];
  now: string;
}) {
  const waiting = isWaiting(discussion, now);
  const openedWithPacket = (discussion.comments[0]?.suggestions.length ?? 0) > 0;
  return (
    <article className={waiting ? 'discussion-card' : 'discussion-card answered'}>
      {!openedWithPacket &&
        discussion.anchors.map((anchor) => (
          <blockquote key={anchor.block} className="discussion-quote">
            {anchor.quote}
          </blockquote>
        ))}
      <ul className="discussion-comments">
        {discussion.comments.map((comment) => (
          <CommentItem
            key={comment.id}
            discussion={discussion}
            comment={comment}
            schema={schema}
            known={known}
            now={now}
          />
        ))}
      </ul>
      {waiting ? (
        <ReplyField discussion={discussion.id} />
      ) : (
        <p className="discussion-answered">Answered.</p>
      )}
    </article>
  );
}
