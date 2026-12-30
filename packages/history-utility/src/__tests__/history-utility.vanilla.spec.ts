import { snapshot, subscribe } from 'valtio/vanilla';
import { describe, expect, it, vi } from 'vitest';

import { HistoryNode, proxyWithHistory } from '../';

const mapNumbers = (node: HistoryNode<{ count: number }>) =>
  node.snapshot.count;

describe('proxyWithHistory: vanilla', () => {
  describe('basic', () => {
    it('should provide basic history functionality', async () => {
      const state = proxyWithHistory({ count: 0 });
      await Promise.resolve();
      expect(state.value.count).toEqual(0);

      state.value.count += 1;
      await Promise.resolve();
      expect(state.value.count).toEqual(1);

      state.undo();
      await Promise.resolve();
      expect(state.value.count).toEqual(0);

      state.redo();
      await Promise.resolve();
      expect(state.value.count).toEqual(1);
    });

    it('should update snapshot history getters after the first change', async () => {
      const state = proxyWithHistory({ count: 0 });

      expect(snapshot(state).isUndoEnabled).toEqual(false);

      state.value.count += 1;
      await Promise.resolve();

      const stateSnapshot = snapshot(state);
      expect(stateSnapshot.history.index).toEqual(1);
      expect(stateSnapshot.history.nodes.length).toEqual(2);
      expect(stateSnapshot.isUndoEnabled).toEqual(true);
      expect(stateSnapshot.isRedoEnabled).toEqual(false);
    });

    it('should not change an earlier snapshot when history changes', async () => {
      const state = proxyWithHistory({ count: 0 });
      const stateSnapshot = snapshot(state);

      state.value.count += 1;
      await Promise.resolve();
      const secondSnapshot = snapshot(state);
      state.replace(0, { count: 5 });
      const thirdSnapshot = snapshot(state);
      state.remove(0);

      expect(secondSnapshot.history.nodes.map(mapNumbers)).toEqual([0, 1]);
      expect(thirdSnapshot.history.nodes.map(mapNumbers)).toEqual([5, 1]);
      expect(stateSnapshot.history.nodes.map(mapNumbers)).toEqual([0]);
      expect(stateSnapshot.currentIndex).toEqual(0);
      expect(stateSnapshot.isUndoEnabled).toEqual(false);
    });

    it('should provide basic sequential undo functionality', async () => {
      const state = proxyWithHistory({ count: 0 });
      await Promise.resolve();
      expect(state.value.count).toEqual(0);
      expect(state.canRedo()).toEqual(false);
      expect(state.canUndo()).toEqual(false);
      expect(state.isRedoEnabled).toEqual(false);
      expect(state.isUndoEnabled).toEqual(false);

      state.value.count += 1;
      await Promise.resolve();
      expect(state.value.count).toEqual(1);
      expect(state.canRedo()).toEqual(false);
      expect(state.canUndo()).toEqual(true);
      expect(state.isRedoEnabled).toEqual(false);
      expect(state.isUndoEnabled).toEqual(true);

      state.value.count += 1;
      await Promise.resolve();
      expect(state.value.count).toEqual(2);
      expect(state.canRedo()).toEqual(false);
      expect(state.canUndo()).toEqual(true);
      expect(state.isRedoEnabled).toEqual(false);
      expect(state.isUndoEnabled).toEqual(true);

      state.undo();
      await Promise.resolve();
      expect(state.value.count).toEqual(1);
      expect(state.canRedo()).toEqual(true);
      expect(state.canUndo()).toEqual(true);
      expect(state.isRedoEnabled).toEqual(true);
      expect(state.isUndoEnabled).toEqual(true);

      state.undo();
      await Promise.resolve();
      expect(state.value.count).toEqual(0);
      expect(state.canRedo()).toEqual(true);
      expect(state.canUndo()).toEqual(false);
      expect(state.isRedoEnabled).toEqual(true);
      expect(state.isUndoEnabled).toEqual(false);
    });

    it('should provide basic sequential redo functionality', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.undo();
      await Promise.resolve();
      state.undo();
      await Promise.resolve();
      state.undo();
      await Promise.resolve();

      expect(state.value.count).toEqual(0);
      expect(state.canRedo()).toEqual(true);
      expect(state.canUndo()).toEqual(false);
      expect(state.isRedoEnabled).toEqual(true);
      expect(state.isUndoEnabled).toEqual(false);

      state.redo();
      await Promise.resolve();
      expect(state.value.count).toEqual(1);
      expect(state.canRedo()).toEqual(true);
      expect(state.canUndo()).toEqual(true);
      expect(state.isRedoEnabled).toEqual(true);
      expect(state.isUndoEnabled).toEqual(true);

      state.redo();
      await Promise.resolve();
      expect(state.value.count).toEqual(2);
      expect(state.canRedo()).toEqual(true);
      expect(state.canUndo()).toEqual(true);
      expect(state.isRedoEnabled).toEqual(true);
      expect(state.isUndoEnabled).toEqual(true);

      state.redo();
      await Promise.resolve();
      expect(state.value.count).toEqual(3);
      expect(state.canRedo()).toEqual(false);
      expect(state.canUndo()).toEqual(true);
      expect(state.isRedoEnabled).toEqual(false);
      expect(state.isUndoEnabled).toEqual(true);
    });
  });

  describe('saving', () => {
    it('should save the changes made in the same tick as one node', async () => {
      const state = proxyWithHistory({ a: 0, b: 0 });

      state.value.a = 1;
      state.value.b = 1;
      await Promise.resolve();

      expect(state.history.nodes.map((node) => node.snapshot)).toEqual([
        { a: 0, b: 0 },
        { a: 1, b: 1 },
      ]);
    });

    it('should save an array method as one node', async () => {
      const state = proxyWithHistory([1, 2, 3, 4]);

      state.value.splice(0, 2);
      await Promise.resolve();

      expect(state.history.nodes.map((node) => node.snapshot)).toEqual([
        [1, 2, 3, 4],
        [3, 4],
      ]);
    });

    it('should save a change made in the same tick as an undo', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count = 1;
      await Promise.resolve();
      state.undo();
      state.value.count = 2;
      await Promise.resolve();

      expect(state.history.index).toEqual(1);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 2]);
    });

    it('should undo a change made in the same tick', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count = 1;
      state.undo();
      expect(state.value.count).toEqual(0);
      state.redo();
      expect(state.value.count).toEqual(1);

      state.value.count = 2;
      state.goTo(0);
      await Promise.resolve();
      expect(state.history.index).toEqual(0);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2]);
    });

    it('should save a primitive value that was restored in the same tick', async () => {
      const state = proxyWithHistory(0);

      state.value = 1;
      state.undo();
      state.value = 1;
      await Promise.resolve();
      expect(state.currentIndex).toEqual(1);

      state.replace(1, 0);
      state.value = 1;
      state.saveHistory();
      state.value = 0;
      await Promise.resolve();
      expect(state.history.nodes.map((node) => node.snapshot)).toEqual([
        0, 0, 1, 0,
      ]);
    });

    it('should save a change made before a redo instead of redoing', async () => {
      const state = proxyWithHistory({ count: 0 });
      state.value.count = 1;
      state.undo();

      state.value.count = 2;
      state.redo();
      await Promise.resolve();

      expect(state.value.count).toEqual(2);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 2]);
    });

    it('should not lose a change that a callback makes during an undo', async () => {
      const state = proxyWithHistory({ count: 0 });
      const unsubscribe = subscribe(state, () => {
        if (state.history.nodes.length > 1) {
          unsubscribe();
          state.value.count = 5;
        }
      });

      state.value.count = 1;
      state.undo();
      await Promise.resolve();

      expect(state.value.count).toEqual(5);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 5]);
    });

    it('should remove a change that a callback rejects', async () => {
      const state = proxyWithHistory({ count: 0 });
      state.value.count = 1;
      await Promise.resolve();

      subscribe(state, () => {
        if (state.value.count > 5) {
          if (state.shouldSaveHistory()) state.saveHistory();
          state.remove(state.currentIndex);
        }
      });
      state.value.count = 9;
      await Promise.resolve();

      expect(state.value.count).toEqual(1);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1]);
    });

    it.each(['state', 'state.value'])(
      'should undo only the change that a callback for %s rejects',
      async (target) => {
        const state = proxyWithHistory({ count: 0 });
        state.value.count = 1;
        await Promise.resolve();

        subscribe(target === 'state' ? state : state.value, () => {
          if (state.value.count > 5) state.undo();
        });
        state.value.count = 9;
        await Promise.resolve();

        expect(state.value.count).toEqual(1);
        expect(state.history.index).toEqual(1);
        expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 9]);
      }
    );

    it('should not save a skipped change when something else changes', async () => {
      const state = proxyWithHistory({ count: 0 });
      const { shouldSaveHistory } = state;

      state.shouldSaveHistory = () => false;
      state.value.count = 1;
      await Promise.resolve();
      state.shouldSaveHistory = shouldSaveHistory;
      await Promise.resolve();

      expect(state.history.nodes.map(mapNumbers)).toEqual([0]);
    });

    it('should not save a change again after saveHistory', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count = 1;
      expect(state.shouldSaveHistory()).toEqual(true);
      state.saveHistory();
      expect(state.shouldSaveHistory()).toEqual(false);
      await Promise.resolve();

      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1]);
    });

    it('should save only while subscribed', async () => {
      const state = proxyWithHistory({ count: 0 }, { skipSubscribe: true });

      state.value.count = 1;
      await Promise.resolve();
      expect(state.history.nodes.map(mapNumbers)).toEqual([0]);

      const unsubscribe = state.subscribe();
      state.value.count = 2;
      await Promise.resolve();
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 2]);

      state.value.count = 3;
      unsubscribe();
      state.value.count = 4;
      unsubscribe();
      await Promise.resolve();
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 2, 3]);

      state.subscribe();
      state.replace(0, { count: 1 });
      await Promise.resolve();
      expect(state.history.nodes.map(mapNumbers)).toEqual([1, 2, 3]);
    });

    it('should save a change once with two subscriptions', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count = 1;
      const unsubscribe = state.subscribe();
      await Promise.resolve();
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1]);

      unsubscribe();
      state.value.count = 2;
      await Promise.resolve();
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2]);
    });

    it('should notify once with the new value and history', async () => {
      const state = proxyWithHistory({ count: 0 });
      state.value.count = 1;
      await Promise.resolve();

      const callback = vi.fn();
      const unsubscribe = subscribe(state, () =>
        callback(state.value.count, state.currentIndex)
      );
      state.undo();
      state.redo();
      state.goTo(0);
      state.replace(0, { count: 5 });
      state.replace(1, { count: 6 });
      state.remove(0);
      unsubscribe();

      expect(callback.mock.calls).toEqual([
        [0, 0],
        [1, 1],
        [0, 0],
        [5, 0],
        [5, 0],
        [6, 0],
      ]);
    });
  });

  describe('edge cases', () => {
    it('should go back to a null value', async () => {
      const state = proxyWithHistory<{ count: number } | null>(null);

      state.value = { count: 1 };
      await Promise.resolve();
      state.undo();

      expect(state.value).toEqual(null);
    });

    it('should update history when property is deleted', async () => {
      const state = proxyWithHistory<
        Partial<{ prop0: number; prop1: number; prop2: number; prop3: number }>
      >({ prop0: 0, prop1: 1, prop2: 2, prop3: 3 });

      await Promise.resolve();
      expect(state.value.prop0).toEqual(0);
      expect(state.value.prop1).toEqual(1);
      expect(state.value.prop2).toEqual(2);
      expect(state.value.prop3).toEqual(3);
      expect(state.history.nodes.length).toEqual(1);

      delete state.value.prop0;

      await Promise.resolve();

      expect(state.value.prop0).toEqual(undefined);
      expect(state.value.prop1).toEqual(1);
      expect(state.value.prop2).toEqual(2);
      expect(state.value.prop3).toEqual(3);
      expect(state.history.nodes.length).toEqual(2);
    });

    it('should update history when property is set to undefined', async () => {
      const state = proxyWithHistory<
        Partial<{ prop0: number; prop1: number; prop2: number; prop3: number }>
      >({ prop0: 0, prop1: 1, prop2: 2, prop3: 3 });

      await Promise.resolve();
      expect(state.value.prop0).toEqual(0);
      expect(state.value.prop1).toEqual(1);
      expect(state.value.prop2).toEqual(2);
      expect(state.value.prop3).toEqual(3);
      expect(state.history.nodes.length).toEqual(1);

      state.value.prop0 = undefined;

      await Promise.resolve();

      expect(state.value.prop0).toEqual(undefined);
      expect(state.value.prop1).toEqual(1);
      expect(state.value.prop2).toEqual(2);
      expect(state.value.prop3).toEqual(3);
      expect(state.history.nodes.length).toEqual(2);
    });
  });

  describe('remove', () => {
    it('should remove no items in history when only one item', async () => {
      const state = proxyWithHistory({ count: 0 });

      expect(state.value.count).toEqual(0);
      expect(state.history.nodes.length).toEqual(1);
      expect(state.history.index).toEqual(0);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0]);

      state.remove(0);
      await Promise.resolve();

      expect(state.value.count).toEqual(0);
      expect(state.history.nodes.length).toEqual(1);
      expect(state.history.index).toEqual(0);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0]);
    });

    it('should remove no items in history when incorrect index provided', async () => {
      const state = proxyWithHistory({ count: 0 });

      expect(state.value.count).toEqual(0);
      expect(state.history.nodes.length).toEqual(1);
      expect(state.history.index).toEqual(0);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0]);

      state.remove(200);
      await Promise.resolve();

      expect(state.value.count).toEqual(0);
      expect(state.history.nodes.length).toEqual(1);
      expect(state.history.index).toEqual(0);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0]);
    });

    it('should remove item in history less than current index', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();

      expect(state.value.count).toEqual(5);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(5);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.remove(1);
      await Promise.resolve();

      expect(state.value.count).toEqual(5);
      expect(state.history.nodes.length).toEqual(5);
      expect(state.history.index).toEqual(4);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 2, 3, 4, 5]);
    });

    it('should remove item in history greater than current index', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.undo();
      await Promise.resolve();
      state.undo();
      await Promise.resolve();
      state.undo();
      await Promise.resolve();

      expect(state.value.count).toEqual(2);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(2);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.remove(4);
      await Promise.resolve();

      expect(state.value.count).toEqual(2);
      expect(state.history.nodes.length).toEqual(5);
      expect(state.history.index).toEqual(2);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 5]);
    });

    it('should remove the current item in history when not the last index', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.undo();
      await Promise.resolve();
      state.undo();
      await Promise.resolve();
      state.undo();
      await Promise.resolve();

      expect(state.value.count).toEqual(2);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(2);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.remove(2);
      await Promise.resolve();

      expect(state.value.count).toEqual(3);
      expect(state.history.nodes.length).toEqual(5);
      expect(state.history.index).toEqual(2);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 3, 4, 5]);
    });

    it('should remove the current item in history when it is the last index', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();

      expect(state.value.count).toEqual(5);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(5);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.remove(5);
      await Promise.resolve();

      expect(state.value.count).toEqual(4);
      expect(state.history.nodes.length).toEqual(5);
      expect(state.history.index).toEqual(4);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4]);
    });
  });

  describe('replace', () => {
    it('should replace no items in history when invalid index is provided', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();

      expect(state.value.count).toEqual(5);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(5);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.replace(100, { count: 100 });
      await Promise.resolve();

      expect(state.value.count).toEqual(5);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(5);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it('should replace current index as last index in history without increasing history length', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();

      expect(state.value.count).toEqual(5);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(5);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.replace(5, { count: 100 });
      await Promise.resolve();

      expect(state.value.count).toEqual(100);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(5);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 100]);
    });

    it('should replace current index when not last index in history without increasing history', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.undo();
      await Promise.resolve();
      state.undo();
      await Promise.resolve();
      state.undo();
      await Promise.resolve();

      expect(state.value.count).toEqual(2);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(2);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.replace(2, { count: 100 });
      await Promise.resolve();

      expect(state.value.count).toEqual(100);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(2);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 100, 3, 4, 5]);
    });

    it('should replace item in history without increasing history', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.undo();
      await Promise.resolve();
      state.undo();
      await Promise.resolve();
      state.undo();
      await Promise.resolve();

      expect(state.value.count).toEqual(2);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(2);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.replace(3, { count: 100 });
      await Promise.resolve();
      state.replace(4, { count: 200 });
      await Promise.resolve();

      expect(state.value.count).toEqual(2);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(2);
      expect(state.history.nodes.map(mapNumbers)).toEqual([
        0, 1, 2, 100, 200, 5,
      ]);
    });

    it('should not mutate historical snapshot when active state is modified after replace', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();

      expect(state.value.count).toEqual(2);
      expect(state.history.nodes.length).toEqual(3);
      expect(state.history.index).toEqual(2);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2]);

      state.replace(2, { count: 50 });
      await Promise.resolve();

      expect(state.value.count).toEqual(50);
      expect(state.history.nodes[2]?.snapshot.count).toEqual(50);

      state.value.count = 999;
      await Promise.resolve();

      expect(state.value.count).toEqual(999);
      expect(state.history.nodes[2]?.snapshot.count).toEqual(50);
    });
  });

  describe('goTo', () => {
    it('should be noop when invalid index is provided', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();

      expect(state.value.count).toEqual(5);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(5);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.goTo(100);
      await Promise.resolve();

      expect(state.value.count).toEqual(5);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(5);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it('should set specified index when index is valid', async () => {
      const state = proxyWithHistory({ count: 0 });

      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();
      state.value.count += 1;
      await Promise.resolve();

      expect(state.value.count).toEqual(5);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.index).toEqual(5);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.goTo(1);
      await Promise.resolve();

      expect(state.value.count).toEqual(1);
      expect(state.history.index).toEqual(1);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.goTo(2);
      await Promise.resolve();

      expect(state.value.count).toEqual(2);
      expect(state.history.index).toEqual(2);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);

      state.goTo(4);
      await Promise.resolve();

      expect(state.value.count).toEqual(4);
      expect(state.history.index).toEqual(4);
      expect(state.history.nodes.length).toEqual(6);
      expect(state.history.nodes.map(mapNumbers)).toEqual([0, 1, 2, 3, 4, 5]);
    });
  });
});
