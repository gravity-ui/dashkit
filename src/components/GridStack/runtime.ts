import {GridStack, Utils as NativeUtils} from 'gridstack';

// GridStack publishes its runtime version but omits the field from its declarations.
export const GRIDSTACK_VERSION = (GridStack as typeof GridStack & {GDRev: string}).GDRev;
export const Utils = NativeUtils as typeof NativeUtils & {
    getVisibleViewport(): {top: number; bottom: number};
};
export {DDManager, GridStack, GridStackEngine} from 'gridstack';
export type {
    DDElementHost,
    GridStackNode,
    GridStackMoveOpts,
    GridStackPosition,
    GridStackOptions,
    GridItemHTMLElement,
} from 'gridstack';
