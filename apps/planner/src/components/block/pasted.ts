// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { fileToDataUrl } from '../../images';
import type { PastedBlock } from '../../paste';
import { newBlock, useStore } from '../../store';
import type { Block, BlockType } from '../../types';
import { isListType } from './kinds';

/** Converts a parsed paste item into a block for the store. */
export function toBlock(p: PastedBlock): Block {
  const b = newBlock(p.type, p.text);
  if (p.type === 'todo') b.done = !!p.done;
  if (p.src) b.src = p.src;
  if (p.rows) b.rows = p.rows;
  if (p.header) b.header = true;
  if (p.children?.length) b.children = p.children.map(toBlock);
  return b;
}

/** Plain paragraphs pasted into a list item take the list item's type, as in a document editor. */
export function adoptType(pasted: PastedBlock[], host: BlockType): PastedBlock[] {
  if (!isListType(host)) return pasted;
  return pasted.map((p) => (p.type === 'text' ? { ...p, type: host } : p));
}

/** Ids of image blocks whose image is still being read. The block shows a shimmer until it is ready. */
export const pendingImages = new Set<string>();

/** Reads the image file for block `id` and sets it on the block when ready, wherever the block is then. */
export function startImage(file: File, id: string) {
  pendingImages.add(id);
  void fileToDataUrl(file)
    .then((src) => useStore.getState().setImage(id, src))
    .catch(() => null)
    .finally(() => {
      pendingImages.delete(id);
      // Trigger a render so the block shows the image, or drops the shimmer if reading failed.
      useStore.setState({});
    });
}

/** Creates image blocks for pasted image files; each shows its image once the file is read. */
export function imageBlocks(files: File[]): Block[] {
  return files.map((f) => {
    const b = newBlock('image');
    startImage(f, b.id);
    return b;
  });
}
