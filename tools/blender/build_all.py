"""Rebuild every sample model. Each runs in its own process because Blender state is global."""
import os
import subprocess
import sys

here = os.path.dirname(os.path.abspath(__file__))
names = sys.argv[1:] or ["car", "house", "cabinet", "laptop", "gearbox"]
procs = [(n, subprocess.Popen([sys.executable, os.path.join(here, n + ".py")], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)) for n in names]
bad = 0
for n, p in procs:
    out, _ = p.communicate()
    print(next((l for l in out.splitlines() if l.startswith("[")), out[-1500:]))
    bad |= p.returncode
sys.exit(bad)
