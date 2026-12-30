# valtio-history

valtio utility for creating a proxy state with history tracking

[![npm version](https://badge.fury.io/js/valtio-history.svg)](https://badge.fury.io/js/valtio-history)

https://valtio.pmnd.rs/docs/api/utils/proxyWithHistory

see detailed [api docs](https://github.com/valtiojs/valtio-history/blob/main/packages/history-utility/docs/modules.md) for more info.

---

## Installation

The version to install depends on your version of Valtio:

| Valtio | Install                                   |
| ------ | ----------------------------------------- |
| v3     | `npm install valtio valtio-history`       |
| v2     | `npm install valtio@2 valtio-history@1.1` |

If you move from 1.1, this also changes:

- `shouldSaveHistory` takes no arguments, because Valtio v3 has no ops. It compares `value` with the one that was last saved or restored.
- `state.history` is a new object after each change of the history, so read it from `state` each time.
- `clone` is the `deepClone` of Valtio v3, which takes an options object and returns a writable type.
- Valtio v3 calls `subscribe` callbacks before the change is saved. To `remove` or `replace` the current node in one, see [Saving changes](#saving-changes).
- An error thrown by a `subscribe` callback is also thrown from `undo`, `redo` and `goTo`, and from `remove` and `replace` of the current node, after they have finished.
- An own setter of an object in `value` is gone after an undo, because Valtio v3 leaves setters out of snapshots, so assigning to it throws. Use a function or a class instead.
- A `proxyMap` or `proxySet` in `value` can't be changed after an undo: the methods that write throw. Valtio 2.3 has the same limit.
- A state is no longer released on its own. See [Releasing the state](#releasing-the-state).

## Migrating from `valtio/utils`

```tsx
// replace the following line
// import { proxyWithHistory } from 'valtio/utils';

import { proxyWithHistory } from 'valtio-history';
import { useSnapshot } from 'valtio';

const state = proxyWithHistory({ count: 0 });
console.log(state.value); // ---> { count: 0 }
state.value.count += 1;
console.log(state.value); // ---> { count: 1 }
state.undo();
console.log(state.value); // ---> { count: 0 }
state.redo();
console.log(state.value); // ---> { count: 1 }

// React example
export default function App() {
  const {
    value,
    undo,
    redo,
    history,
    isUndoEnabled,
    isRedoEnabled,
    currentChangeDate,
    remove,
    replace,
} = useSnapshot(state);

  ...
}
```

### Notable changes

- the `history` object has changes
  - `history.snapshots` is renamed to `history.nodes`
  - a `HistoryNode` has the structure `{ snapshot: Snapshot<T>; createdAt: Date; updatedAt?: Date;  }`
- The second parameter of `proxyWithHistory` is now an object instead of a `boolean`. `{ skipSubscribe?: boolean }`

## Saving changes

The changes made in the same tick are saved together, as one history node. To save them as separate nodes, call `state.saveHistory()` in between.

```ts
state.value.firstName = 'Ann';
state.value.lastName = 'Smith';
// one undo reverts both
```

They are saved after the current code finishes. `undo`, `redo`, `goTo` and unsubscribing save them earlier if needed, but `remove` and `replace` don't, and they drop an unsaved change when they are used on the current node. So to remove or replace the change that a `subscribe` callback was called for, save it before you read `state.currentIndex`. `isUndoEnabled` and `isRedoEnabled` don't count an unsaved change either, so call `undo` there without checking them.

```ts
// remove a change that is not valid
subscribe(state, () => {
  if (state.value.count > 5) {
    if (state.shouldSaveHistory()) state.saveHistory();
    state.remove(state.currentIndex);
  }
});
```

## Releasing the state

`proxyWithHistory` subscribes to the state, and a Valtio v3 subscription keeps its state in memory until you unsubscribe. That is fine for a state that lives as long as the app. For one that doesn't, such as the state of a component, pass `skipSubscribe`, and subscribe while you use it:

```tsx
const [state] = useState(() =>
  proxyWithHistory({ count: 0 }, { skipSubscribe: true })
);
useEffect(() => state.subscribe(), [state]);
```

Changes made before `subscribe()` is called aren't saved.
