#!/usr/bin/env python3
"""Build a deterministic reviewed source asset or authenticate and safely extract an immutable release."""
import argparse, gzip, hashlib, io, json, os, re, subprocess, tarfile
from pathlib import Path, PurePosixPath
ROOT=Path(__file__).resolve().parents[1]
ASSET='inbox-source.tar.gz'
MANIFEST='release.json'
PERMISSIONS=['mcp']
MAX_BYTES=16*1024*1024
def digest(b):return hashlib.sha256(b).hexdigest()
def fail(msg):raise SystemExit(msg)
def cmd(*args):return subprocess.check_output(args,cwd=ROOT)
def version(v):
    if not re.fullmatch(r'v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)',v):fail('Expected stable release tag vX.Y.Z')
    return tuple(map(int,v[1:].split('.')))
def allowed(name):
    p=PurePosixPath(name)
    if p.is_absolute() or str(p)!=name or '..' in p.parts or '\\' in name or not p.parts:return False
    if name in {'.gitignore','README.md','CHANGELOG.md','LICENSE','package.json','package-lock.json','NOTICE.md'}:return True
    if name in {'worker/owner.json','.openai/hosting.json'}:return False
    if name in {'shared/reading/reading.blood','shared/reading/navigation.blood','shared/reading/PROVENANCE.md'}:return True
    return (len(p.parts)==2 and p.parts[0] in {'worker','data','drizzle','scripts','LICENSES','fixtures'} and re.fullmatch(r'[A-Za-z0-9_][A-Za-z0-9_.-]*',p.name) is not None and p.suffix in {'.js','.mjs','.json','.css','.sql','.py','.sh','.txt','.md'})
def repo_check(repo):
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9_.-]+',repo):fail('Expected pinned repository owner/name')
def compatibility(files):
    # The automatic route permits reviewed UI-only release changes. Storage, owner boundary,
    # package execution/dependency graph, and bootstrap must remain byte-identical.
    fixed=['worker/index.js','worker/store.js','worker/schema.js','data/snapshot.schema.json','scripts/configure.mjs','scripts/check-config.mjs','scripts/build.sh','scripts/runtime-fingerprint.mjs','scripts/release.py']
    protected={name:digest(files[name]) for name in fixed}
    protected.update({name:digest(body) for name,body in files.items() if name.startswith('drizzle/')})
    for name in ['package.json','package-lock.json']:
        data=json.loads(files[name])
        data.pop('version',None)
        if name=='package-lock.json':data.get('packages',{}).get('',{}).pop('version',None)
        protected[name]=digest(json.dumps(data,sort_keys=True,separators=(',',':')).encode())
    return protected
def pack(args):
    repo_check(args.repo);version(args.tag)
    if cmd('git','status','--porcelain','--untracked-files=normal'):fail('Refuse to package a dirty or untracked source tree')
    commit=cmd('git','rev-parse','HEAD').decode().strip()
    if json.loads(cmd('git','show','HEAD:package.json'))['version']!=args.tag[1:]:fail('Package version differs from release tag')
    stamp=cmd('node','scripts/runtime-fingerprint.mjs').decode().strip()
    if not re.fullmatch(r'[a-f0-9]{16}',stamp):fail('Invalid runtime fingerprint')
    entries=cmd('git','ls-tree','-r','-z','HEAD').split(b'\x00')
    files={}
    for entry in entries:
        if not entry:continue
        head,name=entry.split(b'\t',1);mode,kind,oid=head.decode().split();name=name.decode()
        if mode not in {'100644','100755'} or kind!='blob' or not allowed(name):fail('Unapproved source path/mode: '+name)
        body=cmd('git','cat-file','blob',oid)
        files[name]=(mode,body)
    if not files or sum(len(body) for _,body in files.values())>MAX_BYTES:fail('Invalid source package size')
    out=Path(args.out).resolve();out.mkdir(parents=True,exist_ok=True)
    artifact=out/ASSET
    with artifact.open('wb') as fp:
        with gzip.GzipFile(fileobj=fp,mode='wb',mtime=0,filename='') as gz:
            with tarfile.open(fileobj=gz,mode='w',format=tarfile.PAX_FORMAT) as tar:
                for name,(mode,body) in sorted(files.items()):
                    info=tarfile.TarInfo(name);info.size=len(body);info.mode=0o755 if mode=='100755' else 0o644;info.mtime=0
                    tar.addfile(info,io.BytesIO(body))
    manifest={'format':1,'repository':args.repo,'version':args.tag,'commit':commit,'snapshotSchema':1,'build':stamp,'permissions':PERMISSIONS,'asset':ASSET,'sha256':digest(artifact.read_bytes()),'compatibility':compatibility({n:b for n,(_,b) in files.items()}),'files':{name:{'sha256':digest(body),'size':len(body),'executable':mode=='100755'} for name,(mode,body) in sorted(files.items())},'changelog':args.changelog}
    (out/MANIFEST).write_text(json.dumps(manifest,indent=2,sort_keys=True)+'\n')
    print(json.dumps({k:manifest[k] for k in ('version','commit','sha256','repository')}))
def github_commit(repo,tag):
    endpoint=f'repos/{repo}/git/ref/tags/{tag}'
    item=json.loads(cmd('gh','api',endpoint))['object']
    for _ in range(3):
        if item['type']=='commit':return item['sha']
        if item['type']!='tag':break
        item=json.loads(cmd('gh','api',f'repos/{repo}/git/tags/{item["sha"]}'))['object']
    fail('Release tag did not identify a commit')
def verify(args,local=False):
    repo_check(args.repo);v=version(args.tag)
    if args.installed and v<=version(args.installed):fail('No newer stable compatible release')
    manifest_path=Path(args.manifest).resolve();asset=Path(args.asset).resolve()
    if asset.name!=ASSET or manifest_path.name!=MANIFEST:fail('Unexpected artifact name')
    if manifest_path.stat().st_size>MAX_BYTES or asset.stat().st_size>MAX_BYTES:fail('Artifact exceeds maximum size')
    if not local:
        # GitHub verifies signed immutable-release attestations against the pinned repo and tag.
        try:
            available=cmd('gh','release','--help').decode()
        except (OSError,subprocess.CalledProcessError):
            fail('Current trusted GitHub CLI with immutable release verification is required')
        if not re.search(r'^\s+verify:',available,re.M) or not re.search(r'^\s+verify-asset:',available,re.M):
            fail('Installed GitHub CLI lacks immutable release verification; stop rather than accept an unattested package')
        for command in [('release','verify',args.tag,'-R',args.repo),('release','verify-asset',args.tag,str(manifest_path),'-R',args.repo),('release','verify-asset',args.tag,str(asset),'-R',args.repo)]:cmd('gh',*command)
        expected=github_commit(args.repo,args.tag)
    else:
        expected=args.commit
        if not expected:fail('The local rehearsal requires an exact trusted commit')
    m=json.loads(manifest_path.read_text())
    required={'format','repository','version','commit','snapshotSchema','build','permissions','asset','sha256','files','compatibility','changelog'}
    if set(m)!=required or m['format']!=1 or m['repository']!=args.repo or m['version']!=args.tag or m['commit']!=expected or not re.fullmatch(r'[a-f0-9]{40}',expected) or m['asset']!=ASSET or m['sha256']!=digest(asset.read_bytes()):fail('Release identity/integrity mismatch')
    if not re.fullmatch(r'[a-f0-9]{16}',m['build']):fail('Invalid runtime fingerprint')
    if m['snapshotSchema']!=1 or m['permissions']!=PERMISSIONS:fail('Incompatible schema or permissions: stop for owner approval')
    # No symlinks, directory escapes, duplicate paths, special files, unexpected private config, or extraction over an existing directory.
    files={}
    total=0
    with tarfile.open(asset,'r:gz') as tar:
        for e in tar:
            if not e.isfile() or not allowed(e.name) or e.name in files or e.size<0 or e.size>MAX_BYTES:fail('Unsafe archive entry')
            total+=e.size
            if total>MAX_BYTES:fail('Unpacked archive exceeds safe size')
            data=tar.extractfile(e).read(e.size+1)
            if len(data)!=e.size:fail('Truncated archive file')
            files[e.name]=(data,bool(e.mode&0o111))
    if {n:{'sha256':digest(d),'size':len(d),'executable':x} for n,(d,x) in sorted(files.items())}!=m['files']:fail('Manifest file inventory differs')
    if 'package.json' not in files or json.loads(files['package.json'][0])['version']!=args.tag[1:]:fail('Package version differs')
    if m['compatibility']!=compatibility({n:b for n,(b,_) in files.items()}):fail('Protected compatibility inventory differs')
    if args.installed:
        if not args.installed_manifest:fail('Automatic update requires the privately retained, previously verified installed manifest')
        installed=json.loads(Path(args.installed_manifest).read_text())
        if installed.get('repository')!=args.repo or installed.get('version')!=args.installed or installed.get('snapshotSchema')!=1 or installed.get('permissions')!=PERMISSIONS or installed.get('compatibility')!=m['compatibility']:fail('Protected code, schema, migration, or dependency changed: stop for owner approval')
    elif args.installed_manifest:fail('Installed version is required to verify an update')
    if args.out:
        out=Path(args.out).resolve()
        if out.exists():fail('Extraction requires a new private staging directory')
        out.mkdir(parents=True,mode=0o700)
        for name,(body,executable) in files.items():
            dest=out/name;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(body);dest.chmod(0o755 if executable else 0o644)
    print(json.dumps({'version':m['version'],'commit':m['commit'],'files':len(files),'sha256':m['sha256'],'build':m['build'],'authentication':'local rehearsal only' if local else 'GitHub immutable-release attestations verified'}))
def main():
    parser=argparse.ArgumentParser();sub=parser.add_subparsers(dest='operation',required=True)
    p=sub.add_parser('pack');p.add_argument('--repo',required=True);p.add_argument('--tag',required=True);p.add_argument('--out',required=True);p.add_argument('--changelog',required=True)
    for operation in ['verify','verify-local']:
        p=sub.add_parser(operation);p.add_argument('--repo',required=True);p.add_argument('--tag',required=True);p.add_argument('--manifest',required=True);p.add_argument('--asset',required=True);p.add_argument('--installed');p.add_argument('--installed-manifest');p.add_argument('--out')
        if operation=='verify-local':p.add_argument('--commit',required=True)
    a=parser.parse_args()
    if a.operation=='pack':pack(a)
    else:verify(a,a.operation=='verify-local')
if __name__=='__main__':main()
