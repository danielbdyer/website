import { isWaiting } from '../../discussion/review';
import type { Discussion } from '../../discussion/types';
import { CommentItem } from './CommentItem';
import { ReplyField } from './ReplyField';

/** One discussion: the blocks it is about, its comments, and a reply field while it waits. */
export function DiscussionCard({ discussion, now }: { discussion: Discussion; now: string }) {
  const waiting = isWaiting(discussion, now);
  return (
    <article className={waiting ? 'discussion-card' : 'discussion-card answered'}>
      {discussion.anchors.map((anchor) => (
        <blockquote key={anchor.block} className="discussion-quote">
          {anchor.quote}
        </blockquote>
      ))}
      <ul className="discussion-comments">
        {discussion.comments.map((comment) => (
          <CommentItem key={comment.id} discussion={discussion} comment={comment} />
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
