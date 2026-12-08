// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { fileToDataUrl } from '../../images';
import type { Pasted } from '../../paste';
import { newBlock, useStore } from '../../store';
import type { Block, BlockType } from '../../types';
import { isListType } from './kinds';

/** A block ready for the store, from a parsed paste. */
export function toBlock(p: Pasted): Block {
  const b = newBlock(p.type, p.text);
  if (p.type === 'todo') b.done = !!p.done;
  if (p.src) b.src = p.src;
  if (p.rows) b.rows = p.rows;
  if (p.header) b.header = true;
  if (p.children?.length) b.children = p.children.map(toBlock);
  return b;
}

/** Plain paragraphs pasted into a list item take the list's kind, as they would in a document. */
export function adoptType(pasted: Pasted[], host: BlockType): Pasted[] {
  if (!isListType(host)) return pasted;
  return pasted.map((p) => (p.type === 'text' ? { ...p, type: host } : p));
}

/** Pictures still being prepared, by block id: the block is on the page already, with a shimmer where the picture will land. */
export const pendingImages = new Set<string>();

/** Prepare a picture for the block `id`; it lands in the block when ready, wherever the block is by then. */
export function startImage(file: File, id: string) {
  pendingImages.add(id);
  void fileToDataUrl(file)
    .then((src) => useStore.getState().setImage(id, src))
    .catch(() => null)
    .finally(() => {
      pendingImages.delete(id);
      // The block is on the page with nothing in it yet; a render shows the picture (or clears the shimmer).
      useStore.setState({});
    });
}

/** Image blocks for pictures pasted as files: they go in at once, and fill in as each is prepared. */
export function imageBlocks(files: File[]): Block[] {
  return files.map((f) => {
    const b = newBlock('image');
    startImage(f, b.id);
    return b;
  });
}
