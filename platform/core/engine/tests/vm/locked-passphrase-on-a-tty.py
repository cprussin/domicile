import datetime as dt
import json

WAIT = dt.timedelta(seconds=300)
# A check of a wrong passphrase takes PAM a few seconds.
SOON = dt.timedelta(seconds=30)


def page():
    """What the shell's page knows; see `locked-passphrase-on-a-tty.page.py`."""
    return json.loads(machine.succeed("lock-screen"))


def shows(**wanted):
    """Waits until the page's lock screen is as `wanted` says."""
    try:
        retry(lambda _: wanted.items() <= page().items(), timeout=SOON)
    except Exception:
        raise AssertionError(f"the lock screen never showed {wanted}: {page()}")


def logged(line):
    machine.wait_until_succeeds(f"grep -q '{line}' /tmp/domicile.log", timeout=SOON)


def ctrl_alt_delete_locks():
    machine.send_key("ctrl-alt-delete")
    shows(locked=True, typed=0)


def a_wrong_passphrase_is_refused():
    machine.send_chars("Wrong")
    shows(typed=5)
    machine.send_key("backspace")
    shows(typed=4)
    machine.send_key("ret")
    logged("a passphrase this desktop did not take")
    shows(locked=True, typed=0)


def the_passphrase_opens_the_desk():
    machine.send_chars(NIX["passphrase"])
    shows(typed=len(NIX["passphrase"]))
    machine.send_key("ret")
    logged("the passphrase opened this desktop")
    shows(locked=False, typed=0)


def keys_right_after_ctrl_alt_delete_are_the_locks():
    # Sent without waiting for the desk to lock.
    machine.send_key("ctrl-alt-delete")
    machine.send_chars("Hasty")
    shows(locked=True, typed=5)


def the_page_heard_no_key_that_types():
    heard = page()["heard"]
    # The chord's own modifiers, pressed before it was one.
    assert set(heard) <= {"Control", "Alt"}, f"the page heard {heard}"


machine.wait_for_unit("multi-user.target")
try:
    machine.wait_until_succeeds("lock-screen --watch", timeout=WAIT)
    ctrl_alt_delete_locks()
    a_wrong_passphrase_is_refused()
    the_passphrase_opens_the_desk()
    keys_right_after_ctrl_alt_delete_are_the_locks()
    the_page_heard_no_key_that_types()
except Exception:
    machine.execute("systemctl stop getty@tty1.service; pkill -u alice; sleep 3")
    # The runner keeps only the tail of this output, so the likeliest causes
    # come last.
    for command in [
        "grep -nE 'FATAL|Check failed|Received signal|the engine exited' /tmp/domicile.log "
        "| head -12 | cut -c1-260 || true",
        "grep -E 'CONSOLE|Uncaught' /tmp/domicile.log | tail -8 | cut -c1-240 || true",
        "grep -iE 'lock|passphrase' /tmp/domicile.log | tail -20 | cut -c1-240 || true",
    ]:
        print(f"$ {command}")
        print(machine.execute(f"{command} 2>&1")[1])
    raise
