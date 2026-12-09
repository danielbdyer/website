// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { createContext } from 'react';

/**
 * True inside a page shown as a document (a doc or list page): new blocks are text, Enter on an empty
 * list item leaves the list, and Backspace at the start of a block merges it into the one above.
 */
export const DocContext = createContext(false);
