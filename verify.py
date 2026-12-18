"""Run isolated test processes. Requires Python 3.11+, PyYAML and web dependencies."""
from pathlib import Path
import subprocess,sys,shutil
base=Path(__file__).resolve().parent
def run(folder,*cmd):
    print(folder,*cmd,flush=True)
    subprocess.run(cmd,cwd=base/folder,check=True)
for service,test in [('readings','local'),('alarms','alarm'),('settings','api'),('offline','offline'),('history','history'),('additional','device')]:
    folder='aws/'+service
    if service in ('history','additional'):run(folder,sys.executable,'build.py')
    run(folder,sys.executable,'test_'+test+'.py')
for f in sorted((base/'web').glob('test-*js')):run('web','node',f.name)
run('web',shutil.which('npm'),'run','build')
