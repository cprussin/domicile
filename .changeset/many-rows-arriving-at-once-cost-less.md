---
"@domicile-desktop/sdk-component-library": minor
"@domicile-desktop/manganese-notifications": patch
---

At most four rows of a `useLeavingRows` list slide in at once; the rest are there at once. `RowMotion` has a new `onArrived`, which `LeavingRow` calls once it has slid in. The notification drawer no longer draws every card again as one arrives.
