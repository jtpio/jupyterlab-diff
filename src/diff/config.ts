import type { DiffConfig } from '@codemirror/merge';

/**
 * The layout of a diff: the two versions side by side, or one column.
 */
export type DiffLayout = 'split' | 'unified';

/**
 * The diff configuration of the source diffs. With the default scan limit
 * of @codemirror/merge, a long text with many edits gives one large chunk.
 */
export const DIFF_CONFIG: DiffConfig = { scanLimit: 10000, timeout: 1000 };

/**
 * Two sources with more characters than this in total show no diff. The
 * diff of a large source makes the page slow.
 */
export const MAX_SOURCE_DIFF_LENGTH = 500000;
