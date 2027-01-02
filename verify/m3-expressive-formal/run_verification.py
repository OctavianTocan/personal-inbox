#!/usr/bin/env python3
"""Run the pinned actual AnTT elaborator and kernel; generate portable axiom receipts.
Work is confined to a fresh, user-selected directory; the page stays untouched.
"""
import argparse, json, os, re, shutil, subprocess
from pathlib import Path
from rattle_expression import lower
from check_core import replay,sha
H=Path(__file__).resolve().parent
PIN='3237c1496bb7566637d2bacf51c67d8c984d4e56'
def verify(w,r,mode,bin_dir=None):
    if w.exists():raise ValueError('use a fresh evidence directory')
    w.mkdir(parents=True)
    lib=r/'antt/lib';bin_dir=bin_dir or (r/'antt/target/release'); tool=bin_dir/'antt'
    if subprocess.check_output(['git','-C',str(r),'rev-parse','HEAD'],text=True).strip()!=PIN:raise ValueError('unexpected upstream')
    if subprocess.check_output(['git','-C',str(r),'status','--porcelain','--untracked-files=no'],text=True).strip():raise ValueError('upstream source is not clean')
    for s in [H/'model/antt-project.json',H/'model/src/Lib.antt']:
        if not s.is_file():raise ValueError('missing project source')
    def project(p,name,mounts,native=()):
        (p/'src').mkdir(parents=True,exist_ok=True)
        (p/'antt-project.json').write_text(json.dumps({'name':name,'mounts':mounts,'native-extensions':list(native)}))
    def run(label,argv,cwd,code=0):
        rr=subprocess.run(list(map(str,argv)),cwd=cwd,env={**os.environ,'TMPDIR':str(w),'ANTT_CACHE_DIR':str(w/'unused-cache')},capture_output=True,text=True,timeout=150)
        s=rr.stdout+rr.stderr;(w/(label+'.log')).write_text(s)
        if rr.returncode!=code:raise RuntimeError(label+' returned '+str(rr.returncode)+': '+s[-1350:])
        return s
    run('reference-binding',['python3',H/'verify_declarations.py'],H)
    model=w/'model';project(model,'InboxM3',{'std':str(lib)});shutil.copytree(H/'model/src',model/'src',dirs_exist_ok=True)
    spec=w/'spec';gate=w/'gate';mount={'std':str(lib),'native':str(lib/'native')};project(spec,'GateSpec',mount,['nat'])
    shutil.copyfile(H/'rattle-check/specs/Lib.antt',spec/'src/Lib.antt')
    project(gate,'GateCheck',{**mount,'GateSpec':str(spec)},['nat'])
    rt=(H/'rattle-check/src/lib.rt').read_text();generated,gateprops=lower(rt);(gate/'src/Lib.antt').write_text(generated)
    check=[tool,'check','--no-cache','-j','1','src']
    results={}
    for label,proj in [('project',model),('specs',spec),('gate',gate)]:
        log=run(label,check,proj)
        if re.search(r'\b[1-9]\d* with holes|[1-9]\d* rejected',log):raise ValueError(label)
        results[label]=re.findall(r'^src/(.*?\.antt): (\d+) declaration\(s\) admitted, 0 rejected, 0 with holes',log,re.M)
    bundle=w/'bundle';bundle.mkdir();manifest={}
    def export(proj,path,mod,prefix,props,native):
        # stdout is the core artifact, stderr can contain informational notes. Never write
        # combined diagnostics as code. No interfaces, axioms or proof holes are trusted.
        rr=subprocess.run([str(tool),'print','--standalone','--no-cache','-j','1',path],cwd=proj,env={**os.environ,'TMPDIR':str(w),'ANTT_CACHE_DIR':str(w/'unused-cache')},capture_output=True,timeout=150)
        (w/('export-'+mod+'.log')).write_bytes(rr.stderr)
        if rr.returncode:raise RuntimeError('core export '+mod+' failed: '+rr.stderr.decode(errors='replace')[-1000:])
        blocks=rr.stdout.decode().rstrip().split('\n\n')
        # antt-core already has Prim in a freshly initialized kernel. The upstream standalone
        # printer repeats some builtins. Omit only the duplicate Prim-named declarations;
        # every other item is passed unchanged, re-elaborated and checked by the kernel.
        prim=r'^(?:(?:data|record|sealed|symbol) )?"(Prim\.[^"]+)"'
        non_prim=[b for b in blocks if not re.match(prim,b)]
        cleaned=('\n\n'.join(non_prim)+'\n').encode(); dest=bundle/(mod+'.core.antt');dest.write_bytes(cleaned)
        manifest[mod]={'names':[prefix+n for n in props],'native':native,'core_sha256':sha(cleaned),'raw_export_sha256':sha(rr.stdout),'builtin_duplicates_omitted':[re.match(prim,b)[1] for b in blocks if re.match(prim,b)]}
    for mod in ['Tokens','Source19','Components','Policy','Learning']:
        src=model/'src'/(mod+'.antt')
        props=re.findall(r'^pub ([a-z]\w*) :',src.read_text(),re.M)
        if not props:raise ValueError('no claims: '+mod)
        export(model,'src/'+src.name,mod,'InboxM3.'+mod+'.',props,[])
    export(gate,'src/Lib.antt','Gate','GateCheck.',gateprops,['nat'])
    (bundle/'bundle.json').write_text(json.dumps(manifest,sort_keys=True,indent=2)+'\n')
    kernel=replay(bundle,bin_dir/'antt-core',mode)
    (bundle/(mode+'-receipt.json')).write_text(json.dumps(kernel,indent=2,sort_keys=True)+'\n')
    controls=[]
    def mutation(label,proj,basename,old,new,expected):
        file=proj/'src'/basename; saved=file.read_text()
        if saved.count(old)!=1:raise ValueError('mutation did not bind '+label)
        try:
            file.write_text(saved.replace(old,new))
            log=run(label,check,proj,1)
            if 'TypeMismatch: in `'+expected+'`' not in log:raise ValueError(label+' not rejected by expected theorem: '+log[-1100:])
            controls.append(label)
        finally:file.write_text(saved)
    mutation('reject-wrong-type-size',model,'Source19.antt','declared bodyLarge = record { size = 1600;','declared bodyLarge = record { size = 1500;','typographyDeclarationsMatch')
    mutation('reject-wrong-family-routing',model,'Source19.antt','declaredFamily bodyLarge = plain','declaredFamily bodyLarge = brand','typographyFamiliesMatch')
    mutation('reject-stock-desktop-56',model,'Components.antt','listDesktoptwolinerow : sameNat 72 72 ≡ true','listDesktoptwolinerow : sameNat 56 72 ≡ true','listDesktoptwolinerow')
    mutation('reject-heading-format-leak',model,'Policy.antt','readingAllowed heading = false','readingAllowed heading = true','headingBionicRejected')
    if rt.count('source && typography')!=1: raise ValueError('Rattle mutation target drift')
    bad,_=lower(rt.replace('source && typography','source || typography'));f=gate/'src/Lib.antt';f.write_text(bad)
    try:
        log=run('reject-rattle-guard-bypass',check,gate,1)
        if 'TypeMismatch: in `verdictBodyMeetsContract`' not in log: raise ValueError('incorrect Rattle guard negative control')
        controls.append('reject-rattle-guard-bypass')
    finally:f.write_text(generated)
    receipt={'upstream':PIN,'elaborator_sha256':sha(tool.read_bytes()),'modules_admitted':results,'controls_rejected':controls,'kernel':kernel,'rattle_source_sha256':sha(rt.encode()),'rattle_specs_sha256':sha((spec/'src/Lib.antt').read_bytes()),'scope':'Public reference declaration model and pure Rattle expression contracts; no source binding to a live renderer, compiler/MIR refinement, or global design certification.'}
    (w/'receipt.json').write_text(json.dumps(receipt,sort_keys=True,indent=2)+'\n');print(w/'receipt.json')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('rattle',type=Path);p.add_argument('work',type=Path);p.add_argument('--bin-dir',type=Path);p.add_argument('--kernel',choices=['both','new'],default='both');a=p.parse_args();verify(a.work.resolve(),a.rattle.resolve(),a.kernel,a.bin_dir.resolve() if a.bin_dir else None)
