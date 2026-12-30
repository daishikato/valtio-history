import type { Snapshot } from 'valtio/vanilla';
import { batch, proxy, ref, snapshot, subscribe } from 'valtio/vanilla';
import { deepClone } from 'valtio/vanilla/utils';

export type HistoryNode<T> = {
  /**
   * The snapshot being tracked
   */
  snapshot: Snapshot<T>;
  /**
   * The date when the node was created
   */
  createdAt: Date;
  /**
   * The date when the node was updated. Will be undefined if
   * the node was never updated.
   */
  updatedAt?: Date;
};

const EMPTY_WIP = Symbol('valtio-history-wip-empty');

export type History<T> = {
  /**
   * the snapshot of `value` when it was last saved or restored; used to detect
   * changes that are not in the history yet
   */
  wip: Snapshot<T> | typeof EMPTY_WIP;
  /**
   * the nodes of the history for each change
   */
  nodes: HistoryNode<T>[];
  /**
   * the history index of the current snapshot
   */
  index: number;
};

export type HistoryOptions = {
  /**
   * determines if the internal subscribe behaviour should be skipped.
   */
  skipSubscribe?: boolean;
};

const normalizeOptions = (
  options?: HistoryOptions | boolean
): HistoryOptions => {
  if (typeof options === 'boolean') {
    if (import.meta.env?.MODE !== 'production') {
      console.warn(`The second parameter of 'proxyWithHistory' as boolean is deprecated and support for boolean will be removed
      in the next major version. Please use the object syntax instead:
  
      { skipSubscribe: boolean }
      `);
    }
    return { skipSubscribe: options };
  }

  const defaultOptions = {
    skipSubscribe: false,
  };

  if (!options) return defaultOptions;

  return {
    ...defaultOptions,
    ...options,
  };
};

/**
 * This creates a new proxy with history support (ProxyHistoryObject).
 * It includes following main properties:<br>
 * - value: any value (does not have to be an object)<br>
 * - history: an object holding the history of snapshots and other metadata<br>
 *   - history.index: the history index of the current snapshot<br>
 *   - history.nodes: the nodes of the history for each change<br>
 *   - history.wip: the snapshot of `value` when it was last saved or restored<br>
 *
 * <br>
 * Notes: <br>
 * - Suspense/promise is not supported. <br>
 * - The changes made in the same tick are saved as one history node. <br>
 * - The state stays in memory until its history is unsubscribed. To release it,
 *   use the `skipSubscribe` option, and call the function that `subscribe()`
 *   returns when the state is no longer needed. <br>
 *
 * @param initialValue - any value to be tracked
 * @param options - use to configure the proxyWithHistory utility.
 * @returns  proxyObject
 *
 * @example
 * import { proxyWithHistory } from 'valtio-history'
 * const state = proxyWithHistory({
 *   count: 1,
 * })
 */
export function proxyWithHistory<V>(
  initialValue: V,
  options?: HistoryOptions | boolean
) {
  const utilOptions = normalizeOptions(options);
  // The last `value` that was saved, restored or skipped
  let seenValue: unknown;
  let subscriptionCount = 0;
  const proxyObject = proxy({
    /**
     * any value to be tracked (does not have to be an object)
     */
    value: initialValue,
    /**
     * an object holding the history of snapshots and other metadata <br>
     *   - history.index: the history index to the current snapshot <br>
     *   - history.nodes: the nodes of the history for each change <br>
     *   - history.wip: the snapshot of `value` when it was last saved or restored<br>
     */
    history: ref<History<V>>({
      wip: EMPTY_WIP,
      nodes: [],
      index: -1,
    }),
    /**
     * get the date when a node was entered into history.
     *
     * @deprecated @see {@link https://github.com/valtiojs/valtio-history/issues/10}
     * @returns date
     */
    getCurrentChangeDate: () => {
      const node = proxyObject.history.nodes[proxyObject.history.index];
      return node?.createdAt;
    },
    /**
     * get the date when the current node was entered into history.
     *
     * @type {Date}
     */
    get currentChangeDate() {
      const node = this.history.nodes[this.history.index];
      return node?.createdAt;
    },
    /**
     * the current history node index.
     *
     * @type {number}
     */
    get currentIndex() {
      return this.history.index;
    },
    /**the total number of the history nodes.
     *
     * @type {number}
     */
    get historyNodeCount() {
      return this.history.nodes.length;
    },
    /**
     * utility method to get a history node.
     * The snapshot within this node is already cloned and
     * will not affect the original value if updated.
     *
     * @param index
     * @returns historyNode
     */
    getNode: (index: number): HistoryNode<V> | undefined => {
      const node = proxyObject.history.nodes[index];
      return node
        ? { ...node, snapshot: proxyObject.clone(node.snapshot) as Snapshot<V> }
        : undefined;
    },
    /**
     * utility to clone a snapshot
     */
    clone: deepClone,
    /**
     * a function to go to a specific index in history.
     * While subscribed, a change that is not saved yet is saved first.
     */
    goTo: (index: number) => {
      saveThenMove(() => moveTo(proxyObject.history.nodes, index));
    },
    /**
     * a getter to return true if undo is available
     * @returns boolean
     */
    get isUndoEnabled() {
      return this.history.index > 0;
    },
    /**
     * a getter to return true if redo is available
     * @returns boolean
     */
    get isRedoEnabled() {
      return this.history.index < this.history.nodes.length - 1;
    },
    /**
     * a function to return true if undo is available
     *
     * @deprecated @see {@link https://github.com/valtiojs/valtio-history/issues/10}
     * @returns boolean
     */
    canUndo: () => proxyObject.history.index > 0,
    /**
     * a function to go back in history.
     * While subscribed, a change that is not saved yet is saved first.
     */
    undo: () => {
      saveThenMove(() => {
        if (proxyObject.canUndo()) {
          moveTo(proxyObject.history.nodes, proxyObject.history.index - 1);
        }
      });
    },
    /**
     * a function to return true if redo is available
     *
     * @deprecated @see {@link https://github.com/valtiojs/valtio-history/issues/10}
     * @returns boolean
     */
    canRedo: () =>
      proxyObject.history.index < proxyObject.history.nodes.length - 1,
    /**
     * a function to go forward in history.
     * While subscribed, a change that is not saved yet is saved first.
     */
    redo: () => {
      saveThenMove(() => {
        if (proxyObject.canRedo()) {
          moveTo(proxyObject.history.nodes, proxyObject.history.index + 1);
        }
      });
    },
    /**
     * a function to execute saving history when changes are made to `value`
     */
    saveHistory: () => {
      const { history } = proxyObject;
      const { value } = snapshot(proxyObject);
      const nodes = history.nodes.slice(0, history.index + 1);
      nodes.push({ createdAt: new Date(), snapshot: value });
      seenValue = value;
      proxyObject.history = ref<History<V>>({
        wip: value,
        nodes,
        index: history.index + 1,
      });
    },
    /**
     * a function that returns true when the history should be updated,
     * which is when `value` has changed since it was last saved or restored
     *
     * @returns boolean
     */
    shouldSaveHistory: (): boolean =>
      !Object.is(snapshot(proxyObject).value, proxyObject.history.wip),
    /**
     * a function to subscribe to changes made to `value`.
     * The changes made in the same tick are saved as one history node.
     *
     * @returns a function to unsubscribe, which saves a change that is not
     * saved yet
     */
    subscribe: () => {
      if (!subscriptionCount) seenValue = snapshot(proxyObject).value;
      ++subscriptionCount;
      let active = true;
      let scheduled = false;
      const unsubscribe = subscribe(proxyObject, () => {
        if (scheduled) return;
        scheduled = true;
        // Not `queueMicrotask`, since fake timers in tests can replace it
        Promise.resolve().then(() => {
          scheduled = false;
          if (subscriptionCount) saveUnseenChange();
        });
      });
      return () => {
        if (!active) return;
        active = false;
        --subscriptionCount;
        unsubscribe();
        saveUnseenChange();
      };
    },

    // history rewrite utilities

    /**
     * The remove method is only invoked when there are
     * more than one nodes and when a valid index is provided.
     * If the current index is removed,
     * An index greater than the current index will be preferred as the next
     * value, and a change that is not saved yet is dropped.
     *
     * @param index - index of the node to remove
     * @returns removedNode
     */
    remove: (index: number): HistoryNode<V> | undefined => {
      const { history } = proxyObject;
      const node = history.nodes[index];

      if (!node || history.nodes.length < 2) return;

      const nodes = [...history.nodes];
      nodes.splice(index, 1);

      if (history.index === index) {
        moveTo(nodes, Math.min(index, nodes.length - 1));
      } else {
        proxyObject.history = ref<History<V>>({
          ...history,
          nodes,
          index: history.index > index ? history.index - 1 : history.index,
        });
      }

      return node;
    },

    /**
     * utility to replace a value in history. The history
     * changes will not be affected, only the value to be replaced.
     * If a base value is needed to operate on,
     * the `getNode` utility can be used to retrieve
     * a cloned historyNode. If the current index is replaced, a change that
     * is not saved yet is dropped.
     *
     * <br> <br>
     * Notes: <br>
     * - No operations are done on the value provided to this utility. <br>
     * - This is an advanced method, please ensure the value provided
     *   is a snapshot of the same type of the value being tracked. <br>
     *
     * @param index - index to replace value for
     * @param value - the updated snapshot to be stored at the index
     */
    replace: (index: number, value: Snapshot<V>) => {
      const { history } = proxyObject;
      const node = history.nodes[index];

      if (!node) return;

      const nodes = [...history.nodes];
      nodes[index] = { ...node, snapshot: value, updatedAt: new Date() };

      if (history.index === index) {
        moveTo(nodes, index);
      } else {
        proxyObject.history = ref<History<V>>({ ...history, nodes });
      }
    },
  });

  const saveUnseenChange = () => {
    const { value } = snapshot(proxyObject);

    if (Object.is(value, seenValue)) return;

    seenValue = value;
    if (proxyObject.shouldSaveHistory()) proxyObject.saveHistory();
  };

  // Batched, so that no subscriber can write between the save and the move
  const saveThenMove = (move: () => void) => {
    batch(() => {
      if (subscriptionCount) saveUnseenChange();
      move();
    });
  };

  // `history` is replaced, not mutated, so that its changes are tracked
  const moveTo = (nodes: HistoryNode<V>[], index: number) => {
    const node = nodes[index];

    if (!node) return;

    batch(() => {
      proxyObject.value = proxyObject.clone(node.snapshot) as V;
      const { value } = snapshot(proxyObject);
      seenValue = value;
      proxyObject.history = ref<History<V>>({ wip: value, nodes, index });
    });
  };

  proxyObject.saveHistory();

  if (!utilOptions.skipSubscribe) {
    proxyObject.subscribe();
  }

  return proxyObject;
}
