#!/usr/bin/env bash
# Tests which edits of the engine's login form answer askForLogin(): a
# password manager's do once they settle, and the user's wait for the submit.
#
# Runs NextLoginScript's text, out of login_page.cc, against a fake document
# whose tasks run when each case ends, so nothing here waits.
set -u

ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
SOURCE="$ROOT/platform/core/engine/src/components/domicile/browser/login_page.cc"
[ -f "$SOURCE" ] || {
  echo "no script at $SOURCE" >&2
  exit 1
}
command -v bun >/dev/null 2>&1 || {
  echo "SKIP: no bun to run the login form's script with"
  exit 77
}

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
HARNESS="$WORK/harness.js"
cat >"$HARNESS" <<'EOF'
const source = await Bun.file(process.argv[2]).text();
const script = [
  ...source
    .slice(source.indexOf("std::u16string NextLoginScript"))
    .matchAll(/u"((?:[^"\\]|\\.)*)"/g),
]
  .map(([, line]) => line)
  .join("");
if (!script.startsWith("new Promise(")) {
  throw new Error("NextLoginScript is not where this test looks for it");
}

const USERNAME = 0;
const PASSWORD = 1;

const formWith = (username, password) => {
  const fields = [
    { name: "username", value: username },
    { name: "password", value: password },
  ];
  const listeners = [];
  const tasks = [];
  const answer = new Function("document", "scheduler", `return ${script}`)(
    {
      addEventListener: (type, listener) => {
        listeners.push([type, listener]);
      },
      querySelectorAll: () => fields,
    },
    {
      postTask: (task) => {
        tasks.push(task);
      },
    },
  );
  const fire = (type, event = {}) => {
    for (const [heard, listener] of listeners) {
      if (heard === type) {
        listener({ isTrusted: true, preventDefault: () => {}, ...event });
      }
    }
  };
  const edit = (field, value, inputType) => {
    fields[field].value = value;
    fire("input", { inputType });
  };
  const key = (field, value, inputType, held = {}) => {
    fire("keydown", held);
    edit(field, value, inputType);
    fire("keyup", held);
  };
  return {
    answer: async () => {
      for (const task of tasks) {
        task();
      }
      const login = await Promise.race([answer, Promise.resolve()]);
      return login === undefined
        ? "waiting"
        : `${login.username}/${login.password}`;
    },
    edit,
    fill: (field, value) => {
      fields[field].value = value;
      fire("input", { isTrusted: false });
      fire("change", { isTrusted: false });
    },
    fire,
    key,
    type: (field, text) => {
      for (const letter of text) {
        key(field, fields[field].value + letter, "insertText");
      }
    },
  };
};

const typedBoth = () => {
  const form = formWith("", "");
  form.type(USERNAME, "alex");
  form.fire("change");
  form.type(PASSWORD, "pw");
  return form;
};
const CONTROL = { ctrlKey: true };

const cases = {
  "a click on the next field": () => {
    const form = formWith("", "");
    form.type(USERNAME, "alex");
    form.fire("change");
    return form;
  },
  "a click back to a field": () => {
    const form = typedBoth();
    form.fire("change");
    return form;
  },
  "Ctrl+Backspace": () => {
    const form = typedBoth();
    form.key(PASSWORD, "p", "deleteWordBackward", CONTROL);
    return form;
  },
  "Ctrl+X": () => {
    const form = typedBoth();
    form.key(PASSWORD, "p", "deleteByCut", CONTROL);
    return form;
  },
  "Ctrl+Z": () => {
    const form = typedBoth();
    form.key(PASSWORD, "p", "historyUndo", CONTROL);
    return form;
  },
  "a dropped password": () => {
    const form = formWith("", "");
    form.type(USERNAME, "alex");
    form.edit(PASSWORD, "pw", "insertFromDrop");
    return form;
  },
  "a pasted password": () => {
    const form = formWith("", "");
    form.type(USERNAME, "alex");
    form.key(PASSWORD, "pw", "insertFromPaste", CONTROL);
    return form;
  },
  "an edit just after a fill": () => {
    const form = formWith("", "");
    form.fill(USERNAME, "alex");
    form.fill(PASSWORD, "pw");
    form.key(PASSWORD, "p", "deleteContentBackward");
    return form;
  },
  submit: () => {
    const form = typedBoth();
    form.fire("submit");
    return form;
  },
  "a fill's own events": () => {
    const form = formWith("", "");
    form.fill(USERNAME, "alex");
    form.fill(PASSWORD, "pw");
    return form;
  },
  "a fill by a chord": () => {
    const form = formWith("", "");
    form.fire("keydown", { ctrlKey: true, shiftKey: true });
    form.fill(USERNAME, "alex");
    form.fill(PASSWORD, "pw");
    return form;
  },
  // execCommand("insertText"), then the click that leaves the field.
  "a fill that types": () => {
    const form = formWith("", "");
    form.edit(USERNAME, "alex", "insertText");
    form.edit(PASSWORD, "pw", "insertText");
    form.fire("change");
    return form;
  },
  "a fill before the script": () => formWith("alex", "pw"),
  "a fill of the password alone": () => {
    const form = formWith("", "");
    form.type(USERNAME, "alex");
    form.fire("change");
    form.fill(PASSWORD, "pw");
    return form;
  },
};

for (const [name, form] of Object.entries(cases)) {
  console.log(`${name}: ${await form().answer()}`);
}
EOF

FAILED=0
ANSWERS="$(bun "$HARNESS" "$SOURCE")" || exit 1
expect() { # $1 case, $2 what askForLogin answers
  if printf '%s\n' "$ANSWERS" | grep -qxF "$1: $2"; then
    printf '  ok    %s: %s\n' "$1" "$2"
  else
    printf '  FAIL  %s\n    wanted: %s\n    got:    %s\n' "$1" "$2" \
      "$(printf '%s\n' "$ANSWERS" | grep -F "$1: ")"
    FAILED=$((FAILED + 1))
  fi
}

echo "the user's edits wait for the submit"
expect "a click on the next field" "waiting"
expect "a click back to a field" "waiting"
expect "Ctrl+Backspace" "waiting"
expect "Ctrl+X" "waiting"
expect "Ctrl+Z" "waiting"
expect "a dropped password" "waiting"
expect "a pasted password" "waiting"
expect "an edit just after a fill" "waiting"
expect "submit" "alex/pw"

echo
echo "a password manager's fill answers"
expect "a fill's own events" "alex/pw"
expect "a fill by a chord" "alex/pw"
expect "a fill that types" "alex/pw"
expect "a fill before the script" "alex/pw"
expect "a fill of the password alone" "alex/pw"

echo
if [ "$FAILED" -eq 0 ]; then
  echo "the login form tells the user's edits from a fill"
  exit 0
fi
echo "$FAILED case(s) wrong" >&2
exit 1
