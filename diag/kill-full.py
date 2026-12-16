import os
import time
from PIL import Image

def colors_on_the_screen(name):
    machine.screenshot(name)
    image = Image.open(os.path.join(machine.out_dir, f"{name}.png")).convert("RGB")
    pixels = image.width * image.height
    colors = image.getcolors(maxcolors=pixels)
    assert colors is not None
    return {color: count / pixels for count, color in colors}

def lit():
    shares = colors_on_the_screen("desk")
    color = max(shares, key=lambda color: shares[color])
    return shares[color] > 0.5 and color != (0, 0, 0)

def sh(command):
    print(f"$ {command}")
    print(machine.execute(f"{command} 2>&1")[1])

def start_foot():
    machine.wait_until_succeeds("ls /run/user/1000/wayland-[0-9]", timeout=120)
    machine.succeed(
        "su alice -c 'XDG_RUNTIME_DIR=/run/user/1000 "
        "WAYLAND_DISPLAY=$(basename $(ls /run/user/1000/wayland-[0-9] | head -1)) "
        "foot --override=colors-dark.background=3366cc "
        "--window-size-pixels=400x300 sleep 600' >/tmp/foot.log 2>&1 &")

def wait_lit(seconds):
    end = time.time() + seconds
    while time.time() < end:
        if lit():
            return True
        time.sleep(1)
    return False

def browser_pid():
    out = machine.execute(
        "for p in $(pgrep -u alice -f chrome-unwrapped); do "
        "tr '\\0' ' ' </proc/$p/cmdline | grep -q -- '--type=' || echo $p; done | head -1")[1].strip()
    return out

def dump(tag):
    print(f"===== {tag} =====")
    sh("coredumpctl list --no-pager || true")
    sh("grep -nE 'FATAL|Check failed|DCHECK|NOTREACHED|terminate|abort' /tmp/domicile.log | head -40 | cut -c1-400")
    sh("grep -nE 'refused|modeset|took /dev|DRM|logind|master|inactive|Exiting GPU|Switching to software|frame sink for|restart|engine' /tmp/domicile.log | head -150 | cut -c1-300")
    sh("journalctl -b --no-pager | grep -iE 'logind|coredump|drm|vt' | tail -60 | cut -c1-300")
    # Each crash's last log lines from its own pid.
    sh("for c in $(coredumpctl list --no-pager -q 2>/dev/null | awk '{print $5}'); do "
       "echo \"--- pid $c ---\"; grep -n \"^\\[$c:\" /tmp/domicile.log | tail -60 | cut -c1-400; "
       "coredumpctl info --no-pager $c | head -80; done")

def restart_session():
    machine.execute("systemctl stop getty@tty1.service; pkill -u alice; sleep 3; pkill -9 -u alice; sleep 1")
    machine.execute("journalctl --rotate; journalctl --vacuum-time=1s; coredumpctl list -q >/dev/null; rm -rf /var/lib/systemd/coredump/*")
    machine.execute("rm -rf /home/alice/.local/state/domicile /home/alice/.config/chromium /tmp/domicile.log")
    machine.succeed("systemctl start getty@tty1.service")
# Engine crash recovery on a tty with CPU fallback: abort the browser at
# several points and see if the next engine lights the screen.
results = []
machine.wait_for_unit("multi-user.target")
points = ["after-first-gpu-exit"] * 8
for n, point in enumerate(points):
    if n:
        restart_session()
    start_foot()
    if point == "after-first-gpu-exit":
        machine.wait_until_succeeds("grep -q 'Exiting GPU process' /tmp/domicile.log", timeout=120)
    elif point == "after-lit":
        assert wait_lit(120), "never lit before the kill"
    else:
        machine.wait_until_succeeds("pgrep -u alice -f chrome-unwrapped", timeout=120)
    pid = browser_pid()
    print(f"### session {n} ({point}): aborting browser {pid}")
    machine.execute(f"kill -ABRT {pid}")
    machine.wait_until_succeeds(f"! kill -0 {pid}", timeout=120)
    machine.wait_until_succeeds("pgrep -u alice -f chrome-unwrapped", timeout=120)
    ok = wait_lit(120)
    print(f"### session {n} ({point}): lit after restart={ok}")
    results.append((point, ok))
    if not ok:
        dump(f"kill session {n} {point}")
        sh("cat /tmp/domicile.log | cut -c1-320")
print("### RESULTS", results)
assert all(ok for _, ok in results), results
