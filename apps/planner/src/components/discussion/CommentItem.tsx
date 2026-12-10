import { latestDecision } from '../../discussion/fold';
import type { Comment, Discussion } from '../../discussion/types';
import { speakerName } from './state';
import { SuggestionRow } from './SuggestionRow';

/** One comment in a discussion, with its suggestions. */
export function CommentItem({ discussion, comment }: { discussion: Discussion; comment: Comment }) {
  return (
    <li className="discussion-comment">
      <span className="discussion-speaker">{speakerName(comment.by)}</span>
      {comment.text.trim() !== '' && <p className="discussion-text">{comment.text}</p>}
      {comment.suggestions.length > 0 && (
        <ul className="suggestion-list">
          {comment.suggestions.map((suggestion) => (
            <SuggestionRow
              key={suggestion.id}
              discussion={discussion.id}
              suggestion={suggestion}
              decision={latestDecision(discussion, suggestion.id)?.kind}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
