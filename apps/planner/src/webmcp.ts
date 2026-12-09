// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { redoLastTool, recordForUndo, undoLastTool } from './webmcp/history';
import { addColumnTool, setCardFieldTool } from './webmcp/tools/boards';
import { mineIdeasTool, planCampaignTool } from './webmcp/tools/campaigns';
import { closeDayTool } from './webmcp/tools/closeDay';
import {
  getGoalsTool,
  goalBalanceTool,
  goalContextTool,
  planGoalTool,
  setGoalTool,
} from './webmcp/tools/goals';
import {
  addItemsTool,
  completeItemTool,
  deleteItemTool,
  editItemTool,
  getItemsTool,
  moveItemTool,
} from './webmcp/tools/items';
import { kickoffTool } from './webmcp/tools/kickoff';
import { prepMeetingsTool } from './webmcp/tools/meetings';
import {
  addJournalEntryTool,
  createPageTool,
  deletePageTool,
  openViewTool,
} from './webmcp/tools/pages';
import {
  addTaskTool,
  createWorkbackTool,
  deleteTaskTool,
  editTaskTool,
  planForwardTool,
} from './webmcp/tools/plans';
import { addPostTool, confirmPostsTool, editPostTool, setTargetTool } from './webmcp/tools/posts';
import {
  finishReviewTool,
  getReviewTool,
  getStaleTool,
  startNextWeekTool,
} from './webmcp/tools/review';
import {
  addRoutineTool,
  editRoutineTool,
  getRoutinesTool,
  removeRoutineTool,
} from './webmcp/tools/routines';
import { searchTool } from './webmcp/tools/search';
import {
  getSettingsTool,
  openSettingsTool,
  setAppearanceTool,
  setPreferencesTool,
} from './webmcp/tools/settings';
import type { ToolSpec } from './webmcp/spec';

/**
 * WebMCP tools: the planner's actions exposed to browser agents through document.modelContext.
 * A progressive enhancement — nothing here changes how the app works without it.
 *
 * These are the definitions; `WebMcpTools` registers each one with the `use-webmcp-tool` hook,
 * which handles the browser lifecycle and turns thrown errors into `isError` results.
 *
 * Items are addressed by their text (or the short id that get_items shows), places by the day
 * name or page name a person would use, so an agent can pass what the user said straight through.
 *
 * Each tool lives with its family under ./webmcp/tools, and what they share under ./webmcp. This
 * entry keeps the names the app imports from here, and the order the tools are offered in.
 */

export { clipOutput } from './webmcp/words';
export { isToolError, toolError, type Args, type ToolSpec } from './webmcp/spec';

const RAW_SPECS: ToolSpec[] = [
  getItemsTool,
  addItemsTool,
  completeItemTool,
  editItemTool,
  moveItemTool,
  deleteItemTool,
  addTaskTool,
  getGoalsTool,
  setGoalTool,
  goalBalanceTool,
  goalContextTool,
  planGoalTool,
  getStaleTool,
  getRoutinesTool,
  addRoutineTool,
  editRoutineTool,
  removeRoutineTool,
  prepMeetingsTool,
  searchTool,
  closeDayTool,
  undoLastTool,
  redoLastTool,
  setAppearanceTool,
  getSettingsTool,
  setPreferencesTool,
  openSettingsTool,
  openViewTool,
  setCardFieldTool,
  addColumnTool,
  addJournalEntryTool,
  editTaskTool,
  deleteTaskTool,
  createWorkbackTool,
  planForwardTool,
  addPostTool,
  editPostTool,
  confirmPostsTool,
  setTargetTool,
  mineIdeasTool,
  planCampaignTool,
  kickoffTool,
  createPageTool,
  deletePageTool,
  getReviewTool,
  finishReviewTool,
  startNextWeekTool,
];

/** Every tool, with changes to the document remembered so undo_last can take a whole call back. */
export const TOOL_SPECS: ToolSpec[] = RAW_SPECS.map(recordForUndo);
