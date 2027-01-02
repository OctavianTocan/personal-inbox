#!/usr/bin/env python3
"""Replay the exported terms with the official core checker (both kernels on Linux).
Input bundle contains formal design/contract terms only, not the Inbox or its records.
"""
import argparse, hashlib, json, os, re, subprocess
from pathlib import Path
def sha(data): return hashlib.sha256(data).hexdigest()
def replay(work,binary,mode):
    manifest=json.loads((work/'bundle.json').read_text())
    out={'binary_sha256':sha(binary.read_bytes()),'kernel':mode,'modules':{}}
    for mod,spec in manifest.items():
        path=work/(mod+'.core.antt'); assert sha(path.read_bytes())==spec['core_sha256'],mod
        args=[str(binary),'--kernel',mode,'-j','1','--process-memory','1GiB']
        if spec['native']:args+=['--allow-native-ext',','.join(spec['native'])]
        for name in spec['names']:args+=['--show',name]
        proc=subprocess.run([*args,str(path)],capture_output=True,text=True,timeout=140)
        log=proc.stdout+proc.stderr;(work/(mod+'.'+mode+'.log')).write_text(log)
        if proc.returncode or not log.rstrip().endswith('passed'):raise RuntimeError(mod+' failed: '+log[-1250:])
        if 'kernel: new' not in log or (mode=='both' and 'kernel: proved' not in log):raise ValueError('kernel identity not confirmed: '+mod)
        names=spec['names']
        for name in names:
            if not re.search(r'^"'+re.escape(name)+r'"\s*(?:\{.*?\}\s*)?:[^\n]*\n-- [^\n]*axioms: none',log,re.M):raise ValueError('missing direct axiom receipt: '+name)
        out['modules'][mod]={'checked_kernel_items':re.findall(r'^checked: (\d+) items',log,re.M),'named_axiom_free_claims':len(names),'core_sha256':spec['core_sha256'],'native_extensions':spec['native']}
    return out
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('bundle',type=Path);p.add_argument('antt_core',type=Path);p.add_argument('--kernel',default='both',choices=['both','new']);a=p.parse_args()
    out=replay(a.bundle.resolve(),a.antt_core.resolve(),a.kernel)
    path=a.bundle.resolve()/(a.kernel+'-receipt.json');path.write_text(json.dumps(out,indent=2,sort_keys=True)+'\n');print(path.read_text())
