---
"domicile": patch
---

A client that draws in shared memory faster than its frames can be copied, such as `mpv --vo=wlshm` in a huge window with no GPU, no longer uses all memory. The compositor copies only each window's newest frame and gives the other buffers back at once.
