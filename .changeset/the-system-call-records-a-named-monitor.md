---
"domicile": patch
---

The `screen_record` system call takes `monitor`, `silent` and `seconds`: with `monitor` it records that `wl_output` with no picker, without its sound when `silent`, and stops once it has recorded `seconds`. Without `monitor` the picker chooses, as before.
