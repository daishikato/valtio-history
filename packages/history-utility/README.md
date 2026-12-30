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
await Promise.resolve(); // changes are saved in a microtask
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

## Releasing the state

`proxyWithHistory` subscribes to the state, and a Valtio v3 subscription keeps its state in memory until you unsubscribe. That is fine for a state that lives as long as the app. For one that doesn't, such as the state of a component, pass `skipSubscribe`, and subscribe while you use it:

```tsx
const [state] = useState(() =>
  proxyWithHistory({ count: 0 }, { skipSubscribe: true })
);
useEffect(() => state.subscribe(), [state]);
```
