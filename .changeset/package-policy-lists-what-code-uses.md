---
---

Each package's policy lists exactly what its code uses, each with why: the environment variables it reads (`env`), the programs it starts (`programs`), each line that runs code from a string (`eval`) or reaches a global by a computed name (`globals`), and why it uses the network (`network`). They replace `capabilities`, and the security gate refuses a use its package's policy doesn't list.
