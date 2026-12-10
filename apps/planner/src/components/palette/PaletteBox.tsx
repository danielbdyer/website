// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useRef, useState, type KeyboardEvent } from 'react';
import { isEnter } from '../../keys';
import { search } from '../../search';
import { useStore } from '../../store';
import { Modal } from '../Modal';
import { PaletteFoot } from './PaletteFoot';
import { PaletteInput } from './PaletteInput';
import { PaletteList } from './PaletteList';
import { noteQuery, recordChoice } from './record';
import { entriesOf, numberRows, rowId, stepRow } from './rows';
import { runEntry } from './run';
import { useSelectedRowInView } from './useSelectedRowInView';

const close = () => useStore.getState().setPalette(false);

/** The open palette. It mounts each time the palette opens, so each opening starts with nothing
 *  typed and the first row selected. */
export function PaletteBox() {
  const data = useStore((state) => state.data);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const pageNames = data.lists.map((page) => page.name);
  const groups = search([...entriesOf(data)], query, pageNames);
  const flat = groups.flatMap((group) => group.entries);
  useSelectedRowInView(list, index, flat);

  // Each keystroke moves the selection back to the best match.
  const type = (value: string) => {
    setQuery(value);
    setIndex(0);
    noteQuery(value);
  };
  const choose = (row: number) => {
    const entry = flat[row];
    if (!entry) return;
    recordChoice(entry, query, groups);
    runEntry(entry, query);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const by = event.key === 'ArrowDown' ? 1 : -1;
      if (flat.length > 0) setIndex((row) => stepRow(row, by, flat.length));
    } else if (isEnter(event)) {
      event.preventDefault();
      choose(index);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  const selected = flat[index];
  return (
    <Modal className="palette-overlay" label="Search" onClose={close} press="mousedown">
      <div className="palette">
        <PaletteInput
          query={query}
          activeId={selected ? rowId(selected) : undefined}
          onType={type}
          onKeyDown={onKeyDown}
        />
        <PaletteList
          ref={list}
          groups={numberRows(groups)}
          query={query}
          index={index}
          onPoint={setIndex}
          onChoose={choose}
        />
        <PaletteFoot />
      </div>
    </Modal>
  );
}
