import { useState, type KeyboardEvent } from 'react';
import { reply } from './state';

/** A field for the person's reply. Enter sends it; Shift+Enter starts a new line. */
export function ReplyField({ discussion }: { discussion: string }) {
  const [text, setText] = useState('');
  const send = () => {
    if (text.trim() === '') return;
    void reply(discussion, text.trim());
    setText('');
  };
  const handleKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    event.preventDefault();
    send();
  };
  return (
    <textarea
      className="text-field discussion-reply"
      aria-label="Reply"
      placeholder="Reply"
      rows={1}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={handleKey}
    />
  );
}
