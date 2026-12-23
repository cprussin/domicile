# Says how each test program that exited itself ended.
#
# Such a program names no failing test, and the programs after it push what it
# said out of the summary `test-runner` prints.
#
# Tested by `tests/test-a-test-program-that-ends-itself-says-so.sh`.

# Prints each such program in `log`, a `cargo test` run's output, and the last
# 40 lines of its part of it.
say_what_ended_itself() { # log
  awk '
    /^[^A-Z]*Running[^ ]* / { program = NR }
    { said[NR] = $0 }
    /^  process didn.t exit successfully: / {
      print "== a test program ended itself =="
      print said[program]
      first = NR - 39 > program ? NR - 39 : program + 1
      for (line = first; line <= NR; line++) print said[line]
    }
  ' "$1"
}
