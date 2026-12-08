// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { createContext } from 'react';

/**
 * True inside a page that reads as a document: new lines are paragraphs, Enter on an empty list
 * item leaves the list, Backspace at the start of a line joins it to the one above.
 */
export const DocContext = createContext(false);
